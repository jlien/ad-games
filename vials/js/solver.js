/* Water-sort solver. Hidden layers are treated as known colors. */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VialsSolver = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (root) {
  "use strict";

  const Core = root.VialsCore || (typeof require === "function" ? require("./core.js") : null);

  function vialKey(vial, sealed) {
    return vial.layers.join(",") + "/" + (vial.corkNeed | 0) + "/" + (vial.lockColor | 0) + "/" + (sealed ? 1 : 0);
  }

  function stateKey(vials) {
    const done = Core.completedCount(vials);
    const parts = vials.map((v) => vialKey(v, (v.corkNeed | 0) > 0 && done < v.corkNeed));
    parts.sort();
    return parts.join("|");
  }

  function heuristic(vials) {
    let h = 0;
    for (let i = 0; i < vials.length; i++) {
      const v = vials[i];
      if (!v.layers.length) continue;
      let groups = 1;
      for (let k = 1; k < v.layers.length; k++) {
        if (v.layers[k] !== v.layers[k - 1]) groups++;
      }
      h += groups - 1;
      if (!(v.layers.length === Core.CAPACITY && Core.isMono(v))) h += 1;
    }
    return h;
  }

  function moveScore(vials, move) {
    const src = vials[move.from];
    const dst = vials[move.to];
    let score = move.amount * 3;
    if (dst.layers.length && Core.topColor(dst) === move.color) score += 18;
    if (!dst.layers.length) score -= 8;
    const destAfter = dst.layers.length + move.amount;
    if (destAfter === Core.CAPACITY) {
      const destMono = !dst.layers.length || Core.isMono(dst);
      if (destMono) score += 40;
    }
    if (Core.topRun(src) === src.layers.length && dst.layers.length) score += 10;
    if (dst.lockColor) score += 6;
    return score;
  }

  function orderedMoves(vials) {
    const moves = Core.usefulMoves(vials);
    const pool = moves.length ? moves : Core.legalMoves(vials);
    pool.sort((a, b) => moveScore(vials, b) - moveScore(vials, a));
    return pool;
  }

  function cloneApply(vials, move) {
    const next = Core.cloneVials(vials);
    Core.applyPour(next, move.from, move.to);
    return next;
  }

  function Heap() {
    this.a = [];
  }
  Heap.prototype.push = function (node) {
    const a = this.a;
    a.push(node);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].f < a[i].f || (a[p].f === a[i].f && a[p].g >= a[i].g)) break;
      const tmp = a[p];
      a[p] = a[i];
      a[i] = tmp;
      i = p;
    }
  };
  Heap.prototype.pop = function () {
    const a = this.a;
    const top = a[0];
    const last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        let s = i;
        const l = i * 2 + 1;
        const r = l + 1;
        if (l < a.length && (a[l].f < a[s].f || (a[l].f === a[s].f && a[l].g > a[s].g))) s = l;
        if (r < a.length && (a[r].f < a[s].f || (a[r].f === a[s].f && a[r].g > a[s].g))) s = r;
        if (s === i) break;
        const tmp = a[s];
        a[s] = a[i];
        a[i] = tmp;
        i = s;
      }
    }
    return top;
  };

  function solve(startVials, options) {
    const opts = options || {};
    const maxNodes = opts.maxNodes || 80000;
    const start = Core.cloneVials(startVials);
    Core.revealTops(start);
    if (Core.isWon(start)) return { ok: true, moves: [], nodes: 0 };

    const open = new Heap();
    open.push({ vials: start, g: 0, f: heuristic(start), path: [] });
    const seen = new Map();
    seen.set(stateKey(start), 0);
    let nodes = 0;

    while (open.a.length) {
      const node = open.pop();
      nodes++;
      if (nodes > maxNodes) return { ok: false, moves: [], nodes, reason: "limit" };

      const moves = orderedMoves(node.vials);
      for (let i = 0; i < moves.length; i++) {
        const move = moves[i];
        const next = cloneApply(node.vials, move);
        const g = node.g + 1;
        const key = stateKey(next);
        const prev = seen.get(key);
        if (prev != null && prev <= g) continue;
        seen.set(key, g);
        const path = node.path.concat([{ from: move.from, to: move.to }]);
        if (Core.isWon(next)) return { ok: true, moves: path, nodes };
        open.push({ vials: next, g, f: g + heuristic(next), path });
      }
    }
    return { ok: false, moves: [], nodes, reason: "unsolvable" };
  }

  function nextHint(vials, options) {
    const result = solve(vials, options);
    if (!result.ok || !result.moves.length) return null;
    return result.moves[0];
  }

  function isSolvable(vials, options) {
    return solve(vials, options).ok;
  }

  return { solve, nextHint, isSolvable, stateKey, heuristic };
});
