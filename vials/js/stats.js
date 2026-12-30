/* Campaign, daily, and endless statistics for Vials. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VialsStats = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const STORAGE_KEY = "vials-stats-v1";

  function emptyStats() {
    return {
      levelsCleared: 0,
      highestLevel: 0,
      currentStreak: 0,
      bestStreak: 0,
      dailyStreak: 0,
      bestDailyStreak: 0,
      lastDailyKey: null,
      dailyCleared: {},
      bestMoves: {},
      bestTimes: {},
      endlessBest: 0,
      totalWins: 0,
      totalTimeMs: 0,
    };
  }

  function normalize(raw) {
    const stats = emptyStats();
    if (!raw || typeof raw !== "object") return stats;
    stats.levelsCleared = raw.levelsCleared | 0;
    stats.highestLevel = raw.highestLevel | 0;
    stats.currentStreak = raw.currentStreak | 0;
    stats.bestStreak = raw.bestStreak | 0;
    stats.dailyStreak = raw.dailyStreak | 0;
    stats.bestDailyStreak = raw.bestDailyStreak | 0;
    stats.lastDailyKey = raw.lastDailyKey || null;
    stats.dailyCleared = raw.dailyCleared && typeof raw.dailyCleared === "object" ? raw.dailyCleared : {};
    stats.bestMoves = raw.bestMoves && typeof raw.bestMoves === "object" ? raw.bestMoves : {};
    stats.bestTimes = raw.bestTimes && typeof raw.bestTimes === "object" ? raw.bestTimes : {};
    stats.endlessBest = raw.endlessBest | 0;
    stats.totalWins = raw.totalWins | 0;
    stats.totalTimeMs = raw.totalTimeMs | 0;
    return stats;
  }

  function bumpStreak(stats) {
    stats.currentStreak += 1;
    if (stats.currentStreak > stats.bestStreak) stats.bestStreak = stats.currentStreak;
  }

  function recordCampaignWin(stats, levelId, moves, elapsedMs) {
    const id = String(levelId);
    const first = !stats.bestMoves[id];
    stats.totalWins += 1;
    stats.totalTimeMs += Math.max(0, elapsedMs | 0);
    bumpStreak(stats);
    if (first) stats.levelsCleared += 1;
    if ((levelId | 0) > stats.highestLevel) stats.highestLevel = levelId | 0;
    const prevMoves = stats.bestMoves[id];
    const prevTime = stats.bestTimes[id];
    const newBestMoves = prevMoves == null || moves < prevMoves;
    const newBestTime = prevTime == null || elapsedMs < prevTime;
    if (newBestMoves) stats.bestMoves[id] = moves;
    if (newBestTime) stats.bestTimes[id] = elapsedMs;
    return { stats, first, newBestMoves, newBestTime };
  }

  function recordDailyWin(stats, dateKey, moves, elapsedMs) {
    stats.totalWins += 1;
    stats.totalTimeMs += Math.max(0, elapsedMs | 0);
    bumpStreak(stats);
    const already = !!stats.dailyCleared[dateKey];
    stats.dailyCleared[dateKey] = { moves, elapsedMs };
    if (!already) {
      if (stats.lastDailyKey) {
        const prev = new Date(stats.lastDailyKey + "T00:00:00");
        const cur = new Date(dateKey + "T00:00:00");
        const diff = Math.round((cur - prev) / 86400000);
        stats.dailyStreak = diff === 1 ? stats.dailyStreak + 1 : 1;
      } else {
        stats.dailyStreak = 1;
      }
      stats.lastDailyKey = dateKey;
      if (stats.dailyStreak > stats.bestDailyStreak) stats.bestDailyStreak = stats.dailyStreak;
    }
    return { stats, first: !already };
  }

  function recordEndlessWin(stats, round, elapsedMs) {
    stats.totalWins += 1;
    stats.totalTimeMs += Math.max(0, elapsedMs | 0);
    bumpStreak(stats);
    if ((round | 0) > stats.endlessBest) stats.endlessBest = round | 0;
    return stats;
  }

  function recordLoss(stats) {
    stats.currentStreak = 0;
    return stats;
  }

  function refreshDailyStreak(stats, todayKey) {
    if (!stats.lastDailyKey) return stats;
    if (stats.lastDailyKey === todayKey) return stats;
    const prev = new Date(stats.lastDailyKey + "T00:00:00");
    const cur = new Date(todayKey + "T00:00:00");
    const diff = Math.round((cur - prev) / 86400000);
    if (diff > 1) stats.dailyStreak = 0;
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

  return {
    STORAGE_KEY,
    emptyStats,
    normalize,
    recordCampaignWin,
    recordDailyWin,
    recordEndlessWin,
    recordLoss,
    refreshDailyStreak,
    load,
    save,
  };
});
