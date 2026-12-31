// Single source of truth for the dashboard themes.
//
// Design.md (Framer dark canvas) is the system: near-black canvas, white ink,
// a single blue signal (#4ba9e1) for links/focus/selection, charcoal surfaces
// (#141414 / #1c1c1c), hairline borders (#262626). Every visual surface in
// /app reads its colors from CSS custom properties fed by these objects (see
// components/theme-provider.jsx). Switching a theme re-skins the product — no
// component edits required. Components must only ever reference design tokens
// through var(--...) / Tailwind utilities, never hardcoded hex.
//
// Geometry (corner radius), elevation (shadows) and the rest of the layout
// language live in globals.css as global design tokens, so the whole product
// keeps one consistent shape across every palette.

// Dark Framer palettes ------------------------------------------------------
// One canvas family, a single blue accent. The only variation is a faint hue
// cast on the canvas so the switcher feels alive without breaking the brand.
const FRAMER = {
  base: "#090909",
  surface: "#141414",
  elevated: "#1c1c1c",
  textPrimary: "#ffffff",
  textMuted: "#999999",
  border: "#262626",
  accent: "#4ba9e1",
  hover: "rgba(255, 255, 255, 0.06)",
  bubbleSent: "#ffffff",
  bubbleSentFg: "#090909",
  bubbleReceived: "#1c1c1c",
  unreadBadge: "#4ba9e1",
  onAccent: "#090909",
  online: "#22c55e",
  accentSoft: "rgba(75, 169, 225, 0.18)",
  glassHighlight: "rgba(255, 255, 255, 0.06)",
  scrollbarThumb: "#2a2a2a",
  scrollbarThumbHover: "#3a3a3a",
};

export const themes = {
  // Framer — the default dark palette: near-black canvas, white ink, blue signal.
  framer: {
    id: "framer",
    label: "Framer",
    swatch: "#4ba9e1",
    colors: FRAMER,
  },
};

export const themeOrder = ["framer"];
export const defaultThemeId = "framer";

// ── Custom theme engine ────────────────────────────────────────────────────
// Every theme is a flat palette of tokens. A *custom* theme is an overlay on
// the user's active preset: an accent (links, buttons, badges) and a canvas
// tint that washes the surface family with a color. The wash preserves each
// token's own lightness, so contrast is never broken — re-skinned, not
// re-colored. Choosing "no tint" / "no accent" keeps the preset's values.

// Tokens that belong to the "surface family" — recast by the canvas tint.
// text/ink tokens are excluded on purpose so readability never shifts.
const SURFACE_TOKENS = [
  "base",
  "surface",
  "elevated",
  "border",
  "scrollbarThumb",
  "scrollbarThumbHover",
  "bubbleReceived",
];

// How strongly a chosen tint color washes the surface family. Light themes are
// washed more gently — pastels blow out faster than dark canvases deepen.
function tintStrength(baseColor) {
  const { r, g, b } = parseHex(baseColor) || { r: 0, g: 0, b: 0 };
  const l = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return l > 0.5 ? 0.14 : 0.2;
}

export function parseHex(input) {
  if (typeof input !== "string") return null;
  let hex = input.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(hex)) {
    hex = hex
      .split("")
      .map((c) => c + c)
      .join("");
  }
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return null;
  const n = parseInt(hex, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

// Channel-wise mix of two hex colors toward `t` (0 = a, 1 = b).
export function mixHex(aHex, bHex, t) {
  const a = parseHex(aHex);
  const b = parseHex(bHex);
  if (!a || !b) return aHex;
  const k = Math.min(Math.max(t, 0), 1);
  const c = ["r", "g", "b"].map((ch) =>
    Math.round(a[ch] + (b[ch] - a[ch]) * k),
  );
  return `#${c
    .map((v) => v.toString(16).padStart(2, "0"))
    .join("")
    .toLowerCase()}`;
}

// WCAG-style relative luminance (0..1) for a hex color.
export function hexLuminance(input) {
  const rgb = parseHex(input);
  if (!rgb) return 0;
  const lin = [rgb.r, rgb.g, rgb.b].map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

// Is the color "chromatic" enough to wash with? Near-grays/black/white carry
// no useful hue, so they count as "no tint".
function isChromatic(input) {
  const rgb = parseHex(input);
  if (!rgb) return false;
  const max = Math.max(rgb.r, rgb.g, rgb.b);
  const min = Math.min(rgb.r, rgb.g, rgb.b);
  const delta = max - min;
  if (delta < 24) return false;
  const l = (max + min) / 2;
  // Very dark or very light colors read as neutrals even if slightly tinted.
  return l > 40 && l < 215;
}

export function rgba(hex, alpha) {
  const rgb = parseHex(hex);
  if (!rgb) return hex;
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
}

// Build a full palette from a preset's colors + custom overrides.
export function derivePalette(baseColors, { accent = null, tint = null } = {}) {
  const colors = { ...baseColors };
  const tintHex =
    tint && isChromatic(tint) ? mixHex(tint, "#ffffff", 0.06) : null;
  if (tintHex) {
    const k = tintStrength(baseColors.base);
    for (const token of SURFACE_TOKENS) {
      colors[token] = mixHex(colors[token], tintHex, k);
    }
  }
  if (accent && parseHex(accent)) {
    colors.accent = accent;
    colors.unreadBadge = accent;
    colors.accentSoft = rgba(accent, 0.16);
    colors.onAccent = hexLuminance(accent) > 0.45 ? "#0a0a0a" : "#ffffff";
  }
  return colors;
}
// Same as cssVarsFor but from an already-derived colors object.
export function cssVarsForColors(c) {
  return {
    // Color surface tokens
    "--bg-base": c.base,
    "--bg-surface": c.surface,
    "--bg-elevated": c.elevated,
    "--text-primary": c.textPrimary,
    "--text-muted": c.textMuted,
    "--border": c.border,
    "--accent": c.accent,
    "--hover": c.hover,
    "--bubble-sent": c.bubbleSent,
    "--bubble-sent-fg": c.bubbleSentFg,
    "--bubble-received": c.bubbleReceived,
    "--unread-badge": c.unreadBadge,
    "--on-accent": c.onAccent,
    "--online": c.online,
    "--accent-soft": c.accentSoft,
    "--glass-highlight": c.glassHighlight,
    "--scrollbar-thumb": c.scrollbarThumb,
    "--scrollbar-thumb-hover": c.scrollbarThumbHover,
  };
}
