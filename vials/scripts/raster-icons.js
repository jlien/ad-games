"use strict";

const { spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const dir = path.join(__dirname, "..");
const svg = fs.readFileSync(path.join(dir, "icon.svg"), "utf8");

function raster(size, outName) {
  const html = path.join("/tmp", "vials-icon-" + size + ".html");
  fs.writeFileSync(
    html,
    "<!doctype html><html><body style='margin:0;background:#0b0b14'>" +
      svg.replace("<svg ", "<svg width='" + size + "' height='" + size + "' ") +
      "</body></html>"
  );
  const out = path.join(dir, outName);
  const result = spawnSync(
    "/usr/bin/google-chrome",
    [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      "--hide-scrollbars",
      "--window-size=" + size + "," + size,
      "--screenshot=" + out,
      "file://" + html,
    ],
    { encoding: "utf8" }
  );
  if (result.status !== 0) {
    throw new Error("chrome screenshot failed for " + outName + ": " + result.stderr);
  }
  console.log("wrote", out);
}

raster(192, "icon-192.png");
raster(512, "icon-512.png");
raster(180, "apple-touch-icon.png");
