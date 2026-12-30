/* Extra-vial entitlement: 1 free +1 empty vial per level. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VialsBoosts = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const FREE_BOOSTS_PER_GAME = 1;

  function createEntitlement() {
    return {
      boostsRemaining: FREE_BOOSTS_PER_GAME,
      source: "free",
    };
  }

  function remaining(entitlement) {
    const n = entitlement && entitlement.boostsRemaining;
    return Math.max(0, n == null ? 0 : n | 0);
  }

  function canGrant(entitlement) {
    return remaining(entitlement) > 0;
  }

  function consume(entitlement) {
    if (!canGrant(entitlement)) return false;
    entitlement.boostsRemaining = remaining(entitlement) - 1;
    return true;
  }

  function grant(entitlement, count) {
    if (!entitlement) return 0;
    entitlement.boostsRemaining = remaining(entitlement) + Math.max(0, count | 0);
    return entitlement.boostsRemaining;
  }

  function outOfBoostsCopy() {
    return {
      title: "Out of extra vials",
      body: "You've used your free extra vial for this level. Each new level includes 1 free extra vial.",
      note: "Extra vials are not available yet.",
    };
  }

  return {
    FREE_BOOSTS_PER_GAME,
    createEntitlement,
    remaining,
    canGrant,
    consume,
    grant,
    outOfBoostsCopy,
  };
});
