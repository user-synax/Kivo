"use client";

import { cssVarsForColors, defaultThemeId, themes } from "@/lib/theme";

// Locked theme: the default (Framer) palette applied as CSS variables.
// Theme switching and custom colors were removed — every user always gets
// the one fixed palette, scoped to the app subtree.
export function ThemeProvider({ children }) {
  const style = cssVarsForColors(themes[defaultThemeId].colors);
  return (
    <div
      style={style}
      className="flex min-h-screen flex-col bg-[var(--bg-base)] text-[var(--text-primary)]"
    >
      {children}
    </div>
  );
}

export default ThemeProvider;
