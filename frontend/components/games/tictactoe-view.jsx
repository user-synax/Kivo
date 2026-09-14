"use client";

import { ArrowLeft, Bot, Flag, Grid3x3, Scale, Trophy } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { SeriesRematchCard } from "@/components/games/series-rematch-card";
import { apiGet, apiPost } from "@/lib/api";
import {
  gameIsActive,
  gameIsCancelled,
  gameIsFinished,
  initialsFor,
  isBotPlayer,
  isInGame,
  isMyTicTacToeTurn,
  isPracticeGame,
  joinedPlayers,
  myTicTacToeMark,
  tttEndReasonLabel,
  tttWinnerMark,
} from "@/lib/games";
import { playChessMove, playClick } from "@/lib/sound";

// Kivo Arena — Tic-Tac-Toe stage.
//
// Server owns the board, turns and results; this view renders + reports taps.
// One DB write per mark, bot replies instantly server-side in practice.
// Flat surfaces + lucide icons only — no gradients, no emojis.

function Mark({ value, dim }) {
  if (!value) return null;
  return (
    <span
      aria-hidden
      className={`font-semibold leading-none ${
        value === "X"
          ? "text-[var(--text-primary)]"
          : "text-[var(--text-muted)]"
      } ${dim ? "opacity-40" : ""}`}
      style={{
        fontFamily: "var(--font-display)",
        fontSize: "clamp(2rem,9vw,2.75rem)",
      }}
    >
      {value}
    </span>
  );
}

function ResignButton({ armed, busy, onResign, centered }) {
  return (
    <button
      type="button"
      onClick={onResign}
      disabled={busy}
      className={`flex min-h-[40px] items-center gap-1.5 rounded-full border px-4 py-2 text-[12.5px] font-semibold transition-all active:scale-95 disabled:opacity-50 ${
        centered ? "mx-auto" : ""
      } ${
        armed
          ? "border-[var(--destructive)]/50 bg-[var(--destructive)]/10 text-[var(--destructive)]"
          : "border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
      }`}
    >
      <Flag className="h-3.5 w-3.5" />
      {armed ? "Tap again to resign" : "Resign"}
    </button>
  );
}

