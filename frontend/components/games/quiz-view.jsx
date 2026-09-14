"use client";

import {
  ArrowLeft,
  Brain,
  Check,
  Loader2,
  Scale,
  Trophy,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { SeriesRematchCard } from "@/components/games/series-rematch-card";
import { apiGet, apiPost } from "@/lib/api";
import {
  gameIsActive,
  gameIsCancelled,
  gameIsFinished,
  initialsFor,
  isInGame,
  isPracticeGame,
  joinedPlayers,
  playerFor,
  quizEndReasonLabel,
  quizMyIndex,
  quizQuestions,
  quizScoreFor,
  quizScores,
  quizTotal,
} from "@/lib/games";
import { playClick, playJoin } from "@/lib/sound";

// Kivo Arena — Quiz Duel stage.
//
// Server owns questions, answers and scoring; this view renders + reports one
// answer at a time, in order. Instant per-answer feedback comes from the POST
// response; the broadcast carries counts only (no answer leaks).
// Flat surfaces + lucide icons only — no gradients, no emojis.

export function QuizView({ session, viewerId, onClose, onSession }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [lastVerdict, setLastVerdict] = useState(null);
  const [practiceBusy, setPracticeBusy] = useState(false);

  const sessionId = session?.id || null;
  const questions = quizQuestions(session);
  const total = quizTotal(session);
  const myIndex = quizMyIndex(session, viewerId);
  const myScore = quizScoreFor(session, viewerId);
  const scores = quizScores(session);

  const onSessionRef = useRef(onSession);
  onSessionRef.current = onSession;

  // Poll while live so the opponent's score lands even if a socket event drops.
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

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset is keyed on game + question identity.
  useEffect(() => {
    setError(null);
    setLastVerdict(null);
    setBusy(false);
  }, [sessionId, myIndex]);

  const active = gameIsActive(session);
  const finished = gameIsFinished(session);
  const iAmIn = isInGame(session, viewerId);
  const joined = joinedPlayers(session);
  const opponent =
    joined.find((p) => String(p.userId) !== String(viewerId)) || null;
  const me = playerFor(session, viewerId);
  const iFinished = Boolean(me?.finishedAt) || myIndex >= total;
  const iWon = Boolean(
    session?.winnerId && String(session.winnerId) === String(viewerId),
  );
  const isDraw = finished && !session?.winnerId;
  const reasonText = quizEndReasonLabel(session?.quiz?.endReason);

  const current =
    !finished && myIndex < questions.length ? questions[myIndex] : null;

  const answer = async (optionIndex) => {
    if (!sessionId || busy || !active || !iAmIn || iFinished || !current)
      return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiPost(`/api/v1/games/${sessionId}/quiz/answer`, {
        questionIndex: myIndex,
        optionIndex,
      });
      setLastVerdict(res?.correct === true ? "correct" : "wrong");
      if (res?.session) onSession?.(res.session);
      else {
        const fresh = await apiGet(`/api/v1/games/${sessionId}`);
        onSession?.(fresh);
      }
    } catch (e) {
      setError(e?.message || "Could not answer");
      try {
        const fresh = await apiGet(`/api/v1/games/${sessionId}`);
        onSession?.(fresh);
      } catch {}
    } finally {
      setBusy(false);
    }
  };

  const resign = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      playClick();
      const updated = isPracticeGame(session)
        ? await apiPost(`/api/v1/games/${sessionId}/cancel`, {})
        : await apiPost(`/api/v1/games/${sessionId}/quiz/resign`, {});
      onSession?.(updated);
    } catch (e) {
      setError(e?.message || "Could not leave");
    } finally {
      setBusy(false);
    }
  };

  const practiceAgain = async () => {
    if (practiceBusy) return;
    setPracticeBusy(true);
    setError(null);
    try {
      playJoin();
      const next = await apiPost("/api/v1/games/practice", { kind: "quiz" });
      onSession?.(next);
    } catch (e) {
      setError(e?.message || "Could not start practice");
    } finally {
      setPracticeBusy(false);
    }
  };

  const scoreLine = useMemo(() => {
    if (scores.length === 0) return null;
    return scores
      .map((s) => {
        const p = joined.find((x) => String(x.userId) === String(s.userId));
        return `${p?.displayName || "Player"} ${s.correct}`;
      })
      .join(" · ");
  }, [scores, joined]);

  if (!session) return null;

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
          <Brain className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h1
            className="truncate text-[15px] font-semibold leading-tight tracking-tight text-[var(--text-primary)]"
            style={{ fontFamily: "var(--font-display)" }}
          >
            QUIZ DUEL
          </h1>
          <p className="truncate text-[11px] leading-tight text-[var(--text-muted)]">
            {finished
              ? reasonText
              : gameIsCancelled(session)
                ? "Cancelled"
                : active
                  ? iFinished
                    ? "Locked in — waiting on your opponent…"
                    : `Question ${Math.min(myIndex + 1, total)} of ${total}`
                  : "Waiting to begin"}
          </p>
        </div>
        {active && (
          <span className="shrink-0 rounded-full border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono text-[12px] tabular-nums text-[var(--text-primary)]">
            {myScore ? `${myScore.correct}/${myScore.answered}` : `0/0`} ·{" "}
            {total}
          </span>
        )}
      </div>

      <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto flex w-full max-w-xl flex-col gap-3 px-4 py-5 md:py-7">
          {gameIsCancelled(session) ? (
            <p className="py-10 text-center text-sm text-[var(--text-muted)]">
              This game was cancelled.
            </p>
          ) : questions.length === 0 ? (
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] px-4 py-10 text-center">
              <p className="text-[14px] font-medium text-[var(--text-primary)]">
                Waiting for {opponent?.displayName || "your opponent"} to
                accept…
              </p>
              <p className="mt-1 text-[12px] text-[var(--text-muted)]">
                Five questions are drawn the moment they join.
              </p>
            </div>
          ) : finished ? (
            <div className="t-panel-in flex flex-col gap-3">
              <div className="flex flex-col items-center gap-1 rounded-[28px] border border-[var(--border)] bg-[var(--bg-surface)] px-4 py-7 text-center shadow-xl">
                <span className="flex size-14 items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] text-amber-500">
                  {isDraw ? (
                    <Scale className="h-7 w-7" />
                  ) : iWon ? (
                    <Trophy className="h-7 w-7" />
                  ) : (
                    <Brain className="h-7 w-7 text-[var(--text-muted)]" />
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
                  {scoreLine || reasonText}
                </p>
                <p className="text-[12px] text-[var(--text-muted)]">
                  {reasonText}
                </p>
              </div>

              {/* Review: full questions + correct answers now visible. */}
              <div className="flex flex-col gap-2">
                {questions.map((q, qi) => (
                  <div
                    key={`${qi}-${q.q.slice(0, 12)}`}
                    className="rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-3"
                  >
                    <p className="text-[13px] font-semibold text-[var(--text-primary)]">
                      <span className="mr-1.5 text-[var(--text-muted)]">
                        Q{qi + 1}.
                      </span>
                      {q.q}
                    </p>
                    <div className="mt-2 grid gap-1.5">
                      {(q.options || []).map((opt, oi) => {
                        const isAnswer = Number(q.answer) === oi;
                        return (
                          <span
                            // biome-ignore lint/suspicious/noArrayIndexKey: options are fixed A–D positions.
                            key={`${qi}-${oi}`}
                            className={`flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-[12.5px] ${
                              isAnswer
                                ? "border-emerald-500/40 bg-emerald-500/10 font-semibold text-emerald-600"
                                : "border-[var(--border)] text-[var(--text-muted)]"
                            }`}
                          >
                            {isAnswer ? (
                              <Check className="h-3.5 w-3.5 shrink-0" />
                            ) : (
                              <span className="w-3.5 shrink-0 text-center">
                                {String.fromCharCode(65 + oi)}
                              </span>
                            )}
                            <span className="min-w-0 flex-1 truncate">
                              {opt}
                            </span>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              {isPracticeGame(session) ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={practiceAgain}
                    disabled={practiceBusy}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-white px-3.5 py-2.5 text-[13px] font-semibold text-black transition-all hover:brightness-90 active:scale-95 disabled:opacity-50 min-h-[42px]"
                  >
                    {practiceBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : null}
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
              {/* Live scores */}
              <div className="flex items-center gap-2">
                {joined
                  .filter((p) => !p.isBot)
                  .map((p) => {
                    const s = quizScoreFor(session, p.userId);
                    const isMe = String(p.userId) === String(viewerId);
                    return (
                      <div
                        key={p.userId}
                        className={`flex min-w-0 flex-1 items-center gap-2 rounded-2xl border px-3 py-2.5 ${
                          isMe
                            ? "border-[var(--accent)]/30 bg-[var(--accent)]/[0.06]"
                            : "border-[var(--border)] bg-[var(--bg-surface)]"
                        }`}
                      >
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--accent)]/15 text-[11px] font-bold text-[var(--accent)]">
                          {initialsFor(p.displayName)}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-medium text-[var(--text-primary)]">
                            {p.displayName || "Player"}
                            {isMe ? " (you)" : ""}
                          </span>
                          <span className="block text-[11px] tabular-nums text-[var(--text-muted)]">
                            {s ? `${s.correct}/${s.answered} correct` : "0/0"}
                          </span>
                        </span>
                      </div>
                    );
                  })}
              </div>

              {/* Progress dots */}
              <div className="flex items-center gap-1.5" aria-hidden>
                {Array.from({ length: total }).map((_, i) => (
                  <span
                    // biome-ignore lint/suspicious/noArrayIndexKey: progress dots are fixed positions.
                    key={`qdot-${i}`}
                    className={`h-1.5 flex-1 rounded-full ${
                      i < myIndex
                        ? "bg-[var(--text-primary)]"
                        : i === myIndex
                          ? "bg-[var(--accent)]"
                          : "bg-[var(--bg-elevated)] border border-[var(--border)]"
                    }`}
                  />
                ))}
              </div>

              {error && (
                <p className="text-center text-[12px] text-[var(--destructive)]">
                  {error}
                </p>
              )}

              {iFinished ? (
                <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] px-4 py-10 text-center">
                  <p className="text-[14px] font-medium text-[var(--text-primary)]">
                    Locked in — {myScore?.correct ?? 0}/{total} correct
                  </p>
                  <p className="mt-1 text-[12px] text-[var(--text-muted)]">
                    {isPracticeGame(session)
                      ? "Wrapping up…"
                      : `Waiting on ${opponent?.displayName || "your opponent"}…`}
                  </p>
                </div>
              ) : current ? (
                <div className="t-panel-in rounded-[24px] border border-[var(--border)] bg-[var(--bg-surface)] p-4 md:p-5">
                  <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--text-muted)]">
                    Question {myIndex + 1} of {total}
                  </p>
                  <h2 className="mt-1 text-[17px] font-semibold leading-snug tracking-tight text-[var(--text-primary)]">
                    {current.q}
                  </h2>
                  <div className="mt-3 grid gap-2">
                    {(current.options || []).map((opt, oi) => (
                      <button
                        // biome-ignore lint/suspicious/noArrayIndexKey: options are fixed A–D positions.
                        key={`opt-${oi}`}
                        type="button"
                        onClick={() => answer(oi)}
                        disabled={busy || !iAmIn}
                        className="flex min-h-[48px] items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-left text-[14px] font-medium text-[var(--text-primary)] transition-all hover:border-[var(--accent)]/50 active:scale-[0.98] disabled:opacity-60"
                      >
                        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface)] text-[12px] font-bold text-[var(--text-muted)]">
                          {String.fromCharCode(65 + oi)}
                        </span>
                        <span className="min-w-0 flex-1">{opt}</span>
                        {busy && (
                          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[var(--text-muted)]" />
                        )}
                      </button>
                    ))}
                  </div>
                  {lastVerdict && (
                    <p
                      className={`mt-3 flex items-center justify-center gap-1.5 text-[13px] font-bold ${
                        lastVerdict === "correct"
                          ? "text-emerald-600"
                          : "text-[var(--destructive)]"
                      }`}
                    >
                      {lastVerdict === "correct" ? (
                        <>
                          <Check className="h-4 w-4" /> Correct
                        </>
                      ) : (
                        <>
                          <X className="h-4 w-4" /> Not quite
                        </>
                      )}
                    </p>
                  )}
                </div>
              ) : null}

              {active && iAmIn && !iFinished && (
                <button
                  type="button"
                  onClick={resign}
                  disabled={busy}
                  className="mx-auto text-[12px] font-medium text-[var(--text-muted)] hover:text-[var(--destructive)] disabled:opacity-50"
                >
                  Give up
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default QuizView;
