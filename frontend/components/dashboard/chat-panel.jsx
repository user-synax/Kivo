"use client";

import {
  ArrowDown,
  ArrowUp,
  Ban,
  BarChart3,
  Bookmark,
  Bot,
  CheckCheck,
  ChevronLeft,
  Clock,
  Copy,
  Forward,
  LayoutGrid,
  Lock,
  MessageCircle,
  MessageSquareText,
  Mic,
  MoreVertical,
  Palette,
  Paperclip,
  Phone,
  Pin,
  Plus,
  Reply,
  Search,
  Send,
  ShieldBan,
  Smile,
  Sparkles,
  Trash,
  User,
  UserMinus,
  Users,
  Video,
  X,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import dynamic from "next/dynamic";

// Secondary chat surfaces load on demand, not in the first chat bundle.
const AiAssist = dynamic(
  () => import("@/components/ai/ai-assist").then((m) => m.AiAssist),
  { ssr: false },
);
const ScheduledPicker = dynamic(
  () =>
    import("@/components/chat/scheduled-picker").then(
      (m) => m.ScheduledPicker,
    ),
  { ssr: false },
);
const ChatMediaDrawer = dynamic(
  () =>
    import("@/components/dashboard/chat-media-drawer").then(
      (m) => m.ChatMediaDrawer,
    ),
  { ssr: false },
);
const ConversationLookModal = dynamic(
  () =>
    import("@/components/dashboard/conversation-look-modal").then(
      (m) => m.ConversationLookModal,
    ),
  { ssr: false },
);
import { CallChip, parseCallChip } from "@/components/calls/call-chip";
import { useCalls } from "@/components/calls/call-provider";
import { UploadPreview } from "@/components/chat/attachments";
import { EditHistoryModal } from "@/components/chat/edit-history-modal";
import { Avatar } from "@/components/dashboard/avatar";
import { EmojiPicker } from "@/components/dashboard/emoji-picker";
import { MessageBubble } from "@/components/dashboard/message-bubble";
import { ThreadPanel } from "@/components/dashboard/thread-panel";
import { MentionAutocomplete } from "@/components/mentions/mention-autocomplete";
import { PollCreateModal } from "@/components/polls/poll-create-modal";
import { ProfileDrawer } from "@/components/profile/profile-drawer";
import { useSocket } from "@/components/socket-provider";
import { useTheme } from "@/components/theme-provider";
import { RichEmptyState } from "@/components/ui/empty-state";
import { StreamingText } from "@/components/ui/streaming-text";
import { ThinkingIndicator } from "@/components/ui/thinking-indicator";
import { summarizeMessages } from "@/lib/ai";
import { apiDelete, apiGet, apiPatch, apiPost } from "@/lib/api";
import { getSession } from "@/lib/auth";
import {
  getCachedMessages,
  mergeCachedMessage,
  setCachedMessages,
} from "@/lib/cache";
import { fetchCallStatus } from "@/lib/calls";
import {
  dayKey,
  formatDayDivider,
  formatTime,
  otherParticipant,
  participantAvatarName,
  participantName,
} from "@/lib/chat";
import { resolveChatLook, wallpaperCss } from "@/lib/chat-style";
import { copyText, messageText } from "@/lib/clipboard";
import { isPlusUser } from "@/lib/plus";
import {
  getCustomEmojis,
  getMergedEmojis,
  invalidateEmojiCache,
  isCustomReaction,
} from "@/lib/custom-emoji";
import { clearDraft, draftsKey, loadDraft, saveDraft } from "@/lib/drafts";
import { preloadEmo, suggestEmojis } from "@/lib/emo";
import { useLiveLastActive } from "@/lib/last-active";
import { playMessageSent } from "@/lib/sound";
import {
  enqueueOutbox,
  getOutboxSnapshot,
  getPendingOutbox,
  removeOutbox,
  setOutboxStatus,
  subscribeOutbox,
} from "@/lib/outbox";
import { cssVarsForColors, customIsActive, derivePalette } from "@/lib/theme";
import { useIsDesktop } from "@/lib/use-breakpoint";
import { uploadSingleFileObject, useFileUpload } from "@/lib/use-file-upload";
import { usernameColorClass, usernameColorStyle } from "@/lib/username-colors";

const TYPING_IDLE_MS = 1500;
// Messages from the same sender within this window are visually grouped.
const GROUP_WINDOW_MS = 60000;

function SwipeToReply({ children, onReply, enabled }) {
  const [offset, setOffset] = useState(0);
  const startRef = useRef(null);
  const lockRef = useRef(null); // null | 'h' | 'v'

  if (!enabled) return children;

  const onTouchStart = (e) => {
    const t = e.touches[0];
    if (!t) return;
    startRef.current = { x: t.clientX, y: t.clientY };
    lockRef.current = null;
  };
  const onTouchMove = (e) => {
    if (!startRef.current) return;
    const t = e.touches[0];
    if (!t) return;
    const dx = t.clientX - startRef.current.x;
    const dy = t.clientY - startRef.current.y;

    // direction lock — decide once
    if (lockRef.current === null) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
        lockRef.current = "v";
        return;
      }
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.1) {
        lockRef.current = "h";
      } else {
        return;
      }
    }
    if (lockRef.current === "v") return;

    // horizontal swipe — only right swipe triggers reply
    if (dx > 0) {
      // prevent parent panel drag / browser back swipe and keep scroll locked
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      const clamped = Math.max(0, Math.min(dx, 80));
      setOffset(clamped);
    } else {
      // left swipe on bubble — don't show reply affordance, let it stay at 0
      setOffset(0);
    }
  };
  const onTouchEnd = (e) => {
    if (!startRef.current) return;
    const shouldReply = offset > 45 && lockRef.current === "h";
    if (shouldReply) {
      e.stopPropagation();
      onReply();
      if (navigator.vibrate) navigator.vibrate(20);
    }
    setOffset(0);
    startRef.current = null;
    lockRef.current = null;
  };
  const onTouchCancel = () => {
    setOffset(0);
    startRef.current = null;
    lockRef.current = null;
  };

  return (
    <div
      className="relative w-full touch-pan-y"
      style={{ touchAction: "pan-y" }}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchCancel}
    >
      <div
        className="absolute inset-y-0 left-1 flex items-center"
        style={{
          opacity: Math.min(offset / 45, 1),
          transform: `scale(${Math.min(offset / 45, 1)})`,
        }}
      >
        <div className="flex size-7 items-center justify-center rounded-full bg-[var(--accent)] text-white shadow">
          <Reply className="h-3.5 w-3.5" />
        </div>
      </div>
      <div
        className="relative"
        style={{
          transform: `translateX(${offset}px)`,
          transition:
            offset === 0
              ? "transform 200ms cubic-bezier(0.22,1,0.36,1)"
              : "none",
        }}
      >
        {children}
      </div>
    </div>
  );
}

