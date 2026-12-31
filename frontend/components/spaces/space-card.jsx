"use client";
import Image from "next/image";
import { Hash, Loader2, Users } from "lucide-react";
import { Avatar } from "@/components/dashboard/avatar";

export function SpaceCard({ space, onJoin, joining = false }) {
  return (
    <div className="group flex w-full flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] transition-colors hover:border-[var(--accent)]/40">
      <div className="relative h-16 w-full overflow-hidden bg-[var(--bg-elevated)]">
        {space.banner ? (
          <Image
            src={space.banner}
            alt=""
            aria-hidden="true"
            fill
            unoptimized
            sizes="400px"
            className="object-cover"
          />
        ) : null}
      </div>
      <div className="flex flex-1 flex-col p-4">
        <div className="-mt-8 flex items-end justify-between gap-3">
          <div className="rounded-xl border-2 border-[var(--bg-surface)] bg-[var(--bg-surface)]">
            <Avatar name={space.name} url={space.avatarUrl} size="lg" />
          </div>
          <span className="mb-1 shrink-0 rounded-full border border-[var(--border)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-muted)]">
            {space.category}
          </span>
        </div>
        <h3 className="mt-3 truncate text-sm font-semibold tracking-tight text-[var(--text-primary)]">
          {space.name}
        </h3>
        <p className="mt-1 line-clamp-2 min-h-[2.5rem] text-[12px] leading-relaxed text-[var(--text-muted)]">
          {space.description || "No description"}
        </p>
        <div className="mt-auto flex items-center justify-between gap-3 pt-3">
          <span className="flex items-center gap-1.5 text-[12px] tabular-nums text-[var(--text-muted)]">
            <Users className="h-3.5 w-3.5 shrink-0" /> {space.memberCount} members
            <Hash className="ml-1 h-3 w-3 shrink-0" /> {space.channelCount}
          </span>
          <button
            type="button"
            onClick={onJoin}
            disabled={joining}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--accent)] px-3.5 py-1.5 text-[12px] font-semibold text-[var(--on-accent)] transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {joining ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Joining
              </>
            ) : (
              "Join"
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
export default SpaceCard;
