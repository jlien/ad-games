/* Revline UI, input, garage meta, and run loop. */
(function () {
  "use strict";

  const Core = window.RevlineCore;
  const Engine = window.RevlineEngine;
  const Render = window.RevlineRender;
  const Audio = window.RevlineAudio;
  const Rewards = window.RevlineRewards;

  const canvas = document.getElementById("view");
  const ctx = canvas.getContext("2d");
  const garageCanvas = document.getElementById("garage-car");
  const garageCtx = garageCanvas.getContext("2d");

  const els = {
    hud: document.getElementById("hud"),
    hull: document.getElementById("hull-fill"),
    hullText: document.getElementById("hull-text"),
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
    stages: document.getElementById("stage-grid"),
    boostBtn: document.getElementById("boost-btn"),
    crateBtn: document.getElementById("crate-btn"),
    resultTitle: document.getElementById("result-title"),
    resultBody: document.getElementById("result-body"),
    resultPay: document.getElementById("result-pay"),
  };

  let save = Core.loadSave();
  let entitlement = Rewards.load();
  let run = null;
  let mode = "garage";
  let targetX = 1.5;
  let keys = { left: false, right: false };
  let pointer = null;
  let lastTs = 0;
  let particles = [];
  let pendingBoost = false;
  let lastEvent = 0;
  let frameTimes = [];
  let previewTier = 0;

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = w + "px";
    canvas.style.height = h + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    garageCanvas.width = Math.round(garageCanvas.clientWidth * dpr) || 280;
    garageCanvas.height = Math.round(garageCanvas.clientHeight * dpr) || 140;
    garageCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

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
    previewTier = Math.min(5, Math.floor(((save.wins | 0) + (save.garage.speed | 0)) / 4));
    Render.drawGarageCar(garageCtx, garageCanvas.clientWidth || 280, garageCanvas.clientHeight || 140, previewTier);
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
          "<p>" + stat.blurb + " " + delta.label + (maxed ? "" : " → " + delta.next) + "</p>" +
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

    els.stages.innerHTML = "";
    for (let i = 1; i <= Core.CAMPAIGN_STAGES; i++) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = String(i);
      btn.disabled = i > save.unlockedStage;
      btn.dataset.stage = String(i);
      if (i === save.unlockedStage) btn.classList.add("current");
      els.stages.appendChild(btn);
    }

    const boosts = Rewards.remainingBoosts(entitlement);
    const crates = Rewards.remainingCrates(entitlement);
    els.boostBtn.textContent = pendingBoost ? "2× armed for next win" : "2× Run Payout " + Rewards.freeLabel(boosts);
    els.crateBtn.textContent = "Garage Bonus Crate " + Rewards.freeLabel(crates);
    document.getElementById("endless-btn").disabled = save.unlockedStage < 3 && !save.campaignCleared;
  }

  function openSheet(copy) {
    els.sheetTitle.textContent = copy.title;
    els.sheetBody.textContent = copy.body;
    els.sheetNote.textContent = copy.note;
    show(els.sheet, true);
  }

  function startRun(opts) {
    Audio.unlock();
    run = Engine.createRun({
      stage: opts.stage || 1,
      seed: opts.seed || ((Date.now() ^ (Math.random() * 1e9)) >>> 0),
      garage: save.garage,
      endless: !!opts.endless,
      wave: opts.wave || 1,
    });
    targetX = 1.5;
    particles = [];
    lastEvent = 0;
    setMode("play");
    updateHud();
  }

  function updateHud() {
    if (!run) return;
    const pct = Math.max(0, Math.round((run.hull / run.hullMax) * 100));
    els.hull.style.width = pct + "%";
    els.hullText.textContent = Math.max(0, run.hull) + " / " + run.hullMax;
    els.tier.textContent = Core.tierInfo(run.tier).name;
    els.year.textContent = String(run.year);
    els.coins.textContent = String(run.coins);
    els.stage.textContent = run.endless ? "Endless · Wave " + run.wave : "Stage " + run.stage + " / 20";
  }

  function burst(color) {
    const m = Render.roadMetrics(window.innerWidth, window.innerHeight);
    const x = Render.worldX(m, run.x);
    for (let i = 0; i < 18; i++) {
      particles.push({
        x: x,
        y: m.playerY,
        vx: (Math.random() - 0.5) * 180,
        vy: (Math.random() - 0.5) * 180,
        r: 2 + Math.random() * 3,
        life: 1,
        color: color,
      });
    }
  }

  function handleEvents() {
    if (!run) return;
    for (let i = lastEvent; i < run.events.length; i++) {
      const ev = run.events[i];
      if (ev.type === "gate") Audio.gate(ev.good);
      else if (ev.type === "evolve") { Audio.evolve(); burst("#5eead4"); }
      else if (ev.type === "downgrade") { Audio.gate(false); burst("#fb7185"); }
      else if (ev.type === "coin") Audio.coin();
      else if (ev.type === "smash") Audio.smash();
      else if (ev.type === "crash") { Audio.crash(); burst("#f97316"); }
      else if (ev.type === "nitro") Audio.nitro();
      else if (ev.type === "win") Audio.win();
      else if (ev.type === "fail") Audio.fail();
    }
    lastEvent = run.events.length;
  }

  function finishRun() {
    const won = !!run.won;
    let payout = won ? run.payout : Math.round(run.coins * 0.35);
    if (won && pendingBoost) payout *= 2;
    const result = {
      won: won,
      payout: payout,
      stage: run.stage,
      endless: run.endless,
      wave: run.wave,
      maxTier: run.maxTier,
      greenGates: run.greenGates,
      coins: payout,
      smashes: run.smashes,
      nitros: run.nitros,
    };
    Core.applyStageResult(save, result);
    persist();
    els.resultTitle.textContent = won ? (run.endless ? "Wave Clear" : "Stage Clear") : "Hull Breach";
    els.resultBody.textContent = Core.tierInfo(run.tier).name + " · " + run.year + " · ×" + (run.finishMult || 1);
    els.resultPay.textContent = (won ? "+" : "") + payout + " coins" + (won && pendingBoost ? " · 2× boost" : "");
    pendingBoost = false;
    setMode("results");
    Audio.setEngine(run.tier, 0, false);
  }

  function inputState() {
    let x = targetX;
    if (keys.left) x -= 0.08;
    if (keys.right) x += 0.08;
    if (keys.left || keys.right) targetX = Core.clamp(x, Engine.ROAD_MIN, Engine.ROAD_MAX);
    return { targetX: targetX };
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
      Audio.setEngine(run.tier, Engine.cruiseSpeed(run), run.phase === "run" || run.phase === "bonus");
      if (run.phase === "won") {
        if (run.endless) {
          Core.applyRunToChallenges(save, {
            maxTier: run.maxTier,
            greenGates: run.greenGates,
            coins: run.coins,
            smashes: run.smashes,
            nitros: run.nitros,
          });
          save.endlessBest = Math.max(save.endlessBest | 0, run.wave);
          persist();
          Engine.nextWave(run);
          lastEvent = run.events.length;
        } else {
          finishRun();
        }
      } else if (run.phase === "fail") {
        finishRun();
      }
    }

    particles.forEach(function (p) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt * 1.8;
    });
    particles = particles.filter(function (p) { return p.life > 0; });

    if (mode === "play" && run) {
      Render.drawWorld(ctx, window.innerWidth, window.innerHeight, run, particles);
    } else {
      ctx.fillStyle = "#0b0d12";
      ctx.fillRect(0, 0, window.innerWidth, window.innerHeight);
    }

    const cost = performance.now() - t0;
    frameTimes.push(cost);
    if (frameTimes.length > 90) frameTimes.shift();
    requestAnimationFrame(tick);
  }

  function pointerToX(clientX) {
    const m = Render.roadMetrics(window.innerWidth, window.innerHeight);
    const nx = ((clientX - m.left) / m.width) * 3;
    return Core.clamp(nx, Engine.ROAD_MIN, Engine.ROAD_MAX);
  }

  function onPointer(ev) {
    Audio.unlock();
    if (mode !== "play") return;
    pointer = ev.pointerId;
    targetX = pointerToX(ev.clientX);
  }

  canvas.addEventListener("pointerdown", function (ev) {
    canvas.setPointerCapture(ev.pointerId);
    onPointer(ev);
  });
  canvas.addEventListener("pointermove", function (ev) {
    if (pointer !== ev.pointerId || mode !== "play") return;
    targetX = pointerToX(ev.clientX);
  });
  canvas.addEventListener("pointerup", function (ev) {
    if (pointer === ev.pointerId) pointer = null;
  });
  canvas.addEventListener("pointercancel", function () { pointer = null; });

  window.addEventListener("keydown", function (ev) {
    if (ev.key === "ArrowLeft" || ev.key === "a" || ev.key === "A") keys.left = true;
    if (ev.key === "ArrowRight" || ev.key === "d" || ev.key === "D") keys.right = true;
  });
  window.addEventListener("keyup", function (ev) {
    if (ev.key === "ArrowLeft" || ev.key === "a" || ev.key === "A") keys.left = false;
    if (ev.key === "ArrowRight" || ev.key === "d" || ev.key === "D") keys.right = false;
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

  els.stages.addEventListener("click", function (ev) {
    const btn = ev.target.closest("[data-stage]");
    if (!btn || btn.disabled) return;
    startRun({ stage: +btn.dataset.stage });
  });

  document.getElementById("endless-btn").addEventListener("click", function () {
    startRun({ stage: 1, endless: true, wave: 1 });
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
    els.boostBtn.textContent = "2× armed for next win";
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
    startRun({ stage: run.stage, endless: run.endless, wave: 1, seed: run.seed });
  });

  window.RevlineApp = {
    getSave: function () { return save; },
    getRun: function () { return run; },
    getMode: function () { return mode; },
    getEntitlement: function () { return entitlement; },
    startStage: function (stage, seed) { startRun({ stage: stage, seed: seed }); },
    setTargetX: function (x) { targetX = x; },
    unlockAudio: function () { return Audio.unlock(); },
    audioState: function () { return Audio.state(); },
    frameCost: function () {
      if (!frameTimes.length) return 0;
      const sum = frameTimes.reduce(function (a, b) { return a + b; }, 0);
      return sum / frameTimes.length;
    },
    renderGarage: renderGarage,
    grantChallengeProgress: function (stats) {
      Core.applyRunToChallenges(save, stats);
      persist();
      renderGarage();
    },
  };

  window.addEventListener("resize", resize);
  resize();
  setMode("garage");
  requestAnimationFrame(tick);

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(function () {});
  }
})();
