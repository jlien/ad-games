/* Campaign specs, reverse-scramble generator, daily and endless seeds. */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VialsLevels = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (root) {
  "use strict";

  const Core = root.VialsCore || (typeof require === "function" ? require("./core.js") : null);
  const Solver = root.VialsSolver || (typeof require === "function" ? require("./solver.js") : null);
  const Rng = root.VialsRng || (typeof require === "function" ? require("./rng.js") : null);

  const CAMPAIGN_COUNT = 60;

  function bandFor(n) {
    if (n % 10 === 0) return "super";
    if (n % 5 === 0) return "hard";
    if (n <= 12) return "easy";
    if (n <= 30) return "mid";
    return "late";
  }

  function specFor(n) {
    const band = bandFor(n);
    let colors;
    let empties = 2;
    let scramble;
    let hidden = 0;
    let corks = 0;
    let corkNeed = 2;
    let locks = 0;
    let noEmpty = false;

    if (n <= 3) colors = 2;
    else if (n <= 7) colors = 3;
    else if (n <= 12) colors = 4;
    else if (n <= 18) colors = 5;
    else if (n <= 24) colors = 6;
    else if (n <= 30) colors = 7;
    else if (n <= 36) colors = 8;
    else if (n <= 42) colors = 9;
    else if (n <= 48) colors = 10;
    else if (n <= 54) colors = 11;
    else colors = 12;

    scramble = 16 + n * 2 + colors * 6;
    if (n >= 10) hidden = Math.min(colors + 1, 2 + Math.floor((n - 10) / 4));
    if (n >= 16) corks = n >= 40 ? 2 : 1;
    if (n >= 16) corkNeed = n >= 35 ? 3 : 2;
    if (n >= 22) locks = n >= 45 ? 2 : 1;
    if (n === 28 || n === 40 || n === 52 || n === 58) noEmpty = true;

    if (band === "hard") {
      scramble += 8;
      hidden += n >= 10 ? 1 : 0;
      if (n >= 16) corks = Math.max(corks, 1);
      if (n >= 22) locks = Math.max(locks, 1);
    }
    if (band === "super") {
      scramble += 14;
      hidden += n >= 10 ? 2 : 0;
      corks = n >= 16 ? Math.max(corks, 2) : corks;
      locks = n >= 22 ? Math.max(locks, 1) : locks;
      if (n >= 50) {
        colors = Math.max(colors, 12);
        empties = 2;
      }
    }
    if (n >= 55) empties = 2;
    if (colors >= 12) empties = 2;

    return {
      id: n,
      colors,
      empties,
      scramble,
      hidden,
      corks,
      corkNeed,
      locks,
      noEmpty,
      band,
      maxNodes: colors >= 11 ? 160000 : colors >= 8 ? 120000 : 80000,
    };
  }

  function solvedVials(colors, empties) {
    const vials = [];
    for (let c = 1; c <= colors; c++) {
      vials.push(Core.makeVial([c, c, c, c]));
    }
    for (let i = 0; i < empties; i++) vials.push(Core.makeVial([]));
    return vials;
  }

  function topRunColor(vial) {
    return Core.topColor(vial);
  }

  function canReverse(vials, from, to, k) {
    const src = vials[from];
    const dst = vials[to];
    if (from === to) return false;
    if (src.layers.length < k || k < 1) return false;
    if (dst.layers.length + k > Core.CAPACITY) return false;
    const color = topRunColor(src);
    for (let i = 1; i < k; i++) {
      if (src.layers[src.layers.length - 1 - i] !== color) return false;
    }
    const remain = src.layers.length - k;
    if (remain > 0 && src.layers[remain - 1] !== color) return false;
    if (dst.layers.length && Core.topColor(dst) === color) return false;
    return true;
  }

  function applyReverse(vials, from, to, k) {
    const src = vials[from];
    const dst = vials[to];
    const moved = [];
    const movedHidden = [];
    for (let i = 0; i < k; i++) {
      moved.push(src.layers.pop());
      movedHidden.push(src.hidden.pop() || false);
    }
    for (let i = moved.length - 1; i >= 0; i--) {
      dst.layers.push(moved[i]);
      dst.hidden.push(movedHidden[i]);
    }
  }

  function reverseCandidates(vials) {
    const out = [];
    for (let from = 0; from < vials.length; from++) {
      if (!vials[from].layers.length) continue;
      const run = Core.topRun(vials[from]);
      for (let to = 0; to < vials.length; to++) {
        for (let k = 1; k <= run; k++) {
          if (canReverse(vials, from, to, k)) out.push({ from, to, k });
        }
      }
    }
    return out;
  }

  function scrambleBoard(colors, empties, steps, rand, keepEmpty) {
    const vials = solvedVials(colors, empties);
    let done = 0;
    let guard = 0;
    let last = null;
    while (done < steps && guard < steps * 30) {
      guard++;
      let cand = reverseCandidates(vials);
      if (keepEmpty) {
        const emptiesNow = vials.filter((v) => !v.layers.length).length;
        if (emptiesNow <= 1) cand = cand.filter((m) => vials[m.to].layers.length);
        else cand = cand.filter((m) => vials[m.to].layers.length || emptiesNow > 1);
      }
      const mixed = cand.filter((m) => vials[m.to].layers.length && m.k < vials[m.from].layers.length);
      if (mixed.length && rand() < 0.72) cand = mixed;
      if (last) cand = cand.filter((m) => !(m.from === last.to && m.to === last.from));
      if (!cand.length) {
        cand = reverseCandidates(vials);
        if (keepEmpty) {
          const emptiesNow = vials.filter((v) => !v.layers.length).length;
          if (emptiesNow <= 1) cand = cand.filter((m) => vials[m.to].layers.length);
        }
      }
      if (!cand.length) break;
      const move = rand.pick(cand);
      applyReverse(vials, move.from, move.to, move.k);
      last = move;
      done++;
    }
    return vials;
  }

  function ensureEmpties(vials, want, rand) {
    let guard = 0;
    while (vials.filter((v) => !v.layers.length).length < want && guard < 120) {
      guard++;
      const cand = reverseCandidates(vials).filter((m) => vials[m.from].layers.length === m.k);
      if (!cand.length) break;
      const move = rand.pick(cand);
      applyReverse(vials, move.from, move.to, move.k);
    }
  }

  function fillEmpties(vials, rand) {
    let guard = 0;
    while (vials.some((v) => !v.layers.length) && guard < 120) {
      guard++;
      let cand = reverseCandidates(vials).filter((m) => !vials[m.to].layers.length && vials[m.from].layers.length > m.k);
      if (!cand.length) {
        cand = reverseCandidates(vials).filter((m) => !vials[m.to].layers.length);
      }
      if (!cand.length) {
        cand = reverseCandidates(vials).filter((m) => vials[m.from].layers.length > 1);
      }
      if (!cand.length) break;
      const move = rand.pick(cand);
      applyReverse(vials, move.from, move.to, move.k);
    }
  }

  function applyHidden(vials, count, rand) {
    const spots = [];
    for (let i = 0; i < vials.length; i++) {
      while (vials[i].hidden.length < vials[i].layers.length) vials[i].hidden.push(false);
      vials[i].hidden.length = vials[i].layers.length;
      for (let h = 0; h < vials[i].layers.length - 1; h++) spots.push({ i, h });
    }
    const pick = rand.shuffle(spots).slice(0, Math.min(count, spots.length));
    for (const s of pick) vials[s.i].hidden[s.h] = true;
  }

  function applyCorks(vials, count, need, rand) {
    const idxs = [];
    for (let i = 0; i < vials.length; i++) {
      if (vials[i].layers.length && !Core.isComplete(vials[i])) idxs.push(i);
    }
    const pick = rand.shuffle(idxs).slice(0, Math.min(count, idxs.length));
    for (const i of pick) vials[i].corkNeed = need;
  }

  function applyLocks(vials, count, colors, rand) {
    const idxs = [];
    for (let i = 0; i < vials.length; i++) {
      if (!vials[i].corkNeed) idxs.push(i);
    }
    const empty = idxs.filter((i) => !vials[i].layers.length);
    const mono = idxs.filter((i) => vials[i].layers.length && Core.isMono(vials[i]));
    const pool = empty.concat(mono).concat(idxs);
    const used = {};
    let placed = 0;
    for (const i of pool) {
      if (placed >= count) break;
      if (used[i]) continue;
      used[i] = true;
      const v = vials[i];
      v.lockColor = v.layers.length ? v.layers[0] : (1 + rand.int(colors || 8));
      if (!v.lockColor) v.lockColor = 1;
      placed++;
    }
  }

  function packLevel(meta, vials, seed, solution) {
    return {
      id: meta.id,
      mode: meta.mode || "campaign",
      seed: seed,
      band: meta.band,
      colors: meta.colors,
      vials: Core.cloneVials(vials),
      solutionLength: solution ? solution.length : 0,
    };
  }

  function generateFromSpec(spec, seed) {
    const rand = Rng.create(seed);
    const minSolution = spec.colors <= 4
      ? Math.max(4, spec.colors + (spec.band === "easy" ? 0 : 2))
      : Math.max(8, spec.colors + (spec.band === "mid" ? 4 : 6));
    for (let attempt = 0; attempt < 80; attempt++) {
      const vials = scrambleBoard(
        spec.colors,
        spec.empties,
        spec.scramble + attempt,
        rand,
        !spec.noEmpty
      );
      if (spec.noEmpty) fillEmpties(vials, rand);
      else ensureEmpties(vials, Math.min(spec.empties, spec.colors <= 3 ? 1 : 2), rand);
      if (Core.isWon(vials)) continue;
      if (spec.hidden) applyHidden(vials, spec.hidden, rand);
      if (spec.corks) applyCorks(vials, spec.corks, spec.corkNeed, rand);
      if (spec.locks) applyLocks(vials, spec.locks, spec.colors, rand);
      Core.revealTops(vials);
      if (spec.noEmpty && vials.some((v) => !v.layers.length)) continue;
      if (!Core.hasAnyMove(vials)) continue;
      const solved = Solver.solve(vials, { maxNodes: spec.maxNodes || 80000 });
      if (!solved.ok) continue;
      if (solved.moves.length < minSolution) continue;
      if (!passesChallenge(spec, vials, solved.moves.length)) continue;
      return packLevel(spec, vials, seed + ":" + attempt, solved.moves);
    }
    return null;
  }

  function greedySolve(start, cap) {
    const vials = Core.cloneVials(start);
    for (let i = 0; i < cap; i++) {
      if (Core.isWon(vials)) return true;
      const moves = Core.usefulMoves(vials);
      const pool = moves.length ? moves : Core.legalMoves(vials);
      if (!pool.length) return false;
      pool.sort((a, b) => {
        const da = vials[a.to];
        const db = vials[b.to];
        const sa = (da.layers.length ? 8 : 1) + a.amount + (da.layers.length + a.amount === Core.CAPACITY ? 20 : 0);
        const sb = (db.layers.length ? 8 : 1) + b.amount + (db.layers.length + b.amount === Core.CAPACITY ? 20 : 0);
        return sb - sa;
      });
      Core.applyPour(vials, pool[0].from, pool[0].to);
    }
    return Core.isWon(vials);
  }

  function randomSolveRate(start, seed, trials, cap) {
    let wins = 0;
    for (let t = 0; t < trials; t++) {
      const rand = Rng.create(seed + "-r" + t);
      const vials = Core.cloneVials(start);
      let won = false;
      for (let i = 0; i < cap; i++) {
        if (Core.isWon(vials)) { won = true; break; }
        const moves = Core.legalMoves(vials);
        if (!moves.length) break;
        const move = rand.pick(moves);
        Core.applyPour(vials, move.from, move.to);
      }
      if (won || Core.isWon(vials)) wins++;
    }
    return wins / trials;
  }

  function passesChallenge(spec, vials, solutionLength) {
    const band = spec.band;
    const relax = spec.relax | 0;
    if (band === "easy") return true;
    if (spec.mode === "endless" && spec.colors <= 4) return true;
    if (spec.colors <= 4) return solutionLength >= 6;
    if (relax < 2 && greedySolve(vials, 220)) return false;
    if (band === "mid" && solutionLength < spec.colors + 5) return false;
    if ((band === "late" || band === "hard" || band === "super" || band === "daily") && solutionLength < spec.colors + 6) return false;
    if (relax < 1 && band === "mid") {
      if (randomSolveRate(vials, String(spec.id) + "-" + solutionLength, 8, 200) > 0.25) return false;
    }
    if (relax < 1 && (band === "late" || band === "super" || band === "hard" || band === "daily")) {
      if (randomSolveRate(vials, String(spec.id) + "-" + solutionLength, 6, 180) > 0.17) return false;
    }
    return true;
  }

  function campaignSeed(n) {
    return "vials-campaign-" + n;
  }

  function generateCampaignLevel(n) {
    const spec = specFor(n);
    spec.mode = "campaign";
    spec.id = n;
    return generateFromSpec(spec, campaignSeed(n));
  }

  function dailySpec(dateKey) {
    const rand = Rng.create("daily-spec-" + dateKey);
    const colors = 6 + rand.int(3);
    return {
      id: dateKey,
      mode: "daily",
      colors,
      empties: 2,
      scramble: 28 + colors * 3,
      hidden: 4,
      corks: 1,
      corkNeed: 2,
      locks: 1,
      noEmpty: false,
      band: "daily",
      maxNodes: 120000,
    };
  }

  function generateDaily(dateKey) {
    const key = dateKey || Rng.localDateKey();
    return generateFromSpec(dailySpec(key), "vials-daily-" + key);
  }

  function endlessSpec(round) {
    const n = Math.max(1, round | 0);
    const colors = Math.min(12, 3 + Math.floor((n - 1) / 2));
    return {
      id: n,
      mode: "endless",
      colors,
      empties: 2,
      scramble: 10 + n * 3 + colors * 2,
      hidden: n >= 4 ? Math.min(8, n - 2) : 0,
      corks: n >= 6 ? 1 : 0,
      corkNeed: 2,
      locks: n >= 8 ? 1 : 0,
      noEmpty: n >= 10 && n % 5 === 0,
      band: n >= 12 ? "late" : n >= 6 ? "mid" : "easy",
      maxNodes: 90000,
    };
  }

  function generateEndless(round, seed) {
    const spec = endlessSpec(round);
    return generateFromSpec(spec, seed || ("vials-endless-" + round + "-" + Date.now()));
  }

  function loadCampaign(data) {
    return data || (root.VialsCampaignData || (typeof require === "function" ? require("./campaign-data.js") : []));
  }

  function getCampaignLevel(n, data) {
    const list = loadCampaign(data);
    const found = list[n - 1];
    if (found) {
      return {
        id: found.id,
        mode: "campaign",
        seed: found.seed,
        band: found.band,
        colors: found.colors,
        vials: Core.cloneVials(found.vials),
        solutionLength: found.solutionLength,
      };
    }
    return generateCampaignLevel(n);
  }

  return {
    CAMPAIGN_COUNT,
    bandFor,
    specFor,
    generateFromSpec,
    generateCampaignLevel,
    generateDaily,
    generateEndless,
    getCampaignLevel,
    campaignSeed,
    dailySpec,
    endlessSpec,
  };
});
