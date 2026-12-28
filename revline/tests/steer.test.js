import * as THREE from "three";
import Engine from "../src/engine.js";
import Core from "../src/core.js";
import { applyChaseCamera, makeChaseState, projectPhysicsToNdc } from "../src/camera.js";

function assert(cond, msg) {
  if (!cond) throw new Error(msg || "assertion failed");
}

function ndcOf(camera, run) {
  return projectPhysicsToNdc(camera, run.x, run.y, run.z);
}

function settleCamera(camera, state, run) {
  for (let i = 0; i < 24; i++) {
    applyChaseCamera(camera, state.camPos, state.camLook, run, 1 / 60, false, state);
  }
}

function testChaseCamScreenSpace() {
  const camera = new THREE.PerspectiveCamera(62, 428 / 926, 0.1, 320);
  const state = makeChaseState();
  const run = Engine.createRun({ biome: "foothills", seed: 11, garage: Core.emptyGarage() });
  Engine.launch(run, 0.86);
  for (let i = 0; i < 40; i++) Engine.step(run, Engine.DT, { targetX: 0 });
  settleCamera(camera, state, run);

  const beforeLeft = ndcOf(camera, run);
  assert(Math.abs(beforeLeft.x) < 0.35, "centered car sits near screen middle, ndc.x=" + beforeLeft.x);

  for (let i = 0; i < 36; i++) Engine.step(run, Engine.DT, { targetX: -2.4 });
  settleCamera(camera, state, run);
  const afterLeft = ndcOf(camera, run);
  assert(run.x < -1.2, "left steer moves physics x negative, got " + run.x);
  assert(afterLeft.x < beforeLeft.x - 0.04, "Left decreases ndc.x (screen-left), before=" + beforeLeft.x + " after=" + afterLeft.x);

  const beforeRight = afterLeft.x;
  for (let i = 0; i < 48; i++) Engine.step(run, Engine.DT, { targetX: 2.4 });
  settleCamera(camera, state, run);
  const afterRight = ndcOf(camera, run);
  assert(run.x > 1.2, "right steer moves physics x positive, got " + run.x);
  assert(afterRight.x > beforeRight + 0.04, "Right increases ndc.x (screen-right), before=" + beforeRight + " after=" + afterRight.x);

  const leftMark = projectPhysicsToNdc(camera, -2.2, run.y, run.z + 8);
  const rightMark = projectPhysicsToNdc(camera, 2.2, run.y, run.z + 8);
  assert(leftMark.x < rightMark.x, "world -X projects screen-left of world +X");
}

function testAirSteerScreenSpace() {
  const camera = new THREE.PerspectiveCamera(62, 428 / 926, 0.1, 320);
  const state = makeChaseState();
  const run = Engine.createRun({ biome: "foothills", seed: 29, garage: Core.emptyGarage() });
  Engine.launch(run, 0.86);
  let airborne = false;
  for (let i = 0; i < 60 * 12 && run.alive; i++) {
    Engine.step(run, Engine.DT, { targetX: 0, rocket: true });
    if (!run.onGround && run.airTime > 0.12) {
      airborne = true;
      break;
    }
  }
  assert(airborne, "car becomes airborne for air-steer check");
  settleCamera(camera, state, run);
  const mid = ndcOf(camera, run).x;
  for (let i = 0; i < 18; i++) Engine.step(run, Engine.DT, { targetX: -2.2, rocket: true });
  settleCamera(camera, state, run);
  const left = ndcOf(camera, run).x;
  assert(left < mid - 0.02, "air steer Left decreases ndc.x, mid=" + mid + " left=" + left);
  for (let i = 0; i < 28; i++) Engine.step(run, Engine.DT, { targetX: 2.2, rocket: true });
  settleCamera(camera, state, run);
  const right = ndcOf(camera, run).x;
  assert(right > left + 0.02, "air steer Right increases ndc.x, left=" + left + " right=" + right);
}

testChaseCamScreenSpace();
testAirSteerScreenSpace();
console.log("steer.test.js PASS");
