/* Service worker: offline support with clean updates.
 * - Navigations: network-first, cache fallback.
 * - Code assets (js/css): network-first, cache fallback — one reload always gets fresh code.
 * - Media (audio/icon): cache-first (never change). */
const CACHE = 'chess-v9';

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(["./", "index.html", "manifest.json", "icon.svg"])).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('chess-') && k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;

  const isNav = e.request.mode === "navigate" ||
    (e.request.headers.get("accept") || "").includes("text/html");
  const isManifest = /(^|\/)manifest\.json$/.test(url.pathname);
  const isMedia = !isManifest && /\.(wav|mp3|svg|png|ico|json)$/.test(url.pathname);

  if (isNav) {
    e.respondWith(
      fetch(e.request)
        .then((resp) => {
          const copy = resp.clone();
          caches.open(CACHE).then((c) => c.put("./", copy));
          return resp;
        })
        .catch(() => caches.match("./"))
    );
    return;
  }

  if (isManifest) {
    // manifest: network-first so updates aren't stuck stale
    e.respondWith(
      fetch(e.request, { cache: "no-cache" })
        .then((resp) => {
          if (resp.ok) {
            const copy = resp.clone();
            caches.open(CACHE).then((c) => c.put(e.request, copy));
          }
          return resp;
        })
        .catch(() => caches.match(e.request, { ignoreSearch: true }))
    );
    return;
  }

  if (isMedia) {
    // cache-first: these never change
    e.respondWith(
      caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request))
    );
    return;
  }

  // code: network-first so updates always land; cache covers offline
  e.respondWith(
    fetch(e.request)
      .then((resp) => {
        if (resp.ok) {
          const copy = resp.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return resp;
      })
      .catch(() => caches.match(e.request))
  );
});
