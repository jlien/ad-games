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

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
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

async function waitPourPhase(page, phase) {
  const start = Date.now();
  while (Date.now() - start < 2500) {
    const dbg = await page.evaluate(() => window.VialsApp.getPourDebug());
    if (dbg && dbg.phase === phase) return dbg;
    if (!(await page.evaluate(() => window.VialsApp.isBusy())) && phase !== "done") break;
    await sleep(16);
  }
  throw new Error("timed out waiting for pour phase " + phase);
}

async function capturePourShots(page, prefix) {
  const seen = {};
  const order = [
    ["travel", prefix + "_1.png"],
    ["pour", prefix + "_2.png"],
  ];
  const start = Date.now();
  while (Date.now() - start < 2200) {
    const dbg = await page.evaluate(() => window.VialsApp.getPourDebug());
    for (const [phase, file] of order) {
      const ready = phase !== "pour" || (dbg && dbg.streamStart);
      if (!seen[phase] && dbg && dbg.phase === phase && ready) {
        seen[phase] = true;
        await page.evaluate((p) => window.VialsApp.holdPourAt(p), phase);
        await page.screenshot({ path: ARTIFACTS + "/" + file, fullPage: false });
        await page.evaluate(() => window.VialsApp.releasePour());
      }
    }
    if (seen.pour && !seen.late) {
      seen.late = true;
      await sleep(50);
      await page.screenshot({ path: ARTIFACTS + "/" + prefix + "_3.png", fullPage: false });
    }
    if (!(await page.evaluate(() => window.VialsApp.isBusy()))) break;
    await sleep(16);
  }
  await waitIdle(page);
}

async function waitIdle(page) {
  await page.waitForFunction(() => window.VialsApp && !window.VialsApp.isBusy(), null, { timeout: 4000 });
}

function frameStats(samples) {
  const usable = samples.filter((n) => n > 0 && n < 80);
  const avg = usable.length ? usable.reduce((a, b) => a + b, 0) / usable.length : 0;
  const worst = usable.length ? Math.max.apply(null, usable) : 0;
  return { frames: usable.length, avg, worst };
}

async function findMove(page, pred) {
  return page.evaluate((predicate) => {
    const Core = window.VialsCore;
    const g = window.VialsApp.getGame();
    const moves = Core.legalMoves(g.vials);
    const cols = g.vials.length >= 10 ? 5 : 4;
    return moves.find((m) => {
      const sameRow = Math.floor(m.from / cols) === Math.floor(m.to / cols);
      if (predicate === "same") return sameRow;
      if (predicate === "cross") return !sameRow;
      return true;
    }) || moves[0];
  }, pred);
}

