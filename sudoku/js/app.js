/* Sudoku UI: note-mode gestures, persistence, audio, timer. */
(function () {
  "use strict";

  const Core = window.SudokuCore;
  const SAVE_KEY = "sudoku-save-v1";
  const MUTE_KEY = "sudoku-mute-v1";
  const LONG_MS = 350;
  const DOUBLE_MS = 280;
  const MOVE_PX = 14;

  const boardEl = document.getElementById("board");
  const padEl = document.getElementById("pad");
  const timerEl = document.getElementById("timer");
  const modePill = document.getElementById("mode-pill");
  const difficultyEl = document.getElementById("difficulty");
  const muteBtn = document.getElementById("mute");
  const winModal = document.getElementById("win-modal");
  const winStats = document.getElementById("win-stats");

  const cells = [];
  let game = null;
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
    const m = Math.floor(s / 60);
    const r = s % 60;
    return m + ":" + String(r).padStart(2, "0");
  }

  function save() {
    if (!game) return;
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(Core.serialize(game))); } catch (e) {}
  }

  function load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      return Core.deserialize(JSON.parse(raw));
    } catch (e) {
      return null;
    }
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
    }
  }

  function startClock() {
    stopClock();
    lastStamp = Date.now();
    tickTimer = setInterval(function () {
      if (!game || game.won) return;
      const now = Date.now();
      game.elapsedMs += now - lastStamp;
      lastStamp = now;
      timerEl.textContent = formatTime(game.elapsedMs);
    }, 250);
  }

  function stopClock() {
    if (tickTimer) clearInterval(tickTimer);
    tickTimer = null;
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

    timerEl.textContent = formatTime(game.elapsedMs);
    difficultyEl.value = game.difficulty;
    muteBtn.textContent = muted ? "✕" : "♪";
    save();
  }

  function maybeWin() {
    if (!game.won) return;
    stopClock();
    sfx("win");
    winStats.textContent = game.difficulty[0].toUpperCase() + game.difficulty.slice(1) +
      " · " + formatTime(game.elapsedMs) +
      " · hints " + game.hintsUsed;
    winModal.classList.remove("hidden");
  }

  function onDigit(n) {
    if (!game || generating) return;
    const before = game.values[game.selected];
    const ok = Core.applyDigit(game, n);
    if (!ok) return;
    const bad = Core.conflicts(game.values);
    if (game.noteMode) sfx("note");
    else if (bad[game.selected]) sfx("bad");
    else sfx(before === n ? "tap" : "place");
    render();
    maybeWin();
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

  function onPointerDown(e) {
    const cell = e.target.closest(".cell");
    if (!cell || !game) return;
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
    if (i < 0 || !game) return;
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

  function newGame(diff) {
    if (generating) return;
    generating = true;
    winModal.classList.add("hidden");
    modePill.textContent = "Dealing a unique puzzle…";
    requestAnimationFrame(function () {
      const generated = Core.generatePuzzle(diff || difficultyEl.value);
      game = Core.createGame(generated);
      generating = false;
      startClock();
      render();
    });
  }

  function boot() {
    buildBoard();
    buildPad();
    const saved = load();
    if (saved && !saved.won) {
      game = saved;
      startClock();
      render();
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
      if (Core.undo(game)) { sfx("tap"); render(); }
    });
    document.getElementById("erase").addEventListener("click", function () {
      unlockAudio();
      if (Core.erase(game)) { sfx("tap"); render(); }
    });
    document.getElementById("hint").addEventListener("click", function () {
      unlockAudio();
      const i = Core.hint(game);
      if (i >= 0) {
        sfx("place");
        render();
        cells[i].classList.add("hinted");
        maybeWin();
      }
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
      if (!game) return;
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
    document.getElementById("win-new").addEventListener("click", function () {
      newGame(difficultyEl.value);
    });

    document.addEventListener("keydown", function (e) {
      if (!game || generating) return;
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
        if (game && !game.won) {
          game.elapsedMs += Date.now() - lastStamp;
          save();
        }
        stopClock();
      } else if (game && !game.won) {
        startClock();
      }
    });

    window.addEventListener("pagehide", save);
  }

  window.SudokuApp = {
    getGame: function () { return game; },
    render: render,
    newGame: newGame,
  };

  boot();
})();