export function TicTacToeView({ session, viewerId, onClose, onSession }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [resignArmed, setResignArmed] = useState(false);
  const [practiceBusy, setPracticeBusy] = useState(false);

  const sessionId = session?.id || null;
  const board = Array.isArray(session?.tictactoe?.board)
    ? session.tictactoe.board
    : Array(9).fill(null);
  const winnerMark = tttWinnerMark(session);
  const isDraw = gameIsFinished(session) && !session?.winnerId;
  const reasonText = tttEndReasonLabel(session?.tictactoe?.endReason);

  const onSessionRef = useRef(onSession);
  onSessionRef.current = onSession;

  // Poll while live so the opponent's marks land even if a socket event drops.
  useEffect(() => {
    if (!gameIsActive(session)) return undefined;
    const id = session?.id || null;
    if (!id) return undefined;
    const poll = setInterval(() => {
      apiGet(`/api/v1/games/${id}`)
        .then((data) => onSessionRef.current?.(data))
        .catch(() => {});
    }, 4000);
    return () => clearInterval(poll);
  }, [session]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset is keyed on game identity.
  useEffect(() => {
    setError(null);
    setResignArmed(false);
    setBusy(false);
  }, [sessionId]);

  const active = gameIsActive(session);
  const iAmIn = isInGame(session, viewerId);
  const myTurn = isMyTicTacToeTurn(session, viewerId);
  const myMark = myTicTacToeMark(session, viewerId);
  const joined = joinedPlayers(session);
  const opponent =
    joined.find((p) => String(p.userId) !== String(viewerId)) || null;
  const iWon = Boolean(
    session?.winnerId && String(session.winnerId) === String(viewerId),
  );

  const play = useCallback(
    async (position) => {
      if (!sessionId || busy || !active || !iAmIn) return;
      if (board[position]) return;
      if (!myTurn) return;
      setBusy(true);
      setError(null);
      try {
        playClick();
        const updated = await apiPost(
          `/api/v1/games/${sessionId}/tictactoe/move`,
          { position },
        );
        playChessMove();
        onSession?.(updated);
      } catch (e) {
        if (
          e?.code === "ILLEGAL_MOVE" ||
          e?.code === "NOT_YOUR_TURN" ||
          e?.code === "GAME_OVER"
        ) {
          try {
            const fresh = await apiGet(`/api/v1/games/${sessionId}`);
            onSession?.(fresh);
          } catch {}
        }
        setError(e?.message || "Could not play there");
      } finally {
        setBusy(false);
      }
    },
    [sessionId, busy, active, iAmIn, board, myTurn, onSession],
  );

  const resign = async () => {
    if (!resignArmed) {
      playClick();
      setResignArmed(true);
      setTimeout(() => setResignArmed(false), 4000);
      return;
    }
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      playClick();
      const updated = isPracticeGame(session)
        ? await apiPost(`/api/v1/games/${sessionId}/cancel`, {})
        : await apiPost(`/api/v1/games/${sessionId}/tictactoe/resign`, {});
      onSession?.(updated);
    } catch (e) {
      setError(e?.message || "Could not resign");
    } finally {
      setBusy(false);
      setResignArmed(false);
    }
  };

  const practiceAgain = async () => {
    if (practiceBusy) return;
    setPracticeBusy(true);
    setError(null);
    try {
      playClick();
      const next = await apiPost("/api/v1/games/practice", {
        kind: "tictactoe",
        difficulty: session?.botDifficulty || "medium",
      });
      onSession?.(next);
    } catch (e) {
      setError(e?.message || "Could not start practice");
    } finally {
      setPracticeBusy(false);
    }
  };

  if (!session) return null;

  const xPlayer = joined.find(
    (p) => String(p.userId) === String(session?.tictactoe?.xUserId),
  );
  const oPlayer = joined.find(
    (p) => String(p.userId) === String(session?.tictactoe?.oUserId),
  );

  return (
    <div className="fixed inset-0 z-50 flex h-[100dvh] flex-col overflow-hidden bg-[var(--bg-base)]">
      <div className="relative flex shrink-0 items-center gap-3 border-b border-[var(--border)] bg-[var(--bg-elevated)]/90 px-3 py-2.5 pt-[max(env(safe-area-inset-top),0.75rem)] backdrop-blur-md md:px-5">
        <button
          type="button"
          onClick={() => {
            playClick();
            onClose?.();
          }}
          aria-label="Back to arena"
          className="flex size-9 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--text-muted)] transition-all hover:bg-[var(--hover)] hover:text-[var(--text-primary)] active:scale-95"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--text-primary)]">
          <Grid3x3 className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h1
            className="truncate text-[15px] font-semibold leading-tight tracking-tight text-[var(--text-primary)]"
            style={{ fontFamily: "var(--font-display)" }}
          >
            TIC-TAC-TOE
          </h1>
          <p className="truncate text-[11px] leading-tight text-[var(--text-muted)]">
            {gameIsFinished(session)
              ? reasonText
              : gameIsCancelled(session)
                ? "Cancelled"
                : active
                  ? myTurn
                    ? `Your move · you are ${myMark || ""}`
                    : `${opponent?.displayName || "Opponent"} to move`
                  : "Waiting to begin"}
          </p>
        </div>
        {active && myMark && (
          <span
            className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-bold ${
              myTurn
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-600"
                : "border-[var(--border)] text-[var(--text-muted)]"
            }`}
          >
            {myTurn ? "YOUR MOVE" : `YOU ARE ${myMark}`}
          </span>
        )}
      </div>

      <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto flex w-full max-w-md flex-col gap-3 px-4 py-5 md:py-7">
          {gameIsCancelled(session) ? (
            <p className="py-10 text-center text-sm text-[var(--text-muted)]">
              This game was cancelled.
            </p>
          ) : !session?.tictactoe?.board ? (
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] px-4 py-10 text-center">
              <p className="text-[14px] font-medium text-[var(--text-primary)]">
                Waiting for {opponent?.displayName || "your opponent"} to
                accept…
              </p>
              <p className="mt-1 text-[12px] text-[var(--text-muted)]">
                Marks are drawn the moment they join.
              </p>
            </div>
          ) : gameIsFinished(session) ? (
            <div className="t-panel-in flex flex-col gap-3">
              <div className="flex flex-col items-center gap-1 rounded-[28px] border border-[var(--border)] bg-[var(--bg-surface)] px-4 py-7 text-center shadow-xl">
                <span className="flex size-14 items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] text-amber-500">
                  {isDraw ? (
                    <Scale className="h-7 w-7" />
                  ) : iWon ? (
                    <Trophy className="h-7 w-7" />
                  ) : (
                    <Grid3x3 className="h-7 w-7 text-[var(--text-muted)]" />
                  )}
                </span>
                <p
                  className="text-[24px] font-semibold tracking-tight text-[var(--text-primary)]"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  {isDraw
                    ? "Draw"
                    : iWon
                      ? "You won"
                      : `${(session.players || []).find((p) => String(p.userId) === String(session.winnerId))?.displayName || "Opponent"} won`}
                </p>
                <p className="rounded-full border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-1 text-[12px] font-bold text-[var(--text-primary)]">
                  {reasonText}
                  {winnerMark && winnerMark !== "draw"
                    ? ` · ${winnerMark} takes it`
                    : ""}
                </p>
                <div
                  className="mt-3 grid w-full grid-cols-3 gap-1.5"
                  aria-hidden
                >
                  {board.map((cell, i) => (
                    <span
                      // biome-ignore lint/suspicious/noArrayIndexKey: board squares are fixed positions 0–8.
                      key={i}
                      className="flex aspect-square items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)]"
                    >
                      <Mark value={cell} dim />
                    </span>
                  ))}
                </div>
              </div>
              {isPracticeGame(session) ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={practiceAgain}
                    disabled={practiceBusy}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-white px-3.5 py-2.5 text-[13px] font-semibold text-black transition-all hover:brightness-90 active:scale-95 disabled:opacity-50 min-h-[42px]"
                  >
                    Play again
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      playClick();
                      onClose?.();
                    }}
                    className="shrink-0 rounded-full border border-[var(--border)] px-3.5 py-2.5 text-[12.5px] font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--hover)] hover:text-[var(--text-primary)] min-h-[42px]"
                  >
                    Arena
                  </button>
                </div>
              ) : (
                <SeriesRematchCard
                  session={session}
                  viewerId={viewerId}
                  opponentId={opponent?.userId || null}
                  opponentName={opponent?.displayName || null}
                  onSession={onSession}
                  onClose={onClose}
                />
              )}
            </div>
          ) : (
            <>
              {error && (
                <p className="text-center text-[12px] text-[var(--destructive)]">
                  {error}
                </p>
              )}
              <div className="flex items-center gap-2">
                {[
                  { mark: "X", p: xPlayer },
                  { mark: "O", p: oPlayer },
                ].map(({ mark, p }) => {
                  const isMe = p && String(p.userId) === String(viewerId);
                  const toMove = active && session?.tictactoe?.turn === mark;
                  return (
                    <div
                      key={mark}
                      className={`flex min-w-0 flex-1 items-center gap-2 rounded-2xl border px-3 py-2.5 ${
                        isMe
                          ? "border-[var(--accent)]/30 bg-[var(--accent)]/[0.06]"
                          : "border-[var(--border)] bg-[var(--bg-surface)]"
                      }`}
                    >
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--accent)]/15 text-[11px] font-bold text-[var(--accent)]">
                        {p && isBotPlayer(p) ? (
                          <Bot className="h-4 w-4" />
                        ) : (
                          initialsFor(p?.displayName)
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium text-[var(--text-primary)]">
                          {p?.displayName || "Player"}
                          {isMe ? " (you)" : ""}
                        </span>
                        <span className="block text-[11px] text-[var(--text-muted)]">
                          plays {mark}
                        </span>
                      </span>
                      {toMove && (
                        <span className="size-2 shrink-0 rounded-full bg-emerald-500 animate-[kivo-race-pulse_1.2s_ease-in-out_infinite] motion-reduce:animate-none" />
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {board.map((cell, i) => {
                  const playable = active && iAmIn && myTurn && !cell && !busy;
                  return (
                    <button
                      // biome-ignore lint/suspicious/noArrayIndexKey: board squares are fixed positions 0–8.
                      key={i}
                      type="button"
                      aria-label={
                        cell ? `Taken by ${cell}` : `Play square ${i + 1}`
                      }
                      onClick={() => play(i)}
                      disabled={!playable}
                      className={`flex aspect-square items-center justify-center rounded-2xl border transition-all ${
                        cell
                          ? "border-[var(--border)] bg-[var(--bg-surface)]"
                          : playable
                            ? "border-[var(--border)] bg-[var(--bg-surface)] hover:border-[var(--accent)]/50 active:scale-95"
                            : "border-[var(--border)] bg-[var(--bg-surface)]/60 opacity-70"
                      }`}
                    >
                      <Mark value={cell} />
                    </button>
                  );
                })}
              </div>

              {active && iAmIn && (
                <div className="flex justify-center pt-1">
                  <ResignButton
                    armed={resignArmed}
                    busy={busy}
                    onResign={resign}
                  />
                </div>
              )}
              {!iAmIn && (
                <p className="text-center text-[12px] text-[var(--text-muted)]">
                  You are watching this game.
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default TicTacToeView;
