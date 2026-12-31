"use client";

import {
  Bell,
  Crown,
  Eye,
  EyeOff,
  Loader2,
  Play,
  ShieldBan,
  Sparkles,
  UserCheck,
  Volume2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Switch } from "@/components/ui/switch";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { MovingBorder } from "@/components/velora/moving-border";
import { apiGet, apiPatch, apiPost } from "@/lib/api";
import { getSession, getToken, setSession } from "@/lib/auth";
import { isPlusUser as isPlusUserLib } from "@/lib/plus";
import {
  getSoundPrefs,
  previewCue,
  setSoundPrefs,
  setSoundsEnabled,
} from "@/lib/sound";
import { Avatar } from "./avatar";
import { TwoFactorSection } from "./two-factor-section";
import { VerificationSection } from "./verification-section";

function SectionCard({ icon: Icon, title, description, children }) {
  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] p-4">
      <div className="flex items-start gap-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-elevated)] text-[var(--text-muted)]">
          <Icon className="h-4 w-4" strokeWidth={1.8} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-medium text-[var(--text-primary)]">
            {title}
          </h3>
          {description && (
            <p className="mt-0.5 text-[12px] leading-relaxed text-[var(--text-muted)]">
              {description}
            </p>
          )}
          {children && <div className="mt-3">{children}</div>}
        </div>
      </div>
    </div>
  );
}

