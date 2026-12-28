"use strict";

const Core = require("../js/core.js");
const Engine = require("../js/engine.js");

const SEEDS = [11, 29, 47, 83, 101, 149, 173, 199, 233, 269, 307, 349, 389, 431, 467, 509];
const STAGES = 20;
const MAX_TIME = 48;

function idleInput() {
  return { targetX: 1.5 };
}

function parkInput(lane) {
  return { targetX: Engine.LANE_X[lane] };
}

function laneScore(run, lane, look) {
  const items = Engine.upcoming(run, look);
  let score = 0;
  const lx = Engine.LANE_X[lane];
  for (let i = 0; i < items.length; i++) {
    const o = items[i];
    if (o.lane !== lane) continue;
    const dist = o.z - run.z;
    const near = Math.max(0.35, 1.15 - dist / look);
    if (o.type === "hazard") {
      if (o.kind === "roadblock" && o.smashable && Engine.canSmash(run)) score += 8 * near;
      else score -= 120 * near;
    } else if (o.type === "red") score -= 70 * near;
    else if (o.type === "green") score += 46 * near;
    else if (o.type === "coins") score += 14 * near;
    else if (o.type === "nitro") score += 10 * near;
    if (Math.abs(lx - run.x) < 0.2) score += 1;
  }
  if (run.phase === "bonus") {
    for (let i = 0; i < run.bonus.length; i++) {
      const g = run.bonus[i];
      if (!g.hit && g.lane === lane) score += g.mult * 20;
    }
  }
  return score;
}

function makeHuman() {
  const mem = { decidedAt: -1, targetLane: 1, seenZ: -1 };
  return function humanInput(run) {
    const look = 13.5;
    const threat = Engine.upcoming(run, look).find(function (o) {
      return o.lane === Engine.laneOf(run.x) && (o.type === "hazard" || o.type === "red") && o.z - run.z < 8.5;
    });
    const marker = threat ? threat.z : run.z;
    if (marker !== mem.seenZ) {
      mem.seenZ = marker;
      mem.decidedAt = run.time + 0.18;
    }
    if (run.time >= mem.decidedAt) {
      let best = Engine.laneOf(run.x);
      let bestScore = -1e9;
      for (let lane = 0; lane < 3; lane++) {
        const s = laneScore(run, lane, look) - Math.abs(lane - Engine.laneOf(run.x)) * 3;
        if (s > bestScore) {
          bestScore = s;
          best = lane;
        }
      }
      mem.targetLane = best;
    }
    if (run.phase === "bonus") {
      let best = mem.targetLane;
      let bestM = -1;
      for (let i = 0; i < run.bonus.length; i++) {
        const g = run.bonus[i];
        if (!g.hit && g.z >= run.z - 0.2 && g.mult >= bestM) {
          bestM = g.mult;
          best = g.lane;
        }
      }
      mem.targetLane = best;
    }
    return { targetX: Engine.LANE_X[mem.targetLane] };
  };
}

function playRun(opts) {
  const run = Engine.createRun({
    stage: opts.stage,
    seed: opts.seed,
    garage: opts.garage,
    endless: opts.endless,
    wave: opts.wave,
  });
  const bot = opts.bot;
  let inputFn;
  if (bot === "idle") inputFn = idleInput;
  else if (bot === "park-left") inputFn = function () { return parkInput(0); };
  else if (bot === "park-right") inputFn = function () { return parkInput(2); };
  else inputFn = makeHuman();

  while (run.phase !== "won" && run.phase !== "fail" && run.time < MAX_TIME) {
    Engine.step(run, Engine.DT, inputFn(run));
  }
  if (run.phase !== "won" && run.phase !== "fail") {
    run.phase = "fail";
    run.alive = false;
    run.won = false;
    run.failReason = "timeout";
  }
  return run;
}

function emptyTally() {
  return { wins: 0, runs: 0, byStage: Array.from({ length: STAGES }, function () { return { wins: 0, runs: 0 }; }) };
}

function rate(t) {
  return t.runs ? t.wins / t.runs : 0;
}

function pct(n) {
  return (n * 100).toFixed(1) + "%";
}

function simulateBot(bot, seeds) {
  const tally = emptyTally();
  const useGarage = bot === "human-reactive";
  for (let s = 0; s < seeds.length; s++) {
    const seed = seeds[s];
    const save = Core.defaultSave();
    for (let stage = 1; stage <= STAGES; stage++) {
      const run = playRun({
        stage: stage,
        seed: seed,
        garage: useGarage ? save.garage : Core.emptyGarage(),
        bot: bot,
      });
      tally.runs++;
      tally.byStage[stage - 1].runs++;
      if (run.won) {
        tally.wins++;
        tally.byStage[stage - 1].wins++;
        if (useGarage) {
          Core.applyStageResult(save, {
            won: true,
            payout: run.payout,
            stage: stage,
            maxTier: run.maxTier,
            greenGates: run.greenGates,
            coins: run.payout,
            smashes: run.smashes,
            nitros: run.nitros,
          });
          Core.autoSpendGarage(save);
        }
      }
    }
  }
  return tally;
}

function summarize(name, tally) {
  const overall = rate(tally);
  const stageRates = tally.byStage.map(rate);
  const zeroStages = stageRates.filter(function (r) { return r === 0; }).length;
  const worstHuman = Math.min.apply(null, stageRates);
  return {
    name: name,
    wins: tally.wins,
    runs: tally.runs,
    overall: overall,
    stageRates: stageRates,
    zeroStages: zeroStages,
    worstHuman: worstHuman,
  };
}

function printSummary(sum) {
  const stages = sum.stageRates.map(function (r, i) {
    return String(i + 1).padStart(2, " ") + ":" + pct(r).padStart(6, " ");
  }).join(" ");
  console.log(sum.name.padEnd(16, " ") + " " + pct(sum.overall).padStart(6, " ") + "  (" + sum.wins + "/" + sum.runs + ")");
  console.log("  " + stages);
}

function assertBalance(results) {
  const idle = results.idle;
  const left = results["park-left"];
  const right = results["park-right"];
  const human = results["human-reactive"];
  const errors = [];
  [["idle", idle], ["park-left", left], ["park-right", right]].forEach(function (pair) {
    const name = pair[0];
    const sum = pair[1];
    if (sum.overall >= 0.05) errors.push(name + " overall win rate " + pct(sum.overall) + " is not < 5%");
    if (sum.zeroStages < 18) errors.push(name + " only zeroed " + sum.zeroStages + "/20 stages");
  });
  if (human.overall < 0.9) errors.push("human-reactive overall " + pct(human.overall) + " is below 90%");
  if (human.worstHuman < 0.75) errors.push("human-reactive worst stage " + pct(human.worstHuman) + " is below 75%");
  return errors;
}

function main() {
  const bots = ["idle", "park-left", "park-right", "human-reactive"];
  const results = {};
  console.log("Revline sim — 20 stages × " + SEEDS.length + " seeds");
  bots.forEach(function (bot) {
    results[bot] = summarize(bot, simulateBot(bot, SEEDS));
    printSummary(results[bot]);
  });
  const errors = assertBalance(results);
  if (errors.length) {
    console.error("BALANCE FAIL");
    errors.forEach(function (e) { console.error(" - " + e); });
    process.exit(1);
  }
  console.log("BALANCE PASS");
  return results;
}

if (require.main === module) main();

module.exports = { SEEDS, simulateBot, playRun, summarize, assertBalance, main };
