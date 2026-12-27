/* Muster Lane service worker — prefix-isolated offline cache. */
const CACHE = "muster-lane-v6";
const PRECACHE = [
  "./",
  "./index.html",
  "./manifest.json",
  "./sw.js",
  "./assets/index-BL0W3s-z.js",
  "./assets/index-DPSUrWkr.css",
  "./icon-192.png",
  "./icon-512.png",
  "./apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key.startsWith("muster-lane-") && key !== CACHE).map((key) => caches.delete(key)))
    ).then(() => self.clients.claim())
  );
});

function isMedia(url) {
  return /\.(?:png|jpe?g|webp|gif|svg|ico|wav|mp3)$/i.test(url.pathname);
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
  event.respondWith(networkFirst(req));
});
