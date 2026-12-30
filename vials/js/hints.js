/* Hint entitlement: 1 free hint per level, with a grant hook for later rewards. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VialsHints = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const FREE_HINTS_PER_GAME = 1;

  function createEntitlement() {
    return {
      hintsRemaining: FREE_HINTS_PER_GAME,
      source: "free",
    };
  }

  function remaining(entitlement) {
    const n = entitlement && entitlement.hintsRemaining;
    return Math.max(0, n == null ? 0 : n | 0);
  }

  function canGrant(entitlement) {
    return remaining(entitlement) > 0;
  }

  function consume(entitlement) {
    if (!canGrant(entitlement)) return false;
    entitlement.hintsRemaining = remaining(entitlement) - 1;
    return true;
  }

  // Future rewarded-ad views or hint packs can call grant() without rewriting game state.
  function grant(entitlement, count) {
    if (!entitlement) return 0;
    entitlement.hintsRemaining = remaining(entitlement) + Math.max(0, count | 0);
    return entitlement.hintsRemaining;
  }

  function outOfHintsCopy() {
    return {
      title: "Out of free hints",
      body: "You've used your free hint for this level. Each new level includes 1 free hint.",
      note: "Extra hints are not available yet.",
    };
  }

  return {
    FREE_HINTS_PER_GAME,
    createEntitlement,
    remaining,
    canGrant,
    consume,
    grant,
    outOfHintsCopy,
  };
});
