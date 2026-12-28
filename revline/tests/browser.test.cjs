"use strict";

const { chromium } = require("/tmp/pw/node_modules/playwright");
const fs = require("fs");
const path = require("path");

const BASE = process.env.REVLINE_BASE || "http://127.0.0.1:4173/ad-games/revline/";
const ARTIFACT_DIR = "/opt/cursor/artifacts";

function assert(cond, msg) {
  if (!cond) throw new Error(msg || "assertion failed");
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForSW(page) {
  await page.waitForFunction(async () => {
    if (!navigator.serviceWorker) return false;
    const reg = await navigator.serviceWorker.getRegistration();
    return !!(reg && (reg.active || navigator.serviceWorker.controller));
  }, null, { timeout: 15000 });
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) {
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 10000 });
  }
}

async function main() {
  fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  const browser = await chromium.launch({
    executablePath: "/usr/bin/google-chrome",
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--use-gl=angle", "--ignore-gpu-blocklist"],
  });
  const context = await browser.newContext({
    viewport: { width: 428, height: 926 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });

  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.RevlineApp && window.RevlineApp.getMode() === "garage");
  await sleep(400);
  await page.screenshot({ path: path.join(ARTIFACT_DIR, "revline_garage_evolution.png") });

  const audioBefore = await page.evaluate(() => window.RevlineApp.audioState());
  await page.touchscreen.tap(214, 780);
  await sleep(200);
  const unlocked = await page.evaluate(async () => {
    await window.RevlineApp.unlockAudio();
    return window.RevlineApp.audioState();
  });
  assert(unlocked === "running", "first-tap Web Audio unlock reaches running, got " + unlocked + " from " + audioBefore);

  await page.evaluate(() => {
    window.RevlineApp.startRun({ biome: "foothills", seed: 11 });
  });
  await page.waitForFunction(() => window.RevlineApp.getRun() && window.RevlineApp.getRun().phase === "aim");
  await sleep(250);

  const canvas = page.locator("#view");
  const box = await canvas.boundingBox();
  assert(box, "canvas missing");
  await page.touchscreen.tap(box.x + box.width * 0.5, box.y + box.height * 0.62);
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.62);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.62 + 190, { steps: 8 });
  await sleep(80);
  await page.screenshot({ path: path.join(ARTIFACT_DIR, "revline_start_slingshot.png") });
  await page.mouse.up();
  await page.waitForFunction(() => {
    const run = window.RevlineApp.getRun();
    return run && run.launched;
  }, null, { timeout: 4000 });

  await sleep(700);
  const mid0 = await page.evaluate(() => window.RevlineApp.projectCarNdc());
  assert(mid0 && isFinite(mid0.x), "car projects to NDC");

  await page.mouse.move(box.x + box.width * 0.18, box.y + box.height * 0.7);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.18, box.y + box.height * 0.7, { steps: 2 });
  await page.waitForFunction(() => window.RevlineApp.getRun() && window.RevlineApp.getRun().x < -0.8, null, { timeout: 4000 });
  const leftNdc = await page.evaluate(() => window.RevlineApp.projectCarNdc());
  const leftX = await page.evaluate(() => window.RevlineApp.getRun().x);
  await page.mouse.up();
  assert(leftX < -0.8, "touch drag left moves physics x negative, got " + leftX);
  assert(leftNdc.x < mid0.x - 0.03, "touch Left decreases ndc.x, mid=" + mid0.x + " left=" + leftNdc.x);

  await page.mouse.move(box.x + box.width * 0.82, box.y + box.height * 0.7);
  await page.mouse.down();
  await page.waitForFunction(() => window.RevlineApp.getRun() && window.RevlineApp.getRun().x > 0.8, null, { timeout: 5000 });
  const rightNdc = await page.evaluate(() => window.RevlineApp.projectCarNdc());
  const rightX = await page.evaluate(() => window.RevlineApp.getRun().x);
  await page.mouse.up();
  assert(rightX > 0.8, "touch drag right moves physics x positive, got " + rightX);
  assert(rightNdc.x > leftNdc.x + 0.03, "touch Right increases ndc.x, left=" + leftNdc.x + " right=" + rightNdc.x);

  const beforeKeys = await page.evaluate(() => window.RevlineApp.projectCarNdc());
  await page.keyboard.down("ArrowLeft");
  await page.waitForFunction((prev) => {
    const ndc = window.RevlineApp.projectCarNdc();
    return ndc && ndc.x < prev - 0.03;
  }, beforeKeys.x, { timeout: 4000 });
  const keyLeft = await page.evaluate(() => window.RevlineApp.projectCarNdc());
  await page.keyboard.up("ArrowLeft");
  await page.keyboard.down("ArrowRight");
  await page.waitForFunction((prev) => {
    const ndc = window.RevlineApp.projectCarNdc();
    return ndc && ndc.x > prev + 0.03;
  }, keyLeft.x, { timeout: 4000 });
  const keyRight = await page.evaluate(() => window.RevlineApp.projectCarNdc());
  await page.keyboard.up("ArrowRight");
  assert(keyLeft.x < beforeKeys.x - 0.03, "ArrowLeft decreases ndc.x");
  assert(keyRight.x > keyLeft.x + 0.03, "ArrowRight increases ndc.x vs ArrowLeft, left=" + keyLeft.x + " right=" + keyRight.x);

  await page.evaluate(() => window.RevlineApp.setRocket(true));
  await sleep(250);
  const fuel = await page.evaluate(() => window.RevlineApp.getRun().fuel);
  const rockets = await page.evaluate(() => window.RevlineApp.getRun().rocketUses);
  await page.evaluate(() => window.RevlineApp.setRocket(false));
  assert(rockets >= 1, "rocket boost fires");
  assert(fuel < 100, "rocket spends fuel, got " + fuel);

  await page.evaluate(() => {
    window.RevlineApp.startRun({ biome: "foothills", seed: 11 });
    window.RevlineApp.setPull(0.86);
    window.RevlineApp.launch(0.86);
    window.RevlineApp.setTargetX(0);
    window.RevlineApp.setRocket(true);
  });
  let sawAir = false;
  for (let i = 0; i < 220; i++) {
    const state = await page.evaluate(() => {
      const run = window.RevlineApp.getRun();
      return run ? { air: !run.onGround, alive: run.alive, z: run.z, phase: run.phase } : null;
    });
    if (state && state.air && state.z > 60) {
      sawAir = true;
      await page.screenshot({ path: path.join(ARTIFACT_DIR, "revline_midrun_jump.png") });
      break;
    }
    if (state && (!state.alive || state.phase === "fail" || state.phase === "won")) break;
    await sleep(120);
  }
  await page.evaluate(() => window.RevlineApp.setRocket(false));
  if (!sawAir) {
    await page.screenshot({ path: path.join(ARTIFACT_DIR, "revline_midrun_jump.png") });
  }
  assert(sawAir, "ramp jump / airtime occurs");

  const frames = await page.evaluate(() => window.RevlineApp.frameCost());
  assert(frames < 28, "frame cost stays playable on portrait mobile, avg ms=" + frames);

  await waitForSW(page);
  const cacheName = await page.evaluate(async () => {
    const keys = await caches.keys();
    return keys.filter((k) => k.startsWith("revline-"));
  });
  assert(cacheName.indexOf("revline-v3") !== -1, "service worker cache is revline-v3, got " + cacheName.join(","));

  await context.setOffline(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.RevlineApp && document.getElementById("view"), null, { timeout: 10000 });
  const offlineMode = await page.evaluate(() => window.RevlineApp.getMode());
  assert(offlineMode === "garage", "offline reload boots garage");
  await context.setOffline(false);

  assert(errors.length === 0, "zero console/page errors: " + errors.join(" | "));
  console.log("browser.test.js PASS", { frames: frames, cache: cacheName, leftNdc: leftNdc.x, rightNdc: rightNdc.x });
  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
