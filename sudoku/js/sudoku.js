/* Sudoku core: generator, unique-solution solver, notes, mistakes, hints, undo. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.SudokuCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const SIZE = 81;
  const ALL = 0x3fe; // bits 1..9
  const MAX_MISTAKES = 3;
  const FREE_HINTS = 1;

  const DIFFICULTY = {
    easy: { clues: 40, minClues: 36 },
    medium: { clues: 32, minClues: 30 },
    hard: { clues: 27, minClues: 25 },
    expert: { clues: 24, minClues: 22 },
  };

  function idx(r, c) { return r * 9 + c; }
  function rowOf(i) { return (i / 9) | 0; }
  function colOf(i) { return i % 9; }
  function boxOf(i) { return ((rowOf(i) / 3) | 0) * 3 + ((colOf(i) / 3) | 0); }

  function peersOf(i) {
    const r = rowOf(i), c = colOf(i), b = boxOf(i);
    const out = [];
    for (let k = 0; k < 81; k++) {
      if (k === i) continue;
      if (rowOf(k) === r || colOf(k) === c || boxOf(k) === b) out.push(k);
    }
    return out;
  }

  const PEERS = Array.from({ length: 81 }, (_, i) => peersOf(i));

  function bit(n) { return 1 << n; }
  function popcount(x) {
    let n = 0;
    while (x) { x &= x - 1; n++; }
    return n;
  }
  function firstBit(x) {
    for (let n = 1; n <= 9; n++) if (x & bit(n)) return n;
    return 0;
  }

  function shuffle(arr, rng) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = (rng() * (i + 1)) | 0;
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function cloneGrid(grid) { return grid.slice(); }

  function masksFrom(grid) {
    const rows = new Int16Array(9);
    const cols = new Int16Array(9);
    const boxes = new Int16Array(9);
    for (let i = 0; i < 81; i++) {
      const v = grid[i];
      if (!v) continue;
      const b = bit(v);
      const r = rowOf(i), c = colOf(i), x = boxOf(i);
      if ((rows[r] | cols[c] | boxes[x]) & b) return null;
      rows[r] |= b; cols[c] |= b; boxes[x] |= b;
    }
    return { rows, cols, boxes };
  }

  function candidates(masks, i) {
    return ALL & ~(masks.rows[rowOf(i)] | masks.cols[colOf(i)] | masks.boxes[boxOf(i)]);
  }

  function place(masks, i, v) {
    const b = bit(v);
    masks.rows[rowOf(i)] |= b;
    masks.cols[colOf(i)] |= b;
    masks.boxes[boxOf(i)] |= b;
  }

  function unplace(masks, i, v) {
    const b = ~bit(v);
    masks.rows[rowOf(i)] &= b;
    masks.cols[colOf(i)] &= b;
    masks.boxes[boxOf(i)] &= b;
  }

  function findBestEmpty(grid, masks) {
    let best = -1, bestCount = 10, bestMask = 0;
    for (let i = 0; i < 81; i++) {
      if (grid[i]) continue;
      const m = candidates(masks, i);
      const n = popcount(m);
      if (n === 0) return { i, n: 0, m: 0 };
      if (n < bestCount) {
        best = i; bestCount = n; bestMask = m;
        if (n === 1) break;
      }
    }
    return { i: best, n: bestCount, m: bestMask };
  }

  function countSolutions(grid, limit) {
    const work = cloneGrid(grid);
    const masks = masksFrom(work);
    if (!masks) return 0;
    const cap = limit == null ? 2 : limit;
    let found = 0;

    function dfs() {
      if (found >= cap) return;
      const pick = findBestEmpty(work, masks);
      if (pick.i < 0) { found++; return; }
      if (pick.n === 0) return;
      let m = pick.m;
      while (m) {
        const v = firstBit(m);
        m &= ~bit(v);
        work[pick.i] = v;
        place(masks, pick.i, v);
        dfs();
        unplace(masks, pick.i, v);
        work[pick.i] = 0;
        if (found >= cap) return;
      }
    }

    dfs();
    return found;
  }

  function solve(grid) {
    const work = cloneGrid(grid);
    const masks = masksFrom(work);
    if (!masks) return null;
    function dfs() {
      const pick = findBestEmpty(work, masks);
      if (pick.i < 0) return true;
      if (pick.n === 0) return false;
      let m = pick.m;
      while (m) {
        const v = firstBit(m);
        m &= ~bit(v);
        work[pick.i] = v;
        place(masks, pick.i, v);
        if (dfs()) return true;
        unplace(masks, pick.i, v);
        work[pick.i] = 0;
      }
      return false;
    }
    return dfs() ? work : null;
  }

  function fillRandom(rng) {
    const grid = new Array(81).fill(0);
    const masks = { rows: new Int16Array(9), cols: new Int16Array(9), boxes: new Int16Array(9) };

    function dfs(pos) {
      if (pos === 81) return true;
      if (grid[pos]) return dfs(pos + 1);
      const opts = [];
      let m = candidates(masks, pos);
      while (m) {
        const v = firstBit(m);
        m &= ~bit(v);
        opts.push(v);
      }
      shuffle(opts, rng);
      for (const v of opts) {
        grid[pos] = v;
        place(masks, pos, v);
        if (dfs(pos + 1)) return true;
        unplace(masks, pos, v);
        grid[pos] = 0;
      }
      return false;
    }

    // Seed independent diagonal boxes first for speed.
    for (let b = 0; b < 3; b++) {
      const nums = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], rng);
      let k = 0;
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          const i = idx(b * 3 + r, b * 3 + c);
          const v = nums[k++];
          grid[i] = v;
          place(masks, i, v);
        }
      }
    }
    if (!dfs(0)) throw new Error("failed to fill grid");
    return grid;
  }

  function generatePuzzle(difficulty, seed) {
    const spec = DIFFICULTY[difficulty] || DIFFICULTY.medium;
    const rng = mulberry32(seed == null ? ((Math.random() * 0xffffffff) >>> 0) : seed >>> 0);
    const solution = fillRandom(rng);
    const puzzle = cloneGrid(solution);
    const order = shuffle(Array.from({ length: 81 }, (_, i) => i), rng);
    let clues = 81;

    for (const i of order) {
      if (clues <= spec.clues) break;
      const keep = puzzle[i];
      puzzle[i] = 0;
      if (countSolutions(puzzle, 2) !== 1) {
        puzzle[i] = keep;
      } else {
        clues--;
      }
    }

    // If uniqueness blocked us above the minimum, keep digging a second pass.
    if (clues > spec.minClues) {
      for (const i of order) {
        if (clues <= spec.minClues) break;
        if (!puzzle[i]) continue;
        const keep = puzzle[i];
        puzzle[i] = 0;
        if (countSolutions(puzzle, 2) !== 1) puzzle[i] = keep;
        else clues--;
      }
    }

    return {
      difficulty: DIFFICULTY[difficulty] ? difficulty : "medium",
      puzzle,
      solution,
      clues,
    };
  }

  function isValidComplete(grid) {
    if (!grid || grid.length !== 81) return false;
    for (let i = 0; i < 81; i++) if (grid[i] < 1 || grid[i] > 9) return false;
    return masksFrom(grid) !== null;
  }

  function conflicts(values) {
    const bad = new Array(81).fill(false);
    for (let i = 0; i < 81; i++) {
      const v = values[i];
      if (!v) continue;
      for (const p of PEERS[i]) {
        if (values[p] === v) { bad[i] = true; bad[p] = true; }
      }
    }
    return bad;
  }

  function digitCounts(values) {
    const counts = new Array(10).fill(0);
    for (let i = 0; i < 81; i++) if (values[i]) counts[values[i]]++;
    return counts;
  }

  function prunePeerNotes(notes, cell, value) {
    const mask = ~bit(value);
    for (const p of PEERS[cell]) notes[p] &= mask;
  }

  function createGame(generated) {
    const puzzle = cloneGrid(generated.puzzle);
    const solution = cloneGrid(generated.solution);
    return {
      difficulty: generated.difficulty,
      puzzle,
      solution,
      values: cloneGrid(puzzle),
      notes: new Array(81).fill(0),
      selected: firstEmpty(puzzle),
      noteMode: false,
      elapsedMs: 0,
      hintsUsed: 0,
      hintsRemaining: FREE_HINTS,
      mistakes: 0,
      gameOver: false,
      won: false,
      outcomeRecorded: false,
      history: [],
    };
  }

  function resetPuzzle(game) {
    game.values = cloneGrid(game.puzzle);
    game.notes = new Array(81).fill(0);
    game.selected = firstEmpty(game.puzzle);
    game.noteMode = false;
    game.elapsedMs = 0;
    game.hintsUsed = 0;
    game.hintsRemaining = FREE_HINTS;
    game.mistakes = 0;
    game.gameOver = false;
    game.won = false;
    game.outcomeRecorded = false;
    game.history = [];
    return game;
  }

  function firstEmpty(grid) {
    for (let i = 0; i < 81; i++) if (!grid[i]) return i;
    return 0;
  }

  function snapshot(game) {
    return {
      values: game.values.slice(),
      notes: game.notes.slice(),
      selected: game.selected,
      noteMode: game.noteMode,
      hintsUsed: game.hintsUsed,
      hintsRemaining: game.hintsRemaining,
      mistakes: game.mistakes,
      gameOver: game.gameOver,
      won: game.won,
    };
  }

  function restore(game, snap) {
    game.values = snap.values.slice();
    game.notes = snap.notes.slice();
    game.selected = snap.selected;
    game.noteMode = snap.noteMode;
    game.hintsUsed = snap.hintsUsed;
    if (snap.hintsRemaining != null) game.hintsRemaining = snap.hintsRemaining;
    game.won = snap.won;
    // Mistakes and gameOver are not restored: undo never refunds a strike.
  }

  function pushHistory(game) {
    game.history.push(snapshot(game));
    if (game.history.length > 200) game.history.shift();
  }

  function isGiven(game, i) { return game.puzzle[i] !== 0; }

  function isLocked(game) { return !!(game.won || game.gameOver); }

  function isWrongCell(game, i) {
    const v = game.values[i];
    return !!(v && !isGiven(game, i) && v !== game.solution[i]);
  }

  function wrongDigit(game, i, n) {
    return n !== game.solution[i];
  }

  function selectCell(game, i) {
    if (i < 0 || i > 80) return;
    if (game.selected !== i) game.noteMode = false;
    game.selected = i;
  }

  function setNoteMode(game, on) {
    if (game.selected == null) return;
    if (isGiven(game, game.selected) || game.values[game.selected]) {
      game.noteMode = false;
      return;
    }
    game.noteMode = !!on;
  }

  function toggleNoteMode(game) {
    setNoteMode(game, !game.noteMode);
  }

  function enterNote(game, values, notes, i, n) {
    pushHistory(game);
    notes[i] ^= bit(n);
    game.noteMode = true;
    game.selected = i;
  }

  function applyDigit(game, n) {
    if (isLocked(game)) return false;
    const i = game.selected;
    if (i == null || isGiven(game, i)) return false;
    if (n < 1 || n > 9) return false;

    if (game.noteMode) {
      if (game.values[i]) return false;
      enterNote(game, game.values, game.notes, i, n);
      return true;
    }

    if (game.values[i] === n) {
      pushHistory(game);
      game.values[i] = 0;
      return true;
    }

    const previous = game.values[i];
    pushHistory(game);
    game.values[i] = n;
    game.notes[i] = 0;
    prunePeerNotes(game.notes, i, n);

    if (wrongDigit(game, i, n) && previous !== n) {
      game.mistakes = Math.min(MAX_MISTAKES, (game.mistakes || 0) + 1);
      if (game.mistakes >= MAX_MISTAKES) game.gameOver = true;
    }

    game.won = !game.gameOver && isSolved(game);
    return true;
  }

  function erase(game) {
    if (isLocked(game)) return false;
    const i = game.selected;
    if (i == null || isGiven(game, i)) return false;
    if (!game.values[i] && !game.notes[i]) return false;
    pushHistory(game);
    game.values[i] = 0;
    game.notes[i] = 0;
    return true;
  }

  function undo(game) {
    if (isLocked(game) || !game.history.length) return false;
    restore(game, game.history.pop());
    return true;
  }

  function hint(game) {
    if (isLocked(game)) return -1;
    if ((game.hintsRemaining || 0) <= 0) return -1;
    let target = game.selected;
    const needs = (i) => !isGiven(game, i) && game.values[i] !== game.solution[i];
    if (target == null || !needs(target)) {
      target = -1;
      // Prefer a naked single for a more logical hint.
      const masks = masksFrom(game.values.map((v, i) => (conflicts(game.values)[i] ? 0 : v)));
      if (masks) {
        for (let i = 0; i < 81; i++) {
          if (!needs(i)) continue;
          if (popcount(candidates(masks, i)) === 1) { target = i; break; }
        }
      }
      if (target < 0) {
        for (let i = 0; i < 81; i++) if (needs(i)) { target = i; break; }
      }
    }
    if (target < 0) return -1;
    pushHistory(game);
    game.selected = target;
    game.values[target] = game.solution[target];
    game.notes[target] = 0;
    prunePeerNotes(game.notes, target, game.solution[target]);
    game.noteMode = false;
    game.hintsUsed++;
    game.hintsRemaining = Math.max(0, (game.hintsRemaining || 0) - 1);
    game.won = isSolved(game);
    return target;
  }

  function isSolved(game) {
    for (let i = 0; i < 81; i++) if (game.values[i] !== game.solution[i]) return false;
    return true;
  }

  function serialize(game) {
    return {
      difficulty: game.difficulty,
      puzzle: game.puzzle,
      solution: game.solution,
      values: game.values,
      notes: game.notes,
      selected: game.selected,
      noteMode: game.noteMode,
      elapsedMs: game.elapsedMs,
      hintsUsed: game.hintsUsed,
      hintsRemaining: game.hintsRemaining,
      mistakes: game.mistakes,
      gameOver: game.gameOver,
      won: game.won,
      outcomeRecorded: game.outcomeRecorded,
      history: game.history,
    };
  }

  function deserialize(data) {
    if (!data || !Array.isArray(data.puzzle) || data.puzzle.length !== 81) return null;
    const game = {
      difficulty: data.difficulty || "medium",
      puzzle: data.puzzle.slice(),
      solution: data.solution.slice(),
      values: data.values.slice(),
      notes: data.notes.slice(),
      selected: data.selected,
      noteMode: !!data.noteMode,
      elapsedMs: data.elapsedMs || 0,
      hintsUsed: data.hintsUsed || 0,
      hintsRemaining: data.hintsRemaining == null
        ? Math.max(0, FREE_HINTS - (data.hintsUsed || 0))
        : Math.max(0, data.hintsRemaining | 0),
      mistakes: Math.max(0, data.mistakes | 0),
      gameOver: !!data.gameOver,
      won: !!data.won,
      outcomeRecorded: !!data.outcomeRecorded,
      history: Array.isArray(data.history) ? data.history : [],
    };
    if (game.mistakes >= MAX_MISTAKES) {
      game.mistakes = MAX_MISTAKES;
      game.gameOver = true;
    }
    return game;
  }

  return {
    SIZE,
    DIFFICULTY,
    PEERS,
    MAX_MISTAKES,
    FREE_HINTS,
    idx, rowOf, colOf, boxOf, bit,
    countSolutions,
    solve,
    generatePuzzle,
    isValidComplete,
    conflicts,
    digitCounts,
    prunePeerNotes,
    createGame,
    resetPuzzle,
    selectCell,
    setNoteMode,
    toggleNoteMode,
    applyDigit,
    erase,
    undo,
    hint,
    isSolved,
    isGiven,
    isLocked,
    isWrongCell,
    serialize,
    deserialize,
  };
});
