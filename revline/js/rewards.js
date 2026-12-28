/* Reward entitlement: 1 free 2× payout boost and 1 free garage crate per daily reset. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.RevlineRewards = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const STORAGE_KEY = "revline-rewards-v1";
  const FREE_BOOSTS_PER_DAY = 1;
  const FREE_CRATES_PER_DAY = 1;

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function localDateKey(date) {
    const d = date instanceof Date ? date : new Date();
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }

  function createEntitlement(date) {
    return {
      day: localDateKey(date),
      boostsRemaining: FREE_BOOSTS_PER_DAY,
      cratesRemaining: FREE_CRATES_PER_DAY,
      source: "free",
    };
  }

  function remainingBoosts(entitlement) {
    const n = entitlement && entitlement.boostsRemaining;
    return Math.max(0, n == null ? 0 : n | 0);
  }

  function remainingCrates(entitlement) {
    const n = entitlement && entitlement.cratesRemaining;
    return Math.max(0, n == null ? 0 : n | 0);
  }

  function canGrantBoost(entitlement) {
    return remainingBoosts(entitlement) > 0;
  }

  function canGrantCrate(entitlement) {
    return remainingCrates(entitlement) > 0;
  }

  function consumeBoost(entitlement) {
    if (!canGrantBoost(entitlement)) return false;
    entitlement.boostsRemaining = remainingBoosts(entitlement) - 1;
    return true;
  }

  function consumeCrate(entitlement) {
    if (!canGrantCrate(entitlement)) return false;
    entitlement.cratesRemaining = remainingCrates(entitlement) - 1;
    return true;
  }

  // Future rewarded-ad views or IAP packs can call grantBoost/grantCrate.
  function grantBoost(entitlement, count) {
    if (!entitlement) return 0;
    entitlement.boostsRemaining = remainingBoosts(entitlement) + Math.max(0, count | 0);
    return entitlement.boostsRemaining;
  }

  function grantCrate(entitlement, count) {
    if (!entitlement) return 0;
    entitlement.cratesRemaining = remainingCrates(entitlement) + Math.max(0, count | 0);
    return entitlement.cratesRemaining;
  }

  function refreshDaily(entitlement, date) {
    const today = localDateKey(date);
    if (!entitlement || entitlement.day !== today) {
      return createEntitlement(date);
    }
    entitlement.boostsRemaining = remainingBoosts(entitlement);
    entitlement.cratesRemaining = remainingCrates(entitlement);
    return entitlement;
  }

  function memoryStorage(seed) {
    const map = Object.assign({}, seed || {});
    return {
      getItem: function (k) {
        return Object.prototype.hasOwnProperty.call(map, k) ? map[k] : null;
      },
      setItem: function (k, v) {
        map[k] = String(v);
      },
      removeItem: function (k) {
        delete map[k];
      },
      _dump: function () {
        return map;
      },
    };
  }

  function load(storage, date) {
    const store = storage || (typeof localStorage !== "undefined" ? localStorage : memoryStorage());
    let parsed = null;
    try {
      parsed = JSON.parse(store.getItem(STORAGE_KEY) || "null");
    } catch (e) {
      parsed = null;
    }
    const entitlement = refreshDaily(parsed, date);
    save(entitlement, store);
    return entitlement;
  }

  function save(entitlement, storage) {
    const store = storage || (typeof localStorage !== "undefined" ? localStorage : null);
    if (!store || !entitlement) return entitlement;
    try {
      store.setItem(STORAGE_KEY, JSON.stringify(entitlement));
    } catch (e) {}
    return entitlement;
  }

  function outOfBoostsCopy() {
    return {
      title: "Out of Free Boosts",
      body: "You've used today's free 2× Run Payout Boost.",
      note: "Future rewarded ads or upgrades will unlock more.",
    };
  }

  function outOfCratesCopy() {
    return {
      title: "Out of Free Crates",
      body: "You've opened today's free Garage Bonus Crate.",
      note: "Future rewarded ads or upgrades will unlock more.",
    };
  }

  function freeLabel(remaining) {
    return remaining > 0 ? "(" + remaining + " Free)" : "(0 Free)";
  }

  return {
    STORAGE_KEY,
    FREE_BOOSTS_PER_DAY,
    FREE_CRATES_PER_DAY,
    localDateKey,
    createEntitlement,
    remainingBoosts,
    remainingCrates,
    canGrantBoost,
    canGrantCrate,
    consumeBoost,
    consumeCrate,
    grantBoost,
    grantCrate,
    refreshDaily,
    memoryStorage,
    load,
    save,
    outOfBoostsCopy,
    outOfCratesCopy,
    freeLabel,
  };
});
