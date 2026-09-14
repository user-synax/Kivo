import { asyncHandler } from "../../utils/asyncHandler.js";
import {
  chessMoveSchema,
  inviteGameSchema,
  practiceSchema,
  progressSchema,
  finishSchema,
  quizAnswerSchema,
  tictactoeMoveSchema,
  parseBody,
} from "./games.validation.js";
import * as gamesService from "./games.service.js";

// Kivo Games REST surface. Thin controllers: validate → delegate → respond.
// Every service call re-checks conversation membership server-side.

// Send a play invite from the arena. Creates (or reuses) the DM and posts the
// chat chip; the game itself is played at /games.
export const inviteGame = asyncHandler(async (req, res) => {
  const { targetUserId, kind } = parseBody(inviteGameSchema, req.body);
  const game = await gamesService.inviteToGame({
    userId: req.user.userId,
    targetUserId,
    kind,
  });
  res.status(201).json({ success: true, data: game });
});

// Arena: pending invites waiting on me.
export const listInvites = asyncHandler(async (req, res) => {
  const invites = await gamesService.listInvites({ userId: req.user.userId });
  res.status(200).json({ success: true, data: invites });
});

// Arena: games I am currently part of (waiting or racing).
export const listMyGames = asyncHandler(async (req, res) => {
  const games = await gamesService.listMyGames({ userId: req.user.userId });
  res.status(200).json({ success: true, data: games });
});

export const getGame = asyncHandler(async (req, res) => {
  const game = await gamesService.getGame({
    gameId: req.params.id,
    userId: req.user.userId,
  });
  res.status(200).json({ success: true, data: game });
});

export const joinGame = asyncHandler(async (req, res) => {
  const game = await gamesService.joinGame({
    gameId: req.params.id,
    userId: req.user.userId,
  });
  res.status(200).json({ success: true, data: game });
});

export const declineGame = asyncHandler(async (req, res) => {
  const game = await gamesService.declineGame({
    gameId: req.params.id,
    userId: req.user.userId,
  });
  res.status(200).json({ success: true, data: game });
});

export const startGame = asyncHandler(async (req, res) => {
  const game = await gamesService.startGame({
    gameId: req.params.id,
    userId: req.user.userId,
  });
  res.status(200).json({ success: true, data: game });
});

export const reportProgress = asyncHandler(async (req, res) => {
  const { progress } = parseBody(progressSchema, req.body);
  const result = await gamesService.reportProgress({
    gameId: req.params.id,
    userId: req.user.userId,
    progress,
  });
  res.status(200).json({ success: true, data: result });
});

export const finishGame = asyncHandler(async (req, res) => {
  const { accuracy, elapsedMs } = parseBody(finishSchema, req.body);
  const game = await gamesService.finishGame({
    gameId: req.params.id,
    userId: req.user.userId,
    accuracy,
    elapsedMs,
  });
  res.status(200).json({ success: true, data: game });
});

export const cancelGame = asyncHandler(async (req, res) => {
  const game = await gamesService.cancelGame({
    gameId: req.params.id,
    userId: req.user.userId,
  });
  res.status(200).json({ success: true, data: game });
});

// Rematch: one tap from a finished race creates Game N+1 in the same
// conversation, carrying the best-of series forward.
export const rematchGame = asyncHandler(async (req, res) => {
  const game = await gamesService.rematchGame({
    gameId: req.params.id,
    userId: req.user.userId,
  });
  res.status(201).json({ success: true, data: game });
});

// Solo practice. Born active — the arena drops straight into the game view.
// Typing races a WPM bot, tic-tac-toe faces an instant-reply bot, quiz is solo.
export const startPractice = asyncHandler(async (req, res) => {
  const { difficulty, kind } = parseBody(practiceSchema, req.body);
  const game = await gamesService.startPractice({
    userId: req.user.userId,
    difficulty,
    kind,
  });
  res.status(201).json({ success: true, data: game });
});

// Weekly WPM board + my progression snapshot for the arena.
export const getLeaderboard = asyncHandler(async (req, res) => {
  const board = await gamesService.getLeaderboard({
    userId: req.user.userId,
    limit: req.query?.limit,
  });
  res.status(200).json({ success: true, data: board });
});

// Chess: legal moves for one square (tap-target dots). Read-only.
export const chessMoves = asyncHandler(async (req, res) => {
  const square = String(req.query?.square || "");
  const moves = await gamesService.chessLegalMovesFor({
    gameId: req.params.id,
    userId: req.user.userId,
    square,
  });
  res.status(200).json({ success: true, data: moves });
});

// Chess: play one move. Validated against the stored FEN; clocks, terminal
// detection and flag settle happen in the service.
export const playChessMove = asyncHandler(async (req, res) => {
  const { from, to, promotion } = parseBody(chessMoveSchema, req.body);
  const game = await gamesService.playChessMove({
    gameId: req.params.id,
    userId: req.user.userId,
    from,
    to,
    promotion,
  });
  res.status(200).json({ success: true, data: game });
});

// Chess: resign — the other player wins immediately.
export const resignChessGame = asyncHandler(async (req, res) => {
  const game = await gamesService.resignChessGame({
    gameId: req.params.id,
    userId: req.user.userId,
  });
  res.status(200).json({ success: true, data: game });
});

// Tic-Tac-Toe: play one mark. Validated against the stored board; terminal
// detection happens in the service in the same DB write.
export const playTicTacToeMove = asyncHandler(async (req, res) => {
  const { position } = parseBody(tictactoeMoveSchema, req.body);
  const game = await gamesService.playTicTacToeMove({
    gameId: req.params.id,
    userId: req.user.userId,
    position,
  });
  res.status(200).json({ success: true, data: game });
});

// Tic-Tac-Toe: resign — the other player wins immediately.
export const resignTicTacToeGame = asyncHandler(async (req, res) => {
  const game = await gamesService.resignTicTacToeGame({
    gameId: req.params.id,
    userId: req.user.userId,
  });
  res.status(200).json({ success: true, data: game });
});

// Quiz Duel: answer one question. Must arrive in order; the response carries
// instant feedback plus the updated session.
export const answerQuiz = asyncHandler(async (req, res) => {
  const { questionIndex, optionIndex } = parseBody(quizAnswerSchema, req.body);
  const result = await gamesService.answerQuiz({
    gameId: req.params.id,
    userId: req.user.userId,
    questionIndex,
    optionIndex,
  });
  res.status(200).json({ success: true, data: result });
});

// Quiz Duel: resign — the other player wins immediately.
export const resignQuizGame = asyncHandler(async (req, res) => {
  const game = await gamesService.resignQuizGame({
    gameId: req.params.id,
    userId: req.user.userId,
  });
  res.status(200).json({ success: true, data: game });
});

// Best-of series summary for a result screen.
export const getSeries = asyncHandler(async (req, res) => {
  const series = await gamesService.getSeries({
    seriesId: req.params.seriesId,
    userId: req.user.userId,
  });
  res.status(200).json({ success: true, data: series });
});
