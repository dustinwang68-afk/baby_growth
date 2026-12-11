// Minimal hand-written service worker: no build step/plugin involved, so
// there's nothing that can go subtly out of sync with the Vite build.
//
// Strategy: network-first for same-origin GET requests, falling back to a
// cached copy only when the network is unavailable (offline / flaky wifi).
// This means online users always get the latest deployed version — the
// cache is purely an offline safety net, never a source of staleness.
//
// API calls to the backend (a different origin) are intentionally left
// untouched: family data should never be served from a stale cache, the
// app's own loading/error states already handle a failed request.
//
// Bump CACHE_NAME any time you want to force every installed copy to drop
// its old cached files (not required for correctness, just housekeeping).
const CACHE_NAME = "baby-growth-app-v1";

self.addEventListener("install", (event) => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // never touch cross-origin (API) calls

  event.respondWith(
    fetch(req)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        return res;
      })
      .catch(async () => {
        const cached = await caches.match(req, { ignoreSearch: true });
        if (cached) return cached;
        // Fall back to the cached app shell for navigations so a deep link
        // still opens the app while offline (client-side router takes it
        // from there); otherwise just surface the network failure.
        if (req.mode === "navigate") {
          const shell = await caches.match("./index.html");
          if (shell) return shell;
        }
        return Response.error();
      })
  );
});
