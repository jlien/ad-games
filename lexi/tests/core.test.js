"use strict";

const Core = require("../js/core.js");
const Hints = require("../js/hints.js");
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

  const hinted = Core.hardModeError("CRANE", [], [{ pos: 2, letter: "A" }]);
  assert(hinted == null, "hinted letter accepted in matching slot");
  const missHint = Core.hardModeError("CRATE", [], [{ pos: 4, letter: "E" }]);
  assert(missHint == null, "hard mode still allows a matching hinted last letter");
  const wrongHint = Core.hardModeError("CRANE", [], [{ pos: 0, letter: "T" }]);
  assert(wrongHint && /1st letter must be T/.test(wrongHint), "hinted position required: " + wrongHint);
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
  assert(share.indexOf("Lexi #361 2/6") === 0, "share header");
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

function testHints() {
  const entitlement = Hints.createEntitlement();
  assert(Hints.remaining(entitlement) === 1, "provider starts with 1 free hint");
  assert(Hints.canGrant(entitlement) === true, "provider can grant the free hint");

  const game = Core.createGame({ mode: "unlimited", answer: "PLANT", hardMode: false });
  assert(game.hintsRemaining === 1, "fresh game has 1 hint");
  assert(Array.isArray(game.hints) && game.hints.length === 0, "fresh game has no revealed hints");

  "CRANE".split("").forEach(function (ch) { Core.applyLetter(game, ch); });
  const firstGuess = Core.submitGuess(game, Words);
  assert(firstGuess.ok, "setup guess accepted");
  const greens = Core.greenPositions(game.history);
  const openBefore = Core.unrevealedPositions(game);
  assert(openBefore.length >= 1, "need an unrevealed position after first guess");
  openBefore.forEach(function (pos) {
    assert(!greens[pos], "unrevealed list skips green positions");
  });

  const hinted = Core.applyHint(game, function () { return 0; });
  assert(hinted.ok, "first hint reveals a letter");
  assert(openBefore.indexOf(hinted.pos) !== -1, "hint chose an unrevealed position");
  assert(hinted.letter === "PLANT"[hinted.pos], "hint letter matches the answer");
  assert(game.hintsRemaining === 0, "free hint decremented");
  assert(game.hints.length === 1 && game.hints[0].pos === hinted.pos, "revealed hint stored");
  assert(Hints.consume(entitlement) === true, "provider consumes the free hint");
  assert(Hints.canGrant(entitlement) === false, "provider locks at 0");
  assert(Hints.remaining(entitlement) === 0, "provider remaining is 0");

  const second = Core.applyHint(game, function () { return 0; });
  assert(!second.ok && second.reason === "locked", "second hint is locked");
  assert(game.hintsRemaining === 0, "hints stay at 0");
  assert(game.hints.length === 1, "locked hint does not reveal another letter");

  const granted = Hints.grant(entitlement, 1);
  assert(granted === 1, "grant hook can add a future hint");

  const daily = Core.createGame({ mode: "daily", answer: "TRACE", hardMode: false });
  const unlimited = Core.createGame({ mode: "unlimited", answer: "PLANT", hardMode: false });
  Core.applyHint(daily, function () { return 0; });
  assert(daily.hintsRemaining === 0, "daily hint consumed independently");
  assert(unlimited.hintsRemaining === 1, "unlimited still has its free hint");

  const saved = Core.serializeGame(game);
  assert(saved.hintsRemaining === 0, "hintsRemaining persist in save");
  assert(saved.hints.length === 1 && saved.hints[0].letter === hinted.letter, "revealed hint persist in save");
  const loaded = Core.deserializeGame(saved);
  assert(loaded.hintsRemaining === 0, "reload keeps 0 hints");
  assert(loaded.hints.length === 1 && loaded.hints[0].pos === hinted.pos, "reload keeps revealed hint");
  const afterReload = Core.applyHint(loaded, function () { return 0; });
  assert(!afterReload.ok && afterReload.reason === "locked", "reload cannot bypass the hint limit");

  const keys = Core.keyboardMarks(game.history, game.hints);
  assert(keys[hinted.letter] === Core.EXACT, "hinted letter is marked correct on the keyboard");

  const complete = Core.createGame({ mode: "unlimited", answer: "ABCDE", hardMode: false });
  complete.history = [
    { guess: "Axxxx", marks: [Core.EXACT, Core.ABSENT, Core.ABSENT, Core.ABSENT, Core.ABSENT] },
    { guess: "xBxxx", marks: [Core.ABSENT, Core.EXACT, Core.ABSENT, Core.ABSENT, Core.ABSENT] },
    { guess: "xxCxx", marks: [Core.ABSENT, Core.ABSENT, Core.EXACT, Core.ABSENT, Core.ABSENT] },
    { guess: "xxxDx", marks: [Core.ABSENT, Core.ABSENT, Core.ABSENT, Core.EXACT, Core.ABSENT] },
    { guess: "xxxxE", marks: [Core.ABSENT, Core.ABSENT, Core.ABSENT, Core.ABSENT, Core.EXACT] },
  ];
  complete.hintsRemaining = 1;
  const wasted = Core.applyHint(complete);
  assert(!wasted.ok && wasted.reason === "complete", "do not hint when every position is already green");
  assert(complete.hintsRemaining === 1, "complete board does not consume the free hint");
  assert(complete.hints.length === 0, "complete board stores no extra hint");

  const over = Core.createGame({ mode: "unlimited", answer: "PLANT", hardMode: false });
  over.status = "won";
  const ignored = Core.applyHint(over);
  assert(!ignored.ok && ignored.reason === "done", "won game ignores hints");
  assert(over.hintsRemaining === 1, "won game does not consume a hint");

  const hard = Core.createGame({ mode: "unlimited", answer: "PLANT", hardMode: true });
  const hardHint = Core.applyHint(hard, function () { return 0; });
  assert(hardHint.ok, "hard mode can take a hint");
  "CRANE".split("").forEach(function (ch) { Core.applyLetter(hard, ch); });
  const hardSubmit = Core.submitGuess(hard, Words);
  if (hard.answer[hardHint.pos] !== "CRANE"[hardHint.pos]) {
    assert(!hardSubmit.ok && hardSubmit.reason === "hard", "hard mode requires the hinted letter");
    hard.current = "PLANT";
    const recovered = Core.submitGuess(hard, Words);
    assert(recovered.ok && hard.status === "won", "hard mode still accepts a guess that uses the hint");
  } else {
    assert(hardSubmit.ok, "hard mode accepts a guess that already matches the hint");
  }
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
  console.log("hints");
  testHints();
  console.log("ok");
}

main();
