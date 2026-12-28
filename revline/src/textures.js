/* Offline procedural canvas textures: diffuse + bump/roughness, no network assets. */

function makeCanvas(w, h) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  return { canvas: canvas, ctx: canvas.getContext("2d") };
}

function hash(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function noise2(x, y) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const n00 = hash(x0 * 19.1 + y0 * 47.7);
  const n10 = hash((x0 + 1) * 19.1 + y0 * 47.7);
  const n01 = hash(x0 * 19.1 + (y0 + 1) * 47.7);
  const n11 = hash((x0 + 1) * 19.1 + (y0 + 1) * 47.7);
  return n00 + (n10 - n00) * sx + (n01 - n00) * sy + (n00 - n10 - n01 + n11) * sx * sy;
}

function fbm(x, y, oct) {
  let v = 0;
  let a = 0.5;
  let f = 1;
  for (let i = 0; i < oct; i++) {
    v += a * noise2(x * f, y * f);
    a *= 0.5;
    f *= 2.03;
  }
  return v;
}

function fillNoise(ctx, w, h, paint) {
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const c = paint(x, y, w, h);
      img.data[i] = c[0];
      img.data[i + 1] = c[1];
      img.data[i + 2] = c[2];
      img.data[i + 3] = c[3] == null ? 255 : c[3];
    }
  }
  ctx.putImageData(img, 0, 0);
}

function grayFrom(src) {
  const w = src.width;
  const h = src.height;
  const out = makeCanvas(w, h);
  const sctx = src.getContext("2d");
  const data = sctx.getImageData(0, 0, w, h).data;
  const img = out.ctx.createImageData(w, h);
  for (let i = 0; i < data.length; i += 4) {
    const g = (data[i] * 0.3 + data[i + 1] * 0.5 + data[i + 2] * 0.2) | 0;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = g;
    img.data[i + 3] = 255;
  }
  out.ctx.putImageData(img, 0, 0);
  return out.canvas;
}

function canvasTex(THREE, canvas, opts) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = opts && opts.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  if (opts && opts.repeat) tex.repeat.set(opts.repeat[0], opts.repeat[1]);
  return tex;
}

function roadCanvas(kind) {
  const w = 512;
  const h = 512;
  const { canvas, ctx } = makeCanvas(w, h);
  fillNoise(ctx, w, h, function (x, y) {
    const n = fbm(x * 0.035, y * 0.035, 5);
    const grain = fbm(x * 0.22, y * 0.22, 3);
    let r;
    let g;
    let b;
    if (kind === "dirt") {
      r = 92 + n * 48;
      g = 68 + n * 32;
      b = 42 + n * 18;
    } else if (kind === "canyon") {
      r = 98 + n * 42;
      g = 62 + n * 24;
      b = 48 + n * 16;
    } else if (kind === "snow") {
      r = 168 + n * 40;
      g = 176 + n * 38;
      b = 186 + n * 36;
    } else if (kind === "lunar") {
      r = 92 + n * 36;
      g = 94 + n * 34;
      b = 98 + n * 32;
    } else if (kind === "metro") {
      r = 28 + n * 18;
      g = 30 + n * 18;
      b = 38 + n * 22;
    } else {
      r = 52 + n * 22;
      g = 54 + n * 22;
      b = 58 + n * 22;
    }
    r += (grain - 0.5) * 18;
    g += (grain - 0.5) * 18;
    b += (grain - 0.5) * 18;
    const u = x / w;
    const wearL = Math.exp(-Math.pow((u - 0.34) * 18, 2));
    const wearR = Math.exp(-Math.pow((u - 0.66) * 18, 2));
    const wear = (wearL + wearR) * 16;
    r -= wear;
    g -= wear;
    b -= wear * 0.8;
    const shoulder = u < 0.08 || u > 0.92;
    if (shoulder) {
      if (kind === "snow") {
        r = 210;
        g = 216;
        b = 224;
      } else if (kind === "lunar") {
        r = 120;
        g = 122;
        b = 128;
      } else {
        r = 118;
        g = 92;
        b = 58;
      }
      const rumble = ((y / 18) | 0) % 2 === 0;
      if (rumble) {
        r = Math.min(255, r + 40);
        g = Math.min(255, g + 18);
      }
    }
    const lane = Math.abs(u - 0.5) < 0.012 && ((y / 28) | 0) % 2 === 0;
    if (lane) {
      r = 232;
      g = 214;
      b = 92;
    }
    const edgeL = Math.abs(u - 0.11) < 0.01;
    const edgeR = Math.abs(u - 0.89) < 0.01;
    if (edgeL || edgeR) {
      r = 226;
      g = 226;
      b = 220;
    }
    return [r, g, b];
  });
  return canvas;
}

