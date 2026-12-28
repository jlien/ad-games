/* Sculpted procedural vehicles for all 6 evolution tiers. */

export function paintFor(tier, paintHex) {
  const stock = [
    { body: 0xc9842a, trim: 0xf3d48a, glass: 0x1e293b, accent: 0x7c4a12 },
    { body: 0xd9dee8, trim: 0xf8fafc, glass: 0x1e3a5f, accent: 0x64748b },
    { body: 0xef4444, trim: 0xfecaca, glass: 0x0f172a, accent: 0x7f1d1d },
    { body: 0x2563eb, trim: 0x93c5fd, glass: 0x0b1220, accent: 0x1e3a8a },
    { body: 0x111827, trim: 0x94a3b8, glass: 0x082f49, accent: 0x22d3ee },
    { body: 0x0f172a, trim: 0x5eead4, glass: 0x042f2e, accent: 0xf0abfc },
  ];
  const base = stock[Math.max(0, Math.min(5, tier | 0))];
  if (!paintHex) return base;
  const hex = typeof paintHex === "string" ? parseInt(paintHex.replace("#", ""), 16) : paintHex;
  return Object.assign({}, base, { body: hex });
}

function paintMat(THREE, color) {
  return new THREE.MeshPhysicalMaterial({
    color: color,
    metalness: 0.72,
    roughness: 0.28,
    clearcoat: 1.0,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.25,
  });
}

function trimMat(THREE, color) {
  return new THREE.MeshPhysicalMaterial({
    color: color,
    metalness: 0.88,
    roughness: 0.22,
    clearcoat: 0.6,
    envMapIntensity: 1.4,
  });
}

function glassMat(THREE, color) {
  return new THREE.MeshPhysicalMaterial({
    color: color,
    metalness: 0.12,
    roughness: 0.06,
    transparent: true,
    opacity: 0.62,
    envMapIntensity: 1.8,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  });
}

function rubberMat(THREE, map) {
  return new THREE.MeshStandardMaterial({
    color: 0x1a1a1a,
    map: map || null,
    roughness: 0.92,
    metalness: 0.04,
  });
}

function alloyMat(THREE) {
  return new THREE.MeshPhysicalMaterial({
    color: 0xd6dbe3,
    metalness: 1.0,
    roughness: 0.18,
    clearcoat: 0.4,
    envMapIntensity: 1.6,
  });
}

function darkMat(THREE) {
  return new THREE.MeshStandardMaterial({ color: 0x0b1220, metalness: 0.4, roughness: 0.5 });
}

function makeWheel(THREE, radius, width, rubber, alloy) {
  const steer = new THREE.Group();
  const spin = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 16), rubber);
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  spin.add(tire);
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, width * 0.72, 16), alloy);
  rim.rotation.z = Math.PI / 2;
  spin.add(rim);
  for (let i = 0; i < 6; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(width * 0.18, radius * 1.05, radius * 0.12), alloy);
    spoke.rotation.x = (i / 6) * Math.PI;
    spin.add(spoke);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.16, radius * 0.16, width * 0.8, 10), alloy);
  hub.rotation.z = Math.PI / 2;
  spin.add(hub);
  steer.add(spin);
  steer.userData.spin = spin;
  steer.userData.radius = radius;
  return steer;
}

function rocketPod(THREE, x, scale, alloy, dark) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.11 * scale, 0.14 * scale, 0.72 * scale, 12), dark);
  body.rotation.x = Math.PI / 2;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.13 * scale, 0.025 * scale, 8, 14), alloy);
  ring.position.z = -0.28 * scale;
  const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.08 * scale, 0.15 * scale, 0.2 * scale, 12), alloy);
  nozzle.rotation.x = Math.PI / 2;
  nozzle.position.z = -0.42 * scale;
  const glow = new THREE.Mesh(
    new THREE.CircleGeometry(0.08 * scale, 12),
    new THREE.MeshBasicMaterial({ color: 0xfb923c, transparent: true, opacity: 0.0 }),
  );
  glow.position.z = -0.53 * scale;
  g.add(body);
  g.add(ring);
  g.add(nozzle);
  g.add(glow);
  g.position.set(x, 0.4, -1.18);
  g.userData.glow = glow;
  return g;
}

