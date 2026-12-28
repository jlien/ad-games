/* Rounded procedural vehicles for all 6 evolution tiers. */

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
    roughness: 0.26,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
    envMapIntensity: 1.3,
  });
}

function trimMat(THREE, color) {
  return new THREE.MeshPhysicalMaterial({
    color: color,
    metalness: 0.9,
    roughness: 0.18,
    clearcoat: 0.7,
    envMapIntensity: 1.45,
  });
}

function glassMat(THREE, color) {
  return new THREE.MeshPhysicalMaterial({
    color: color,
    metalness: 0.08,
    roughness: 0.05,
    transparent: true,
    opacity: 0.58,
    envMapIntensity: 1.9,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
  });
}

function rubberMat(THREE, map) {
  return new THREE.MeshStandardMaterial({
    color: 0x171717,
    map: map || null,
    roughness: 0.9,
    metalness: 0.05,
  });
}

function alloyMat(THREE) {
  return new THREE.MeshPhysicalMaterial({
    color: 0xd6dbe3,
    metalness: 1.0,
    roughness: 0.16,
    clearcoat: 0.45,
    envMapIntensity: 1.7,
  });
}

function darkMat(THREE) {
  return new THREE.MeshStandardMaterial({ color: 0x0b1220, metalness: 0.45, roughness: 0.42 });
}

function extrudeShape(THREE, shape, width, material, bevel) {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: bevel || 0.055,
    bevelSize: (bevel || 0.055) * 0.9,
    bevelOffset: 0,
    bevelSegments: 6,
    curveSegments: 16,
    steps: 1,
  });
  geo.translate(0, 0, -width * 0.5);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function bodyShape(THREE, tier, L, H) {
  const s = L / 2.7;
  const nose = 1.28 * s;
  const tail = -1.28 * s;
  const roof = [
    0.92, 0.9, 0.8, 0.86, 0.74, 0.66,
  ][tier] * (0.9 + H * 0.28);
  const hood = [
    0.62, 0.56, 0.4, 0.46, 0.38, 0.32,
  ][tier];
  const shape = new THREE.Shape();
  shape.moveTo(tail + 0.08, 0.18);
  shape.quadraticCurveTo(tail - 0.02, 0.28, tail + 0.1, 0.42);
  shape.quadraticCurveTo(tail + 0.28, 0.56, tail + 0.5, 0.58);
  if (tier === 0) {
    shape.quadraticCurveTo(-0.28, 0.62, -0.22, 0.78);
    shape.quadraticCurveTo(-0.16, roof, 0.08, roof);
    shape.quadraticCurveTo(0.28, roof, 0.34, 0.74);
    shape.quadraticCurveTo(0.42, 0.64, 0.62, hood);
  } else if (tier === 2 || tier === 5) {
    shape.quadraticCurveTo(-0.2, 0.58, -0.05, roof * 0.92);
    shape.quadraticCurveTo(0.22, roof, 0.42, hood + 0.08);
    shape.quadraticCurveTo(0.7, hood, 0.95, hood - 0.06);
  } else {
    shape.quadraticCurveTo(-0.35, 0.6, -0.22, roof * 0.9);
    shape.quadraticCurveTo(0.05, roof, 0.32, roof * 0.92);
    shape.quadraticCurveTo(0.5, 0.66, 0.78, hood);
  }
  shape.quadraticCurveTo(nose - 0.18, hood - 0.08, nose, 0.3);
  shape.quadraticCurveTo(nose + 0.02, 0.2, nose - 0.12, 0.16);
  shape.lineTo(tail + 0.16, 0.16);
  shape.quadraticCurveTo(tail, 0.16, tail + 0.08, 0.18);
  return shape;
}

function cabinShape(THREE, tier, L) {
  const s = L / 2.7;
  const z = (tier === 2 ? -0.1 : -0.02) * s;
  const h = tier === 0 ? 0.36 : 0.26 - tier * 0.012;
  const len = (tier === 0 ? 0.58 : 0.74) * s;
  const shape = new THREE.Shape();
  shape.moveTo(z - len * 0.48, 0.58);
  shape.quadraticCurveTo(z - len * 0.5, 0.58 + h * 0.7, z - len * 0.28, 0.6 + h);
  shape.quadraticCurveTo(z, 0.64 + h, z + len * 0.22, 0.6 + h);
  shape.quadraticCurveTo(z + len * 0.48, 0.58 + h * 0.55, z + len * 0.46, 0.58);
  shape.quadraticCurveTo(z, 0.54, z - len * 0.48, 0.58);
  return shape;
}

