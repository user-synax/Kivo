// Kivo Games — pure Quiz Duel rules + curated question bank.
//
// Dependency-free: no Mongoose, no socket, no timers. The bank is static and
// timeless (no AI generation, no network) so questions are instant, stable and
// unit-testable. The service owns persistence, clocks and scoring writes.

export const QUIZ_QUESTIONS_PER_GAME = 5;
export const QUIZ_OPTIONS_PER_QUESTION = 4;
export const QUIZ_DEADLINE_MS = 10 * 60 * 1000; // idle quiz reaped after 10 min (extended per answer)
export const QUIZ_INVITE_TTL_MS = 30 * 60 * 1000; // pending invite expiry, mirrors typing
export const QUIZ_PASS_SCORE = 3; // solo practice counts as a win at >= 3/5

// Curated bank: { q, options[4], answer }. Answers are indices into options.
// Kept timeless + unambiguous — no current-events questions that rot.
export const QUIZ_BANK = Object.freeze([
  { q: "Which planet is known as the Red Planet?", options: ["Venus", "Mars", "Jupiter", "Mercury"], answer: 1 },
  { q: "How many continents are there on Earth?", options: ["5", "6", "7", "8"], answer: 2 },
  { q: "What is the largest ocean on Earth?", options: ["Atlantic", "Indian", "Arctic", "Pacific"], answer: 3 },
  { q: "Which gas do plants absorb for photosynthesis?", options: ["Oxygen", "Nitrogen", "Carbon dioxide", "Hydrogen"], answer: 2 },
  { q: "How many minutes are in a full day?", options: ["1440", "1200", "1600", "1320"], answer: 0 },
  { q: "Which instrument has 88 keys?", options: ["Guitar", "Violin", "Piano", "Flute"], answer: 2 },
  { q: "What is the capital of Japan?", options: ["Kyoto", "Osaka", "Tokyo", "Nagoya"], answer: 2 },
  { q: "Which metal is liquid at room temperature?", options: ["Iron", "Mercury", "Aluminium", "Copper"], answer: 1 },
  { q: "How many players are on a football (soccer) team on the pitch?", options: ["9", "10", "11", "12"], answer: 2 },
  { q: "What does HTTP stand for?", options: ["HyperText Transfer Protocol", "High Transfer Text Process", "Hyperlink Text Transmission Program", "Host Transfer Text Protocol"], answer: 0 },
  { q: "Which animal is the tallest land animal?", options: ["Elephant", "Giraffe", "Ostrich", "Kangaroo"], answer: 1 },
  { q: "How many colors are in a rainbow?", options: ["6", "7", "8", "5"], answer: 1 },
  { q: "Which is the smallest prime number?", options: ["0", "1", "2", "3"], answer: 2 },
  { q: "What is the boiling point of water at sea level?", options: ["90°C", "100°C", "110°C", "120°C"], answer: 1 },
  { q: "Which country has the largest population?", options: ["USA", "Indonesia", "India", "China"], answer: 2 },
  { q: "How many days are in a leap year?", options: ["365", "366", "364", "367"], answer: 1 },
  { q: "Which chess piece moves in an L-shape?", options: ["Bishop", "Rook", "Knight", "Queen"], answer: 2 },
  { q: "What is 12 × 12?", options: ["124", "132", "144", "156"], answer: 2 },
  { q: "Which river is the longest in the world?", options: ["Amazon", "Nile", "Yangtze", "Mississippi"], answer: 1 },
  { q: "How many seconds are in one hour?", options: ["3000", "3300", "3600", "3900"], answer: 2 },
  { q: "Which planet has the most moons?", options: ["Jupiter", "Saturn", "Uranus", "Neptune"], answer: 1 },
  { q: "What is the hardest natural substance?", options: ["Gold", "Iron", "Diamond", "Quartz"], answer: 2 },
  { q: "Which language has the most native speakers?", options: ["English", "Hindi", "Spanish", "Mandarin Chinese"], answer: 3 },
  { q: "How many wheels does a tricycle have?", options: ["2", "3", "4", "1"], answer: 1 },
]);

// Pick N distinct questions uniformly. Pure except Math.random.
export function pickQuizQuestions(count = QUIZ_QUESTIONS_PER_GAME) {
  const pool = [...QUIZ_BANK];
  const out = [];
  while (pool.length > 0 && out.length < count) {
    const i = Math.floor(Math.random() * pool.length);
    out.push(pool.splice(i, 1)[0]);
  }
  return out.map((item) => ({
    q: item.q,
    options: [...item.options],
    answer: item.answer,
  }));
}

// Strip answers for the client view.
export function publicQuizQuestions(questions) {
  return (questions || []).map((item) => ({
    q: item.q,
    options: [...(item.options || [])],
  }));
}

function invalidAnswer(message = "Invalid answer") {
  const err = new Error(message);
  err.statusCode = 400;
  err.code = "INVALID_ANSWER";
  return err;
}

// Validate one answer submission. Throws INVALID_ANSWER on bad shape.
export function validateQuizAnswer({ questions, questionIndex, optionIndex }) {
  const qi = Number(questionIndex);
  const oi = Number(optionIndex);
  if (!Array.isArray(questions) || !Number.isInteger(qi) || qi < 0 || qi >= questions.length) {
    throw invalidAnswer("Unknown question");
  }
  if (!Number.isInteger(oi) || oi < 0 || oi >= QUIZ_OPTIONS_PER_QUESTION) {
    throw invalidAnswer("Pick one of the 4 options");
  }
  const q = questions[qi];
  if (!q || !Array.isArray(q.options) || q.options.length !== QUIZ_OPTIONS_PER_QUESTION) {
    throw invalidAnswer("Unknown question");
  }
  if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= QUIZ_OPTIONS_PER_QUESTION) {
    throw invalidAnswer("Unknown question");
  }
  return { correct: oi === q.answer };
}

// Score a player's answers: { correct, total }.
export function scoreQuizAnswers(answers) {
  const list = Array.isArray(answers) ? answers : [];
  let correct = 0;
  for (const a of list) {
    if (a && a.correct) correct += 1;
  }
  return { correct, total: list.length };
}

// Decide a 1v1 quiz winner from per-player { correct, elapsedMs }.
// Higher score wins; ties break on faster total time; identical -> draw null.
export function quizWinnerId(a, b) {
  const ac = Number(a?.correct) || 0;
  const bc = Number(b?.correct) || 0;
  if (ac !== bc) return ac > bc ? "a" : "b";
  const ae = Number(a?.elapsedMs);
  const be = Number(b?.elapsedMs);
  if (Number.isFinite(ae) && Number.isFinite(be) && ae !== be) {
    return ae < be ? "a" : "b";
  }
  return null;
}

export function quizReasonLabel(reason) {
  switch (reason) {
    case "score":
      return "Higher score";
    case "time":
      return "Won on time";
    case "draw":
      return "Draw · tied";
    case "resign":
      return "Resignation";
    default:
      return "Finished";
  }
}
