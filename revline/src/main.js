import "./style.css";
import Core from "./core.js";
import Engine from "./engine.js";
import Terrain from "./terrain.js";
import Audio from "./audio.js";
import Rewards from "./rewards.js";
import { createRenderer } from "./render.js";

window.RevlineCore = Core;
window.RevlineEngine = Engine;
window.RevlineTerrain = Terrain;
window.RevlineAudio = Audio;
window.RevlineRewards = Rewards;

const canvas = document.getElementById("view");
const view = createRenderer(canvas);

const els = {
  hud: document.getElementById("hud"),
  hull: document.getElementById("hull-fill"),
  hullText: document.getElementById("hull-text"),
  fuel: document.getElementById("fuel-fill"),
  fuelText: document.getElementById("fuel-text"),
  dist: document.getElementById("dist-text"),
  tier: document.getElementById("tier-name"),
  year: document.getElementById("year-text"),
  coins: document.getElementById("coin-text"),
  stage: document.getElementById("stage-text"),
  garage: document.getElementById("garage"),
  play: document.getElementById("play-layer"),
  results: document.getElementById("results"),
  sheet: document.getElementById("sheet"),
  sheetTitle: document.getElementById("sheet-title"),
  sheetBody: document.getElementById("sheet-body"),
  sheetNote: document.getElementById("sheet-note"),
  mute: document.getElementById("mute"),
  coinBank: document.getElementById("bank-coins"),
  stats: document.getElementById("stat-list"),
  challenges: document.getElementById("challenge-list"),
  biomes: document.getElementById("biome-list"),
  tiers: document.getElementById("tier-list"),
  paints: document.getElementById("paint-list"),
  boostBtn: document.getElementById("boost-btn"),
  crateBtn: document.getElementById("crate-btn"),
  resultTitle: document.getElementById("result-title"),
  resultBody: document.getElementById("result-body"),
  resultPay: document.getElementById("result-pay"),
  gauge: document.getElementById("gauge"),
  gaugeFill: document.getElementById("gauge-fill"),
  sweet: document.getElementById("sweet-mark"),
  hint: document.getElementById("sling-hint"),
  rocket: document.getElementById("rocket-btn"),
};

let save = Core.loadSave();
let entitlement = Rewards.load();
let run = null;
let mode = "garage";
let targetX = 0;
let pull = 0;
let rocketHeld = false;
let trickHeld = false;
let keys = { left: false, right: false, rocket: false, trick: false };
let pointer = null;
let pullStartY = 0;
let lastTs = 0;
let pendingBoost = false;
let lastEvent = 0;
let frameTimes = [];
let endless = false;

function persist() {
  Core.writeSave(save);
  Rewards.save(entitlement);
}

function show(el, on) {
  el.hidden = !on;
}

function setMode(next) {
  mode = next;
  show(els.garage, next === "garage");
  show(els.play, next === "play");
  show(els.hud, next === "play");
  show(els.results, next === "results");
  if (next === "garage") renderGarage();
}

function renderGarage() {
  els.coinBank.textContent = String(save.coins | 0);
  els.stats.innerHTML = Core.GARAGE_STATS.map(function (stat) {
    const level = save.garage[stat.id] | 0;
    const cost = Core.garageCost(level);
    const delta = Core.garageDelta(stat.id, level);
    const pct = Math.round((level / Core.MAX_GARAGE_LEVEL) * 100);
    const maxed = level >= Core.MAX_GARAGE_LEVEL;
    return (
      '<article class="stat">' +
        "<header><strong>" + stat.name + "</strong><span>Lv " + level + "</span></header>" +
        '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
        "<p>" + delta.label + (maxed ? "" : " → " + delta.next) + "</p>" +
        '<button type="button" data-buy="' + stat.id + '"' + (Core.canBuy(save, stat.id) ? "" : " disabled") + ">" +
          (maxed ? "MAX" : "Upgrade · " + cost) +
        "</button>" +
      "</article>"
    );
  }).join("");

  els.challenges.innerHTML = save.challenges.map(function (ch) {
    const pct = Math.min(100, Math.round((ch.progress / ch.target) * 100));
    return (
      '<article class="challenge">' +
        "<strong>" + ch.title + "</strong>" +
        '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
        "<span>" + Math.min(ch.progress, ch.target) + " / " + ch.target + " · " + ch.reward + " coins</span>" +
        '<button type="button" data-claim="' + ch.id + '"' + (ch.complete && !ch.claimed ? "" : " disabled") + ">" +
          (ch.claimed ? "Claimed" : "Claim") +
        "</button>" +
      "</article>"
    );
  }).join("");

  els.biomes.innerHTML = Core.BIOMES.map(function (b) {
    const open = Core.isBiomeUnlocked(save, b.id);
    return '<button class="chip' + (save.selectedBiome === b.id ? " active" : "") + '" type="button" data-biome="' + b.id + '"' + (open ? "" : " disabled") + ">" + b.name + "</button>";
  }).join("");

  els.tiers.innerHTML = Core.TIERS.map(function (t) {
    const open = t.id === 0 || save.bestYear >= t.year || save.wins >= t.id;
    return '<button class="chip' + ((save.selectedTier | 0) === t.id ? " active" : "") + '" type="button" data-tier="' + t.id + '"' + (open ? "" : " disabled") + ">" + t.short + "</button>";
  }).join("");

  els.paints.innerHTML = Core.PAINTS.map(function (p) {
    const open = Core.isPaintUnlocked(save, p.id);
    const label = open ? p.name : (p.unlock === "coins" ? p.name + " · " + p.cost : p.name);
    return '<button class="chip' + (save.paint === p.id ? " active" : "") + '" type="button" data-paint="' + p.id + '"' + (open || p.unlock === "coins" ? "" : " disabled") + ">" + label + "</button>";
  }).join("");

  const boosts = Rewards.remainingBoosts(entitlement);
  const crates = Rewards.remainingCrates(entitlement);
  els.boostBtn.textContent = pendingBoost ? "2× armed for next win" : "2× Run Payout " + Rewards.freeLabel(boosts);
  els.crateBtn.textContent = "Garage Bonus Crate " + Rewards.freeLabel(crates);
}

