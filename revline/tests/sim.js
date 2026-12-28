import Core from "../src/core.js";
import Engine from "../src/engine.js";
import Terrain from "../src/terrain.js";

const SEEDS = [11, 29, 47, 83, 101, 149, 173, 199, 233, 269, 307, 349, 389, 431, 467, 509];
const BIOMES = Core.BIOMES.map(function (b) { return b.id; });
const MAX_TIME = 62;

function idleInput() {
  return { pull: 0, launch: false, targetX: 0, rocket: false, trick: false };
}

function parkInput(run, side) {
  if (run.phase === "aim") return { pull: 0.86, launch: run.time > 0.35, targetX: side * 5.1, rocket: false };
  return { targetX: side * 5.1, rocket: false, trick: false };
}

function nearest(run, pred, look) {
  const items = Engine.upcoming(run, look);
  let best = null;
  for (let i = 0; i < items.length; i++) {
    if (!pred(items[i])) continue;
    if (!best || items[i].z < best.z) best = items[i];
  }
  return best;
}

function makeHuman() {
  return function humanInput(run) {
    if (run.phase === "aim") {
      return { pull: 0.86, launch: run.time > 0.28, targetX: 0, rocket: false };
    }

    const look = 28;
    const gap = Terrain.gapAt(run.track, run.z + 8) || Terrain.gapAt(run.track, run.z + 16);
    const ramp = Terrain.rampAt(run.track, run.z + 3) || Terrain.rampAt(run.track, run.z + 11);
    const items = Engine.upcoming(run, look);
    const candidates = [-2.6, -1.6, -0.6, 0, 0.6, 1.6, 2.6];
    if (ramp) candidates.push(ramp.x);
    let bestX = 0;
    let bestScore = -1e9;
    for (let c = 0; c < candidates.length; c++) {
      const x = candidates[c];
      let score = -Math.abs(x) * 0.4 - Math.abs(x - run.x) * 0.8;
      if (ramp && Math.abs(x - ramp.x) < 1.1) score += 18;
      if (gap && ramp && Math.abs(x - ramp.x) < 1.1) score += 10;
      for (let i = 0; i < items.length; i++) {
        const o = items[i];
        const dist = o.z - run.z;
        const near = Math.max(0.25, 1.2 - dist / look);
        if (Math.abs(o.x - x) > 1.25) continue;
        if (o.type === "hazard") score -= 80 * near;
        else if (o.type === "green") score += 22 * near;
        else if (o.type === "smash") score += 6 * near;
        else if (o.type === "coins") score += 4 * near;
        else if (o.type === "ring") score += 8 * near;
      }
      if (score > bestScore) {
        bestScore = score;
        bestX = x;
      }
    }
    let targetX = Core.clamp(bestX, -3.3, 3.3);

    const slope = Terrain.slopeAt(run.track, run.z);
    const upcomingGap = !!Terrain.gapAt(run.track, run.z + 10) || !!Terrain.gapAt(run.track, run.z + 18);
    const needRocket =
      run.fuel > 8 &&
      (slope > 0.16 || upcomingGap || !run.onGround || run.vz < 12.5 || (ramp && run.z > ramp.z0));

    const trick = !run.onGround && run.airTime > 0.18 && run.airTime < 0.85 && run.biome !== "lunar";

    return { targetX: targetX, rocket: needRocket, trick: trick };
  };
}

function playRun(opts) {
  const run = Engine.createRun({
    biome: opts.biome || "foothills",
    seed: opts.seed,
    garage: opts.garage,
    endless: opts.endless,
    wave: opts.wave,
    startYear: opts.startYear,
  });
  const bot = opts.bot;
  let inputFn;
  if (bot === "idle") inputFn = idleInput;
  else if (bot === "park-left") inputFn = function (r) { return parkInput(r, -1); };
  else if (bot === "park-right") inputFn = function (r) { return parkInput(r, 1); };
  else inputFn = makeHuman();

  while (run.phase !== "won" && run.phase !== "fail" && run.time < MAX_TIME) {
    Engine.step(run, Engine.DT, inputFn(run));
  }
  if (run.phase !== "won" && run.phase !== "fail") {
    run.phase = "fail";
    run.alive = false;
    run.won = false;
    run.failReason = run.launched ? "timeout" : "nolaunch";
  }
  return run;
}

function emptyTally() {
  const byBiome = {};
  BIOMES.forEach(function (id) { byBiome[id] = { wins: 0, runs: 0 }; });
  return { wins: 0, runs: 0, byBiome: byBiome };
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
    for (let b = 0; b < BIOMES.length; b++) {
      const biome = BIOMES[b];
      const run = playRun({
        biome: biome,
        seed: seed,
        garage: useGarage ? save.garage : Core.emptyGarage(),
        bot: bot,
      });
      tally.runs++;
      tally.byBiome[biome].runs++;
      if (run.won) {
        tally.wins++;
        tally.byBiome[biome].wins++;
      }
      if (useGarage) {
        Core.applyRunResult(save, {
          won: !!run.won,
          payout: run.won ? run.payout : Math.round(run.coins * 0.4),
          biome: biome,
          distance: run.distance,
          year: run.year,
          maxTier: run.maxTier,
          greenGates: run.greenGates,
          smashes: run.smashes,
          cleanLands: run.cleanLands,
          rocketUses: run.rocketUses,
          rings: run.rings,
          flips: run.flips,
          sweetLaunch: run.sweetLaunch,
        });
        Core.autoSpendGarage(save);
      }
    }
  }
  return tally;
}

function summarize(name, tally) {
  const biomeRates = {};
  let worst = 1;
  BIOMES.forEach(function (id) {
    biomeRates[id] = rate(tally.byBiome[id]);
    worst = Math.min(worst, biomeRates[id]);
  });
  return {
    name: name,
    wins: tally.wins,
    runs: tally.runs,
    overall: rate(tally),
    biomeRates: biomeRates,
    worst: worst,
  };
}

function printSummary(sum) {
  const biomes = BIOMES.map(function (id) {
    return id + ":" + pct(sum.biomeRates[id]);
  }).join(" ");
  console.log(sum.name.padEnd(16, " ") + " " + pct(sum.overall).padStart(6, " ") + "  (" + sum.wins + "/" + sum.runs + ")");
  console.log("  " + biomes);
}

function assertBalance(results) {
  const idle = results.idle;
  const left = results["park-left"];
  const right = results["park-right"];
  const human = results["human-reactive"];
  const errors = [];
  [["idle", idle], ["park-left", left], ["park-right", right]].forEach(function (pair) {
    if (pair[1].overall > 0) errors.push(pair[0] + " clear rate " + pct(pair[1].overall) + " is not 0%");
  });
  if (human.overall < 0.9) errors.push("human-reactive overall " + pct(human.overall) + " is below 90%");
  if (human.overall > 1) errors.push("human-reactive overall above 100%");
  BIOMES.forEach(function (id) {
    if (human.biomeRates[id] < 0.9) {
      errors.push("human-reactive " + id + " " + pct(human.biomeRates[id]) + " is below 90%");
    }
  });
  return errors;
}

function main() {
  const bots = ["idle", "park-left", "park-right", "human-reactive"];
  const results = {};
  console.log("Revline v2 sim — 5 biomes × " + SEEDS.length + " seeds");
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

if (process.argv[1] && process.argv[1].endsWith("sim.js")) main();

export { SEEDS, BIOMES, simulateBot, playRun, summarize, assertBalance, main };
