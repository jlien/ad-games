/* Deterministic mulberry32 RNG for stages, sims, and daily challenges. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.RevlineRng = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hashSeed(parts) {
    let h = 2166136261;
    const str = String(parts);
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function create(seed) {
    const rand = mulberry32(typeof seed === "number" ? seed >>> 0 : hashSeed(seed));
    return {
      next: rand,
      int: function (min, max) {
        return min + Math.floor(rand() * (max - min + 1));
      },
      pick: function (arr) {
        return arr[Math.floor(rand() * arr.length)];
      },
      chance: function (p) {
        return rand() < p;
      },
      range: function (min, max) {
        return min + rand() * (max - min);
      },
    };
  }

  return { mulberry32, hashSeed, create };
});
