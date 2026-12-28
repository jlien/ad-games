import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");

function findHtml(dir) {
  const direct = path.join(dir, "index.html");
  if (fs.existsSync(direct)) return direct;
  const nested = path.join(dir, "src", "index.html");
  if (fs.existsSync(nested)) return nested;
  throw new Error("built index.html not found");
}

const builtHtml = findHtml(dist);
let html = fs.readFileSync(builtHtml, "utf8");
html = html.replace(/(href|src)="\.\.\/assets\//g, '$1="./assets/');
html = html.replace(/(href|src)="\/assets\//g, '$1="./assets/');
fs.writeFileSync(path.join(root, "index.html"), html);

const distAssets = path.join(dist, "assets");
const outAssets = path.join(root, "assets");
fs.rmSync(outAssets, { recursive: true, force: true });
fs.mkdirSync(outAssets, { recursive: true });
for (const name of fs.readdirSync(distAssets)) {
  fs.copyFileSync(path.join(distAssets, name), path.join(outAssets, name));
}

const assetFiles = fs.readdirSync(outAssets)
  .filter((name) => /\.(js|css)$/.test(name))
  .map((name) => "./assets/" + name)
  .sort();

const precache = [
  "./",
  "./index.html",
  "./manifest.json",
  "./sw.js",
  "./icon-192.png",
  "./icon-512.png",
  "./apple-touch-icon.png",
  ...assetFiles,
];

const sw = `/* Revline service worker — prefix-isolated offline cache. */
const CACHE = "revline-v3";
const PRECACHE = ${JSON.stringify(precache)};

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key.startsWith("revline-") && key !== CACHE).map((key) => caches.delete(key)))
    ).then(() => self.clients.claim())
  );
});

function isMedia(url) {
  return /\\.(?:png|jpe?g|webp|gif|svg|ico)$/i.test(url.pathname);
}

function isCode(req, url) {
  if (req.mode === "navigate") return true;
  return /\\.(?:html|js|css|json|webmanifest)$/i.test(url.pathname) || url.pathname.endsWith("/sw.js");
}

async function cachePut(req, res) {
  if (!res || !res.ok) return;
  const cache = await caches.open(CACHE);
  await cache.put(req, res.clone());
}

async function cacheMatch(req) {
  const cache = await caches.open(CACHE);
  const direct = await cache.match(req, { ignoreSearch: true });
  if (direct) return direct;
  if (req.mode === "navigate") {
    return (await cache.match("./index.html")) || (await cache.match("./"));
  }
  return undefined;
}

async function networkFirst(req) {
  try {
    const res = req.mode === "navigate"
      ? await fetch(req.url, { cache: "no-cache", credentials: "same-origin", redirect: "follow" })
      : await fetch(req, { cache: "no-cache" });
    if (res && res.ok) await cachePut(req, res);
    return res;
  } catch (err) {
    const cached = await cacheMatch(req);
    if (cached) return cached;
    throw err;
  }
}

async function cacheFirst(req) {
  const cached = await caches.open(CACHE).then((cache) => cache.match(req, { ignoreSearch: true }));
  if (cached) return cached;
  const res = await fetch(req);
  if (res && res.ok) await cachePut(req, res);
  return res;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (isMedia(url)) {
    event.respondWith(cacheFirst(req));
    return;
  }
  if (isCode(req, url) || req.mode === "navigate") {
    event.respondWith(networkFirst(req));
    return;
  }
  event.respondWith(networkFirst(req));
});
`;

fs.writeFileSync(path.join(root, "sw.js"), sw);
fs.rmSync(dist, { recursive: true, force: true });
console.log("wrote index.html, assets, and sw.js with", precache.length, "precache entries");
