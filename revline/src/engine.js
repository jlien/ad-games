import Core from "./core.js";
import Terrain from "./terrain.js";
  "use strict";

  const DT = Terrain.DT;
  const RIDE = 0.42;
  const SWEET_MIN = 0.78;
  const SWEET_MAX = 0.93;

  function garageOf(garage) {
    return {
      slingshot: (garage && garage.slingshot) | 0,
      engine: (garage && garage.engine) | 0,
      wheels: (garage && garage.wheels) | 0,
      rockets: (garage && garage.rockets) | 0,
      chassis: (garage && garage.chassis) | 0,
    };
  }

  function maxHull(garage) {
    return 100 + ((garage && garage.chassis) | 0) * 10;
  }

  function maxFuel(garage) {
    return 100 + ((garage && garage.rockets) | 0) * 8;
  }

  function topSpeed(run) {
    const g = run.garage;
    return (16.5 + run.tier * 0.7) * (1 + g.engine * 0.06);
  }

  function engineTorque(run) {
    return (11.5 + run.tier * 0.45) * (1 + run.garage.engine * 0.07);
  }

  function steerGrip(run) {
    return (7.4 + run.tier * 0.15) * (1 + run.garage.wheels * 0.08);
  }

  function rocketForce(run) {
    return (18 + run.tier * 0.6) * (1 + run.garage.rockets * 0.09);
  }

  function launchSpeed(run, pull) {
    const g = run.garage.slingshot;
    const sweet = pull >= SWEET_MIN && pull <= SWEET_MAX;
    let v = 7.5 + pull * 18.5 + g * 0.85;
    if (sweet) v += 5.2 + g * 0.35;
    return v;
  }

  function pushEvent(run, type, payload) {
    run.events.push(Object.assign({ type: type, t: run.time }, payload || {}));
  }

  function fail(run, reason) {
    if (!run.alive) return;
    run.alive = false;
    run.won = false;
    run.phase = "fail";
    run.failReason = reason;
    pushEvent(run, "fail", { reason: reason });
  }

  function createRun(opts) {
    const options = opts || {};
    const garage = garageOf(options.garage);
    const biome = options.biome || "foothills";
    const track = Terrain.buildTrack({
      biome: biome,
      seed: options.seed,
      endless: options.endless,
      wave: options.wave,
    });
    const hullMax = maxHull(garage);
    const fuelMax = maxFuel(garage);
    const y0 = Terrain.heightAt(track, 0) + RIDE;
    const startYear = options.startYear || Core.START_YEAR;
    const startTier = Core.tierFromYear(startYear);
    return {
      biome: biome,
      seed: options.seed >>> 0,
      endless: !!options.endless,
      wave: Math.max(1, options.wave | 0 || 1),
      garage: garage,
      track: track,
      objects: track.objects,
      finishZ: track.finishZ,
      length: track.length,
      x: 0,
      y: y0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      pitch: 0,
      roll: 0,
      yaw: 0,
      pull: 0,
      launched: false,
      sweetLaunch: false,
      onGround: true,
      airTime: 0,
      flipAccum: 0,
      year: startYear,
      tier: startTier,
      hull: hullMax,
      hullMax: hullMax,
      fuel: fuelMax,
      fuelMax: fuelMax,
      coins: 0,
      coinMult: 1,
      time: 0,
      phase: "aim",
      alive: true,
      won: false,
      failReason: "",
      greenGates: 0,
      smashes: 0,
      rocketUses: 0,
      rocketHeld: false,
      rings: 0,
      cleanLands: 0,
      flips: 0,
      maxTier: startTier,
      distance: 0,
      payout: 0,
      evolveFlash: 0,
      events: [],
      paint: options.paint || "stock",
      launchLand: false,
    };
  }

  function applyGate(run, gate) {
    run.greenGates++;
    if (gate.kind === "years12") run.year += 12;
    else if (gate.kind === "years18") run.year += 18;
    else if (gate.kind === "tier") run.year = Math.max(run.year, Core.nextTierYear(run.tier));
    else if (gate.kind === "fuel") run.fuel = Math.min(run.fuelMax, run.fuel + 42);
    else if (gate.kind === "coins2") run.coinMult *= 2;
    pushEvent(run, "gate", { good: true, label: gate.label });
    const nextTier = Core.tierFromYear(run.year);
    if (nextTier !== run.tier) {
      pushEvent(run, nextTier > run.tier ? "evolve" : "downgrade", { from: run.tier, to: nextTier });
      run.evolveFlash = 0.55;
      run.tier = nextTier;
      run.maxTier = Math.max(run.maxTier, run.tier);
    }
  }

  function hurt(run, base, kind) {
    const reduced = base * (1 - Math.min(0.5, run.garage.chassis * 0.045));
    const dmg = Math.max(6, Math.round(reduced));
    run.hull = Math.max(0, run.hull - dmg);
    run.vz *= kind === "spikes" ? 0.42 : 0.55;
    pushEvent(run, "crash", { kind: kind, dmg: dmg });
    if (run.hull <= 0) fail(run, "hull");
  }

  function smashPower(run) {
    return run.tier + run.garage.chassis * 0.35 + (run.vz > 14 ? 1 : 0);
  }

  function hitObject(run, obj) {
    if (obj.hit) return;
    obj.hit = true;
    if (obj.type === "green") {
      applyGate(run, obj);
      return;
    }
    if (obj.type === "ring") {
      run.rings++;
      run.fuel = Math.min(run.fuelMax, run.fuel + 28);
      run.vz += 3.4;
      run.coins += Math.round(8 * run.coinMult);
      pushEvent(run, "ring", {});
      return;
    }
    if (obj.type === "coins") {
      const gained = Math.round((obj.count || 3) * 5 * run.coinMult);
      run.coins += gained;
      pushEvent(run, "coin", { gained: gained });
      return;
    }
    if (obj.type === "smash") {
      if (smashPower(run) >= 0.8) {
        run.smashes++;
        run.coins += Math.round(7 * run.coinMult);
        run.vz *= 0.92;
        pushEvent(run, "smash", { kind: obj.kind });
      } else {
        hurt(run, 16, obj.kind);
      }
      return;
    }
    if (obj.type === "hazard") {
      const table = { boulder: 34, wall: 38, spikes: 30, rust: 28 };
      hurt(run, table[obj.kind] || 30, obj.kind);
      if (obj.kind === "rust") {
        run.year = Math.max(Core.MIN_YEAR, run.year - 10);
        run.tier = Core.tierFromYear(run.year);
      }
    }
  }

  function overlaps(run, obj) {
    const dz = Math.abs(run.z - obj.z);
    const dx = Math.abs(run.x - obj.x);
    if (obj.type === "ring") {
      const rim = Terrain.heightAt(run.track, obj.z);
      const ringY = (rim == null ? run.y : rim) + (obj.yOff || 3);
      return dz <= 1.3 && dx <= 1.7 && Math.abs(run.y - ringY) <= 2.4;
    }
    if (obj.type === "green") return dz <= 1.15 && dx <= 1.85;
    if (obj.type === "coins") return dz <= 1.0 && dx <= 1.2;
    const ground = Terrain.groundHeight(run.track, run.z, run.x);
    const clearance = ground == null ? 99 : run.y - ground;
    if ((obj.type === "hazard" || obj.type === "smash") && clearance > 1.55) return false;
    return dz <= 1.05 && dx <= 1.15;
  }

  function collide(run) {
    for (let i = 0; i < run.objects.length; i++) {
      const obj = run.objects[i];
      if (obj.hit) continue;
      if (obj.z > run.z + 1.4) break;
      if (obj.z < run.z - 1.6) {
        obj.hit = true;
        continue;
      }
      if (overlaps(run, obj)) hitObject(run, obj);
    }
  }

  function launch(run, pull) {
    const p = Core.clamp(pull == null ? run.pull : pull, 0, 1);
    run.pull = p;
    run.launched = true;
    run.sweetLaunch = p >= SWEET_MIN && p <= SWEET_MAX;
    run.vz = launchSpeed(run, p);
    run.vy = 2.2 + p * 3.4;
    run.onGround = false;
    run.phase = "air";
    run.airTime = 0;
    run.launchLand = true;
    pushEvent(run, "launch", { pull: p, sweet: run.sweetLaunch, speed: run.vz });
  }

  function finishPayout(run) {
    const dist = Math.max(run.distance, run.z);
    const base = 36 + dist * 0.22 + run.greenGates * 7 + run.smashes * 3 + run.cleanLands * 6 + run.flips * 14;
    const raw = base * run.coinMult * (1 + run.tier * 0.12) * (run.sweetLaunch ? 1.12 : 1);
    run.payout = Math.max(10, Math.round(raw + run.coins));
    return run.payout;
  }

  function land(run, ground) {
    const pitchErr = Math.abs(Math.atan2(Math.sin(run.pitch), Math.cos(run.pitch)));
    const flipped = Math.abs(run.flipAccum) >= Math.PI * 1.7;
    const cleanWindow = 0.72 + run.garage.wheels * 0.03;
    const clean = pitchErr <= cleanWindow || (flipped && pitchErr <= cleanWindow + 0.25) || run.launchLand;
    run.y = ground + RIDE;
    run.vy = 0;
    run.onGround = true;
    run.phase = "ground";
    if (run.airTime > 0.28) {
      if (clean) {
        run.cleanLands++;
        const boost = 2.4 + run.garage.wheels * 0.18 + (flipped ? 3.2 : 0);
        run.vz += boost;
        if (flipped) {
          run.flips++;
          run.coins += Math.round(16 * run.coinMult);
        }
        pushEvent(run, "land", { clean: true, flip: flipped, air: run.airTime });
      } else {
        run.vz *= 0.78;
        hurt(run, 7, "bad-land");
        pushEvent(run, "land", { clean: false, flip: false, air: run.airTime });
      }
    } else {
      pushEvent(run, "land", { clean: true, flip: false, air: run.airTime });
    }
    run.airTime = 0;
    run.flipAccum = 0;
    run.launchLand = false;
    run.pitch = Math.atan(Terrain.slopeAt(run.track, run.z));
  }

  function stepAim(run, dt, input) {
    run.pull = Core.clamp(input && typeof input.pull === "number" ? input.pull : run.pull, 0, 1);
    run.time += dt;
    if (input && input.launch) launch(run, input.pull != null ? input.pull : run.pull);
  }

  function applySteer(run, dt, input, grip) {
    let target = run.x;
    if (input && typeof input.targetX === "number") target = input.targetX;
    else if (input && input.steer) target = run.x + input.steer * 2.4;
    target = Core.clamp(target, -Terrain.EDGE_X, Terrain.EDGE_X);
    const dx = target - run.x;
    const step = Core.clamp(dx, -grip * dt, grip * dt);
    run.x = Core.clamp(run.x + step, -Terrain.EDGE_X, Terrain.EDGE_X);
    run.vx = step / Math.max(dt, 0.0001);
    run.roll = Core.clamp(-run.vx * 0.045, -0.38, 0.38);
  }

  function stepGround(run, dt, input) {
    const slope = Terrain.slopeAt(run.track, run.z);
    const grade = slope;
    applySteer(run, dt, input, steerGrip(run));

    run.vz += engineTorque(run) * dt;
    run.vz -= grade * run.track.phys.gravity * 0.62 * dt;
    run.vz -= run.vz * 0.18 * dt;
    if (Math.abs(run.x) > Terrain.ROAD_HALF) {
      run.vz -= 16 * dt;
      run.vz = Math.min(run.vz, 9.5);
    }
    run.vz = Core.clamp(run.vz, 1.2, topSpeed(run) + 12);

    const rocket = !!(input && input.rocket);
    if (rocket && run.fuel > 0) {
      if (!run.rocketHeld) {
        run.rocketUses++;
        run.rocketHeld = true;
        pushEvent(run, "rocket", {});
      }
      run.vz += rocketForce(run) * dt;
      run.fuel = Math.max(0, run.fuel - 22 * dt);
    } else {
      run.rocketHeld = false;
    }

    run.z += run.vz * dt;
    const ground = Terrain.groundHeight(run.track, run.z, run.x);
    if (ground == null) {
      run.onGround = false;
      run.phase = "air";
      run.vy = Math.max(run.vy, run.vz * Math.max(0.08, slope) * 0.55);
      run.airTime = 0;
      pushEvent(run, "jump", { from: "gap" });
      return;
    }

    const nextSlope = Terrain.slopeAt(run.track, run.z + 1.1);
    const crestLaunch = slope > 0.18 && nextSlope < slope - 0.22 && run.vz > 13.5;
    const ramp = Terrain.rampAt(run.track, run.z);
    const rampLip = ramp && run.z >= ramp.z1 - 0.35 && Terrain.onRampCenter(run.track, run.z, run.x) && run.vz > 12;
    if (crestLaunch || rampLip) {
      run.onGround = false;
      run.phase = "air";
      run.vy = run.vz * Math.max(0.16, slope) * (rampLip ? 0.72 : 0.42);
      run.airTime = 0;
      pushEvent(run, "jump", { from: rampLip ? "ramp" : "crest" });
      return;
    }

    run.y = ground + RIDE;
    run.pitch = Math.atan(slope);
    run.vy = 0;
  }

  function stepAir(run, dt, input) {
    const g = run.track.phys.gravity;
    applySteer(run, dt, input, steerGrip(run) * 0.55);
    run.vy -= g * dt;
    const rocket = !!(input && input.rocket);
    if (rocket && run.fuel > 0) {
      if (!run.rocketHeld) {
        run.rocketUses++;
        run.rocketHeld = true;
        pushEvent(run, "rocket", {});
      }
      run.vz += rocketForce(run) * 0.72 * dt;
      run.vy += rocketForce(run) * 0.2 * dt;
      run.fuel = Math.max(0, run.fuel - 26 * dt);
    } else {
      run.rocketHeld = false;
    }
    if (input && input.trick) {
      run.pitch += 3.6 * dt;
      run.flipAccum += 3.6 * dt;
    } else {
      const desired = Math.atan2(run.vy, Math.max(6, run.vz));
      run.pitch += (desired - run.pitch) * Math.min(1, 4.4 * dt);
    }
    run.z += run.vz * dt;
    run.y += run.vy * dt;
    run.airTime += dt;
    run.vz = Core.clamp(run.vz - 0.35 * dt, 4, topSpeed(run) + 14);

    const ground = Terrain.groundHeight(run.track, run.z, run.x);
    if (ground != null && run.y <= ground + RIDE && run.vy <= 0.4) {
      land(run, ground);
      return;
    }
    if (ground == null && run.y < (Terrain.gapAt(run.track, run.z) || { rim: 0 }).rim - 7.5) {
      fail(run, "gap");
    }
    if (run.y < -18) fail(run, "gap");
  }

  function step(run, dt, input) {
    if (!run || run.phase === "won" || run.phase === "fail") return run;
    const stepDt = dt || DT;
    const inp = input || {};
    if (run.evolveFlash > 0) run.evolveFlash = Math.max(0, run.evolveFlash - stepDt);

    if (run.phase === "aim") {
      stepAim(run, stepDt, inp);
      return run;
    }

    if (run.onGround) stepGround(run, stepDt, inp);
    else stepAir(run, stepDt, inp);

    run.time += stepDt;
    run.distance = Math.max(run.distance, run.z);
    collide(run);

    if (run.alive && run.z >= run.finishZ) {
      run.phase = "won";
      run.won = true;
      finishPayout(run);
      pushEvent(run, "win", { payout: run.payout, distance: run.distance });
    }
    return run;
  }

  function snapshot(run) {
    return {
      biome: run.biome,
      x: run.x,
      y: run.y,
      z: run.z,
      vz: run.vz,
      year: run.year,
      tier: run.tier,
      hull: run.hull,
      fuel: run.fuel,
      coins: run.coins,
      phase: run.phase,
      won: run.won,
      alive: run.alive,
      failReason: run.failReason,
      distance: run.distance,
      payout: run.payout,
      launched: run.launched,
      onGround: run.onGround,
    };
  }

  function upcoming(run, dist) {
    const far = dist == null ? 28 : dist;
    return run.objects.filter(function (o) {
      return !o.hit && o.z >= run.z - 0.4 && o.z <= run.z + far;
    });
  }

export default {
    DT,
    RIDE,
    SWEET_MIN,
    SWEET_MAX,
    garageOf,
    maxHull,
    maxFuel,
    topSpeed,
    engineTorque,
    steerGrip,
    rocketForce,
    launchSpeed,
    createRun,
    launch,
    step,
    snapshot,
    upcoming,
    finishPayout,
  };
