  "use strict";

  const MUTE_KEY = "revline-mute";
  let ctx = null;
  let master = null;
  let engine = null;
  let rocketNode = null;
  let muted = false;
  let unlocked = false;

  try {
    muted = typeof localStorage !== "undefined" && localStorage.getItem(MUTE_KEY) === "1";
  } catch (e) {}

  function ensure() {
    if (ctx) return ctx;
    const AC = typeof AudioContext !== "undefined" ? AudioContext : (typeof webkitAudioContext !== "undefined" ? webkitAudioContext : null);
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.22;
    master.connect(ctx.destination);
    return ctx;
  }

  function unlock() {
    const audio = ensure();
    if (!audio) return Promise.resolve(false);
    const resume = audio.state === "suspended" ? audio.resume() : Promise.resolve();
    return resume.then(function () {
      if (!unlocked) {
        const buf = audio.createBuffer(1, 1, audio.sampleRate);
        const src = audio.createBufferSource();
        src.buffer = buf;
        src.connect(master);
        src.start(0);
        unlocked = true;
      }
      startEngine();
      return audio.state === "running";
    }).catch(function () {
      return false;
    });
  }

  function setMuted(next) {
    muted = !!next;
    if (master) master.gain.value = muted ? 0 : 0.22;
    try { localStorage.setItem(MUTE_KEY, muted ? "1" : "0"); } catch (e) {}
    return muted;
  }

  function isMuted() {
    return muted;
  }

  function state() {
    return ctx ? ctx.state : "none";
  }

  function envGain(duration, peak) {
    const g = ctx.createGain();
    const now = ctx.currentTime;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(peak, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    g.connect(master);
    return g;
  }

  function tone(freq, duration, type, peak) {
    if (!ctx || muted) return;
    const osc = ctx.createOscillator();
    osc.type = type || "sine";
    osc.frequency.value = freq;
    osc.connect(envGain(duration, peak || 0.18));
    osc.start();
    osc.stop(ctx.currentTime + duration + 0.02);
  }

  function noiseBurst(duration, peak, hp) {
    if (!ctx || muted) return;
    const n = Math.floor(ctx.sampleRate * duration);
    const buf = ctx.createBuffer(1, n, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.value = hp || 400;
    src.connect(filter);
    filter.connect(envGain(duration, peak || 0.2));
    src.start();
  }

  function startEngine() {
    if (!ctx || engine) return;
    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc2.type = "triangle";
    osc.frequency.value = 62;
    osc2.frequency.value = 93;
    gain.gain.value = 0.0001;
    osc.connect(gain);
    osc2.connect(gain);
    gain.connect(master);
    osc.start();
    osc2.start();
    engine = { osc: osc, osc2: osc2, gain: gain };
  }

  function setEngine(tier, speed, racing) {
    if (!engine || !ctx) return;
    const t = Math.max(0, tier | 0);
    const base = 54 + t * 15 + speed * 1.55;
    const now = ctx.currentTime;
    engine.osc.frequency.setTargetAtTime(base, now, 0.08);
    engine.osc2.frequency.setTargetAtTime(base * 1.5, now, 0.08);
    engine.gain.gain.setTargetAtTime(racing && !muted ? 0.04 + t * 0.006 : 0.0001, now, 0.12);
  }

  function slingStretch(pull) {
    if (!ctx || muted) return;
    tone(140 + pull * 180, 0.05, "triangle", 0.05);
  }

  function slingSnap() {
    noiseBurst(0.12, 0.2, 500);
    tone(220, 0.1, "square", 0.1);
    tone(440, 0.14, "triangle", 0.08);
  }

  function rocket(on) {
    if (!ctx) return;
    if (on && !rocketNode) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.value = 90;
      gain.gain.value = muted ? 0 : 0.05;
      osc.connect(gain);
      gain.connect(master);
      osc.start();
      rocketNode = { osc: osc, gain: gain };
    } else if (!on && rocketNode) {
      try { rocketNode.osc.stop(); } catch (e) {}
      rocketNode = null;
    }
  }

  function whoosh() {
    noiseBurst(0.22, 0.16, 700);
    tone(320, 0.16, "sine", 0.06);
  }

  function thud() {
    noiseBurst(0.14, 0.2, 90);
    tone(80, 0.12, "triangle", 0.1);
  }

  function gate(good) {
    if (good) {
      tone(523, 0.12, "triangle", 0.16);
      tone(784, 0.16, "sine", 0.12);
    } else {
      tone(196, 0.18, "square", 0.1);
    }
  }

  function evolve() {
    tone(392, 0.12, "triangle", 0.14);
    setTimeout(function () { tone(523, 0.12, "triangle", 0.14); }, 70);
    setTimeout(function () { tone(659, 0.14, "triangle", 0.15); }, 140);
    setTimeout(function () { tone(784, 0.22, "sine", 0.16); }, 210);
  }

  function coin() {
    tone(988, 0.08, "square", 0.08);
    tone(1318, 0.1, "triangle", 0.07);
  }

  function smash() {
    noiseBurst(0.16, 0.22, 280);
    tone(140, 0.12, "square", 0.1);
  }

  function crash() {
    noiseBurst(0.28, 0.28, 120);
    tone(90, 0.22, "sawtooth", 0.12);
  }

  function win() {
    evolve();
    setTimeout(function () { tone(988, 0.28, "sine", 0.14); }, 280);
  }

  function fail() {
    tone(180, 0.3, "sawtooth", 0.12);
    tone(110, 0.4, "triangle", 0.1);
  }

export default {
    MUTE_KEY,
    unlock,
    setMuted,
    isMuted,
    state,
    setEngine,
    slingStretch,
    slingSnap,
    rocket,
    whoosh,
    thud,
    gate,
    evolve,
    coin,
    smash,
    crash,
    win,
    fail,
  };
