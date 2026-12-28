import Core from "../src/core.js";
import Engine from "../src/engine.js";
import Terrain from "../src/terrain.js";
import Rewards from "../src/rewards.js";
import { playRun } from "./sim.js";

function assert(cond, msg) {
  if (!cond) throw new Error(msg || "assertion failed");
}

function testTerrainMath() {
  const track = Terrain.buildTrack({ biome: "foothills", seed: 11 });
  const h0 = Terrain.heightAt(track, 0);
  const h12 = Terrain.heightAt(track, 12);
  assert(typeof h0 === "number" && h0 > 6, "start crest is elevated, got " + h0);
  assert(h0 > h12, "crest drops after launch hill");
  const slope = Terrain.slopeAt(track, 8);
  assert(slope < 0, "downhill slope after crest, got " + slope);
  const gap = track.gaps[0];
  assert(gap, "foothills has a canyon/gap jump");
  assert(Terrain.heightAt(track, (gap.z0 + gap.z1) * 0.5) == null, "gap has no ground");
  const ramp = track.ramps[0];
  const lip = Terrain.groundHeight(track, ramp.z1 - 0.2, ramp.x);
  const base = Terrain.heightAt({ phys: track.phys, phase: track.phase, ramps: [], gaps: [] }, ramp.z1 - 0.2);
  assert(lip > base + 1.2, "ramp raises the racing line");
  const lunar = Terrain.biomePhys("lunar");
  const hills = Terrain.biomePhys("foothills");
  assert(lunar.gravity < hills.gravity * 0.6, "lunar gravity is low");
  assert(Terrain.biomePhys("alpine").rampH > hills.rampH, "alpine mega-ramps are taller");
}

function testSlingshotAndJump() {
  const run = Engine.createRun({ biome: "foothills", seed: 11, garage: Core.emptyGarage() });
  assert(run.phase === "aim" && !run.launched, "run starts on the slingshot");
  Engine.step(run, Engine.DT, { pull: 0.86, launch: false });
  assert(run.pull === 0.86 && run.phase === "aim", "pull charges without launching");
  Engine.step(run, Engine.DT, { pull: 0.86, launch: true });
  assert(run.launched && run.sweetLaunch, "sweet-spot launch fires");
  assert(run.vz > 24, "sweet launch impulse is strong, got " + run.vz);

  const weak = Engine.createRun({ biome: "foothills", seed: 11, garage: Core.emptyGarage() });
  Engine.launch(weak, 0.2);
  assert(weak.vz < run.vz - 6, "weak pull launches slower");

  const upgraded = Engine.createRun({
    biome: "foothills",
    seed: 11,
    garage: { slingshot: 6, engine: 0, wheels: 0, rockets: 0, chassis: 0 },
  });
  Engine.launch(upgraded, 0.86);
  assert(upgraded.vz > run.vz, "slingshot upgrade increases launch impulse");

  let sawAir = false;
  let maxAir = 0;
  const flyer = Engine.createRun({ biome: "foothills", seed: 29, garage: Core.emptyGarage() });
  Engine.launch(flyer, 0.86);
  for (let i = 0; i < 60 * 18 && flyer.alive && !flyer.won; i++) {
    Engine.step(flyer, Engine.DT, { targetX: 0, rocket: flyer.fuel > 10, trick: !flyer.onGround });
    if (!flyer.onGround) {
      sawAir = true;
      maxAir = Math.max(maxAir, flyer.airTime);
    }
  }
  assert(sawAir, "car leaves the ground on ramps or crests");
  assert(maxAir > 0.35, "jump airtime is real 3D ballistic time, got " + maxAir);
}

function testLandingAndFlip() {
  const run = Engine.createRun({ biome: "foothills", seed: 47, garage: Core.emptyGarage() });
  Engine.launch(run, 0.86);
  let clean = 0;
  for (let i = 0; i < 60 * 20 && run.alive && !run.won; i++) {
    Engine.step(run, Engine.DT, { targetX: 0, rocket: true, trick: !run.onGround && run.airTime < 0.9 });
    clean = run.cleanLands;
  }
  assert(run.cleanLands + run.flips >= 1 || clean >= 1, "clean landing or flip registered");

  const lander = Engine.createRun({ biome: "lunar", seed: 83, garage: { slingshot: 2, engine: 2, wheels: 4, rockets: 2, chassis: 2 } });
  Engine.launch(lander, 0.86);
  let flipped = false;
  for (let i = 0; i < 60 * 22 && lander.alive && !lander.won; i++) {
    Engine.step(lander, Engine.DT, { targetX: 0, rocket: lander.fuel > 12, trick: !lander.onGround && lander.airTime > 0.2 && lander.airTime < 1.9 });
    if (lander.flips > 0) flipped = true;
  }
  assert(lander.cleanLands >= 1 || flipped, "lunar airtime supports clean landings or flips");
}

