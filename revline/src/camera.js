/* Chase-cam helpers. Physics travels +Z; the view looks down -Z so +X is screen-right. */
import * as THREE from "three";

export function viewZ(z) {
  return -z;
}

export function viewPoint(x, y, z) {
  return new THREE.Vector3(x, y, viewZ(z));
}

export function chaseRig(run, rocketOn, fovKick) {
  const speed = run.vz || 0;
  const nextKick = fovKick == null ? 0 : fovKick;
  const back = 8.4 + Math.min(2.4, speed * 0.05);
  const lift = 3.35 + (!run.onGround ? 1.2 : 0) + Math.max(0, run.y - 4) * 0.04;
  return {
    fov: 60 + nextKick,
    pos: new THREE.Vector3(run.x * 0.22, run.y + lift, viewZ(run.z) + back),
    look: new THREE.Vector3(run.x * 0.12, run.y + 0.55, viewZ(run.z) - 10),
    rocketOn: !!rocketOn,
  };
}

export function applyChaseCamera(camera, camPos, camLook, run, dt, rocketOn, state) {
  const speed = run.vz || 0;
  const step = dt == null ? 1 : dt;
  state.fovKick += (((!run.onGround ? 6 : 0) + (rocketOn ? 8 : 0) + Math.min(8, speed * 0.18)) - state.fovKick) * Math.min(1, 4 * step);
  const rig = chaseRig(run, rocketOn, state.fovKick);
  camera.fov = rig.fov;
  camera.aspect = camera.aspect || 428 / 926;
  camera.updateProjectionMatrix();
  if (state.snap) {
    camPos.copy(rig.pos);
    state.snap = false;
  } else {
    camPos.lerp(rig.pos, 1 - Math.pow(0.001, step));
  }
  camera.position.copy(camPos);
  camLook.copy(rig.look);
  camera.up.set(0, 1, 0);
  camera.lookAt(camLook);
  camera.rotateZ(run.roll * 0.55);
  camera.updateMatrixWorld();
  return rig;
}

export function projectPhysicsToNdc(camera, x, y, z) {
  const v = viewPoint(x, y, z);
  v.project(camera);
  return v;
}

export function makeChaseState() {
  return {
    fovKick: 0,
    snap: true,
    camPos: new THREE.Vector3(0, 6, 10),
    camLook: new THREE.Vector3(),
  };
}
