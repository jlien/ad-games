"use strict";

const fs = require("fs");
const path = require("path");
const Core = require("../js/core.js");
const Solver = require("../js/solver.js");
const Levels = require("../js/levels.js");

function serializeVial(v) {
  return {
    layers: v.layers.slice(),
    hidden: v.layers.map((_, i) => !!(v.hidden && v.hidden[i])),
    corkNeed: v.corkNeed | 0,
    lockColor: v.lockColor | 0,
  };
}

function main() {
  const out = [];
  for (let n = 1; n <= Levels.CAMPAIGN_COUNT; n++) {
    const t0 = Date.now();
    const spec = Levels.specFor(n);
    let level = null;
    for (let bump = 0; bump < 16 && !level; bump++) {
      const trySpec = Object.assign({}, spec, {
        scramble: spec.scramble + bump * 4,
        maxNodes: spec.maxNodes + bump * 20000,
        relax: bump >= 10 ? 2 : bump >= 6 ? 1 : 0,
      });
      trySpec.mode = "campaign";
      trySpec.id = n;
      level = Levels.generateFromSpec(trySpec, Levels.campaignSeed(n) + "-b" + bump);
    }
    if (!level) throw new Error("failed to generate level " + n);
    const check = Solver.solve(level.vials, { maxNodes: spec.maxNodes + 40000 });
    if (!check.ok) throw new Error("level " + n + " not solvable after pack");
    const packed = {
      id: n,
      seed: level.seed,
      band: spec.band,
      colors: spec.colors,
      vials: level.vials.map(serializeVial),
      solutionLength: check.moves.length,
    };
    out.push(packed);
    const vials = packed.vials.length;
    const hidden = packed.vials.reduce((s, v) => s + v.hidden.filter(Boolean).length, 0);
    const corks = packed.vials.filter((v) => v.corkNeed).length;
    const locks = packed.vials.filter((v) => v.lockColor).length;
    const empties = packed.vials.filter((v) => !v.layers.length).length;
    console.log(
      "L" + String(n).padStart(2, "0") +
      " " + spec.band.padEnd(6) +
      " c=" + spec.colors +
      " v=" + vials +
      " empty=" + empties +
      " hid=" + hidden +
      " cork=" + corks +
      " lock=" + locks +
      " sol=" + packed.solutionLength +
      " " + (Date.now() - t0) + "ms"
    );
  }

  const file = path.join(__dirname, "../js/campaign-data.js");
  const body =
    "/* Deterministic campaign boards verified solvable by VialsSolver. */\n" +
    "(function (root, factory) {\n" +
    "  const api = factory();\n" +
    "  if (typeof module === \"object\" && module.exports) module.exports = api;\n" +
    "  root.VialsCampaignData = api;\n" +
    "})(typeof globalThis !== \"undefined\" ? globalThis : this, function () {\n" +
    "  \"use strict\";\n" +
    "  return " + JSON.stringify(out) + ";\n" +
    "});\n";
  fs.writeFileSync(file, body);
  console.log("wrote " + file + " (" + out.length + " levels)");
}

main();
