/* Chess service worker: offline support with prefix-isolated caches.
 * HTML/JS/CSS/manifest/sw.js: network-first with cache fallback.
 * Icons and audio: cache-first. */
const CACHE = "chess-v10";
const PRECACHE = [
  "./",
  "./index.html",
  "./manifest.json",
  "./sw.js",
  "./css/style.css",
  "./js/app.js",
  "./js/engine-worker.js",
  "./vendor/chess.js",
  "./icon.svg",
  "./audio/move.wav",
  "./audio/capture.wav",
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith("chess-") && k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

function isMedia(url) {
  return /\.(?:wav|mp3|svg|png|ico|jpe?g|webp)$/i.test(url.pathname);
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

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;

  if (isMedia(url)) {
    e.respondWith(cacheFirst(e.request));
    return;
  }
  e.respondWith(networkFirst(e.request));
});