function openSheet(copy) {
  els.sheetTitle.textContent = copy.title;
  els.sheetBody.textContent = copy.body;
  els.sheetNote.textContent = copy.note;
  show(els.sheet, true);
}

function startRun(opts) {
  Audio.unlock();
  endless = !!opts.endless;
  const biome = opts.biome || save.selectedBiome || "foothills";
  const startYear = Core.TIERS[save.selectedTier | 0].year;
  run = Engine.createRun({
    biome: biome,
    seed: opts.seed || ((Date.now() ^ (Math.random() * 1e9)) >>> 0),
    garage: save.garage,
    endless: endless,
    wave: opts.wave || 1,
    startYear: startYear,
    paint: save.paint,
  });
  targetX = 0;
  pull = 0;
  rocketHeld = false;
  lastEvent = 0;
  view.resetWorld();
  setMode("play");
  updateHud();
}

function updateHud() {
  if (!run) return;
  const pct = Math.max(0, Math.round((run.hull / run.hullMax) * 100));
  els.hull.style.width = pct + "%";
  els.hullText.textContent = Math.max(0, run.hull) + " / " + run.hullMax;
  els.fuel.style.width = Math.max(0, Math.round((run.fuel / run.fuelMax) * 100)) + "%";
  els.fuelText.textContent = "Fuel " + Math.round(run.fuel);
  els.dist.textContent = Math.round(run.distance) + " m";
  els.tier.textContent = Core.tierInfo(run.tier).name;
  els.year.textContent = String(run.year);
  els.coins.textContent = String(run.coins);
  els.stage.textContent = (run.endless ? "Endless · " : "") + Terrain.biomePhys(run.biome).name;
  const aiming = run.phase === "aim";
  els.gauge.hidden = !aiming;
  els.hint.hidden = !aiming;
  els.gaugeFill.style.width = Math.round(run.pull * 100) + "%";
  els.sweet.style.left = "78%";
}

function handleEvents() {
  if (!run) return;
  for (let i = lastEvent; i < run.events.length; i++) {
    const ev = run.events[i];
    if (ev.type === "launch") Audio.slingSnap();
    else if (ev.type === "gate") Audio.gate(true);
    else if (ev.type === "evolve") Audio.evolve();
    else if (ev.type === "coin") Audio.coin();
    else if (ev.type === "smash") Audio.smash();
    else if (ev.type === "crash") Audio.crash();
    else if (ev.type === "jump") Audio.whoosh();
    else if (ev.type === "land") Audio.thud();
    else if (ev.type === "ring") Audio.coin();
    else if (ev.type === "win") Audio.win();
    else if (ev.type === "fail") Audio.fail();
  }
  lastEvent = run.events.length;
}

function finishRun() {
  const won = !!run.won;
  let payout = won ? run.payout : Math.round((run.coins + run.distance * 0.12) * 0.45);
  if (won && pendingBoost) payout *= 2;
  const result = {
    won: won,
    payout: payout,
    biome: run.biome,
    endless: run.endless,
    distance: run.distance,
    year: run.year,
    maxTier: run.maxTier,
    greenGates: run.greenGates,
    coins: payout,
    smashes: run.smashes,
    cleanLands: run.cleanLands,
    rocketUses: run.rocketUses,
    rings: run.rings,
    flips: run.flips,
    sweetLaunch: run.sweetLaunch,
  };
  Core.applyRunResult(save, result);
  persist();
  els.resultTitle.textContent = won ? (run.endless ? "Distance Run" : "Course Clear") : "Run Over";
  els.resultBody.textContent = Core.tierInfo(run.tier).name + " · " + Math.round(run.distance) + " m · " + (run.failReason || "finish");
  els.resultPay.textContent = "+" + payout + " coins" + (won && pendingBoost ? " · 2× boost" : "");
  pendingBoost = false;
  setMode("results");
  Audio.setEngine(run.tier, 0, false);
  Audio.rocket(false);
}

