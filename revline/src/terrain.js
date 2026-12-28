import Rng from "./rng.js";
import Core from "./core.js";
  "use strict";

  const ROAD_HALF = 4.6;
  const EDGE_X = 5.35;
  const RAMP_HALF = 2.55;
  const DT = 1 / 60;

  const BIOME_PHYS = {
    foothills: {
      id: "foothills",
      name: "Foothills",
      finish: 392,
      gravity: 22,
      hillAmp: 2.6,
      hillFreq: 0.031,
      hillAmp2: 1.15,
      hillFreq2: 0.017,
      crest: 7.4,
      gapWidth: 16.5,
      rampH: 2.35,
      rampLen: 11,
      sky: 0x8ec8f0,
      haze: 0xcfe8b8,
      fog: 0xb7d7a4,
      ground: 0x5d8a3c,
      road: 0x4b5563,
      shoulder: 0x8a6a3a,
      accent: 0xf59e0b,
      sun: 0xfff1c9,
    },
    canyon: {
      id: "canyon",
      name: "Red Canyon",
      finish: 424,
      gravity: 23,
      hillAmp: 3.4,
      hillFreq: 0.027,
      hillAmp2: 1.4,
      hillFreq2: 0.014,
      crest: 8.2,
      gapWidth: 19.5,
      rampH: 2.8,
      rampLen: 12,
      sky: 0xe39a62,
      haze: 0xc46a3a,
      fog: 0xc47a52,
      ground: 0xa3472a,
      road: 0x5a463c,
      shoulder: 0x7a3b28,
      accent: 0xfb923c,
      sun: 0xffd0a1,
    },
    alpine: {
      id: "alpine",
      name: "Alpine Ridge",
      finish: 456,
      gravity: 21.5,
      hillAmp: 3.8,
      hillFreq: 0.024,
      hillAmp2: 1.6,
      hillFreq2: 0.013,
      crest: 9.0,
      gapWidth: 20.5,
      rampH: 3.4,
      rampLen: 14,
      sky: 0xb9d7f2,
      haze: 0xe8f2fb,
      fog: 0xd7e6f2,
      ground: 0xd9e6ef,
      road: 0x64748b,
      shoulder: 0x94a3b8,
      accent: 0x7dd3fc,
      sun: 0xf8fafc,
    },
    metro: {
      id: "metro",
      name: "Metro Skyway",
      finish: 488,
      gravity: 22.5,
      hillAmp: 2.9,
      hillFreq: 0.029,
      hillAmp2: 1.2,
      hillFreq2: 0.016,
      crest: 8.0,
      gapWidth: 19.0,
      rampH: 2.6,
      rampLen: 12,
      sky: 0x1b1530,
      haze: 0x312e81,
      fog: 0x1e1b4b,
      ground: 0x1f2937,
      road: 0x111827,
      shoulder: 0x4c1d95,
      accent: 0x22d3ee,
      sun: 0xa5b4fc,
    },
    lunar: {
      id: "lunar",
      name: "Lunar Basin",
      finish: 520,
      gravity: 9.4,
      hillAmp: 3.1,
      hillFreq: 0.022,
      hillAmp2: 1.5,
      hillFreq2: 0.012,
      crest: 8.6,
      gapWidth: 26,
      rampH: 3.1,
      rampLen: 13,
      sky: 0x050510,
      haze: 0x111827,
      fog: 0x0b1020,
      ground: 0x6b7280,
      road: 0x4b5563,
      shoulder: 0x374151,
      accent: 0xc4b5fd,
      sun: 0xe5e7eb,
    },
  };

  function biomePhys(id) {
    return BIOME_PHYS[id] || BIOME_PHYS.foothills;
  }

  function hashPhase(seed, biome) {
    const rng = Rng.create((seed >>> 0) * 10007 + Core.biomeIndex(biome) * 9176 + 17);
    return {
      p1: rng.range(0, Math.PI * 2),
      p2: rng.range(0, Math.PI * 2),
      rng: rng,
    };
  }

  function baseHeight(phys, phase, z) {
    const hills =
      phys.hillAmp * Math.sin(z * phys.hillFreq + phase.p1) +
      phys.hillAmp2 * Math.sin(z * phys.hillFreq2 + phase.p2);
    const crestZ = Math.max(0, z);
    const crest = crestZ < 28 ? phys.crest * Math.pow(1 - crestZ / 28, 1.35) : 0;
    return 2.4 + hills + crest;
  }

  function rampLift(track, z) {
    let lift = 0;
    for (let i = 0; i < track.ramps.length; i++) {
      const r = track.ramps[i];
      if (z >= r.z0 && z <= r.z1) {
        const t = (z - r.z0) / Math.max(0.001, r.z1 - r.z0);
        lift = Math.max(lift, r.height * t * t);
      }
    }
    return lift;
  }

  function gapAt(track, z) {
    for (let i = 0; i < track.gaps.length; i++) {
      const g = track.gaps[i];
      if (z >= g.z0 && z <= g.z1) return g;
    }
    return null;
  }

  function rampAt(track, z) {
    for (let i = 0; i < track.ramps.length; i++) {
      const r = track.ramps[i];
      if (z >= r.z0 && z <= r.z1 + 0.4) return r;
    }
    return null;
  }

  function heightAt(track, z) {
    if (gapAt(track, z)) return null;
    return baseHeight(track.phys, track.phase, z) + rampLift(track, z);
  }

  function slopeAt(track, z) {
    const dz = 0.55;
    const h1 = heightAt(track, z - dz);
    const h2 = heightAt(track, z + dz);
    if (h1 == null || h2 == null) {
      const h = heightAt(track, z);
      if (h == null) return 0;
      const hb = heightAt(track, z - dz);
      if (hb == null) return 0;
      return (h - hb) / dz;
    }
    return (h2 - h1) / (dz * 2);
  }

  function onRampCenter(track, z, x) {
    const ramp = rampAt(track, z);
    if (!ramp) return false;
    return Math.abs(x - ramp.x) <= RAMP_HALF;
  }

  function groundHeight(track, z, x) {
    const gap = gapAt(track, z);
    if (gap) return null;
    let h = baseHeight(track.phys, track.phase, z);
    const ramp = rampAt(track, z);
    if (ramp && Math.abs(x - ramp.x) <= RAMP_HALF) {
      h += rampLift(track, z);
    }
    return h;
  }

  function addObj(list, obj) {
    list.push(obj);
    return obj;
  }

  function buildTrack(opts) {
    const biomeId = (opts && opts.biome) || "foothills";
    const phys = biomePhys(biomeId);
    const seed = ((opts && opts.seed) >>> 0) || 1;
    const endless = !!(opts && opts.endless);
    const wave = Math.max(1, (opts && opts.wave) | 0 || 1);
    const phase = hashPhase(seed + wave * 19, biomeId);
    const rng = phase.rng;
    const finish = endless ? phys.finish + 40 + wave * 18 : phys.finish;
    const ramps = [];
    const gaps = [];
    const objects = [];

    const gapCount = endless ? 5 + Math.min(4, wave) : 4 + Core.biomeIndex(biomeId);
    let cursor = 78;
    for (let i = 0; i < gapCount; i++) {
      const zRamp = cursor + rng.range(0, 8);
      const ramp = {
        z0: zRamp,
        z1: zRamp + phys.rampLen,
        height: phys.rampH + rng.range(-0.15, 0.25),
        x: rng.range(-0.55, 0.55),
      };
      const gap = {
        z0: ramp.z1 + 0.35,
        z1: ramp.z1 + 0.35 + phys.gapWidth + rng.range(-0.6, 1.1),
        rim: 0,
      };
      ramps.push(ramp);
      gaps.push(gap);
      addObj(objects, {
        type: "ring",
        kind: "ring",
        z: (gap.z0 + gap.z1) * 0.5,
        x: ramp.x,
        yOff: 3.4 + phys.rampH * 0.35,
        hit: false,
        label: "BOOST",
      });
      cursor = gap.z1 + 42 + rng.range(0, 10);
      if (cursor > finish - 50) break;
    }

    const gateZs = [];
    for (let z = 36; z < finish - 24; z += 38 + rng.range(0, 8)) {
      if (gapAt({ gaps: gaps }, z) || rampAt({ ramps: ramps }, z)) continue;
      gateZs.push(z);
    }
    gateZs.forEach(function (z, i) {
      const x = rng.range(-1.6, 1.6);
      const kinds = [
        { kind: "years12", label: "+12 YRS" },
        { kind: "years18", label: "+18 YRS" },
        { kind: "tier", label: "+1 TIER" },
        { kind: "fuel", label: "FUEL" },
        { kind: "coins2", label: "×2 COINS" },
      ];
      const spec = kinds[i % kinds.length];
      addObj(objects, {
        type: "green",
        kind: spec.kind,
        label: spec.label,
        z: z,
        x: x,
        hit: false,
      });
    });

    for (let z = 48; z < finish - 18; z += 22 + rng.range(0, 7)) {
      if (gapAt({ gaps: gaps }, z)) continue;
      const side = rng.chance(0.5) ? -1 : 1;
      addObj(objects, {
        type: "smash",
        kind: rng.pick(["crate", "barrel", "fence", "cone"]),
        z: z,
        x: rng.range(-2.4, 2.4),
        hit: false,
      });
      addObj(objects, {
        type: "hazard",
        kind: rng.pick(["boulder", "wall", "spikes", "rust"]),
        z: z + 6,
        x: side * rng.range(3.7, 5.05),
        hit: false,
      });
      if (rng.chance(0.38)) {
        addObj(objects, {
          type: "hazard",
          kind: rng.pick(["boulder", "wall", "spikes"]),
          z: z + 11,
          x: rng.range(-1.5, 1.5),
          hit: false,
        });
      }
    }

    for (let z = 30; z < finish - 12; z += 16) {
      if (gapAt({ gaps: gaps }, z)) continue;
      addObj(objects, {
        type: "coins",
        kind: "coins",
        z: z,
        x: rng.range(-1.2, 1.2),
        hit: false,
        count: 3,
      });
    }

    objects.sort(function (a, b) { return a.z - b.z; });

    const track = {
      biome: biomeId,
      phys: phys,
      phase: { p1: phase.p1, p2: phase.p2 },
      seed: seed,
      endless: endless,
      wave: wave,
      finishZ: finish,
      length: finish + 18,
      ramps: ramps,
      gaps: gaps,
      objects: objects,
    };
    gaps.forEach(function (g) {
      g.rim = baseHeight(phys, track.phase, g.z0 - 0.2);
    });
    return track;
  }

export default {
    ROAD_HALF,
    EDGE_X,
    RAMP_HALF,
    DT,
    BIOME_PHYS,
    biomePhys,
    baseHeight,
    rampLift,
    gapAt,
    rampAt,
    heightAt,
    slopeAt,
    onRampCenter,
    groundHeight,
    buildTrack,
  };