function terrainCanvas(kind) {
  const w = 256;
  const h = 256;
  const { canvas, ctx } = makeCanvas(w, h);
  fillNoise(ctx, w, h, function (x, y) {
    const n = fbm(x * 0.04, y * 0.04, 5);
    const n2 = fbm(x * 0.12 + 8, y * 0.12, 3);
    if (kind === "canyon") {
      const strata = Math.sin(y * 0.18 + n * 4) * 0.5 + 0.5;
      return [120 + strata * 70 + n2 * 20, 48 + strata * 28, 32 + n * 16];
    }
    if (kind === "alpine") {
      const rock = n > 0.55;
      if (rock) return [118 + n2 * 30, 122 + n2 * 28, 128 + n * 20];
      return [214 + n * 20, 222 + n * 18, 230 + n2 * 12];
    }
    if (kind === "metro") {
      const panel = ((x / 32) | 0) + ((y / 32) | 0);
      const seam = x % 32 < 2 || y % 32 < 2;
      const base = seam ? 38 : 58 + (panel % 2) * 8;
      return [base, base + 2, base + 10];
    }
    if (kind === "lunar") {
      const crater = Math.pow(Math.max(0, 0.55 - Math.hypot((x % 64) - 32, (y % 64) - 32) / 32), 1.4);
      const v = 88 + n * 40 - crater * 36;
      return [v, v + 2, v + 6];
    }
    const dirt = n2 > 0.62;
    if (dirt) return [92 + n * 24, 70 + n * 16, 40];
    return [62 + n * 28, 104 + n * 36, 42 + n2 * 16];
  });
  return canvas;
}

function rampCanvas() {
  const w = 256;
  const h = 256;
  const { canvas, ctx } = makeCanvas(w, h);
  fillNoise(ctx, w, h, function (x, y) {
    const brush = fbm(x * 0.4, y * 0.02, 3);
    let r = 118 + brush * 30;
    let g = 122 + brush * 28;
    let b = 128 + brush * 26;
    const stripe = ((x + y) / 22) | 0;
    if (stripe % 2 === 0 && y > 18 && y < h - 18) {
      r = 214;
      g = 168;
      b = 28;
    }
    if (x < 10 || x > w - 11) {
      r = 80;
      g = 220;
      b = 255;
    }
    return [r, g, b];
  });
  return canvas;
}

function woodCanvas() {
  const { canvas, ctx } = makeCanvas(256, 256);
  fillNoise(ctx, 256, 256, function (x, y) {
    const grain = fbm(x * 0.02, y * 0.18, 4);
    const ring = Math.sin(y * 0.2 + grain * 6) * 0.5 + 0.5;
    return [118 + ring * 50, 74 + ring * 28, 36 + grain * 12];
  });
  ctx.strokeStyle = "#5a3414";
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 240, 240);
  ctx.beginPath();
  ctx.moveTo(8, 8);
  ctx.lineTo(248, 248);
  ctx.moveTo(248, 8);
  ctx.lineTo(8, 248);
  ctx.stroke();
  return canvas;
}