function inputState() {
  let x = targetX;
  if (keys.left) x -= 0.12;
  if (keys.right) x += 0.12;
  if (keys.left || keys.right) targetX = Core.clamp(x, -Terrain.EDGE_X, Terrain.EDGE_X);
  return {
    pull: pull,
    launch: false,
    targetX: targetX,
    rocket: rocketHeld || keys.rocket,
    trick: trickHeld || keys.trick,
  };
}

function tick(ts) {
  const now = ts || performance.now();
  const dt = Math.min(0.033, lastTs ? (now - lastTs) / 1000 : Engine.DT);
  lastTs = now;
  const t0 = performance.now();

  if (mode === "play" && run) {
    Engine.step(run, dt, inputState());
    handleEvents();
    updateHud();
    const racing = run.phase !== "aim";
    Audio.setEngine(run.tier, run.vz, racing);
    Audio.rocket((rocketHeld || keys.rocket) && run.fuel > 0 && racing);
    view.drawPlay(run, dt, (rocketHeld || keys.rocket) && run.fuel > 0);
    if (run.phase === "won" || run.phase === "fail") finishRun();
  } else if (mode === "garage") {
    view.drawGarage(save, dt);
  } else {
    view.drawGarage(save, dt);
  }

  const cost = performance.now() - t0;
  frameTimes.push(cost);
  if (frameTimes.length > 90) frameTimes.shift();
  requestAnimationFrame(tick);
}

function onPointerDown(ev) {
  Audio.unlock();
  if (mode !== "play" || !run) return;
  pointer = ev.pointerId;
  pullStartY = ev.clientY;
  if (run.phase === "aim") {
    pull = 0.08;
    Audio.slingStretch(pull);
  } else {
    targetX = Core.clamp(((ev.clientX / window.innerWidth) - 0.5) * 10, -Terrain.EDGE_X, Terrain.EDGE_X);
  }
}

function onPointerMove(ev) {
  if (pointer !== ev.pointerId || mode !== "play" || !run) return;
  if (run.phase === "aim") {
    pull = Core.clamp((ev.clientY - pullStartY) / 220, 0, 1);
    run.pull = pull;
    Audio.slingStretch(pull);
  } else {
    targetX = Core.clamp(((ev.clientX / window.innerWidth) - 0.5) * 10, -Terrain.EDGE_X, Terrain.EDGE_X);
  }
}

function onPointerUp(ev) {
  if (pointer !== ev.pointerId) return;
  pointer = null;
  if (mode === "play" && run && run.phase === "aim" && pull > 0.12) {
    Engine.step(run, Engine.DT, { pull: pull, launch: true, targetX: 0 });
    handleEvents();
  }
}

canvas.addEventListener("pointerdown", function (ev) {
  canvas.setPointerCapture(ev.pointerId);
  onPointerDown(ev);
});
canvas.addEventListener("pointermove", onPointerMove);
canvas.addEventListener("pointerup", onPointerUp);
canvas.addEventListener("pointercancel", function () { pointer = null; });

els.rocket.addEventListener("pointerdown", function (ev) {
  ev.preventDefault();
  Audio.unlock();
  rocketHeld = true;
});
els.rocket.addEventListener("pointerup", function () { rocketHeld = false; });
els.rocket.addEventListener("pointerleave", function () { rocketHeld = false; });

window.addEventListener("keydown", function (ev) {
  if (ev.key === "ArrowLeft" || ev.key === "a" || ev.key === "A") keys.left = true;
  if (ev.key === "ArrowRight" || ev.key === "d" || ev.key === "D") keys.right = true;
  if (ev.key === " " || ev.key === "Shift") {
    keys.rocket = true;
    ev.preventDefault();
  }
  if (ev.key === "w" || ev.key === "W" || ev.key === "ArrowUp") keys.trick = true;
  if ((ev.key === "Enter" || ev.key === " ") && run && run.phase === "aim" && mode === "play") {
    pull = Math.max(pull, 0.86);
    Engine.step(run, Engine.DT, { pull: pull, launch: true });
  }
});
window.addEventListener("keyup", function (ev) {
  if (ev.key === "ArrowLeft" || ev.key === "a" || ev.key === "A") keys.left = false;
  if (ev.key === "ArrowRight" || ev.key === "d" || ev.key === "D") keys.right = false;
  if (ev.key === " " || ev.key === "Shift") keys.rocket = false;
  if (ev.key === "w" || ev.key === "W" || ev.key === "ArrowUp") keys.trick = false;
});

