/* Lightweight pooled particles for dust, sparks, exhaust, and landing shockwaves. */
import * as THREE from "three";
import { viewZ } from "./camera.js";

function spriteMat(color, size) {
  return new THREE.PointsMaterial({
    color: color,
    size: size,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    sizeAttenuation: true,
  });
}

export function createVfx(scene) {
  const dust = makePool(72, 0xc4b59a, 0.22);
  const sparks = makePool(48, 0xfde68a, 0.12);
  const exhaust = makePool(36, 0xfb923c, 0.18);
  scene.add(dust.points);
  scene.add(sparks.points);
  scene.add(exhaust.points);

  const shock = new THREE.Mesh(
    new THREE.RingGeometry(0.2, 0.38, 20),
    new THREE.MeshBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }),
  );
  shock.rotation.x = -Math.PI / 2;
  scene.add(shock);
  let shockLife = 0;

  function makePool(count, color, size) {
    const positions = new Float32Array(count * 3);
    const vel = [];
    const life = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      positions[i * 3 + 1] = -999;
      vel.push(new THREE.Vector3());
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return { count: count, positions: positions, vel: vel, life: life, points: new THREE.Points(geo, spriteMat(color, size)), cursor: 0 };
  }

  function emit(pool, x, y, z, vx, vy, vz, life) {
    const i = pool.cursor++ % pool.count;
    pool.positions[i * 3] = x;
    pool.positions[i * 3 + 1] = y;
    pool.positions[i * 3 + 2] = z;
    pool.vel[i].set(vx, vy, vz);
    pool.life[i] = life;
  }

  function stepPool(pool, dt, drag) {
    for (let i = 0; i < pool.count; i++) {
      if (pool.life[i] <= 0) {
        pool.positions[i * 3 + 1] = -999;
        continue;
      }
      pool.life[i] -= dt;
      pool.vel[i].multiplyScalar(drag);
      pool.positions[i * 3] += pool.vel[i].x * dt;
      pool.positions[i * 3 + 1] += pool.vel[i].y * dt;
      pool.positions[i * 3 + 2] += pool.vel[i].z * dt;
    }
    pool.points.geometry.attributes.position.needsUpdate = true;
  }

  function burstDust(run, n, up) {
    for (let i = 0; i < n; i++) {
      emit(
        dust,
        run.x + (Math.random() - 0.5) * 1.2,
        run.y - 0.2,
        viewZ(run.z) + (Math.random() - 0.5) * 0.8,
        (Math.random() - 0.5) * 2.2,
        0.6 + Math.random() * (up || 1.4),
        1.2 + Math.random() * 2.4,
        0.45 + Math.random() * 0.3,
      );
    }
  }

  function burstSparks(run) {
    for (let i = 0; i < 14; i++) {
      emit(
        sparks,
        run.x,
        run.y + 0.3,
        viewZ(run.z),
        (Math.random() - 0.5) * 6,
        1 + Math.random() * 4,
        (Math.random() - 0.5) * 6,
        0.28 + Math.random() * 0.2,
      );
    }
  }

  function handleEvents(run, from) {
    for (let i = from; i < run.events.length; i++) {
      const ev = run.events[i];
      if (ev.type === "smash") burstSparks(run);
      if (ev.type === "crash") burstSparks(run);
      if (ev.type === "land") {
        burstDust(run, 16, 2.2);
        shock.position.set(run.x, run.y - 0.28, viewZ(run.z));
        shock.scale.setScalar(0.4);
        shock.material.opacity = 0.55;
        shockLife = 0.35;
      }
      if (ev.type === "jump") burstDust(run, 8, 1.6);
    }
  }

  function update(run, dt, rocketOn, biome) {
    if (run && run.onGround && run.phase !== "aim" && Math.abs(run.vx) + run.vz > 8) {
      if (Math.random() < 0.55) burstDust(run, 1, 0.8);
    }
    if (rocketOn && run) {
      emit(exhaust, run.x - 0.32, run.y + 0.38, viewZ(run.z) + 1.7, (Math.random() - 0.5) * 0.4, 0.2, 3.5 + Math.random(), 0.22);
      emit(exhaust, run.x + 0.32, run.y + 0.38, viewZ(run.z) + 1.7, (Math.random() - 0.5) * 0.4, 0.2, 3.5 + Math.random(), 0.22);
    }
    const dustColor = biome === "canyon" ? 0xc47a52 : biome === "alpine" ? 0xe2e8f0 : biome === "lunar" ? 0x9ca3af : biome === "metro" ? 0x64748b : 0xa38b62;
    dust.points.material.color.setHex(dustColor);
    stepPool(dust, dt, 0.96);
    stepPool(sparks, dt, 0.92);
    stepPool(exhaust, dt, 0.9);
    if (shockLife > 0) {
      shockLife -= dt;
      shock.scale.addScalar(dt * 8);
      shock.material.opacity = Math.max(0, shockLife * 1.4);
    }
  }

  function setDustColor(hex) {
    dust.points.material.color.setHex(hex);
  }

  return { handleEvents: handleEvents, update: update, setDustColor: setDustColor };
}
