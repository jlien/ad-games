/* Revline meta: tiers, garage, challenges, persistence. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.RevlineCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const SAVE_KEY = "revline-save-v1";
  const CAMPAIGN_STAGES = 20;
  const MIN_YEAR = 1910;
  const START_YEAR = 1925;
  const MAX_GARAGE_LEVEL = 12;

  const TIERS = [
    { id: 0, year: 1925, name: "1925 Brass Buggy", short: "Brass Buggy" },
    { id: 1, year: 1955, name: "1955 Chrome Cruiser", short: "Chrome Cruiser" },
    { id: 2, year: 1985, name: "1985 Wedge Turbo", short: "Wedge Turbo" },
    { id: 3, year: 2005, name: "2005 Street Tuner", short: "Street Tuner" },
    { id: 4, year: 2025, name: "2025 Carbon GT", short: "Carbon GT" },
    { id: 5, year: 2055, name: "2055 Pulse Hypercar", short: "Pulse Hypercar" },
  ];

  const GARAGE_STATS = [
    { id: "speed", name: "Speed", blurb: "Higher cruise speed and finish pace." },
    { id: "handling", name: "Handling", blurb: "Faster lane changes and tighter steering." },
    { id: "armor", name: "Armor", blurb: "More hull and less crash damage." },
    { id: "income", name: "Income", blurb: "More coins from pickups and finishes." },
  ];

  const CHALLENGE_POOL = [
    { id: "tier3", title: "Reach Tier 3 in one run", reward: 80, kind: "tier", target: 2 },
    { id: "green6", title: "Hit 6 green gates in one stage", reward: 70, kind: "green", target: 6 },
    { id: "coins200", title: "Earn 200 coins in one run", reward: 90, kind: "coins", target: 200 },
    { id: "tier4", title: "Reach Tier 4 in one run", reward: 110, kind: "tier", target: 3 },
    { id: "smash3", title: "Smash 3 roadblocks in one stage", reward: 75, kind: "smash", target: 3 },
    { id: "nitro4", title: "Hit 4 nitro pads in one run", reward: 65, kind: "nitro", target: 4 },
    { id: "green8", title: "Hit 8 green gates in one stage", reward: 100, kind: "green", target: 8 },
    { id: "coins320", title: "Earn 320 coins in one run", reward: 120, kind: "coins", target: 320 },
    { id: "tier5", title: "Reach Carbon GT in one run", reward: 140, kind: "tier", target: 4 },
  ];

  function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v));
  }

  function tierFromYear(year) {
    let tier = 0;
    for (let i = 0; i < TIERS.length; i++) {
      if (year >= TIERS[i].year) tier = i;
    }
    if (year < TIERS[0].year) tier = 0;
    return tier;
  }

  function tierInfo(tier) {
    return TIERS[clamp(tier | 0, 0, TIERS.length - 1)];
  }

  function nextTierYear(tier) {
    if (tier >= TIERS.length - 1) return TIERS[TIERS.length - 1].year + 12;
    return TIERS[tier + 1].year;
  }

  function prevTierYear(tier) {
    if (tier <= 0) return START_YEAR - 16;
    return TIERS[tier - 1].year;
  }

  function emptyGarage() {
    return { speed: 0, handling: 0, armor: 0, income: 0 };
  }

  function garageCost(level) {
    const lv = Math.max(0, level | 0);
    return Math.round(42 * Math.pow(1.38, lv));
  }

  function garageDelta(stat, level) {
    const lv = Math.max(0, level | 0);
    if (stat === "speed") return { label: "+" + (lv * 6) + "% cruise", next: "+6% cruise" };
    if (stat === "handling") return { label: "+" + (lv * 8) + "% steer", next: "+8% steer" };
    if (stat === "armor") return { label: "+" + (lv * 10) + " hull", next: "+10 hull" };
    return { label: "+" + (lv * 9) + "% coins", next: "+9% coins" };
  }

  function canBuy(save, stat) {
    if (!save || !GARAGE_STATS.some(function (s) { return s.id === stat; })) return false;
    const level = save.garage[stat] | 0;
    if (level >= MAX_GARAGE_LEVEL) return false;
    return (save.coins | 0) >= garageCost(level);
  }

  function buyUpgrade(save, stat) {
    if (!canBuy(save, stat)) return false;
    const level = save.garage[stat] | 0;
    save.coins -= garageCost(level);
    save.garage[stat] = level + 1;
    return true;
  }

  function autoSpendGarage(save) {
    const order = ["handling", "armor", "speed", "income"];
    let bought = 0;
    let guard = 0;
    while (guard++ < 40) {
      let pick = null;
      let bestCost = Infinity;
      for (let i = 0; i < order.length; i++) {
        const stat = order[i];
        if (!canBuy(save, stat)) continue;
        const cost = garageCost(save.garage[stat] | 0);
        if (cost < bestCost) {
          bestCost = cost;
          pick = stat;
        }
      }
      if (!pick) break;
      buyUpgrade(save, pick);
      bought++;
    }
    return bought;
  }

  function emptyChallengeSlot(def) {
    return {
      id: def.id,
      title: def.title,
      reward: def.reward,
      kind: def.kind,
      target: def.target,
      progress: 0,
      complete: false,
      claimed: false,
    };
  }

  function challengeById(id) {
    for (let i = 0; i < CHALLENGE_POOL.length; i++) {
      if (CHALLENGE_POOL[i].id === id) return CHALLENGE_POOL[i];
    }
    return CHALLENGE_POOL[0];
  }

  function pickChallenges(seed, claimedIds) {
    const claimed = claimedIds || [];
    const available = CHALLENGE_POOL.filter(function (c) {
      return claimed.indexOf(c.id) === -1;
    });
    const pool = available.length >= 3 ? available : CHALLENGE_POOL.slice();
    const start = Math.abs(seed | 0) % pool.length;
    const picked = [];
    for (let i = 0; i < pool.length && picked.length < 3; i++) {
      const def = pool[(start + i) % pool.length];
      if (picked.indexOf(def) === -1) picked.push(def);
    }
    while (picked.length < 3) picked.push(CHALLENGE_POOL[picked.length]);
    return picked.map(emptyChallengeSlot);
  }

  function defaultSave() {
    return {
      coins: 0,
      garage: emptyGarage(),
      unlockedStage: 1,
      campaignCleared: false,
      endlessBest: 0,
      challenges: pickChallenges(1, []),
      claimedChallengeIds: [],
      runs: 0,
      wins: 0,
    };
  }

  function normalizeSave(raw) {
    const save = defaultSave();
    if (!raw || typeof raw !== "object") return save;
    save.coins = Math.max(0, raw.coins | 0);
    save.garage = emptyGarage();
    GARAGE_STATS.forEach(function (s) {
      save.garage[s.id] = clamp(raw.garage && raw.garage[s.id] ? raw.garage[s.id] | 0 : 0, 0, MAX_GARAGE_LEVEL);
    });
    save.unlockedStage = clamp(raw.unlockedStage | 0 || 1, 1, CAMPAIGN_STAGES);
    save.campaignCleared = !!raw.campaignCleared;
    save.endlessBest = Math.max(0, raw.endlessBest | 0);
    save.claimedChallengeIds = Array.isArray(raw.claimedChallengeIds) ? raw.claimedChallengeIds.slice() : [];
    save.runs = Math.max(0, raw.runs | 0);
    save.wins = Math.max(0, raw.wins | 0);
    if (Array.isArray(raw.challenges) && raw.challenges.length === 3) {
      save.challenges = raw.challenges.map(function (c) {
        const def = challengeById(c.id);
        const slot = emptyChallengeSlot(def);
        slot.progress = Math.max(0, c.progress | 0);
        slot.complete = !!c.complete || slot.progress >= slot.target;
        slot.claimed = !!c.claimed;
        return slot;
      });
    } else {
      save.challenges = pickChallenges(save.runs + 1, save.claimedChallengeIds);
    }
    return save;
  }

  function loadSave(storage) {
    const store = storage || (typeof localStorage !== "undefined" ? localStorage : null);
    if (!store) return defaultSave();
    try {
      return normalizeSave(JSON.parse(store.getItem(SAVE_KEY) || "null"));
    } catch (e) {
      return defaultSave();
    }
  }

  function writeSave(save, storage) {
    const store = storage || (typeof localStorage !== "undefined" ? localStorage : null);
    if (!store) return save;
    try {
      store.setItem(SAVE_KEY, JSON.stringify(save));
    } catch (e) {}
    return save;
  }

  function applyRunToChallenges(save, runStats) {
    const stats = runStats || {};
    save.challenges.forEach(function (ch) {
      if (ch.claimed) return;
      let value = ch.progress | 0;
      if (ch.kind === "tier") value = Math.max(value, stats.maxTier | 0);
      else if (ch.kind === "green") value = Math.max(value, stats.greenGates | 0);
      else if (ch.kind === "coins") value = Math.max(value, stats.coins | 0);
      else if (ch.kind === "smash") value = Math.max(value, stats.smashes | 0);
      else if (ch.kind === "nitro") value = Math.max(value, stats.nitros | 0);
      ch.progress = value;
      ch.complete = value >= ch.target;
    });
    return save;
  }

  function claimChallenge(save, id) {
    const ch = save.challenges.find(function (c) { return c.id === id; });
    if (!ch || !ch.complete || ch.claimed) return 0;
    ch.claimed = true;
    save.coins += ch.reward | 0;
    if (save.claimedChallengeIds.indexOf(ch.id) === -1) save.claimedChallengeIds.push(ch.id);
    const allClaimed = save.challenges.every(function (c) { return c.claimed; });
    if (allClaimed) {
      save.challenges = pickChallenges((save.runs | 0) + save.claimedChallengeIds.length + 3, save.claimedChallengeIds);
    }
    return ch.reward | 0;
  }

  function applyStageResult(save, result) {
    save.runs = (save.runs | 0) + 1;
    applyRunToChallenges(save, result);
    if (result && result.won) {
      save.wins = (save.wins | 0) + 1;
      save.coins += Math.max(0, result.payout | 0);
      if (!result.endless) {
        const stage = result.stage | 0;
        if (stage >= save.unlockedStage && stage < CAMPAIGN_STAGES) save.unlockedStage = stage + 1;
        if (stage >= CAMPAIGN_STAGES) {
          save.campaignCleared = true;
          save.unlockedStage = CAMPAIGN_STAGES;
        }
      } else {
        save.endlessBest = Math.max(save.endlessBest | 0, result.wave | 0);
      }
    } else if (result && result.endless) {
      save.endlessBest = Math.max(save.endlessBest | 0, result.wave | 0);
      save.coins += Math.max(0, result.payout | 0);
    }
    return save;
  }

  function cratePayout(save) {
    const income = (save && save.garage && save.garage.income) | 0;
    return 70 + income * 8;
  }

  return {
    SAVE_KEY,
    CAMPAIGN_STAGES,
    MIN_YEAR,
    START_YEAR,
    MAX_GARAGE_LEVEL,
    TIERS,
    GARAGE_STATS,
    CHALLENGE_POOL,
    clamp,
    tierFromYear,
    tierInfo,
    nextTierYear,
    prevTierYear,
    emptyGarage,
    garageCost,
    garageDelta,
    canBuy,
    buyUpgrade,
    autoSpendGarage,
    pickChallenges,
    defaultSave,
    normalizeSave,
    loadSave,
    writeSave,
    applyRunToChallenges,
    claimChallenge,
    applyStageResult,
    cratePayout,
  };
});
