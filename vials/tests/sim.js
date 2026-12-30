"use strict";

const Core = require("../js/core.js");
const Solver = require("../js/solver.js");
const Levels = require("../js/levels.js");
const Campaign = require("../js/campaign-data.js");
const Rng = require("../js/rng.js");

function cloneBoard(level) {
  const vials = Core.cloneVials(level.vials);
  Core.revealTops(vials);
  return vials;
}

function playSolver(level) {
  const result = Solver.solve(level.vials, { maxNodes: 200000 });
  return result.ok;
}

function playRandom(level, seed, cap) {
  const rand = Rng.create(seed);
  const vials = cloneBoard(level);
  for (let i = 0; i < cap; i++) {
    if (Core.isWon(vials)) return true;
    const moves = Core.legalMoves(vials);
    if (!moves.length) return false;
    const move = rand.pick(moves);
    Core.applyPour(vials, move.from, move.to);
  }
  return Core.isWon(vials);
}

function greedyScore(vials, move) {
  const dst = vials[move.to];
  const src = vials[move.from];
  let score = move.amount;
  if (dst.layers.length && Core.topColor(dst) === move.color) score += 8;
  if (!dst.layers.length) score += 1;
  if (dst.layers.length + move.amount === Core.CAPACITY && (!dst.layers.length || Core.isMono(dst))) score += 20;
  if (Core.topRun(src) === src.layers.length) score += 3;
  return score;
}

function playGreedy(level, cap) {
  const vials = cloneBoard(level);
  for (let i = 0; i < cap; i++) {
    if (Core.isWon(vials)) return true;
    const moves = Core.usefulMoves(vials);
    const pool = moves.length ? moves : Core.legalMoves(vials);
    if (!pool.length) return false;
    pool.sort((a, b) => greedyScore(vials, b) - greedyScore(vials, a));
    Core.applyPour(vials, pool[0].from, pool[0].to);
  }
  return Core.isWon(vials);
}

function bandOf(level) {
  if (level.band === "super" || level.band === "hard") return level.band;
  if (level.id <= 12) return "easy";
  if (level.id <= 30) return "mid";
  return "late";
}

function pct(n, d) {
  if (!d) return "0%";
  return Math.round((n / d) * 100) + "%";
}

function main() {
  const randomTrials = 12;
  const cap = 250;
  const bands = {};
  let solverOk = 0;

  console.log("campaign simulation (" + Campaign.length + " levels)");
  for (const level of Campaign) {
    const band = bandOf(level);
    if (!bands[band]) bands[band] = { n: 0, solver: 0, greedy: 0, randomWins: 0, randomTrials: 0 };
    const row = bands[band];
    row.n++;
    const solved = playSolver(level);
    if (solved) {
      solverOk++;
      row.solver++;
    } else {
      console.log("  SOLVER FAIL L" + level.id);
    }
    if (playGreedy(level, cap)) row.greedy++;
    for (let t = 0; t < randomTrials; t++) {
      row.randomTrials++;
      if (playRandom(level, "rand-" + level.id + "-" + t, cap)) row.randomWins++;
    }
  }

  console.log("solver " + solverOk + "/" + Campaign.length + " (" + pct(solverOk, Campaign.length) + ")");
  const order = ["easy", "mid", "hard", "late", "super"];
  for (const band of order) {
    const row = bands[band];
    if (!row) continue;
    console.log(
      band.padEnd(6) +
      " n=" + row.n +
      " solver=" + pct(row.solver, row.n) +
      " greedy=" + pct(row.greedy, row.n) +
      " random=" + pct(row.randomWins, row.randomTrials)
    );
  }

  const daily = Levels.generateDaily("2026-12-30");
  const endless = Levels.generateEndless(8, "endless-sim-8");
  console.log("daily solvable", daily && Solver.isSolvable(daily.vials, { maxNodes: 120000 }));
  console.log("endless solvable", endless && Solver.isSolvable(endless.vials, { maxNodes: 120000 }));

  if (solverOk !== Campaign.length) process.exit(1);
}

main();
