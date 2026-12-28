"use strict";

const Core = require("../js/core.js");
const Words = require("../js/words.js");
const Defs = require("../js/definitions.js");

function assert(cond, msg) {
  if (!cond) throw new Error(msg || "assertion failed");
}

function playWord(mode, answer) {
  const game = Core.createGame({ mode: mode, answer: answer, hardMode: false });
  assert(Defs.forFinishedGame(game) == null, mode + " hides definition while playing");
  answer.split("").forEach(function (ch) { Core.applyLetter(game, ch); });
  const result = Core.submitGuess(game, Words);
  assert(result.ok && game.status === "won", mode + " solve " + answer);
  return game;
}

function loseWord(mode, answer) {
  const game = Core.createGame({ mode: mode, answer: answer, hardMode: false });
  const misses = Words.ANSWERS.filter(function (w) { return w !== answer; }).slice(0, Core.MAX_GUESSES);
  misses.forEach(function (guess) {
    game.current = guess;
    const result = Core.submitGuess(game, Words);
    assert(result.ok, mode + " miss accepted");
  });
  assert(game.status === "lost", mode + " loss");
  return game;
}

function testCoverage() {
  assert(Words.ANSWERS.length === 1806, "expected 1806 answers, got " + Words.ANSWERS.length);
  const missing = [];
  Words.ANSWERS.forEach(function (word) {
    const entry = Defs.lookup(word);
    if (!entry || !entry.pos || !String(entry.def || "").trim()) missing.push(word);
    else {
      assert(entry.word === word, "lookup word mismatch " + word);
      assert(entry.def.length >= 4, "definition too short for " + word);
      assert(!/placeholder|todo|tbd|lorem|definition unavailable/i.test(entry.def), "placeholder for " + word);
    }
  });
  assert(missing.length === 0, "missing definitions: " + missing.join(","));
  assert(Object.keys(Defs.MAP).length === Words.ANSWERS.length, "definition map size");
}

function testHiddenWhilePlaying() {
  const daily = Core.createGame({
    mode: "daily",
    answer: Core.dailyWord("2026-12-28", Words.ANSWERS),
    hardMode: false,
  });
  assert(daily.status === "playing", "daily starts playing");
  assert(Defs.forFinishedGame(daily) == null, "daily definition hidden before finish");
  "CRANE".split("").forEach(function (ch) { Core.applyLetter(daily, ch); });
  if (daily.answer !== "CRANE") {
    Core.submitGuess(daily, Words);
    assert(daily.status === "playing", "daily still playing after a miss");
    assert(Defs.forFinishedGame(daily) == null, "daily definition still hidden mid-game");
  }

  const unlimited = Core.createGame({ mode: "unlimited", answer: "PLANT", hardMode: false });
  assert(Defs.forFinishedGame(unlimited) == null, "unlimited definition hidden before finish");
  "CRANE".split("").forEach(function (ch) { Core.applyLetter(unlimited, ch); });
  Core.submitGuess(unlimited, Words);
  assert(unlimited.status === "playing", "unlimited still playing");
  assert(Defs.forFinishedGame(unlimited) == null, "unlimited definition hidden mid-game");
}

function testSolveExposesDefinition() {
  const dailyAnswer = Core.dailyWord("2026-12-28", Words.ANSWERS);
  const daily = playWord("daily", dailyAnswer);
  const dailyDef = Defs.forFinishedGame(daily);
  const expectedDaily = Defs.lookup(dailyAnswer);
  assert(dailyDef && expectedDaily, "daily solved definition exists");
  assert(dailyDef.word === dailyAnswer, "daily solved word");
  assert(dailyDef.pos === expectedDaily.pos, "daily solved part of speech");
  assert(dailyDef.def === expectedDaily.def, "daily solved exact definition");

  const unlimited = playWord("unlimited", "PLANT");
  const unlimitedDef = Defs.forFinishedGame(unlimited);
  const expectedPlant = Defs.lookup("PLANT");
  assert(unlimitedDef && expectedPlant, "unlimited solved definition exists");
  assert(unlimitedDef.word === "PLANT", "unlimited solved word");
  assert(unlimitedDef.pos === expectedPlant.pos, "unlimited solved part of speech");
  assert(unlimitedDef.def === expectedPlant.def, "unlimited solved exact definition");
  assert(unlimitedDef.def === "A living organism such as a tree, flower, or grass that typically grows in soil.", "PLANT definition text");
}

function testLossExposesDefinition() {
  const lost = loseWord("unlimited", "CRANE");
  const shown = Defs.forFinishedGame(lost);
  const expected = Defs.lookup("CRANE");
  assert(shown && expected, "loss still exposes definition");
  assert(shown.def === expected.def, "loss shows exact CRANE definition");
}

function main() {
  console.log("definition coverage");
  testCoverage();
  console.log("hidden while playing");
  testHiddenWhilePlaying();
  console.log("solve exposes definition");
  testSolveExposesDefinition();
  console.log("loss exposes definition");
  testLossExposesDefinition();
  console.log("ok");
}

main();
