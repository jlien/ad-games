  "use strict";

  const SAVE_KEY = "revline-save-v2";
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
    { id: "slingshot", name: "Slingshot", blurb: "Launch impulse and sweet-spot bonus." },
    { id: "engine", name: "Engine", blurb: "Top speed and hill-climbing torque." },
    { id: "wheels", name: "Wheels & Suspension", blurb: "Steering grip, terrain stability, clean landings." },
    { id: "rockets", name: "Rockets", blurb: "Thruster force and fuel capacity." },
    { id: "chassis", name: "Chassis", blurb: "Hull durability and obstacle smash power." },
  ];

  const PAINTS = [
    { id: "stock", name: "Factory", hex: null, unlock: "start" },
    { id: "grove", name: "Grove Green", hex: "#3f8f4a", unlock: "foothills" },
    { id: "ember", name: "Canyon Ember", hex: "#d4532a", unlock: "canyon" },
    { id: "frost", name: "Ridge Frost", hex: "#dbeafe", unlock: "alpine" },
    { id: "neon", name: "Skyway Neon", hex: "#22d3ee", unlock: "metro" },
    { id: "void", name: "Basin Violet", hex: "#a78bfa", unlock: "lunar" },
    { id: "gold", name: "Launch Gold", hex: "#f5c542", unlock: "coins", cost: 220 },
  ];

  const BIOMES = [
    { id: "foothills", name: "Foothills", blurb: "Sunlit green hills, wooden ramps, crate stacks.", unlockDistance: 0 },
    { id: "canyon", name: "Red Canyon", blurb: "Steep red-rock mesas, canyon jumps, dust haze.", unlockDistance: 280 },
    { id: "alpine", name: "Alpine Ridge", blurb: "Snowy slopes, ski-jump mega-ramps, pine trees.", unlockDistance: 320 },
    { id: "metro", name: "Metro Skyway", blurb: "Elevated highway hills, roadblocks, neon boost arches.", unlockDistance: 360 },
    { id: "lunar", name: "Lunar Basin", blurb: "Low-gravity craters, giant airtime leaps, starfield sky.", unlockDistance: 400 },
  ];

  const CHALLENGE_POOL = [
    { id: "sweet", title: "Launch in the slingshot sweet spot", reward: 70, kind: "sweet", target: 1 },
    { id: "jump2", title: "Land 2 clean jumps in one run", reward: 80, kind: "clean", target: 2 },
    { id: "smash4", title: "Smash 4 crates or barrels", reward: 75, kind: "smash", target: 4 },
    { id: "green3", title: "Drive through 3 evolution gates", reward: 85, kind: "green", target: 3 },
    { id: "rocket3", title: "Fire rockets 3 times in one run", reward: 65, kind: "rocket", target: 3 },
    { id: "dist300", title: "Travel 300 m in one run", reward: 90, kind: "distance", target: 300 },
    { id: "flip1", title: "Land a mid-air flip", reward: 110, kind: "flip", target: 1 },
    { id: "tier2", title: "Evolve to Wedge Turbo in one run", reward: 100, kind: "tier", target: 2 },
    { id: "ring2", title: "Fly through 2 boost rings", reward: 80, kind: "ring", target: 2 },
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
    return { slingshot: 0, engine: 0, wheels: 0, rockets: 0, chassis: 0 };
  }

  function garageCost(level) {
    const lv = Math.max(0, level | 0);
    return Math.round(38 * Math.pow(1.36, lv));
  }

  function garageDelta(stat, level) {
    const lv = Math.max(0, level | 0);
    if (stat === "slingshot") return { label: "+" + (lv * 7) + "% launch", next: "+7% launch" };
    if (stat === "engine") return { label: "+" + (lv * 6) + "% pace", next: "+6% pace" };
    if (stat === "wheels") return { label: "+" + (lv * 8) + "% grip", next: "+8% grip" };
    if (stat === "rockets") return { label: "+" + (lv * 9) + "% thrust", next: "+9% thrust" };
    return { label: "+" + (lv * 10) + " hull", next: "+10 hull" };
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
    const order = ["slingshot", "engine", "rockets", "wheels", "chassis"];
    let bought = 0;
    let guard = 0;
    while (guard++ < 48) {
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

  function biomeById(id) {
    for (let i = 0; i < BIOMES.length; i++) if (BIOMES[i].id === id) return BIOMES[i];
    return BIOMES[0];
  }

  function biomeIndex(id) {
    for (let i = 0; i < BIOMES.length; i++) if (BIOMES[i].id === id) return i;
    return 0;
  }

  function isBiomeUnlocked(save, id) {
    const idx = biomeIndex(id);
    if (idx <= 0) return true;
    return (save.unlockedBiome | 0) >= idx;
  }

  function paintById(id) {
    for (let i = 0; i < PAINTS.length; i++) if (PAINTS[i].id === id) return PAINTS[i];
    return PAINTS[0];
  }

  function isPaintUnlocked(save, id) {
    const paint = paintById(id);
    if (paint.unlock === "start") return true;
    if (paint.unlock === "coins") return (save.unlockedPaints || []).indexOf(id) !== -1;
    const need = biomeIndex(paint.unlock);
    return (save.clearedBiomes || []).indexOf(paint.unlock) !== -1 || (save.unlockedBiome | 0) > need;
  }

  function unlockPaint(save, id) {
    const paint = paintById(id);
    if (paint.unlock !== "coins") return false;
    if (isPaintUnlocked(save, id)) {
      save.paint = id;
      return true;
    }
    if ((save.coins | 0) < (paint.cost | 0)) return false;
    save.coins -= paint.cost | 0;
    if (!save.unlockedPaints) save.unlockedPaints = [];
    save.unlockedPaints.push(id);
    save.paint = id;
    return true;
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
      unlockedBiome: 0,
      clearedBiomes: [],
      bestDistance: { foothills: 0, canyon: 0, alpine: 0, metro: 0, lunar: 0 },
      endlessBest: 0,
      selectedBiome: "foothills",
      selectedTier: 0,
      paint: "stock",
      unlockedPaints: [],
      challenges: pickChallenges(1, []),
      claimedChallengeIds: [],
      runs: 0,
      wins: 0,
      bestYear: START_YEAR,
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
    save.unlockedBiome = clamp(raw.unlockedBiome | 0, 0, BIOMES.length - 1);
    save.clearedBiomes = Array.isArray(raw.clearedBiomes) ? raw.clearedBiomes.slice() : [];
    save.bestDistance = Object.assign({}, save.bestDistance, raw.bestDistance || {});
    save.endlessBest = Math.max(0, raw.endlessBest | 0);
    save.selectedBiome = biomeById(raw.selectedBiome).id;
    if (!isBiomeUnlocked(save, save.selectedBiome)) save.selectedBiome = "foothills";
    save.selectedTier = clamp(raw.selectedTier | 0, 0, 5);
    save.paint = paintById(raw.paint).id;
    save.unlockedPaints = Array.isArray(raw.unlockedPaints) ? raw.unlockedPaints.slice() : [];
    save.claimedChallengeIds = Array.isArray(raw.claimedChallengeIds) ? raw.claimedChallengeIds.slice() : [];
    save.runs = Math.max(0, raw.runs | 0);
    save.wins = Math.max(0, raw.wins | 0);
    save.bestYear = Math.max(START_YEAR, raw.bestYear | 0 || START_YEAR);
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
      if (ch.kind === "sweet") value = Math.max(value, stats.sweetLaunch ? 1 : 0);
      else if (ch.kind === "clean") value = Math.max(value, stats.cleanLands | 0);
      else if (ch.kind === "smash") value = Math.max(value, stats.smashes | 0);
      else if (ch.kind === "green") value = Math.max(value, stats.greenGates | 0);
      else if (ch.kind === "rocket") value = Math.max(value, stats.rocketUses | 0);
      else if (ch.kind === "distance") value = Math.max(value, Math.round(stats.distance || 0));
      else if (ch.kind === "flip") value = Math.max(value, stats.flips | 0);
      else if (ch.kind === "tier") value = Math.max(value, stats.maxTier | 0);
      else if (ch.kind === "ring") value = Math.max(value, stats.rings | 0);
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

  function applyRunResult(save, result) {
    save.runs = (save.runs | 0) + 1;
    applyRunToChallenges(save, result);
    const biome = (result && result.biome) || "foothills";
    const dist = Math.max(0, Math.round((result && result.distance) || 0));
    save.bestDistance[biome] = Math.max(save.bestDistance[biome] | 0, dist);
    save.bestYear = Math.max(save.bestYear | 0, (result && result.year) | 0);
    if (result && result.endless) {
      save.endlessBest = Math.max(save.endlessBest | 0, dist);
    }
    if (result && result.won) {
      save.wins = (save.wins | 0) + 1;
      save.coins += Math.max(0, result.payout | 0);
      if (save.clearedBiomes.indexOf(biome) === -1) save.clearedBiomes.push(biome);
      const idx = biomeIndex(biome);
      if (idx >= save.unlockedBiome && idx < BIOMES.length - 1) save.unlockedBiome = idx + 1;
      if (idx === BIOMES.length - 1) save.unlockedBiome = BIOMES.length - 1;
      PAINTS.forEach(function (p) {
        if (p.unlock === biome && save.unlockedPaints.indexOf(p.id) === -1 && p.id !== "stock") {
          save.unlockedPaints.push(p.id);
        }
      });
    } else if (result) {
      save.coins += Math.max(0, result.payout | 0);
      const next = BIOMES[biomeIndex(biome) + 1];
      if (next && dist >= next.unlockDistance) {
        save.unlockedBiome = Math.max(save.unlockedBiome | 0, biomeIndex(biome) + 1);
      }
    }
    return save;
  }

  function cratePayout(save) {
    const chassis = (save && save.garage && save.garage.chassis) | 0;
    return 70 + chassis * 8;
  }

export default {
    SAVE_KEY,
    MIN_YEAR,
    START_YEAR,
    MAX_GARAGE_LEVEL,
    TIERS,
    GARAGE_STATS,
    PAINTS,
    BIOMES,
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
    biomeById,
    biomeIndex,
    isBiomeUnlocked,
    paintById,
    isPaintUnlocked,
    unlockPaint,
    pickChallenges,
    defaultSave,
    normalizeSave,
    loadSave,
    writeSave,
    applyRunToChallenges,
    claimChallenge,
    applyRunResult,
    cratePayout,
  };
