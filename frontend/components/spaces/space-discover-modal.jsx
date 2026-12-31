"use client";
import { Link2, Search, SearchX, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { apiGet, apiPost } from "@/lib/api";
import { SPACE_CATEGORIES } from "@/lib/space-categories";
import { SpaceCard } from "./space-card";
import { useIsDesktop } from "@/lib/use-breakpoint";
import { motion, useReducedMotion } from "motion/react";

const ALL_CATEGORY = { id: "All", label: "All" };

export function SpaceDiscoverModal({ open, onClose, onJoined, invitePrefill }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [spaces, setSpaces] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [joiningId, setJoiningId] = useState(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteCode, setInviteCode] = useState("");
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteError, setInviteError] = useState(null);
  const [inviteNotice, setInviteNotice] = useState(null);
  const isDesktop = useIsDesktop();
  const reduce = useReducedMotion();
  const EASE = [0.22, 1, 0.36, 1];
  const reqRef = useRef(0);

  const fetchSpaces = async (q, cat) => {
    const reqId = ++reqRef.current;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (cat && cat !== "All") params.set("category", cat);
      const data = await apiGet(`/api/v1/spaces/discover?${params.toString()}`);
      if (reqId !== reqRef.current) return;
      setSpaces(Array.isArray(data) ? data : []);
    } catch (e) {
      if (reqId !== reqRef.current) return;
      setError(e?.message || "Could not load spaces");
      setSpaces([]);
    } finally {
      if (reqId === reqRef.current) setLoading(false);
    }
  };

  // When the shell hands us an invite code (e.g. a deep link that failed),
  // open the invite field prefilled so the join can be retried in place.
  useEffect(() => {
    if (!open) return;
    if (invitePrefill?.code) {
      setInviteOpen(true);
      setInviteCode(invitePrefill.code);
      setInviteNotice(
        invitePrefill.message ||
          "This is an invite link — paste the code below to join the Space."
      );
    } else {
      setInviteOpen(false);
      setInviteCode("");
      setInviteNotice(null);
    }
    setInviteError(null);
  }, [open, invitePrefill]);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => fetchSpaces(query, category), 300);
    return () => clearTimeout(t);
  }, [open, query, category]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleJoin = async (spaceId) => {
    setJoiningId(spaceId);
    setError(null);
    try {
      const space = await apiPost(`/api/v1/spaces/${spaceId}/join`, {});
      onJoined?.(space);
      onClose();
    } catch (e) {
      setError(e?.message || "Could not join space");
    } finally { setJoiningId(null); }
  };

  const joinByInvite = async () => {
    const code = inviteCode.trim();
    if (!code) return;
    setInviteBusy(true);
    setInviteError(null);
    try {
      const space = await apiPost(
        `/api/v1/spaces/join/${encodeURIComponent(code)}`,
        {}
      );
      onJoined?.(space);
      setInviteOpen(false);
      setInviteCode("");
      onClose();
    } catch (e) {
      setInviteError(
        e?.message || "Could not join — check the invite code and try again."
      );
    } finally {
      setInviteBusy(false);
    }
  };

  const hasFilters = query.trim() !== "" || category !== "All";
  const clearFilters = () => {
    setQuery("");
    setCategory("All");
  };

  const header = (
    <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-4">
      <div>
        <h2 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">Discover Spaces</h2>
        <p className="text-[12px] text-[var(--text-muted)]">Find and join public spaces</p>
      </div>
      <button type="button" onClick={onClose} aria-label="Close" className="flex size-9 items-center justify-center rounded-full border border-[var(--border)] text-[var(--text-muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--text-primary)]">
        <X className="w-5 h-5" />
      </button>
    </div>
  );

  const inner = (
    <>
      <label className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2.5 transition-colors focus-within:border-[var(--accent)]">
        <Search className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search public spaces"
          aria-label="Search public spaces"
          className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label="Clear search"
            className="flex size-6 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </label>

      <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none" role="group" aria-label="Space categories">
        {[ALL_CATEGORY, ...SPACE_CATEGORIES].map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={category === c.id}
            onClick={() => setCategory(c.id)}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-[12px] font-medium transition-colors ${category === c.id ? "border-transparent bg-[var(--accent)] text-[var(--on-accent)]" : "border-[var(--border)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:bg-[var(--hover)] hover:text-[var(--text-primary)]"}`}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div className="flex flex-col">
        <button
          type="button"
          onClick={() => {
            setInviteOpen((v) => !v);
            setInviteError(null);
            setInviteNotice(null);
          }}
          className="inline-flex items-center gap-1.5 self-start text-[12px] font-medium text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
        >
          <Link2 className="h-3.5 w-3.5" />
          {inviteOpen ? "Hide invite field" : "Have an invite code? Join a private Space"}
        </button>
        {inviteOpen && (
          <div className="mt-2 flex flex-col gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] p-3">
            {inviteNotice && (
              <p className="text-[12px] text-[var(--text-muted)]">{inviteNotice}</p>
            )}
            <div className="flex items-center gap-2">
              <input
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toLowerCase().replace(/[^a-f0-9]/g, "").slice(0, 12))}
                onKeyDown={(e) => {
                  if (e.key === "Enter") joinByInvite();
                }}
                placeholder="Invite code (12 characters)"
                aria-label="Space invite code"
                className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--bg-base)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
              />
              <button
                type="button"
                onClick={joinByInvite}
                disabled={inviteBusy || inviteCode.trim().length < 12}
                className="shrink-0 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-[12px] font-semibold text-[var(--on-accent)] transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                {inviteBusy ? "Joining…" : "Join"}
              </button>
            </div>
            {inviteError && (
              <p className="text-[12px] text-[var(--destructive)]">{inviteError}</p>
            )}
          </div>
        )}
      </div>

      {error && (
        <p className="rounded-lg border border-[var(--destructive)]/30 bg-[var(--destructive)]/10 px-3 py-2 text-[12px] text-[var(--destructive)]">
          {error}
        </p>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" aria-busy="true" aria-label="Loading spaces">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-[168px] animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)]" />
          ))}
        </div>
      ) : spaces.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-10 text-center">
          <span className="flex size-11 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--text-muted)]">
            <SearchX className="h-5 w-5" />
          </span>
          <p className="text-sm font-medium text-[var(--text-primary)]">No public spaces found</p>
          <p className="max-w-xs text-[12px] leading-relaxed text-[var(--text-muted)]">
            {query
              ? `Nothing matches "${query.trim()}". Try a different search.`
              : category !== "All"
                ? `No public ${category} spaces yet.`
                : "Public spaces will show up here once people create them."}
          </p>
          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="mt-1 rounded-full border border-[var(--border)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-[12px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--hover)]"
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <>
          <p className="text-[12px] text-[var(--text-muted)]">
            <span className="tabular-nums">{spaces.length}</span> public {spaces.length === 1 ? "space" : "spaces"}
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {spaces.map((s) => (
              <SpaceCard
                key={s.id}
                space={s}
                joining={joiningId === s.id}
                onJoin={() => handleJoin(s.id)}
              />
            ))}
          </div>
        </>
      )}
    </>
  );

  if (!isDesktop) {
    return (
      <div className="fixed inset-0 z-50 flex items-end justify-center">
        <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 bg-black/50 backdrop-blur-sm" />
        <motion.div role="dialog" aria-modal="true" aria-label="Discover spaces" initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={reduce ? { duration: 0 } : { duration: 0.28, ease: EASE }} className="relative z-10 flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-[var(--border)] bg-[var(--bg-elevated)] shadow-[0_24px_60px_-20px_rgba(0,0,0,0.45)]">
          <div className="mx-auto mt-3 h-1.5 w-9 shrink-0 rounded-full bg-[var(--border)]" aria-hidden="true" />
          {header}
          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 pb-[max(env(safe-area-inset-bottom),1rem)]">{inner}</div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
      <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 bg-black/50 backdrop-blur-sm" />
      <div role="dialog" aria-modal="true" aria-label="Discover spaces" className="relative z-10 flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] shadow-[0_24px_60px_-20px_rgba(0,0,0,0.45)]">
        {header}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">{inner}</div>
      </div>
    </div>
  );
}
export default SpaceDiscoverModal;