async function runViewport(browser, size, label) {
  const context = await browser.newContext({
    viewport: size,
    deviceScaleFactor: 2,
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

  await page.evaluate(() => window.VialsApp.startCampaign(1));
  await page.waitForSelector(".vial");
  if (label === "390") {
    await page.screenshot({ path: ARTIFACTS + "/vials_level_overview.png", fullPage: false });
  }

  const same = await findMove(page, "same");
  assert(same, label + " needs a same-row pour");
  await tapVial(page, same.from);
  await tapVial(page, same.to);
  await waitIdle(page);
  const pourA = await page.evaluate(() => window.VialsApp.getPourAlign());
  assert(pourA && pourA.streamStart, label + " missing pour alignment sample");
  assert(dist(pourA.streamStart, pourA.sourceMouth) < 1.5, label + " stream start must match source mouth");
  assert(dist(pourA.streamEnd, pourA.destMouth) < 1.5, label + " stream end must match dest mouth");
  assert(dist(pourA.sourceMouth, pourA.destMouth) < 18, label + " mouths should sit close during pour");
  const frames = frameStats(await page.evaluate(() => window.VialsApp.getFrameSamples()));
  console.log(label, "same-row frames", frames.frames, "avg", frames.avg.toFixed(2), "worst", frames.worst.toFixed(2));
  assert(frames.frames >= 8, label + " pour produced frames");
  assert(frames.avg < 16.7, label + " average frame time " + frames.avg);
  const moves = await page.evaluate(() => window.VialsApp.getGame().moves);
  assert(moves === 1, label + " pour applied");

  await page.locator("#undo").tap();
  const undone = await page.evaluate(() => window.VialsApp.getGame().moves);
  assert(undone === 0, label + " undo works after pour");

  await page.evaluate(() => window.VialsApp.startCampaign(55));
  await page.waitForSelector(".vial");
  if (label === "390") {
    await page.screenshot({ path: ARTIFACTS + "/vials_hidden_cork_lock.png", fullPage: false });
  }
  const cross = await findMove(page, "cross");
  assert(cross, label + " needs a cross-row pour");
  await tapVial(page, cross.from);
  await tapVial(page, cross.to);
  await waitIdle(page);
  const pourB = await page.evaluate(() => window.VialsApp.getPourAlign());
  assert(pourB && pourB.streamStart, label + " missing cross-row alignment sample");
  assert(dist(pourB.streamStart, pourB.sourceMouth) < 1.5, label + " cross stream start aligned");
  assert(dist(pourB.streamEnd, pourB.destMouth) < 1.5, label + " cross stream end aligned");
  const crossFrames = frameStats(await page.evaluate(() => window.VialsApp.getFrameSamples()));
  console.log(label, "cross-row frames", crossFrames.frames, "avg", crossFrames.avg.toFixed(2), "worst", crossFrames.worst.toFixed(2));
  assert(crossFrames.avg < 16.7, label + " cross average frame time " + crossFrames.avg);

  if (label === "390") {
    await page.evaluate(() => window.VialsApp.startCampaign(1));
    await page.waitForSelector(".vial");
    const shotSame = await findMove(page, "same");
    await tapVial(page, shotSame.from);
    await tapVial(page, shotSame.to);
    await capturePourShots(page, "vials_same_row_pour");

    await page.evaluate(() => window.VialsApp.startCampaign(55));
    await page.waitForSelector(".vial");
    const shotCross = await findMove(page, "cross");
    await tapVial(page, shotCross.from);
    await tapVial(page, shotCross.to);
    await capturePourShots(page, "vials_cross_row_pour");

    await page.evaluate(async () => {
      const Solver = window.VialsSolver;
      const Core = window.VialsCore;
      window.VialsApp.startCampaign(1);
      const g = window.VialsApp.getGame();
      const solved = Solver.solve(g.vials, { maxNodes: 20000 });
      for (const step of solved.moves) {
        Core.pour(window.VialsApp.getGame(), step.from, step.to);
      }
    });
    await page.evaluate(() => {
      const g = window.VialsApp.getGame();
      g.won = window.VialsCore.isWon(g.vials);
    });
    await page.evaluate(() => window.VialsApp.startCampaign(1));
    const solution = await page.evaluate(() => {
      return window.VialsSolver.solve(window.VialsApp.getGame().vials, { maxNodes: 20000 }).moves;
    });
    for (const step of solution) {
      await page.evaluate((m) => {
        window.VialsApp.tapVial(m.from);
        window.VialsApp.tapVial(m.to);
      }, step);
      await waitIdle(page);
    }
    await page.screenshot({ path: ARTIFACTS + "/vials_solved_vial.png", fullPage: false });
  }

  await context.setOffline(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  const body = await page.locator("body").innerText();
  assert(body.includes("Vials"), label + " offline reload missing Vials");
  await context.setOffline(false);

  const audio = await page.evaluate(() => window.VialsApp.getAudioState());
  assert(consoleErrors.length === 0, label + " console errors: " + consoleErrors.join(" | "));
  await context.close();
  return { label, frames, crossFrames, audio };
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
    const a = await runViewport(browser, { width: 390, height: 844 }, "390");
    const b = await runViewport(browser, { width: 430, height: 932 }, "430");
    await browser.close();
    console.log("browser tests ok");
    console.log(JSON.stringify({ a, b }, null, 2));
  } finally {
    server.kill("SIGTERM");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