["touchstart", "pointerdown"].forEach(function (type) {
  window.addEventListener(type, function () { Audio.unlock(); }, { passive: true });
});

els.mute.addEventListener("click", function () {
  const muted = Audio.setMuted(!Audio.isMuted());
  els.mute.textContent = muted ? "Muted" : "Sound";
  els.mute.setAttribute("aria-pressed", muted ? "true" : "false");
});
els.mute.textContent = Audio.isMuted() ? "Muted" : "Sound";

document.getElementById("sheet-close").addEventListener("click", function () {
  show(els.sheet, false);
});

els.stats.addEventListener("click", function (ev) {
  const btn = ev.target.closest("[data-buy]");
  if (!btn) return;
  if (Core.buyUpgrade(save, btn.getAttribute("data-buy"))) {
    persist();
    renderGarage();
  }
});

els.challenges.addEventListener("click", function (ev) {
  const btn = ev.target.closest("[data-claim]");
  if (!btn) return;
  if (Core.claimChallenge(save, btn.getAttribute("data-claim"))) {
    persist();
    renderGarage();
  }
});

els.biomes.addEventListener("click", function (ev) {
  const btn = ev.target.closest("[data-biome]");
  if (!btn || btn.disabled) return;
  save.selectedBiome = btn.getAttribute("data-biome");
  persist();
  renderGarage();
});

els.tiers.addEventListener("click", function (ev) {
  const btn = ev.target.closest("[data-tier]");
  if (!btn || btn.disabled) return;
  save.selectedTier = +btn.getAttribute("data-tier");
  persist();
  renderGarage();
});

els.paints.addEventListener("click", function (ev) {
  const btn = ev.target.closest("[data-paint]");
  if (!btn) return;
  const id = btn.getAttribute("data-paint");
  if (Core.isPaintUnlocked(save, id)) save.paint = id;
  else Core.unlockPaint(save, id);
  persist();
  renderGarage();
});

document.getElementById("launch-btn").addEventListener("click", function () {
  startRun({ biome: save.selectedBiome, endless: false });
});
document.getElementById("endless-btn").addEventListener("click", function () {
  startRun({ biome: save.selectedBiome, endless: true, wave: 1 });
});

els.boostBtn.addEventListener("click", function () {
  entitlement = Rewards.refreshDaily(entitlement);
  if (!Rewards.canGrantBoost(entitlement)) {
    openSheet(Rewards.outOfBoostsCopy());
    return;
  }
  Rewards.consumeBoost(entitlement);
  pendingBoost = true;
  persist();
  renderGarage();
});

els.crateBtn.addEventListener("click", function () {
  entitlement = Rewards.refreshDaily(entitlement);
  if (!Rewards.canGrantCrate(entitlement)) {
    openSheet(Rewards.outOfCratesCopy());
    return;
  }
  Rewards.consumeCrate(entitlement);
  save.coins += Core.cratePayout(save);
  persist();
  renderGarage();
});

document.getElementById("again-btn").addEventListener("click", function () {
  setMode("garage");
});
document.getElementById("retry-btn").addEventListener("click", function () {
  if (!run) return setMode("garage");
  startRun({ biome: run.biome, endless: run.endless, wave: 1, seed: run.seed });
});

window.RevlineApp = {
  getSave: function () { return save; },
  getRun: function () { return run; },
  getMode: function () { return mode; },
  getEntitlement: function () { return entitlement; },
  startRun: function (opts) { startRun(opts || {}); },
  setTargetX: function (x) { targetX = x; },
  setPull: function (v) { pull = v; if (run) run.pull = v; },
  launch: function (v) {
    if (!run) return;
    pull = v == null ? 0.86 : v;
    Engine.step(run, Engine.DT, { pull: pull, launch: true, targetX: targetX });
  },
  setRocket: function (on) { rocketHeld = !!on; },
  unlockAudio: function () { return Audio.unlock(); },
  audioState: function () { return Audio.state(); },
  frameCost: function () {
    if (!frameTimes.length) return 0;
    return frameTimes.reduce(function (a, b) { return a + b; }, 0) / frameTimes.length;
  },
  renderGarage: renderGarage,
  projectCarNdc: function () {
    if (!run) return null;
    const v = view.projectCarNdc(run);
    return v ? { x: v.x, y: v.y, z: v.z } : null;
  },
  getTargetX: function () { return targetX; },
};

window.addEventListener("resize", function () { view.resize(); });
setMode("garage");
requestAnimationFrame(tick);

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(function () {});
}
