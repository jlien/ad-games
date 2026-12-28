/* True 3D chase-cam renderer: terrain, biomes, slingshot, rockets, garage preview. */
import * as THREE from "three";
import { buildCar, paintFor } from "./vehicles.js";
import Core from "./core.js";
import Terrain from "./terrain.js";

function hex(n) {
  return n;
}

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 280);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x334155, 1.05);
  const sun = new THREE.DirectionalLight(0xfff1c9, 1.15);
  sun.position.set(18, 28, 10);
  scene.add(hemi);
  scene.add(sun);

  const world = new THREE.Group();
  scene.add(world);

  let car = null;
  let carKey = "";
  let terrainMesh = null;
  let roadMesh = null;
  let props = new THREE.Group();
  let objects = new THREE.Group();
  let sling = new THREE.Group();
  let flames = [];
  let sparks = [];
  let builtBiome = "";
  let builtSeed = -1;
  let garageSpin = 0;
  const camPos = new THREE.Vector3(0, 6, -10);
  const camLook = new THREE.Vector3();
  let fovKick = 0;

  world.add(props);
  world.add(objects);
  world.add(sling);

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
  }

  function clearGroup(group) {
    while (group.children.length) {
      const child = group.children[0];
      group.remove(child);
      child.traverse(function (node) {
        if (node.geometry) node.geometry.dispose();
      });
    }
  }

  function applyBiome(phys) {
    scene.background = new THREE.Color(phys.sky);
    scene.fog = new THREE.Fog(phys.fog, 28, 150);
    hemi.color.setHex(phys.sky);
    hemi.groundColor.setHex(phys.ground);
    sun.color.setHex(phys.sun);
  }

  function buildTerrain(track) {
    if (terrainMesh) {
      world.remove(terrainMesh);
      terrainMesh.geometry.dispose();
    }
    if (roadMesh) {
      world.remove(roadMesh);
      roadMesh.geometry.dispose();
    }
    const phys = track.phys;
    const z0 = -8;
    const z1 = track.length + 10;
    const x0 = -22;
    const x1 = 22;
    const segZ = 160;
    const segX = 28;
    const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0, segX, segZ);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + (x0 + x1) / 2;
      const z = pos.getZ(i) + (z0 + z1) / 2;
      let y = Terrain.baseHeight(phys, track.phase, z);
      const gap = Terrain.gapAt(track, z);
      if (gap) y = (gap.rim || y) - 9.5 - Math.abs(x) * 0.04;
      const ramp = Terrain.rampAt(track, z);
      if (ramp && Math.abs(x - ramp.x) <= Terrain.RAMP_HALF + 0.2) y += Terrain.rampLift(track, z);
      const hill = Math.max(0, Math.abs(x) - 6.2) * 0.18;
      pos.setXYZ(i, x, y + hill, z);
    }
    geo.computeVertexNormals();
    terrainMesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: phys.ground }));
    world.add(terrainMesh);

    const roadGeo = new THREE.PlaneGeometry(Terrain.ROAD_HALF * 2, z1 - z0, 8, segZ);
    roadGeo.rotateX(-Math.PI / 2);
    const rpos = roadGeo.attributes.position;
    for (let i = 0; i < rpos.count; i++) {
      const x = rpos.getX(i);
      const z = rpos.getZ(i) + (z0 + z1) / 2;
      const y = Terrain.groundHeight(track, z, x);
      rpos.setXYZ(i, x, (y == null ? (Terrain.gapAt(track, z) || { rim: 0 }).rim - 9.2 : y) + 0.04, z);
    }
    roadGeo.computeVertexNormals();
    roadMesh = new THREE.Mesh(roadGeo, new THREE.MeshLambertMaterial({ color: phys.road }));
    world.add(roadMesh);
  }

  function addProp(mesh, x, y, z) {
    mesh.position.set(x, y, z);
    props.add(mesh);
  }

  function buildProps(track) {
    clearGroup(props);
    const phys = track.phys;
    const rng = (function () {
      let a = (track.seed || 1) >>> 0;
      return function () {
        a = (a * 1664525 + 1013904223) >>> 0;
        return a / 4294967296;
      };
    })();
    for (let z = 8; z < track.finishZ; z += 7.5) {
      const side = rng() > 0.5 ? 1 : -1;
      const x = side * (8.2 + rng() * 8);
      const y = Terrain.baseHeight(phys, track.phase, z);
      if (track.biome === "foothills") {
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 1.3, 6), new THREE.MeshLambertMaterial({ color: 0x6b4226 }));
        const crown = new THREE.Mesh(new THREE.ConeGeometry(1.1, 2.2, 7), new THREE.MeshLambertMaterial({ color: 0x2f7d3a }));
        trunk.position.set(x, y + 0.65, z);
        crown.position.set(x, y + 2.1, z);
        props.add(trunk);
        props.add(crown);
      } else if (track.biome === "canyon") {
        const mesa = new THREE.Mesh(new THREE.BoxGeometry(2.4 + rng() * 2, 3 + rng() * 4, 2.2), new THREE.MeshLambertMaterial({ color: 0x9a3f24 }));
        addProp(mesa, x, y + 1.6, z);
      } else if (track.biome === "alpine") {
        const pine = new THREE.Mesh(new THREE.ConeGeometry(0.9, 3.2, 7), new THREE.MeshLambertMaterial({ color: 0x1f4d38 }));
        addProp(pine, x, y + 1.6, z);
      } else if (track.biome === "metro") {
        const tower = new THREE.Mesh(new THREE.BoxGeometry(1.6, 5 + rng() * 6, 1.6), new THREE.MeshLambertMaterial({ color: 0x312e81 }));
        addProp(tower, x, y + 3, z);
        if (rng() > 0.6) {
          const arch = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.12, 8, 16, Math.PI), new THREE.MeshLambertMaterial({ color: 0x22d3ee }));
          arch.position.set(0, Terrain.baseHeight(phys, track.phase, z) + 2.6, z);
          props.add(arch);
        }
      } else {
        const crater = new THREE.Mesh(new THREE.TorusGeometry(1.4 + rng(), 0.18, 6, 12), new THREE.MeshLambertMaterial({ color: 0x9ca3af }));
        crater.rotation.x = Math.PI / 2;
        addProp(crater, x, y + 0.1, z);
      }
    }
    if (track.biome === "lunar") {
      const starGeo = new THREE.BufferGeometry();
      const verts = [];
      for (let i = 0; i < 240; i++) {
        verts.push((rng() - 0.5) * 220, 30 + rng() * 70, rng() * track.length);
      }
      starGeo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
      props.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.35 })));
    }
  }

  function makeGate(obj) {
    const g = new THREE.Group();
    const color = obj.type === "green" ? 0x34d399 : 0xfb7185;
    const mat = new THREE.MeshLambertMaterial({ color: color, transparent: true, opacity: 0.85 });
    const postL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.4, 0.16), mat);
    const postR = postL.clone();
    postL.position.set(-1.5, 1.2, 0);
    postR.position.set(1.5, 1.2, 0);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.28, 0.16), mat);
    bar.position.y = 2.3;
    g.add(postL);
    g.add(postR);
    g.add(bar);
    return g;
  }

  function makeRing() {
    return new THREE.Mesh(
      new THREE.TorusGeometry(1.35, 0.12, 8, 18),
      new THREE.MeshLambertMaterial({ color: 0x67e8f9 }),
    );
  }

  function makeHazard(obj) {
    if (obj.type === "smash") {
      const color = obj.kind === "barrel" ? 0xb45309 : obj.kind === "cone" ? 0xf97316 : 0xa16207;
      if (obj.kind === "cone") return new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.8, 8), new THREE.MeshLambertMaterial({ color: color }));
      if (obj.kind === "barrel") return new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.8, 8), new THREE.MeshLambertMaterial({ color: color }));
      return new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 0.8), new THREE.MeshLambertMaterial({ color: color }));
    }
    if (obj.kind === "boulder") return new THREE.Mesh(new THREE.DodecahedronGeometry(0.7), new THREE.MeshLambertMaterial({ color: 0x78716c }));
    if (obj.kind === "spikes") return new THREE.Mesh(new THREE.ConeGeometry(0.7, 0.5, 5), new THREE.MeshLambertMaterial({ color: 0xcbd5e1 }));
    if (obj.kind === "rust") return new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.5, 0.3), new THREE.MeshLambertMaterial({ color: 0x9f1239 }));
    return new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.1, 0.5), new THREE.MeshLambertMaterial({ color: 0x64748b }));
  }

  function buildObjects(run) {
    clearGroup(objects);
    run.objects.forEach(function (obj, i) {
      let mesh;
      if (obj.type === "green") mesh = makeGate(obj);
      else if (obj.type === "ring") mesh = makeRing();
      else if (obj.type === "coins") mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.08, 10), new THREE.MeshLambertMaterial({ color: 0xfbbf24 }));
      else mesh = makeHazard(obj);
      const ground = Terrain.groundHeight(run.track, obj.z, obj.x);
      const y = (ground == null ? 2 : ground) + (obj.type === "ring" ? obj.yOff || 3.2 : obj.type === "coins" ? 0.4 : 0.5);
      mesh.position.set(obj.x, y, obj.z);
      mesh.userData.index = i;
      objects.add(mesh);
    });
  }

  function buildSling() {
    clearGroup(sling);
    const postMat = new THREE.MeshLambertMaterial({ color: 0x7c4a12 });
    const bandMat = new THREE.MeshLambertMaterial({ color: 0xf59e0b });
    const left = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 2.4, 8), postMat);
    const right = left.clone();
    left.position.set(-1.8, 1.2, -1.6);
    right.position.set(1.8, 1.2, -1.6);
    const band = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.07, 6, 16, Math.PI), bandMat);
    band.rotation.x = Math.PI / 2;
    band.position.set(0, 0.7, -1.6);
    band.name = "band";
    sling.add(left);
    sling.add(right);
    sling.add(band);
  }

  function ensureCar(tier, paint, rockets) {
    const key = tier + ":" + paint + ":" + rockets;
    if (car && carKey === key) return;
    if (car) world.remove(car);
    const paintHex = paint && paint !== "stock" ? Core.paintById(paint).hex : null;
    car = buildCar(THREE, tier, paintHex, rockets);
    carKey = key;
    world.add(car);
  }

  function syncObjects(run) {
    objects.children.forEach(function (mesh) {
      const obj = run.objects[mesh.userData.index];
      mesh.visible = obj && !obj.hit;
      if (obj && obj.type === "ring") mesh.rotation.z += 0.03;
      if (obj && obj.type === "coins") mesh.rotation.y += 0.08;
    });
  }

  function updateFlames(run, rocketOn) {
    flames.forEach(function (f) { world.remove(f); });
    flames = [];
    if (!rocketOn || !car) return;
    for (let i = 0; i < 2; i++) {
      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.16, 0.9 + Math.random() * 0.4, 7),
        new THREE.MeshBasicMaterial({ color: i ? 0xf97316 : 0xfde68a }),
      );
      flame.rotation.x = Math.PI / 2;
      flame.position.set(car.position.x + (i ? 0.32 : -0.32), car.position.y + 0.38, car.position.z - 1.7);
      world.add(flame);
      flames.push(flame);
      const spark = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 6), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
      spark.position.set(flame.position.x + (Math.random() - 0.5) * 0.2, flame.position.y, flame.position.z - 0.4);
      world.add(spark);
      sparks.push(spark);
    }
    sparks = sparks.filter(function (s) {
      s.position.z -= 0.4;
      s.position.y += 0.02;
      if (s.position.z < run.z - 8) {
        world.remove(s);
        return false;
      }
      return true;
    });
  }

  function chaseCamera(run, dt, rocketOn) {
    const speed = run.vz || 0;
    fovKick += (((!run.onGround ? 6 : 0) + (rocketOn ? 8 : 0) + Math.min(8, speed * 0.18)) - fovKick) * Math.min(1, 4 * dt);
    camera.fov = 60 + fovKick;
    camera.updateProjectionMatrix();
    const back = 6.6 + Math.min(2.2, speed * 0.05);
    const lift = 2.15 + (!run.onGround ? 1.15 : 0) + Math.max(0, run.y - 4) * 0.05;
    const desired = new THREE.Vector3(run.x * 0.22, run.y + lift, run.z - back);
    camPos.lerp(desired, 1 - Math.pow(0.001, dt));
    camera.position.copy(camPos);
    camLook.set(run.x * 0.12, run.y + 0.55, run.z + 10);
    camera.lookAt(camLook);
    camera.rotateZ(run.roll * 0.55);
  }

  function drawPlay(run, dt, rocketOn) {
    if (!run) return;
    if (builtBiome !== run.biome || builtSeed !== run.seed) {
      applyBiome(run.track.phys);
      buildTerrain(run.track);
      buildProps(run.track);
      buildObjects(run);
      buildSling();
      builtBiome = run.biome;
      builtSeed = run.seed;
      camPos.set(0, run.y + 4, -10);
    }
    const paint = run.paint || "stock";
    ensureCar(run.tier, paint, run.garage.rockets);
    car.position.set(run.x, run.y, run.z);
    car.rotation.x = -run.pitch * 0.85;
    car.rotation.z = run.roll * 0.7;
    car.rotation.y = Math.atan2(run.vx, Math.max(10, run.vz)) * 0.45;
    sling.visible = run.phase === "aim";
    if (run.phase === "aim") {
      const ground = Terrain.heightAt(run.track, 0) || 0;
      sling.position.set(0, ground, 0);
      const band = sling.getObjectByName("band");
      if (band) band.position.z = -1.6 - run.pull * 1.8;
      car.position.z = -run.pull * 1.4;
    }
    syncObjects(run);
    updateFlames(run, rocketOn);
    chaseCamera(run, dt, rocketOn);
    renderer.render(scene, camera);
  }

  function drawGarage(save, dt) {
    applyBiome(Terrain.biomePhys(save.selectedBiome || "foothills"));
    scene.fog = new THREE.Fog(0x0b1220, 18, 60);
    scene.background = new THREE.Color(0x101826);
    if (terrainMesh) terrainMesh.visible = false;
    if (roadMesh) roadMesh.visible = false;
    props.visible = false;
    objects.visible = false;
    sling.visible = false;
    const tier = save.selectedTier | 0;
    ensureCar(tier, save.paint, save.garage.rockets);
    garageSpin += dt * 0.6;
    car.position.set(0, 0.2, 0);
    car.rotation.set(0, garageSpin, 0);
    camera.fov = 50;
    camera.updateProjectionMatrix();
    camera.position.set(3.6, 1.7, 5.8);
    camera.lookAt(0, -1.15, 0);
    renderer.render(scene, camera);
    if (terrainMesh) terrainMesh.visible = true;
    if (roadMesh) roadMesh.visible = true;
    props.visible = true;
    objects.visible = true;
  }

  function resetWorld() {
    builtBiome = "";
    builtSeed = -1;
  }

  resize();
  return {
    resize: resize,
    drawPlay: drawPlay,
    drawGarage: drawGarage,
    resetWorld: resetWorld,
    renderer: renderer,
    paintFor: paintFor,
    hex: hex,
  };
}
