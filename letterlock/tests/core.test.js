"use strict";

const Core = require("../js/core.js");
const Words = require("../js/words.js");

function assert(cond, msg) {
  if (!cond) throw new Error(msg || "assertion failed");
}

function marks(guess, answer) {
  return Core.evaluate(guess, answer).join(",");
}

function testEvaluate() {
  // SPEED vs ABIDE: one E and one D present; extra E absent; S/P absent.
  assert(marks("SPEED", "ABIDE") === "absent,absent,present,absent,present", "SPEED/ABIDE");
  // EERIE vs CREEP: two E present, R present, leftover E and I absent.
  assert(marks("EERIE", "CREEP") === "present,present,present,absent,absent", "EERIE/CREEP");
  // ALLAY vs LLAMA: first L is green, leftover L and both A's are yellow.
  assert(marks("ALLAY", "LLAMA") === "present,exact,present,present,absent", "ALLAY/LLAMA");
  // Exact win.
  assert(marks("CRANE", "CRANE") === "exact,exact,exact,exact,exact", "perfect match");
  // Duplicate in guess, single in answer: first leftover gets yellow, second gray.
  assert(marks("ARRAY", "ARSON") === "exact,exact,absent,absent,absent", "ARRAY/ARSON");
  // Extra B is gray after the unmatched B is used as yellow.
  assert(marks("BABES", "ABASE") === "present,present,absent,present,present", "BABES/ABASE");
  // All absent.
  assert(marks("FUZZY", "CRANE") === "absent,absent,absent,absent,absent", "no overlap");
  // Two target letters, three guess letters.
  assert(marks("GEESE", "CREEP") === "absent,present,exact,absent,absent", "GEESE/CREEP");
}

function testHardMode() {
  const history = [
    { guess: "CRANE", marks: Core.evaluate("CRANE", "TRACE") },
  ];
  // CRANE vs TRACE: C present, R exact, A present, N absent, E present.
  assert(Core.hardModeError("CRATE", history) == null, "valid hard guess");
  assert(Core.hardModeError("CRANE", history) == null, "reusing previous valid hard guess");
  const missGreen = Core.hardModeError("CASTE", history);
  assert(missGreen && /2nd letter must be R/.test(missGreen), "green must stay: " + missGreen);
  const missYellow = Core.hardModeError("BRAVE", history);
  assert(missYellow && /must contain C/.test(missYellow), "yellow must be reused: " + missYellow);

  const dupHistory = [
    { guess: "EERIE", marks: Core.evaluate("EERIE", "CREEP") },
  ];
  const tooFew = Core.hardModeError("CREPT", dupHistory);
  assert(tooFew && /2 E/.test(tooFew), "must keep both revealed E letters: " + tooFew);
  assert(Core.hardModeError("CREEP", dupHistory) == null, "two E letters accepted");
}

function testDictionary() {
  assert(Words.ANSWERS.length >= 1500 && Words.ANSWERS.length <= 2500, "answer count " + Words.ANSWERS.length);
  assert(Words.GUESSES.length > Words.ANSWERS.length, "guess list broader than answers");
  const seenA = new Set();
  Words.ANSWERS.forEach(function (w) {
    assert(/^[A-Z]{5}$/.test(w), "answer not 5 uppercase: " + w);
    assert(!seenA.has(w), "duplicate answer " + w);
    seenA.add(w);
    assert(Words.GUESS_SET.has(w), "answer missing from guesses: " + w);
  });
  const seenG = new Set();
  Words.GUESSES.forEach(function (w) {
    assert(/^[A-Z]{5}$/.test(w), "guess not 5 uppercase: " + w);
    assert(!seenG.has(w), "duplicate guess " + w);
    seenG.add(w);
  });
  ["CRANE", "SLATE", "ADIEU", "SPEED", "ABIDE", "EERIE", "CREEP"].forEach(function (w) {
    assert(Words.GUESS_SET.has(w), "common guess missing: " + w);
  });
}

function testDailyAndStats() {
  const a = Core.dailyWord("2026-12-27", Words.ANSWERS);
  const b = Core.dailyWord("2026-12-27", Words.ANSWERS);
  const c = Core.dailyWord("2026-12-28", Words.ANSWERS);
  assert(a === b, "daily word deterministic");
  assert(Words.ANSWER_SET.has(a), "daily word is an answer");
  assert(a !== c, "adjacent dates pick different answers");
  assert(Core.dailyNumber("2026-01-01") === 1, "epoch is puzzle #1");
  assert(Core.dailyNumber("2026-01-02") === 2, "next day increments");
  assert(Core.localDateKey(new Date(2026, 11, 27, 23, 15)) === "2026-12-27", "local date key");

  let stats = Core.emptyStats();
  stats = Core.recordResult(stats, { mode: "daily", won: true, guesses: 3, dateKey: "2026-12-26" });
  stats = Core.recordResult(stats, { mode: "daily", won: true, guesses: 4, dateKey: "2026-12-27" });
  assert(stats.daily.played === 2, "daily played");
  assert(stats.daily.wins === 2, "daily wins");
  assert(stats.daily.currentStreak === 2, "daily streak");
  assert(stats.daily.maxStreak === 2, "daily max streak");
  assert(stats.daily.dist[2] === 1 && stats.daily.dist[3] === 1, "daily distribution");
  assert(Core.winPercent(stats.daily) === 100, "win percent");

  const again = Core.recordResult(stats, { mode: "daily", won: false, guesses: 6, dateKey: "2026-12-27" });
  assert(again.daily.played === 2, "one completed daily per day");

  stats = Core.recordResult(stats, { mode: "unlimited", won: false, guesses: 6, dateKey: "2026-12-27" });
  stats = Core.recordResult(stats, { mode: "unlimited", won: true, guesses: 2, dateKey: "2026-12-27" });
  assert(stats.unlimited.played === 2 && stats.unlimited.wins === 1, "unlimited tracked separately");
  assert(stats.unlimited.currentStreak === 1, "unlimited streak after win");
  assert(stats.daily.played === 2, "daily untouched by unlimited");

  const broken = Core.refreshDailyStreak(stats, "2026-12-29");
  assert(broken.daily.currentStreak === 0, "skipped day clears daily streak");

  const share = Core.shareText({
    mode: "daily",
    number: 361,
    won: true,
    hardMode: false,
    highContrast: false,
    history: [
      { guess: "CRANE", marks: Core.evaluate("CRANE", "TRACE") },
      { guess: "TRACE", marks: Core.evaluate("TRACE", "TRACE") },
    ],
  });
  assert(share.indexOf("Letterlock #361 2/6") === 0, "share header");
  assert(share.indexOf("🟩") !== -1 && share.indexOf("🟨") !== -1, "share squares");
}

function testGameFlow() {
  const game = Core.createGame({ mode: "unlimited", answer: "PLANT", hardMode: false });
  "CRANE".split("").forEach(function (ch) { Core.applyLetter(game, ch); });
  const bad = Core.submitGuess(game, { GUESS_SET: new Set(["PLANT"]) });
  assert(!bad.ok && bad.reason === "invalid", "reject unknown word");
  game.current = "PLANT";
  const win = Core.submitGuess(game, Words);
  assert(win.ok && game.status === "won", "accept answer and win");
}

function main() {
  console.log("evaluate duplicates");
  testEvaluate();
  console.log("hard mode");
  testHardMode();
  console.log("dictionary");
  testDictionary();
  console.log("daily + stats");
  testDailyAndStats();
  console.log("game flow");
  testGameFlow();
  console.log("ok");
}

main();
