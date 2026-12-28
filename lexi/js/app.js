/* Lexi UI: board, keyboard, modes, stats, audio, persistence, hints. */
(function () {
  "use strict";

  const Core = window.LexiCore;
  const Hints = window.LexiHints;
  const Words = window.LexiWords;
  const Definitions = window.LexiDefinitions;
  const SAVE_KEY = "lexi-save-v1";
  const STATS_KEY = "lexi-stats-v1";
  const PREFS_KEY = "lexi-prefs-v1";
  const HELP_KEY = "lexi-help-v1";
  const RECENT_KEY = "lexi-recent-v1";
  const KEY_ROWS = ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"];

  const boardEl = document.getElementById("board");
  const keyboardEl = document.getElementById("keyboard");
  const statusEl = document.getElementById("status");
  const hintBtn = document.getElementById("hint");
  const hintBanner = document.getElementById("hint-banner");
  const defBanner = document.getElementById("def-banner");
  const defCard = document.getElementById("def-card");
  const toastEl = document.getElementById("toast");
  const hintsModal = document.getElementById("hints-modal");
  const hintsCopy = document.getElementById("hints-copy");
  const hintsNote = document.getElementById("hints-note");
  const muteBtn = document.getElementById("mute");
  const dailyTab = document.getElementById("mode-daily");
  const unlimitedTab = document.getElementById("mode-unlimited");

  let prefs = loadPrefs();
  let stats = Core.refreshDailyStreak(loadStats(), Core.localDateKey());
  let games = { daily: null, unlimited: null };
  let mode = "daily";
  let revealing = false;
  let muted = !!prefs.muted;
  let audioCtx = null;
  let countdownTimer = 0;
  let toastTimer = 0;
  let statsTab = "daily";

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  }

  function saveJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }

  function loadPrefs() {
    const raw = loadJSON(PREFS_KEY, {});
    return {
      hardMode: !!raw.hardMode,
      highContrast: !!raw.highContrast,
      muted: !!raw.muted,
    };
  }

  function savePrefs() {
    prefs.muted = muted;
    saveJSON(PREFS_KEY, prefs);
  }

  function loadStats() {
    return Core.cloneStats(loadJSON(STATS_KEY, Core.emptyStats()));
  }

  function saveStats() {
    saveJSON(STATS_KEY, stats);
  }

  function loadRecent() {
    const raw = loadJSON(RECENT_KEY, []);
    return Array.isArray(raw) ? raw : [];
  }

  function rememberAnswer(word) {
    const recent = loadRecent().filter(function (w) { return w !== word; });
    recent.push(word);
    saveJSON(RECENT_KEY, recent.slice(-40));
  }

  function persist() {
    saveJSON(SAVE_KEY, {
      daily: games.daily ? Core.serializeGame(games.daily) : null,
      unlimited: games.unlimited ? Core.serializeGame(games.unlimited) : null,
      mode: mode,
    });
  }

  function currentGame() {
    return games[mode];
  }

  function unlockAudio() {
    if (muted) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!audioCtx) audioCtx = new AC();
    if (audioCtx.state === "suspended") audioCtx.resume().catch(function () {});
  }

  function beep(freq, dur, type, gain) {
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
    if (kind === "tap") beep(420, 0.04, "triangle", 0.03);
    else if (kind === "bad") { beep(160, 0.12, "sawtooth", 0.04); }
    else if (kind === "flip") beep(520, 0.05, "sine", 0.025);
    else if (kind === "win") {
      beep(523, 0.12, "sine", 0.05);
      setTimeout(function () { beep(659, 0.12, "sine", 0.05); }, 90);
      setTimeout(function () { beep(784, 0.18, "sine", 0.05); }, 180);
    } else if (kind === "lose") {
      beep(300, 0.16, "triangle", 0.04);
      setTimeout(function () { beep(220, 0.2, "triangle", 0.04); }, 120);
    }
  }

  function applyChrome() {
    document.documentElement.classList.toggle("contrast", !!prefs.highContrast);
    muteBtn.textContent = muted ? "🔇" : "♪";
    muteBtn.setAttribute("aria-label", muted ? "Unmute sound" : "Mute sound");
    document.getElementById("hard-toggle").classList.toggle("on", !!prefs.hardMode);
    document.getElementById("hard-toggle").setAttribute("aria-pressed", prefs.hardMode ? "true" : "false");
    document.getElementById("contrast-toggle").classList.toggle("on", !!prefs.highContrast);
    document.getElementById("contrast-toggle").setAttribute("aria-pressed", prefs.highContrast ? "true" : "false");
    dailyTab.classList.toggle("active", mode === "daily");
    unlimitedTab.classList.toggle("active", mode === "unlimited");
    dailyTab.setAttribute("aria-selected", mode === "daily" ? "true" : "false");
    unlimitedTab.setAttribute("aria-selected", mode === "unlimited" ? "true" : "false");
  }

  function ensureDaily() {
    const today = Core.localDateKey();
    const saved = games.daily;
    if (saved && saved.dateKey === today && saved.answer === Core.dailyWord(today, Words.ANSWERS)) {
      return;
    }
    games.daily = Core.createGame({
      mode: "daily",
      dateKey: today,
      number: Core.dailyNumber(today),
      answer: Core.dailyWord(today, Words.ANSWERS),
      hardMode: prefs.hardMode,
    });
  }

  function startUnlimited(forceNew) {
    const saved = games.unlimited;
    if (!forceNew && saved && saved.answer) return;
    const answer = Core.pickUnlimitedWord(Words.ANSWERS, loadRecent());
    rememberAnswer(answer);
    games.unlimited = Core.createGame({
      mode: "unlimited",
      dateKey: Core.localDateKey(),
      number: 0,
      answer: answer,
      hardMode: prefs.hardMode,
    });
  }

  function restore() {
    const raw = loadJSON(SAVE_KEY, null);
    if (raw) {
      games.daily = Core.deserializeGame(raw.daily);
      games.unlimited = Core.deserializeGame(raw.unlimited);
      if (raw.mode === "unlimited") mode = "unlimited";
    }
    ensureDaily();
    startUnlimited(false);
    if (games.daily) games.daily.hardMode = prefs.hardMode;
    if (games.unlimited) games.unlimited.hardMode = prefs.hardMode;
  }

  function setStatus(text, kind) {
    statusEl.textContent = text || "";
    statusEl.className = "status" + (kind ? " " + kind : "");
  }

  function renderHintHud() {
    const game = currentGame();
    const left = Hints.remaining(game);
    hintBtn.textContent = "Hint (" + left + ")";
    const over = !game || game.status !== "playing";
    hintBtn.disabled = over;
    hintBtn.setAttribute("aria-disabled", over ? "true" : "false");
    hintBtn.setAttribute("aria-label", over ? "Hints unavailable" : "Hint, " + left + " remaining");
  }

  function renderHintBanner() {
    const game = currentGame();
    const hints = game && game.status === "playing" ? Core.cloneHints(game.hints) : [];
    if (!hints.length) {
      hintBanner.textContent = "";
      hintBanner.classList.add("hidden");
      return;
    }
    hintBanner.textContent = hints.map(function (hint) {
      return "Hint: Position " + (hint.pos + 1) + " is " + hint.letter;
    }).join(" · ");
    hintBanner.classList.remove("hidden");
  }

  function finishedDefinition(game) {
    if (!Definitions || typeof Definitions.forFinishedGame !== "function") return null;
    return Definitions.forFinishedGame(game);
  }

  function fillDefinition(target, entry, compact) {
    if (!target) return;
    if (!entry) {
      target.classList.add("hidden");
      if (compact) target.innerHTML = "";
      return;
    }
    target.classList.remove("hidden");
    if (compact) {
      target.innerHTML = "";
      const word = document.createElement("span");
      word.className = "def-word";
      word.textContent = entry.word;
      const pos = document.createElement("span");
      pos.className = "def-pos";
      pos.textContent = entry.pos;
      const text = document.createElement("span");
      text.className = "def-text";
      text.textContent = entry.def;
      target.appendChild(word);
      target.appendChild(pos);
      target.appendChild(text);
      target.setAttribute("aria-label", entry.word + ", " + entry.pos + ". " + entry.def);
    } else {
      document.getElementById("def-kicker").textContent = "Definition";
      document.getElementById("def-word").textContent = entry.word;
      document.getElementById("def-pos").textContent = entry.pos;
      document.getElementById("def-text").textContent = entry.def;
    }
  }

  function renderDefinitionBanner() {
    const game = currentGame();
    const entry = finishedDefinition(game);
    fillDefinition(defBanner, entry, true);
  }

  function renderDefinitionCard() {
    const game = currentGame();
    const entry = finishedDefinition(game);
    fillDefinition(defCard, entry, false);
  }

  function showToast(text) {
    toastEl.textContent = text || "";
    toastEl.classList.remove("hidden");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.classList.add("hidden");
    }, 1800);
  }

  function renderBoard() {
    const game = currentGame();
    boardEl.innerHTML = "";
    for (let r = 0; r < Core.MAX_GUESSES; r++) {
      const row = document.createElement("div");
      row.className = "row";
      row.dataset.row = String(r);
      const done = game.history[r];
      const typing = r === game.history.length ? game.current : "";
      const active = r === game.history.length && game.status === "playing";
      for (let c = 0; c < Core.WORD_LEN; c++) {
        const tile = document.createElement("div");
        tile.className = "tile";
        tile.dataset.col = String(c);
        if (done) {
          tile.textContent = done.guess[c];
          tile.classList.add(done.marks[c]);
        } else if (typing[c]) {
          tile.textContent = typing[c];
          tile.classList.add("filled");
        } else if (active) {
          const hinted = Core.hintAt(game, c);
          if (hinted) {
            tile.textContent = hinted.letter;
            tile.classList.add("hinted");
            tile.setAttribute("aria-label", "Hinted letter " + hinted.letter);
          }
        }
        row.appendChild(tile);
      }
      boardEl.appendChild(row);
    }
  }

  function renderKeyboard() {
    const game = currentGame();
    const marks = Core.keyboardMarks(game.history, game.hints);
    keyboardEl.innerHTML = "";
    KEY_ROWS.forEach(function (letters, idx) {
      const row = document.createElement("div");
      row.className = "kb-row";
      if (idx === 2) {
        row.appendChild(makeKey("Enter", "ENTER", true));
      }
      letters.split("").forEach(function (ch) {
        const btn = makeKey(ch, ch, false);
        if (marks[ch]) btn.classList.add(marks[ch]);
        row.appendChild(btn);
      });
      if (idx === 2) {
        row.appendChild(makeKey("⌫", "BACK", true));
      }
      keyboardEl.appendChild(row);
    });
  }

  function makeKey(label, value, wide) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "key" + (wide ? " wide" : "");
    btn.textContent = label;
    btn.dataset.key = value;
    btn.addEventListener("click", function (e) {
      e.preventDefault();
      unlockAudio();
      onKey(value);
    });
    return btn;
  }

  function renderStatus() {
    const game = currentGame();
    if (revealing) return;
    if (game.status === "won") {
      setStatus(mode === "daily" ? "Solved. Next word at midnight." : "Solved. Tap Unlimited for a new word.", "ok");
    } else if (game.status === "lost") {
      setStatus("The word was " + game.answer, "alert");
    } else if (game.message) {
      setStatus(game.message, "alert");
    } else if (mode === "daily") {
      setStatus("Daily #" + game.number + " · " + game.history.length + "/6");
    } else {
      setStatus("Unlimited · guess " + (game.history.length + 1) + " of 6");
    }
  }

  function render() {
    applyChrome();
    renderHintHud();
    renderHintBanner();
    renderDefinitionBanner();
    renderBoard();
    renderKeyboard();
    renderStatus();
  }

  function shakeRow() {
    const row = boardEl.querySelector('.row[data-row="' + currentGame().history.length + '"]');
    if (!row) return;
    row.classList.remove("shake");
    void row.offsetWidth;
    row.classList.add("shake");
  }

  function revealRow(rowIndex, marks, done) {
    const row = boardEl.querySelector('.row[data-row="' + rowIndex + '"]');
    if (!row) { done(); return; }
    const tiles = row.querySelectorAll(".tile");
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    tiles.forEach(function (tile, i) {
      const delay = reduce ? 0 : i * 280;
      setTimeout(function () {
        tile.classList.add("flip");
        setTimeout(function () {
          tile.classList.remove("filled");
          tile.classList.add(marks[i]);
          sfx("flip");
        }, reduce ? 0 : 250);
      }, delay);
    });
    setTimeout(done, reduce ? 20 : 280 * 4 + 520);
  }

  function finishRound(game) {
    stats = Core.recordResult(stats, {
      mode: game.mode,
      won: game.status === "won",
      guesses: game.history.length,
      dateKey: game.dateKey,
    });
    saveStats();
    persist();
    if (game.status === "won") {
      const row = boardEl.querySelector('.row[data-row="' + (game.history.length - 1) + '"]');
      if (row) row.classList.add("win");
      sfx("win");
    } else {
      sfx("lose");
    }
    renderHintHud();
    renderHintBanner();
    renderDefinitionBanner();
    renderKeyboard();
    renderStatus();
    setTimeout(function () { openStats(); }, 700);
  }

  function submit() {
    const game = currentGame();
    if (!game || revealing || game.status !== "playing") return;
    const result = Core.submitGuess(game, Words);
    if (!result.ok) {
      sfx("bad");
      shakeRow();
      renderStatus();
      persist();
      return;
    }
    revealing = true;
    persist();
    renderBoard();
    const rowIndex = game.history.length - 1;
    revealRow(rowIndex, result.marks, function () {
      revealing = false;
      if (game.status !== "playing") finishRound(game);
      else {
        renderHintBanner();
        renderKeyboard();
        renderStatus();
      }
    });
  }

  function onKey(value) {
    const game = currentGame();
    if (!game || revealing) return;
    if (game.status !== "playing") {
      if (mode === "unlimited" && (value === "ENTER" || value === "BACK")) {
        startUnlimited(true);
        persist();
        render();
      }
      return;
    }
    if (value === "ENTER") {
      sfx("tap");
      submit();
      return;
    }
    if (value === "BACK") {
      Core.applyBackspace(game);
      sfx("tap");
      persist();
      renderBoard();
      renderStatus();
      return;
    }
    Core.applyLetter(game, value);
    sfx("tap");
    persist();
    renderBoard();
    renderStatus();
  }

  function setMode(next) {
    if (revealing) return;
    mode = next === "unlimited" ? "unlimited" : "daily";
    if (mode === "daily") ensureDaily();
    else startUnlimited(false);
    persist();
    render();
    tickCountdown();
  }

  function openOutOfHints() {
    const copy = Hints.outOfHintsCopy();
    hintsCopy.textContent = copy.body;
    hintsNote.textContent = copy.note;
    openModal("hints-modal");
  }

  function useHint() {
    const game = currentGame();
    if (!game || revealing || game.status !== "playing") return;
    if (!Hints.canGrant(game)) {
      openOutOfHints();
      return;
    }
    const result = Core.applyHint(game);
    if (!result.ok) {
      if (result.reason === "complete") {
        showToast("All letter positions are already revealed");
      } else if (result.reason === "locked") {
        openOutOfHints();
      }
      return;
    }
    sfx("flip");
    persist();
    render();
  }

  function openModal(id) {
    document.getElementById(id).classList.remove("hidden");
  }

  function closeModal(id) {
    document.getElementById(id).classList.add("hidden");
  }

  function renderStats() {
    stats = Core.refreshDailyStreak(stats, Core.localDateKey());
    const bucket = stats[statsTab];
    document.getElementById("stats-daily").classList.toggle("active", statsTab === "daily");
    document.getElementById("stats-unlimited").classList.toggle("active", statsTab === "unlimited");
    document.getElementById("stat-played").textContent = String(bucket.played);
    document.getElementById("stat-win").textContent = String(Core.winPercent(bucket));
    document.getElementById("stat-streak").textContent = String(bucket.currentStreak);
    document.getElementById("stat-max").textContent = String(bucket.maxStreak);
    const dist = document.getElementById("stat-dist");
    dist.innerHTML = "";
    const max = Math.max(1, ...bucket.dist);
    const highlight = currentGame() && currentGame().status === "won" && currentGame().mode === statsTab
      ? currentGame().history.length
      : 0;
    bucket.dist.forEach(function (n, i) {
      const row = document.createElement("div");
      row.className = "dist-row";
      const label = document.createElement("span");
      label.textContent = String(i + 1);
      const bar = document.createElement("div");
      bar.className = "bar" + (highlight === i + 1 ? " hot" : "");
      bar.style.width = Math.max(12, Math.round((n / max) * 100)) + "%";
      bar.textContent = String(n);
      row.appendChild(label);
      row.appendChild(bar);
      dist.appendChild(row);
    });
    const nextEl = document.getElementById("stat-next");
    if (statsTab === "daily" && games.daily && games.daily.status !== "playing") {
      nextEl.textContent = "Next Daily in " + Core.formatCountdown(Core.msUntilNextLocalMidnight());
    } else if (statsTab === "unlimited") {
      nextEl.textContent = "Unlimited keeps dealing fresh words, even offline.";
    } else {
      nextEl.textContent = "";
    }
    const shareBtn = document.getElementById("share-btn");
    const game = currentGame();
    shareBtn.disabled = !(game && game.status !== "playing" && game.mode === statsTab);
    renderDefinitionCard();
  }

  function openStats() {
    statsTab = mode;
    renderStats();
    openModal("stats-modal");
  }

  function tickCountdown() {
    if (countdownTimer) clearInterval(countdownTimer);
    countdownTimer = setInterval(function () {
      const today = Core.localDateKey();
      if (games.daily && games.daily.dateKey !== today) {
        ensureDaily();
        stats = Core.refreshDailyStreak(stats, today);
        saveStats();
        persist();
        if (mode === "daily") render();
      }
      if (!document.getElementById("stats-modal").classList.contains("hidden")) renderStats();
      if (mode === "daily" && games.daily && games.daily.status !== "playing" && !revealing) {
        setStatus("Next Daily in " + Core.formatCountdown(Core.msUntilNextLocalMidnight()), "ok");
      }
    }, 1000);
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) {}
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    ta.remove();
    return ok;
  }

  async function shareResult() {
    const game = currentGame();
    if (!game || game.status === "playing") return;
    const text = Core.shareText({
      mode: game.mode,
      number: game.number,
      history: game.history,
      won: game.status === "won",
      hardMode: game.hardMode,
      highContrast: prefs.highContrast,
    });
    const ok = await copyText(text);
    setStatus(ok ? "Result copied" : "Copy failed", ok ? "ok" : "alert");
    const btn = document.getElementById("share-btn");
    btn.textContent = ok ? "Copied" : "Share";
    setTimeout(function () { btn.textContent = "Share"; }, 1200);
  }

  function bind() {
    document.addEventListener("pointerdown", unlockAudio, { once: false });
    dailyTab.addEventListener("click", function () { unlockAudio(); setMode("daily"); });
    unlimitedTab.addEventListener("click", function () {
      unlockAudio();
      if (mode === "unlimited" && games.unlimited && games.unlimited.status !== "playing") {
        startUnlimited(true);
        persist();
        render();
        return;
      }
      setMode("unlimited");
    });
    hintBtn.addEventListener("click", function () {
      unlockAudio();
      useHint();
    });
    defBanner.addEventListener("click", function () {
      if (!finishedDefinition(currentGame())) return;
      openStats();
    });
    document.getElementById("help-btn").addEventListener("click", function () { openModal("help-modal"); });
    document.getElementById("help-close").addEventListener("click", function () {
      closeModal("help-modal");
      try { localStorage.setItem(HELP_KEY, "1"); } catch (e) {}
    });
    document.getElementById("stats-btn").addEventListener("click", openStats);
    document.getElementById("stats-close").addEventListener("click", function () { closeModal("stats-modal"); });
    document.getElementById("settings-btn").addEventListener("click", function () { openModal("settings-modal"); });
    document.getElementById("settings-close").addEventListener("click", function () { closeModal("settings-modal"); });
    document.getElementById("hints-close").addEventListener("click", function () { closeModal("hints-modal"); });
    document.getElementById("stats-daily").addEventListener("click", function () { statsTab = "daily"; renderStats(); });
    document.getElementById("stats-unlimited").addEventListener("click", function () { statsTab = "unlimited"; renderStats(); });
    document.getElementById("share-btn").addEventListener("click", shareResult);
    document.getElementById("hard-toggle").addEventListener("click", function () {
      prefs.hardMode = !prefs.hardMode;
      if (games.daily) games.daily.hardMode = prefs.hardMode;
      if (games.unlimited) games.unlimited.hardMode = prefs.hardMode;
      savePrefs();
      persist();
      applyChrome();
    });
    document.getElementById("contrast-toggle").addEventListener("click", function () {
      prefs.highContrast = !prefs.highContrast;
      savePrefs();
      applyChrome();
    });
    muteBtn.addEventListener("click", function () {
      muted = !muted;
      savePrefs();
      applyChrome();
      if (!muted) unlockAudio();
    });
    ["help-modal", "stats-modal", "settings-modal", "hints-modal"].forEach(function (id) {
      document.getElementById(id).addEventListener("click", function (e) {
        if (e.target.id === id) closeModal(id);
      });
    });
    document.addEventListener("keydown", function (e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Enter") { e.preventDefault(); unlockAudio(); onKey("ENTER"); }
      else if (e.key === "Backspace") { e.preventDefault(); unlockAudio(); onKey("BACK"); }
      else if (/^[a-zA-Z]$/.test(e.key)) { unlockAudio(); onKey(e.key.toUpperCase()); }
    });
    window.addEventListener("pagehide", persist);
  }

  function boot() {
    const copy = Hints.outOfHintsCopy();
    hintsCopy.textContent = copy.body;
    hintsNote.textContent = copy.note;
    restore();
    bind();
    render();
    tickCountdown();
    if (!localStorage.getItem(HELP_KEY)) openModal("help-modal");
  }

  window.LexiApp = {
    getGame: function () { return currentGame(); },
    getStats: function () { return stats; },
    getMode: function () { return mode; },
    setMode: setMode,
    onKey: onKey,
    render: render,
    startUnlimited: function () { startUnlimited(true); persist(); render(); },
    useHint: useHint,
    getDefinition: function () { return finishedDefinition(currentGame()); },
  };

  boot();
})();
