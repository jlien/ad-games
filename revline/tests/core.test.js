"use strict";

const Core = require("../js/core.js");
const Engine = require("../js/engine.js");
const Rewards = require("../js/rewards.js");
const { playRun } = require("./sim.js");

function assert(cond, msg) {
  if (!cond) throw new Error(msg || "assertion failed");
}

function testTierEvolution() {
  assert(Core.tierFromYear(1925) === 0, "start year is Brass Buggy");
  assert(Core.tierFromYear(1955) === 1, "1955 is Chrome Cruiser");
  assert(Core.tierFromYear(1985) === 2, "1985 is Wedge Turbo");
  assert(Core.tierFromYear(2005) === 3, "2005 is Street Tuner");
  assert(Core.tierFromYear(2025) === 4, "2025 is Carbon GT");
  assert(Core.tierFromYear(2055) === 5, "2055 is Pulse Hypercar");
  assert(Core.tierInfo(5).name === "2055 Pulse Hypercar", "tier name");

  const run = Engine.createRun({ stage: 1, seed: 11, garage: Core.emptyGarage() });
  assert(run.tier === 0 && run.year === 1925, "fresh run starts in 1925");
  run.year = 1955;
  run.tier = Core.tierFromYear(run.year);
  assert(run.tier === 1, "year gate evolves to Chrome Cruiser");

  const evolved = Engine.createRun({ stage: 1, seed: 11, garage: Core.emptyGarage() });
  evolved.objects = [{ z: 0, lane: 1, x: 1.5, type: "green", kind: "years15", label: "+15 YRS", hit: false }];
  evolved.z = 0;
  Engine.step(evolved, Engine.DT, { targetX: 1.5 });
  assert(evolved.year >= 1940, " +15 YRS raises year, got " + evolved.year);

  const down = Engine.createRun({ stage: 1, seed: 7, garage: Core.emptyGarage() });
  down.year = 1960;
  down.tier = 1;
  down.objects = [{ z: 0.1, lane: 1, x: 1.5, type: "red", kind: "tier-1", label: "-1 TIER", hit: false }];
  down.z = 0;
  Engine.step(down, Engine.DT, { targetX: 1.5 });
  assert(down.tier === 0, " -1 TIER downgrades from Chrome Cruiser, got " + down.tier);

  const rust = Engine.createRun({ stage: 1, seed: 7, garage: Core.emptyGarage() });
  rust.objects = [{ z: 0.1, lane: 1, x: 1.5, type: "red", kind: "rust", label: "RUST -20%", hit: false }];
  rust.z = 0;
  Engine.step(rust, Engine.DT, { targetX: 1.5 });
  assert(rust.hull === 80, "rust cuts 20% hull, got " + rust.hull);
}

function testGarageUpgrades() {
  const save = Core.defaultSave();
  save.coins = 1000;
  const cost0 = Core.garageCost(0);
  assert(cost0 > 0, "first upgrade costs coins");
  assert(Core.canBuy(save, "speed"), "can buy speed");
  assert(Core.buyUpgrade(save, "speed"), "buy speed");
  assert(save.garage.speed === 1, "speed level 1");
  assert(save.coins === 1000 - cost0, "coins deducted");
  const cost1 = Core.garageCost(1);
  assert(cost1 > cost0, "costs escalate");
  const delta = Core.garageDelta("armor", 2);
  assert(/\+20 hull/.test(delta.label), "armor delta label");
  save.garage.speed = Core.MAX_GARAGE_LEVEL;
  assert(!Core.canBuy(save, "speed"), "max level blocks purchase");
  save.coins = 0;
  assert(!Core.buyUpgrade(save, "handling"), "cannot buy without coins");

  const rich = Core.defaultSave();
  rich.coins = 500;
  const bought = Core.autoSpendGarage(rich);
  assert(bought > 0, "auto spend buys upgrades");
  assert(rich.coins < 500, "auto spend spends coins");
}

