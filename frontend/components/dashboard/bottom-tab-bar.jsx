"use client";

import { CircleDashed, Layers, Menu, MessageCircle, Users } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

// Mobile bottom navigation: floating pill bar with the primary destinations.
// Settings, Profile and more live behind the "Menu" tab.
const TABS = [
  { id: "chats", label: "Chats", icon: MessageCircle },
  { id: "status", label: "Status", icon: CircleDashed },
  { id: "groups", label: "Groups", icon: Users },
  { id: "spaces", label: "Spaces", icon: Layers },
  { id: "menu", label: "Menu", icon: Menu },
];

const EASE = [0.22, 1, 0.36, 1];

export function BottomTabBar({ active, onChange, unread }) {
  const reduce = useReducedMotion();
  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-3 bottom-[max(env(safe-area-inset-bottom),0.625rem)] z-20 flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--bg-elevated)]/90 p-1.5 shadow-[0_12px_32px_-8px_rgba(0,0,0,0.55)] backdrop-blur-xl supports-[backdrop-filter]:bg-[var(--bg-elevated)]/80"
    >
      {TABS.map((tab) => {
        const Icon = tab.icon;
        const isActive = active === tab.id;
        const hasUnread = Boolean(unread?.[tab.id]);
        return (
          <button
            key={tab.id}
            type="button"
            aria-current={isActive ? "page" : undefined}
            aria-label={tab.label}
            onClick={() => onChange?.(tab.id)}
            className={cn(
              "relative flex min-h-11 flex-1 items-center justify-center rounded-full transition-colors duration-200",
              isActive
                ? "text-[var(--text-primary)]"
                : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            )}
          >
            {isActive && (
              <motion.span
                layoutId="mobile-tab-pill"
                aria-hidden="true"
                className="absolute inset-0 rounded-full bg-[var(--hover)]"
                transition={reduce ? { duration: 0 } : { duration: 0.28, ease: EASE }}
              />
            )}
            <span className="relative z-10">
              <Icon
                className="h-5 w-5"
                strokeWidth={isActive ? 2.2 : 1.8}
              />
              {hasUnread && (
                <span className="absolute -right-1 -top-0.5 size-2.5 rounded-full bg-[#ff3b30] ring-2 ring-[var(--bg-elevated)]" aria-hidden="true" />
              )}
            </span>
          </button>
        );
      })}
    </nav>
  );
}

export default BottomTabBar;