export function buildCar(THREE, tier, paintHex, rocketLevel, maps) {
  const t = Math.max(0, Math.min(5, tier | 0));
  const p = paintFor(t, paintHex);
  const root = new THREE.Group();
  const heading = new THREE.Group();
  const attitude = new THREE.Group();
  root.add(heading);
  heading.add(attitude);

  const body = paintMat(THREE, p.body);
  const trim = trimMat(THREE, p.trim);
  const glass = glassMat(THREE, p.glass);
  const accent = trimMat(THREE, p.accent);
  const dark = darkMat(THREE);
  const rubber = rubberMat(THREE, maps && maps.rubber);
  const alloy = alloyMat(THREE);

  const lengths = [2.35, 2.75, 2.58, 2.68, 2.86, 3.08];
  const widths = [1.18, 1.3, 1.34, 1.36, 1.4, 1.46];
  const heights = [0.58, 0.52, 0.42, 0.46, 0.4, 0.34];
  const L = lengths[t];
  const W = widths[t];
  const H = heights[t];

  const hull = new THREE.Mesh(new THREE.BoxGeometry(W * 0.92, H * 0.72, L * 0.78), body);
  hull.position.set(0, 0.38, -0.04);
  hull.castShadow = true;
  attitude.add(hull);

  const hood = new THREE.Mesh(new THREE.BoxGeometry(W * 0.86, H * 0.38, L * 0.34), body);
  hood.position.set(0, 0.46, L * 0.28);
  hood.rotation.x = -0.18 - t * 0.015;
  hood.castShadow = true;
  attitude.add(hood);

  const nose = new THREE.Mesh(new THREE.BoxGeometry(W * 0.78, H * 0.28, L * 0.16), body);
  nose.position.set(0, 0.4, L * 0.46);
  nose.rotation.x = -0.28;
  attitude.add(nose);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(W * 0.88, H * 0.22, L * 0.22), body);
  deck.position.set(0, 0.5, -L * 0.36);
  deck.rotation.x = 0.12;
  attitude.add(deck);

  const fenderL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, L * 0.72), body);
  fenderL.position.set(-W * 0.5, 0.4, 0);
  const fenderR = fenderL.clone();
  fenderR.position.x *= -1;
  attitude.add(fenderL);
  attitude.add(fenderR);

  const cabinH = t === 0 ? 0.46 : 0.28 + (5 - t) * 0.02;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(W * 0.7, cabinH, t === 0 ? 0.72 : 0.92), body);
  cabin.position.set(0, 0.62 + cabinH * 0.35, t === 2 ? -0.16 : -0.08);
  cabin.castShadow = true;
  attitude.add(cabin);

  const windshield = new THREE.Mesh(new THREE.BoxGeometry(W * 0.62, cabinH * 0.72, 0.06), glass);
  windshield.position.set(0, cabin.position.y + 0.02, cabin.position.z + (t === 0 ? 0.34 : 0.44));
  windshield.rotation.x = -0.42;
  attitude.add(windshield);

  const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(W * 0.58, cabinH * 0.62, 0.05), glass);
  rearGlass.position.set(0, cabin.position.y, cabin.position.z - (t === 0 ? 0.34 : 0.44));
  rearGlass.rotation.x = 0.38;
  attitude.add(rearGlass);

  const sideGlassL = new THREE.Mesh(new THREE.BoxGeometry(0.04, cabinH * 0.55, 0.7), glass);
  sideGlassL.position.set(-W * 0.35, cabin.position.y, cabin.position.z);
  const sideGlassR = sideGlassL.clone();
  sideGlassR.position.x *= -1;
  attitude.add(sideGlassL);
  attitude.add(sideGlassR);

  if (t === 0) {
    const boiler = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.72, 12), trim);
    boiler.rotation.x = Math.PI / 2;
    boiler.position.set(0, 0.7, 0.62);
    attitude.add(boiler);
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.28, 8), dark);
    stack.position.set(0, 0.92, 0.78);
    attitude.add(stack);
  } else if (t === 1) {
    const finL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.32, 0.58), trim);
    finL.position.set(-W * 0.5, 0.72, -L * 0.38);
    const finR = finL.clone();
    finR.position.x *= -1;
    attitude.add(finL);
    attitude.add(finR);
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(W * 0.92, 0.1, 0.12), trim);
    bumper.position.set(0, 0.28, L * 0.5);
    attitude.add(bumper);
  } else if (t === 2) {
    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(W * 0.92, 0.05, 0.24), accent);
    spoiler.position.set(0, 0.78, -L * 0.48);
    attitude.add(spoiler);
    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.22), dark);
    intake.position.set(0, 0.7, 0.1);
    attitude.add(intake);
  } else if (t === 3) {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(W * 1.06, 0.08, L * 0.86), accent);
    skirt.position.y = 0.2;
    attitude.add(skirt);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(W * 0.96, 0.04, 0.28), dark);
    wing.position.set(0, 0.8, -L * 0.46);
    attitude.add(wing);
  } else if (t === 4) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, L * 0.86), accent);
    stripe.position.y = 0.62;
    attitude.add(stripe);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(W, 0.04, 0.3), trim);
    wing.position.set(0, 0.76, -L * 0.48);
    attitude.add(wing);
  } else {
    const glow = new THREE.Mesh(
      new THREE.BoxGeometry(W * 0.88, 0.04, 0.16),
      new THREE.MeshStandardMaterial({ color: p.accent, emissive: p.accent, emissiveIntensity: 1.4 }),
    );
    glow.position.set(0, 0.56, L * 0.42);
    attitude.add(glow);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(W * 1.06, 0.04, 0.34), trim);
    wing.position.set(0, 0.74, -L * 0.5);
    attitude.add(wing);
  }

  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xfff4d2,
    emissive: 0xffe8a3,
    emissiveIntensity: 1.6,
    roughness: 0.25,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0x7f1d1d,
    emissive: 0xef4444,
    emissiveIntensity: 0.55,
    roughness: 0.3,
  });
  const hl = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), lampMat);
  hl.scale.set(1.3, 0.7, 0.6);
  hl.position.set(-W * 0.32, 0.46, L * 0.48);
  const hr = hl.clone();
  hr.position.x *= -1;
  attitude.add(hl);
  attitude.add(hr);

  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xfff1c2,
    transparent: true,
    opacity: 0.08,
    depthWrite: false,
  });
  const coneL = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.4, 10, 1, true), coneMat);
  coneL.rotation.x = -Math.PI / 2;
  coneL.position.set(-W * 0.32, 0.42, L * 0.48 + 0.8);
  const coneR = coneL.clone();
  coneR.position.x *= -1;
  attitude.add(coneL);
  attitude.add(coneR);

  const tl = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.1, 0.06), tailMat);
  tl.position.set(-W * 0.34, 0.5, -L * 0.48);
  const tr = tl.clone();
  tr.material = tailMat.clone();
  tr.position.x *= -1;
  attitude.add(tl);
  attitude.add(tr);

  const wr = 0.29 + t * 0.012;
  const ww = 0.2;
  const wheels = [];
  const places = [
    [-W * 0.54, wr, L * 0.32, true],
    [W * 0.54, wr, L * 0.32, true],
    [-W * 0.54, wr, -L * 0.32, false],
    [W * 0.54, wr, -L * 0.32, false],
  ];
  places.forEach(function (pl) {
    const wheel = makeWheel(THREE, wr, ww, rubber, alloy);
    wheel.position.set(pl[0], pl[1], pl[2]);
    wheel.userData.front = pl[3];
    attitude.add(wheel);
    wheels.push(wheel);
  });

  const podScale = 0.85 + (rocketLevel || 0) * 0.06 + t * 0.05;
  const podL = rocketPod(THREE, -0.32, podScale, alloy, dark);
  const podR = rocketPod(THREE, 0.32, podScale, alloy, dark);
  attitude.add(podL);
  attitude.add(podR);

  root.scale.setScalar(1.12);
  root.userData.tier = t;
  root.userData.heading = heading;
  root.userData.attitude = attitude;
  root.userData.wheels = wheels;
  root.userData.tails = [tl, tr];
  root.userData.heads = [hl, hr];
  root.userData.pods = [podL, podR];
  root.userData.wheelSpin = 0;
  root.userData.compress = 0;
  return root;
}

