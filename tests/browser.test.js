"use strict";

const { chromium } = require("/tmp/pw/node_modules/playwright");
const { spawn } = require("child_process");
const path = require("path");

const PORT = 4173;
const BASE = "http://127.0.0.1:" + PORT + "/ad-games";
const ARTIFACT = "/opt/cursor/artifacts/sudoku_note_mode_iphone.png";

function assert(cond, msg) {
  if (!cond) throw new Error(msg || "assertion failed");
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForServer() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(BASE + "/");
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

async function emptyCells(page) {
  return page.evaluate(() => {
    const game = window.SudokuApp.getGame();
    const out = [];
    for (let i = 0; i < 81; i++) if (!game.puzzle[i] && !game.values[i]) out.push(i);
    return out;
  });
}

async function cellCenter(page, i) {
  const box = await page.locator('.cell[data-i="' + i + '"]').boundingBox();
  assert(box, "missing cell " + i);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function main() {
  const server = spawn(process.execPath, [path.join(__dirname, "serve-ad-games.js")], {
    env: { ...process.env, PORT: String(PORT) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const errors = [];
  server.stderr.on("data", (d) => errors.push(String(d)));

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

    await page.goto(BASE + "/sudoku/", { waitUntil: "networkidle" });
    await page.waitForSelector(".cell");
    await page.waitForFunction(() => window.SudokuApp && window.SudokuApp.getGame());
    await waitForSW(page);

    let empties = await emptyCells(page);
    assert(empties.length >= 3, "need empty cells");

    // Single tap selects and a digit enters a value.
    const a = empties[0];
    let pt = await cellCenter(page, a);
    await page.touchscreen.tap(pt.x, pt.y);
    await sleep(50);
    const selected = await page.evaluate(() => window.SudokuApp.getGame().selected);
    assert(selected === a, "single tap should select cell");
    const noteModeAfterTap = await page.evaluate(() => window.SudokuApp.getGame().noteMode);
    assert(noteModeAfterTap === false, "single tap stays in normal mode");
    const solutionA = await page.evaluate((i) => window.SudokuApp.getGame().solution[i], a);
    await page.locator('.key[data-n="' + solutionA + '"]').tap();
    const placed = await page.evaluate((i) => window.SudokuApp.getGame().values[i], a);
    assert(placed === solutionA, "digit entry failed");

    // Double-tap enters note mode and toggles pencil marks.
    empties = await emptyCells(page);
    const b = empties[0];
    pt = await cellCenter(page, b);
    await page.touchscreen.tap(pt.x, pt.y);
    await sleep(80);
    await page.touchscreen.tap(pt.x, pt.y);
    await sleep(50);
    let state = await page.evaluate(() => {
      const g = window.SudokuApp.getGame();
      return { noteMode: g.noteMode, selected: g.selected };
    });
    assert(state.noteMode === true, "double-tap should enter note mode");
    assert(state.selected === b, "double-tap should keep the cell selected");
    await page.locator('.key[data-n="4"]').tap();
    let notes = await page.evaluate((i) => window.SudokuApp.getGame().notes[i], b);
    assert(notes & (1 << 4), "double-tap note mode should add pencil mark 4");
    await page.locator('.key[data-n="4"]').tap();
    notes = await page.evaluate((i) => window.SudokuApp.getGame().notes[i], b);
    assert(!(notes & (1 << 4)), "second digit tap should remove pencil mark 4");
    await page.locator('.key[data-n="2"]').tap();
    await page.locator('.key[data-n="7"]').tap();

    // Long-press enters note mode on another cell.
    empties = await emptyCells(page);
    const c = empties.find((i) => i !== b);
    pt = await cellCenter(page, c);
    await page.mouse.move(pt.x, pt.y);
    await page.mouse.down();
    await sleep(420);
    await page.mouse.up();
    await sleep(50);
    state = await page.evaluate(() => {
      const g = window.SudokuApp.getGame();
      return { noteMode: g.noteMode, selected: g.selected };
    });
    assert(state.noteMode === true, "long-press should enter note mode");
    assert(state.selected === c, "long-press should select the held cell");
    await page.locator('.key[data-n="8"]').tap();
    notes = await page.evaluate((i) => window.SudokuApp.getGame().notes[i], c);
    assert(notes & (1 << 8), "long-press note mode should add pencil mark 8");
    await page.locator('.key[data-n="8"]').tap();
    notes = await page.evaluate((i) => window.SudokuApp.getGame().notes[i], c);
    assert(!(notes & (1 << 8)), "long-press note mode should remove pencil mark 8");
    await page.locator('.key[data-n="1"]').tap();
    await page.locator('.key[data-n="6"]').tap();
    await page.locator('.key[data-n="9"]').tap();

    const pill = await page.locator("#mode-pill").innerText();
    assert(/Note Mode/i.test(pill), "status pill should show Note Mode");
    await page.screenshot({ path: ARTIFACT, fullPage: false });

    assert(consoleErrors.length === 0, "sudoku console errors: " + consoleErrors.join(" | "));

    // Offline / airplane-mode checks for the collection.
    const pages = [
      { url: BASE + "/", needle: "Ad Games" },
      { url: BASE + "/sudoku/", needle: "Sudoku" },
      { url: BASE + "/chess/", needle: "Chess" },
      { url: BASE + "/tidebloom/", needle: "Tidebloom" },
      { url: BASE + "/musterlane/", needle: "Muster Lane" },
    ];

    for (const item of pages) {
      const p = await context.newPage();
      const errs = [];
      p.on("pageerror", (err) => errs.push(String(err)));
      p.on("console", (msg) => {
        if (msg.type() === "error") errs.push(msg.text());
      });
      await p.goto(item.url, { waitUntil: "networkidle" });
      await waitForSW(p);
      await context.setOffline(true);
      await p.reload({ waitUntil: "domcontentloaded" });
      const body = await p.locator("body").innerText();
      const title = await p.title();
      assert(
        body.includes(item.needle) || title.includes(item.needle),
        item.url + " offline missing " + item.needle + " title=" + title
      );
      const html = await p.content();
      assert(html.length > 200, item.url + " offline empty document");
      assert(errs.length === 0, item.url + " offline console errors: " + errs.join(" | "));
      await context.setOffline(false);
      await p.close();
      console.log("offline ok", item.url);
    }

    await browser.close();
    console.log("browser tests ok");
  } finally {
    server.kill("SIGTERM");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
