/* Original chunky low-poly vehicle tiers built from Three.js primitives. */
export function paintFor(tier, paintHex) {
  const stock = [
    { body: 0xc9842a, trim: 0xf3d48a, glass: 0x7dd3fc, accent: 0x7c4a12 },
    { body: 0xd9dee8, trim: 0xf8fafc, glass: 0x93c5fd, accent: 0x64748b },
    { body: 0xef4444, trim: 0xfecaca, glass: 0x67e8f9, accent: 0x7f1d1d },
    { body: 0x2563eb, trim: 0x93c5fd, glass: 0xe0f2fe, accent: 0x1e3a8a },
    { body: 0x111827, trim: 0x94a3b8, glass: 0xa5f3fc, accent: 0x22d3ee },
    { body: 0x0f172a, trim: 0x5eead4, glass: 0xccfbf1, accent: 0xf0abfc },
  ];
  const base = stock[Math.max(0, Math.min(5, tier | 0))];
  if (!paintHex) return base;
  const hex = typeof paintHex === "string" ? parseInt(paintHex.replace("#", ""), 16) : paintHex;
  return Object.assign({}, base, { body: hex });
}

function mat(THREE, color, extras) {
  return new THREE.MeshLambertMaterial(Object.assign({ color: color }, extras || {}));
}

function wheel(THREE, x, y, z, r, chrome) {
  const g = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(r, r, r * 0.55, 10), mat(THREE, 0x111827));
  tire.rotation.z = Math.PI / 2;
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.42, r * 0.42, r * 0.58, 8), mat(THREE, chrome ? 0xe5e7eb : 0x64748b));
  hub.rotation.z = Math.PI / 2;
  g.add(tire);
  g.add(hub);
  g.position.set(x, y, z);
  return g;
}

function rocketPod(THREE, x, scale) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * scale, 0.16 * scale, 0.7 * scale, 8), mat(THREE, 0x334155));
  body.rotation.x = Math.PI / 2;
  const nozzle = new THREE.Mesh(new THREE.ConeGeometry(0.14 * scale, 0.22 * scale, 8), mat(THREE, 0xf97316));
  nozzle.rotation.x = -Math.PI / 2;
  nozzle.position.z = -0.42 * scale;
  g.add(body);
  g.add(nozzle);
  g.position.set(x, 0.38, -1.15);
  return g;
}

export function buildCar(THREE, tier, paintHex, rocketLevel) {
  const t = Math.max(0, Math.min(5, tier | 0));
  const p = paintFor(t, paintHex);
  const car = new THREE.Group();
  const body = mat(THREE, p.body);
  const trim = mat(THREE, p.trim);
  const glass = mat(THREE, p.glass, { transparent: true, opacity: 0.85 });
  const accent = mat(THREE, p.accent);
  const dark = mat(THREE, 0x0b1220);

  const lengths = [2.3, 2.7, 2.55, 2.65, 2.8, 3.0];
  const widths = [1.15, 1.28, 1.32, 1.34, 1.38, 1.42];
  const heights = [0.55, 0.5, 0.42, 0.46, 0.4, 0.36];
  const L = lengths[t];
  const W = widths[t];
  const H = heights[t];

  const hull = new THREE.Mesh(new THREE.BoxGeometry(W, H, L), body);
  hull.position.y = 0.42;
  car.add(hull);

  if (t === 0) {
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(W * 0.72, 0.42, 0.7), trim);
    cabin.position.set(0, 0.82, -0.15);
    car.add(cabin);
    const boiler = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.7, 8), accent);
    boiler.rotation.x = Math.PI / 2;
    boiler.position.set(0, 0.7, 0.7);
    car.add(boiler);
  } else if (t === 1) {
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(W * 0.78, 0.4, 1.05), glass);
    cabin.position.set(0, 0.82, -0.1);
    car.add(cabin);
    const finL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, 0.55), trim);
    finL.position.set(-W * 0.48, 0.7, -0.95);
    const finR = finL.clone();
    finR.position.x *= -1;
    car.add(finL);
    car.add(finR);
  } else if (t === 2) {
    hull.scale.set(1, 0.9, 1);
    const wedge = new THREE.Mesh(new THREE.BoxGeometry(W * 0.92, 0.18, L * 0.7), body);
    wedge.position.set(0, 0.72, 0.15);
    wedge.rotation.x = -0.18;
    car.add(wedge);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(W * 0.7, 0.28, 0.8), glass);
    cabin.position.set(0, 0.78, -0.15);
    car.add(cabin);
    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(W * 0.9, 0.06, 0.22), accent);
    spoiler.position.set(0, 0.78, -L * 0.48);
    car.add(spoiler);
  } else if (t === 3) {
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(W * 0.74, 0.34, 0.95), glass);
    cabin.position.set(0, 0.8, -0.05);
    car.add(cabin);
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(W * 1.05, 0.1, L * 0.9), accent);
    skirt.position.y = 0.22;
    car.add(skirt);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(W * 0.95, 0.05, 0.28), dark);
    wing.position.set(0, 0.82, -L * 0.46);
    car.add(wing);
  } else if (t === 4) {
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(W * 0.68, 0.28, 0.9), glass);
    cabin.position.set(0, 0.74, -0.08);
    car.add(cabin);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.04, L * 0.9), accent);
    stripe.position.y = 0.64;
    car.add(stripe);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(W, 0.05, 0.3), trim);
    wing.position.set(0, 0.78, -L * 0.48);
    car.add(wing);
  } else {
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(W * 0.62, 0.24, 0.85), glass);
    cabin.position.set(0, 0.7, -0.05);
    car.add(cabin);
    const glow = new THREE.Mesh(new THREE.BoxGeometry(W * 0.9, 0.05, 0.18), accent);
    glow.position.set(0, 0.58, L * 0.42);
    car.add(glow);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(W * 1.05, 0.05, 0.34), trim);
    wing.position.set(0, 0.76, -L * 0.5);
    car.add(wing);
  }

  const lamp = mat(THREE, 0xfef9c3);
  const hl = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.08), lamp);
  hl.position.set(-W * 0.32, 0.46, L * 0.5);
  const hr = hl.clone();
  hr.position.x *= -1;
  car.add(hl);
  car.add(hr);

  const wr = 0.28 + t * 0.015;
  car.add(wheel(THREE, -W * 0.52, wr, L * 0.32, wr, t === 1 || t >= 4));
  car.add(wheel(THREE, W * 0.52, wr, L * 0.32, wr, t === 1 || t >= 4));
  car.add(wheel(THREE, -W * 0.52, wr, -L * 0.32, wr, t === 1 || t >= 4));
  car.add(wheel(THREE, W * 0.52, wr, -L * 0.32, wr, t === 1 || t >= 4));

  const podScale = 0.85 + (rocketLevel || 0) * 0.06 + t * 0.05;
  car.add(rocketPod(THREE, -0.32, podScale));
  car.add(rocketPod(THREE, 0.32, podScale));

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(1.15, 16),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32 }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  car.add(shadow);

  car.scale.setScalar(1.12);
  car.userData.tier = t;
  return car;
}