function testGaragePhysics() {
  const base = Engine.createRun({ biome: "metro", seed: 5, garage: Core.emptyGarage() });
  const eng = Engine.createRun({ biome: "metro", seed: 5, garage: { slingshot: 0, engine: 8, wheels: 0, rockets: 0, chassis: 0 } });
  const wheels = Engine.createRun({ biome: "metro", seed: 5, garage: { slingshot: 0, engine: 0, wheels: 8, rockets: 0, chassis: 0 } });
  const rockets = Engine.createRun({ biome: "metro", seed: 5, garage: { slingshot: 0, engine: 0, wheels: 0, rockets: 8, chassis: 0 } });
  const chassis = Engine.createRun({ biome: "metro", seed: 5, garage: { slingshot: 0, engine: 0, wheels: 0, rockets: 0, chassis: 8 } });
  assert(Engine.topSpeed(eng) > Engine.topSpeed(base), "engine raises top speed");
  assert(Engine.engineTorque(eng) > Engine.engineTorque(base), "engine raises hill torque");
  assert(Engine.steerGrip(wheels) > Engine.steerGrip(base), "wheels raise grip");
  assert(Engine.rocketForce(rockets) > Engine.rocketForce(base), "rockets raise thrust");
  assert(Engine.maxFuel(rockets.garage) > Engine.maxFuel(base.garage), "rockets raise fuel");
  assert(Engine.maxHull(chassis.garage) > Engine.maxHull(base.garage), "chassis raises hull");
  assert(chassis.hullMax === 180, "chassis level 8 adds 80 hull");
}

function testTiersPaintsChallenges() {
  assert(Core.TIERS.length === 6, "six vehicle tiers");
  assert(Core.tierFromYear(1925) === 0, "start year is Brass Buggy");
  assert(Core.tierFromYear(1955) === 1, "1955 Chrome Cruiser");
  assert(Core.tierFromYear(1985) === 2, "1985 Wedge Turbo");
  assert(Core.tierFromYear(2005) === 3, "2005 Street Tuner");
  assert(Core.tierFromYear(2025) === 4, "2025 Carbon GT");
  assert(Core.tierFromYear(2055) === 5, "2055 Pulse Hypercar");
  assert(Core.tierInfo(5).name === "2055 Pulse Hypercar", "tier name");
  assert(Core.GARAGE_STATS.length === 5, "five garage parts");
  assert(Core.BIOMES.length === 5, "five biomes");

  const save = Core.defaultSave();
  assert(Core.isPaintUnlocked(save, "stock"), "stock paint unlocked");
  assert(!Core.isPaintUnlocked(save, "grove"), "grove locked at start");
  save.clearedBiomes.push("foothills");
  save.unlockedBiome = 1;
  assert(Core.isPaintUnlocked(save, "grove"), "foothills clear unlocks grove paint");
  save.coins = 220;
  assert(Core.unlockPaint(save, "gold"), "gold paint purchasable");
  assert(save.paint === "gold" && save.coins === 0, "gold paint equipped");

  assert(save.challenges.length === 3, "three active challenges");
  Core.applyRunToChallenges(save, {
    sweetLaunch: true,
    cleanLands: 2,
    smashes: 4,
    greenGates: 3,
    rocketUses: 3,
    distance: 300,
    flips: 1,
    maxTier: 2,
    rings: 2,
  });
  const ready = save.challenges.filter(function (c) { return c.complete && !c.claimed; });
  assert(ready.length >= 1, "a short challenge completes from a strong run");
  const before = save.coins;
  const reward = Core.claimChallenge(save, ready[0].id);
  assert(reward > 0 && save.coins === before + reward, "claim pays coins");
  assert(Core.claimChallenge(save, ready[0].id) === 0, "cannot claim twice");
}