function CustomEmojiAutocomplete({
  emojis = [],
  query = "",
  selectedIndex = 0,
  onSelect,
}) {
  const filtered = (emojis || [])
    .filter((e) => {
      if (!query) return true;
      return e.name.toLowerCase().includes(query.toLowerCase());
    })
    .slice(0, 8);
  if (filtered.length === 0) return null;
  return (
    <div
      id="kivo-emoji-autocomplete"
      className="absolute bottom-[calc(100%+8px)] left-0 z-50 max-h-56 min-w-[260px] max-w-[320px] overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] p-1.5 shadow-2xl backdrop-blur-xl"
    >
      <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
        Custom Emoji
      </div>
      {filtered.map((e, index) => {
        const isSelected = index === selectedIndex;
        return (
          <button
            key={e.id}
            type="button"
            onMouseDown={(ev) => {
              ev.preventDefault();
              onSelect?.(e);
            }}
            className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left text-xs transition-colors ${isSelected ? "bg-[var(--accent)]/15 text-[var(--accent)] font-medium" : "text-[var(--text-primary)] hover:bg-[var(--hover)]"}`}
          >
            <img
              src={e.url}
              alt={`:${e.name}:`}
              width={16}
              height={16}
              className="size-4 shrink-0 object-contain"
              loading="lazy"
              decoding="async"
            />
            <span className="truncate font-medium">:{e.name}:</span>
          </button>
        );
      })}
    </div>
  );
}

// Online / Offline status label — uses the transitions-dev text-states-swap:
// the keyed span remounts on change so it blur-rises in (reduced-motion safe).
// When offline shows "active X min/hour/day ago" and ticks live every minute.
function StatusText({ online, lastActiveAt }) {
  const label = useLiveLastActive(lastActiveAt, online);
  return (
    <span key={label} className="t-text-swap">
      {label}
    </span>
  );
}

function EmptyState() {
  return (
    <div className="flex h-full flex-col items-center justify-center bg-[var(--bg-base)] px-6">
      <RichEmptyState
        icon={MessageCircle}
        title="Select a conversation to start chatting"
        hint="Pick a chat from the list — or find a friend and say hello."
      />
    </div>
  );
}

// Simple Telegram-style empty state for the Saved Messages self-chat. Renders
// over the wallpaper (transparent so the cozy background shows through).
function SavedSelfEmpty({ username }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <span
        aria-hidden="true"
        className="flex size-16 items-center justify-center rounded-full bg-black/55 text-white shadow-xl ring-1 ring-white/15 backdrop-blur-md"
      >
        <Bookmark className="h-7 w-7" strokeWidth={1.6} />
      </span>
      <h3 className="mt-4 text-[19px] font-semibold tracking-tight text-[var(--text-primary)] [text-shadow:0_1px_12px_rgba(0,0,0,0.45)]">
        Saved Messages
      </h3>
      <p className="mt-1.5 max-w-[300px] text-[13px] leading-relaxed text-[var(--text-muted)] [text-shadow:0_1px_8px_rgba(0,0,0,0.45)]">
        Save notes, links, and reminders for yourself
        {username ? `, ${username}` : ""}.
      </p>
    </div>
  );
}

// Centered, non-interactive info chip for system notices (e.g. a member was
// removed from a group). Renders in the middle of the chat column.
function SystemNotice({ content }) {
  return (
    <div className="my-2 flex justify-center px-2">
      <span className="max-w-[90%] rounded-full border border-[var(--border)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-center text-[12px] text-[var(--text-muted)]">
        {content}
      </span>
    </div>
  );
}

function NewMessagesSeparator() {
  return (
    <div
      className="my-4 flex items-center gap-3"
      role="separator"
      aria-label="New messages"
    >
      <div className="h-px flex-1 bg-[var(--border)]" />
      <span className="rounded-full border border-[var(--accent)]/30 bg-[var(--accent)]/10 px-3 py-1 text-[11px] font-semibold tracking-wide text-[var(--accent)]">
        New messages
      </span>
      <div className="h-px flex-1 bg-[var(--border)]" />
    </div>
  );
}

// Sticky day divider ("Today" / "Yesterday" / "Monday" / "Mar 4") — same
// visual language as the New-messages separator but neutral, so long
// histories scan without extra chrome.
function DateDivider({ ts }) {
  const label = formatDayDivider(ts);
  if (!label) return null;
  return (
    <div
      className="my-4 flex items-center gap-3"
      role="separator"
      aria-label={label}
    >
      <div className="h-px flex-1 bg-[var(--border)]" />
      <span className="rounded-full border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-1 text-[11px] font-medium tracking-wide text-[var(--text-muted)]">
        {label}
      </span>
      <div className="h-px flex-1 bg-[var(--border)]" />
    </div>
  );
}

// Compact "n min/h/d ago" for thread chips under root messages.
function timeAgoShort(ts) {
  if (!ts) return "";
  const diff = Date.now() - new Date(ts).getTime();
  if (diff < 45_000) return "now";
  const mins = Math.floor(diff / 60_000);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d`;
  return "";
}

// Read-receipt state for the current user's own messages. Group chats don't show
// per-recipient receipts, so this is effectively DM-only.
function receiptState(message, userId, otherId) {
  if (message.senderId !== userId) return null;
  const read = otherId && message.readBy?.some((r) => r.userId === otherId);
  const delivered =
    otherId && message.deliveredTo?.some((id) => id === otherId);
  if (read) return "read";
  if (delivered) return "delivered";
  return "sent";
}

// Memoized message-list rows. ChatPanel holds ~40 state hooks, so unrelated
// re-renders (composer keystrokes, scroll-pill, typing indicator, presence)
// used to re-execute the per-message loop and re-render every MessageBubble.
// This memo boundary skips the whole list unless a row-affecting prop changed:
// `messages`, thread chips, unread separator, presence, edit/reaction/select
// state, or the viewport size. Handlers + per-conversation context travel in
// `ctx`, a ref object mutated in place each ChatPanel render, so its identity
// (and therefore the memo) stays stable while rows always call the freshest
// closures when they do re-render.
const MessageRows = React.memo(function MessageRows({
  messages,
  threadSummaries,
  onlineUsers,
  firstUnreadId,
  editingId,
  editText,
  replyingToId,
  selectMode,
  selectedIds,
  blockBusy,
  isMobile,
  ctx,
  searchQuery,
  activeSearchId,
  customEmojiMap,
  customEmojiById,
}) {
  const a = ctx.current;
  const { userId, otherId, isGroup, isChannel, isDm, bubbleStyle } = a;
  const isCozy = bubbleStyle === "cozy";

  // Presence lookup from the onlineUsers prop (its identity change is what
  // triggers this list to re-render when peers come/go, refreshing rings).
  const isUserOnline = (uid) => {
    if (!uid) return false;
    const str = uid.toString();
    if (str === userId) return true;
    return onlineUsers.has(str);
  };

  // O(n) id → message index for reply lookups. The old inline
  // `messages.find(...)` inside the map was O(n²) once history grew.
  const byId = new Map();
  for (const msg of messages) byId.set(msg.id, msg);

  const senderName = (senderId) => {
    const s = a.membersById[senderId];
    return s ? participantName(s) : "Unknown";
  };
  const senderAvatar = (senderId) => {
    const s = a.membersById[senderId];
    return s
      ? { avatarStyle: s.avatarStyle, avatarUrl: s.avatarUrl, isPlus: s.isPlus }
      : { avatarStyle: null, avatarUrl: null, isPlus: false };
  };

  return messages.map((m, i) => {
    const mine = m.senderId === userId;
    const isFirstUnread = m.id === firstUnreadId;
    const prevMsg = i > 0 ? messages[i - 1] : null;
    const showDateDivider =
      i === 0 || dayKey(m.createdAt) !== dayKey(prevMsg?.createdAt);
    if (m.type === "system") {
      const callChip = parseCallChip(m.content);
      return (
        <React.Fragment key={m.id}>
          {showDateDivider && <DateDivider ts={m.createdAt} />}
          {isFirstUnread && <NewMessagesSeparator />}
          {callChip ? (
            <CallChip message={m} call={callChip} />
          ) : (
            <SystemNotice content={m.content} />
          )}
        </React.Fragment>
      );
    }
    const receipt =
      m.status === "queued" || m.status === "sending" || m.status === "failed"
        ? null
        : receiptState(m, userId, otherId);
    const replySource = m.replyToMessageId
      ? byId.get(m.replyToMessageId)
      : null;
    const replyTo = replySource
      ? {
          senderName: senderName(replySource.senderId),
          content: replySource.isDeleted
            ? "Message deleted"
            : replySource.content || "",
        }
      : null;
    const prev = i > 0 ? messages[i - 1] : null;
    const next = i < messages.length - 1 ? messages[i + 1] : null;
    const grouped =
      !!prev &&
      prev.senderId === m.senderId &&
      !m.isDeleted &&
      !prev.isDeleted &&
      dayKey(m.createdAt) === dayKey(prev.createdAt) &&
      new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() <=
        GROUP_WINDOW_MS;
    const groupLast =
      !next ||
      next.senderId !== m.senderId ||
      m.isDeleted ||
      next.isDeleted ||
      new Date(next.createdAt).getTime() - new Date(m.createdAt).getTime() >
        GROUP_WINDOW_MS;
    // Classic sender tag stays outside the row; cozy renders its own
    // avatar + name + time header inside the row instead.
    const showSender =
      !isCozy && (isGroup || isChannel) && !grouped && !mine;
    const sAvatar = senderAvatar(m.senderId);
    const senderLabel = senderName(m.senderId);
    const senderUser = a.membersById[m.senderId] || null;
    // Cozy row identity: member index first, session user as the fallback
    // for own messages missing from the index.
    const cozyUser =
      senderUser ||
      (mine
        ? {
            displayName: a.cozySelfLabel,
            avatarStyle: a.cozySelfAvatarStyle,
            avatarUrl: a.cozySelfAvatarUrl,
            isPlus: a.cozySelfIsPlus,
          }
        : null);
    const cozyLabel = senderUser
      ? senderLabel
      : mine
        ? a.cozySelfLabel
        : "Unknown";
    const cozyAvatar = senderUser
      ? sAvatar
      : mine
        ? {
            avatarStyle: a.cozySelfAvatarStyle,
            avatarUrl: a.cozySelfAvatarUrl,
            isPlus: a.cozySelfIsPlus,
          }
        : { avatarStyle: null, avatarUrl: null, isPlus: false };
    const cozyNameStyle = usernameColorStyle(cozyUser);
    const cozyNameClass = usernameColorClass(cozyUser);
    const senderStyle = usernameColorStyle(senderUser);
    const senderPillClass = usernameColorClass(senderUser);
    const hasCopy = !m.isDeleted && Boolean(m.content || m.attachments?.length);
    const realMessage = Boolean(m.id && !m.tempId);
    const senderUsername = a.membersById[m.senderId]?.username || null;
    const searchActive = Boolean(searchQuery && String(searchQuery).trim());
    const searchHaystack = searchActive
      ? [
          m.content || "",
          m.poll?.question || "",
          Array.isArray(m.poll?.options)
            ? m.poll.options.map((o) => o.text).join(" ")
            : "",
          Array.isArray(m.attachments)
            ? m.attachments.map((a) => a.fileName || "").join(" ")
            : "",
          m.forwardedFromName || "",
        ]
          .join(" ")
          .toLowerCase()
      : "";
    const isSearchMatch =
      searchActive &&
      searchHaystack.includes(String(searchQuery).trim().toLowerCase());
    const isActiveSearch = activeSearchId && m.id === activeSearchId;

    return (
      <React.Fragment key={m.id}>
        {showDateDivider && <DateDivider ts={m.createdAt} />}
        {isFirstUnread && <NewMessagesSeparator />}
        <div
          id={`msg-${m.id}`}
          className={`t-msg-in group flex w-full flex-col ${mine ? "items-end" : "items-start"} ${
            i === 0 ? "" : grouped ? "mt-0.5" : "mt-2"
          } ${isActiveSearch ? "rounded-xl ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--bg-base)]" : ""} ${searchActive && !isSearchMatch ? "opacity-40" : ""}`}
          data-search-match={isSearchMatch ? "true" : undefined}
          data-active-search={isActiveSearch ? "true" : undefined}
        >
          {showSender && (
            <span
              style={senderStyle}
              className={`mb-1 text-[12px] font-medium ${senderPillClass ? senderPillClass : senderStyle.color ? "" : senderUser?.isPlus ? "text-[var(--text-primary)]" : "text-[var(--text-muted)]"} ${mine ? "self-end mr-1" : "self-start ml-8 sm:ml-9"}`}
            >
              {senderLabel}
            </span>
          )}
          <div
            className={`flex gap-2 ${isCozy ? "mr-auto w-full max-w-full flex-row self-start" : `w-fit max-w-[78%] ${mine ? "ml-auto flex-row-reverse self-end" : "mr-auto flex-row self-start"}`} items-end min-w-0 ${isCozy ? "" : "sm:max-w-[62%]"}`}
          >
            {isCozy ? (
              grouped ? (
                <span
                  aria-hidden="true"
                  className="w-9 shrink-0 sm:w-10"
                />
              ) : (
                <span className="flex w-9 shrink-0 sm:w-10">
                  <Avatar
                    name={cozyLabel}
                    avatarStyle={cozyAvatar.avatarStyle}
                    url={cozyAvatar.avatarUrl}
                    size="sm"
                    shape="circle"
                    isPlus={Boolean(cozyAvatar.isPlus)}
                  />
                </span>
              )
            ) : (
              <>
                {(isGroup || isChannel) && !mine ? (
                  grouped ? (
                    <span
                      className="hidden sm:block w-7 shrink-0"
                      aria-hidden="true"
                    />
                  ) : (
                    <span className="hidden sm:flex shrink-0 mb-1">
                      <Avatar
                        name={senderLabel}
                        avatarStyle={sAvatar.avatarStyle}
                        url={sAvatar.avatarUrl}
                        size="sm"
                        isPlus={Boolean(sAvatar.isPlus)}
                      />
                    </span>
                  )
                ) : null}
                {/* Mobile avatar — show only on first of group to keep clean */}
                {(isGroup || isChannel) && !mine && !grouped ? (
                  <span className="flex sm:hidden shrink-0 mb-1">
                    <Avatar
                      name={senderLabel}
                      avatarStyle={sAvatar.avatarStyle}
                      url={sAvatar.avatarUrl}
                      size="sm"
                      isPlus={Boolean(sAvatar.isPlus)}
                    />
                  </span>
                ) : null}
              </>
            )}
            <div
              className={`flex min-w-0 flex-col max-w-full ${isCozy ? "w-full items-start" : `w-fit ${mine ? "ml-auto items-end" : "mr-auto items-start"}`}`}
            >
              {isCozy && !grouped && (
                <span className="mb-0.5 flex min-w-0 items-baseline gap-2">
                  <span
                    style={cozyNameStyle}
                    className={`truncate text-[13px] font-semibold ${cozyNameClass ? cozyNameClass : cozyNameStyle.color ? "" : "text-[var(--text-primary)]"}`}
                  >
                    {cozyLabel}
                  </span>
                  <span className="shrink-0 text-[11px] text-[var(--text-muted)]">
                    {formatTime(m.createdAt)}
                  </span>
                </span>
              )}
              <SwipeToReply
                enabled={isMobile && !selectMode}
                onReply={() => a.handleReply(m)}
                className={
                  isCozy
                    ? "w-full min-w-0"
                    : mine
                      ? "w-fit ml-auto min-w-0"
                      : "w-full min-w-0"
                }
              >
                <MessageBubble
                  message={m}
                  mine={mine}
                  showMeta={groupLast}
                  grouped={grouped}
                  bubbleStyle={bubbleStyle}
                  isEditing={editingId === m.id}
                  editText={editText}
                  onEditTextChange={a.setEditText}
                  onSaveEdit={() => a.saveEdit(m.id)}
                  onCancelEdit={() => a.setEditingId(null)}
                  onReact={(emoji) => a.toggleReaction(m.id, emoji)}
                  onEdit={() => {
                    a.setEditingId(m.id);
                    a.setEditText(m.content);
                  }}
                  onDelete={() => a.removeMessage(m.id)}
                  onRetry={() => a.retry(m.tempId)}
                  onReply={a.handleReply}
                  onMarkUnread={() => a.handleMarkUnread(m.id)}
                  isReplying={replyingToId === m.id}
                  replyTo={replyTo}
                  receipt={receipt}
                  viewerId={a.viewerId}
                  participants={a.participants}
                  isUserOnline={isUserOnline}
                  onOpenProfile={a.setProfileUsername}
                  onCopy={hasCopy ? () => a.handleCopyMessage(m) : undefined}
                  onSaveToggle={
                    realMessage && !m.isDeleted && m.type !== "system"
                      ? () => a.toggleSavedMessage(m)
                      : undefined
                  }
                  onForward={
                    realMessage && m.type !== "poll"
                      ? () => a.openForwardPicker([m])
                      : undefined
                  }
                  onPinToggle={
                    realMessage ? () => a.handlePinToggle(m) : undefined
                  }
                  onSelectMode={
                    realMessage ? () => a.enterSelectMode(m) : undefined
                  }
                  onShare={
                    !m.isDeleted ? () => a.handleShareMessage(m) : undefined
                  }
                  onThread={
                    realMessage &&
                    !m.isDeleted &&
                    m.type !== "system" &&
                    m.type !== "poll"
                      ? () => a.openThread(m)
                      : undefined
                  }
                  onProfile={
                    !mine && senderUsername
                      ? () => a.openProfileForSender(m)
                      : undefined
                  }
                  onBlock={
                    isDm && otherId && !mine
                      ? a.isBlockedByMe
                        ? () => a.handleUnblock()
                        : () => a.handleBlock()
                      : undefined
                  }
                  blockedByMe={a.isBlockedByMe}
                  blockBusy={blockBusy}
                  blockName={isDm && otherId ? a.otherName : ""}
                  selectMode={selectMode}
                  selected={selectedIds.has(m.id)}
                  onSelectToggle={
                    selectMode && realMessage && !m.isDeleted
                      ? () => a.toggleSelected(m.id)
                      : undefined
                  }
                  pollBusy={a.pollVoteBusyId === m.id}
                  onPollVote={
                    m.type === "poll" && !m.isDeleted
                      ? (ids) => a.handlePollVote(m, ids)
                      : undefined
                  }
                  onPollRetract={
                    m.type === "poll" && !m.isDeleted
                      ? () => a.handlePollRetract(m)
                      : undefined
                  }
                  onPollEnd={
                    m.type === "poll" && !m.isDeleted
                      ? () => a.handlePollEnd(m)
                      : undefined
                  }
                  onViewHistory={a.onViewHistory}
                  className="!max-w-full"
                  contentClassName="max-w-full"
                  isMobile={isMobile}
                  searchQuery={searchQuery}
                  isActiveSearch={isActiveSearch}
                  customEmojiMap={customEmojiMap}
                  customEmojiById={customEmojiById}
                />
              </SwipeToReply>
            </div>
          </div>
          {/* Thread chip lives OUTSIDE the bubble's width-locked row so a
                      wide chip can never stretch/re-center the bubble. Aligned
                      to the bubble's edge: under the sender on the left for
                      others' messages, flush right under your own. */}
          {!m.isDeleted && threadSummaries[m.id]?.replyCount > 0 && (
            <button
              type="button"
              onClick={() => a.openThread(m)}
              className={`kivo-focus mt-1 flex w-fit items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent)] transition-colors hover:bg-[var(--hover)] ${
                isCozy ? "self-start" : mine ? "self-end" : "self-start ml-8 sm:ml-9"
              }`}
            >
              <MessageSquareText className="h-3 w-3 shrink-0" aria-hidden />
              <span>
                {threadSummaries[m.id].replyCount}{" "}
                {threadSummaries[m.id].replyCount === 1 ? "reply" : "replies"}
              </span>
              {threadSummaries[m.id].participants?.length > 0 && (
                <span className="text-[var(--text-muted)]">
                  · {threadSummaries[m.id].participants.join(", ")}
                </span>
              )}
              {timeAgoShort(threadSummaries[m.id].lastReplyAt) && (
                <span className="text-[var(--text-muted)]">
                  · {timeAgoShort(threadSummaries[m.id].lastReplyAt)}
                </span>
              )}
            </button>
          )}
        </div>
      </React.Fragment>
    );
  });
});

export function ChatPanel({
  conversation,
  space,
  onBack,
  onOpenGroupSettings,
  onConversationUpdate,
  isOffline,
  highlightMessageId,
  onHighlightCleared,
}) {
  const { socket, reconnectNonce } = useSocket();
  const currentUser = getSession();
  const userId = currentUser?.id;

  const convId = conversation?.id || null;
  const isGroup = conversation?.type === "group";
  const isChannel = conversation?.type === "space_channel";
  const channelMeta =
    isChannel && space
      ? space.channels?.find((c) => c.id === conversation.channelId)
      : null;
  const isAnnouncement = channelMeta?.type === "announcement";
  const canPost =
    !isAnnouncement || (space && ["owner", "admin"].includes(space.myRole));
  const other =
    conversation && !isGroup && !isChannel
      ? otherParticipant(conversation, userId)
      : null;
  const otherId = other?.id || null;
  const otherName = participantName(other);
  const online = Array.isArray(conversation?.online)
    ? conversation.online.some(Boolean)
    : Boolean(conversation?.online);
  const isDm = Boolean(conversation && conversation.type === "dm");
  const isSelf = Boolean(
    conversation && (conversation.type === "self" || conversation.isSelf),
  );
  const isBlockedByMe = Boolean(conversation?.isBlockedByMe);
  const isBlockedByOther = Boolean(conversation?.isBlockedByOther);

  // Index group members by id so we can render sender names/avatars per message.
  const membersById = {};
  for (const p of conversation?.participants || []) {
    const id = p?.id || p?._id || p;
    if (id) membersById[id.toString()] = p;
  }
  const senderName = (senderId) => {
    const s = membersById[senderId];
    return s ? participantName(s) : "Unknown";
  };
  const senderAvatar = (senderId) => {
    const s = membersById[senderId];
    return s
      ? { avatarStyle: s.avatarStyle, avatarUrl: s.avatarUrl, isPlus: s.isPlus }
      : { avatarStyle: null, avatarUrl: null, isPlus: false };
  };

  const [messages, setMessages] = useState([]);
  const messagesRef = useRef(messages);
  // Stable identity for the <MessageRows> ctx prop. Declared here (top of the
  // component) because the early `!conversation` return below must never
  // split hook calls between renders; only the `.current` mutation happens
  // later, just before the main return.
  const rowsCtx = useRef(null);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);
  // Durable outbox (offline sends). Re-renders this panel when the queue for
  // any conversation changes so queued bubbles appear/disappear live.
  const outboxSnapshot = useSyncExternalStore(
    subscribeOutbox,
    getOutboxSnapshot,
  );
  const [sendError, setSendError] = useState(null);
  const [nextCursor, setNextCursor] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [text, setText] = useState("");

  // Composer drafts: unsent text is kept per conversation in localStorage
  // (survives switches + reloads) and cleared on send. The suppress flag
  // stops the save effect from filing the freshly-loaded draft under the
  // wrong conversation on the switch render.
  const draftSaveTimer = useRef(null);
  const suppressDraftSaveRef = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: restore-on-switch only; userId is stable per session.
  useEffect(() => {
    if (!convId) return;
    suppressDraftSaveRef.current = true;
    setText(loadDraft(draftsKey(userId), convId));
    setMentionOpen(false);
    setEmojiAutocompleteOpen(false);
    setShowEmoji(false);
    setAiOpen(false);
    setCatchUpOpen(false);
    setCatchUpText(null);
    setCatchUpError(null);
  }, [convId]);
  useEffect(() => {
    if (!convId || !userId) return undefined;
    if (suppressDraftSaveRef.current) {
      suppressDraftSaveRef.current = false;
      return undefined;
    }
    if (draftSaveTimer.current) clearTimeout(draftSaveTimer.current);
    const snapshot = text;
    draftSaveTimer.current = setTimeout(() => {
      saveDraft(draftsKey(userId), convId, snapshot);
    }, 250);
    return () => {
      if (draftSaveTimer.current) clearTimeout(draftSaveTimer.current);
    };
  }, [text, convId, userId]);

  // Message actions: pinned banner, forward picker, copy/share feedback, and
  // multi-select mode.
  const [pinnedMessages, setPinnedMessages] = useState([]);
  const [pinBusyId, setPinBusyId] = useState(null);
  const [lookOpen, setLookOpen] = useState(false);
  const [mediaOpen, setMediaOpen] = useState(false);
  // Ongoing-call Join pill (group late-join / rejoin after drop).
  const [ongoingCall, setOngoingCall] = useState(null);
  const callsCtx = useCalls() || {};
  const {
    enabled: callsEnabled,
    session: callSession,
    outgoing: callOutgoing,
    incoming: callIncoming,
    startCall,
    joinOngoing,
  } = callsCtx;
  const inAnyCall = Boolean(callSession || callOutgoing || callIncoming);
  const inThisCall = Boolean(
    callSession && callSession.conversationId === convId,
  );
  const [forwardOpen, setForwardOpen] = useState(false);
  const [forwardQueue, setForwardQueue] = useState([]);
  const [forwardConvs, setForwardConvs] = useState([]);
  const [forwardBusy, setForwardBusy] = useState(false);
  const [forwardError, setForwardError] = useState(null);
  const [notice, setNotice] = useState(null);
  const noticeTimerRef = useRef(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [pollOpen, setPollOpen] = useState(false);
  const [pollBusy, setPollBusy] = useState(false);
  const [pollVoteBusyId, setPollVoteBusyId] = useState(null);
  const [composerMenuOpen, setComposerMenuOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const aiBtnRef = useRef(null);
  const [catchUpOpen, setCatchUpOpen] = useState(false);
  const [catchUpBusy, setCatchUpBusy] = useState(false);
  const [catchUpText, setCatchUpText] = useState(null);
  const [catchUpSource, setCatchUpSource] = useState(null);
  const [catchUpError, setCatchUpError] = useState(null);
  const [historyFor, setHistoryFor] = useState(null);
  const [historyData, setHistoryData] = useState(null);
  const [showSchedulePicker, setShowSchedulePicker] = useState(false);
  const [scheduledList, setScheduledList] = useState([]);
  const [showScheduledList, setShowScheduledList] = useState(false);
  // On-device emoji suggestions (Emo): 4 emojis for the current draft.
  const [emoSuggestions, setEmoSuggestions] = useState([]);
  const emoRequestRef = useRef(0);
  const composerMenuRef = useRef(null);
  const plusBtnRef = useRef(null);
  // In-chat search (Ctrl+F scoped to this conversation)
  const [inChatSearchOpen, setInChatSearchOpen] = useState(false);
  const [inChatQuery, setInChatQuery] = useState("");
  const [inChatCurrentIdx, setInChatCurrentIdx] = useState(0);
  const inChatSearchInputRef = useRef(null);

  // Threads: the currently open thread's root message + per-root summaries so
  // chips under root bubbles show live reply counts/participants.
  const [threadRoot, setThreadRoot] = useState(null);
  const [threadSummaries, setThreadSummaries] = useState({});

  const refreshThreadSummaries = async () => {
    if (!convId) return;
    try {
      const data = await apiGet(`/api/v1/conversations/${convId}/threads`);
      const map = {};
      for (const t of Array.isArray(data) ? data : []) {
        if (t?.root?.id && t.summary) map[t.root.id] = t.summary;
      }
      setThreadSummaries(map);
    } catch {
      /* keep previous summaries on transient failure */
    }
  };

  const openThread = (rootMsg) => setThreadRoot(rootMsg);
  const closeThread = () => {
    setThreadRoot(null);
    refreshThreadSummaries();
  };

  // ── In-chat search (Ctrl+F scoped) ──────────────────────────────────────
  const getMessageSearchText = (m) => {
    if (!m || m.isDeleted) return "";
    const parts = [];
    if (m.content) parts.push(m.content);
    if (m.poll?.question) parts.push(m.poll.question);
    if (Array.isArray(m.poll?.options))
      parts.push(m.poll.options.map((o) => o.text).join(" "));
    if (Array.isArray(m.attachments))
      parts.push(m.attachments.map((a) => a.fileName || "").join(" "));
    if (m.forwardedFromName) parts.push(m.forwardedFromName);
    return parts.join(" ");
  };

  const inChatMatches = useMemo(() => {
    const q = inChatQuery.trim().toLowerCase();
    if (!q) return [];
    const out = [];
    messages.forEach((m, idx) => {
      if (m.type === "system") return;
      const hay = getMessageSearchText(m).toLowerCase();
      if (hay.includes(q)) out.push({ id: m.id, index: idx });
    });
    return out;
  }, [messages, inChatQuery]);

  const activeInChatId = inChatMatches[inChatCurrentIdx]?.id || null;

  const openInChatSearch = () => {
    setInChatSearchOpen(true);
    setInChatCurrentIdx(0);
    requestAnimationFrame(() => inChatSearchInputRef.current?.focus?.());
    requestAnimationFrame(() => inChatSearchInputRef.current?.select?.());
  };
  const closeInChatSearch = () => {
    setInChatSearchOpen(false);
    setInChatQuery("");
    setInChatCurrentIdx(0);
  };
  const runCatchUp = async () => {
    if (catchUpBusy) return;
    if (catchUpOpen && (catchUpText || catchUpError)) {
      setCatchUpOpen(false);
      return;
    }
    setCatchUpOpen(true);
    setCatchUpBusy(true);
    setCatchUpError(null);
    try {
      const texts = messages
        .filter((m) => m.type !== "system" && !m.isDeleted && m.content)
        .slice(-50)
        .map((m) => String(m.content).slice(0, 400));
      if (texts.length < 3) {
        setCatchUpError("Not enough messages to summarize yet.");
        return;
      }
      const out = await summarizeMessages(texts, "bullets");
      setCatchUpText(out?.text || "");
      setCatchUpSource(out?.source || null);
    } catch (e) {
      setCatchUpError(e?.message || "Summary failed. Try again.");
    } finally {
      setCatchUpBusy(false);
    }
  };
  const stepInChat = (dir) => {
    if (!inChatMatches.length) return;
    setInChatCurrentIdx((prev) => {
      const n = inChatMatches.length;
      const next = (prev + dir + n) % n;
      const targetId = inChatMatches[next]?.id;
      if (targetId) {
        const el = document.getElementById(`msg-${targetId}`);
        if (el) el.scrollIntoView({ block: "center", behavior: "smooth" });
      }
      return next;
    });
  };

  // Auto-scroll to first match when query changes
  useEffect(() => {
    if (!inChatSearchOpen) return;
    setInChatCurrentIdx(0);
    if (inChatMatches.length) {
      const firstId = inChatMatches[0].id;
      requestAnimationFrame(() => {
        document
          .getElementById(`msg-${firstId}`)
          ?.scrollIntoView({ block: "center", behavior: "smooth" });
      });
    }
  }, [inChatQuery, inChatSearchOpen, inChatMatches.length]);

  // Ctrl/Cmd+F → open in-chat search when a conversation is open
  useEffect(() => {
    if (!convId) return undefined;
    const onKey = (e) => {
      const isF = e.key === "f" || e.key === "F";
      if ((e.ctrlKey || e.metaKey) && isF && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        if (inChatSearchOpen) {
          inChatSearchInputRef.current?.focus?.();
          inChatSearchInputRef.current?.select?.();
        } else {
          openInChatSearch();
        }
      } else if (e.key === "Escape" && inChatSearchOpen) {
        e.preventDefault();
        closeInChatSearch();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [convId, inChatSearchOpen]);

  // Close search when conversation changes
  useEffect(() => {
    closeInChatSearch();
  }, [convId]);

  const showNotice = (text) => {
    setNotice(text);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => setNotice(null), 2000);
  };

  const handleCreatePoll = async ({
    question,
    options,
    allowMultiple,
    anonymous,
    expiresAt,
  }) => {
    if (!convId) return;
    setPollBusy(true);
    try {
      const data = await apiPost(`/api/v1/conversations/${convId}/messages`, {
        poll: { question, options, allowMultiple, anonymous, expiresAt },
      });
      setMessages((prev) => {
        if (prev.some((m) => m.id === data.id)) return prev;
        return [...prev, { ...data, status: "sent" }];
      });
      mergeCachedMessage(convId, data).catch(() => {});
      clearDraft(draftsKey(userId), convId);
      setPollOpen(false);
      setText("");
    } catch (e) {
      setSendError(e.message || "Could not create poll");
      showNotice(e.message || "Could not create poll");
    } finally {
      setPollBusy(false);
    }
  };

  const handlePollVote = async (message, optionIds) => {
    if (!message?.id) return;
    setPollVoteBusyId(message.id);
    try {
      const updated = await apiPost(
        `/api/v1/messages/${message.id}/poll/vote`,
        { optionIds },
      );
      setMessages((prev) =>
        prev.map((m) => (m.id === updated.id ? updated : m)),
      );
      mergeCachedMessage(convId, updated).catch(() => {});
    } catch (e) {
      showNotice(e.message || "Vote failed");
    } finally {
      setPollVoteBusyId(null);
    }
  };
  const handlePollRetract = async (message) => {
    if (!message?.id) return;
    setPollVoteBusyId(message.id);
    try {
      const updated = await apiDelete(
        `/api/v1/messages/${message.id}/poll/vote`,
      );
      setMessages((prev) =>
        prev.map((m) => (m.id === updated.id ? updated : m)),
      );
      mergeCachedMessage(convId, updated).catch(() => {});
    } catch (e) {
      showNotice(e.message || "Could not retract vote");
    } finally {
      setPollVoteBusyId(null);
    }
  };
  const handlePollEnd = async (message) => {
    if (!message?.id) return;
    if (!window.confirm("End this poll now? Votes will be frozen.")) return;
    setPollVoteBusyId(message.id);
    try {
      const updated = await apiPost(
        `/api/v1/messages/${message.id}/poll/end`,
        {},
      );
      setMessages((prev) =>
        prev.map((m) => (m.id === updated.id ? updated : m)),
      );
      mergeCachedMessage(convId, updated).catch(() => {});
    } catch (e) {
      showNotice(e.message || "Could not end poll");
    } finally {
      setPollVoteBusyId(null);
    }
  };

  const openHistory = async (messageId) => {
    try {
      const res = await apiGet(`/api/v1/messages/${messageId}/history`);
      const hist = res?.history || res;
      setHistoryData(Array.isArray(hist) ? hist : []);
      setHistoryFor(messageId);
    } catch {}
  };

  const openSchedulePicker = () => setShowSchedulePicker(true);
  const handleSchedule = async (scheduledAt) => {
    if (!convId || !text.trim()) return;
    try {
      const res = await apiPost(`/api/v1/conversations/${convId}/messages`, {
        content: text.trim(),
        scheduledAt: new Date(scheduledAt).toISOString(),
      });
      setText("");
      clearDraft(draftsKey(userId), convId);
      setScheduledList((prev) => [...prev, res]);
      setShowSchedulePicker(false);
      showNotice("Message scheduled");
    } catch (e) {
      setSendError(e.message || "Could not schedule");
      showNotice(e.message || "Could not schedule");
    }
  };
  const loadScheduled = async () => {
    if (!convId) return;
    try {
      let res;
      try {
        res = await apiGet(`/api/v1/conversations/${convId}/scheduled`);
      } catch {
        res = await apiGet(`/api/v1/messages/${convId}/scheduled`);
      }
      const list = Array.isArray(res) ? res : res?.data || res?.history || [];
      setScheduledList(Array.isArray(list) ? list : []);
    } catch {}
  };
  useEffect(() => {
    if (convId) loadScheduled();
  }, [convId]);
  const cancelScheduled = async (messageId) => {
    try {
      await apiDelete(`/api/v1/messages/scheduled/${messageId}`);
      setScheduledList((prev) => prev.filter((m) => m.id !== messageId));
      showNotice("Scheduled message cancelled");
    } catch (e) {
      showNotice(e.message || "Could not cancel");
    }
  };

  // Reset per-conversation action state and load the pinned banner when the
  // open conversation changes.
  // biome-ignore lint/correctness/useExhaustiveDependencies: helper reads convId from closure; convId is the only real trigger.
  useEffect(() => {
    setSelectMode(false);
    setSelectedIds(new Set());
    setForwardOpen(false);
    setLookOpen(false);
    setMediaOpen(false);
    setPollOpen(false);
    setPollVoteBusyId(null);
    setComposerMenuOpen(false);
    setShowEmoji(false);
    setEmojiAutocompleteOpen(false);
    setOngoingCall(null);
    setPinnedMessages([]);
    setHistoryFor(null);
    setHistoryData(null);
    setThreadRoot(null);
    setThreadSummaries({});
    setRecording(null);
    setNotice(null);
    setShowSchedulePicker(false);
    setShowScheduledList(false);
    setScheduledList([]);
    if (!convId) return undefined;
    apiGet(`/api/v1/conversations/${convId}/pinned`)
      .then((data) => setPinnedMessages(Array.isArray(data) ? data : []))
      .catch(() => setPinnedMessages([]));
    refreshThreadSummaries();
    return undefined;
  }, [convId]);

  // Ongoing-call lookup for the Join pill (late join / rejoin after drop).
  // Fetched on open + refreshed on call lifecycle events; never for channels.
  useEffect(() => {
    if (!convId || isChannel) return undefined;
    let cancelled = false;
    fetchCallStatus(convId)
      .then((s) => {
        if (!cancelled) setOngoingCall(s?.active ? s : null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [convId, isChannel]);

  useEffect(() => {
    if (!socket || !convId) return undefined;
    const refresh = () => {
      fetchCallStatus(convId)
        .then((s) => setOngoingCall(s?.active ? s : null))
        .catch(() => {});
    };
    // accepted/ended cover join/leave; declined/missed cover the rejoin
    // path after turning down a group ring (overlay gone, pill takes over).
    socket.on("call:accepted", refresh);
    socket.on("call:declined", refresh);
    socket.on("call:missed", refresh);
    socket.on("call:ended", refresh);
    return () => {
      socket.off("call:accepted", refresh);
      socket.off("call:declined", refresh);
      socket.off("call:missed", refresh);
      socket.off("call:ended", refresh);
    };
  }, [socket, convId]);

  // Poll live updates — vote changes and expiry/end fan out as poll:updated/ended so every tab sees tallies without polling.
  useEffect(() => {
    if (!socket || !convId) return undefined;
    const onPollUpdate = (payload) => {
      if (!payload || !payload.id) return;
      setMessages((prev) => {
        const idx = prev.findIndex((m) => m.id === payload.id);
        if (idx < 0) return prev;
        const next = [...prev];
        next[idx] = { ...prev[idx], ...payload };
        return next;
      });
      mergeCachedMessage(convId, payload).catch(() => {});
    };
    socket.on("poll:updated", onPollUpdate);
    socket.on("poll:ended", onPollUpdate);
    return () => {
      socket.off("poll:updated", onPollUpdate);
      socket.off("poll:ended", onPollUpdate);
    };
  }, [socket, convId]);
  // Composer + menu — close on outside click / Escape, reset per conversation
  useEffect(() => {
    if (!composerMenuOpen) return undefined;
    const onDoc = (e) => {
      const t = e.target;
      if (composerMenuRef.current?.contains(t)) return;
      if (plusBtnRef.current?.contains(t)) return;
      setComposerMenuOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") setComposerMenuOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [composerMenuOpen]);

  // Leave select mode with Escape.
  useEffect(() => {
    if (!selectMode) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") {
        setSelectMode(false);
        setSelectedIds(new Set());
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [selectMode]);

  // Close the thread panel with Escape (mirrors select-mode).
  // biome-ignore lint/correctness/useExhaustiveDependencies: helper is stable per conversation; threadRoot toggling is the trigger.
  useEffect(() => {
    if (!threadRoot) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") {
        setThreadRoot(null);
        refreshThreadSummaries();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [threadRoot]);

  // Keep queued/sending/failed outbox entries for the open conversation in the
  // message list (survives reloads) and mirror their status flips live.
  // biome-ignore lint/correctness/useExhaustiveDependencies: optimisticFromOutbox and userId are stable per session; including them would re-run the merge on every render.
  useEffect(() => {
    const pending = outboxSnapshot.filter(
      (e) =>
        e.conversationId === convId &&
        (e.status === "queued" ||
          e.status === "sending" ||
          e.status === "failed"),
    );
    if (!pending.length) return;
    setMessages((prev) => {
      const next = [...prev];
      let changed = false;
      for (const e of pending) {
        const i = next.findIndex((m) => m.tempId === e.tempId);
        if (i < 0) {
          next.push(optimisticFromOutbox(e));
          changed = true;
        } else if (next[i].status !== e.status) {
          next[i] = { ...next[i], status: e.status };
          changed = true;
        }
      }
      if (!changed) return prev;
      next.sort((a, b) => {
        const d =
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        return (
          d || String(a.tempId || a.id).localeCompare(String(b.tempId || b.id))
        );
      });
      return next;
    });
  }, [outboxSnapshot, convId]);

  // A flushed send came back from the server: swap the optimistic bubble for
  // the real message (and cache it), then drop the entry from the outbox.
  // biome-ignore lint/correctness/useExhaustiveDependencies: helpers are stable; outboxSnapshot + convId are the real triggers.
  useEffect(() => {
    const done = outboxSnapshot.filter(
      (e) =>
        e.conversationId === convId &&
        e.status === "sent" &&
        e.serverMessage &&
        e.serverMessage.id,
    );
    if (!done.length) return;
    setMessages((prev) => {
      const next = [...prev];
      for (const e of done) {
        const i = next.findIndex((m) => m.tempId === e.tempId);
        const real = { ...e.serverMessage, status: "sent" };
        if (i >= 0) {
          next[i] = real;
        } else if (!next.some((m) => m.id === real.id)) {
          next.push(real);
        }
      }
      return next;
    });
    for (const e of done) {
      if (e.serverMessage?.id) {
        mergeCachedMessage(convId, e.serverMessage).catch(() => {});
      }
      removeOutbox(e.tempId).catch(() => {});
    }
  }, [outboxSnapshot, convId]);

  // Build a bubble-shaped optimistic message for a queued/failed/sending
  // outbox entry — mirrors the optimistic object send() creates online.
  const optimisticFromOutbox = (e) => ({
    id: e.tempId,
    tempId: e.tempId,
    conversationId: e.conversationId,
    senderId: userId,
    content: e.content,
    replyToMessageId: e.replyToMessageId || null,
    attachments: [],
    reactions: [],
    deliveredTo: [],
    readBy: [],
    isEdited: false,
    isDeleted: false,
    createdAt: e.createdAt,
    status: e.status,
  });
  const [typing, setTyping] = useState(false);
  const [typerName, setTyperName] = useState(null);
  const [otherOnline, setOtherOnline] = useState(online);
  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState("");
  const [replyingTo, setReplyingTo] = useState(null); // message being replied to
  const [showEmoji, setShowEmoji] = useState(false);

  // Custom emoji — IndexedDB SWR, in-memory index for picker + rendering
  const [customEmojis, setCustomEmojis] = useState([]);
  const customEmojiMap = useMemo(() => {
    const m = new Map();
    for (const e of customEmojis) m.set(e.name, e);
    return m;
  }, [customEmojis]);
  const customEmojiById = useMemo(() => {
    const m = new Map();
    for (const e of customEmojis) m.set(e.id, e);
    return m;
  }, [customEmojis]);
  // Only own personal emojis are usable in picker/autocomplete; global/space are open, others' personal are render-only
  const usableCustomEmojis = useMemo(() => {
    return customEmojis.filter((e) => !e.ownerId || e.ownerId === userId);
  }, [customEmojis, userId]);

  // Custom emoji : autocomplete (reuses mention infra keyboard nav)
  const [emojiAutocompleteOpen, setEmojiAutocompleteOpen] = useState(false);
  const [emojiQuery, setEmojiQuery] = useState("");
  const [emojiIndex, setEmojiIndex] = useState(0);
  const [emojiPos, setEmojiPos] = useState(null);

  // Mention autocomplete state
  const [mentionOpen, setMentionOpen] = useState(false);
  const [mentionQuery, setMentionQuery] = useState("");
  const [mentionIndex, setMentionIndex] = useState(0);
  const [mentionPos, setMentionPos] = useState(null);
  const [showMore, setShowMore] = useState(false);
  const [blockBusy, setBlockBusy] = useState(false);
  const moreRef = useRef(null);

  // Mention → profile drawer (local, no route change)
  const [profileUsername, setProfileUsername] = useState(null);

  // Live online presence tracking set
  const [onlineUsers, setOnlineUsers] = useState(new Set());
  const [lastActiveByUser, setLastActiveByUser] = useState({});

  const textareaRef = useRef(null);
  const emojiBtnRef = useRef(null);
  const fileInputRef = useRef(null);

  // Voice-message recording (hold-to-record mic in the composer).
  const [recording, setRecording] = useState(null); // null | { startedAt, seconds, cancelling }
  const recorderRef = useRef(null);
  const recordingChunksRef = useRef([]);
  const pendingVoiceRef = useRef(null); // { cancelled, duration } consumed on recorder stop
  const recordingStartYRef = useRef(0);
  const micBtnRef = useRef(null);
  const recordDownAtRef = useRef(0); // when the mic press started (tap vs hold)
  const recordTapModeRef = useRef(false); // true = pointer already released (hands-free)
  const {
    files: pendingFiles,
    addFiles,
    removeFile,
    clearAll,
    uploadAll,
    uploading: uploadBusy,
  } = useFileUpload();

  const isDesktop = useIsDesktop();
  const isMobile = !isDesktop;
  const reduce = useReducedMotion();

  useEffect(() => {
    if (!showMore) return;
    function onDoc(e) {
      if (moreRef.current && !moreRef.current.contains(e.target))
        setShowMore(false);
    }
    function onKey(e) {
      if (e.key === "Escape") setShowMore(false);
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [showMore]);

  const handleBlock = async () => {
    if (!otherId || blockBusy) return;
    setBlockBusy(true);
    try {
      await apiPost(`/api/v1/users/${otherId}/block`, {});
      setShowMore(false);
      if (onConversationUpdate && conversation) {
        onConversationUpdate({
          ...conversation,
          isBlockedByMe: true,
          isBlockedByOther: false,
        });
      }
    } catch (err) {
      window.alert(err?.message || "Could not block user");
    } finally {
      setBlockBusy(false);
    }
  };
  const handleUnblock = async () => {
    if (!otherId || blockBusy) return;
    setBlockBusy(true);
    try {
      await apiPost(`/api/v1/users/${otherId}/unblock`, {});
      setShowMore(false);
      if (onConversationUpdate && conversation) {
        onConversationUpdate({
          ...conversation,
          isBlockedByMe: false,
          isBlockedByOther: false,
        });
      }
    } catch (err) {
      window.alert(err?.message || "Could not unblock user");
    } finally {
      setBlockBusy(false);
    }
  };
  const handleRemoveFriend = async () => {
    if (!otherId || blockBusy) return;
    if (!window.confirm(`Remove ${otherName} from friends?`)) return;
    setBlockBusy(true);
    try {
      await apiDelete(`/api/v1/friends/${otherId}`);
      setShowMore(false);
    } catch (err) {
      window.alert(err?.message || "Could not remove friend");
    } finally {
      setBlockBusy(false);
    }
  };

  const scrollRef = useRef(null);
  const typingTimer = useRef(null);
  const bottomRef = useRef(null);
  const needsInitialScrollRef = useRef(false);
  const initialScrollTimerRef = useRef(null);

  const scrollToBottomInstant = () => {
    const el = scrollRef.current;
    if (!el) {
      bottomRef.current?.scrollIntoView({ block: "end" });
      return;
    }
    el.scrollTop = el.scrollHeight;
  };

  const scheduleInitialScroll = () => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        scrollToBottomInstant();
      });
    });
    if (initialScrollTimerRef.current) {
      clearTimeout(initialScrollTimerRef.current);
    }
    initialScrollTimerRef.current = setTimeout(() => {
      if (needsInitialScrollRef.current) scrollToBottomInstant();
    }, 120);
  };

  useEffect(() => {
    return () => {
      if (initialScrollTimerRef.current) {
        clearTimeout(initialScrollTimerRef.current);
      }
    };
  }, []);

  // Sync presence set when conversation changes
  useEffect(() => {
    setOtherOnline(online);
    const nextSet = new Set();
    if (conversation?.participants) {
      if (!isGroup && !isChannel && otherId && online) {
        nextSet.add(otherId.toString());
      }
      if (
        Array.isArray(conversation.online) &&
        Array.isArray(conversation.otherParticipantIds)
      ) {
        conversation.otherParticipantIds.forEach((id, idx) => {
          if (conversation.online[idx]) nextSet.add(id.toString());
        });
      }
    }
    setOnlineUsers(nextSet);
    // seed lastActive from participants payload
    const seeded = {};
    for (const p of conversation?.participants || []) {
      const pid = (p.id || p._id || p)?.toString?.();
      if (pid && p.lastActiveAt) seeded[pid] = p.lastActiveAt;
    }
    if (Object.keys(seeded).length) {
      setLastActiveByUser((prev) => ({ ...prev, ...seeded }));
    }
  }, [conversation, online, otherId, isGroup, isChannel]);

  useEffect(() => {
    if (!socket) return;
    const onOnline = (p) => {
      if (p?.userId) {
        setOnlineUsers((prev) => new Set(prev).add(p.userId.toString()));
        if (p.lastActiveAt) {
          setLastActiveByUser((prev) => ({
            ...prev,
            [p.userId.toString()]: p.lastActiveAt,
          }));
        }
      }
    };
    const onOffline = (p) => {
      if (p?.userId) {
        setOnlineUsers((prev) => {
          const next = new Set(prev);
          next.delete(p.userId.toString());
          return next;
        });
        if (p.lastActiveAt) {
          setLastActiveByUser((prev) => ({
            ...prev,
            [p.userId.toString()]: p.lastActiveAt,
          }));
        } else {
          setLastActiveByUser((prev) => ({
            ...prev,
            [p.userId.toString()]: new Date().toISOString(),
          }));
        }
      }
    };
    socket.on("presence:online", onOnline);
    socket.on("presence:offline", onOffline);
    return () => {
      socket.off("presence:online", onOnline);
      socket.off("presence:offline", onOffline);
    };
  }, [socket]);

  // ── Custom emoji: IndexedDB SWR + socket invalidation ──────────────────────
  const spaceIdForEmoji = isChannel && space?.id ? space.id : null;
  useEffect(() => {
    let active = true;
    // SWR: getCustomEmojis handles IndexedDB cache + background revalidate
    // For channels we want merged (global + space), otherwise just global
    const load = async () => {
      try {
        if (spaceIdForEmoji) {
          const { list } = await getMergedEmojis(spaceIdForEmoji);
          if (active) setCustomEmojis(list);
        } else {
          const list = await getCustomEmojis(null);
          if (active) setCustomEmojis(Array.isArray(list) ? list : []);
        }
      } catch {
        if (active) setCustomEmojis([]);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [spaceIdForEmoji]);

  useEffect(() => {
    if (!socket) return undefined;
    const onEmojiNew = (emoji) => {
      // Personal emoji is globally visible (included in every space/global fetch), so invalidate all
      if (emoji?.ownerId) {
        import("@/lib/custom-emoji").then(({ invalidateAllEmojiCaches }) =>
          invalidateAllEmojiCaches().catch(() => {}),
        );
      } else if (emoji?.spaceId) invalidateEmojiCache(emoji.spaceId);
      else invalidateEmojiCache(null);
      // Refresh current view
      (async () => {
        try {
          if (spaceIdForEmoji) {
            const { list } = await getMergedEmojis(spaceIdForEmoji);
            setCustomEmojis(list);
          } else {
            const list = await getCustomEmojis(null);
            setCustomEmojis(Array.isArray(list) ? list : []);
          }
        } catch {}
      })();
    };
    const onEmojiDeleted = (payload) => {
      if (payload?.ownerId) {
        import("@/lib/custom-emoji").then(({ invalidateAllEmojiCaches }) =>
          invalidateAllEmojiCaches().catch(() => {}),
        );
      } else {
        const sid = payload?.spaceId || null;
        if (sid) invalidateEmojiCache(sid);
        else invalidateEmojiCache(null);
      }
      setCustomEmojis((prev) => prev.filter((e) => e.id !== payload?.id));
    };
    socket.on("emoji:new", onEmojiNew);
    socket.on("emoji:deleted", onEmojiDeleted);
    return () => {
      socket.off("emoji:new", onEmojiNew);
      socket.off("emoji:deleted", onEmojiDeleted);
    };
  }, [socket, spaceIdForEmoji]);

  const firstUnreadId = useMemo(() => {
    if (!userId) return null;
    const found = messages.find(
      (m) =>
        !m.isDeleted &&
        m.type !== "system" &&
        m.senderId !== userId &&
        !m.readBy?.some(
          (r) => (r.userId || r)?.toString() === userId.toString(),
        ),
    );
    return found ? found.id : null;
  }, [messages, userId]);

  const getFilteredParticipants = (queryStr) => {
    return (conversation?.participants || []).filter((p) => {
      if (!p) return false;
      const pid = (p.id || p._id || p)?.toString?.();
      if (pid === userId) return false;
      const u = p.username || "";
      const d = p.displayName || "";
      const q = queryStr.toLowerCase();
      return u.toLowerCase().startsWith(q) || d.toLowerCase().startsWith(q);
    });
  };

  const getFilteredEmojis = (queryStr) => {
    const q = (queryStr || "").toLowerCase();
    if (!q) return usableCustomEmojis.slice(0, 8);
    return usableCustomEmojis
      .filter((e) => e.name.toLowerCase().includes(q))
      .slice(0, 8);
  };

  const checkEmojiTrigger = (val, cursorPosition) => {
    const pos =
      cursorPosition ?? textareaRef.current?.selectionStart ?? val.length;
    const textBeforeCaret = val.slice(0, pos);
    const lastColon = textBeforeCaret.lastIndexOf(":");
    if (lastColon !== -1) {
      const isStartOrSpace = lastColon === 0 || /\s/.test(val[lastColon - 1]);
      const sub = val.slice(lastColon + 1, pos);
      // :query must be 0-32 chars, only [a-z0-9_], no spaces, no closing colon yet
      if (isStartOrSpace && /^[a-z0-9_]*$/.test(sub) && !sub.includes(":")) {
        const matching = getFilteredEmojis(sub);
        if (matching.length > 0) {
          return { open: true, query: sub, pos: lastColon, filtered: matching };
        }
        // Even if no match but user typed :, show empty? keep closed to avoid spam
        if (sub.length === 0 && usableCustomEmojis.length > 0) {
          return {
            open: true,
            query: "",
            pos: lastColon,
            filtered: usableCustomEmojis.slice(0, 8),
          };
        }
      }
    }
    return { open: false };
  };

  const checkMentionTrigger = (val, cursorPosition) => {
    const pos =
      cursorPosition ?? textareaRef.current?.selectionStart ?? val.length;
    const textBeforeCaret = val.slice(0, pos);
    const lastAt = textBeforeCaret.lastIndexOf("@");

    if (lastAt !== -1) {
      const isStartOrSpace = lastAt === 0 || /\s/.test(val[lastAt - 1]);
      const sub = val.slice(lastAt + 1, pos);
      if (isStartOrSpace && !/\s/.test(sub)) {
        const matching = getFilteredParticipants(sub);

        if (matching.length > 0) {
          return { open: true, query: sub, pos: lastAt, filtered: matching };
        }
      }
    }
    return { open: false };
  };

  const checkAllTriggers = (val, cursorPosition) => {
    const m = checkMentionTrigger(val, cursorPosition);
    const e = checkEmojiTrigger(val, cursorPosition);
    // Decide which popover wins: closest to caret (larger pos) wins; if tie, mention wins
    const mPos = m.open ? m.pos : -2;
    const ePos = e.open ? e.pos : -2;
    if (m.open && e.open) {
      if (ePos > mPos) {
        setMentionOpen(false);
        setEmojiAutocompleteOpen(true);
        setEmojiQuery(e.query);
        setEmojiPos(e.pos);
        setEmojiIndex(0);
      } else {
        setEmojiAutocompleteOpen(false);
        setMentionOpen(true);
        setMentionQuery(m.query);
        setMentionPos(m.pos);
        setMentionIndex(0);
      }
    } else if (m.open) {
      setEmojiAutocompleteOpen(false);
      setMentionOpen(true);
      setMentionQuery(m.query);
      setMentionPos(m.pos);
      setMentionIndex(0);
    } else if (e.open) {
      setMentionOpen(false);
      setEmojiAutocompleteOpen(true);
      setEmojiQuery(e.query);
      setEmojiPos(e.pos);
      setEmojiIndex(0);
    } else {
      setMentionOpen(false);
      setEmojiAutocompleteOpen(false);
    }
  };

  const handleSelectMention = (p) => {
    if (!p || mentionPos === null) return;
    const handle = p.username || p.displayName;
    if (!handle) return;

    const pos = textareaRef.current?.selectionStart ?? text.length;
    const before = text.slice(0, mentionPos);
    const after = text.slice(pos);
    const inserted = `@${handle} `;
    const newText = before + inserted + after;
    const newCursorPos = mentionPos + inserted.length;

    setText(newText);
    setMentionOpen(false);

    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(newCursorPos, newCursorPos);
      }
    });
  };

  const handleSelectEmoji = (emoji) => {
    if (!emoji || emojiPos === null) return;
    const pos = textareaRef.current?.selectionStart ?? text.length;
    const before = text.slice(0, emojiPos);
    const after = text.slice(pos);
    const inserted = `:${emoji.name}: `;
    const newText = before + inserted + after;
    const newCursorPos = emojiPos + inserted.length;
    setText(newText);
    setEmojiAutocompleteOpen(false);
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(newCursorPos, newCursorPos);
      }
    });
  };

  // Jump-to-message session bookkeeping: once an anchor page is loaded, ending
  // the highlight (2s flash) must NOT re-run the normal fetch — that would
  // replace the anchored page with the newest 50 and scroll away ("the chat
  // reloads"). We only refetch normally when the conversation or the jump
  // target actually changes.
  const wasAnchorSessionRef = useRef(false);
  const anchorConvRef = useRef(null);
  // Keep the latest clear callback in a ref so the highlight effect doesn't
  // re-run on every parent render (it would restart the flash timer + scroll).
  const clearHighlightRef = useRef(onHighlightCleared);
  useEffect(() => {
    clearHighlightRef.current = onHighlightCleared;
  }, [onHighlightCleared]);

  // Load message history when the conversation changes — stale-while-revalidate.
  // Render IndexedDB-cached messages instantly, then silently revalidate via REST.
  // If highlightMessageId is set, use the anchor-based fetch (around=) instead.
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll helpers are stable; convId + highlight drive reloads.
  useEffect(() => {
    if (!convId) {
      setMessages([]);
      setNextCursor(null);
      setHasMore(false);
      setReplyingTo(null);
      needsInitialScrollRef.current = false;
      return undefined;
    }
    let active = true;
    setReplyingTo(null);

    // A highlight session just ended (flash finished): keep the anchored page
    // exactly as it is — no refetch and (see the auto-scroll effect) no yank to
    // the bottom. If the conversation changed mid-session, drop the stale flag
    // so the new conversation loads normally.
    if (!highlightMessageId && wasAnchorSessionRef.current) {
      if (anchorConvRef.current === convId) {
        needsInitialScrollRef.current = false;
        return undefined;
      }
      wasAnchorSessionRef.current = false;
      anchorConvRef.current = null;
    }
    wasAnchorSessionRef.current = Boolean(highlightMessageId);
    if (highlightMessageId) anchorConvRef.current = convId;

    const useAnchor = highlightMessageId && convId;

    // Drop previous rows so the new chat never flashes stale content, and
    // arm pin-to-bottom for the IndexedDB + REST paints (anchor sessions
    // keep their position instead).
    setMessages([]);
    setNextCursor(null);
    setHasMore(false);
    setLoadingHistory(true);
    needsInitialScrollRef.current = !useAnchor;
    if (!useAnchor) {
      requestAnimationFrame(() => {
        const el = scrollRef.current;
        if (el) el.scrollTop = el.scrollHeight;
      });
    }

    if (useAnchor) {
      // Anchor-based fetch: jump to the specific message
      setLoadingHistory(true);
      apiGet(
        `/api/v1/conversations/${convId}/messages?limit=50&around=${highlightMessageId}`,
      )
        .then((data) => {
          if (!active) return;
          const msgs = data?.messages || [];
          setMessages(msgs);
          // Anchor-based fetch doesn't paginate from newest end
          setNextCursor(null);
          setHasMore(false);
        })
        .catch(() => {
          if (active) setMessages([]);
        })
        .finally(() => {
          if (active) setLoadingHistory(false);
        });
    } else {
      // Normal fetch: stale-while-revalidate
      // 1) Hydrate from IndexedDB cache immediately, then pin to bottom.
      getCachedMessages(convId)
        .then((cached) => {
          if (!active || !cached) return;
          if (Array.isArray(cached.messages) && cached.messages.length) {
            setMessages(cached.messages);
            if (cached.nextCursor) {
              setNextCursor(cached.nextCursor);
              setHasMore(true);
            }
            if (needsInitialScrollRef.current) {
              scheduleInitialScroll();
            }
          }
        })
        .catch(() => {});

      // 2) Revalidate from REST in the background, then pin to bottom.
      apiGet(`/api/v1/conversations/${convId}/messages?limit=50`)
        .then((data) => {
          if (!active) return;
          const msgs = data?.messages || [];
          setMessages(msgs);
          setNextCursor(data?.nextCursor || null);
          setHasMore(Boolean(data?.nextCursor));
          if (needsInitialScrollRef.current) {
            scheduleInitialScroll();
            setTimeout(() => {
              needsInitialScrollRef.current = false;
            }, 150);
          }
          setCachedMessages(convId, msgs, {
            nextCursor: data?.nextCursor || null,
            hasMore: Boolean(data?.nextCursor),
          }).catch(() => {});
        })
        .catch(() => {
          needsInitialScrollRef.current = false;
        })
        .finally(() => {
          if (active) setLoadingHistory(false);
        });
    }

    return () => {
      active = false;
    };
  }, [convId, highlightMessageId]);

  // Jump-to-latest pill: appears when the user scrolls up away from the
  // live edge. Shows the unread count when there is one; one tap returns
  // to the bottom.
  const [showJumpPill, setShowJumpPill] = useState(false);
  const NEAR_BOTTOM_PX = 120;
  const PILL_SHOW_PX = 200;

  const distanceFromBottom = () => {
    const el = scrollRef.current;
    if (!el) return 0;
    return el.scrollHeight - el.scrollTop - el.clientHeight;
  };
  const isNearBottom = () => distanceFromBottom() < NEAR_BOTTOM_PX;

  const scrollToBottom = (smooth = true) => {
    const el = scrollRef.current;
    if (!el) return;
    setShowJumpPill(false);
    el.scrollTo({
      top: el.scrollHeight,
      behavior: smooth && !reduce ? "smooth" : "auto",
    });
  };

  // Mobile keyboard open/close resizes the dvh viewport: if the user was
  // already at the live edge, stay pinned so the newest messages remain
  // visible instead of jumping mid-list.
  useEffect(() => {
    const vv = typeof window !== "undefined" ? window.visualViewport : null;
    if (!vv) return undefined;
    let wasNear = true;
    const onResize = () => {
      const el = scrollRef.current;
      if (!el) return;
      if (wasNear) {
        el.scrollTop = el.scrollHeight;
      }
      wasNear = el.scrollHeight - el.scrollTop - el.clientHeight < 160;
    };
    vv.addEventListener("resize", onResize);
    return () => vv.removeEventListener("resize", onResize);
  }, []);

  // Unread others' messages — drives the pill's "N new" label.
  const unreadCount = useMemo(() => {
    if (!userId) return 0;
    let n = 0;
    for (const m of messages) {
      if (
        !m.isDeleted &&
        m.type !== "system" &&
        m.senderId !== userId &&
        !m.readBy?.some(
          (r) => (r.userId || r)?.toString() === userId.toString(),
        )
      ) {
        n += 1;
      }
    }
    return n;
  }, [messages, userId]);

  // Keep pinned to the bottom on new messages / typing changes — but only
  // when the user is already at the live edge (or just sent something
  // themselves). Reading history no longer gets yanked to the bottom; the
  // pill offers the way back instead.
  // Skip auto-scroll when we have a highlight target (jump-to-message), and
  // once that jump session ends, consume the flag WITHOUT scrolling — the page
  // is already anchored where the user wants to be.
  const prevConvForPinRef = useRef(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll helpers are stable; length + conv + typing drive pinning.
  useEffect(() => {
    if (highlightMessageId) return;
    if (wasAnchorSessionRef.current && anchorConvRef.current === convId) {
      wasAnchorSessionRef.current = false;
      anchorConvRef.current = null;
      needsInitialScrollRef.current = false;
      return;
    }
    wasAnchorSessionRef.current = false;
    void typing;
    const convChanged = prevConvForPinRef.current !== convId;
    prevConvForPinRef.current = convId;
    if (convChanged || needsInitialScrollRef.current) {
      setShowJumpPill(false);
      scrollToBottomInstant();
      requestAnimationFrame(() => {
        scrollToBottomInstant();
      });
      return;
    }
    const last = messages[messages.length - 1];
    const ownLatest = last && last.senderId === userId;
    if (isNearBottom() || ownLatest) {
      bottomRef.current?.scrollIntoView({ block: "end" });
    } else {
      setShowJumpPill(true);
    }
  }, [messages.length, messages, typing, highlightMessageId, convId]);

  // Jump-to-message highlight: when highlightMessageId is set, scroll to it
  // and apply a brief background flash once the messages are loaded.
  // Only activate if the highlighted message belongs to this conversation.
  useEffect(() => {
    if (!highlightMessageId || messages.length === 0) return;
    // Guard: only highlight if the message is in the current conversation
    const inConv = messages.some((m) => m.id === highlightMessageId);
    if (!inConv) return;
    // Wait a tick for the DOM to render the target message
    const raf = requestAnimationFrame(() => {
      const el = document.getElementById(`msg-${highlightMessageId}`);
      if (el) {
        el.scrollIntoView({ block: "center", behavior: "smooth" });
        // Apply highlight
        el.style.transition = "background-color 0.6s ease";
        el.style.backgroundColor = "rgba(75, 169, 225, 0.15)";
        // Remove after 2s
        const timer = setTimeout(() => {
          el.style.backgroundColor = "transparent";
          clearHighlightRef.current?.();
        }, 2000);
        return () => clearTimeout(timer);
      }
      clearHighlightRef.current?.();
    });
    return () => cancelAnimationFrame(raf);
  }, [highlightMessageId, messages]);

  // Load older messages (prepend) when the user scrolls to the top.
  const loadOlder = () => {
    if (!hasMore || !nextCursor || loadingHistory) return;
    setLoadingHistory(true);
    apiGet(
      `/api/v1/conversations/${convId}/messages?limit=50&cursor=${nextCursor}`,
    )
      .then((data) => {
        const older = data?.messages || [];
        setMessages((prev) => [...older, ...prev]);
        setNextCursor(data?.nextCursor || null);
        setHasMore(Boolean(data?.nextCursor));
      })
      .catch(() => {})
      .finally(() => setLoadingHistory(false));
  };

  // Reconnect catch-up: fetch messages newer than the newest known message
  // via the `after` cursor and merge through the same reconcile path. Once
  // per successful reconnect (reconnectNonce), not per retry. Fails silently.
  useEffect(() => {
    if (reconnectNonce === 0) return;
    if (!convId) return;
    const msgs = messagesRef.current || [];
    // Find newest real message id (skip optimistic tempIds)
    const lastReal = [...msgs]
      .reverse()
      .find((m) => m?.id && !String(m.id).startsWith("t_"));
    const afterId = lastReal?.id;
    if (!afterId) return;
    apiGet(
      `/api/v1/conversations/${convId}/messages?after=${afterId}&limit=100`,
    )
      .then((data) => {
        const incoming = data?.messages || [];
        if (!incoming.length) return;
        setMessages((prev) => {
          const next = [...prev];
          for (const msg of incoming) {
            const byId = next.findIndex((m) => m.id === msg.id);
            if (byId >= 0) {
              next[byId] = {
                ...next[byId],
                ...msg,
                status: "sent",
              };
              continue;
            }
            if (msg.senderId === userId) {
              const t = next.findIndex(
                (m) =>
                  m.tempId &&
                  m.senderId === userId &&
                  m.content === msg.content &&
                  (m.status === "sending" ||
                    m.status === "failed" ||
                    m.status === "queued"),
              );
              if (t >= 0) {
                next[t] = { ...msg, status: "sent" };
                continue;
              }
            }
            next.push({ ...msg, status: "sent" });
          }
          // Keep chronological order; incoming is already ascending, but sort defensively
          next.sort(
            (a, b) =>
              new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
          );
          return next;
        });
        // Persist gap-filled messages to IDB cache via same pipeline as live events
        for (const m of incoming) {
          if (m?.id) mergeCachedMessage(convId, m).catch(() => {});
        }
      })
      .catch(() => {});
  }, [reconnectNonce, convId, userId]);

  // Realtime event wiring for this conversation.
  // biome-ignore lint/correctness/useExhaustiveDependencies: chat-panel rebuilds sender/name helpers per conversation; the effect re-subscribes on convId/userId.
  useEffect(() => {
    if (!socket || !convId) return undefined;

    const reconcile = (msg) => {
      setMessages((prev) => {
        const byId = prev.findIndex((m) => m.id === msg.id);
        if (byId >= 0) {
          const copy = [...prev];
          copy[byId] = { ...copy[byId], ...msg, status: "sent" };
          return copy;
        }
        // Own message echoed back: replace a matching optimistic temp by content.
        if (msg.senderId === userId) {
          const t = prev.findIndex(
            (m) =>
              m.tempId &&
              m.senderId === userId &&
              m.content === msg.content &&
              (m.status === "sending" ||
                m.status === "failed" ||
                m.status === "queued"),
          );
          if (t >= 0) {
            const copy = [...prev];
            copy[t] = { ...msg, status: "sent" };
            return copy;
          }
        }
        return [...prev, { ...msg, status: "sent" }];
      });
    };

    const onNew = (msg) => {
      if (msg.conversationId !== convId) return;
      // Thread replies never enter the main timeline — refresh the chips under
      // root bubbles instead (the open thread panel subscribes separately).
      if (msg.threadId) {
        refreshThreadSummaries();
        return;
      }
      reconcile(msg);
      // If this was a scheduled message now delivered, remove it from scheduled list
      if (msg?.id) {
        setScheduledList((prev) => prev.filter((m) => m.id !== msg.id));
        mergeCachedMessage(convId, msg).catch(() => {});
      }
      socket.emit("message:delivered", { messageId: msg.id });
      if (msg.senderId !== userId) {
        apiPatch(`/api/v1/conversations/${convId}/read`, {
          upToMessageId: msg.id,
        }).catch(() => {});
      }
    };
    const onReaction = (payload) => {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === payload.messageId
            ? { ...m, reactions: payload.reactions }
            : m,
        ),
      );
    };
    const onRead = (payload) => {
      if (payload.conversationId !== convId || payload.userId === userId)
        return;
      const readerId = String(payload.userId);
      const readAt = payload.readAt ? new Date(payload.readAt) : new Date();
      // The server marks everything up to the anchor read (no anchor =
      // whole conversation), so only stamp messages at/before the cutoff.
      // Without this, a member who read a few messages would appear to
      // have read newer ones they never saw.
      const cutoff = payload.upToCreatedAt
        ? new Date(payload.upToCreatedAt).getTime()
        : Infinity;
      setMessages((prev) =>
        prev.map((m) => {
          if (m.senderId !== userId) return m;
          if (m.readBy?.some((r) => String(r.userId || r) === readerId))
            return m;
          if (new Date(m.createdAt).getTime() > cutoff) return m;
          return {
            ...m,
            readBy: [...(m.readBy || []), { userId: payload.userId, readAt }],
          };
        }),
      );
    };
    const onDelivery = (payload) => {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === payload.messageId
            ? { ...m, deliveredTo: payload.deliveredTo }
            : m,
        ),
      );
    };
    const onUnread = (payload) => {
      if (payload.conversationId !== convId) return;
      // payload contains anchorMessageId and the user who marked unread
      // For current user, make anchor and newer messages unread (remove readBy)
      if (payload.userId !== userId) return;
      const anchorId = payload.anchorMessageId;
      if (!anchorId) return;
      setMessages((prev) => {
        const anchor = prev.find((m) => m.id === anchorId);
        const anchorTime = anchor ? new Date(anchor.createdAt).getTime() : 0;
        return prev.map((m) => {
          if (m.senderId === userId || m.isDeleted || m.type === "system")
            return m;
          const t = new Date(m.createdAt).getTime();
          if (t >= anchorTime) {
            return {
              ...m,
              readBy: (m.readBy || []).filter(
                (r) => (r.userId || r).toString() !== userId.toString(),
              ),
            };
          }
          return m;
        });
      });
    };
    const onTypingStart = (p) => {
      if (p.conversationId === convId && p.userId !== userId) {
        setTyping(true);
        setTyperName(isGroup || isChannel ? senderName(p.userId) : otherName);
      }
    };
    const onTypingStop = (p) => {
      if (p.conversationId === convId && p.userId !== userId) setTyping(false);
    };
    const onOnline = (p) => {
      if (p?.userId === otherId) {
        setOtherOnline(true);
        if (p.lastActiveAt)
          setLastActiveByUser((prev) => ({
            ...prev,
            [otherId]: p.lastActiveAt,
          }));
      }
    };
    const onOffline = (p) => {
      if (p?.userId === otherId) {
        setOtherOnline(false);
        const ts = p.lastActiveAt || new Date().toISOString();
        setLastActiveByUser((prev) => ({ ...prev, [otherId]: ts }));
      }
    };

    // Wrap reconcile so it also persists the updated message to IDB cache.
    // Thread replies never touch the main timeline or its cache — they just
    // refresh the chips under root bubbles (the open panel subscribes itself).
    const reconcileAndCache = (msg) => {
      if (msg?.threadId) {
        refreshThreadSummaries();
        return;
      }
      reconcile(msg);
      if (convId && msg?.id) {
        mergeCachedMessage(convId, msg).catch(() => {});
      }
    };

    socket.on("message:new", onNew);
    socket.on("message:edited", reconcileAndCache);
    socket.on("message:deleted", reconcileAndCache);
    socket.on("message:reaction", onReaction);
    socket.on("message:read", onRead);
    socket.on("message:delivery-updated", onDelivery);
    socket.on("message:unread", onUnread);
    socket.on("typing:start", onTypingStart);
    socket.on("typing:stop", onTypingStop);
    socket.on("presence:online", onOnline);
    socket.on("presence:offline", onOffline);

    return () => {
      socket.off("message:new", onNew);
      socket.off("message:edited", reconcileAndCache);
      socket.off("message:deleted", reconcileAndCache);
      socket.off("message:reaction", onReaction);
      socket.off("message:read", onRead);
      socket.off("message:delivery-updated", onDelivery);
      socket.off("message:unread", onUnread);
      socket.off("typing:start", onTypingStart);
      socket.off("typing:stop", onTypingStop);
      socket.off("presence:online", onOnline);
      socket.off("presence:offline", onOffline);
    };
  }, [socket, convId, userId, otherId, isGroup]);

  // Live pin updates: keep the pinned banner and the message list in sync for
  // every member (pin/unpin here or in another device/tab).
  useEffect(() => {
    if (!socket) return undefined;
    const onPinUpdated = (payload) => {
      if (!payload || payload.conversationId !== convId || !payload.message) {
        return;
      }
      const msg = payload.message;
      setMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, ...msg } : m)),
      );
      setPinnedMessages((prev) => {
        const rest = prev.filter((p) => p.id !== msg.id);
        if (msg.pinnedAt) return [msg, ...rest].slice(0, 10);
        return rest;
      });
    };
    const onDeleted = (payload) => {
      if (!payload || payload.conversationId !== convId) return;
      setPinnedMessages((prev) => prev.filter((p) => p.id !== payload.id));
    };
    socket.on("message:pin-updated", onPinUpdated);
    socket.on("message:deleted", onDeleted);
    return () => {
      socket.off("message:pin-updated", onPinUpdated);
      socket.off("message:deleted", onDeleted);
    };
  }, [socket, convId]);

  // Scheduled / forward-limit realtime
  useEffect(() => {
    if (!socket || !convId) return undefined;
    const onScheduledCancel = (payload) => {
      const mid = payload?.messageId;
      if (!mid) return;
      setScheduledList((prev) => prev.filter((m) => m.id !== mid));
    };
    const onForwardLimit = (payload) => {
      if (!payload?.messageId) return;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === payload.messageId
            ? {
                ...m,
                forwardCount: payload.forwardCount,
                isFrequentlyForwarded: (payload.forwardCount || 0) >= 3,
              }
            : m,
        ),
      );
    };
    socket.on("message:scheduled-cancel", onScheduledCancel);
    socket.on("message:forward-limit", onForwardLimit);
    return () => {
      socket.off("message:scheduled-cancel", onScheduledCancel);
      socket.off("message:forward-limit", onForwardLimit);
    };
  }, [socket, convId]);

  // Stop emitting "typing" when leaving the conversation.
  useEffect(() => {
    return () => {
      if (typingTimer.current) clearTimeout(typingTimer.current);
      if (socket && convId)
        socket.emit("typing:stop", { conversationId: convId });
    };
  }, [socket, convId]);

  // Cancel reply mode on Escape.
  useEffect(() => {
    if (!replyingTo) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") cancelReply();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [replyingTo]);

  const emitTyping = () => {
    if (!socket || !convId) return;
    socket.emit("typing:start", { conversationId: convId });
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => {
      socket.emit("typing:stop", { conversationId: convId });
    }, TYPING_IDLE_MS);
  };

  // Insert an emoji at the caret position in the composer (falls back to
  // appending at the end when the textarea isn't focused).
  const insertEmoji = (emoji) => {
    const el = textareaRef.current;
    const start = el ? el.selectionStart : text.length;
    const end = el ? el.selectionEnd : text.length;
    const next = text.slice(0, start) + emoji + text.slice(end);
    setText(next);
    requestAnimationFrame(() => {
      if (!el) return;
      const pos = start + emoji.length;
      el.focus();
      el.setSelectionRange(pos, pos);
    });
  };

  const handleReply = (m) => {
    if (!m || m.isDeleted) return;
    setReplyingTo(m);
    requestAnimationFrame(() => textareaRef.current?.focus());
  };
  const cancelReply = () => {
    setReplyingTo(null);
  };

  const insertOptimistic = (optimistic) => {
    setMessages((prev) => {
      if (prev.some((m) => m.tempId === optimistic.tempId)) return prev;
      const next = [...prev, optimistic];
      next.sort((a, b) => {
        const d =
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        return (
          d || String(a.tempId || a.id).localeCompare(String(b.tempId || b.id))
        );
      });
      return next;
    });
  };

  const keepComposerFocus = () => {
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      try {
        el.focus({ preventScroll: true });
      } catch {
        el.focus();
      }
    });
  };

  // Warm the on-device emoji model while idle so the first keystroke
  // already has suggestions. Best-effort, never throws.
  useEffect(() => {
    preloadEmo();
  }, []);

  // Emoji suggestion strip: debounced Emo lookup on the draft. Skipped while
  // the emoji/mention pickers own the composer or recording is active.
  useEffect(() => {
    if (
      !canPost ||
      recording ||
      showEmoji ||
      emojiAutocompleteOpen ||
      mentionOpen
    ) {
      setEmoSuggestions([]);
      return;
    }
    const value = text;
    if (value.trim().length < 3) {
      setEmoSuggestions([]);
      return;
    }
    const id = ++emoRequestRef.current;
    const timer = setTimeout(async () => {
      const emojis = await suggestEmojis(value);
      if (emoRequestRef.current === id) setEmoSuggestions(emojis);
    }, 400);
    return () => clearTimeout(timer);
  }, [text, canPost, recording, showEmoji, emojiAutocompleteOpen, mentionOpen]);

  // Insert a suggested emoji at the caret (same pattern as the emoji picker).
  const insertEmoAtCaret = (emoji) => {
    const el = textareaRef.current;
    const start = el ? (el.selectionStart ?? text.length) : text.length;
    const end = el ? (el.selectionEnd ?? text.length) : text.length;
    const before = text.slice(0, start);
    const after = text.slice(end);
    const needsSpace = before.length > 0 && !/\s$/.test(before);
    setText(`${before}${needsSpace ? " " : ""}${emoji} ${after.replace(/^\s/, "")}`);
    setSendError(null);
    setEmoSuggestions([]);
    requestAnimationFrame(() => {
      if (!el) return;
      const pos = before.length + (needsSpace ? 1 : 0) + emoji.length + 1;
      el.focus();
      try {
        el.setSelectionRange(pos, pos);
      } catch {}
    });
  };

  const send = async () => {
    const content = text.trim();
    const hasFiles = pendingFiles.some((f) => f.status === "pending");
    if ((!content && !hasFiles) || !convId) return;
    setSendError(null);
    const tempId = `t_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const replyToId = replyingTo?.id ?? null;

    // Attachments need a live upload path — never queue files.
    if (isOffline && hasFiles) {
      setSendError(
        "Attachments need a connection. Text messages will be queued while you're offline.",
      );
      return;
    }

    setReplyingTo(null);

    // Offline text send → durable outbox + optimistic "queued" bubble. The
    // OutboxFlusher pushes it once a connection comes back.
    if (isOffline && content && !hasFiles) {
      const now = new Date().toISOString();
      enqueueOutbox({
        tempId,
        conversationId: convId,
        content,
        replyToMessageId: replyToId,
        createdAt: now,
        status: "queued",
      }).catch(() => {});
      insertOptimistic({
        id: tempId,
        tempId,
        conversationId: convId,
        senderId: userId,
        content,
        replyToMessageId: replyToId,
        attachments: [],
        reactions: [],
        deliveredTo: [],
        readBy: [],
        isEdited: false,
        isDeleted: false,
        createdAt: now,
        status: "queued",
      });
      setText("");
      clearDraft(draftsKey(userId), convId);
      clearAll();
      setMentionOpen(false);
      keepComposerFocus();
      if (typingTimer.current) clearTimeout(typingTimer.current);
      if (socket) socket.emit("typing:stop", { conversationId: convId });
      playMessageSent();
      return;
    }

    // Online path: upload files first if any are pending
    let attachments = [];
    if (hasFiles) {
      try {
        attachments = await uploadAll(convId);
      } catch {
        // Upload errors are already shown per-file
      }
      // If upload failed and there's no text, don't send an empty message
      if (attachments.length === 0 && !content) {
        return;
      }
    }

    const optimistic = {
      id: tempId,
      tempId,
      conversationId: convId,
      senderId: userId,
      content,
      attachments,
      reactions: [],
      deliveredTo: [],
      readBy: [],
      isEdited: false,
      isDeleted: false,
      createdAt: new Date().toISOString(),
      status: "sending",
    };
    insertOptimistic(optimistic);
    setText("");
    clearDraft(draftsKey(userId), convId);
    clearAll();
    setMentionOpen(false);
    keepComposerFocus();
    if (typingTimer.current) clearTimeout(typingTimer.current);
    if (socket) socket.emit("typing:stop", { conversationId: convId });
    playMessageSent();
    try {
      const msg = await apiPost(`/api/v1/conversations/${convId}/messages`, {
        content: content || undefined,
        ...(replyToId && { replyToMessageId: replyToId }),
        ...(attachments.length > 0 && { attachments }),
      });
      setMessages((prev) =>
        prev.map((m) => (m.tempId === tempId ? { ...msg, status: "sent" } : m)),
      );
      removeOutbox(tempId).catch(() => {});
    } catch {
      setMessages((prev) =>
        prev.map((m) => (m.tempId === tempId ? { ...m, status: "failed" } : m)),
      );
      // Persist the failure so it survives a reload and can be retried.
      enqueueOutbox({
        tempId,
        conversationId: convId,
        content,
        replyToMessageId: replyToId,
        createdAt: optimistic.createdAt,
        status: "failed",
      }).catch(() => {});
    }
  };

  const retry = async (tempId) => {
    const m = messages.find((x) => x.tempId === tempId);
    if (!m || !convId) return;
    setSendError(null);
    setMessages((prev) =>
      prev.map((x) => (x.tempId === tempId ? { ...x, status: "sending" } : x)),
    );
    setOutboxStatus(tempId, "sending").catch(() => {});
    try {
      const msg = await apiPost(`/api/v1/conversations/${convId}/messages`, {
        content: m.content,
        ...(m.replyToMessageId && {
          replyToMessageId: m.replyToMessageId,
        }),
      });
      setMessages((prev) =>
        prev.map((x) => (x.tempId === tempId ? { ...msg, status: "sent" } : x)),
      );
      if (msg?.id) mergeCachedMessage(convId, msg).catch(() => {});
      removeOutbox(tempId).catch(() => {});
    } catch {
      setMessages((prev) =>
        prev.map((x) => (x.tempId === tempId ? { ...x, status: "failed" } : x)),
      );
      setOutboxStatus(tempId, "failed").catch(() => {});
      // Persist even failures that predate the queue (e.g. an old in-memory
      // failed bubble) so a reload can still offer the retry.
      if (!getPendingOutbox().some((x) => x.tempId === tempId)) {
        enqueueOutbox({
          tempId,
          conversationId: convId,
          content: m.content,
          replyToMessageId: m.replyToMessageId || null,
          createdAt: m.createdAt || new Date().toISOString(),
          status: "failed",
        }).catch(() => {});
      }
    }
  };

  // ─── Voice messages (hold-to-record) ─────────────────────────────

  const pickRecorderMime = () => {
    if (typeof MediaRecorder === "undefined") return "";
    const candidates = [
      "audio/webm;codecs=opus",
      "audio/webm",
      "audio/mp4",
      "audio/ogg",
    ];
    for (const m of candidates) {
      try {
        if (MediaRecorder.isTypeSupported(m)) return m;
      } catch {
        /* older browsers throw on isTypeSupported */
      }
    }
    return "";
  };

  const formatRecordTime = (s) =>
    `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

  const startRecording = async (e) => {
    if (e?.preventDefault) e.preventDefault();
    if (recording || uploadBusy || !convId) return;
    // Mark the press start BEFORE the async permission prompt: a quick tap
    // releases while getUserMedia is still pending, and recordTapModeRef
    // remembers that so recording switches to hands-free once it starts.
    recordDownAtRef.current = Date.now();
    recordTapModeRef.current = false;
    if (isOffline) {
      setSendError(
        "Voice messages need a connection. Text messages will be queued while you're offline.",
      );
      return;
    }
    if (
      typeof MediaRecorder === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setSendError("Voice recording isn't supported in this browser.");
      return;
    }
    setSendError(null);
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setSendError(
        "Microphone access was denied. Allow the mic in your browser and try again.",
      );
      return;
    }
    const mime = pickRecorderMime();
    let recorder;
    try {
      recorder = mime
        ? new MediaRecorder(stream, { mimeType: mime })
        : new MediaRecorder(stream);
    } catch {
      recorder = new MediaRecorder(stream);
    }
    recordingChunksRef.current = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) recordingChunksRef.current.push(ev.data);
    };
    // The final chunk arrives after stop(), so assemble the blob on stop.
    recorder.onstop = () => {
      const pending = pendingVoiceRef.current;
      pendingVoiceRef.current = null;
      const chunks = recordingChunksRef.current;
      recordingChunksRef.current = [];
      try {
        recorder.stream?.getTracks?.().forEach((t) => {
          t.stop();
        });
      } catch {
        /* stream may already be dead */
      }
      if (!pending || pending.cancelled || chunks.length === 0) return;
      const blob = new Blob(chunks, {
        type: recorder.mimeType || "audio/webm",
      });
      sendVoiceMessage(blob, pending.duration);
    };
    recorder.start();
    recorderRef.current = recorder;
    recordingStartYRef.current = e?.clientY ?? 0;
    try {
      micBtnRef.current?.setPointerCapture?.(e.pointerId);
    } catch {
      /* pointer capture can throw on edge cases */
    }
    setRecording({
      startedAt: Date.now(),
      seconds: 0,
      cancelling: false,
      handsfree: recordTapModeRef.current,
    });
  };

  const finishRecording = () => {
    const recorder = recorderRef.current;
    if (!recorder || recorder.state === "inactive") return;
    pendingVoiceRef.current = {
      cancelled: Boolean(recording?.cancelling),
      duration: recording?.seconds ?? 0,
    };
    setRecording(null);
    try {
      recorder.stop();
    } catch {
      /* already stopped */
    }
    recorderRef.current = null;
  };

  const cancelRecording = () => {
    const recorder = recorderRef.current;
    if (!recorder || recorder.state === "inactive") return;
    pendingVoiceRef.current = { cancelled: true, duration: 0 };
    setRecording(null);
    try {
      recorder.stop();
    } catch {
      /* already stopped */
    }
    recorderRef.current = null;
  };

  const moveDuringRecording = (e) => {
    if (!recording) return;
    const dy = (e.clientY ?? 0) - recordingStartYRef.current;
    const cancelling = dy < -70;
    if (cancelling !== recording.cancelling) {
      setRecording((prev) => (prev ? { ...prev, cancelling } : prev));
    }
  };

  // Pointer-up while recording. A real hold (>=250 ms) releases to send (or
  // cancels when slid up past the threshold); a quick tap keeps recording
  // hands-free until the user taps the ✓/✕ controls in the composer pill.
  const endRecordingPress = () => {
    if (recorderRef.current) {
      const held = Date.now() - recordDownAtRef.current;
      if (held < 250) {
        recordTapModeRef.current = true;
        setRecording((prev) =>
          prev ? { ...prev, handsfree: true, cancelling: false } : prev,
        );
        return;
      }
      finishRecording();
      return;
    }
    // Released while the mic permission prompt was still open.
    recordTapModeRef.current = true;
  };

  const sendVoiceMessage = async (blob, duration) => {
    if (!convId) return;
    setSendError(null);
    const tempId = `t_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    let uploaded;
    try {
      // Normalize the container MIME (strip any ;codecs= suffix) so the server
      // allow-list matches, and keep a recognizable extension.
      const baseType = (blob.type || "audio/webm").split(";")[0].trim();
      const ext = baseType.includes("mp4")
        ? "m4a"
        : baseType.includes("ogg")
          ? "ogg"
          : "webm";
      const file = new File([blob], `Voice message.${ext}`, {
        type: baseType,
      });
      uploaded = await uploadSingleFileObject(file, convId);
      if (!uploaded) throw new Error("Upload failed");
    } catch (err) {
      setSendError(err?.message || "Could not upload the voice message.");
      return;
    }
    const optimistic = {
      id: tempId,
      tempId,
      conversationId: convId,
      senderId: userId,
      content: "",
      attachments: [uploaded],
      audioDuration: duration,
      reactions: [],
      deliveredTo: [],
      readBy: [],
      isEdited: false,
      isDeleted: false,
      createdAt: new Date().toISOString(),
      status: "sending",
    };
    insertOptimistic(optimistic);
    playMessageSent();
    try {
      const msg = await apiPost(`/api/v1/conversations/${convId}/messages`, {
        content: undefined,
        attachments: [uploaded],
        audioDuration: duration,
      });
      setMessages((prev) =>
        prev.map((m) => (m.tempId === tempId ? { ...msg, status: "sent" } : m)),
      );
      if (msg?.id) mergeCachedMessage(convId, msg).catch(() => {});
      removeOutbox(tempId).catch(() => {});
    } catch {
      setMessages((prev) =>
        prev.map((m) => (m.tempId === tempId ? { ...m, status: "failed" } : m)),
      );
      setSendError("Could not send the voice message.");
    }
  };

  // Live seconds counter while recording (keyed on the stable start time so
  // the interval isn't recreated on every tick).
  // biome-ignore lint/correctness/useExhaustiveDependencies: startedAt is the stable per-session key.
  useEffect(() => {
    if (!recording) return undefined;
    const t = setInterval(() => {
      setRecording((prev) =>
        prev
          ? {
              ...prev,
              seconds: Math.floor((Date.now() - prev.startedAt) / 1000),
            }
          : prev,
      );
    }, 500);
    return () => clearInterval(t);
  }, [recording?.startedAt]);

  // Drop any in-flight recording when the panel unmounts or the open
  // conversation changes (cancelled via the recorder's onstop handler).
  // biome-ignore lint/correctness/useExhaustiveDependencies: convId is the only real trigger.
  useEffect(() => {
    return () => {
      const r = recorderRef.current;
      if (r && r.state !== "inactive") {
        pendingVoiceRef.current = { cancelled: true, duration: 0 };
        try {
          r.stop();
        } catch {
          /* already stopped */
        }
      }
      recorderRef.current = null;
    };
  }, [convId]);

  const toggleReaction = async (id, emoji) => {
    try {
      const data = await apiPost(`/api/v1/messages/${id}/reactions`, {
        emoji,
      });
      setMessages((prev) =>
        prev.map((m) =>
          m.id === id ? { ...m, reactions: data.reactions } : m,
        ),
      );
    } catch {
      /* socket echo will still update if it succeeds server-side */
    }
  };

  const removeMessage = async (id) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === id ? { ...m, isDeleted: true, content: "" } : m,
      ),
    );
    try {
      await apiDelete(`/api/v1/messages/${id}`);
    } catch {
      /* socket echo reconciles on success */
    }
  };

  const saveEdit = async (id) => {
    const content = editText.trim();
    if (!content) return;
    const prevContent = messages.find((m) => m.id === id)?.content;
    setMessages((prev) =>
      prev.map((m) => (m.id === id ? { ...m, content, isEdited: true } : m)),
    );
    setEditingId(null);
    try {
      const msg = await apiPatch(`/api/v1/messages/${id}`, { content });
      setMessages((prev) =>
        prev.map((m) => (m.id === id ? { ...m, ...msg } : m)),
      );
    } catch {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === id ? { ...m, content: prevContent, isEdited: false } : m,
        ),
      );
    }
  };

  const markConversationRead = async () => {
    if (!convId || !firstUnreadId) return;
    try {
      await apiPatch(`/api/v1/conversations/${convId}/read`, {});
      // optimistic: mark all as read locally so separator disappears immediately
      setMessages((prev) =>
        prev.map((m) =>
          m.senderId !== userId && !m.isDeleted && m.type !== "system"
            ? {
                ...m,
                readBy: [
                  ...(m.readBy || []),
                  { userId, readAt: new Date().toISOString() },
                ],
              }
            : m,
        ),
      );
      if (onConversationUpdate && conversation) {
        onConversationUpdate({ ...conversation, unreadCount: 0 });
      }
    } catch {}
  };

  const handleMarkUnread = async (messageId) => {
    if (!convId || !messageId) return;
    try {
      const data = await apiPost(`/api/v1/conversations/${convId}/unread`, {
        messageId,
      });
      // optimistic: make this message and all newer messages from others unread
      const anchor = messages.find((m) => m.id === messageId);
      const anchorTime = anchor ? new Date(anchor.createdAt).getTime() : 0;
      setMessages((prev) =>
        prev.map((m) => {
          if (m.senderId === userId || m.isDeleted || m.type === "system")
            return m;
          const t = new Date(m.createdAt).getTime();
          if (t >= anchorTime) {
            return {
              ...m,
              readBy: (m.readBy || []).filter(
                (r) => (r.userId || r).toString() !== userId.toString(),
              ),
            };
          }
          return m;
        }),
      );
      if (onConversationUpdate && conversation) {
        const unreadCount =
          data?.unreadCount ?? data?.data?.unreadCount ?? null;
        if (typeof unreadCount === "number") {
          onConversationUpdate({ ...conversation, unreadCount });
        }
      }
    } catch (err) {
      window.alert(err?.message || "Could not mark as unread");
    }
  };

  // ── Message actions: copy / share / profile / block / pin / forward ────────

  const handleCopyMessage = async (m) => {
    const text = messageText(m);
    if (!text) return;
    const ok = await copyText(text);
    showNotice(ok ? "Copied to clipboard" : "Couldn't copy");
  };

  const toggleSavedMessage = async (m) => {
    const next = !m.saved;
    // Optimistic flip, then reconcile with the server payload.
    setMessages((prev) =>
      prev.map((x) => (x.id === m.id ? { ...x, saved: next } : x)),
    );
    try {
      const updated = await apiPost(`/api/v1/messages/${m.id}/save`, {
        saved: next,
      });
      setMessages((prev) =>
        prev.map((x) => (x.id === m.id ? { ...x, ...updated } : x)),
      );
      showNotice(next ? "Saved" : "Removed from saved");
    } catch {
      setMessages((prev) =>
        prev.map((x) => (x.id === m.id ? { ...x, saved: !next } : x)),
      );
    }
  };

  const handleShareMessage = async (m) => {
    const text = messageText(m);
    if (!text) return;
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({ text });
        return;
      } catch (err) {
        // AbortError = user cancelled; other failures fall back to copy.
        if (err?.name === "AbortError") return;
      }
    }
    const ok = await copyText(text);
    showNotice(ok ? "Copied to clipboard" : "Couldn't copy");
  };

  const openProfileForSender = (m) => {
    const sender = membersById[m.senderId];
    if (!sender?.username) return;
    setProfileUsername(sender.username);
  };

  const handlePinToggle = async (m) => {
    if (!m.id || pinBusyId) return;
    setPinBusyId(m.id);
    try {
      const updated = await apiPost(`/api/v1/messages/${m.id}/pin`, {
        pinned: !m.pinnedAt,
      });
      setMessages((prev) =>
        prev.map((x) => (x.id === updated.id ? { ...x, ...updated } : x)),
      );
      setPinnedMessages((prev) => {
        const rest = prev.filter((p) => p.id !== updated.id);
        if (updated.pinnedAt) return [updated, ...rest].slice(0, 10);
        return rest;
      });
      showNotice(updated.pinnedAt ? "Message pinned" : "Message unpinned");
    } catch (err) {
      showNotice(err?.message || "Could not pin message");
    } finally {
      setPinBusyId(null);
    }
  };

  const scrollToMessageId = async (id) => {
    const el = document.getElementById(`msg-${id}`);
    if (el) {
      el.scrollIntoView({ block: "center" });
      return;
    }
    // Older than the loaded window — fetch a page centered on the anchor.
    try {
      const data = await apiGet(
        `/api/v1/conversations/${convId}/messages?around=${encodeURIComponent(id)}&limit=50`,
      );
      const page = data?.messages || [];
      if (page.some((m) => m.id === id)) {
        setMessages(page);
        requestAnimationFrame(() => {
          document
            .getElementById(`msg-${id}`)
            ?.scrollIntoView({ block: "center" });
        });
      }
    } catch {}
  };

  // ── Selection mode (multi-action) ─────────────────────────────────────────

  const enterSelectMode = (m) => {
    setSelectedIds(new Set([m.id]));
    setSelectMode(true);
  };
  const toggleSelected = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const exitSelectMode = () => {
    setSelectMode(false);
    setSelectedIds(new Set());
  };
  const selectedMessages = messages.filter(
    (m) => m.id && selectedIds.has(m.id),
  );
  const selectionAllOwn =
    selectedMessages.length > 0 &&
    selectedMessages.every((m) => m.senderId === userId);

  const handleCopySelected = async () => {
    const text = selectedMessages.map(messageText).filter(Boolean).join("\n\n");
    if (!text) return;
    const ok = await copyText(text);
    showNotice(ok ? "Copied messages" : "Couldn't copy");
  };

  const openForwardPicker = async (msgs) => {
    setForwardQueue(msgs);
    setForwardError(null);
    setForwardConvs([]);
    setForwardOpen(true);
    try {
      const list = await apiGet("/api/v1/conversations");
      setForwardConvs(Array.isArray(list) ? list : []);
    } catch (err) {
      setForwardError(err?.message || "Could not load conversations");
    }
  };
  const handleForwardSelected = () => {
    if (selectedMessages.length) openForwardPicker(selectedMessages);
  };
  const closeForwardPicker = () => {
    setForwardOpen(false);
    setForwardQueue([]);
    setForwardError(null);
    exitSelectMode();
  };

  const confirmForwardTarget = async (targetConvId) => {
    if (!forwardQueue.length || forwardBusy) return;
    setForwardBusy(true);
    setForwardError(null);
    let ok = 0;
    let firstErr = null;
    for (const m of forwardQueue) {
      if (!m.id) continue;
      try {
        await apiPost(`/api/v1/conversations/${targetConvId}/messages`, {
          forwardedFromId: m.id,
        });
        ok += 1;
      } catch (err) {
        firstErr = firstErr || err?.message || "Could not forward";
      }
    }
    setForwardBusy(false);
    if (ok === 0) {
      setForwardError(firstErr || "Could not forward");
      return;
    }
    setForwardOpen(false);
    setForwardQueue([]);
    exitSelectMode();
    showNotice(ok === 1 ? "Message forwarded" : `${ok} messages forwarded`);
  };

  const handleDeleteSelected = async () => {
    if (!selectionAllOwn || !selectedMessages.length) return;
    if (!window.confirm(`Delete ${selectedMessages.length} message(s)?`))
      return;
    const ids = selectedMessages.map((m) => m.id);
    setMessages((prev) => prev.filter((m) => !ids.includes(m.id)));
    exitSelectMode();
    let failed = 0;
    for (const id of ids) {
      try {
        await apiDelete(`/api/v1/messages/${id}`);
      } catch {
        failed += 1;
      }
    }
    showNotice(
      failed
        ? `Deleted ${ids.length - failed} message(s)`
        : `Deleted ${ids.length} message(s)`,
    );
  };

  // Auto-mark read when user scrolls near bottom and unread separator is visible
  useEffect(() => {
    if (!firstUnreadId || !scrollRef.current) return;
    const el = scrollRef.current;
    const isNearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    if (!isNearBottom) return;
    const t = setTimeout(() => {
      markConversationRead();
    }, 800);
    return () => clearTimeout(t);
  }, [firstUnreadId, messages.length]);

  // Per-Space palette needs the current theme colors; call this hook above the
  // conditional return so the hook order never changes between renders.
  const memberColors = useTheme().colors;

  if (!conversation) return <EmptyState />;

  const headerName = isSelf
    ? "Saved Messages"
    : isChannel
      ? `#${conversation.name || "general"}`
      : isGroup
        ? conversation.name || "Group"
        : otherName;
  const headerAvatar = isChannel
    ? {
        name: `#${conversation.name || "general"}`,
        avatarStyle: null,
        avatarUrl: conversation.avatarUrl || null,
        isPlus: false,
      }
    : isGroup
      ? {
          name: conversation.name || "Group",
          avatarStyle: null,
          avatarUrl: conversation.avatarUrl,
          isPlus: false,
        }
      : {
          name: participantAvatarName(other),
          avatarStyle: other?.avatarStyle,
          avatarUrl: other?.avatarUrl,
          isPlus: other?.isPlus,
        };

  // Per-Space palette: while a Space channel is open, scope the Space's colors
  // to this panel. CSS custom properties cascade to descendants only, so the
  // chat view takes on the Space's identity while the rest of the app (sidebar,
  // lists) keeps the member's own theme.
  const spaceAppearance = space?.appearance;
  const spaceThemeVars =
    isChannel && spaceAppearance && customIsActive(spaceAppearance)
      ? cssVarsForColors(derivePalette(memberColors, spaceAppearance))
      : undefined;

  // Chat look: wallpaper + bubble style. In a Space channel the Space's own
  // look wins per-field when it is set (a Space may pin "plain" to override
  // members' wallpapers); otherwise the member's personal chat appearance
  // applies (defaults: plain + rounded). Both values re-tint through CSS
  // vars, so they compose with per-Space palettes automatically.
  const chatLook = resolveChatLook({
    conversationAppearance:
      isChannel || isSelf || !conversation?.appearance
        ? null
        : conversation.appearance,
    spaceAppearance: isChannel ? spaceAppearance : null,
    personalAppearance: currentUser?.appearance,
  });
  const chatWallpaperCss = wallpaperCss(chatLook.wallpaper);

  const pinPreview = (pm) => {
    if (pm.content) {
      const flat = pm.content.replace(/\s+/g, " ").trim();
      return flat.length > 48 ? `${flat.slice(0, 48)}…` : flat;
    }
    const files = pm.attachments || [];
    if (files.length === 1) {
      const f = files[0];
      if (f.kind === "image") return "📷 photo";
      if (f.kind === "audio") return "🎙️ Voice message";
      return `📎 ${f.fileName}`;
    }
    if (files.length > 1) return `📎 ${files.length} attachments`;
    return "Message";
  };
  const actionBtnCls =
    "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--text-primary)] disabled:pointer-events-none disabled:opacity-40";

  // Fresh handlers + per-conversation context for <MessageRows>. Mutated in
  // place on every render so the memo boundary sees a stable prop identity
  // while rows always call the latest closures when they do re-render.
  // Cozy (Discord-style) identity fallback: the member index usually holds
  // every participant, but when it doesn't (e.g. own messages in some DMs)
  // the session user fills the name/avatar for the cozy row header.
  const cozySelfLabel =
    currentUser?.displayName || currentUser?.username || "You";
  rowsCtx.current = {
    userId,
    otherId,
    otherName,
    isGroup,
    isChannel,
    isDm,
    membersById,
    bubbleStyle: chatLook.bubbleStyle,
    cozySelfLabel,
    cozySelfAvatarStyle: currentUser?.avatarStyle || null,
    cozySelfAvatarUrl: currentUser?.avatarUrl || null,
    cozySelfIsPlus: isPlusUser(currentUser),
    participants: conversation?.participants || [],
    viewerId: isChannel ? undefined : userId,
    isBlockedByMe,
    setProfileUsername,
    setEditingId,
    setEditText,
    toggleReaction,
    saveEdit,
    removeMessage,
    retry,
    handleReply,
    handleMarkUnread,
    handleCopyMessage,
    toggleSavedMessage,
    openForwardPicker,
    handlePinToggle,
    enterSelectMode,
    handleShareMessage,
    openThread,
    openProfileForSender,
    handleUnblock,
    handleBlock,
    toggleSelected,
    handlePollVote,
    handlePollRetract,
    handlePollEnd,
    pollVoteBusyId,
    onViewHistory: openHistory,
  };

  return (
    <div
      className={`relative isolate flex h-full min-w-0 flex-col overflow-hidden bg-[var(--bg-base)] kivo-bubbles-${chatLook.bubbleStyle}`}
      style={spaceThemeVars}
    >
      {/* Wallpaper layer — sits under every opaque surface (header,
                pinned banner, composer) and shows through the transparent
                message list, fixed while messages scroll. */}
      {convId && chatWallpaperCss && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0"
          style={chatWallpaperCss}
        />
      )}
      {/* Header — floating glass card on desktop, classic bar on mobile
          (mobile keeps sticky + bg when keyboard opens) */}
      <div className="relative z-10 flex h-14 shrink-0 items-center gap-3 border-b border-[var(--border)] bg-[var(--bg-base)] px-4 max-md:sticky max-md:top-0 max-md:z-30 max-md:shrink-0 max-md:gap-2 max-md:px-3 md:absolute md:inset-x-4 md:top-3 md:z-30 md:rounded-2xl md:border md:bg-[var(--bg-elevated)]/70 md:px-3 md:shadow-lg md:backdrop-blur-xl md:supports-[backdrop-filter]:bg-[var(--bg-elevated)]/60">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to conversations"
            className="flex items-center gap-1 rounded-full bg-[#1c1c1c] border border-[#2a2a2a] px-3 py-1.5 text-[13px] font-medium text-white shadow-sm transition-colors duration-200 hover:bg-[#232323]"
          >
            <ChevronLeft />
          </button>
        )}
        {isSelf ? (
          <span
            aria-hidden="true"
            className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)] text-[var(--on-accent)]"
          >
            <Bookmark className="h-5 w-5" strokeWidth={1.8} />
          </span>
        ) : (
          <Avatar
            name={headerAvatar.name}
            online={isGroup || isChannel ? false : otherOnline}
            avatarStyle={headerAvatar.avatarStyle}
            url={headerAvatar.avatarUrl}
            size="xl"
            isPlus={Boolean(headerAvatar.isPlus)}
          />
        )}
        <div className="min-w-0 flex-1">
          {(() => {
            const isDmHeader = !isGroup && !isChannel && !isSelf;
            const hStyle = isDmHeader ? usernameColorStyle(other) : {};
            const hClass = isDmHeader ? usernameColorClass(other) : "";
            return (
              <p
                style={isDmHeader ? hStyle : undefined}
                className={`truncate text-sm font-medium ${isDmHeader && hClass ? hClass : isDmHeader && hStyle.color ? "" : "text-[var(--text-primary)]"}`}
              >
                {headerName}
              </p>
            );
          })()}
          <p className="truncate text-[12px] text-[var(--text-muted)]">
            {isSelf ? (
              <span>Private space · only you can see this</span>
            ) : isGroup || isChannel ? (
              <span>
                {conversation.participants?.length || 0} members
                {isChannel ? " • Space channel" : ""}
              </span>
            ) : (
              <StatusText
                online={otherOnline}
                lastActiveAt={
                  lastActiveByUser[otherId] || other?.lastActiveAt || null
                }
              />
            )}
          </p>
        </div>
        {callsEnabled &&
          conversation &&
          !isChannel &&
          !isSelf &&
          !isBlockedByMe &&
          !isBlockedByOther && (
            <>
              <button
                type="button"
                onClick={() => startCall?.(conversation, "voice")}
                disabled={inAnyCall || isOffline}
                aria-label="Start voice call"
                title={inAnyCall ? "Already in a call" : "Voice call"}
                className="flex size-9 items-center justify-center rounded-nav border border-[var(--border)] text-[var(--text-muted)] transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[var(--hover)] hover:text-[var(--text-primary)] disabled:pointer-events-none disabled:opacity-40"
              >
                <Phone className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => startCall?.(conversation, "video")}
                disabled={inAnyCall || isOffline}
                aria-label="Start video call"
                title={inAnyCall ? "Already in a call" : "Video call"}
                className="flex size-9 items-center justify-center rounded-nav border border-[var(--border)] text-[var(--text-muted)] transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[var(--hover)] hover:text-[var(--text-primary)] disabled:pointer-events-none disabled:opacity-40"
              >
                <Video className="h-5 w-5" />
              </button>
            </>
          )}
        {conversation && !isChannel && !isSelf && (
          <button
            type="button"
            onClick={() => setLookOpen(true)}
            aria-label="Chat look"
            className="max-md:hidden flex size-9 items-center justify-center rounded-nav border border-[var(--border)] text-[var(--text-muted)] transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[var(--hover)] hover:text-[var(--text-primary)]"
          >
            <Palette className="h-5 w-5" />
          </button>
        )}
        {conversation && (
          <button
            type="button"
            onClick={() => setMediaOpen(true)}
            aria-label="Shared media"
            title="Shared media"
            className="max-md:hidden flex size-9 items-center justify-center rounded-nav border border-[var(--border)] text-[var(--text-muted)] transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[var(--hover)] hover:text-[var(--text-primary)]"
          >
            <LayoutGrid className="h-5 w-5" />
          </button>
        )}
        {conversation && (
          <button
            type="button"
            onClick={openInChatSearch}
            aria-label="Search in conversation"
            title="Search in conversation (Ctrl+F)"
            aria-pressed={inChatSearchOpen}
            className={`max-md:hidden flex size-9 items-center justify-center rounded-nav border transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[var(--hover)] hover:text-[var(--text-primary)] ${inChatSearchOpen ? "border-[var(--accent)] bg-[var(--accent)] text-white" : "border-[var(--border)] text-[var(--text-muted)]"}`}
          >
            <Search className="h-5 w-5" />
          </button>
        )}
        {conversation && (
          <button
            type="button"
            onClick={runCatchUp}
            aria-label="Catch up with AI summary"
            title="Catch up — summarize recent messages"
            aria-pressed={catchUpOpen}
            disabled={catchUpBusy}
            className={`max-md:hidden flex size-9 items-center justify-center rounded-nav border transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[var(--hover)] hover:text-[var(--text-primary)] disabled:opacity-40 ${catchUpOpen ? "border-[var(--accent)] bg-[var(--accent)] text-white" : "border-[var(--border)] text-[var(--text-muted)]"}`}
          >
            <Sparkles className="h-5 w-5" />
          </button>
        )}
        {(isGroup || isChannel) && onOpenGroupSettings && (
          <button
            type="button"
            onClick={onOpenGroupSettings}
            aria-label="Group settings"
            className="flex size-9 items-center justify-center rounded-nav border border-[var(--border)] text-[var(--text-muted)] transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[var(--hover)] hover:text-[var(--text-primary)]"
          >
            <Users className="h-5 w-5" />
          </button>
        )}
        {isMobile && (
          <div ref={moreRef} className="relative">
            <motion.button
              type="button"
              onClick={() => setShowMore((v) => !v)}
              aria-haspopup="menu"
              aria-expanded={showMore}
              aria-label="More options"
              whileTap={reduce ? undefined : { scale: 0.96 }}
              className="flex size-9 items-center justify-center rounded-nav border border-[var(--border)] text-[var(--text-muted)] transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[var(--hover)] hover:text-[var(--text-primary)]"
            >
              <MoreVertical className="h-5 w-5" />
            </motion.button>
            <AnimatePresence>
              {showMore && (
                <motion.div
                  role="menu"
                  initial={
                    reduce
                      ? { opacity: 0 }
                      : {
                          opacity: 0,
                          y: 6,
                          scale: 0.98,
                          filter: "blur(4px)",
                        }
                  }
                  animate={{
                    opacity: 1,
                    y: 0,
                    scale: 1,
                    filter: "blur(0px)",
                  }}
                  exit={
                    reduce
                      ? { opacity: 0 }
                      : {
                          opacity: 0,
                          y: 4,
                          scale: 0.98,
                          filter: "blur(4px)",
                        }
                  }
                  transition={
                    reduce
                      ? { duration: 0 }
                      : {
                          duration: 0.22,
                          ease: [0.22, 1, 0.36, 1],
                        }
                  }
                  className="absolute right-0 top-full z-30 mt-2 min-w-48 origin-top-right overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] p-1.5 shadow-xl"
                >
                  {isDm && otherId && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowMore(false);
                        setProfileUsername(other?.username || otherName);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] text-[var(--text-primary)] hover:bg-[var(--hover)]"
                    >
                      <User className="h-4 w-4" /> Profile
                    </button>
                  )}
                  {!isChannel && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowMore(false);
                        setLookOpen(true);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] text-[var(--text-primary)] hover:bg-[var(--hover)]"
                    >
                      <Palette className="h-4 w-4" /> Chat look
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowMore(false);
                      setMediaOpen(true);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] text-[var(--text-primary)] hover:bg-[var(--hover)]"
                  >
                    <LayoutGrid className="h-4 w-4" /> Shared media
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowMore(false);
                      openInChatSearch();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] text-[var(--text-primary)] hover:bg-[var(--hover)]"
                  >
                    <Search className="h-4 w-4" /> Search in conversation
                  </button>
                  {isDm && otherId && (
                    <>
                      <div className="mx-3 my-1 h-px bg-[var(--border)]" />
                      {isBlockedByMe ? (
                        <button
                          type="button"
                          role="menuitem"
                          disabled={blockBusy}
                          onClick={handleUnblock}
                          className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] text-[var(--text-primary)] hover:bg-[var(--hover)] disabled:opacity-40"
                        >
                          <ShieldBan className="h-4 w-4" /> Unblock {otherName}
                        </button>
                      ) : (
                        <button
                          type="button"
                          role="menuitem"
                          disabled={blockBusy}
                          onClick={handleBlock}
                          className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] text-[var(--destructive)] hover:bg-[var(--hover)] disabled:opacity-40"
                        >
                          <Ban className="h-4 w-4" /> Block {otherName}
                        </button>
                      )}
                      <button
                        type="button"
                        role="menuitem"
                        disabled={blockBusy}
                        onClick={handleRemoveFriend}
                        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] text-[var(--text-muted)] hover:bg-[var(--hover)] hover:text-[var(--destructive)] disabled:opacity-40"
                      >
                        <UserMinus className="h-4 w-4" /> Remove friend
                      </button>
                    </>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </div>

      {/* Desktop spacer — clears the floating header overlay (mobile: hidden) */}
      <div aria-hidden="true" className="hidden shrink-0 md:block md:h-[76px]" />

      {/* In-chat search — Ctrl+F scoped, highlight inside MessageRows without leaving panel */}
      <AnimatePresence>
        {inChatSearchOpen && (
          <motion.div
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: -6 }}
            animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: -6 }}
            transition={
              reduce
                ? { duration: 0 }
                : { duration: 0.18, ease: [0.22, 1, 0.36, 1] }
            }
            className="relative z-10 flex shrink-0 items-center gap-2 border-b border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2"
            role="search"
            aria-label="Search in conversation"
          >
            <div className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--bg-base)] px-3 py-1.5 focus-within:border-[var(--accent)] focus-within:ring-1 focus-within:ring-[var(--accent)]">
              <Search
                className="h-4 w-4 shrink-0 text-[var(--text-muted)]"
                aria-hidden
              />
              <input
                ref={inChatSearchInputRef}
                value={inChatQuery}
                onChange={(e) => setInChatQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (e.shiftKey) stepInChat(-1);
                    else stepInChat(1);
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    stepInChat(-1);
                  } else if (e.key === "ArrowDown") {
                    e.preventDefault();
                    stepInChat(1);
                  } else if (e.key === "Escape") {
                    e.preventDefault();
                    closeInChatSearch();
                  } else if (e.key === "F" && (e.ctrlKey || e.metaKey)) {
                    e.preventDefault();
                  }
                }}
                placeholder="Search in conversation…"
                aria-label="Search in conversation"
                className="min-w-0 flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />
              {inChatQuery ? (
                <button
                  type="button"
                  onClick={() => setInChatQuery("")}
                  aria-label="Clear search"
                  className="flex size-6 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--hover)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
            <span
              aria-live="polite"
              className={`hidden shrink-0 text-[12px] tabular-nums sm:inline ${inChatQuery && inChatMatches.length === 0 ? "text-[var(--destructive)]" : "text-[var(--text-muted)]"}`}
            >
              {inChatQuery
                ? inChatMatches.length
                  ? `${inChatCurrentIdx + 1} / ${inChatMatches.length}`
                  : "No matches"
                : `${messages.filter((m) => m.type !== "system" && !m.isDeleted).length} messages`}
            </span>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => stepInChat(-1)}
                disabled={!inChatMatches.length}
                aria-label="Previous match (Shift+Enter)"
                className="flex size-8 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--bg-base)] text-[var(--text-muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--text-primary)] disabled:opacity-40 disabled:pointer-events-none"
              >
                <ArrowUp className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => stepInChat(1)}
                disabled={!inChatMatches.length}
                aria-label="Next match (Enter)"
                className="flex size-8 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--bg-base)] text-[var(--text-muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--text-primary)] disabled:opacity-40 disabled:pointer-events-none"
              >
                <ArrowDown className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={closeInChatSearch}
                aria-label="Close search (Escape)"
                className="flex size-8 items-center justify-center rounded-full border border-transparent bg-[var(--bg-base)] text-[var(--text-muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* AI catch-up — summarize last 50 messages */}
      <AnimatePresence>
        {catchUpOpen && (
          <motion.div
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: -6 }}
            animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: -6 }}
            transition={
              reduce
                ? { duration: 0 }
                : { duration: 0.18, ease: [0.22, 1, 0.36, 1] }
            }
            className="relative z-10 shrink-0 border-b border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2"
            role="status"
            aria-label="AI catch-up summary"
          >
            <div className="flex items-center gap-2">
              <Sparkles
                className="h-4 w-4 shrink-0 text-[var(--accent)]"
                aria-hidden
              />
              <p className="flex-1 text-[13px] font-semibold text-[var(--text-primary)]">
                Catch up
              </p>
              <button
                type="button"
                onClick={() => setCatchUpOpen(false)}
                aria-label="Close catch-up"
                className="flex size-7 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--hover)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] p-2.5">
              {catchUpBusy && (
                <ThinkingIndicator
                  words={["Reading recent messages…", "Summarizing…"]}
                  className="text-[12px]"
                />
              )}
              {!catchUpBusy && catchUpError && (
                <p className="text-[12px] text-[var(--destructive)]">
                  {catchUpError}
                </p>
              )}
              {!catchUpBusy && !catchUpError && catchUpText && (
                <>
                  <StreamingText
                    text={catchUpText}
                    speed={40}
                    className="text-[13px] leading-snug"
                  />
                  {catchUpSource && (
                    <p className="mt-1.5 text-[10px] text-[var(--text-muted)]">
                      via {catchUpSource}
                    </p>
                  )}
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Ongoing-call Join pill — late join / rejoin after a drop */}
      {ongoingCall?.active && !inThisCall && (
        <div className="relative z-10 flex shrink-0 items-center justify-center border-b border-[var(--border)] bg-[var(--bg-surface)] px-4 py-1.5">
          <button
            type="button"
            onClick={() => joinOngoing?.(conversation)}
            disabled={inAnyCall}
            className="flex items-center gap-2 rounded-full bg-[#22c55e]/15 px-4 py-1.5 text-[12px] font-semibold text-[#22c55e] transition-opacity hover:opacity-90 disabled:pointer-events-none disabled:opacity-40"
          >
            <span className="size-1.5 animate-pulse rounded-full bg-[#22c55e]" />
            Ongoing call
            {ongoingCall.participantCount > 0 && (
              <span>· {ongoingCall.participantCount}</span>
            )}
            <span className="underline underline-offset-2">Join</span>
          </button>
        </div>
      )}

      {/* Pinned messages banner — newest pins first, jump-to-message on tap */}
      {pinnedMessages.length > 0 && !selectMode && (
        <div className="relative z-10 flex shrink-0 items-center gap-2 overflow-x-auto border-b border-[var(--border)] bg-[var(--bg-surface)] px-4 py-1.5 scrollbar-none">
          <Pin className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
          {pinnedMessages.slice(0, 3).map((pm) => (
            <button
              key={pm.id}
              type="button"
              onClick={() => scrollToMessageId(pm.id)}
              className="flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-base)] px-2.5 py-0.5 text-[11px] text-[var(--text-muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--text-primary)]"
            >
              <span className="font-medium text-[var(--text-primary)]">
                {senderName(pm.senderId)}
              </span>
              <span className="max-w-40 truncate">{pinPreview(pm)}</span>
            </button>
          ))}
          {pinnedMessages.length > 3 && (
            <span className="shrink-0 text-[11px] text-[var(--text-muted)]">
              +{pinnedMessages.length - 3} more
            </span>
          )}
        </div>
      )}

      {/* Messages */}
      <div
        ref={scrollRef}
        onScroll={(e) => {
          if (e.currentTarget.scrollTop <= 8) loadOlder();
          const el = e.currentTarget;
          const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
          setShowJumpPill(dist > PILL_SHOW_PX);
          // if near bottom and unread exists, mark as read (removes separator)
          if (firstUnreadId) {
            const nearBottom = dist < NEAR_BOTTOM_PX;
            if (nearBottom) markConversationRead();
          }
        }}
        className="t-scroll relative z-10 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain touch-pan-y px-4 py-4 max-md:pt-3"
        style={{ overscrollBehavior: "contain" }}
      >
        {loadingHistory && (
          <p className="py-2 text-center text-[12px] text-[var(--text-muted)]">
            Loading…
          </p>
        )}
        <div
          key={convId}
          className="t-panel-in mx-auto flex max-w-4xl flex-col"
        >
          {isSelf && messages.length === 0 && !loadingHistory && (
            <SavedSelfEmpty
              username={currentUser?.username || currentUser?.displayName}
            />
          )}
          <MessageRows
            messages={messages}
            threadSummaries={threadSummaries}
            onlineUsers={onlineUsers}
            firstUnreadId={firstUnreadId}
            editingId={editingId}
            editText={editText}
            replyingToId={replyingTo ? replyingTo.id : null}
            selectMode={selectMode}
            selectedIds={selectedIds}
            blockBusy={blockBusy}
            isMobile={isMobile}
            ctx={rowsCtx}
            searchQuery={inChatQuery}
            activeSearchId={activeInChatId}
            customEmojiMap={customEmojiMap}
            customEmojiById={customEmojiById}
          />
          {typing && (
            <div className="flex items-center gap-2 px-1 text-[12px] text-[var(--text-muted)]">
              <span className="flex gap-1">
                <span className="size-1.5 animate-pulse rounded-full bg-[var(--text-muted)]" />
                <span className="size-1.5 animate-pulse rounded-full bg-[var(--text-muted)] [animation-delay:150ms]" />
                <span className="size-1.5 animate-pulse rounded-full bg-[var(--text-muted)] [animation-delay:300ms]" />
              </span>
              {typerName || headerName} is typing…
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      </div>

      {/* Jump-to-latest pill — only when scrolled up off the live edge */}
      <AnimatePresence>
        {showJumpPill && (
          <motion.button
            key="jump-latest"
            type="button"
            onClick={() => scrollToBottom()}
            aria-label={
              unreadCount > 0
                ? `Jump to latest, ${unreadCount} new messages`
                : "Jump to latest"
            }
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: 8 }}
            transition={
              reduce
                ? { duration: 0 }
                : { duration: 0.22, ease: [0.22, 1, 0.36, 1] }
            }
            className="absolute bottom-24 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-elevated)] py-1.5 pr-3.5 pl-3 text-[12px] font-semibold text-[var(--text-primary)] shadow-xl hover:bg-[var(--hover)]"
          >
            {unreadCount > 0 ? (
              <span className="flex size-5 items-center justify-center rounded-full bg-[var(--accent)] text-[11px] font-bold text-[var(--on-accent)]">
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            ) : null}
            {unreadCount > 0 ? "New messages" : "Latest"}
            <ArrowDown className="h-3.5 w-3.5" aria-hidden />
          </motion.button>
        )}
      </AnimatePresence>

      {/* Composer / selection toolbar — detached floating glass on desktop */}
      <div className="relative z-20 shrink-0 border-t border-[var(--border)] p-3 max-sm:p-2 pb-[max(env(safe-area-inset-bottom),1rem)] md:border-t-0 md:bg-transparent md:p-4">
        {selectMode && (
          <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2 rounded-inputs border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2">
            <span className="flex items-center gap-2 text-[13px] font-medium text-[var(--text-primary)]">
              <CheckCheck className="h-4 w-4 text-[var(--accent)]" />
              {selectedMessages.length} selected
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleCopySelected}
                disabled={!selectedMessages.length}
                className={actionBtnCls}
              >
                <Copy className="h-4 w-4" /> Copy
              </button>
              <button
                type="button"
                onClick={handleForwardSelected}
                disabled={!selectedMessages.length}
                className={actionBtnCls}
              >
                <Forward className="h-4 w-4" /> Forward
              </button>
              <button
                type="button"
                onClick={handleDeleteSelected}
                disabled={!selectionAllOwn}
                title={
                  selectionAllOwn
                    ? "Delete selected messages"
                    : "Only your own messages can be deleted"
                }
                className={`${actionBtnCls} ${
                  selectionAllOwn ? "text-[var(--destructive)]" : ""
                }`}
              >
                <Trash className="h-4 w-4" /> Delete
              </button>
              <button
                type="button"
                onClick={exitSelectMode}
                className={`${actionBtnCls} text-[var(--text-primary)]`}
              >
                <X className="h-4 w-4" /> Cancel
              </button>
            </div>
          </div>
        )}
        <div
          className="mx-auto max-w-4xl"
          style={selectMode ? { display: "none" } : undefined}
        >
          {replyingTo && !isBlockedByMe && !isBlockedByOther && canPost && (
            <div className="mb-2 overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2">
              <div className="flex items-start gap-2 min-w-0">
                <span className="shrink-0 text-[var(--accent)]">
                  <Reply className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1 overflow-hidden">
                  <span className="block text-[12px] font-medium text-[var(--text-primary)]">
                    {senderName(replyingTo.senderId)}
                  </span>
                  <span className="block w-full break-words text-[12px] text-[var(--text-muted)] [overflow-wrap:anywhere]">
                    {replyingTo.content}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={cancelReply}
                  className="shrink-0 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  aria-label="Cancel reply"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
          <AnimatePresence mode="wait">
            {isBlockedByOther ? (
              <motion.div
                key="blocked-other"
                initial={
                  reduce
                    ? { opacity: 0 }
                    : {
                        opacity: 0,
                        y: 8,
                        filter: "blur(4px)",
                      }
                }
                animate={{
                  opacity: 1,
                  y: 0,
                  filter: "blur(0px)",
                }}
                exit={
                  reduce
                    ? { opacity: 0 }
                    : {
                        opacity: 0,
                        y: -6,
                        filter: "blur(4px)",
                      }
                }
                transition={
                  reduce
                    ? { duration: 0 }
                    : {
                        duration: 0.24,
                        ease: [0.22, 1, 0.36, 1],
                      }
                }
                className="flex items-center justify-center gap-2 rounded-inputs border border-[var(--destructive)]/30 bg-[var(--destructive)]/10 px-4 py-3 text-sm text-[var(--destructive)]"
              >
                <Ban className="h-4 w-4 shrink-0" />
                <span>{otherName} blocked you</span>
              </motion.div>
            ) : isBlockedByMe ? (
              <motion.div
                key="blocked-me"
                initial={
                  reduce
                    ? { opacity: 0 }
                    : {
                        opacity: 0,
                        y: 8,
                        filter: "blur(4px)",
                      }
                }
                animate={{
                  opacity: 1,
                  y: 0,
                  filter: "blur(0px)",
                }}
                exit={
                  reduce
                    ? { opacity: 0 }
                    : {
                        opacity: 0,
                        y: -6,
                        filter: "blur(4px)",
                      }
                }
                transition={
                  reduce
                    ? { duration: 0 }
                    : {
                        duration: 0.24,
                        ease: [0.22, 1, 0.36, 1],
                      }
                }
                className="flex items-center justify-between gap-3 rounded-inputs border border-[var(--border)] bg-[var(--bg-surface)] px-4 py-3 text-sm text-[var(--text-muted)]"
              >
                <span className="flex items-center gap-2">
                  <Ban className="h-4 w-4 shrink-0" />
                  <span>You blocked {otherName}</span>
                </span>
                <motion.button
                  type="button"
                  disabled={blockBusy}
                  onClick={handleUnblock}
                  whileTap={reduce ? undefined : { scale: 0.96 }}
                  whileHover={reduce ? undefined : { scale: 1.02 }}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--accent)] px-3.5 py-1.5 text-[12px] font-semibold text-[var(--on-accent)] hover:opacity-90 disabled:opacity-40"
                >
                  Unblock
                </motion.button>
              </motion.div>
            ) : !canPost ? (
              <motion.div
                key="announcement"
                initial={reduce ? { opacity: 0 } : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduce ? { opacity: 0 } : { opacity: 0, y: -6 }}
                transition={
                  reduce
                    ? { duration: 0 }
                    : {
                        duration: 0.22,
                        ease: [0.22, 1, 0.36, 1],
                      }
                }
                className="flex items-center justify-center gap-2 rounded-inputs border border-[var(--border)] bg-[var(--bg-surface)] px-4 py-3 text-sm text-[var(--text-muted)]"
              >
                <Lock className="h-4 w-4 shrink-0" />
                <span>Only admins can post in this announcement channel</span>
              </motion.div>
            ) : (
              <motion.div
                key="composer"
                initial={reduce ? { opacity: 0 } : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduce ? { opacity: 0 } : { opacity: 0, y: 6 }}
                transition={
                  reduce
                    ? { duration: 0 }
                    : {
                        duration: 0.22,
                        ease: [0.22, 1, 0.36, 1],
                      }
                }
                className="relative z-20 rounded-inputs border border-[var(--border)] bg-[var(--bg-surface)] px-2 py-1.5 shadow-[0_2px_12px_-4px_rgba(25,23,28,0.12)] md:rounded-[28px] md:bg-[var(--bg-elevated)]/70 md:px-3 md:py-2 md:shadow-xl md:backdrop-blur-xl md:supports-[backdrop-filter]:bg-[var(--bg-elevated)]/60"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/gif,image/webp,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,text/plain"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length) addFiles(e.target.files);
                    e.target.value = "";
                  }}
                />
                <UploadPreview files={pendingFiles} onRemove={removeFile} />
                {aiOpen && canPost && !recording && (
                  <div className="mb-2 flex justify-start">
                    <AiAssist
                      text={text}
                      contextMessages={messages
                        .filter(
                          (m) =>
                            m.type !== "system" && !m.isDeleted && m.content,
                        )
                        .slice(-5)
                        .map((m) => m.content)}
                      onInsert={(next) => {
                        setText(next);
                        setSendError(null);
                        requestAnimationFrame(() =>
                          textareaRef.current?.focus(),
                        );
                      }}
                      onClose={() => setAiOpen(false)}
                    />
                  </div>
                )}
                {scheduledList.length > 0 && (
                  <div className="mb-2 flex flex-col gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowScheduledList((v) => !v)}
                      className="self-start rounded-full border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-1 text-xs font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--text-primary)]"
                    >
                      <span className="flex items-center gap-1.5">
                        <Clock className="h-3 w-3" />
                        {scheduledList.length} scheduled
                      </span>
                    </button>
                    {showScheduledList && (
                      <div className="flex max-h-40 flex-col gap-1 overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] p-2">
                        {scheduledList.map((m) => (
                          <div
                            key={m.id}
                            className="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-[var(--hover)]"
                          >
                            <span className="min-w-0 flex-1 truncate text-[12px] text-[var(--text-primary)]">
                              {m.content || "(empty)"}
                            </span>
                            <span className="shrink-0 text-[11px] text-[var(--text-muted)]">
                              {m.scheduledAt
                                ? new Date(m.scheduledAt).toLocaleString()
                                : ""}
                            </span>
                            <button
                              type="button"
                              onClick={() => cancelScheduled(m.id)}
                              className="flex size-6 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--hover)] hover:text-[var(--destructive)]"
                              aria-label="Cancel scheduled"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                {/* On-device emoji suggestions for the draft — tap to insert. */}
                {emoSuggestions.length > 0 && !recording && (
                  <div
                    className="mb-2 flex items-center gap-1"
                    role="toolbar"
                    aria-label="Suggested emoji"
                  >
                    <Sparkles
                      className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]"
                      aria-hidden="true"
                    />
                    {emoSuggestions.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => insertEmoAtCaret(emoji)}
                        aria-label={`Insert ${emoji} emoji`}
                        title={`Insert ${emoji}`}
                        className="flex size-9 shrink-0 items-center justify-center rounded-xl text-[22px] leading-none transition-transform duration-150 hover:scale-110 hover:bg-[var(--hover)] active:scale-95"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                )}
                <div className="flex items-end gap-2 max-sm:gap-1.5">
                  {recording ? (
                    <div className="flex w-full items-center gap-3 px-1 py-1.5">
                      <span className="relative flex size-2.5 shrink-0">
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--destructive)] opacity-60" />
                        <span className="relative inline-flex size-2.5 rounded-full bg-[var(--destructive)]" />
                      </span>
                      <span className="shrink-0 text-sm tabular-nums text-[var(--text-primary)]">
                        {formatRecordTime(recording.seconds)}
                      </span>
                      {!recording.cancelling && !recording.handsfree && (
                        <ArrowUp
                          className="size-3.5 shrink-0 text-[var(--text-muted)]"
                          aria-hidden
                        />
                      )}
                      <span
                        className={`min-w-0 flex-1 truncate text-[12px] transition-colors ${
                          recording.cancelling
                            ? "text-[var(--destructive)]"
                            : "text-[var(--text-muted)]"
                        }`}
                      >
                        {recording.cancelling
                          ? "Release to cancel"
                          : recording.handsfree
                            ? "Recording… tap ✓ to send"
                            : "Release to send · slide up to cancel"}
                      </span>
                      {recording.handsfree && (
                        <button
                          type="button"
                          aria-label="Send voice message"
                          onClick={finishRecording}
                          className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-[var(--on-accent)] transition-[filter] hover:brightness-110"
                        >
                          <CheckCheck className="h-4 w-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label="Cancel recording"
                        onClick={cancelRecording}
                        className="flex size-8 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--text-primary)]"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <>
                      {emojiAutocompleteOpen && (
                        <CustomEmojiAutocomplete
                          emojis={usableCustomEmojis}
                          query={emojiQuery}
                          selectedIndex={emojiIndex}
                          onSelect={handleSelectEmoji}
                        />
                      )}
                      {mentionOpen && (
                        <MentionAutocomplete
                          participants={getFilteredParticipants(mentionQuery)}
                          query={mentionQuery}
                          selectedIndex={mentionIndex}
                          onSelect={handleSelectMention}
                        />
                      )}
                      {showEmoji && (
                        <EmojiPicker
                          customEmojis={usableCustomEmojis}
                          onSelect={(emoji) => {
                            const el = textareaRef.current;
                            const start = el ? el.selectionStart : text.length;
                            const end = el ? el.selectionEnd : text.length;
                            const next =
                              text.slice(0, start) + emoji + text.slice(end);
                            setText(next);
                            setShowEmoji(false);
                            requestAnimationFrame(() => {
                              if (!el) return;
                              const pos = start + emoji.length;
                              el.focus();
                              el.setSelectionRange(pos, pos);
                            });
                          }}
                          onSelectCustom={(ce) => {
                            const el = textareaRef.current;
                            const start = el ? el.selectionStart : text.length;
                            const end = el ? el.selectionEnd : text.length;
                            const inserted = `:${ce.name}:`;
                            const next =
                              text.slice(0, start) + inserted + text.slice(end);
                            setText(next);
                            setShowEmoji(false);
                            requestAnimationFrame(() => {
                              if (!el) return;
                              const pos = start + inserted.length;
                              el.focus();
                              el.setSelectionRange(pos, pos);
                            });
                          }}
                          onClose={() => setShowEmoji(false)}
                          ignoreRef={emojiBtnRef}
                        />
                      )}
                      <div className="relative flex shrink-0 items-center">
                        <button
                          ref={plusBtnRef}
                          type="button"
                          aria-label="More actions"
                          aria-expanded={composerMenuOpen}
                          aria-haspopup="dialog"
                          onClick={() => setComposerMenuOpen((v) => !v)}
                          disabled={!canPost}
                          className={`flex size-9 max-sm:size-8 shrink-0 items-center justify-center rounded-full border transition-colors duration-200 ${composerMenuOpen ? "border-[var(--accent)] bg-[var(--accent)] text-white" : "border-[var(--border)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:bg-[var(--hover)] hover:text-[var(--text-primary)]"} disabled:pointer-events-none disabled:opacity-40`}
                        >
                          <Plus
                            className={`h-5 w-5 max-sm:h-[18px] max-sm:w-[18px] transition-transform duration-200 ${composerMenuOpen ? "rotate-45" : "rotate-0"}`}
                          />
                        </button>
                      </div>

                      <button
                        ref={emojiBtnRef}
                        type="button"
                        onClick={() => setShowEmoji((v) => !v)}
                        aria-label="Emoji picker"
                        title="Emoji picker"
                        disabled={!canPost}
                        className={`flex size-9 max-sm:size-8 shrink-0 items-center justify-center rounded-full border transition-colors duration-200 ${showEmoji ? "border-[var(--accent)] bg-[var(--accent)] text-white" : "border-[var(--border)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:bg-[var(--hover)] hover:text-[var(--text-primary)]"} disabled:pointer-events-none disabled:opacity-40`}
                      >
                        <Smile className="h-5 w-5 max-sm:h-[18px] max-sm:w-[18px]" />
                      </button>

                      <button
                        ref={aiBtnRef}
                        type="button"
                        onClick={() => setAiOpen((v) => !v)}
                        aria-label="AI writing assist"
                        title="AI assist — grammar, rewrite, translate"
                        aria-expanded={aiOpen}
                        disabled={!canPost}
                        className={`flex size-9 max-sm:size-8 shrink-0 items-center justify-center rounded-full border transition-colors duration-200 ${!text.trim() && !aiOpen ? "max-sm:hidden" : ""} ${aiOpen ? "border-[var(--accent)] bg-[var(--accent)] text-white" : "border-[var(--border)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:bg-[var(--hover)] hover:text-[var(--text-primary)]"} disabled:pointer-events-none disabled:opacity-40`}
                      >
                        <Bot className="h-5 w-5 max-sm:h-[18px] max-sm:w-[18px]" />
                      </button>

                      <button
                        ref={micBtnRef}
                        type="button"
                        aria-label="Record voice message"
                        title="Hold to record — tap for hands-free"
                        onPointerDown={startRecording}
                        onPointerUp={endRecordingPress}
                        onPointerMove={moveDuringRecording}
                        onPointerCancel={cancelRecording}
                        onContextMenu={(e) => e.preventDefault()}
                        disabled={uploadBusy || !canPost}
                        className={`flex size-9 max-sm:size-8 shrink-0 touch-none select-none items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors duration-200 hover:bg-[var(--hover)] hover:text-[var(--text-primary)] active:text-[var(--accent)] disabled:pointer-events-none disabled:opacity-40 ${text.trim() ? "max-sm:hidden md:hidden" : ""}`}
                      >
                        <Mic className="h-5 w-5 max-sm:h-[18px] max-sm:w-[18px]" />
                      </button>

                      <textarea
                        ref={textareaRef}
                        value={text}
                        onChange={(e) => {
                          const val = e.target.value;
                          setText(val);
                          setSendError(null);
                          emitTyping();
                          checkAllTriggers(val, e.target.selectionStart);
                        }}
                        onPaste={(e) => {
                          // Pasting a screenshot/photo attaches it
                          // directly (text in the same paste still
                          // flows through normally).
                          const pasted = [
                            ...(e.clipboardData?.files || []),
                          ].filter((f) => f?.type?.startsWith("image/"));
                          if (
                            !pasted.length ||
                            !convId ||
                            !canPost ||
                            recording ||
                            uploadBusy
                          ) {
                            return;
                          }
                          const named = pasted.map((f, i) =>
                            f.name
                              ? f
                              : new File(
                                  [f],
                                  `Pasted image ${Date.now() + i}.png`,
                                  {
                                    type: f.type || "image/png",
                                  },
                                ),
                          );
                          addFiles(named);
                        }}
                        onClick={(e) => {
                          checkAllTriggers(text, e.target.selectionStart);
                        }}
                        onKeyUp={(e) => {
                          if (
                            ["ArrowLeft", "ArrowRight", "Home", "End"].includes(
                              e.key,
                            )
                          ) {
                            checkAllTriggers(text, e.target.selectionStart);
                          }
                        }}
                        onKeyDown={(e) => {
                          if (emojiAutocompleteOpen) {
                            const filtered = getFilteredEmojis(emojiQuery);
                            if (e.key === "ArrowDown") {
                              e.preventDefault();
                              setEmojiIndex((prev) =>
                                filtered.length
                                  ? (prev + 1) % filtered.length
                                  : 0,
                              );
                              return;
                            }
                            if (e.key === "ArrowUp") {
                              e.preventDefault();
                              setEmojiIndex((prev) =>
                                filtered.length
                                  ? (prev - 1 + filtered.length) %
                                    filtered.length
                                  : 0,
                              );
                              return;
                            }
                            if (
                              (e.key === "Enter" || e.key === "Tab") &&
                              !e.shiftKey
                            ) {
                              e.preventDefault();
                              if (filtered[emojiIndex]) {
                                handleSelectEmoji(filtered[emojiIndex]);
                              } else {
                                setEmojiAutocompleteOpen(false);
                              }
                              return;
                            }
                            if (e.key === "Escape") {
                              e.preventDefault();
                              setEmojiAutocompleteOpen(false);
                              return;
                            }
                          }
                          if (mentionOpen) {
                            const filtered =
                              getFilteredParticipants(mentionQuery);
                            if (e.key === "ArrowDown") {
                              e.preventDefault();
                              setMentionIndex((prev) =>
                                filtered.length
                                  ? (prev + 1) % filtered.length
                                  : 0,
                              );
                              return;
                            }
                            if (e.key === "ArrowUp") {
                              e.preventDefault();
                              setMentionIndex((prev) =>
                                filtered.length
                                  ? (prev - 1 + filtered.length) %
                                    filtered.length
                                  : 0,
                              );
                              return;
                            }
                            if (
                              (e.key === "Enter" || e.key === "Tab") &&
                              !e.shiftKey
                            ) {
                              e.preventDefault();
                              if (filtered[mentionIndex]) {
                                handleSelectMention(filtered[mentionIndex]);
                              } else {
                                setMentionOpen(false);
                              }
                              return;
                            }
                            if (e.key === "Escape") {
                              e.preventDefault();
                              setMentionOpen(false);
                              return;
                            }
                          }

                          // ↑ on an empty composer edits your
                          // last message (Telegram/Discord
                          // behavior). Mention popup takes
                          // precedence when open.
                          if (
                            e.key === "ArrowUp" &&
                            !text.trim() &&
                            editingId == null
                          ) {
                            const lastOwn = [...messages]
                              .reverse()
                              .find(
                                (m) =>
                                  m.senderId === userId &&
                                  !m.isDeleted &&
                                  m.type !== "system" &&
                                  Boolean(m.content),
                              );
                            if (lastOwn) {
                              e.preventDefault();
                              setEditingId(lastOwn.id);
                              setEditText(lastOwn.content);
                              return;
                            }
                          }

                          if (e.key === "Enter" && !e.shiftKey) {
                            e.preventDefault();
                            send();
                          }
                        }}
                        placeholder="Type a message…"
                        aria-label="Message"
                        rows={1}
                        enterKeyHint="send"
                        className="max-h-40 min-h-[40px] min-w-0 flex-1 resize-none bg-transparent py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                      />
                      {isOffline && (
                        <span className="absolute -top-6 right-0 whitespace-nowrap text-[11px] text-[var(--text-muted)]">
                          You're offline — text messages will be queued
                        </span>
                      )}
                      <motion.button
                        type="button"
                        onClick={send}
                        onPointerDown={(e) => {
                          e.preventDefault();
                        }}
                        onMouseDown={(e) => {
                          e.preventDefault();
                        }}
                        disabled={
                          !text.trim() &&
                          !pendingFiles.some((f) => f.status === "pending")
                        }
                        whileTap={reduce ? undefined : { scale: 0.96 }}
                        className="shrink-0 rounded-nav bg-[var(--accent)] px-4 max-sm:px-3 py-2 text-[13px] font-medium text-[var(--on-accent)] transition-[filter,opacity] duration-200 hover:brightness-110 active:scale-[0.97] disabled:opacity-40 md:flex md:size-10 md:items-center md:justify-center md:rounded-full md:px-0 md:py-0"
                      >
                        <Send className="h-5 w-5" />
                      </motion.button>
                    </>
                  )}
                </div>
                {sendError && (
                  <p className="mt-1.5 px-1 text-[11px] leading-snug text-[var(--destructive)]">
                    {sendError}
                  </p>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Mention profile drawer — local state, does not change route */}
      <ProfileDrawer
        username={profileUsername}
        open={Boolean(profileUsername)}
        onClose={() => setProfileUsername(null)}
        onMessage={(conv) => {
          setProfileUsername(null);
          if (onConversationUpdate && conv) onConversationUpdate(conv);
        }}
      />

      <PollCreateModal
        open={pollOpen}
        onClose={() => setPollOpen(false)}
        onCreate={handleCreatePoll}
        busy={pollBusy}
        me={currentUser}
      />

      {/* Composer + action drawer — default drawer style, file + poll */}
      <AnimatePresence>
        {composerMenuOpen && (
          <div className="fixed inset-0 z-[65] flex items-end justify-center sm:items-center">
            <motion.button
              type="button"
              aria-label="Close composer menu"
              onClick={() => setComposerMenuOpen(false)}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="absolute inset-0 bg-black/40 backdrop-blur-[2px] sm:bg-black/30"
            />
            <motion.div
              ref={composerMenuRef}
              role="dialog"
              aria-modal="true"
              aria-label="Attach or poll"
              initial={
                isMobile ? { y: "100%" } : { opacity: 0, scale: 0.96, y: 8 }
              }
              animate={isMobile ? { y: "0%" } : { opacity: 1, scale: 1, y: 0 }}
              exit={
                isMobile ? { y: "100%" } : { opacity: 0, scale: 0.96, y: 8 }
              }
              transition={
                isMobile
                  ? { type: "spring", damping: 28, stiffness: 380 }
                  : { duration: 0.18, ease: [0.16, 1, 0.3, 1] }
              }
              className="relative z-10 flex w-full max-w-md flex-col overflow-hidden rounded-t-[20px] border border-[var(--border)] bg-[var(--bg-elevated)] shadow-[0_24px_60px_-20px_rgba(0,0,0,0.45)] sm:rounded-2xl"
            >
              <div
                className="hidden h-1.5 w-9 self-center rounded-full bg-[var(--border)] max-sm:mt-2 max-sm:block"
                aria-hidden
              />
              <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
                <h3 className="text-sm font-semibold tracking-tight text-[var(--text-primary)]">
                  Add to message
                </h3>
                <button
                  type="button"
                  onClick={() => setComposerMenuOpen(false)}
                  className="flex size-8 items-center justify-center rounded-full hover:bg-[var(--hover)]"
                  aria-label="Close"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => {
                    setComposerMenuOpen(false);
                    if (!canPost || uploadBusy) return;
                    fileInputRef.current?.click();
                  }}
                  disabled={!canPost || uploadBusy}
                  className="group flex flex-col items-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-5 text-center transition-colors hover:border-[var(--accent)]/30 hover:bg-[var(--hover)] disabled:opacity-40"
                >
                  <span className="flex size-12 items-center justify-center rounded-full bg-[var(--accent)]/10 text-[var(--accent)] transition-colors group-hover:bg-[var(--accent)] group-hover:text-white">
                    <Paperclip className="h-6 w-6" />
                  </span>
                  <span className="text-sm font-medium text-[var(--text-primary)]">
                    Attach files
                  </span>
                  <span className="text-[11px] leading-tight text-[var(--text-muted)]">
                    Images, docs, up to 10
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setComposerMenuOpen(false);
                    if (!canPost || isOffline) return;
                    setPollOpen(true);
                  }}
                  disabled={!canPost || isOffline}
                  className="group flex flex-col items-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-5 text-center transition-colors hover:border-[var(--accent)]/30 hover:bg-[var(--hover)] disabled:opacity-40"
                >
                  <span className="flex size-12 items-center justify-center rounded-full bg-[var(--accent)]/10 text-[var(--accent)] transition-colors group-hover:bg-[var(--accent)] group-hover:text-white">
                    <BarChart3 className="h-6 w-6" />
                  </span>
                  <span className="text-sm font-medium text-[var(--text-primary)]">
                    Create poll
                  </span>
                  <span className="text-[11px] leading-tight text-[var(--text-muted)]">
                    2–8 options, live votes
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setComposerMenuOpen(false);
                    if (!canPost || !text.trim()) return;
                    openSchedulePicker();
                  }}
                  disabled={!canPost || !text.trim()}
                  className="group col-span-2 flex flex-col items-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-5 text-center transition-colors hover:border-[var(--accent)]/30 hover:bg-[var(--hover)] disabled:opacity-40 sm:col-span-1"
                >
                  <span className="flex size-12 items-center justify-center rounded-full bg-[var(--accent)]/10 text-[var(--accent)] transition-colors group-hover:bg-[var(--accent)] group-hover:text-white">
                    <Clock className="h-6 w-6" />
                  </span>
                  <span className="text-sm font-medium text-[var(--text-primary)]">
                    Schedule
                  </span>
                  <span className="text-[11px] leading-tight text-[var(--text-muted)]">
                    Send later
                  </span>
                </button>
              </div>
              <p className="px-4 pb-3 text-center text-[11px] text-[var(--text-muted)]">
                Polls work in DMs, groups & Space channels
              </p>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Forward picker — choose a conversation for the queued message(s) */}
      {forwardOpen && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center">
          <button
            type="button"
            aria-label="Close forward picker"
            onClick={closeForwardPicker}
            className="absolute inset-0 bg-black/50 backdrop-blur-sm"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Forward messages"
            className="relative z-10 flex max-h-[80dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-[var(--border)] bg-[var(--bg-elevated)] shadow-[0_24px_60px_-20px_rgba(0,0,0,0.45)] sm:rounded-2xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3.5">
              <div className="min-w-0">
                <h2 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
                  Forward to
                </h2>
                <p className="truncate text-[12px] text-[var(--text-muted)]">
                  {forwardQueue.length === 1
                    ? "1 message"
                    : `${forwardQueue.length} messages`}
                </p>
              </div>
              <button
                type="button"
                onClick={closeForwardPicker}
                aria-label="Close"
                className="flex size-9 items-center justify-center rounded-full border border-[var(--border)] text-[var(--text-muted)] hover:bg-[var(--hover)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {forwardError && (
                <p className="border-b border-[var(--border)] px-5 py-2.5 text-[12px] text-[var(--destructive)]">
                  {forwardError}
                </p>
              )}
              {!forwardError && forwardConvs.length === 0 ? (
                <p className="py-10 text-center text-[12px] text-[var(--text-muted)]">
                  Loading conversations…
                </p>
              ) : forwardError ? null : (
                <ul className="flex flex-col gap-0.5 p-2">
                  {forwardConvs.map((c) => {
                    const otherP =
                      c.type === "dm" ? otherParticipant(c, userId) : null;
                    const label =
                      c.type === "dm"
                        ? participantName(otherP)
                        : c.name || c.type;
                    const fIsPlus =
                      c.type === "dm" ? Boolean(otherP?.isPlus) : false;
                    const fAvatarStyle =
                      c.type === "dm" ? otherP?.avatarStyle || null : null;
                    const fAvatarUrl =
                      c.type === "dm"
                        ? otherP?.avatarUrl || c.avatarUrl
                        : c.avatarUrl;
                    return (
                      <li key={c.id}>
                        <button
                          type="button"
                          disabled={forwardBusy}
                          onClick={() => confirmForwardTarget(c.id)}
                          className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-[var(--hover)] disabled:opacity-50"
                        >
                          <Avatar
                            name={label}
                            avatarStyle={fAvatarStyle}
                            url={fAvatarUrl}
                            size="sm"
                            isPlus={fIsPlus}
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[13px] font-medium text-[var(--text-primary)]">
                              {label}
                            </span>
                            <span className="block text-[11px] text-[var(--text-muted)]">
                              {c.type === "dm"
                                ? "Direct message"
                                : c.type === "group"
                                  ? `${c.participants?.length || 0} members`
                                  : "Space channel"}
                            </span>
                          </span>
                          <Forward className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Transient action feedback (copied / forwarded / deleted) */}
      {notice && (
        <div
          role="status"
          className="pointer-events-none fixed bottom-24 left-1/2 z-[60] -translate-x-1/2 rounded-full border border-[var(--border)] bg-[var(--bg-elevated)] px-4 py-2 text-[12px] font-medium text-[var(--text-primary)] shadow-lg"
        >
          {notice}
        </div>
      )}

      {/* Thread side panel — desktop drawer / mobile sheet over this chat */}
      {threadRoot && (
        <ThreadPanel
          conversation={conversation}
          root={threadRoot}
          onClose={closeThread}
          onActivity={refreshThreadSummaries}
          onForward={(m) => openForwardPicker([m])}
          onOpenProfile={(username) => setProfileUsername(username)}
          isMobile={isMobile}
        />
      )}

      {/* Shared media drawer — desktop drawer / mobile sheet over this chat */}
      {mediaOpen && conversation && (
        <ChatMediaDrawer
          conversation={conversation}
          onClose={() => setMediaOpen(false)}
          onJumpToMessage={(id) => {
            setMediaOpen(false);
            scrollToMessageId(id);
          }}
          isMobile={isMobile}
        />
      )}

      {/* Shared chat look editor (DM/group wallpaper + bubble style) */}
      {lookOpen && conversation && !isChannel && (
        <ConversationLookModal
          conversation={conversation}
          onClose={() => setLookOpen(false)}
          onSaved={(updated) => {
            setLookOpen(false);
            if (onConversationUpdate && updated?.id)
              onConversationUpdate(updated);
          }}
        />
      )}

      <EditHistoryModal
        open={!!historyFor}
        history={historyData}
        onClose={() => {
          setHistoryFor(null);
          setHistoryData(null);
        }}
      />

      <ScheduledPicker
        open={showSchedulePicker}
        onClose={() => setShowSchedulePicker(false)}
        onConfirm={handleSchedule}
      />
    </div>
  );
}

export default ChatPanel;