function coneCanvas() {
  const { canvas, ctx } = makeCanvas(128, 128);
  ctx.fillStyle = "#f97316";
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(0, 36, 128, 18);
  ctx.fillRect(0, 78, 128, 18);
  return canvas;
}

function concreteCanvas() {
  const { canvas, ctx } = makeCanvas(256, 256);
  fillNoise(ctx, 256, 256, function (x, y) {
    const n = fbm(x * 0.08, y * 0.08, 4);
    const stain = fbm(x * 0.03 + 4, y * 0.03, 3);
    const v = 118 + n * 36 - stain * 18;
    return [v, v - 2, v - 6];
  });
  return canvas;
}

function drumCanvas() {
  const { canvas, ctx } = makeCanvas(256, 256);
  fillNoise(ctx, 256, 256, function (x, y) {
    const n = fbm(x * 0.1, y * 0.04, 3);
    const rust = fbm(x * 0.05 + 2, y * 0.05, 3);
    return [150 + n * 30 - rust * 40, 62 + n * 16, 28 + rust * 10];
  });
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(0, 48, 256, 22);
  ctx.fillRect(0, 168, 256, 22);
  ctx.fillStyle = "#111827";
  ctx.font = "bold 28px sans-serif";
  ctx.fillText("OIL", 92, 140);
  return canvas;
}

function rubberCanvas() {
  const { canvas, ctx } = makeCanvas(128, 128);
  fillNoise(ctx, 128, 128, function (x, y) {
    const tread = ((y / 8) | 0) % 2 === 0 ? 18 : 8;
    const n = fbm(x * 0.2, y * 0.2, 2);
    const v = 16 + tread + n * 10;
    return [v, v, v + 2];
  });
  return canvas;
}

function shadowCanvas() {
  const { canvas, ctx } = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  g.addColorStop(0, "rgba(0,0,0,0.55)");
  g.addColorStop(0.45, "rgba(0,0,0,0.22)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return canvas;
}

export function buildTextureBank(THREE) {
  const roadKinds = {
    foothills: "asphalt",
    canyon: "canyon",
    alpine: "snow",
    metro: "metro",
    lunar: "lunar",
  };
  const bank = {
    roads: {},
    terrains: {},
    ramp: null,
    wood: null,
    cone: null,
    concrete: null,
    drum: null,
    rubber: null,
    shadow: null,
  };
  Object.keys(roadKinds).forEach(function (biome) {
    const diffuse = roadCanvas(roadKinds[biome]);
    bank.roads[biome] = {
      map: canvasTex(THREE, diffuse, { repeat: [1, 18] }),
      bump: canvasTex(THREE, grayFrom(diffuse), { linear: true, repeat: [1, 18] }),
    };
  });
  ["foothills", "canyon", "alpine", "metro", "lunar"].forEach(function (biome) {
    const diffuse = terrainCanvas(biome);
    bank.terrains[biome] = {
      map: canvasTex(THREE, diffuse, { repeat: [10, 28] }),
      bump: canvasTex(THREE, grayFrom(diffuse), { linear: true, repeat: [10, 28] }),
    };
  });
  const ramp = rampCanvas();
  bank.ramp = {
    map: canvasTex(THREE, ramp, { repeat: [1, 2] }),
    bump: canvasTex(THREE, grayFrom(ramp), { linear: true, repeat: [1, 2] }),
  };
  bank.wood = canvasTex(THREE, woodCanvas());
  bank.cone = canvasTex(THREE, coneCanvas());
  bank.concrete = canvasTex(THREE, concreteCanvas());
  bank.drum = canvasTex(THREE, drumCanvas());
  bank.rubber = canvasTex(THREE, rubberCanvas(), { repeat: [2, 2] });
  bank.shadow = canvasTex(THREE, shadowCanvas());
  bank.shadow.wrapS = bank.shadow.wrapT = THREE.ClampToEdgeWrapping;
  return bank;
}