function makeWheel(THREE, radius, width, rubber, alloy, vintage) {
  const steer = new THREE.Group();
  const spin = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.78, radius * 0.24, 10, 22), rubber);
  tire.rotation.y = Math.PI / 2;
  tire.castShadow = true;
  spin.add(tire);
  const tread = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.98, radius * 0.98, width * 0.72, 22), rubber);
  tread.rotation.z = Math.PI / 2;
  spin.add(tread);
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.58, radius * 0.58, width * 0.42, 20), alloy);
  rim.rotation.z = Math.PI / 2;
  spin.add(rim);
  const dish = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.5, radius * 0.42, width * 0.18, 18), alloy);
  dish.rotation.z = Math.PI / 2;
  spin.add(dish);
  const spokes = vintage ? 10 : 6;
  for (let i = 0; i < spokes; i++) {
    const spoke = new THREE.Mesh(
      new THREE.CylinderGeometry(vintage ? 0.012 : 0.018, vintage ? 0.012 : 0.022, radius * 0.95, 6),
      alloy,
    );
    spoke.rotation.z = Math.PI / 2;
    spoke.rotation.x = (i / spokes) * Math.PI;
    spin.add(spoke);
  }
  const hub = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.16, 12, 10), alloy);
  spin.add(hub);
  steer.add(spin);
  steer.userData.spin = spin;
  steer.userData.radius = radius;
  return steer;
}

function rocketPod(THREE, x, scale, alloy, dark) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.1 * scale, 0.15 * scale, 0.74 * scale, 16), dark);
  body.rotation.x = Math.PI / 2;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.13 * scale, 0.022 * scale, 8, 16), alloy);
  ring.position.z = -0.28 * scale;
  const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.07 * scale, 0.16 * scale, 0.22 * scale, 16), alloy);
  nozzle.rotation.x = Math.PI / 2;
  nozzle.position.z = -0.44 * scale;
  const glow = new THREE.Mesh(
    new THREE.SphereGeometry(0.08 * scale, 12, 10),
    new THREE.MeshBasicMaterial({ color: 0xfb923c, transparent: true, opacity: 0.0 }),
  );
  glow.position.z = -0.56 * scale;
  g.add(body);
  g.add(ring);
  g.add(nozzle);
  g.add(glow);
  g.position.set(x, 0.4, -1.2);
  g.userData.glow = glow;
  return g;
}