export function syncCarMotion(car, run, dt, rocketOn, brakeOn) {
  if (!car || !car.userData.heading) return;
  const yaw = Math.atan2(run.vx, Math.max(10, run.vz)) * 0.55;
  car.userData.heading.rotation.y = Math.PI + yaw;
  car.userData.attitude.rotation.x = -run.pitch * 0.85;
  car.userData.attitude.rotation.z = run.roll * 0.7;

  const targetCompress = run.onGround ? Math.min(0.08, Math.abs(run.vy) * 0.01 + (run.pitch < -0.12 ? 0.04 : 0)) : -0.05;
  car.userData.compress += (targetCompress - car.userData.compress) * Math.min(1, 8 * dt);
  car.userData.attitude.position.y = -car.userData.compress;

  const spin = ((run.vz || 0) * dt) / 0.3;
  car.userData.wheelSpin += spin;
  const steer = Math.max(-0.45, Math.min(0.45, yaw * 1.4));
  car.userData.wheels.forEach(function (wheel) {
    wheel.userData.spin.rotation.x = car.userData.wheelSpin;
    wheel.rotation.y = wheel.userData.front ? steer : 0;
  });

  const brake = brakeOn || rocketOn ? 2.4 : 0.55;
  car.userData.tails.forEach(function (lamp) {
    lamp.material.emissiveIntensity = brake;
  });
  car.userData.pods.forEach(function (pod) {
    pod.userData.glow.material.opacity = rocketOn ? 0.85 : 0.0;
  });
}
