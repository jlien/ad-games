/* Canvas 2D highway, hazards, gates, and six original vehicle silhouettes. */
(function (root, factory) {
  const Core = typeof module === "object" && module.exports ? require("./core.js") : root.RevlineCore;
  const Engine = typeof module === "object" && module.exports ? require("./engine.js") : root.RevlineEngine;
  const api = factory(Core, Engine);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.RevlineRender = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (Core, Engine) {
  "use strict";

  const CAR_PAINT = [
    { body: "#c9842a", trim: "#f3d48a", glass: "#7dd3fc", accent: "#7c4a12" },
    { body: "#d9dee8", trim: "#f8fafc", glass: "#93c5fd", accent: "#64748b" },
    { body: "#ef4444", trim: "#fecaca", glass: "#67e8f9", accent: "#7f1d1d" },
    { body: "#2563eb", trim: "#93c5fd", glass: "#e0f2fe", accent: "#1e3a8a" },
    { body: "#111827", trim: "#94a3b8", glass: "#a5f3fc", accent: "#22d3ee" },
    { body: "#0f172a", trim: "#5eead4", glass: "#ccfbf1", accent: "#f0abfc" },
  ];

  function roadMetrics(w, h) {
    const roadW = Math.min(w * 0.86, 420);
    const left = (w - roadW) / 2;
    return {
      left: left,
      width: roadW,
      right: left + roadW,
      playerY: h * 0.78,
      px: roadW / 18,
    };
  }

  function worldX(m, x) {
    return m.left + (x / 3) * m.width;
  }

  function worldY(m, run, z) {
    return m.playerY - (z - run.z) * m.px;
  }

  function drawSky(ctx, w, h, biome, t) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, biome.sky);
    g.addColorStop(0.45, biome.haze);
    g.addColorStop(1, "#0b0d12");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    for (let i = 0; i < 8; i++) {
      const y = ((t * 18 + i * 90) % (h + 40)) - 20;
      ctx.fillRect(0, y, w, 2);
    }
  }

  function drawRoad(ctx, w, h, m, run) {
    ctx.fillStyle = run.biome.shoulder;
    ctx.fillRect(m.left - 18, 0, m.width + 36, h);
    ctx.fillStyle = run.biome.road;
    ctx.fillRect(m.left, 0, m.width, h);

    ctx.strokeStyle = "rgba(255,255,255,0.18)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(m.left, 0);
    ctx.lineTo(m.left, h);
    ctx.moveTo(m.right, 0);
    ctx.lineTo(m.right, h);
    ctx.stroke();

    const dash = 28;
    const offset = (run.z * m.px) % (dash * 2);
    ctx.strokeStyle = run.biome.line;
    ctx.lineWidth = 4;
    ctx.setLineDash([dash, dash]);
    ctx.lineDashOffset = offset;
    for (let lane = 1; lane < 3; lane++) {
      const x = m.left + (lane / 3) * m.width;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    const speed = Engine.cruiseSpeed(run);
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 10; i++) {
      const x = m.left + 12 + ((i * 47 + run.z * 30) % (m.width - 24));
      const y = ((run.time * speed * 40 + i * 80) % (h + 40)) - 20;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 18 + speed);
      ctx.stroke();
    }
  }

  function roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function drawGate(ctx, x, y, obj) {
    const good = obj.type === "green";
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = good ? "rgba(45, 212, 191, 0.22)" : "rgba(248, 113, 113, 0.22)";
    ctx.strokeStyle = good ? "#5eead4" : "#fb7185";
    ctx.lineWidth = 3;
    roundRect(ctx, -34, -22, 68, 44, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = good ? "#ecfeff" : "#fff1f2";
    ctx.font = "700 11px ui-sans-serif, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(obj.label, 0, 0);
    ctx.restore();
  }

  function drawHazard(ctx, x, y, obj) {
    ctx.save();
    ctx.translate(x, y);
    if (obj.kind === "traffic") {
      ctx.fillStyle = "#f59e0b";
      roundRect(ctx, -16, -26, 32, 52, 8);
      ctx.fill();
      ctx.fillStyle = "#1f2937";
      ctx.fillRect(-12, -10, 24, 14);
      ctx.fillStyle = "#fde68a";
      ctx.fillRect(-12, 16, 8, 5);
      ctx.fillRect(4, 16, 8, 5);
    } else if (obj.kind === "barrier") {
      ctx.fillStyle = "#cbd5e1";
      ctx.fillRect(-28, -10, 56, 20);
      ctx.fillStyle = "#ef4444";
      ctx.fillRect(-28, -10, 12, 20);
      ctx.fillRect(4, -10, 12, 20);
    } else if (obj.kind === "spikes") {
      ctx.fillStyle = "#334155";
      ctx.fillRect(-30, -6, 60, 12);
      ctx.fillStyle = "#e2e8f0";
      for (let i = -24; i <= 24; i += 8) {
        ctx.beginPath();
        ctx.moveTo(i, 6);
        ctx.lineTo(i + 4, -12);
        ctx.lineTo(i + 8, 6);
        ctx.fill();
      }
    } else {
      ctx.fillStyle = obj.smashable ? "#a16207" : "#78716c";
      roundRect(ctx, -26, -16, 52, 32, 4);
      ctx.fill();
      ctx.strokeStyle = "#fde68a";
      ctx.strokeRect(-20, -10, 40, 20);
    }
    ctx.restore();
  }

  function drawPickup(ctx, x, y, obj) {
    ctx.save();
    ctx.translate(x, y);
    if (obj.type === "nitro") {
      ctx.fillStyle = "#22d3ee";
      ctx.beginPath();
      ctx.moveTo(0, -16);
      ctx.lineTo(12, 10);
      ctx.lineTo(-12, 10);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillStyle = "#fbbf24";
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#92400e";
      ctx.font = "700 10px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("¢", 0, 3);
    }
    ctx.restore();
  }

  function drawWheel(ctx, x, y, r, chrome) {
    ctx.fillStyle = "#0b0d12";
    ctx.beginPath();
    ctx.ellipse(x, y, r * 0.72, r, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = chrome ? "#e5e7eb" : "#64748b";
    ctx.beginPath();
    ctx.ellipse(x, y, r * 0.32, r * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawCar(ctx, x, y, tier, opts) {
    const t = Core.clamp(tier | 0, 0, 5);
    const paint = CAR_PAINT[t];
    const flash = opts && opts.flash;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.beginPath();
    ctx.ellipse(0, 28, 26, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    if (opts && opts.boost) {
      ctx.fillStyle = t >= 5 ? "rgba(94,234,212,0.55)" : "rgba(251,191,36,0.4)";
      ctx.beginPath();
      ctx.moveTo(-8, 30);
      ctx.lineTo(0, 58 + (opts.boost || 0) * 10);
      ctx.lineTo(8, 30);
      ctx.fill();
    } else {
      ctx.fillStyle = "rgba(148,163,184,0.35)";
      ctx.fillRect(-5, 28, 3, 10 + t);
      ctx.fillRect(3, 28, 3, 10 + t);
    }

    if (t === 0) {
      drawWheel(ctx, -18, -8, 9, false);
      drawWheel(ctx, 18, -8, 9, false);
      drawWheel(ctx, -18, 16, 9, false);
      drawWheel(ctx, 18, 16, 9, false);
      ctx.fillStyle = paint.body;
      roundRect(ctx, -16, -22, 32, 48, 6);
      ctx.fill();
      ctx.fillStyle = paint.glass;
      ctx.fillRect(-10, -8, 20, 12);
      ctx.fillStyle = paint.trim;
      ctx.beginPath();
      ctx.arc(-8, -20, 3, 0, Math.PI * 2);
      ctx.arc(8, -20, 3, 0, Math.PI * 2);
      ctx.fill();
    } else if (t === 1) {
      drawWheel(ctx, -20, -12, 10, true);
      drawWheel(ctx, 20, -12, 10, true);
      drawWheel(ctx, -20, 18, 10, true);
      drawWheel(ctx, 20, 18, 10, true);
      ctx.fillStyle = paint.body;
      roundRect(ctx, -18, -30, 36, 62, 10);
      ctx.fill();
      ctx.fillStyle = paint.accent;
      ctx.fillRect(-20, 22, 8, 10);
      ctx.fillRect(12, 22, 8, 10);
      ctx.fillStyle = paint.glass;
      roundRect(ctx, -12, -10, 24, 16, 4);
      ctx.fill();
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(-14, -28, 8, 4);
      ctx.fillRect(6, -28, 8, 4);
    } else if (t === 2) {
      drawWheel(ctx, -20, -10, 10, false);
      drawWheel(ctx, 20, -10, 10, false);
      drawWheel(ctx, -20, 18, 10, false);
      drawWheel(ctx, 20, 18, 10, false);
      ctx.fillStyle = paint.body;
      ctx.beginPath();
      ctx.moveTo(-16, 28);
      ctx.lineTo(-20, 4);
      ctx.lineTo(-12, -30);
      ctx.lineTo(12, -30);
      ctx.lineTo(20, 4);
      ctx.lineTo(16, 28);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = paint.glass;
      ctx.beginPath();
      ctx.moveTo(-10, -8);
      ctx.lineTo(-8, -22);
      ctx.lineTo(8, -22);
      ctx.lineTo(10, -8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = paint.accent;
      ctx.fillRect(-18, 20, 36, 5);
    } else if (t === 3) {
      drawWheel(ctx, -22, -8, 11, false);
      drawWheel(ctx, 22, -8, 11, false);
      drawWheel(ctx, -22, 18, 11, false);
      drawWheel(ctx, 22, 18, 11, false);
      ctx.fillStyle = paint.body;
      roundRect(ctx, -18, -28, 36, 58, 8);
      ctx.fill();
      ctx.fillStyle = paint.glass;
      roundRect(ctx, -12, -12, 24, 16, 4);
      ctx.fill();
      ctx.fillStyle = paint.accent;
      ctx.fillRect(-20, 18, 40, 6);
      ctx.fillRect(-8, 24, 16, 8);
    } else if (t === 4) {
      drawWheel(ctx, -22, -10, 11, true);
      drawWheel(ctx, 22, -10, 11, true);
      drawWheel(ctx, -22, 18, 11, true);
      drawWheel(ctx, 22, 18, 11, true);
      ctx.fillStyle = paint.body;
      ctx.beginPath();
      ctx.moveTo(-14, 30);
      ctx.quadraticCurveTo(-24, 0, -12, -32);
      ctx.lineTo(12, -32);
      ctx.quadraticCurveTo(24, 0, 14, 30);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = paint.glass;
      roundRect(ctx, -10, -16, 20, 14, 4);
      ctx.fill();
      ctx.strokeStyle = paint.accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-16, 8);
      ctx.lineTo(16, 8);
      ctx.stroke();
    } else {
      drawWheel(ctx, -23, -10, 12, true);
      drawWheel(ctx, 23, -10, 12, true);
      drawWheel(ctx, -23, 18, 12, true);
      drawWheel(ctx, 23, 18, 12, true);
      ctx.fillStyle = paint.body;
      ctx.beginPath();
      ctx.moveTo(-12, 32);
      ctx.lineTo(-22, 6);
      ctx.lineTo(-10, -34);
      ctx.lineTo(10, -34);
      ctx.lineTo(22, 6);
      ctx.lineTo(12, 32);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = paint.glass;
      ctx.beginPath();
      ctx.moveTo(-8, -6);
      ctx.lineTo(-6, -24);
      ctx.lineTo(6, -24);
      ctx.lineTo(8, -6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = paint.accent;
      ctx.fillRect(-18, 10, 36, 3);
      ctx.fillStyle = "#5eead4";
      ctx.fillRect(-10, -32, 20, 3);
    }

    ctx.fillStyle = "#fef9c3";
    ctx.fillRect(-12, -30 - (t > 1 ? 2 : 0), 6, 3);
    ctx.fillRect(6, -30 - (t > 1 ? 2 : 0), 6, 3);

    if (flash > 0) {
      ctx.strokeStyle = "rgba(255,255,255," + Math.min(1, flash * 2) + ")";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 34 + (1 - flash) * 18, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawParticles(ctx, particles) {
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawWorld(ctx, w, h, run, particles) {
    const m = roadMetrics(w, h);
    drawSky(ctx, w, h, run.biome, run.time);
    drawRoad(ctx, w, h, m, run);

    const items = run.phase === "bonus" ? [] : run.objects;
    for (let i = 0; i < items.length; i++) {
      const obj = items[i];
      if (obj.hit) continue;
      const y = worldY(m, run, obj.z);
      if (y < -40 || y > h + 40) continue;
      const x = worldX(m, obj.x);
      if (obj.type === "green" || obj.type === "red") drawGate(ctx, x, y, obj);
      else if (obj.type === "hazard") drawHazard(ctx, x, y, obj);
      else drawPickup(ctx, x, y, obj);
    }

    if (run.phase === "run" || run.phase === "bonus") {
      const fy = worldY(m, run, run.finishZ);
      if (fy > -20 && fy < h + 20) {
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        ctx.fillRect(m.left, fy, m.width, 8);
        ctx.fillStyle = "#0f172a";
        ctx.font = "800 12px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("FINISH", w / 2, fy - 8);
      }
    }

    if (run.phase === "bonus" || run.phase === "won") {
      for (let i = 0; i < run.bonus.length; i++) {
        const g = run.bonus[i];
        if (g.hit && run.phase !== "won") continue;
        const y = worldY(m, run, g.z);
        if (y < -40 || y > h + 40) continue;
        drawGate(ctx, worldX(m, Engine.LANE_X[g.lane]), y, { type: "green", label: g.label });
      }
    }

    const px = worldX(m, run.x);
    drawCar(ctx, px, m.playerY, run.tier, {
      flash: run.evolveFlash,
      boost: run.nitroT > 0 || run.tier >= 4 ? 1 : 0,
    });
    drawParticles(ctx, particles || []);
    return m;
  }

  function drawGarageCar(ctx, w, h, tier) {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#1e293b");
    g.addColorStop(1, "#0b1220");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    drawCar(ctx, w / 2, h / 2 + 6, tier, { boost: 0, flash: 0 });
  }

  return {
    roadMetrics,
    worldX,
    drawWorld,
    drawCar,
    drawGarageCar,
    CAR_PAINT,
  };
});
