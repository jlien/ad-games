/* Tidebloom service worker — prefix-isolated offline cache. */
const CACHE = "tidebloom-v2";
const PRECACHE = [
  "./",
  "./index.html",
  "./sw.js",
  "./assets/index-BRoCT-uJ.css",
  "./assets/index-CvtEvnwI.js",
  "./icons/apple-touch-icon.png",
  "./icons/favicon-32.png",
  "./icons/icon-192.png",
  "./icons/icon-512-maskable.png",
  "./icons/icon-512.png",
  "./manifest.webmanifest",
  "./og.jpg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith("tidebloom-") && k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});

const NETWORK_TIMEOUT_MS = 3500;

function isImageRequest(req, url) {
  if (req.destination === "image") return true;
  return /\.(?:png|jpe?g|webp|gif|svg|ico)$/i.test(url.pathname);
}

function networkRequest(req) {
  if (req.mode === "navigate") {
    return fetch(req.url, { cache: "no-cache", credentials: "same-origin", redirect: "follow" });
  }
  return fetch(req, { cache: "no-cache" });
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("network-timeout")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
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
    const res = await withTimeout(networkRequest(req), NETWORK_TIMEOUT_MS);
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
  const res = await withTimeout(fetch(req), NETWORK_TIMEOUT_MS);
  if (res && res.ok) await cachePut(req, res);
  return res;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (isImageRequest(req, url)) {
    event.respondWith(cacheFirst(req));
    return;
  }
  event.respondWith(networkFirst(req));
});