// Small round color swatch used by the studio rows (presets + neutral).
// Exported so the per-Space palette editor reuses the same visual language.
function NotificationsSection() {
  const [prefs, setPrefs] = useState(null);
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiGet("/api/v1/notifications/preferences")
      .then((data) => {
        if (!active) return;
        setPrefs(data);
      })
      .catch((err) => {
        if (!active) return;
        setError(err?.message || "Failed to load preferences");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleToggle = async (key, nextVal) => {
    if (!prefs) return;
    const prev = prefs[key];
    setPrefs((p) => ({ ...p, [key]: nextVal }));
    setSavingKey(key);
    setError(null);
    try {
      const updated = await apiPatch("/api/v1/notifications/preferences", {
        [key]: nextVal,
      });
      setPrefs(updated);
    } catch (err) {
      setPrefs((p) => ({ ...p, [key]: prev }));
      setError(err?.message || "Failed to save");
    } finally {
      setSavingKey(null);
    }
  };

  if (loading) {
    return (
      <SectionCard
        icon={Bell}
        title="Notification preferences"
        description="Choose which notifications you receive."
      >
        <div className="space-y-3">
          {PREF_DEFS.map((d) => (
            <div
              key={d.key}
              className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2.5"
            >
              <span className="text-[13px] text-[var(--text-muted)]">
                {d.label}
              </span>
              <span className="h-6 w-10 animate-pulse rounded-full bg-[var(--border)]" />
            </div>
          ))}
        </div>
      </SectionCard>
    );
  }

  return (
    <SectionCard
      icon={Bell}
      title="Notification preferences"
      description="Choose which notifications you receive. Mentions always override a muted category when you are @mentioned."
    >
      <div className="space-y-2">
        {PREF_DEFS.map((d) => {
          const checked = Boolean(prefs?.[d.key]);
          const isSaving = savingKey === d.key;
          return (
            <div
              key={d.key}
              className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2.5 transition-colors"
            >
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-medium leading-tight text-[var(--text-primary)]">
                  {d.label}
                  <span className="ml-2 text-[11px] font-normal text-[var(--text-muted)]">
                    {checked ? "ON" : "OFF"}
                  </span>
                </p>
                {d.hint && (
                  <p className="mt-0.5 text-[11px] leading-tight text-[var(--text-muted)]">
                    {d.hint}
                  </p>
                )}
              </div>
              <Switch
                checked={checked}
                ariaLabel={`${d.label} notifications`}
                disabled={isSaving}
                onCheckedChange={(v) => handleToggle(d.key, v)}
              />
            </div>
          );
        })}
        {error && (
          <p className="px-1 text-[12px] text-[var(--destructive)]">{error}</p>
        )}
      </div>
    </SectionCard>
  );
}

const SOUND_CATEGORY_DEFS = [
  {
    key: "messageSent",
    label: "Message Sent",
    hint: "Short swoop when your message goes out",
  },
  {
    key: "messageReceived",
    label: "Message Received",
    hint: "Soft pop for arrivals in the open chat",
  },
  {
    key: "directMessages",
    label: "Direct Messages",
    hint: "New DM when you're not reading it",
  },
  {
    key: "mentions",
    label: "Mentions",
    hint: "When you're @mentioned in a group or space",
  },
  {
    key: "groupMessages",
    label: "Group Messages",
    hint: "Only while the tab is in the background",
  },
  {
    key: "spaceMessages",
    label: "Space Messages",
    hint: "Only while the tab is in the background",
  },
  {
    key: "friendRequests",
    label: "Friend Requests",
    hint: "Incoming requests and acceptances",
  },
];

function SoundsSection() {
  const [prefs, setPrefs] = useState(() => getSoundPrefs());

  const handleToggle = (key, nextVal) => {
    setPrefs(setSoundPrefs({ [key]: nextVal }));
  };

  return (
    <SectionCard
      icon={Volume2}
      title="Sounds"
      description="Play a short chime when a message or request arrives. These switches are the audio layer only — Notification preferences control the in-app list and browser push."
    >
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2.5 transition-colors">
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-medium leading-tight text-[var(--text-primary)]">
              Notification sounds
              <span className="ml-2 text-[11px] font-normal text-[var(--text-muted)]">
                {prefs.enabled ? "ON" : "OFF"}
              </span>
            </p>
            <p className="mt-0.5 text-[11px] leading-tight text-[var(--text-muted)]">
              Master switch for every cue below
            </p>
          </div>
          <Switch
            checked={prefs.enabled}
            ariaLabel="Notification sounds"
            onCheckedChange={(v) =>
              setPrefs(v ? setSoundsEnabled(true) : setSoundsEnabled(false))
            }
          />
        </div>
        <div
          className={`space-y-2 transition-opacity ${
            prefs.enabled ? "" : "pointer-events-none opacity-40"
          }`}
        >
          {SOUND_CATEGORY_DEFS.map((d) => {
            const checked = Boolean(prefs[d.key]);
            return (
              <div
                key={d.key}
                className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2.5 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-medium leading-tight text-[var(--text-primary)]">
                    {d.label}
                    <span className="ml-2 text-[11px] font-normal text-[var(--text-muted)]">
                      {checked ? "ON" : "OFF"}
                    </span>
                  </p>
                  {d.hint && (
                    <p className="mt-0.5 text-[11px] leading-tight text-[var(--text-muted)]">
                      {d.hint}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => previewCue(d.key)}
                    aria-label={`Play ${d.label} sound`}
                    title="Play a preview"
                    className="flex size-8 items-center justify-center rounded-full border border-[var(--border)] text-[var(--text-muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--text-primary)]"
                  >
                    <Play className="h-3.5 w-3.5" />
                  </button>
                  <Switch
                    checked={checked}
                    ariaLabel={`${d.label} sound`}
                    onCheckedChange={(v) => handleToggle(d.key, v)}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </SectionCard>
  );
}

function BadgeSection() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const me = getSession();
    setUser(me);
    setLoading(false);
  }, []);

  const handleToggle = async (nextVal) => {
    if (!user) return;
    const prev = user.showBadge;
    setUser((u) => ({ ...u, showBadge: nextVal }));
    setSaving(true);
    try {
      const updated = await apiPatch("/api/v1/users/me", {
        showBadge: nextVal,
      });
      setUser(updated);
      setSession(updated, getToken());
    } catch {
      setUser((u) => ({ ...u, showBadge: prev }));
    } finally {
      setSaving(false);
    }
  };

  if (loading || !user?.verified) return null;

  return (
    <SectionCard
      icon={user.showBadge ? Eye : EyeOff}
      title="Verification badge"
      description="Control whether the verified badge is shown on your public profile."
    >
      <div className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2.5">
        <div className="flex items-center gap-2.5">
          <VerifiedBadge size="sm" decorative />
          <span className="text-[13px] font-medium text-[var(--text-primary)]">
            Show badge
          </span>
        </div>
        <Switch
          checked={user.showBadge !== false}
          ariaLabel="Toggle verification badge"
          disabled={saving}
          onCheckedChange={handleToggle}
        />
      </div>
    </SectionCard>
  );
}

// Blocked-users management: who you've blocked, with one-tap unblock. Lives in
// Settings because that's the one place in /app you can reach regardless of
// whether the blocked person still has a conversation open with you.
function BlockedUsersSection() {
  const [blocked, setBlocked] = useState(null); // null = loading
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    apiGet("/api/v1/users/blocked")
      .then((data) => {
        if (active) setBlocked(Array.isArray(data) ? data : []);
      })
      .catch((err) => {
        if (active) {
          setBlocked([]);
          setError(err?.message || "Could not load blocked users");
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const handleUnblock = async (user) => {
    if (!user?.id || busyId) return;
    setBusyId(user.id);
    setError(null);
    try {
      await apiPost(`/api/v1/users/${user.id}/unblock`, {});
      // The server also emits conversation:updated to any open DM, so a
      // chat panel with this person re-enables itself on its own.
      setBlocked((prev) => prev.filter((u) => u.id !== user.id));
    } catch (err) {
      setError(err?.message || "Could not unblock user");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <SectionCard
      icon={ShieldBan}
      title="Blocked users"
      description="Blocked people can't DM you, see your presence, or message you in shared spaces. Unblock to reconnect."
    >
      {blocked === null ? (
        <div className="space-y-2">
          {[0, 1].map((i) => (
            <div
              key={i}
              className="flex h-14 animate-pulse items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3"
            />
          ))}
        </div>
      ) : blocked.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[var(--border)] px-3 py-5 text-center">
          <p className="text-[12px] text-[var(--text-muted)]">
            Nobody is blocked right now. When you block someone they'll appear
            here so you can manage it later.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {blocked.map((u) => (
            <div
              key={u.id}
              className="flex items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2.5"
            >
              <Avatar
                name={u.displayName || u.username || "?"}
                avatarStyle={u.avatarStyle}
                url={u.avatarUrl}
                size="sm"
                isPlus={Boolean(u.isPlus)}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium text-[var(--text-primary)]">
                  {u.displayName || u.username}
                </p>
                {u.username && (
                  <p className="truncate text-[11px] text-[var(--text-muted)]">
                    @{u.username}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => handleUnblock(u)}
                disabled={busyId === u.id}
                className="flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--border)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-muted)] transition-colors duration-150 hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-50"
              >
                {busyId === u.id ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <UserCheck className="h-3.5 w-3.5" />
                )}
                Unblock
              </button>
            </div>
          ))}
        </div>
      )}
      {error && (
        <p className="mt-2 text-[12px] text-[var(--destructive)]">{error}</p>
      )}
    </SectionCard>
  );
}

function ProfilePrivacySection() {
  const [prefs, setPrefs] = useState(null);
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    apiGet("/api/v1/users/me")
      .then((d) => {
        if (!active) return;
        setPrefs({
          showOnline: d?.privacyPreferences?.showOnline ?? true,
          showJoinedDate: d?.privacyPreferences?.showJoinedDate ?? true,
          showSocialLinks: d?.privacyPreferences?.showSocialLinks ?? true,
        });
      })
      .catch((err) => {
        if (active) setError(err?.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const toggle = async (key, val) => {
    const prev = prefs[key];
    setPrefs((p) => ({ ...p, [key]: val }));
    setSavingKey(key);
    try {
      const res = await apiPatch("/api/v1/users/me/privacy", { [key]: val });
      setPrefs((p) => ({ ...p, [key]: res[key] ?? val }));
      const me = getSession();
      if (me) {
        me.privacyPreferences = {
          ...(me.privacyPreferences || {}),
          [key]: res[key] ?? val,
        };
        setSession(me, getToken());
      }
    } catch (err) {
      setPrefs((p) => ({ ...p, [key]: prev }));
      setError(err?.message);
    } finally {
      setSavingKey(null);
    }
  };

  if (loading)
    return (
      <SectionCard
        icon={Eye}
        title="Profile privacy"
        description="Choose what others see on your public profile."
      >
        <div className="h-14 animate-pulse rounded-lg bg-[var(--hover)]" />
      </SectionCard>
    );

  const defs = [
    {
      key: "showOnline",
      label: "Show online & last active",
      hint: "Others see 'Online' or 'active X ago'",
    },
    {
      key: "showJoinedDate",
      label: "Show joined date",
      hint: "'Joined June 2024' on your profile",
    },
    {
      key: "showSocialLinks",
      label: "Show social links & GitHub graph",
      hint: "X, Instagram, YouTube, website chips + contribution graph",
    },
  ];
  return (
    <SectionCard
      icon={Eye}
      title="Profile privacy"
      description="Control what’s visible to anyone visiting your profile."
    >
      <div className="space-y-2">
        {defs.map((d) => {
          const checked = Boolean(prefs?.[d.key]);
          return (
            <div
              key={d.key}
              className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2.5"
            >
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-medium text-[var(--text-primary)]">
                  {d.label}{" "}
                  <span className="ml-2 text-[11px] font-normal text-[var(--text-muted)]">
                    {checked ? "ON" : "OFF"}
                  </span>
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">{d.hint}</p>
              </div>
              <Switch
                checked={checked}
                ariaLabel={d.label}
                disabled={savingKey === d.key}
                onCheckedChange={(v) => toggle(d.key, v)}
              />
            </div>
          );
        })}
        {error && (
          <p className="text-[12px] text-[var(--destructive)]">{error}</p>
        )}
      </div>
    </SectionCard>
  );
}

function isPlusUser(user) {
  if (typeof isPlusUserLib === "function") return isPlusUserLib(user);
  if (!user || user.plan !== "plus") return false;
  const exp = user.planExpiresAt ? new Date(user.planExpiresAt).getTime() : null;
  if (exp != null && Number.isFinite(exp) && exp < Date.now()) return false;
  return true;
}

function UpgradeToProCard() {
  const router = useRouter();
  const [user, setUser] = useState(null);

  useEffect(() => {
    setUser(getSession());
    const onStorage = () => setUser(getSession());
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  if (isPlusUser(user)) return null;

  return (
    <MovingBorder
      radius={14}
      duration={3.5}
      onClick={() => router.push("/plus")}
      aria-label="Upgrade to Pro"
      className="w-full !h-auto !p-px text-left [&>span:last-child]:!justify-start [&>span:last-child]:!bg-[var(--bg-surface)] [&>span:last-child]:!px-4 [&>span:last-child]:!py-3"
    >
      <span className="flex w-full items-center gap-3 text-left">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#a78bfa]/15 text-[#a78bfa]">
          <Crown className="h-4 w-4" strokeWidth={2} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-[13px] font-semibold leading-tight text-[var(--text-primary)]">
            Upgrade to Pro
            <span className="rounded-full bg-[#a78bfa] px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
              ₹49/mo
            </span>
          </span>
          <span className="block text-[11px] leading-tight text-[var(--text-muted)]">
            Unlock Plus — custom banners, effects & more
          </span>
        </span>
        <Sparkles className="h-4 w-4 shrink-0 text-[#a78bfa]" strokeWidth={1.8} />
      </span>
    </MovingBorder>
  );
}

export function SettingsPanel() {
  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        <div className="space-y-3">
          <UpgradeToProCard />
          <BadgeSection />
          <VerificationSection />
          <TwoFactorSection />
          <ProfilePrivacySection />
          <BlockedUsersSection />
          <NotificationsSection />
          <SoundsSection />
        </div>
      </div>
    </div>
  );
}

export default SettingsPanel;
