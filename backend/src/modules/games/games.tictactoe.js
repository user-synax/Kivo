// Kivo Games — pure Tic-Tac-Toe rules.
//
// Dependency-free like games.rules.js + games.chess.js: no Mongoose, no
// socket, no timers. The service owns persistence + turn mapping, this module
// owns the board truth. All functions are unit-testable without a database.

export const TTT_EXPIRE_MS = 2 * 24 * 60 * 60 * 1000; // abandoned boards reaped after 2 days
export const TTT_MARKS = ["X", "O"];

export const TTT_WIN_LINES = Object.freeze([
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
]);

function invalidMove(message = "Illegal move") {
  const err = new Error(message);
  err.statusCode = 400;
  err.code = "ILLEGAL_MOVE";
  return err;
}

export function tttEmptyBoard() {
  return Array(9).fill(null);
}

// Whose mark moves next from a board: X always starts, so X moves when
// counts are equal, otherwise O.
export function tttTurn(board) {
  const b = Array.isArray(board) ? board : [];
  let x = 0;
  let o = 0;
  for (const cell of b) {
    if (cell === "X") x += 1;
    else if (cell === "O") o += 1;
  }
  return x <= o ? "X" : "O";
}

// "X" | "O" | "draw" | null (game ongoing).
export function tttWinner(board) {
  const b = Array.isArray(board) ? board : [];
  if (b.length !== 9) return null;
  for (const [a, ci, c] of TTT_WIN_LINES) {
    if (b[a] && b[a] === b[ci] && b[a] === b[c]) return b[a];
  }
  if (b.every((cell) => cell === "X" || cell === "O")) return "draw";
  return null;
}

export function tttLegalMoves(board) {
  const b = Array.isArray(board) ? board : [];
  const out = [];
  for (let i = 0; i < 9; i += 1) {
    if (!b[i]) out.push(i);
  }
  return out;
}

// Apply one mark. Throws ILLEGAL_MOVE for out-of-range, occupied, or wrong mark.
export function tttApplyMove(board, position, mark) {
  const pos = Number(position);
  if (!Number.isInteger(pos) || pos < 0 || pos > 8) {
    throw invalidMove("Pick a square 0–8");
  }
  if (mark !== "X" && mark !== "O") {
    throw invalidMove("Mark must be X or O");
  }
  const b = Array.isArray(board) ? [...board] : tttEmptyBoard();
  if (b[pos]) throw invalidMove("That square is taken");
  const expected = tttTurn(b);
  if (mark !== expected) throw invalidMove(`Wait for ${expected}`);
  b[pos] = mark;
  return b;
}

// Random bot reply: uniform over empty squares. Pure except Math.random.
export function tttBotMove(board) {
  const legal = tttLegalMoves(board);
  if (legal.length === 0) return null;
  return legal[Math.floor(Math.random() * legal.length)];
}

export function tttReasonLabel(reason) {
  switch (reason) {
    case "win":
      return "Three in a row";
    case "draw":
      return "Draw · board full";
    case "resign":
      return "Resignation";
    default:
      return "Finished";
  }
}
