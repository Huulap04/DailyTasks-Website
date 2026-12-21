const SHELL_CACHE = "daily-tasks-shell-v3";
const ASSET_CACHE = "daily-tasks-assets-v3";
const APP_SHELL = [
  "/",
  "/index.html",
  "/offline.html",
  "/site.webmanifest",
  "/icon-192.png",
  "/icon-512.png",
  "/icon_app.svg",
  "/screenshot-wide.png",
  "/screenshot-mobile.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      const manifestResponse = await fetch("/build-manifest.json");
      if (!manifestResponse.ok) {
        throw new Error("Could not load the production asset manifest.");
      }

      const manifest = await manifestResponse.json();
      const buildAssets = Object.values(manifest).flatMap((entry) => [
        `/${entry.file}`,
        ...(entry.css || []).map((file) => `/${file}`),
        ...(entry.assets || []).map((file) => `/${file}`),
      ]);
      const assetCache = await caches.open(ASSET_CACHE);
      await Promise.all([
        cache.addAll(APP_SHELL),
        assetCache.addAll([...new Set(buildAssets)]),
      ]);
    })(),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter(
            (key) =>
              key.startsWith("daily-tasks-") &&
              ![SHELL_CACHE, ASSET_CACHE].includes(key),
          )
          .map((key) => caches.delete(key)),
      ),
    ),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const requestUrl = new URL(request.url);

  if (request.method !== "GET" || requestUrl.origin !== self.location.origin) {
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put("/index.html", copy));
          }
          return response;
        })
        .catch(async () =>
          (await caches.match("/index.html")) ||
          (await caches.match("/offline.html")),
        ),
    );
    return;
  }

  if (requestUrl.pathname.startsWith("/assets/")) {
    event.respondWith(
      caches.open(ASSET_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;

        const response = await fetch(request);
        if (response.ok) await cache.put(request, response.clone());
        return response;
      }),
    );
  }
});
