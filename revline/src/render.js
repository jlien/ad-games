/* Realistic chase-cam renderer: PBR lighting, procedural biomes, sculpted cars. */
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { buildCar, paintFor, syncCarMotion } from "./vehicles.js";
import { buildTextureBank } from "./textures.js";
import { createVfx } from "./vfx.js";
import { applyChaseCamera, makeChaseState, projectPhysicsToNdc, viewZ } from "./camera.js";
import Core from "./core.js";
import Terrain from "./terrain.js";

function hex(n) {
  return n;
}

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 320);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x334155, 0.72);
  const sun = new THREE.DirectionalLight(0xfff1c9, 1.55);
  sun.position.set(18, 28, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 70;
  sun.shadow.camera.left = -16;
  sun.shadow.camera.right = 16;
  sun.shadow.camera.top = 16;
  sun.shadow.camera.bottom = -16;
  sun.shadow.bias = -0.0008;
  scene.add(hemi);
  scene.add(sun);
  scene.add(sun.target);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = roomEnv;

  const maps = buildTextureBank(THREE);
  const vfx = createVfx(scene);

  const world = new THREE.Group();
  scene.add(world);

  let car = null;
  let carKey = "";
  let terrainMesh = null;
  let roadMesh = null;
  let skirtMesh = null;
  let rampGroup = new THREE.Group();
  let props = new THREE.Group();
  let objects = new THREE.Group();
  let sling = new THREE.Group();
  let sky = null;
  let ridges = null;
  let builtBiome = "";
  let builtSeed = -1;
  let garageSpin = 0;
  let lastEvent = 0;
  let brakeFlash = 0;
  const chase = makeChaseState();
  const camPos = chase.camPos;
  const camLook = chase.camLook;

  const contact = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 3.4),
    new THREE.MeshBasicMaterial({ map: maps.shadow, transparent: true, depthWrite: false, opacity: 0.9 }),
  );
  contact.rotation.x = -Math.PI / 2;
  world.add(contact);
  world.add(rampGroup);
  world.add(props);
  world.add(objects);
  world.add(sling);

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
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

  function skyMaterial(phys, biome) {
    const uniforms = {
      top: { value: new THREE.Color(phys.sky) },
      horizon: { value: new THREE.Color(phys.haze || phys.fog) },
      sunDir: { value: new THREE.Vector3(0.35, 0.62, 0.28).normalize() },
      sunColor: { value: new THREE.Color(phys.sun) },
      night: { value: biome === "lunar" || biome === "metro" ? 1 : 0 },
    };
    return new THREE.ShaderMaterial({
      uniforms: uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: "varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: [
        "uniform vec3 top; uniform vec3 horizon; uniform vec3 sunDir; uniform vec3 sunColor; uniform float night;",
        "varying vec3 vP;",
        "void main(){",
        "  vec3 n = normalize(vP);",
        "  float h = clamp(n.y * 0.5 + 0.5, 0.0, 1.0);",
        "  vec3 col = mix(horizon, top, pow(h, 0.85));",
        "  float sun = pow(max(dot(n, sunDir), 0.0), 280.0);",
        "  float glow = pow(max(dot(n, sunDir), 0.0), 8.0);",
        "  col += sunColor * sun * 1.8 + sunColor * glow * 0.18;",
        "  float c1 = smoothstep(0.22, 0.0, length(n.xz - vec2(0.18, 0.42)));",
        "  float c2 = smoothstep(0.18, 0.0, length(n.xz - vec2(-0.32, 0.28)));",
        "  float c3 = smoothstep(0.26, 0.0, length(n.xz - vec2(0.05, -0.36)));",
        "  float clouds = (c1 + c2 * 0.8 + c3 * 0.7) * smoothstep(0.08, 0.32, n.y) * (1.0 - night);",
        "  col = mix(col, vec3(0.94, 0.96, 0.98), clamp(clouds, 0.0, 1.0) * 0.42);",
        "  gl_FragColor = vec4(col, 1.0);",
        "}",
      ].join("\n"),
    });
  }

  function ensureSky(phys, biome) {
    if (sky) {
      scene.remove(sky);
      sky.geometry.dispose();
      sky.material.dispose();
    }
    sky = new THREE.Mesh(new THREE.SphereGeometry(240, 24, 16), skyMaterial(phys, biome));
    scene.add(sky);
  }

  function applyBiome(phys, biome) {
    scene.background = new THREE.Color(phys.sky);
    scene.fog = new THREE.Fog(phys.fog, 36, 118);
    hemi.color.setHex(phys.sky);
    hemi.groundColor.setHex(phys.ground);
    sun.color.setHex(phys.sun);
    sun.intensity = biome === "lunar" ? 1.15 : biome === "metro" ? 0.85 : 1.55;
    hemi.intensity = biome === "lunar" ? 0.38 : 0.72;
    ensureSky(phys, biome || phys.id);
    renderer.toneMappingExposure = biome === "metro" ? 1.18 : biome === "lunar" ? 1.02 : 1.08;
  }

  function makeRidgeLayer(track, width, height, z, color, yBase, amp) {
    const geo = new THREE.PlaneGeometry(width, height, 64, 1);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      if (y > 0) {
        const wave = 0.55 + 0.45 * Math.sin(x * 0.045 + track.seed * 0.01);
        const soft = 0.5 + 0.5 * Math.cos(x * 0.09 + 1.7);
        pos.setY(i, yBase + wave * amp + soft * amp * 0.35);
      }
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshLambertMaterial({ color: color, fog: true, transparent: true, opacity: 0.92 }),
    );
    mesh.position.set(0, 6, z);
    return mesh;
  }

  function buildRidges(track) {
    if (ridges) {
      world.remove(ridges);
      ridges.traverse(function (node) {
        if (node.geometry) node.geometry.dispose();
      });
    }
    const phys = track.phys;
    ridges = new THREE.Group();
    const far = viewZ(track.length * 0.55) - 110;
    ridges.add(makeRidgeLayer(track, 260, 34, far - 18, phys.haze || phys.fog, 4, 9));
    ridges.add(makeRidgeLayer(track, 240, 30, far, phys.ground, 5, 12));
    ridges.add(makeRidgeLayer(track, 220, 26, far + 16, phys.shoulder || phys.ground, 4, 8));
    world.add(ridges);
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
    if (skirtMesh) {
      world.remove(skirtMesh);
      skirtMesh.geometry.dispose();
    }
    const phys = track.phys;
    const z0 = -8;
    const z1 = track.length + 10;
    const x0 = -36;
    const x1 = 36;
    const segZ = 180;
    const segX = 40;
    const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0, segX, segZ);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + (x0 + x1) / 2;
      const zPhys = pos.getZ(i) + (z0 + z1) / 2;
      let y = Terrain.baseHeight(phys, track.phase, zPhys);
      const gap = Terrain.gapAt(track, zPhys);
      if (gap) y = (gap.rim || y) - 9.5 - Math.abs(x) * 0.04;
      const ramp = Terrain.rampAt(track, zPhys);
      if (ramp && Math.abs(x - ramp.x) <= Terrain.RAMP_HALF + 0.2) y += Terrain.rampLift(track, zPhys);
      const ax = Math.abs(x);
      const edge = Math.min(1, Math.max(0, (ax - 5.15) / 7.4));
      const ease = edge * edge * (3 - 2 * edge);
      const hill = ease * (1.35 + 0.28 * Math.sin(zPhys * 0.065 + x * 0.2));
      pos.setXYZ(i, x, y + hill, viewZ(zPhys));
    }
    const uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, (pos.getX(i) - x0) / (x1 - x0), (pos.getZ(i) - viewZ(z1)) / (viewZ(z0) - viewZ(z1)));
    }
    uv.needsUpdate = true;
    geo.computeVertexNormals();
    const tMaps = maps.terrains[track.biome] || maps.terrains.foothills;
    terrainMesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        map: tMaps.map,
        bumpMap: tMaps.bump,
        bumpScale: 0.18,
        roughness: 0.92,
        metalness: 0.04,
        color: 0xffffff,
        side: THREE.DoubleSide,
      }),
    );
    terrainMesh.receiveShadow = true;
    world.add(terrainMesh);

    skirtMesh = new THREE.Mesh(
      new THREE.CircleGeometry(90, 28),
      new THREE.MeshStandardMaterial({ map: tMaps.map, roughness: 0.95, color: 0xffffff }),
    );
    skirtMesh.rotation.x = -Math.PI / 2;
    skirtMesh.position.set(0, Terrain.baseHeight(phys, track.phase, track.length * 0.45) - 1.8, viewZ(track.length * 0.45));
    skirtMesh.receiveShadow = true;
    world.add(skirtMesh);

    const roadGeo = new THREE.PlaneGeometry(Terrain.ROAD_HALF * 2, z1 - z0, 8, segZ);
    roadGeo.rotateX(-Math.PI / 2);
    const rpos = roadGeo.attributes.position;
    for (let i = 0; i < rpos.count; i++) {
      const x = rpos.getX(i);
      const zPhys = rpos.getZ(i) + (z0 + z1) / 2;
      const y = Terrain.groundHeight(track, zPhys, x);
      rpos.setXYZ(i, x, (y == null ? (Terrain.gapAt(track, zPhys) || { rim: 0 }).rim - 9.2 : y) + 0.04, viewZ(zPhys));
    }
    roadGeo.computeVertexNormals();
    const rMaps = maps.roads[track.biome] || maps.roads.foothills;
    roadMesh = new THREE.Mesh(
      roadGeo,
      new THREE.MeshStandardMaterial({
        map: rMaps.map,
        bumpMap: rMaps.bump,
        bumpScale: 0.12,
        roughness: track.biome === "metro" ? 0.42 : 0.78,
        metalness: track.biome === "metro" ? 0.18 : 0.06,
        side: THREE.DoubleSide,
      }),
    );
    roadMesh.receiveShadow = true;
    world.add(roadMesh);

    clearGroup(rampGroup);
    track.ramps.forEach(function (ramp) {
      const len = ramp.z1 - ramp.z0;
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(Terrain.RAMP_HALF * 2, 0.16, len),
        new THREE.MeshStandardMaterial({
          map: maps.ramp.map,
          bumpMap: maps.ramp.bump,
          bumpScale: 0.08,
          metalness: 0.55,
          roughness: 0.38,
        }),
      );
      const midZ = (ramp.z0 + ramp.z1) * 0.5;
      const y0 = Terrain.heightAt(track, ramp.z0) || 0;
      const y1 = Terrain.heightAt(track, ramp.z1) || y0 + ramp.height;
      mesh.position.set(ramp.x, (y0 + y1) * 0.5 + 0.08, viewZ(midZ));
      mesh.rotation.x = Math.atan2(y1 - y0, len);
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      rampGroup.add(mesh);
    });
  }

  function deformSphere(geo, amount, seed) {
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const n = Math.sin(x * 3.1 + seed) * Math.cos(y * 2.7 + seed * 0.6) * Math.sin(z * 2.4);
      const s = 1 + n * amount;
      pos.setXYZ(i, x * s, y * s, z * s);
    }
    geo.computeVertexNormals();
    return geo;
  }

  function makeBoulder(radius, seed, color, map) {
    const geo = deformSphere(new THREE.IcosahedronGeometry(radius, 2), 0.16, seed);
    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        color: color,
        map: map || null,
        roughness: 0.92,
        metalness: 0.04,
        flatShading: false,
        bumpMap: maps.terrains.foothills.bump,
        bumpScale: 0.12,
      }),
    );
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  function makeTree(kind) {
    const g = new THREE.Group();
    const bark = new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.92 });
    if (kind === "pine") {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.16, 1.35, 10), bark);
      trunk.position.y = 0.68;
      trunk.rotation.z = 0.04;
      g.add(trunk);
      const greens = [0x1b4332, 0x245c40, 0x2d6a4f];
      for (let i = 0; i < 4; i++) {
        const cone = new THREE.Mesh(
          new THREE.ConeGeometry(1.05 - i * 0.18, 1.15, 12),
          new THREE.MeshStandardMaterial({ color: greens[i % 3], roughness: 0.78 }),
        );
        cone.position.set((i % 2 ? 0.06 : -0.05), 1.15 + i * 0.55, (i % 2 ? -0.04 : 0.05));
        g.add(cone);
      }
    } else {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.18, 1.45, 10), bark);
      trunk.position.y = 0.72;
      trunk.rotation.z = -0.05;
      g.add(trunk);
      const greens = [0x2f7d3a, 0x3f8f46, 0x276b34, 0x4c9a4a];
      const clusters = [
        [0, 1.95, 0, 1.15],
        [0.55, 1.72, 0.22, 0.78],
        [-0.5, 1.78, -0.2, 0.74],
        [0.18, 2.38, -0.28, 0.7],
        [-0.22, 2.3, 0.34, 0.66],
        [0.08, 1.55, 0.4, 0.58],
      ];
      clusters.forEach(function (c, i) {
        const crown = new THREE.Mesh(
          deformSphere(new THREE.SphereGeometry(c[3], 10, 8), 0.12, i + 1.7),
          new THREE.MeshStandardMaterial({ color: greens[i % greens.length], roughness: 0.74 }),
        );
        crown.position.set(c[0], c[1], c[2]);
        g.add(crown);
      });
    }
    g.traverse(function (n) {
      if (n.isMesh) {
        n.castShadow = true;
        n.receiveShadow = true;
      }
    });
    return g;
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

    const dummy = new THREE.Object3D();
    if (track.biome === "foothills" || track.biome === "alpine") {
      const count = 56;
      const tree = makeTree(track.biome === "alpine" ? "pine" : "oak");
      tree.updateMatrixWorld(true);
      tree.traverse(function (node) {
        if (!node.isMesh) return;
        const inst = new THREE.InstancedMesh(node.geometry, node.material, count);
        inst.castShadow = true;
        let n = 0;
        for (let i = 0; i < count; i++) {
          const z = 10 + (i / count) * (track.finishZ - 16);
          const side = i % 2 === 0 ? 1 : -1;
          const x = side * (8.4 + rng() * 8);
          const y = Terrain.baseHeight(phys, track.phase, z);
          dummy.position.set(x, y, viewZ(z));
          dummy.rotation.set(0, rng() * 6, 0);
          dummy.scale.setScalar(0.85 + rng() * 0.5);
          dummy.updateMatrix();
          const local = new THREE.Matrix4().multiplyMatrices(dummy.matrix, node.matrixWorld);
          inst.setMatrixAt(n++, local);
        }
        inst.instanceMatrix.needsUpdate = true;
        props.add(inst);
      });
    }

    for (let z = 8; z < track.finishZ; z += 7.5) {
      const side = rng() > 0.5 ? 1 : -1;
      const x = side * (8.2 + rng() * 8);
      const y = Terrain.baseHeight(phys, track.phase, z);
      if (track.biome === "canyon") {
        const mesa = makeBoulder(1.5 + rng() * 1.2, z, 0x9a3f24, maps.terrains.canyon.map);
        mesa.position.set(x, y + 1.3, viewZ(z));
        mesa.scale.set(1.25, 1.55 + rng() * 0.5, 1.15);
        props.add(mesa);
        if (rng() > 0.72) {
          const arch = new THREE.Mesh(
            new THREE.TorusGeometry(3.2, 0.38, 8, 16, Math.PI),
            new THREE.MeshStandardMaterial({ color: 0xb4532a, roughness: 0.8 }),
          );
          arch.position.set(0, Terrain.baseHeight(phys, track.phase, z) + 0.2, viewZ(z));
          props.add(arch);
        }
      } else if (track.biome === "metro") {
        const tower = new THREE.Mesh(
          new THREE.BoxGeometry(1.6, 5 + rng() * 6, 1.6),
          new THREE.MeshStandardMaterial({ color: 0x312e81, metalness: 0.35, roughness: 0.4, map: maps.terrains.metro.map }),
        );
        tower.position.set(x, y + 3, viewZ(z));
        tower.castShadow = true;
        props.add(tower);
        const lamp = new THREE.Mesh(
          new THREE.CylinderGeometry(0.06, 0.08, 3.2, 6),
          new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7, roughness: 0.3 }),
        );
        lamp.position.set(side * 5.6, y + 1.6, viewZ(z));
        props.add(lamp);
        const bulb = new THREE.Mesh(
          new THREE.SphereGeometry(0.12, 8, 6),
          new THREE.MeshStandardMaterial({ color: 0x67e8f9, emissive: 0x22d3ee, emissiveIntensity: 2 }),
        );
        bulb.position.set(side * 5.6, y + 3.25, viewZ(z));
        props.add(bulb);
        if (rng() > 0.6) {
          const arch = new THREE.Mesh(
            new THREE.TorusGeometry(2.4, 0.1, 8, 16, Math.PI),
            new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x0891b2, emissiveIntensity: 0.8, metalness: 0.6, roughness: 0.25 }),
          );
          arch.position.set(0, Terrain.baseHeight(phys, track.phase, z) + 2.6, viewZ(z));
          props.add(arch);
        }
      } else if (track.biome === "lunar") {
        const rock = makeBoulder(0.55 + rng() * 0.7, z, 0x9ca3af, maps.terrains.lunar.map);
        rock.position.set(x, y + 0.28, viewZ(z));
        props.add(rock);
      } else if (track.biome === "foothills" && rng() > 0.55) {
        const boulder = makeBoulder(0.42 + rng() * 0.32, z, 0x78716c, maps.terrains.foothills.map);
        boulder.position.set(side * (6.6 + rng() * 2), y + 0.22, viewZ(z));
        props.add(boulder);
      }

      if (track.biome !== "lunar") {
        const rail = new THREE.Mesh(
          new THREE.BoxGeometry(0.08, 0.08, 6.4),
          new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.7, roughness: 0.35 }),
        );
        rail.position.set(side * 5.15, y + 0.55, viewZ(z));
        props.add(rail);
      }
    }

    if (track.biome === "lunar") {
      const starGeo = new THREE.BufferGeometry();
      const verts = [];
      for (let i = 0; i < 280; i++) {
        verts.push((rng() - 0.5) * 220, 30 + rng() * 70, viewZ(rng() * track.length));
      }
      starGeo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
      props.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.45 })));
    }
    buildRidges(track);
  }

  function makeGate(obj) {
    const g = new THREE.Group();
    const color = obj.type === "green" ? 0x34d399 : 0xfb7185;
    const mat = new THREE.MeshStandardMaterial({ color: color, emissive: color, emissiveIntensity: 0.45, transparent: true, opacity: 0.9, metalness: 0.3, roughness: 0.35 });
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
      new THREE.TorusGeometry(1.35, 0.12, 10, 22),
      new THREE.MeshStandardMaterial({ color: 0x67e8f9, emissive: 0x22d3ee, emissiveIntensity: 0.8, metalness: 0.5, roughness: 0.2 }),
    );
  }

  function roundedBox(w, h, d, radius, material) {
    const shape = new THREE.Shape();
    const x = w * 0.5 - radius;
    const y = h * 0.5 - radius;
    shape.moveTo(-x, -h * 0.5);
    shape.lineTo(x, -h * 0.5);
    shape.quadraticCurveTo(w * 0.5, -h * 0.5, w * 0.5, -y);
    shape.lineTo(w * 0.5, y);
    shape.quadraticCurveTo(w * 0.5, h * 0.5, x, h * 0.5);
    shape.lineTo(-x, h * 0.5);
    shape.quadraticCurveTo(-w * 0.5, h * 0.5, -w * 0.5, y);
    shape.lineTo(-w * 0.5, -y);
    shape.quadraticCurveTo(-w * 0.5, -h * 0.5, -x, -h * 0.5);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: d,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.035,
      bevelSegments: 4,
      curveSegments: 10,
    });
    geo.translate(0, 0, -d * 0.5);
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, material);
  }

  function makeHazard(obj) {
    if (obj.type === "smash") {
      if (obj.kind === "cone") {
        const g = new THREE.Group();
        const cone = new THREE.Mesh(
          new THREE.ConeGeometry(0.34, 0.78, 16),
          new THREE.MeshStandardMaterial({ map: maps.cone, roughness: 0.5 }),
        );
        cone.position.y = 0.08;
        const base = new THREE.Mesh(
          new THREE.CylinderGeometry(0.4, 0.42, 0.08, 16),
          new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.7 }),
        );
        base.position.y = -0.32;
        g.add(cone);
        g.add(base);
        return g;
      }
      if (obj.kind === "barrel") {
        const g = new THREE.Group();
        const drum = new THREE.Mesh(
          new THREE.CylinderGeometry(0.36, 0.36, 0.78, 18),
          new THREE.MeshStandardMaterial({ map: maps.drum, metalness: 0.55, roughness: 0.38 }),
        );
        const rimT = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.035, 8, 18), new THREE.MeshStandardMaterial({ color: 0x9a3412, metalness: 0.6, roughness: 0.35 }));
        const rimB = rimT.clone();
        rimT.rotation.x = Math.PI / 2;
        rimB.rotation.x = Math.PI / 2;
        rimT.position.y = 0.32;
        rimB.position.y = -0.32;
        g.add(drum);
        g.add(rimT);
        g.add(rimB);
        return g;
      }
      return roundedBox(0.82, 0.82, 0.82, 0.1, new THREE.MeshStandardMaterial({ map: maps.wood, roughness: 0.76 }));
    }
    if (obj.kind === "boulder") {
      return makeBoulder(0.68, obj.z || 1, 0x78716c, maps.terrains.foothills.map);
    }
    if (obj.kind === "spikes") {
      return new THREE.Mesh(new THREE.ConeGeometry(0.62, 0.48, 10), new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.55, roughness: 0.28 }));
    }
    if (obj.kind === "rust") {
      return roundedBox(1.55, 1.4, 0.28, 0.08, new THREE.MeshStandardMaterial({ map: maps.drum, metalness: 0.4, roughness: 0.55 }));
    }
    const barrier = new THREE.Shape();
    barrier.moveTo(-0.78, -0.5);
    barrier.lineTo(0.78, -0.5);
    barrier.quadraticCurveTo(0.82, -0.2, 0.62, 0.05);
    barrier.lineTo(0.42, 0.52);
    barrier.quadraticCurveTo(0, 0.62, -0.42, 0.52);
    barrier.lineTo(-0.62, 0.05);
    barrier.quadraticCurveTo(-0.82, -0.2, -0.78, -0.5);
    const geo = new THREE.ExtrudeGeometry(barrier, {
      depth: 0.46,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.03,
      bevelSegments: 4,
      curveSegments: 10,
    });
    geo.translate(0, 0, -0.23);
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: maps.concrete, roughness: 0.84 }));
  }

  function buildObjects(run) {
    clearGroup(objects);
    run.objects.forEach(function (obj, i) {
      let mesh;
      if (obj.type === "green") mesh = makeGate(obj);
      else if (obj.type === "ring") mesh = makeRing();
      else if (obj.type === "coins") {
        mesh = new THREE.Mesh(
          new THREE.CylinderGeometry(0.28, 0.28, 0.08, 12),
          new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.85, roughness: 0.22, emissive: 0xb45309, emissiveIntensity: 0.25 }),
        );
      } else mesh = makeHazard(obj);
      mesh.traverse(function (n) {
        if (n.isMesh) {
          n.castShadow = true;
          n.receiveShadow = true;
        }
      });
      const ground = Terrain.groundHeight(run.track, obj.z, obj.x);
      const y = (ground == null ? 2 : ground) + (obj.type === "ring" ? obj.yOff || 3.2 : obj.type === "coins" ? 0.4 : 0.5);
      mesh.position.set(obj.x, y, viewZ(obj.z));
      mesh.userData.index = i;
      objects.add(mesh);
    });
  }

  function buildSling() {
    clearGroup(sling);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x7c4a12, roughness: 0.7, map: maps.wood });
    const bandMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4, metalness: 0.2 });
    const left = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 2.4, 8), postMat);
    const right = left.clone();
    left.position.set(-1.8, 1.2, viewZ(-1.6));
    right.position.set(1.8, 1.2, viewZ(-1.6));
    const band = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.07, 6, 16, Math.PI), bandMat);
    band.rotation.x = Math.PI / 2;
    band.position.set(0, 0.7, viewZ(-1.6));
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
    car = buildCar(THREE, tier, paintHex, rockets, maps);
    car.traverse(function (n) {
      if (n.isMesh) {
        n.castShadow = true;
        n.receiveShadow = true;
      }
    });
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

  function chaseCamera(run, dt, rocketOn) {
    applyChaseCamera(camera, camPos, camLook, run, dt, rocketOn, chase);
    if (sky) sky.position.copy(camera.position);
    sun.position.set(run.x + 16, run.y + 26, viewZ(run.z) + 12);
    sun.target.position.set(run.x, run.y, viewZ(run.z));
    sun.target.updateMatrixWorld();
  }

  function drawPlay(run, dt, rocketOn) {
    if (!run) return;
    if (builtBiome !== run.biome || builtSeed !== run.seed) {
      applyBiome(run.track.phys, run.biome);
      buildTerrain(run.track);
      buildProps(run.track);
      buildObjects(run);
      buildSling();
      builtBiome = run.biome;
      builtSeed = run.seed;
      chase.snap = true;
      camPos.set(0, run.y + 5.2, viewZ(-12));
      lastEvent = 0;
    }
    const paint = run.paint || "stock";
    ensureCar(run.tier, paint, run.garage.rockets);
    car.position.set(run.x, run.y, viewZ(run.z));
    if (run.phase === "aim") car.position.z = viewZ(-run.pull * 1.4);
    vfx.handleEvents(run, lastEvent);
    lastEvent = run.events.length;
    if (run.events.length && run.events[run.events.length - 1].type === "land") brakeFlash = 0.35;
    brakeFlash = Math.max(0, brakeFlash - dt);
    syncCarMotion(car, run, dt, rocketOn, brakeFlash > 0);
    sling.visible = run.phase === "aim";
    if (run.phase === "aim") {
      const ground = Terrain.heightAt(run.track, 0) || 0;
      sling.position.set(0, ground, 0);
      const band = sling.getObjectByName("band");
      if (band) band.position.z = viewZ(-1.6 - run.pull * 1.8);
    }
    const ground = Terrain.groundHeight(run.track, run.z, run.x);
    contact.position.set(run.x, (ground == null ? run.y - 0.4 : ground) + 0.05, car.position.z);
    contact.visible = ground != null;
    syncObjects(run);
    vfx.update(run, dt, rocketOn, run.biome);
    chaseCamera(run, dt, rocketOn);
    renderer.render(scene, camera);
  }

  function drawGarage(save, dt) {
    applyBiome(Terrain.biomePhys(save.selectedBiome || "foothills"), save.selectedBiome || "foothills");
    scene.fog = new THREE.Fog(0x0b1220, 18, 60);
    scene.environment = roomEnv;
    if (terrainMesh) terrainMesh.visible = false;
    if (roadMesh) roadMesh.visible = false;
    if (skirtMesh) skirtMesh.visible = false;
    rampGroup.visible = false;
    props.visible = false;
    objects.visible = false;
    sling.visible = false;
    contact.visible = false;
    if (ridges) ridges.visible = false;
    const tier = save.selectedTier | 0;
    ensureCar(tier, save.paint, save.garage.rockets);
    garageSpin += dt * 0.6;
    car.position.set(0, 0.2, 0);
    car.userData.heading.rotation.set(0, garageSpin, 0);
    car.userData.attitude.rotation.set(0, 0, 0);
    camera.fov = 48;
    camera.updateProjectionMatrix();
    camera.position.set(4.1, 1.85, 6.3);
    camera.up.set(0, 1, 0);
    camera.lookAt(0, -0.85, 0);
    if (sky) sky.position.copy(camera.position);
    sun.position.set(8, 12, 6);
    sun.target.position.set(0, 0, 0);
    renderer.render(scene, camera);
    if (terrainMesh) terrainMesh.visible = true;
    if (roadMesh) roadMesh.visible = true;
    if (skirtMesh) skirtMesh.visible = true;
    rampGroup.visible = true;
    props.visible = true;
    objects.visible = true;
    if (ridges) ridges.visible = true;
  }

  function resetWorld() {
    builtBiome = "";
    builtSeed = -1;
    lastEvent = 0;
  }

  function projectCarNdc(run) {
    if (!run) return null;
    return projectPhysicsToNdc(camera, run.x, run.y, run.z);
  }

  resize();
  return {
    resize: resize,
    drawPlay: drawPlay,
    drawGarage: drawGarage,
    resetWorld: resetWorld,
    projectCarNdc: projectCarNdc,
    renderer: renderer,
    camera: camera,
    paintFor: paintFor,
    hex: hex,
  };
}
