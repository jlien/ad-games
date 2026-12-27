/* Per-difficulty and overall Sudoku statistics. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.SudokuStats = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const DIFFICULTIES = ["easy", "medium", "hard", "expert"];
  const STORAGE_KEY = "sudoku-stats-v1";

  function emptyBucket() {
    return {
      started: 0,
      won: 0,
      lost: 0,
      bestMs: null,
      totalSolveMs: 0,
      currentStreak: 0,
      bestStreak: 0,
      mistakes: 0,
      perfect: 0,
    };
  }

  function emptyStats() {
    const stats = { overall: emptyBucket() };
    for (const diff of DIFFICULTIES) stats[diff] = emptyBucket();
    return stats;
  }

  function cloneBucket(bucket) {
    return Object.assign(emptyBucket(), bucket || {});
  }

  function normalize(raw) {
    const stats = emptyStats();
    if (!raw || typeof raw !== "object") return stats;
    stats.overall = cloneBucket(raw.overall);
    for (const diff of DIFFICULTIES) stats[diff] = cloneBucket(raw[diff]);
    return stats;
  }

  function winRate(bucket) {
    const done = (bucket.won || 0) + (bucket.lost || 0);
    if (!done) return 0;
    return Math.round((bucket.won / done) * 100);
  }

  function averageMs(bucket) {
    if (!bucket.won) return null;
    return Math.round((bucket.totalSolveMs || 0) / bucket.won);
  }

  function touch(stats, difficulty) {
    const diff = DIFFICULTIES.indexOf(difficulty) >= 0 ? difficulty : "medium";
    return { stats, diff, bucket: stats[diff], overall: stats.overall };
  }

  function recordStart(stats, difficulty) {
    const ctx = touch(stats, difficulty);
    ctx.bucket.started += 1;
    ctx.overall.started += 1;
    return stats;
  }

  function bumpStreak(bucket) {
    bucket.currentStreak += 1;
    if (bucket.currentStreak > bucket.bestStreak) bucket.bestStreak = bucket.currentStreak;
  }

  function recordWin(stats, difficulty, elapsedMs, mistakes) {
    const ctx = touch(stats, difficulty);
    const ms = Math.max(0, elapsedMs | 0);
    const miss = Math.max(0, mistakes | 0);
    const prevBest = ctx.bucket.bestMs;
    const newBest = prevBest == null || ms < prevBest;

    function apply(bucket) {
      bucket.won += 1;
      bucket.totalSolveMs += ms;
      bucket.mistakes += miss;
      if (miss === 0) bucket.perfect += 1;
      bumpStreak(bucket);
      if (bucket.bestMs == null || ms < bucket.bestMs) bucket.bestMs = ms;
    }

    apply(ctx.bucket);
    apply(ctx.overall);
    return { stats, newBest, bestMs: ctx.bucket.bestMs };
  }

  function recordLoss(stats, difficulty, mistakes) {
    const ctx = touch(stats, difficulty);
    const miss = Math.max(0, mistakes | 0);

    function apply(bucket) {
      bucket.lost += 1;
      bucket.mistakes += miss;
      bucket.currentStreak = 0;
    }

    apply(ctx.bucket);
    apply(ctx.overall);
    return stats;
  }

  function load(storage) {
    const store = storage || (typeof localStorage !== "undefined" ? localStorage : null);
    if (!store) return emptyStats();
    try {
      return normalize(JSON.parse(store.getItem(STORAGE_KEY) || "null"));
    } catch (e) {
      return emptyStats();
    }
  }

  function save(stats, storage) {
    const store = storage || (typeof localStorage !== "undefined" ? localStorage : null);
    if (!store) return;
    try { store.setItem(STORAGE_KEY, JSON.stringify(normalize(stats))); } catch (e) {}
  }

  function summarize(bucket) {
    const b = cloneBucket(bucket);
    return {
      started: b.started,
      won: b.won,
      lost: b.lost,
      bestMs: b.bestMs,
      averageMs: averageMs(b),
      winRate: winRate(b),
      currentStreak: b.currentStreak,
      bestStreak: b.bestStreak,
      mistakes: b.mistakes,
      perfect: b.perfect,
    };
  }

  return {
    DIFFICULTIES,
    STORAGE_KEY,
    emptyBucket,
    emptyStats,
    normalize,
    winRate,
    averageMs,
    recordStart,
    recordWin,
    recordLoss,
    load,
    save,
    summarize,
  };
});