function testChallenges() {
  const save = Core.defaultSave();
  assert(save.challenges.length === 3, "three active challenges");
  Core.applyRunToChallenges(save, { maxTier: 2, greenGates: 6, coins: 200, smashes: 3, nitros: 4 });
  save.challenges.forEach(function (ch) {
    if (ch.kind === "tier") ch.complete = ch.progress >= ch.target;
  });
  const ready = save.challenges.filter(function (c) { return c.complete && !c.claimed; });
  assert(ready.length >= 1, "at least one challenge completes from a strong run");
  const before = save.coins;
  const reward = Core.claimChallenge(save, ready[0].id);
  assert(reward > 0, "claim pays coins");
  assert(save.coins === before + reward, "claim adds reward");
  assert(Core.claimChallenge(save, ready[0].id) === 0, "cannot claim twice");

  const locked = Core.defaultSave();
  locked.challenges[0].complete = false;
  locked.challenges[0].claimed = false;
  assert(Core.claimChallenge(locked, locked.challenges[0].id) === 0, "incomplete challenge cannot be claimed");
}

function testRewards() {
  const storage = Rewards.memoryStorage();
  const day = new Date("2026-12-28T12:00:00");
  let ent = Rewards.load(storage, day);
  assert(Rewards.remainingBoosts(ent) === 1, "1 free boost");
  assert(Rewards.remainingCrates(ent) === 1, "1 free crate");
  assert(Rewards.freeLabel(1) === "(1 Free)", "free label");
  assert(Rewards.consumeBoost(ent), "consume boost");
  assert(Rewards.remainingBoosts(ent) === 0, "boost exhausted");
  assert(!Rewards.consumeBoost(ent), "cannot consume empty boost");
  assert(Rewards.consumeCrate(ent), "consume crate");
  assert(!Rewards.canGrantCrate(ent), "crate exhausted");
  Rewards.save(ent, storage);

  const reloaded = Rewards.load(storage, day);
  assert(Rewards.remainingBoosts(reloaded) === 0, "boost exhaustion persists");
  assert(Rewards.remainingCrates(reloaded) === 0, "crate exhaustion persists");

  const nextDay = Rewards.load(storage, new Date("2026-12-29T08:00:00"));
  assert(Rewards.remainingBoosts(nextDay) === 1, "daily reset restores boost");
  assert(Rewards.remainingCrates(nextDay) === 1, "daily reset restores crate");

  Rewards.grantBoost(nextDay, 2);
  assert(Rewards.remainingBoosts(nextDay) === 3, "grant hook adds boosts");
  const copy = Rewards.outOfBoostsCopy();
  assert(/Out of Free Boosts/.test(copy.title), "honest out-of-boosts title");
  assert(/Future rewarded ads or upgrades will unlock more/.test(copy.note), "honest future unlock copy");
}

function testEndless() {
  const run = Engine.createRun({ stage: 1, seed: 21, garage: Core.emptyGarage(), endless: true, wave: 1 });
  assert(run.endless && run.wave === 1, "endless starts at wave 1");
  const human = playRun({ stage: 1, seed: 21, garage: Core.emptyGarage(), bot: "human-reactive", endless: true, wave: 1 });
  assert(human.won, "human can clear endless wave 1");
  const year = human.year;
  const hull = human.hull;
  Engine.nextWave(human);
  assert(human.wave === 2, "endless advances to wave 2");
  assert(human.phase === "run", "next wave resumes running");
  assert(human.year === year && human.hull === hull, "endless keeps evolved car state");
  assert(human.z === 0, "next wave resets distance");
  const later = Engine.buildTrack({ stage: 1, seed: 21, endless: true, wave: 6 });
  const early = Engine.buildTrack({ stage: 1, seed: 21, endless: true, wave: 1 });
  assert(later.forcedRows >= early.forcedRows, "later endless waves add rows");
}

function testPassiveFails() {
  const idle = playRun({ stage: 1, seed: 11, garage: Core.emptyGarage(), bot: "idle" });
  const left = playRun({ stage: 4, seed: 29, garage: Core.emptyGarage(), bot: "park-left" });
  const right = playRun({ stage: 4, seed: 29, garage: Core.emptyGarage(), bot: "park-right" });
  assert(!idle.won, "idle fails stage 1");
  assert(!left.won, "park-left fails");
  assert(!right.won, "park-right fails");
}

function main() {
  testTierEvolution();
  testGarageUpgrades();
  testChallenges();
  testRewards();
  testEndless();
  testPassiveFails();
  console.log("core.test.js PASS");
}

main();
