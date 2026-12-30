"use strict";

const Core = require("../js/core.js");
const Solver = require("../js/solver.js");
const Hints = require("../js/hints.js");
const Boosts = require("../js/boosts.js");
const Stats = require("../js/stats.js");
const Levels = require("../js/levels.js");
const Campaign = require("../js/campaign-data.js");

function assert(cond, msg) {
  if (!cond) throw new Error(msg || "assertion failed");
}

function board(list) {
  return list.map((layers) => Core.makeVial(layers));
}

function testPourRules() {
  const vials = board([[1, 1, 2, 2], [2], []]);
  assert(Core.canPour(vials, 0, 1), "pour matching top");
  assert(Core.pourAmount(vials, 0, 1) === 2, "pour contiguous run limited by space");
  assert(Core.canPour(vials, 0, 2), "pour onto empty");
  assert(!Core.canPour(vials, 1, 0), "cannot pour onto different color");
  assert(!Core.canPour(vials, 2, 0), "cannot pour from empty");
  const result = Core.applyPour(vials, 0, 1);
  assert(result.amount === 2 && result.color === 2, "moved two amber layers");
  assert(vials[0].layers.join(",") === "1,1", "source lost top run");
  assert(vials[1].layers.join(",") === "2,2,2", "dest gained run");

  const full = board([[1, 1, 1], [2, 2, 2, 2]]);
  assert(!Core.canPour(full, 0, 1), "cannot pour into full vial");
}

function testWinAndUndo() {
  const level = {
    id: 1,
    mode: "campaign",
    seed: "t",
    colors: 2,
    vials: board([[1, 1, 1, 1], [2, 2], [2, 2]]),
  };
  const game = Core.createGame(level);
  assert(!Core.isWon(game.vials), "split color is not won");
  const poured = Core.pour(game, 1, 2);
  assert(poured && poured.amount === 2, "poured remaining twos");
  assert(game.won, "win when every vial empty or pure");
  assert(Core.undo(game), "undo works");
  assert(!game.won, "undo restores unsolved board");
  assert(game.moves === 0, "undo restores move count");
  assert(game.vials[1].layers.length === 2, "undo restores layers");
}

function testHiddenReveal() {
  const vials = [
    Core.makeVial([1, 2, 2], [true, false, false]),
    Core.makeVial([]),
  ];
  assert(vials[0].hidden[0] === true, "bottom starts hidden");
  Core.applyPour(vials, 0, 1);
  assert(vials[0].layers.join(",") === "1", "top run poured away");
  assert(vials[0].hidden[0] === false, "hidden layer reveals when it becomes top");
}

function testCorksAndLocks() {
  const vials = [
    Core.makeVial([1, 1, 1, 1]),
    Core.makeVial([2, 2], [], 0, 0),
    Core.makeVial([2, 2], [], 2, 0),
    Core.makeVial([], [], 0, 2),
    Core.makeVial([3]),
  ];
  assert(Core.isSealed(vials[2], vials), "cork stays sealed until 2 vials complete");
  assert(!Core.canPour(vials, 1, 2), "cannot pour into corked vial");
  Core.applyPour(vials, 1, 2);
  // still sealed, pour should have failed
  assert(vials[2].layers.length === 2, "cork blocked the pour");

  vials[1] = Core.makeVial([2, 2, 2, 2]);
  assert(!Core.isSealed(vials[2], vials), "cork opens after enough completions");
  assert(Core.canPour(vials, 2, 1) === false, "completed dest is full");

  const locked = [
    Core.makeVial([1, 1]),
    Core.makeVial([], [], 0, 2),
    Core.makeVial([2]),
  ];
  assert(!Core.canPour(locked, 0, 1), "lock rejects other colors");
  assert(Core.canPour(locked, 2, 1), "lock accepts its color");
}

function testHintsStaySolvable() {
  const entitlement = Hints.createEntitlement();
  assert(Hints.remaining(entitlement) === 1, "one free hint");
  for (const n of [1, 10, 20, 35, 50, 60]) {
    const level = Levels.getCampaignLevel(n);
    const game = Core.createGame(level);
    const move = Solver.nextHint(game.vials, { maxNodes: 160000 });
    assert(move, "hint exists for level " + n);
    assert(Core.canPour(game.vials, move.from, move.to), "hint is a legal pour");
    Core.pour(game, move.from, move.to);
    const after = Solver.solve(game.vials, { maxNodes: 160000 });
    assert(after.ok, "hint keeps level " + n + " solvable");
    assert(Hints.consume(entitlement) === true, "consume first hint");
    assert(Hints.canGrant(entitlement) === false, "hint locks at 0");
    Hints.grant(entitlement, 1);
  }
}

function testBoostsAndStats() {
  const boost = Boosts.createEntitlement();
  assert(Boosts.remaining(boost) === 1, "one free extra vial");
  assert(Boosts.consume(boost), "consume boost");
  assert(!Boosts.canGrant(boost), "boost locks");
  const copy = Boosts.outOfBoostsCopy();
  assert(/not available yet/i.test(copy.note), "honest boost copy");

  const stats = Stats.emptyStats();
  Stats.recordCampaignWin(stats, 1, 12, 4000);
  assert(stats.levelsCleared === 1, "clear counted");
  assert(stats.bestMoves["1"] === 12, "best moves stored");
  Stats.recordCampaignWin(stats, 1, 9, 5000);
  assert(stats.bestMoves["1"] === 9, "better move count replaces");
  Stats.recordDailyWin(stats, "2026-12-30", 20, 8000);
  assert(stats.dailyStreak === 1, "daily streak starts");
}

function testCampaignIntegrity() {
  assert(Campaign.length >= 60, "at least 60 campaign levels");
  let hidden = 0, corks = 0, locks = 0, noEmpty = 0, maxColors = 0, maxVials = 0;
  for (const level of Campaign) {
    const solved = Solver.solve(level.vials, { maxNodes: 200000 });
    assert(solved.ok, "campaign level " + level.id + " solvable");
    maxColors = Math.max(maxColors, level.colors);
    maxVials = Math.max(maxVials, level.vials.length);
    if (level.vials.some((v) => v.hidden.some(Boolean))) hidden++;
    if (level.vials.some((v) => v.corkNeed)) corks++;
    if (level.vials.some((v) => v.lockColor)) locks++;
    if (level.vials.every((v) => v.layers.length)) noEmpty++;
    for (const v of level.vials) {
      assert(v.hidden.length === v.layers.length, "hidden aligned on level " + level.id);
    }
  }
  assert(maxColors >= 12, "late campaign reaches 12 colors");
  assert(maxVials >= 14, "late campaign reaches 14 vials");
  assert(hidden >= 10, "hidden layers appear");
  assert(corks >= 5, "corked vials appear");
  assert(locks >= 5, "color locks appear");
  assert(noEmpty >= 3, "some boards start with no empty vial");
  console.log("  campaign twists hidden=" + hidden + " corks=" + corks + " locks=" + locks + " noEmpty=" + noEmpty);
}

function main() {
  console.log("pour rules");
  testPourRules();
  console.log("win / undo");
  testWinAndUndo();
  console.log("hidden reveal");
  testHiddenReveal();
  console.log("corks / locks");
  testCorksAndLocks();
  console.log("hints stay solvable");
  testHintsStaySolvable();
  console.log("boosts / stats");
  testBoostsAndStats();
  console.log("campaign integrity");
  testCampaignIntegrity();
  console.log("ok");
}

main();