function addArch(THREE, attitude, x, z, radius, material) {
  const arch = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.055, 8, 16, Math.PI), material);
  arch.rotation.y = Math.PI / 2;
  arch.position.set(x, radius * 0.72, z);
  attitude.add(arch);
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

  attitude.add(extrudeShape(THREE, bodyShape(THREE, t, L, H), W * 0.78, body, 0.06));

  const cabin = extrudeShape(THREE, cabinShape(THREE, t, L), W * 0.56, t === 0 ? body : glass, 0.035);
  cabin.position.y = 0.02;
  attitude.add(cabin);

  const rearCap = new THREE.Mesh(new THREE.SphereGeometry(0.4, 18, 14), body);
  rearCap.scale.set(W * 1.15, 0.62, 0.55);
  rearCap.position.set(0, 0.42, -L * 0.44);
  attitude.add(rearCap);
  const noseCap = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), body);
  noseCap.scale.set(W * 0.95, 0.42, 0.38);
  noseCap.position.set(0, 0.36, L * 0.46);
  attitude.add(noseCap);

  const windshield = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.48), glass);
  windshield.scale.set(W * 0.72, 0.42, 0.55);
  windshield.position.set(0, 0.7, t === 0 ? 0.22 : 0.34);
  windshield.rotation.x = 0.85;
  attitude.add(windshield);

  const rearGlass = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.42), glass);
  rearGlass.scale.set(W * 0.66, 0.34, 0.42);
  rearGlass.position.set(0, 0.7, t === 0 ? -0.28 : -0.38);
  rearGlass.rotation.x = -0.7;
  attitude.add(rearGlass);

  const wr = 0.29 + t * 0.012;
  addArch(THREE, attitude, -W * 0.42, L * 0.32, wr * 1.15, body);
  addArch(THREE, attitude, W * 0.42, L * 0.32, wr * 1.15, body);
  addArch(THREE, attitude, -W * 0.42, -L * 0.32, wr * 1.15, body);
  addArch(THREE, attitude, W * 0.42, -L * 0.32, wr * 1.15, body);

  const bumperF = new THREE.Mesh(new THREE.TorusGeometry(W * 0.38, 0.045, 8, 18, Math.PI), trim);
  bumperF.rotation.x = Math.PI / 2;
  bumperF.rotation.z = Math.PI;
  bumperF.position.set(0, 0.28, L * 0.48);
  const bumperR = bumperF.clone();
  bumperR.rotation.z = 0;
  bumperR.position.z = -L * 0.48;
  attitude.add(bumperF);
  attitude.add(bumperR);

  if (t === 0) {
    const grille = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.28, 16), trim);
    grille.rotation.x = Math.PI / 2;
    grille.position.set(0, 0.5, L * 0.44);
    attitude.add(grille);
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.26, 10), dark);
    stack.position.set(0, 0.92, 0.72);
    attitude.add(stack);
  } else if (t === 1) {
    const finL = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), trim);
    finL.scale.set(0.18, 0.7, 1.15);
    finL.position.set(-W * 0.46, 0.7, -L * 0.36);
    const finR = finL.clone();
    finR.position.x *= -1;
    attitude.add(finL);
    attitude.add(finR);
  } else if (t === 2) {
    const spoiler = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), accent);
    spoiler.scale.set(W * 2.1, 0.12, 0.55);
    spoiler.position.set(0, 0.72, -L * 0.46);
    attitude.add(spoiler);
  } else if (t === 3) {
    const lip = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), accent);
    lip.scale.set(W * 2.4, 0.18, 0.7);
    lip.position.set(0, 0.2, L * 0.46);
    attitude.add(lip);
    const wing = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 8), dark);
    wing.scale.set(W * 2.2, 0.1, 0.6);
    wing.position.set(0, 0.78, -L * 0.46);
    attitude.add(wing);
  } else if (t === 4) {
    const bar = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.035, W * 0.7, 6, 12),
      new THREE.MeshStandardMaterial({ color: p.accent, emissive: p.accent, emissiveIntensity: 1.5 }),
    );
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 0.42, L * 0.46);
    attitude.add(bar);
  } else {
    const scoopL = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), dark);
    scoopL.scale.set(0.45, 0.35, 1.1);
    scoopL.position.set(-W * 0.42, 0.4, 0.05);
    const scoopR = scoopL.clone();
    scoopR.position.x *= -1;
    attitude.add(scoopL);
    attitude.add(scoopR);
    const diffuser = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 8), dark);
    diffuser.scale.set(W * 2.0, 0.16, 0.7);
    diffuser.position.set(0, 0.2, -L * 0.48);
    attitude.add(diffuser);
  }

  const lampGlass = new THREE.MeshPhysicalMaterial({
    color: 0xfff6d8,
    emissive: 0xffe8a3,
    emissiveIntensity: 1.5,
    roughness: 0.08,
    metalness: 0.05,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.92,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0x7f1d1d,
    emissive: 0xef4444,
    emissiveIntensity: 0.55,
    roughness: 0.22,
  });
  const hl = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 12), lampGlass);
  hl.position.set(-W * 0.3, 0.44, L * 0.46);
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
  const coneL = new THREE.Mesh(new THREE.ConeGeometry(0.26, 1.35, 12, 1, true), coneMat);
  coneL.rotation.x = -Math.PI / 2;
  coneL.position.set(-W * 0.3, 0.4, L * 0.46 + 0.78);
  const coneR = coneL.clone();
  coneR.position.x *= -1;
  attitude.add(coneL);
  attitude.add(coneR);

  const tl = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), tailMat);
  tl.scale.set(1.35, 0.7, 0.55);
  tl.position.set(-W * 0.32, 0.48, -L * 0.46);
  const tr = tl.clone();
  tr.material = tailMat.clone();
  tr.position.x *= -1;
  attitude.add(tl);
  attitude.add(tr);

  const ww = 0.2;
  const wheels = [];
  const places = [
    [-W * 0.54, wr, L * 0.32, true],
    [W * 0.54, wr, L * 0.32, true],
    [-W * 0.54, wr, -L * 0.32, false],
    [W * 0.54, wr, -L * 0.32, false],
  ];
  places.forEach(function (pl) {
    const wheel = makeWheel(THREE, wr, ww, rubber, alloy, t === 0);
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
