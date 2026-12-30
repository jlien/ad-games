/* Vials core: pour rules, win detection, hidden layers, corks, locks, undo. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VialsCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const CAPACITY = 4;

  const COLORS = [
    null,
    { id: 1, name: "Ruby", fill: "#e11d48", glow: "#fb7185", pattern: "dots" },
    { id: 2, name: "Amber", fill: "#d97706", glow: "#fbbf24", pattern: "stripes" },
    { id: 3, name: "Gold", fill: "#ca8a04", glow: "#fde047", pattern: "diamonds" },
    { id: 4, name: "Lime", fill: "#65a30d", glow: "#a3e635", pattern: "checks" },
    { id: 5, name: "Teal", fill: "#0d9488", glow: "#2dd4bf", pattern: "waves" },
    { id: 6, name: "Sky", fill: "#0284c7", glow: "#38bdf8", pattern: "dots" },
    { id: 7, name: "Indigo", fill: "#4f46e5", glow: "#818cf8", pattern: "stripes" },
    { id: 8, name: "Violet", fill: "#7c3aed", glow: "#c4b5fd", pattern: "diamonds" },
    { id: 9, name: "Pink", fill: "#db2777", glow: "#f9a8d4", pattern: "checks" },
    { id: 10, name: "Coral", fill: "#ea580c", glow: "#fdba74", pattern: "waves" },
    { id: 11, name: "Mint", fill: "#059669", glow: "#6ee7b7", pattern: "dots" },
    { id: 12, name: "Sand", fill: "#a8a29e", glow: "#e7e5e4", pattern: "stripes" },
    { id: 13, name: "Copper", fill: "#b45309", glow: "#fdba74", pattern: "diamonds" },
    { id: 14, name: "Ice", fill: "#67e8f9", glow: "#cffafe", pattern: "checks" },
  ];

  function cloneVial(vial) {
    return makeVial(vial.layers, vial.hidden, vial.corkNeed, vial.lockColor);
  }

  function cloneVials(vials) {
    return vials.map(cloneVial);
  }

  function makeVial(layers, hidden, corkNeed, lockColor) {
    const cols = (layers || []).slice();
    const hid = cols.map((_, i) => !!(hidden && hidden[i]));
    return {
      layers: cols,
      hidden: hid,
      corkNeed: corkNeed | 0,
      lockColor: lockColor | 0,
    };
  }

  function topColor(vial) {
    if (!vial.layers.length) return 0;
    return vial.layers[vial.layers.length - 1];
  }

  function topRun(vial) {
    if (!vial.layers.length) return 0;
    const color = topColor(vial);
    let n = 1;
    for (let i = vial.layers.length - 2; i >= 0; i--) {
      if (vial.layers[i] !== color) break;
      n++;
    }
    return n;
  }

  function freeSpace(vial) {
    return CAPACITY - vial.layers.length;
  }

  function isMono(vial) {
    if (!vial.layers.length) return true;
    const c = vial.layers[0];
    for (let i = 1; i < vial.layers.length; i++) if (vial.layers[i] !== c) return false;
    return true;
  }

  function isComplete(vial) {
    return vial.layers.length === CAPACITY && isMono(vial);
  }

  function revealAll(vial) {
    for (let i = 0; i < vial.hidden.length; i++) vial.hidden[i] = false;
  }

  function completedCount(vials) {
    let n = 0;
    for (let i = 0; i < vials.length; i++) if (isComplete(vials[i])) n++;
    return n;
  }

  function isSealed(vial, vials) {
    return (vial.corkNeed | 0) > 0 && completedCount(vials) < vial.corkNeed;
  }

  function revealTops(vials) {
    const revealed = [];
    for (let i = 0; i < vials.length; i++) {
      const v = vials[i];
      if (!v.layers.length) continue;
      const top = v.layers.length - 1;
      if (v.hidden[top]) {
        v.hidden[top] = false;
        revealed.push(i);
      }
    }
    return revealed;
  }

  function isWon(vials) {
    for (let i = 0; i < vials.length; i++) {
      const v = vials[i];
      if (!v.layers.length) continue;
      if (!isComplete(v)) return false;
    }
    return true;
  }

  function canPour(vials, from, to) {
    if (from === to) return false;
    if (from < 0 || to < 0 || from >= vials.length || to >= vials.length) return false;
    const src = vials[from];
    const dst = vials[to];
    if (!src.layers.length) return false;
    if (isSealed(src, vials) || isSealed(dst, vials)) return false;
    if (isComplete(src)) return false;
    const color = topColor(src);
    if (dst.lockColor && dst.lockColor !== color) return false;
    if (freeSpace(dst) <= 0) return false;
    if (dst.layers.length && topColor(dst) !== color) return false;
    return true;
  }

  function pourAmount(vials, from, to) {
    if (!canPour(vials, from, to)) return 0;
    return Math.min(topRun(vials[from]), freeSpace(vials[to]));
  }

  function applyPour(vials, from, to) {
    const amount = pourAmount(vials, from, to);
    if (!amount) return null;
    const src = vials[from];
    const dst = vials[to];
    const color = topColor(src);
    const movedHidden = [];
    for (let i = 0; i < amount; i++) {
      src.layers.pop();
      movedHidden.push(src.hidden.pop());
    }
    for (let i = movedHidden.length - 1; i >= 0; i--) {
      dst.layers.push(color);
      dst.hidden.push(movedHidden[i]);
    }
    const revealed = revealTops(vials);
    const completedNow = [];
    if (isComplete(dst)) {
      revealAll(dst);
      completedNow.push(to);
    }
    if (isComplete(src)) revealAll(src);
    const uncorked = [];
    const done = completedCount(vials);
    for (let i = 0; i < vials.length; i++) {
      if (vials[i].corkNeed && done >= vials[i].corkNeed) uncorked.push(i);
    }
    return {
      from,
      to,
      color,
      amount,
      revealed,
      completedNow,
      uncorked,
      won: isWon(vials),
    };
  }

  function legalMoves(vials) {
    const moves = [];
    for (let from = 0; from < vials.length; from++) {
      for (let to = 0; to < vials.length; to++) {
        if (!canPour(vials, from, to)) continue;
        const amount = pourAmount(vials, from, to);
        if (!amount) continue;
        moves.push({ from, to, amount, color: topColor(vials[from]) });
      }
    }
    return moves;
  }

  function usefulMoves(vials) {
    return legalMoves(vials).filter((m) => {
      const src = vials[m.from];
      const dst = vials[m.to];
      if (!dst.layers.length && isMono(src) && !dst.lockColor) return false;
      return true;
    });
  }

  function isStuck(vials) {
    if (isWon(vials)) return false;
    return usefulMoves(vials).length === 0 && legalMoves(vials).length === 0;
  }

  function hasAnyMove(vials) {
    return legalMoves(vials).length > 0;
  }

  function createGame(level) {
    const vials = cloneVials(level.vials);
    revealTops(vials);
    return {
      mode: level.mode || "campaign",
      levelId: level.id,
      seed: level.seed,
      band: level.band || "normal",
      colors: level.colors,
      vials,
      startVials: cloneVials(vials),
      moves: 0,
      history: [],
      selected: null,
      hintsRemaining: 1,
      boostsRemaining: 1,
      hintsUsed: 0,
      boostsUsed: 0,
      elapsedMs: 0,
      won: isWon(vials),
      outcomeRecorded: false,
      hintMove: null,
    };
  }

  function snapshot(game) {
    return {
      vials: cloneVials(game.vials),
      moves: game.moves,
      selected: game.selected,
      won: game.won,
    };
  }

  function pour(game, from, to) {
    if (!game || game.won) return null;
    const before = snapshot(game);
    const result = applyPour(game.vials, from, to);
    if (!result) return null;
    game.history.push(before);
    game.moves += 1;
    game.selected = null;
    game.hintMove = null;
    game.won = result.won;
    return result;
  }

  function undo(game) {
    if (!game || !game.history.length) return false;
    const prev = game.history.pop();
    game.vials = cloneVials(prev.vials);
    game.moves = prev.moves;
    game.selected = null;
    game.won = prev.won;
    game.hintMove = null;
    return true;
  }

  function restart(game, level) {
    const fresh = createGame(level);
    fresh.elapsedMs = 0;
    return fresh;
  }

  function addEmptyVial(game) {
    if (!game || game.won) return false;
    game.history.push(snapshot(game));
    game.vials.push(makeVial([]));
    game.selected = null;
    game.hintMove = null;
    return true;
  }

  function serialize(game) {
    return {
      mode: game.mode,
      levelId: game.levelId,
      seed: game.seed,
      band: game.band,
      colors: game.colors,
      vials: cloneVials(game.vials),
      startVials: cloneVials(game.startVials),
      moves: game.moves,
      history: game.history.map((h) => ({
        vials: cloneVials(h.vials),
        moves: h.moves,
        selected: h.selected,
        won: h.won,
      })),
      selected: game.selected,
      hintsRemaining: game.hintsRemaining,
      boostsRemaining: game.boostsRemaining,
      hintsUsed: game.hintsUsed,
      boostsUsed: game.boostsUsed,
      elapsedMs: game.elapsedMs,
      won: game.won,
      outcomeRecorded: game.outcomeRecorded,
    };
  }

  function deserialize(data) {
    if (!data || !data.vials) return null;
    const game = {
      mode: data.mode || "campaign",
      levelId: data.levelId,
      seed: data.seed,
      band: data.band || "normal",
      colors: data.colors,
      vials: cloneVials(data.vials),
      startVials: cloneVials(data.startVials || data.vials),
      moves: data.moves | 0,
      history: (data.history || []).map((h) => ({
        vials: cloneVials(h.vials),
        moves: h.moves | 0,
        selected: h.selected,
        won: !!h.won,
      })),
      selected: data.selected == null ? null : data.selected,
      hintsRemaining: data.hintsRemaining == null ? 1 : Math.max(0, data.hintsRemaining | 0),
      boostsRemaining: data.boostsRemaining == null ? 1 : Math.max(0, data.boostsRemaining | 0),
      hintsUsed: data.hintsUsed | 0,
      boostsUsed: data.boostsUsed | 0,
      elapsedMs: data.elapsedMs | 0,
      won: !!data.won,
      outcomeRecorded: !!data.outcomeRecorded,
      hintMove: null,
    };
    return game;
  }

  function publicView(vial, vials) {
    const layers = vial.layers.map((color, i) => ({
      color: vial.hidden[i] ? 0 : color,
      hidden: !!vial.hidden[i],
    }));
    return {
      layers,
      corkNeed: vial.corkNeed | 0,
      sealed: isSealed(vial, vials),
      lockColor: vial.lockColor | 0,
      complete: isComplete(vial),
    };
  }

  return {
    CAPACITY,
    COLORS,
    cloneVial,
    cloneVials,
    makeVial,
    topColor,
    topRun,
    freeSpace,
    isMono,
    isComplete,
    revealAll,
    completedCount,
    isSealed,
    revealTops,
    isWon,
    canPour,
    pourAmount,
    applyPour,
    legalMoves,
    usefulMoves,
    isStuck,
    hasAnyMove,
    createGame,
    pour,
    undo,
    restart,
    addEmptyVial,
    serialize,
    deserialize,
    publicView,
  };
});
