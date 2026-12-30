/* Seeded PRNG (mulberry32) shared by generator, daily, and endless. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VialsRng = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function hashSeed(value) {
    const str = String(value == null ? "0" : value);
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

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

  function create(seed) {
    const rand = mulberry32(typeof seed === "number" ? seed >>> 0 : hashSeed(seed));
    rand.int = function (n) {
      return Math.floor(rand() * n);
    };
    rand.pick = function (arr) {
      return arr[rand.int(arr.length)];
    };
    rand.shuffle = function (arr) {
      const out = arr.slice();
      for (let i = out.length - 1; i > 0; i--) {
        const j = rand.int(i + 1);
        const tmp = out[i];
        out[i] = out[j];
        out[j] = tmp;
      }
      return out;
    };
    return rand;
  }

  function localDateKey(date) {
    const d = date instanceof Date ? date : new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  return { hashSeed, mulberry32, create, localDateKey };
});
