/* Ad Games collection service worker.
 * Scope is the collection root (./). Game folders register their own workers
 * at /chess/, /tidebloom/, /musterlane/, /sudoku/, /lexi/, /revline/, and /vials/. Browsers
 * give the longest matching scope control, so a game page is owned by that
 * game's worker once it has registered. This worker only caches the landing
 * page and the icons that page loads, and it never deletes another game's caches. */
const CACHE = "ad-games-root-v5";
const PRECACHE = [
  "./",
  "./index.html",
  "./sw.js",
  "./chess/icon.svg",
  "./tidebloom/icons/icon-192.png",
  "./musterlane/icon-192.png",
  "./musterlane/apple-touch-icon.png",
  "./sudoku/icon-192.png",
  "./sudoku/icon.svg",
  "./lexi/icon-192.png",
  "./lexi/icon.svg",
  "./revline/icon-192.png",
  "./vials/icon-192.png",
  "./vials/icon.svg",
];

const LANDING_PATHS = [
  "/index.html",
  "/sw.js",
  "/chess/icon.svg",
  "/tidebloom/icons/icon-192.png",
  "/musterlane/icon-192.png",
  "/musterlane/apple-touch-icon.png",
  "/sudoku/icon-192.png",
  "/sudoku/icon.svg",
  "/lexi/icon-192.png",
  "/lexi/icon.svg",
  "/revline/icon-192.png",
  "/vials/icon-192.png",
  "/vials/icon.svg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key.startsWith("ad-games-root-") && key !== CACHE).map((key) => caches.delete(key)))
    ).then(() => self.clients.claim())
  );
});

function scopePath() {
  return new URL("./", self.location.href).pathname;
}

function isLandingNavigation(url) {
  const root = scopePath();
  return url.pathname === root || url.pathname === root + "index.html";
}

function isLandingAsset(url) {
  const root = scopePath();
  if (!url.pathname.startsWith(root)) return false;
  const rel = url.pathname.slice(root.length - 1);
  return LANDING_PATHS.some((suffix) => rel.endsWith(suffix) || url.pathname === root + suffix.slice(1));
}

function isMedia(url) {
  return /\.(?:png|jpe?g|webp|gif|svg|ico)$/i.test(url.pathname);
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

  const landingNav = req.mode === "navigate" && isLandingNavigation(url);
  const landingAsset = isLandingAsset(url);
  if (!landingNav && !landingAsset) return;

  if (isMedia(url)) {
    event.respondWith(cacheFirst(req));
    return;
  }
  event.respondWith(networkFirst(req));
});
