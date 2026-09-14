import { describe, expect, test } from "bun:test";
import {
  pickQuizQuestions,
  publicQuizQuestions,
  QUIZ_BANK,
  QUIZ_QUESTIONS_PER_GAME,
  quizWinnerId,
  scoreQuizAnswers,
  validateQuizAnswer,
} from "./games.quiz.js";

describe("QUIZ_BANK", () => {
  test("every entry has 4 options and a valid answer", () => {
    expect(QUIZ_BANK.length).toBeGreaterThanOrEqual(QUIZ_QUESTIONS_PER_GAME);
    for (const item of QUIZ_BANK) {
      expect(typeof item.q).toBe("string");
      expect(item.options).toHaveLength(4);
      expect(item.answer).toBeGreaterThanOrEqual(0);
      expect(item.answer).toBeLessThanOrEqual(3);
    }
  });
});

describe("pickQuizQuestions", () => {
  test("picks distinct questions", () => {
    const picked = pickQuizQuestions(5);
    expect(picked).toHaveLength(5);
    const seen = new Set(picked.map((q) => q.q));
    expect(seen.size).toBe(5);
  });

  test("public view strips answers", () => {
    const picked = pickQuizQuestions(2);
    const pub = publicQuizQuestions(picked);
    expect(pub).toHaveLength(2);
    for (const q of pub) {
      expect(q.answer).toBeUndefined();
      expect(q.options).toHaveLength(4);
    }
  });
});

describe("validateQuizAnswer", () => {
  const questions = [
    { q: "Q1", options: ["a", "b", "c", "d"], answer: 1 },
    { q: "Q2", options: ["a", "b", "c", "d"], answer: 3 },
  ];

  test("marks correct and wrong answers", () => {
    expect(validateQuizAnswer({ questions, questionIndex: 0, optionIndex: 1 })).toEqual({ correct: true });
    expect(validateQuizAnswer({ questions, questionIndex: 0, optionIndex: 0 })).toEqual({ correct: false });
  });

  test("rejects unknown questions and options", () => {
    expect(() => validateQuizAnswer({ questions, questionIndex: 5, optionIndex: 0 })).toThrow();
    expect(() => validateQuizAnswer({ questions, questionIndex: 0, optionIndex: 4 })).toThrow();
  });
});

describe("scoreQuizAnswers + quizWinnerId", () => {
  test("counts correct answers", () => {
    expect(scoreQuizAnswers([{ correct: true }, { correct: false }, { correct: true }])).toEqual({
      correct: 2,
      total: 3,
    });
  });

  test("higher score wins, ties break on time", () => {
    expect(quizWinnerId({ correct: 4, elapsedMs: 9000 }, { correct: 3, elapsedMs: 1000 })).toBe("a");
    expect(quizWinnerId({ correct: 3, elapsedMs: 5000 }, { correct: 3, elapsedMs: 8000 })).toBe("a");
    expect(quizWinnerId({ correct: 3, elapsedMs: 8000 }, { correct: 3, elapsedMs: 5000 })).toBe("b");
    expect(quizWinnerId({ correct: 3, elapsedMs: 5000 }, { correct: 3, elapsedMs: 5000 })).toBeNull();
  });
});