function testGarageShop() {
  const save = Core.defaultSave();
  save.coins = 1000;
  const cost0 = Core.garageCost(0);
  assert(Core.buyUpgrade(save, "slingshot"), "buy slingshot");
  assert(save.garage.slingshot === 1, "slingshot level 1");
  assert(save.coins === 1000 - cost0, "coins deducted");
  assert(Core.garageCost(1) > cost0, "costs escalate");
  const delta = Core.garageDelta("chassis", 2);
  assert(/\+20 hull/.test(delta.label), "chassis delta label");
  save.garage.engine = Core.MAX_GARAGE_LEVEL;
  assert(!Core.canBuy(save, "engine"), "max level blocks purchase");
  const rich = Core.defaultSave();
  rich.coins = 500;
  assert(Core.autoSpendGarage(rich) > 0, "auto spend buys upgrades");
}

function testRewards() {
  const storage = Rewards.memoryStorage();
  const day = new Date("2026-12-28T12:00:00");
  let ent = Rewards.load(storage, day);
  assert(Rewards.remainingBoosts(ent) === 1, "1 free boost");
  assert(Rewards.remainingCrates(ent) === 1, "1 free crate");
  assert(Rewards.freeLabel(1) === "(1 Free)", "free label");
  assert(Rewards.consumeBoost(ent), "consume boost");
  assert(!Rewards.consumeBoost(ent), "cannot consume empty boost");
  assert(Rewards.consumeCrate(ent), "consume crate");
  Rewards.save(ent, storage);
  const reloaded = Rewards.load(storage, day);
  assert(Rewards.remainingBoosts(reloaded) === 0, "boost exhaustion persists");
  assert(Rewards.remainingCrates(reloaded) === 0, "crate exhaustion persists");
  const nextDay = Rewards.load(storage, new Date("2026-12-29T08:00:00"));
  assert(Rewards.remainingBoosts(nextDay) === 1, "daily reset restores boost");
  const copy = Rewards.outOfBoostsCopy();
  assert(/Out of Free Boosts/.test(copy.title), "honest out-of-boosts title");
  assert(/Future rewarded ads or upgrades will unlock more/.test(copy.note), "honest future unlock copy");
}

function testPersistenceAndPassive() {
  const storage = Rewards.memoryStorage();
  const save = Core.defaultSave();
  save.coins = 140;
  save.garage.rockets = 3;
  Core.writeSave(save, storage);
  const loaded = Core.loadSave(storage);
  assert(loaded.coins === 140 && loaded.garage.rockets === 3, "garage persists");

  const idle = playRun({ biome: "foothills", seed: 11, garage: Core.emptyGarage(), bot: "idle" });
  const left = playRun({ biome: "canyon", seed: 29, garage: Core.emptyGarage(), bot: "park-left" });
  const right = playRun({ biome: "alpine", seed: 29, garage: Core.emptyGarage(), bot: "park-right" });
  assert(!idle.won, "idle fails foothills");
  assert(!left.won, "park-left fails");
  assert(!right.won, "park-right fails");

  const human = playRun({ biome: "foothills", seed: 11, garage: Core.emptyGarage(), bot: "human-reactive" });
  assert(human.won, "human-reactive clears foothills seed 11");
}

function testGatesAndRockets() {
  const run = Engine.createRun({ biome: "foothills", seed: 11, garage: Core.emptyGarage() });
  Engine.launch(run, 0.86);
  run.objects = [{ type: "green", kind: "years18", label: "+18 YRS", z: run.z + 0.2, x: 0, hit: false }];
  run.z += 0.2;
  Engine.step(run, Engine.DT, { targetX: 0 });
  assert(run.year >= 1943, "+18 YRS raises year, got " + run.year);

  const boost = Engine.createRun({ biome: "foothills", seed: 11, garage: Core.emptyGarage() });
  Engine.launch(boost, 0.86);
  const fuel0 = boost.fuel;
  Engine.step(boost, 0.2, { targetX: 0, rocket: true });
  assert(boost.fuel < fuel0, "rockets spend fuel");
  assert(boost.rocketUses >= 1, "rocket use counted");
}

function main() {
  testTerrainMath();
  testSlingshotAndJump();
  testLandingAndFlip();
  testGaragePhysics();
  testTiersPaintsChallenges();
  testGarageShop();
  testRewards();
  testPersistenceAndPassive();
  testGatesAndRockets();
  console.log("core.test.js PASS");
}

main();
