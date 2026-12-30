/* Vials UI: tap-to-pour, animation, audio, campaign/daily/endless, hints. */
(function () {
  "use strict";

  const Core = window.VialsCore;
  const Solver = window.VialsSolver;
  const Hints = window.VialsHints;
  const Boosts = window.VialsBoosts;
  const Stats = window.VialsStats;
  const Levels = window.VialsLevels;
  const Rng = window.VialsRng;

  const SAVE_KEY = "vials-save-v1";
  const MUTE_KEY = "vials-mute-v1";
  const PROGRESS_KEY = "vials-progress-v1";

  const homeView = document.getElementById("view-home");
  const selectView = document.getElementById("view-select");
  const playView = document.getElementById("view-play");
  const boardEl = document.getElementById("board");
  const wrapEl = document.getElementById("board-wrap");
  const canvas = document.getElementById("pour-canvas");
  const ctx = canvas.getContext("2d");
  const statusEl = document.getElementById("status");
  const movesEl = document.getElementById("moves");
  const timerEl = document.getElementById("timer");
  const levelLabel = document.getElementById("level-label");
  const hintBtn = document.getElementById("hint");
  const boostBtn = document.getElementById("boost");
  const muteBtn = document.getElementById("mute");
  const levelGrid = document.getElementById("level-grid");
  const clearedCount = document.getElementById("cleared-count");

  const winModal = document.getElementById("win-modal");
  const stuckModal = document.getElementById("stuck-modal");
  const hintsModal = document.getElementById("hints-modal");
  const boostsModal = document.getElementById("boosts-modal");
  const statsModal = document.getElementById("stats-modal");
  const helpModal = document.getElementById("help-modal");
  const modalEls = [winModal, stuckModal, hintsModal, boostsModal, statsModal, helpModal];

  let stats = Stats.refreshDailyStreak(Stats.load(), Rng.localDateKey());
  let progress = loadProgress();
  let game = null;
  let level = null;
  let view = "home";
  let muted = localStorage.getItem(MUTE_KEY) === "1";
  let audioCtx = null;
  let busy = false;
  let tickTimer = null;
  let lastStamp = 0;
  let endlessRound = 1;
  let frameSamples = [];

  function loadProgress() {
    try {
      return JSON.parse(localStorage.getItem(PROGRESS_KEY) || "null") || { unlocked: 1, endlessRound: 1 };
    } catch (e) {
      return { unlocked: 1, endlessRound: 1 };
    }
  }

  function saveProgress() {
    try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress)); } catch (e) {}
  }

  function saveGame() {
    if (!game || !level) return;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        view: view,
        level: level,
        game: Core.serialize(game),
        endlessRound: endlessRound,
      }));
    } catch (e) {}
  }

  function loadGame() {
    try { return JSON.parse(localStorage.getItem(SAVE_KEY) || "null"); } catch (e) { return null; }
  }

  function formatTime(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return m + ":" + String(r).padStart(2, "0");
  }

  function unlockAudio() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!audioCtx) audioCtx = new AC();
    if (audioCtx.state === "suspended") audioCtx.resume().catch(function () {});
    if (audioCtx.state !== "running") {
      const buf = audioCtx.createBuffer(1, 1, 22050);
      const src = audioCtx.createBufferSource();
      src.buffer = buf;
      src.connect(audioCtx.destination);
      src.start(0);
    }
  }

  function tone(freq, dur, type, gain) {
    if (muted || !audioCtx) return;
    const t = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = type || "sine";
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(gain || 0.04, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(audioCtx.destination);
    osc.start(t);
    osc.stop(t + dur);
  }

  function sfx(kind) {
    if (kind === "tap") tone(420, 0.05, "triangle", 0.03);
    else if (kind === "pour") {
      tone(280, 0.16, "sine", 0.04);
      setTimeout(function () { tone(340, 0.12, "triangle", 0.03); }, 70);
    } else if (kind === "bad") tone(160, 0.1, "sawtooth", 0.035);
    else if (kind === "complete") {
      tone(660, 0.1, "sine", 0.045);
      setTimeout(function () { tone(880, 0.14, "sine", 0.04); }, 80);
    } else if (kind === "win") {
      tone(523, 0.12, "sine", 0.05);
      setTimeout(function () { tone(659, 0.12, "sine", 0.05); }, 110);
      setTimeout(function () { tone(784, 0.2, "sine", 0.05); }, 220);
    } else if (kind === "hint") tone(740, 0.1, "triangle", 0.04);
  }

  function showView(name) {
    view = name;
    homeView.classList.toggle("hidden", name !== "home");
    selectView.classList.toggle("hidden", name !== "select");
    playView.classList.toggle("hidden", name !== "play");
  }

  function hideModal(el) { if (el) el.classList.add("hidden"); syncClock(); }
  function showModal(el) {
    modalEls.forEach(function (m) { if (m !== el) m.classList.add("hidden"); });
    el.classList.remove("hidden");
    syncClock();
  }
  function anyModalOpen() {
    return modalEls.some(function (el) { return el && !el.classList.contains("hidden"); });
  }

  function accumulateClock() {
    if (!game || !tickTimer) return;
    const now = Date.now();
    game.elapsedMs += now - lastStamp;
    lastStamp = now;
    timerEl.textContent = formatTime(game.elapsedMs);
  }
  function shouldClockRun() {
    return !!(game && !game.won && view === "play" && document.visibilityState !== "hidden" && !anyModalOpen());
  }
  function startClock() {
    if (tickTimer) return;
    lastStamp = Date.now();
    tickTimer = setInterval(function () { if (shouldClockRun()) accumulateClock(); }, 250);
  }
  function stopClock() {
    if (tickTimer) { accumulateClock(); clearInterval(tickTimer); }
    tickTimer = null;
  }
  function syncClock() {
    if (shouldClockRun()) startClock();
    else stopClock();
  }

  function colorInfo(id) {
    return Core.COLORS[id] || { fill: "#64748b", glow: "#cbd5e1", name: "Unknown", pattern: "dots" };
  }

  function layerStyle(color) {
    const c = colorInfo(color);
    let extra = "";
    if (c.pattern === "stripes") extra = "repeating-linear-gradient(90deg, #ffffff22 0 4px, transparent 4px 9px),";
    if (c.pattern === "dots") extra = "radial-gradient(#ffffff33 1.2px, transparent 1.3px) 0 0 / 8px 8px,";
    if (c.pattern === "checks") extra = "linear-gradient(45deg, #ffffff18 25%, transparent 25% 75%, #ffffff18 75%),";
    if (c.pattern === "diamonds") extra = "linear-gradient(135deg, #ffffff22 25%, transparent 25%),";
    if (c.pattern === "waves") extra = "repeating-linear-gradient(180deg, #ffffff18 0 3px, transparent 3px 8px),";
    return extra + "linear-gradient(180deg, " + c.glow + ", " + c.fill + ")";
  }

  function renderBoard() {
    if (!game) return;
    const n = game.vials.length;
    boardEl.className = "board" + (n >= 10 ? " cols-5" : "");
    boardEl.innerHTML = "";
    game.vials.forEach(function (vial, i) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "vial";
      btn.dataset.i = String(i);
      btn.setAttribute("aria-label", "Vial " + (i + 1));
      if (game.selected === i) btn.classList.add("selected");
      if (Core.isComplete(vial)) btn.classList.add("complete");
      if (game.hintMove && game.hintMove.from === i) btn.classList.add("hint-from");
      if (game.hintMove && game.hintMove.to === i) btn.classList.add("hint-to");
      const tube = document.createElement("div");
      tube.className = "tube";
      const lip = document.createElement("div");
      lip.className = "lip";
      const glass = document.createElement("div");
      glass.className = "glass";
      const layers = document.createElement("div");
      layers.className = "layers";
      for (let s = 0; s < Core.CAPACITY; s++) {
        const layer = document.createElement("div");
        layer.className = "layer";
        if (s < vial.layers.length) {
          if (vial.hidden[s]) layer.classList.add("hidden-layer");
          else layer.style.background = layerStyle(vial.layers[s]);
        }
        layers.appendChild(layer);
      }
      glass.appendChild(layers);
      tube.appendChild(lip);
      tube.appendChild(glass);
      if (Core.isSealed(vial, game.vials)) {
        const cork = document.createElement("div");
        cork.className = "cork";
        cork.textContent = "Cork " + vial.corkNeed;
        tube.appendChild(cork);
      } else if (Core.isComplete(vial)) {
        const cork = document.createElement("div");
        cork.className = "cork";
        cork.textContent = "Set";
        tube.appendChild(cork);
      }
      if (vial.lockColor) {
        const lock = document.createElement("div");
        lock.className = "lock";
        lock.textContent = colorInfo(vial.lockColor).name;
        lock.style.color = colorInfo(vial.lockColor).glow;
        tube.appendChild(lock);
      }
      btn.appendChild(tube);
      boardEl.appendChild(btn);
    });
    resizeCanvas();
  }

  function resizeCanvas() {
    const rect = wrapEl.getBoundingClientRect();
    canvas.width = Math.max(1, Math.floor(rect.width * devicePixelRatio));
    canvas.height = Math.max(1, Math.floor(rect.height * devicePixelRatio));
    canvas.style.width = rect.width + "px";
    canvas.style.height = rect.height + "px";
    ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  }

  function renderHud() {
    if (!game) return;
    movesEl.textContent = String(game.moves);
    timerEl.textContent = formatTime(game.elapsedMs);
    hintBtn.textContent = "Hint (" + Hints.remaining(game) + ")";
    boostBtn.textContent = "+1 Vial (" + Boosts.remaining(game) + ")";
    muteBtn.textContent = muted ? "✕" : "♪";
    const band = (level && level.band) || "";
    levelLabel.textContent = game.mode === "daily" ? "Daily" : game.mode === "endless" ? ("E" + endlessRound) : String(game.levelId);
    levelLabel.className = band === "hard" ? "band-hard" : band === "super" ? "band-super" : "";
  }

  function render() {
    renderBoard();
    renderHud();
    saveGame();
  }

  function vialEl(i) {
    return boardEl.querySelector('.vial[data-i="' + i + '"]');
  }

  function animatePour(from, to, color, done) {
    const a = vialEl(from);
    const b = vialEl(to);
    if (!a || !b) { done(); return; }
    const wrap = wrapEl.getBoundingClientRect();
    const ar = a.getBoundingClientRect();
    const br = b.getBoundingClientRect();
    const dir = br.left + br.width / 2 >= ar.left + ar.width / 2 ? 1 : -1;
    const tube = a.querySelector(".tube") || a;
    tube.style.transition = "transform 0.18s ease";
    tube.style.transform = "translate(" + (dir * 10) + "px, -16px) rotate(" + (dir * 58) + "deg)";
    const start = performance.now();
    const duration = 520;
    const fill = colorInfo(color).fill;
    frameSamples = [];
    let last = start;
    function frame(now) {
      frameSamples.push(now - last);
      last = now;
      const t = Math.min(1, (now - start) / duration);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const x1 = ar.left - wrap.left + ar.width / 2 + dir * 16;
      const y1 = ar.top - wrap.top + 18;
      const x2 = br.left - wrap.left + br.width / 2;
      const y2 = br.top - wrap.top + 16;
      const cx = (x1 + x2) / 2;
      const cy = Math.min(y1, y2) - 28;
      ctx.strokeStyle = fill;
      ctx.lineWidth = 6;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo(cx, cy, x1 + (x2 - x1) * t, y1 + (y2 - y1) * t);
      ctx.stroke();
      if (t < 1) requestAnimationFrame(frame);
      else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        tube.style.transform = "";
        done();
      }
    }
    requestAnimationFrame(frame);
  }

  function afterMove(result) {
    render();
    if (result && result.completedNow && result.completedNow.length) {
      sfx("complete");
      result.completedNow.forEach(function (i) {
        const el = vialEl(i);
        if (!el) return;
        const spark = document.createElement("div");
        spark.className = "spark";
        el.appendChild(spark);
      });
    }
    if (game.won) {
      stopClock();
      sfx("win");
      finishWin();
      return;
    }
    if (!Core.hasAnyMove(game.vials)) {
      statusEl.textContent = "No moves left.";
      showModal(stuckModal);
    } else {
      statusEl.textContent = "Tap a vial, then tap another to pour.";
    }
    syncClock();
  }

  function finishWin() {
    let note = game.moves + " moves · " + formatTime(game.elapsedMs);
    if (game.mode === "campaign") {
      const result = Stats.recordCampaignWin(stats, game.levelId, game.moves, game.elapsedMs);
      if ((game.levelId | 0) >= progress.unlocked) progress.unlocked = Math.min(Levels.CAMPAIGN_COUNT, (game.levelId | 0) + 1);
      saveProgress();
      if (result.newBestMoves) note += " · new best moves";
    } else if (game.mode === "daily") {
      Stats.recordDailyWin(stats, String(game.levelId), game.moves, game.elapsedMs);
    } else {
      Stats.recordEndlessWin(stats, endlessRound, game.elapsedMs);
      progress.endlessRound = Math.max(progress.endlessRound || 1, endlessRound + 1);
      saveProgress();
    }
    Stats.save(stats);
    game.outcomeRecorded = true;
    document.getElementById("win-stats").textContent = note;
    document.getElementById("win-next").textContent = game.mode === "campaign" && game.levelId < 60 ? "Next level" : "Play again";
    showModal(winModal);
    saveGame();
  }

  function startLevel(nextLevel) {
    level = nextLevel;
    game = Core.createGame(nextLevel);
    busy = false;
    showView("play");
    hideAllModals();
    statusEl.textContent = "Tap a vial, then tap another to pour.";
    render();
    syncClock();
  }

  function hideAllModals() {
    modalEls.forEach(function (m) { m.classList.add("hidden"); });
  }

  function startCampaign(n) {
    startLevel(Levels.getCampaignLevel(n));
  }

  function startDaily() {
    const key = Rng.localDateKey();
    const daily = Levels.generateDaily(key);
    if (!daily) {
      statusEl.textContent = "Daily board is still brewing. Try again.";
      return;
    }
    startLevel(daily);
  }

  function startEndless(round) {
    endlessRound = round || progress.endlessRound || 1;
    const board = Levels.generateEndless(endlessRound, "vials-endless-" + endlessRound);
    if (!board) return;
    startLevel(board);
  }

  function onVial(i) {
    if (!game || game.won || busy || anyModalOpen()) return;
    unlockAudio();
    sfx("tap");
    if (game.selected == null) {
      if (!game.vials[i].layers.length || Core.isSealed(game.vials[i], game.vials) || Core.isComplete(game.vials[i])) {
        sfx("bad");
        return;
      }
      game.selected = i;
      render();
      return;
    }
    if (game.selected === i) {
      game.selected = null;
      render();
      return;
    }
    const from = game.selected;
    if (!Core.canPour(game.vials, from, i)) {
      if (game.vials[i].layers.length && !Core.isSealed(game.vials[i], game.vials) && !Core.isComplete(game.vials[i])) {
        game.selected = i;
        render();
        return;
      }
      sfx("bad");
      game.selected = null;
      render();
      return;
    }
    const color = Core.topColor(game.vials[from]);
    busy = true;
    animatePour(from, i, color, function () {
      const result = Core.pour(game, from, i);
      busy = false;
      sfx("pour");
      afterMove(result);
    });
  }

  function useHint() {
    if (!game || game.won || busy) return;
    unlockAudio();
    if (!Hints.canGrant(game)) {
      const copy = Hints.outOfHintsCopy();
      document.getElementById("hints-copy").textContent = copy.body;
      document.getElementById("hints-note").textContent = copy.note;
      showModal(hintsModal);
      return;
    }
    const move = Solver.nextHint(game.vials, { maxNodes: 120000 });
    if (!move) {
      statusEl.textContent = "No solving pour from here. Try Undo.";
      return;
    }
    Hints.consume(game);
    game.hintsUsed += 1;
    game.hintMove = move;
    game.selected = move.from;
    sfx("hint");
    statusEl.textContent = "Hint: pour vial " + (move.from + 1) + " into vial " + (move.to + 1) + ".";
    render();
  }

  function useBoost() {
    if (!game || game.won || busy) return;
    unlockAudio();
    if (!Boosts.canGrant(game)) {
      const copy = Boosts.outOfBoostsCopy();
      document.getElementById("boosts-copy").textContent = copy.body;
      document.getElementById("boosts-note").textContent = copy.note;
      showModal(boostsModal);
      return;
    }
    Boosts.consume(game);
    game.boostsUsed += 1;
    Core.addEmptyVial(game);
    hideModal(stuckModal);
    sfx("complete");
    statusEl.textContent = "An empty vial was added.";
    render();
    syncClock();
  }

  function renderSelect() {
    levelGrid.innerHTML = "";
    clearedCount.textContent = String(stats.levelsCleared);
    for (let n = 1; n <= Levels.CAMPAIGN_COUNT; n++) {
      const spec = Levels.specFor(n);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "level-btn";
      btn.dataset.n = String(n);
      if (n > progress.unlocked) btn.classList.add("locked");
      if (stats.bestMoves[String(n)]) btn.classList.add("cleared");
      if (spec.band === "hard") btn.classList.add("hard");
      if (spec.band === "super") btn.classList.add("super");
      btn.innerHTML = n + (spec.band === "hard" ? "<small>Hard</small>" : spec.band === "super" ? "<small>Super</small>" : "");
      btn.addEventListener("click", function () {
        unlockAudio();
        if (n > progress.unlocked) return;
        startCampaign(n);
      });
      levelGrid.appendChild(btn);
    }
  }

  function renderStats() {
    const rows = [
      ["Levels cleared", String(stats.levelsCleared)],
      ["Highest level", String(stats.highestLevel)],
      ["Streak", String(stats.currentStreak)],
      ["Best streak", String(stats.bestStreak)],
      ["Daily streak", String(stats.dailyStreak)],
      ["Best daily", String(stats.bestDailyStreak)],
      ["Endless best", String(stats.endlessBest)],
      ["Total wins", String(stats.totalWins)],
    ];
    document.getElementById("stat-grid").innerHTML = rows.map(function (row) {
      return "<div><dt>" + row[0] + "</dt><dd>" + row[1] + "</dd></div>";
    }).join("");
  }

  function boot() {
    const hintCopy = Hints.outOfHintsCopy();
    document.getElementById("hints-copy").textContent = hintCopy.body;
    document.getElementById("hints-note").textContent = hintCopy.note;
    const boostCopy = Boosts.outOfBoostsCopy();
    document.getElementById("boosts-copy").textContent = boostCopy.body;
    document.getElementById("boosts-note").textContent = boostCopy.note;

    document.getElementById("go-campaign").addEventListener("click", function () {
      unlockAudio();
      renderSelect();
      showView("select");
    });
    document.getElementById("go-daily").addEventListener("click", function () { unlockAudio(); startDaily(); });
    document.getElementById("go-endless").addEventListener("click", function () { unlockAudio(); startEndless(); });
    document.getElementById("select-back").addEventListener("click", function () { showView("home"); });
    document.getElementById("play-back").addEventListener("click", function () {
      stopClock();
      if (game && game.mode === "campaign") { renderSelect(); showView("select"); }
      else showView("home");
    });
    document.getElementById("undo").addEventListener("click", function () {
      if (!game || busy) return;
      unlockAudio();
      if (Core.undo(game)) { hideModal(stuckModal); render(); syncClock(); }
    });
    document.getElementById("restart").addEventListener("click", function () {
      if (!level) return;
      unlockAudio();
      startLevel(level);
    });
    hintBtn.addEventListener("click", useHint);
    boostBtn.addEventListener("click", useBoost);
    document.getElementById("stuck-undo").addEventListener("click", function () {
      hideModal(stuckModal);
      if (game && Core.undo(game)) { render(); syncClock(); }
    });
    document.getElementById("stuck-restart").addEventListener("click", function () {
      hideModal(stuckModal);
      if (level) startLevel(level);
    });
    document.getElementById("stuck-boost").addEventListener("click", useBoost);
    document.getElementById("win-home").addEventListener("click", function () {
      hideModal(winModal);
      showView("home");
    });
    document.getElementById("win-next").addEventListener("click", function () {
      hideModal(winModal);
      if (game && game.mode === "campaign" && game.levelId < 60) startCampaign((game.levelId | 0) + 1);
      else if (game && game.mode === "endless") startEndless(endlessRound + 1);
      else if (game && game.mode === "daily") startDaily();
      else showView("home");
    });
    document.getElementById("stats-btn").addEventListener("click", function () { renderStats(); showModal(statsModal); });
    document.getElementById("help-btn").addEventListener("click", function () { showModal(helpModal); });
    document.getElementById("stats-close").addEventListener("click", function () { hideModal(statsModal); });
    document.getElementById("help-close").addEventListener("click", function () { hideModal(helpModal); });
    document.getElementById("hints-close").addEventListener("click", function () { hideModal(hintsModal); });
    document.getElementById("boosts-close").addEventListener("click", function () { hideModal(boostsModal); });
    muteBtn.addEventListener("click", function () {
      muted = !muted;
      localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
      muteBtn.textContent = muted ? "✕" : "♪";
    });

    boardEl.addEventListener("pointerup", function (ev) {
      const btn = ev.target.closest(".vial");
      if (!btn) return;
      onVial(Number(btn.dataset.i));
    });

    document.addEventListener("visibilitychange", syncClock);
    window.addEventListener("resize", resizeCanvas);

    const saved = loadGame();
    if (saved && saved.game && saved.level && !saved.game.won) {
      level = saved.level;
      game = Core.deserialize(saved.game);
      endlessRound = saved.endlessRound || 1;
      showView("play");
      render();
      syncClock();
    } else {
      showView("home");
    }
    muteBtn.textContent = muted ? "✕" : "♪";
  }

  window.VialsApp = {
    getGame: function () { return game; },
    getLevel: function () { return level; },
    getAudioState: function () { return audioCtx ? audioCtx.state : "none"; },
    getFrameSamples: function () { return frameSamples.slice(); },
    startCampaign: startCampaign,
    startDaily: startDaily,
    startEndless: startEndless,
    tapVial: onVial,
    showSelect: function () { renderSelect(); showView("select"); },
    unlockAudio: unlockAudio,
  };

  boot();
})();
