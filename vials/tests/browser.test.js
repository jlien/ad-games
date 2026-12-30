"use strict";

const { chromium } = require("/tmp/pw/node_modules/playwright");
const { spawn } = require("child_process");
const path = require("path");

const PORT = 4174;
const BASE = "http://127.0.0.1:" + PORT + "/ad-games";
const ARTIFACTS = "/opt/cursor/artifacts";

function assert(cond, msg) {
  if (!cond) throw new Error(msg || "assertion failed");
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForServer() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(BASE + "/vials/");
      if (res.ok) return;
    } catch (e) {}
    await sleep(100);
  }
  throw new Error("server did not start");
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

async function tapVial(page, i) {
  const box = await page.locator('.vial[data-i="' + i + '"]').boundingBox();
  assert(box, "missing vial " + i);
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
}

async function main() {
  const server = spawn(process.execPath, [path.join(__dirname, "../../tests/serve-ad-games.js")], {
    env: { ...process.env, PORT: String(PORT) },
    stdio: ["ignore", "pipe", "pipe"],
  });

  try {
    await waitForServer();
    const browser = await chromium.launch({
      executablePath: "/usr/bin/google-chrome",
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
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
    const consoleErrors = [];
    page.on("pageerror", (err) => consoleErrors.push(String(err)));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    await page.goto(BASE + "/vials/", { waitUntil: "networkidle" });
    await page.waitForFunction(() => window.VialsApp);
    await waitForSW(page);

    await page.locator("#go-campaign").tap();
    await page.waitForSelector(".level-btn");
    await page.screenshot({ path: ARTIFACTS + "/vials_level_select_iphone.png", fullPage: false });

    await page.locator('.level-btn[data-n="1"]').tap();
    await page.waitForSelector(".vial");
    const audioBefore = await page.evaluate(() => window.VialsApp.getAudioState());
    const game = await page.evaluate(() => {
      const g = window.VialsApp.getGame();
      return g.vials.map((v) => v.layers.slice());
    });

    let from = -1;
    let to = -1;
    await page.evaluate(() => {
      const Core = window.VialsCore;
      const g = window.VialsApp.getGame();
      const moves = Core.legalMoves(g.vials);
      window.__vialsMove = moves[0];
    });
    const move = await page.evaluate(() => window.__vialsMove);
    assert(move, "level 1 has a legal pour");
    from = move.from;
    to = move.to;
    await tapVial(page, from);
    await sleep(40);
    const selected = await page.evaluate(() => window.VialsApp.getGame().selected);
    assert(selected === from, "tap selects a vial");
    await tapVial(page, to);
    await sleep(180);
    await page.screenshot({ path: ARTIFACTS + "/vials_mid_pour_iphone.png", fullPage: false });
    await sleep(500);
    const after = await page.evaluate(() => window.VialsApp.getGame().moves);
    assert(after === 1, "tap-to-pour completes a move, got " + after);
    const audioAfter = await page.evaluate(() => window.VialsApp.getAudioState());
    assert(audioAfter === "running", "Web Audio running after first tap, was " + audioBefore + " now " + audioAfter);

    const frames = await page.evaluate(() => window.VialsApp.getFrameSamples());
    const usable = frames.filter((n) => n > 0 && n < 80);
    const avg = usable.length ? usable.reduce((a, b) => a + b, 0) / usable.length : 0;
    const worst = usable.length ? Math.max.apply(null, usable) : 0;
    console.log("pour frames", usable.length, "avg", avg.toFixed(2), "worst", worst.toFixed(2));
    assert(usable.length >= 8, "pour animation produced frames");
    assert(avg < 34, "average frame time too high: " + avg);
    assert(worst < 80, "worst frame time too high: " + worst);

    await page.evaluate(() => window.VialsApp.startCampaign(55));
    await page.waitForSelector(".vial");
    const late = await page.evaluate(() => {
      const g = window.VialsApp.getGame();
      return {
        vials: g.vials.length,
        hidden: g.vials.reduce((n, v) => n + v.hidden.filter(Boolean).length, 0),
        band: g.band,
      };
    });
    assert(late.vials >= 14, "late level has 14+ vials");
    assert(late.hidden > 0, "late level has hidden layers");
    await page.screenshot({ path: ARTIFACTS + "/vials_late_hard_iphone.png", fullPage: false });

    await context.setOffline(true);
    await page.reload({ waitUntil: "domcontentloaded" });
    const body = await page.locator("body").innerText();
    assert(body.includes("Vials"), "offline reload missing Vials");
    await context.setOffline(false);

    assert(consoleErrors.length === 0, "console errors: " + consoleErrors.join(" | "));
    await browser.close();
    console.log("browser tests ok");
    console.log(JSON.stringify({ audioAfter, frames: usable.length, avg, worst, late, game }, null, 2));
  } finally {
    server.kill("SIGTERM");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
