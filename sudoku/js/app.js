/* Sudoku UI: note-mode gestures, persistence, audio, timer, stats, hints. */
(function () {
  "use strict";

  const Core = window.SudokuCore;
  const Hints = window.SudokuHints;
  const Stats = window.SudokuStats;
  const SAVE_KEY = "sudoku-save-v2";
  const SAVE_KEY_V1 = "sudoku-save-v1";
  const MUTE_KEY = "sudoku-mute-v1";
  const LONG_MS = 350;
  const DOUBLE_MS = 280;
  const MOVE_PX = 14;

  const boardEl = document.getElementById("board");
  const padEl = document.getElementById("pad");
  const timerEl = document.getElementById("timer");
  const mistakesEl = document.getElementById("mistakes");
  const mistakesPill = document.getElementById("mistakes-pill");
  const strikesEl = document.getElementById("strikes");
  const hintBtn = document.getElementById("hint");
  const modePill = document.getElementById("mode-pill");
  const difficultyEl = document.getElementById("difficulty");
  const muteBtn = document.getElementById("mute");
  const winModal = document.getElementById("win-modal");
  const winStats = document.getElementById("win-stats");
  const winBest = document.getElementById("win-best");
  const loseModal = document.getElementById("lose-modal");
  const loseStats = document.getElementById("lose-stats");
  const loseDifficulty = document.getElementById("lose-difficulty");
  const statsModal = document.getElementById("stats-modal");
  const statsGrid = document.getElementById("stat-grid");
  const helpModal = document.getElementById("help-modal");
  const hintsModal = document.getElementById("hints-modal");
  const hintsCopy = document.getElementById("hints-copy");
  const hintsNote = document.getElementById("hints-note");

  const modalEls = [winModal, loseModal, statsModal, helpModal, hintsModal];

  const cells = [];
  let game = null;
  let stats = Stats.load();
  let statsTab = "overall";
  let muted = localStorage.getItem(MUTE_KEY) === "1";
  let audioCtx = null;
  let tickTimer = null;
  let lastStamp = 0;
  let generating = false;

  const gesture = {
    pointerId: null,
    cell: -1,
    x: 0,
    y: 0,
    longTimer: 0,
    longFired: false,
    lastTapCell: -1,
    lastTapAt: 0,
  };

  function formatTime(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    if (h) return h + ":" + String(m).padStart(2, "0") + ":" + String(r).padStart(2, "0");
    return m + ":" + String(r).padStart(2, "0");
  }

  function formatMaybeTime(ms) {
    return ms == null ? "—" : formatTime(ms);
  }

  function titleCase(diff) {
    return diff[0].toUpperCase() + diff.slice(1);
  }

  function save() {
    if (!game) return;
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(Core.serialize(game))); } catch (e) {}
  }

  function load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY) || localStorage.getItem(SAVE_KEY_V1);
      if (!raw) return null;
      return Core.deserialize(JSON.parse(raw));
    } catch (e) {
      return null;
    }
  }

  function persistStats() {
    Stats.save(stats);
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
    g.gain.setValueAtTime(gain || 0.05, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(audioCtx.destination);
    osc.start(t); osc.stop(t + dur);
  }

  function sfx(kind) {
    if (kind === "tap") beep(420, 0.05, "triangle", 0.03);
    else if (kind === "place") beep(620, 0.08, "sine", 0.05);
    else if (kind === "note") beep(880, 0.06, "square", 0.025);
    else if (kind === "mode") { beep(520, 0.07, "sine", 0.04); setTimeout(function () { beep(760, 0.08, "sine", 0.04); }, 60); }
    else if (kind === "bad") beep(180, 0.12, "sawtooth", 0.04);
    else if (kind === "win") {
      beep(523, 0.12, "sine", 0.05);
      setTimeout(function () { beep(659, 0.12, "sine", 0.05); }, 110);
      setTimeout(function () { beep(784, 0.18, "sine", 0.05); }, 220);
    } else if (kind === "lose") {
      beep(220, 0.16, "sawtooth", 0.045);
      setTimeout(function () { beep(160, 0.22, "sawtooth", 0.04); }, 140);
    }
  }

  function anyModalOpen() {
    return modalEls.some(function (el) { return el && !el.classList.contains("hidden"); });
  }

  function playing() {
    return !!(game && !game.won && !game.gameOver && !generating);
  }

  function shouldClockRun() {
    return playing() && document.visibilityState !== "hidden" && !anyModalOpen();
  }

  function accumulateClock() {
    if (!game || !tickTimer) return;
    const now = Date.now();
    game.elapsedMs += now - lastStamp;
    lastStamp = now;
    timerEl.textContent = formatTime(game.elapsedMs);
  }

  function startClock() {
    if (tickTimer) return;
    lastStamp = Date.now();
    tickTimer = setInterval(function () {
      if (!shouldClockRun()) return;
      accumulateClock();
    }, 250);
  }

  function stopClock() {
    if (tickTimer) {
      accumulateClock();
      clearInterval(tickTimer);
    }
    tickTimer = null;
  }

  function syncClock() {
    if (shouldClockRun()) startClock();
    else stopClock();
  }

  function hideModal(el) {
    if (el) el.classList.add("hidden");
    syncClock();
  }

  function showModal(el) {
    modalEls.forEach(function (m) { if (m !== el) m.classList.add("hidden"); });
    el.classList.remove("hidden");
    syncClock();
  }

  function hideAllModals() {
    modalEls.forEach(function (m) { m.classList.add("hidden"); });
  }

  function entitlement() {
    return game;
  }

  function buildBoard() {
    boardEl.innerHTML = "";
    cells.length = 0;
    for (let i = 0; i < 81; i++) {
      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = "cell";
      cell.dataset.i = String(i);
      cell.setAttribute("role", "gridcell");
      cell.setAttribute("aria-label", "Row " + (Core.rowOf(i) + 1) + " column " + (Core.colOf(i) + 1));
      boardEl.appendChild(cell);
      cells.push(cell);
    }
  }

  function buildPad() {
    padEl.innerHTML = "";
    for (let n = 1; n <= 9; n++) {
      const key = document.createElement("button");
      key.type = "button";
      key.className = "key";
      key.dataset.n = String(n);
      key.textContent = String(n);
      key.addEventListener("click", function () {
        unlockAudio();
        onDigit(n);
      });
      padEl.appendChild(key);
    }
  }

  function renderHud() {
    if (!game) return;
    timerEl.textContent = formatTime(game.elapsedMs);
    const miss = game.mistakes || 0;
    mistakesEl.textContent = miss + " / " + Core.MAX_MISTAKES;
    mistakesPill.classList.toggle("hot", miss > 0);
    Array.prototype.forEach.call(strikesEl.children, function (dot, idx) {
      dot.classList.toggle("on", idx < miss);
    });
    hintBtn.textContent = "Hint (" + Hints.remaining(entitlement()) + ")";
  }

  function render() {
    if (!game) return;
    const sel = game.selected;
    const selVal = sel != null ? game.values[sel] : 0;
    const bad = Core.conflicts(game.values);
    const counts = Core.digitCounts(game.values);

    for (let i = 0; i < 81; i++) {
      const cell = cells[i];
      const v = game.values[i];
      cell.className = "cell";
      if (Core.isGiven(game, i)) cell.classList.add("given");
      if (sel != null) {
        if (i === sel) cell.classList.add(game.noteMode ? "notes-target" : "selected");
        else if (Core.rowOf(i) === Core.rowOf(sel) || Core.colOf(i) === Core.colOf(sel) || Core.boxOf(i) === Core.boxOf(sel)) {
          cell.classList.add("peer");
        }
        if (selVal && v === selVal) cell.classList.add("same");
      }
      if (bad[i]) cell.classList.add("conflict");
      if (Core.isWrongCell(game, i)) cell.classList.add("wrong");
      cell.innerHTML = "";
      if (v) {
        cell.appendChild(document.createTextNode(String(v)));
      } else if (game.notes[i]) {
        const notes = document.createElement("div");
        notes.className = "pencil-marks";
        for (let n = 1; n <= 9; n++) {
          const s = document.createElement("span");
          s.textContent = (game.notes[i] & Core.bit(n)) ? String(n) : "";
          notes.appendChild(s);
        }
        cell.appendChild(notes);
      }
    }

    padEl.classList.toggle("notes-on", !!game.noteMode);
    Array.prototype.forEach.call(padEl.children, function (key, idx) {
      const n = idx + 1;
      key.classList.toggle("done", counts[n] >= 9);
    });

    if (game.noteMode) {
      modePill.textContent = "Note Mode · tap to exit";
      modePill.classList.add("notes");
    } else {
      modePill.textContent = "Tap a cell · hold or double-tap for notes";
      modePill.classList.remove("notes");
    }

    difficultyEl.value = game.difficulty;
    muteBtn.textContent = muted ? "✕" : "♪";
    renderHud();
    save();
  }

  function recordOutcomeIfNeeded() {
    if (!game || game.outcomeRecorded) return;
    if (game.won) {
      const result = Stats.recordWin(stats, game.difficulty, game.elapsedMs, game.mistakes || 0);
      game.outcomeRecorded = true;
      persistStats();
      return result;
    }
    if (game.gameOver) {
      Stats.recordLoss(stats, game.difficulty, game.mistakes || 0);
      game.outcomeRecorded = true;
      persistStats();
    }
    return null;
  }

  function maybeWin() {
    if (!game.won) return;
    stopClock();
    sfx("win");
    const result = recordOutcomeIfNeeded();
    winBest.classList.toggle("hidden", !(result && result.newBest));
    winStats.textContent = titleCase(game.difficulty) +
      " · " + formatTime(game.elapsedMs) +
      " · mistakes " + (game.mistakes || 0);
    showModal(winModal);
    save();
  }

  function maybeLose() {
    if (!game.gameOver) return;
    stopClock();
    sfx("lose");
    recordOutcomeIfNeeded();
    loseStats.textContent = titleCase(game.difficulty) +
      " · " + formatTime(game.elapsedMs) +
      " · mistakes " + (game.mistakes || 0) + " / " + Core.MAX_MISTAKES;
    loseDifficulty.value = game.difficulty;
    showModal(loseModal);
    save();
  }

  function shakeWrong(i) {
    const cell = cells[i];
    if (!cell) return;
    cell.classList.remove("wrong-shake");
    void cell.offsetWidth;
    cell.classList.add("wrong-shake");
  }

  function onDigit(n) {
    if (!game || generating || Core.isLocked(game) || anyModalOpen()) return;
    const i = game.selected;
    const before = game.values[i];
    const wasNote = game.noteMode;
    const ok = Core.applyDigit(game, n);
    if (!ok) return;
    if (wasNote) sfx("note");
    else if (before === n) sfx("tap");
    else if (Core.isWrongCell(game, i)) sfx("bad");
    else sfx("place");
    render();
    if (!wasNote && Core.isWrongCell(game, i)) shakeWrong(i);
    maybeWin();
    maybeLose();
  }

  function selectNormal(i) {
    Core.selectCell(game, i);
    game.noteMode = false;
    sfx("tap");
    render();
  }

  function enterNotes(i) {
    if (Core.isGiven(game, i) || game.values[i]) {
      selectNormal(i);
      return;
    }
    game.selected = i;
    game.noteMode = true;
    sfx("mode");
    render();
  }

  function toggleNotesOn(i) {
    if (game.noteMode && game.selected === i) {
      game.noteMode = false;
      sfx("tap");
      render();
      return;
    }
    enterNotes(i);
  }

  function clearGestureTimer() {
    if (gesture.longTimer) {
      clearTimeout(gesture.longTimer);
      gesture.longTimer = 0;
    }
  }

  function inputBlocked() {
    return !game || generating || Core.isLocked(game) || anyModalOpen();
  }

  function onPointerDown(e) {
    const cell = e.target.closest(".cell");
    if (!cell || inputBlocked()) return;
    unlockAudio();
    const i = +cell.dataset.i;
    gesture.pointerId = e.pointerId;
    gesture.cell = i;
    gesture.x = e.clientX;
    gesture.y = e.clientY;
    gesture.longFired = false;
    cell.classList.add("pressing");
    clearGestureTimer();
    gesture.longTimer = setTimeout(function () {
      gesture.longTimer = 0;
      gesture.longFired = true;
      cell.classList.remove("pressing");
      cell.classList.add("long-pulse");
      toggleNotesOn(i);
      gesture.lastTapCell = -1;
    }, LONG_MS);
    try { cell.setPointerCapture(e.pointerId); } catch (err) {}
  }

  function onPointerMove(e) {
    if (gesture.pointerId !== e.pointerId) return;
    const dx = e.clientX - gesture.x;
    const dy = e.clientY - gesture.y;
    if ((dx * dx + dy * dy) > MOVE_PX * MOVE_PX) {
      clearGestureTimer();
      if (cells[gesture.cell]) cells[gesture.cell].classList.remove("pressing");
    }
  }

  function onPointerUp(e) {
    if (gesture.pointerId !== e.pointerId) return;
    const i = gesture.cell;
    const cell = cells[i];
    clearGestureTimer();
    if (cell) cell.classList.remove("pressing");
    gesture.pointerId = null;
    if (gesture.longFired) {
      gesture.longFired = false;
      return;
    }
    if (i < 0 || inputBlocked()) return;
    const now = Date.now();
    if (gesture.lastTapCell === i && now - gesture.lastTapAt <= DOUBLE_MS) {
      gesture.lastTapCell = -1;
      gesture.lastTapAt = 0;
      toggleNotesOn(i);
      return;
    }
    gesture.lastTapCell = i;
    gesture.lastTapAt = now;
    if (game.selected === i) {
      sfx("tap");
      render();
    } else {
      selectNormal(i);
    }
  }

  function onPointerCancel(e) {
    if (gesture.pointerId !== e.pointerId) return;
    clearGestureTimer();
    if (cells[gesture.cell]) cells[gesture.cell].classList.remove("pressing");
    gesture.pointerId = null;
    gesture.longFired = false;
  }

  function beginGame(next, countStart) {
    game = next;
    if (countStart) {
      Stats.recordStart(stats, game.difficulty);
      persistStats();
    }
    hideAllModals();
    generating = false;
    render();
    syncClock();
  }

  function newGame(diff) {
    if (generating) return;
    generating = true;
    hideAllModals();
    stopClock();
    modePill.textContent = "Dealing a unique puzzle…";
    requestAnimationFrame(function () {
      const generated = Core.generatePuzzle(diff || difficultyEl.value);
      beginGame(Core.createGame(generated), true);
    });
  }

  function tryAgain() {
    if (!game) return;
    Core.resetPuzzle(game);
    Stats.recordStart(stats, game.difficulty);
    persistStats();
    hideAllModals();
    render();
    syncClock();
  }

  function renderStats() {
    const bucket = stats[statsTab] || stats.overall;
    const s = Stats.summarize(bucket);
    const rows = [
      ["Best time", formatMaybeTime(s.bestMs)],
      ["Average", formatMaybeTime(s.averageMs)],
      ["Started", String(s.started)],
      ["Won", String(s.won)],
      ["Lost", String(s.lost)],
      ["Win rate", s.winRate + "%"],
      ["Streak", String(s.currentStreak)],
      ["Best streak", String(s.bestStreak)],
      ["Mistakes", String(s.mistakes)],
      ["Perfect", String(s.perfect)],
    ];
    statsGrid.innerHTML = rows.map(function (row) {
      return "<div><dt>" + row[0] + "</dt><dd>" + row[1] + "</dd></div>";
    }).join("");
    Array.prototype.forEach.call(document.querySelectorAll(".stat-tab"), function (tab) {
      const on = tab.dataset.diff === statsTab;
      tab.classList.toggle("active", on);
      tab.setAttribute("aria-selected", on ? "true" : "false");
    });
  }

  function openStats() {
    renderStats();
    showModal(statsModal);
  }

  function openHelp() {
    showModal(helpModal);
  }

  function openOutOfHints() {
    const copy = Hints.outOfHintsCopy();
    hintsCopy.textContent = copy.body;
    hintsNote.textContent = copy.note;
    showModal(hintsModal);
  }

  function useHint() {
    if (!game || generating || game.won || game.gameOver) return;
    if (!Hints.canGrant(entitlement())) {
      openOutOfHints();
      return;
    }
    const i = Core.hint(game);
    if (i >= 0) {
      sfx("place");
      render();
      cells[i].classList.add("hinted");
      maybeWin();
    }
  }

  function boot() {
    buildBoard();
    buildPad();
    const copy = Hints.outOfHintsCopy();
    hintsCopy.textContent = copy.body;
    hintsNote.textContent = copy.note;

    const saved = load();
    if (saved && !saved.won) {
      game = saved;
      render();
      if (game.gameOver) maybeLose();
      else syncClock();
    } else {
      newGame(difficultyEl.value);
    }

    boardEl.addEventListener("pointerdown", onPointerDown);
    boardEl.addEventListener("pointermove", onPointerMove);
    boardEl.addEventListener("pointerup", onPointerUp);
    boardEl.addEventListener("pointercancel", onPointerCancel);
    boardEl.addEventListener("contextmenu", function (e) { e.preventDefault(); });

    document.getElementById("undo").addEventListener("click", function () {
      unlockAudio();
      if (inputBlocked()) return;
      if (Core.undo(game)) { sfx("tap"); render(); }
    });
    document.getElementById("erase").addEventListener("click", function () {
      unlockAudio();
      if (inputBlocked()) return;
      if (Core.erase(game)) { sfx("tap"); render(); }
    });
    hintBtn.addEventListener("click", function () {
      unlockAudio();
      if (anyModalOpen()) return;
      useHint();
    });
    document.getElementById("new-game").addEventListener("click", function () {
      unlockAudio();
      newGame(difficultyEl.value);
    });
    difficultyEl.addEventListener("change", function () {
      unlockAudio();
      newGame(difficultyEl.value);
    });
    modePill.addEventListener("click", function () {
      unlockAudio();
      if (inputBlocked()) return;
      if (game.noteMode) {
        game.noteMode = false;
        sfx("tap");
        render();
      }
    });
    muteBtn.addEventListener("click", function () {
      muted = !muted;
      localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
      muteBtn.textContent = muted ? "✕" : "♪";
      if (!muted) unlockAudio();
    });
    document.getElementById("stats-btn").addEventListener("click", function () {
      unlockAudio();
      openStats();
    });
    document.getElementById("help-btn").addEventListener("click", function () {
      unlockAudio();
      openHelp();
    });
    document.getElementById("stats-close").addEventListener("click", function () {
      hideModal(statsModal);
    });
    document.getElementById("help-close").addEventListener("click", function () {
      hideModal(helpModal);
    });
    document.getElementById("hints-close").addEventListener("click", function () {
      hideModal(hintsModal);
    });
    document.getElementById("win-new").addEventListener("click", function () {
      newGame(difficultyEl.value);
    });
    document.getElementById("lose-retry").addEventListener("click", function () {
      tryAgain();
    });
    document.getElementById("lose-new").addEventListener("click", function () {
      newGame(loseDifficulty.value || difficultyEl.value);
    });
    document.getElementById("stat-tabs").addEventListener("click", function (e) {
      const tab = e.target.closest(".stat-tab");
      if (!tab) return;
      statsTab = tab.dataset.diff;
      renderStats();
    });

    modalEls.forEach(function (modal) {
      modal.addEventListener("click", function (e) {
        if (e.target !== modal) return;
        if (modal === winModal || modal === loseModal) return;
        hideModal(modal);
      });
    });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        if (!statsModal.classList.contains("hidden")) hideModal(statsModal);
        else if (!helpModal.classList.contains("hidden")) hideModal(helpModal);
        else if (!hintsModal.classList.contains("hidden")) hideModal(hintsModal);
        return;
      }
      if (!game || generating || anyModalOpen() || Core.isLocked(game)) return;
      if (e.key >= "1" && e.key <= "9") {
        const n = +e.key;
        if (e.shiftKey) {
          if (!Core.isGiven(game, game.selected) && !game.values[game.selected]) {
            game.noteMode = true;
            onDigit(n);
          }
        } else onDigit(n);
        e.preventDefault();
      } else if (e.key === "n" || e.key === "N") {
        toggleNotesOn(game.selected);
        e.preventDefault();
      } else if (e.key === "Backspace" || e.key === "Delete") {
        if (Core.erase(game)) { sfx("tap"); render(); }
        e.preventDefault();
      } else if (e.key === "ArrowUp" || e.key === "ArrowDown" || e.key === "ArrowLeft" || e.key === "ArrowRight") {
        let r = Core.rowOf(game.selected), c = Core.colOf(game.selected);
        if (e.key === "ArrowUp") r = Math.max(0, r - 1);
        if (e.key === "ArrowDown") r = Math.min(8, r + 1);
        if (e.key === "ArrowLeft") c = Math.max(0, c - 1);
        if (e.key === "ArrowRight") c = Math.min(8, c + 1);
        selectNormal(Core.idx(r, c));
        e.preventDefault();
      }
    });

    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "hidden") {
        stopClock();
        save();
      } else {
        syncClock();
      }
    });

    window.addEventListener("pagehide", function () {
      stopClock();
      save();
    });
  }

  window.SudokuApp = {
    getGame: function () { return game; },
    getStats: function () { return stats; },
    render: render,
    newGame: newGame,
    tryAgain: tryAgain,
  };

  boot();
})();
