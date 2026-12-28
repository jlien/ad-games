/* Revline run engine: stage generation, steering, collisions, finish ramp. */
(function (root, factory) {
  const Rng = typeof module === "object" && module.exports ? require("./rng.js") : root.RevlineRng;
  const Core = typeof module === "object" && module.exports ? require("./core.js") : root.RevlineCore;
  const api = factory(Rng, Core);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.RevlineEngine = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (Rng, Core) {
  "use strict";

  const LANES = 3;
  const LANE_X = [0.5, 1.5, 2.5];
  const ROAD_MIN = 0.18;
  const ROAD_MAX = 2.82;
  const HIT_HALF = 0.38;
  const PLAYER_Z = 0;
  const DT = 1 / 60;

  const BIOMES = [
    { id: "dawn", name: "Dawn Belt", sky: "#f4b183", haze: "#f7d7b0", road: "#3a3d46", line: "#f3e6c4", shoulder: "#c9844a" },
    { id: "coast", name: "Glass Coast", sky: "#7dd3d0", haze: "#c8f0ee", road: "#2d3b44", line: "#e8fbff", shoulder: "#3d8b86" },
    { id: "dune", name: "Dune Night", sky: "#2a1848", haze: "#6b3d78", road: "#2a2430", line: "#f0c27a", shoulder: "#8a5a32" },
    { id: "neon", name: "Neon Spur", sky: "#12081f", haze: "#3b1764", road: "#1a1c28", line: "#67e8f9", shoulder: "#7c3aed" },
    { id: "pulse", name: "Pulse Meridian", sky: "#061018", haze: "#123044", road: "#141820", line: "#5eead4", shoulder: "#0f766e" },
  ];

  const GREEN_GATES = [
    { kind: "years10", label: "+10 YRS", good: true },
    { kind: "years15", label: "+15 YRS", good: true },
    { kind: "tier", label: "+1 TIER", good: true },
    { kind: "coins2", label: "×2 COINS", good: true },
    { kind: "shield", label: "+SHIELD", good: true },
  ];

  const RED_GATES = [
    { kind: "years-12", label: "-12 YRS", good: false },
    { kind: "tier-1", label: "-1 TIER", good: false },
    { kind: "rust", label: "RUST -20%", good: false },
  ];

  function laneOf(x) {
    if (x < 1) return 0;
    if (x < 2) return 1;
    return 2;
  }

  function biomeFor(stage, endless) {
    if (endless) return BIOMES[(stage - 1) % BIOMES.length];
    return BIOMES[Math.min(BIOMES.length - 1, Math.floor((stage - 1) / 4))];
  }

  function garageOf(garage) {
    return {
      speed: (garage && garage.speed) | 0,
      handling: (garage && garage.handling) | 0,
      armor: (garage && garage.armor) | 0,
      income: (garage && garage.income) | 0,
    };
  }

  function cruiseSpeed(run) {
    const g = run.garage;
    const tierBoost = 1 + run.tier * 0.035;
    const nitro = run.nitroT > 0 ? 1.28 : 1;
    return (8.6 + run.stage * 0.11) * (1 + g.speed * 0.06) * tierBoost * nitro;
  }

  function steerSpeed(run) {
    return (5.15 + run.tier * 0.08) * (1 + run.garage.handling * 0.08);
  }

  function maxHull(garage) {
    return 100 + ((garage && garage.armor) | 0) * 10;
  }

  function damageTaken(run, base) {
    const reduced = base * (1 - Math.min(0.48, run.garage.armor * 0.045));
    return Math.max(8, Math.round(reduced));
  }

  function canSmash(run) {
    return run.tier >= 2 || run.garage.armor >= 3;
  }

  function pushEvent(run, type, payload) {
    run.events.push(Object.assign({ type: type, t: run.time }, payload || {}));
  }

  function addObj(list, obj) {
    list.push(obj);
    return obj;
  }

  function makeGate(z, lane, spec) {
    return {
      z: z,
      lane: lane,
      x: LANE_X[lane],
      type: spec.good ? "green" : "red",
      kind: spec.kind,
      label: spec.label,
      hit: false,
    };
  }

  function pickGreen(rng, bag) {
    const state = bag || { shields: 0 };
    const pool = GREEN_GATES.filter(function (g) {
      return g.kind !== "shield" || state.shields < 1;
    });
    const spec = rng.pick(pool);
    if (spec.kind === "shield") state.shields++;
    return spec;
  }

  function hazardKind(rng, stage) {
    const pool = ["traffic", "barrier", "spikes", "traffic"];
    if (stage >= 6) pool.push("barrier");
    if (stage >= 10) pool.push("spikes");
    return rng.pick(pool);
  }

  function addForcedRow(objects, rng, z, safe, difficulty, withGreen, bag) {
    for (let lane = 0; lane < 3; lane++) {
      if (lane === safe) {
        if (withGreen) addObj(objects, makeGate(z, lane, pickGreen(rng, bag)));
        else addObj(objects, { z: z, lane: lane, x: LANE_X[lane], type: "coins", kind: "coins", label: "COINS", hit: false, count: 4 });
      } else {
        addObj(objects, {
          z: z,
          lane: lane,
          x: LANE_X[lane],
          type: "hazard",
          kind: hazardKind(rng, difficulty),
          label: "",
          hit: false,
          smashable: false,
        });
      }
    }
  }

  function buildTrack(opts) {
    const stage = Math.max(1, opts.stage | 0);
    const endless = !!opts.endless;
    const wave = Math.max(1, opts.wave | 0 || 1);
    const seed = (opts.seed >>> 0) || 1;
    const rng = Rng.create(seed * 10007 + stage * 9176 + wave * 131 + (endless ? 99 : 0));
    const difficulty = endless ? 8 + wave : stage;
    const objects = [];
    const rows = endless ? 9 + Math.min(6, wave) : 8 + Math.floor((stage - 1) / 3);
    const spacing = Math.max(7.15, 8.55 - difficulty * 0.04);
    const rot = rng.int(0, 2);
    let z = 12;
    let forced = 0;
    const bag = { shields: 0 };

    for (let beat = 0; beat < rows; beat++) {
      const safe = (rot + beat) % 3;
      const flavor = beat % 4;
      if (flavor === 1) {
        const greenLane = safe;
        let redLane = (safe + 1 + rng.int(0, 1)) % 3;
        if (redLane === greenLane) redLane = (safe + 1) % 3;
        addObj(objects, makeGate(z, greenLane, pickGreen(rng, bag)));
        addObj(objects, makeGate(z, redLane, rng.pick(RED_GATES)));
        const leftover = 3 - greenLane - redLane;
        addObj(objects, {
          z: z,
          lane: leftover,
          x: LANE_X[leftover],
          type: "hazard",
          kind: hazardKind(rng, difficulty),
          label: "",
          hit: false,
          smashable: false,
        });
        forced++;
      } else if (flavor === 2) {
        addForcedRow(objects, rng, z, safe, difficulty, false, bag);
        addObj(objects, { z: z - spacing * 0.38, lane: safe, x: LANE_X[safe], type: "nitro", kind: "nitro", label: "NITRO", hit: false });
        forced++;
      } else if (flavor === 3 && difficulty >= 3) {
        addForcedRow(objects, rng, z, safe, difficulty, true, bag);
        const blockLane = (safe + 1) % 3;
        addObj(objects, {
          z: z + spacing * 0.42,
          lane: blockLane,
          x: LANE_X[blockLane],
          type: "hazard",
          kind: "roadblock",
          label: "",
          hit: false,
          smashable: true,
        });
        forced++;
      } else {
        addForcedRow(objects, rng, z, safe, difficulty, true, bag);
        forced++;
      }
      z += spacing;
    }

    const length = z + 4;

    const finishZ = length;
    const bonus = [
      { z: finishZ + 6, lane: 0, mult: 1.5, label: "×1.5" },
      { z: finishZ + 10, lane: 2, mult: 2, label: "×2" },
      { z: finishZ + 14, lane: 1, mult: 3, label: "×3" },
      { z: finishZ + 18, lane: (stage + seed) % 3, mult: 5, label: "×5" },
    ];

    objects.sort(function (a, b) { return a.z - b.z; });

    return {
      objects: objects,
      finishZ: finishZ,
      bonus: bonus,
      length: finishZ + 22,
      biome: biomeFor(endless ? wave : stage, endless),
      forcedRows: forced,
    };
  }

  function createRun(opts) {
    const options = opts || {};
    const garage = garageOf(options.garage);
    const stage = Math.max(1, options.stage | 0 || 1);
    const track = buildTrack({
      stage: stage,
      seed: options.seed,
      endless: options.endless,
      wave: options.wave,
    });
    const hullMax = maxHull(garage);
    return {
      stage: stage,
      seed: options.seed >>> 0,
      endless: !!options.endless,
      wave: Math.max(1, options.wave | 0 || 1),
      garage: garage,
      biome: track.biome,
      objects: track.objects,
      bonus: track.bonus,
      finishZ: track.finishZ,
      length: track.length,
      x: 1.5,
      z: 0,
      vx: 0,
      year: Core.START_YEAR,
      tier: 0,
      hull: hullMax,
      hullMax: hullMax,
      shield: 0,
      coins: 0,
      coinMult: 1,
      nitroT: 0,
      time: 0,
      phase: "run",
      alive: true,
      won: false,
      failReason: "",
      greenGates: 0,
      redGates: 0,
      smashes: 0,
      nitros: 0,
      maxTier: 0,
      finishMult: 1,
      payout: 0,
      evolveFlash: 0,
      events: [],
      bonusHits: [],
    };
  }

  function applyGate(run, gate) {
    if (gate.type === "green") {
      run.greenGates++;
      if (gate.kind === "years10") run.year += 10;
      else if (gate.kind === "years15") run.year += 15;
      else if (gate.kind === "tier") run.year = Math.max(run.year, Core.nextTierYear(run.tier));
      else if (gate.kind === "coins2") run.coinMult *= 2;
      else if (gate.kind === "shield") run.shield += 1;
      pushEvent(run, "gate", { good: true, label: gate.label });
    } else {
      run.redGates++;
      if (gate.kind === "years-12") run.year -= 12;
      else if (gate.kind === "tier-1") {
        run.year = run.tier <= 0 ? run.year - 18 : Core.prevTierYear(run.tier);
      }
      else if (gate.kind === "rust") run.hull = Math.max(0, Math.round(run.hull * 0.8));
      pushEvent(run, "gate", { good: false, label: gate.label });
    }
    const nextTier = Core.tierFromYear(run.year);
    if (nextTier !== run.tier) {
      pushEvent(run, nextTier > run.tier ? "evolve" : "downgrade", { from: run.tier, to: nextTier });
      run.evolveFlash = 0.55;
      run.tier = nextTier;
      run.maxTier = Math.max(run.maxTier, run.tier);
    }
    if (run.year < Core.MIN_YEAR) {
      fail(run, "year");
    }
    if (run.hull <= 0) fail(run, "hull");
  }

  function hurt(run, base, kind) {
    if (run.shield > 0) {
      run.shield--;
      pushEvent(run, "shield", { kind: kind });
      return;
    }
    const dmg = damageTaken(run, base);
    run.hull = Math.max(0, run.hull - dmg);
    pushEvent(run, "crash", { kind: kind, dmg: dmg });
    if (run.hull <= 0) fail(run, "hull");
  }

  function fail(run, reason) {
    if (!run.alive) return;
    run.alive = false;
    run.won = false;
    run.phase = "fail";
    run.failReason = reason;
    pushEvent(run, "fail", { reason: reason });
  }

  function incomeScale(run) {
    return (1 + run.garage.income * 0.09) * run.coinMult;
  }

  function collectCoins(run, count) {
    const gained = Math.round(count * 4 * incomeScale(run));
    run.coins += gained;
    pushEvent(run, "coin", { gained: gained });
  }

  function hitObject(run, obj) {
    if (obj.hit) return;
    obj.hit = true;
    if (obj.type === "green" || obj.type === "red") {
      applyGate(run, obj);
      return;
    }
    if (obj.type === "coins") {
      collectCoins(run, obj.count || 3);
      return;
    }
    if (obj.type === "nitro") {
      run.nitroT = 1.35;
      run.nitros++;
      collectCoins(run, 2);
      pushEvent(run, "nitro", {});
      return;
    }
    if (obj.type === "hazard") {
      if (obj.kind === "roadblock" && obj.smashable && canSmash(run)) {
        run.smashes++;
        collectCoins(run, 3);
        pushEvent(run, "smash", {});
        return;
      }
      const table = { traffic: 42, barrier: 46, spikes: 40, roadblock: 44 };
      hurt(run, table[obj.kind] || 32, obj.kind);
    }
  }

  function overlaps(run, obj) {
    return Math.abs(run.x - obj.x) <= HIT_HALF && Math.abs(run.z - obj.z) <= 0.62;
  }

  function finishPayout(run) {
    const tierBonus = 1 + run.tier * 0.35;
    const speedBonus = 1 + run.garage.speed * 0.04;
    const base = 48 + run.stage * 7 + run.greenGates * 6 + Math.round(run.hull * 0.15);
    const raw = base * run.finishMult * tierBonus * speedBonus * (1 + run.garage.income * 0.09);
    run.payout = Math.max(12, Math.round(raw + run.coins));
    return run.payout;
  }

  function stepBonus(run, dt, input) {
    steer(run, dt, input);
    run.z += cruiseSpeed(run) * 1.12 * dt;
    run.time += dt;
    for (let i = 0; i < run.bonus.length; i++) {
      const gate = run.bonus[i];
      if (gate.hit) continue;
      if (run.z >= gate.z && Math.abs(run.x - LANE_X[gate.lane]) <= HIT_HALF + 0.06) {
        gate.hit = true;
        run.finishMult = Math.max(run.finishMult, gate.mult);
        run.bonusHits.push(gate.label);
        pushEvent(run, "bonus", { label: gate.label, mult: gate.mult });
      } else if (run.z >= gate.z + 0.8) {
        gate.hit = true;
      }
    }
    if (run.z >= run.length) {
      run.phase = "won";
      run.won = true;
      run.alive = true;
      finishPayout(run);
      pushEvent(run, "win", { payout: run.payout, mult: run.finishMult });
    }
  }

  function steer(run, dt, input) {
    const maxV = steerSpeed(run);
    let target = run.x;
    if (input && typeof input.targetX === "number") target = input.targetX;
    else if (input && input.steer) target = run.x + input.steer * 1.2;
    target = Core.clamp(target, ROAD_MIN, ROAD_MAX);
    const dx = target - run.x;
    const step = Core.clamp(dx, -maxV * dt, maxV * dt);
    run.x = Core.clamp(run.x + step, ROAD_MIN, ROAD_MAX);
    run.vx = step / Math.max(dt, 0.0001);
  }

  function step(run, dt, input) {
    if (!run || run.phase === "won" || run.phase === "fail") return run;
    const stepDt = dt || DT;
    if (run.evolveFlash > 0) run.evolveFlash = Math.max(0, run.evolveFlash - stepDt);
    if (run.nitroT > 0) run.nitroT = Math.max(0, run.nitroT - stepDt);

    if (run.phase === "bonus") {
      stepBonus(run, stepDt, input);
      return run;
    }

    steer(run, stepDt, input);
    run.z += cruiseSpeed(run) * stepDt;
    run.time += stepDt;

    for (let i = 0; i < run.objects.length; i++) {
      const obj = run.objects[i];
      if (obj.hit) continue;
      if (obj.z > run.z + 0.7) break;
      if (overlaps(run, obj)) hitObject(run, obj);
      else if (run.z > obj.z + 0.7) obj.hit = true;
    }

    if (run.alive && run.z >= run.finishZ) {
      run.phase = "bonus";
      pushEvent(run, "finish", {});
    }
    return run;
  }

  function nextWave(run) {
    if (!run || !run.endless) return run;
    const wave = (run.wave | 0) + 1;
    const track = buildTrack({
      stage: run.stage,
      seed: (run.seed + wave * 17) >>> 0,
      endless: true,
      wave: wave,
    });
    run.wave = wave;
    run.objects = track.objects;
    run.bonus = track.bonus;
    run.finishZ = track.finishZ;
    run.length = track.length;
    run.biome = track.biome;
    run.z = 0;
    run.phase = "run";
    run.won = false;
    run.alive = true;
    run.failReason = "";
    run.finishMult = 1;
    run.bonusHits = [];
    run.greenGates = 0;
    run.redGates = 0;
    pushEvent(run, "wave", { wave: wave });
    return run;
  }

  function snapshot(run) {
    return {
      stage: run.stage,
      wave: run.wave,
      endless: run.endless,
      x: run.x,
      z: run.z,
      year: run.year,
      tier: run.tier,
      hull: run.hull,
      hullMax: run.hullMax,
      coins: run.coins,
      phase: run.phase,
      won: run.won,
      alive: run.alive,
      failReason: run.failReason,
      greenGates: run.greenGates,
      payout: run.payout,
      finishMult: run.finishMult,
      maxTier: run.maxTier,
      biome: run.biome,
    };
  }

  function upcoming(run, dist) {
    const far = dist == null ? 16 : dist;
    return run.objects.filter(function (o) {
      return !o.hit && o.z >= run.z - 0.2 && o.z <= run.z + far;
    });
  }

  return {
    LANES,
    LANE_X,
    ROAD_MIN,
    ROAD_MAX,
    HIT_HALF,
    DT,
    BIOMES,
    GREEN_GATES,
    RED_GATES,
    laneOf,
    biomeFor,
    cruiseSpeed,
    steerSpeed,
    maxHull,
    canSmash,
    buildTrack,
    createRun,
    step,
    snapshot,
    upcoming,
    finishPayout,
    nextWave,
  };
});
