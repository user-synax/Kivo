import { describe, expect, test } from "bun:test";
import {
  tttApplyMove,
  tttBotMove,
  tttEmptyBoard,
  tttLegalMoves,
  tttTurn,
  tttWinner,
} from "./games.tictactoe.js";
import { quizAnswerSchema, tictactoeMoveSchema } from "./games.validation.js";

describe("tttEmptyBoard", () => {
  test("is nine empty cells with X to move", () => {
    const b = tttEmptyBoard();
    expect(b).toHaveLength(9);
    expect(b.every((c) => c == null)).toBe(true);
    expect(tttTurn(b)).toBe("X");
  });
});

describe("tttApplyMove", () => {
  test("places X first then alternates", () => {
    let b = tttApplyMove(tttEmptyBoard(), 0, "X");
    expect(b[0]).toBe("X");
    expect(tttTurn(b)).toBe("O");
    b = tttApplyMove(b, 1, "O");
    expect(tttTurn(b)).toBe("X");
  });

  test("rejects occupied squares and wrong turns", () => {
    const b = tttApplyMove(tttEmptyBoard(), 4, "X");
    expect(() => tttApplyMove(b, 4, "O")).toThrow();
    expect(() => tttApplyMove(b, 0, "X")).toThrow();
  });

  test("rejects out-of-range positions", () => {
    expect(() => tttApplyMove(tttEmptyBoard(), 9, "X")).toThrow();
    expect(() => tttApplyMove(tttEmptyBoard(), -1, "X")).toThrow();
  });
});

describe("tttWinner", () => {
  test("detects rows, columns and diagonals", () => {
    expect(tttWinner(["X", "X", "X", null, null, null, null, null, null])).toBe("X");
    expect(tttWinner(["O", null, null, "O", null, null, "O", null, null])).toBe("O");
    expect(tttWinner(["X", null, null, null, "X", null, null, null, "X"])).toBe("X");
  });

  test("detects draws and ongoing games", () => {
    expect(
      tttWinner(["X", "O", "X", "X", "O", "O", "O", "X", "X"]),
    ).toBe("draw");
    expect(tttWinner(tttEmptyBoard())).toBeNull();
    expect(tttWinner(["X", null, null, null, null, null, null, null, null])).toBeNull();
  });
});

describe("tttLegalMoves + tttBotMove", () => {
  test("legal moves shrink as the board fills", () => {
    expect(tttLegalMoves(tttEmptyBoard())).toHaveLength(9);
    const b = tttApplyMove(tttEmptyBoard(), 0, "X");
    expect(tttLegalMoves(b)).toHaveLength(8);
    expect(tttLegalMoves(b)).not.toContain(0);
  });

  test("bot returns a legal square or null on a full board", () => {
    const b = tttApplyMove(tttEmptyBoard(), 0, "X");
    const move = tttBotMove(b);
    expect(tttLegalMoves(b)).toContain(move);
    expect(tttBotMove(["X", "O", "X", "X", "O", "O", "O", "X", "X"])).toBeNull();
  });
});

describe("tictactoeMoveSchema", () => {
  test("accepts 0–8 and rejects the rest", () => {
    expect(tictactoeMoveSchema.safeParse({ position: 4 }).success).toBe(true);
    expect(tictactoeMoveSchema.safeParse({ position: 9 }).success).toBe(false);
    expect(tictactoeMoveSchema.safeParse({ position: -1 }).success).toBe(false);
    expect(tictactoeMoveSchema.safeParse({}).success).toBe(false);
  });
});

describe("quizAnswerSchema", () => {
  test("accepts a question + option pair", () => {
    expect(
      quizAnswerSchema.safeParse({ questionIndex: 0, optionIndex: 2 }).success,
    ).toBe(true);
  });

  test("rejects out-of-range options", () => {
    expect(
      quizAnswerSchema.safeParse({ questionIndex: 0, optionIndex: 4 }).success,
    ).toBe(false);
    expect(
      quizAnswerSchema.safeParse({ questionIndex: -1, optionIndex: 0 }).success,
    ).toBe(false);
  });
});
