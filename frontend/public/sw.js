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

// Web Push: shows a system notification when the backend's daily 18:00
// reminder (or any future push) arrives. The payload is plain JSON set by
// the server (see backend/src/routes/push.ts) — { title, body, url }.
self.addEventListener("push", (event) => {
  let data = { title: "宝宝成长档案", body: "你有一条新提醒", url: "./" };
  try {
    if (event.data) data = { ...data, ...event.data.json() };
  } catch {
    // Non-JSON payload (shouldn't happen from our own backend) — fall
    // back to the generic text above rather than failing to show anything.
  }
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: "icons/favicon-32.png",
      data: { url: data.url || "./" },
    })
  );
});

// Clicking the notification focuses an already-open tab if there is one,
// otherwise opens a new one at the URL the push payload pointed to.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = new URL(event.notification.data?.url || "./", self.location.href).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url === targetUrl && "focus" in client) return client.focus();
      }
      if (clients.length > 0 && "focus" in clients[0]) {
        clients[0].focus();
        return clients[0].navigate ? clients[0].navigate(targetUrl) : undefined;
      }
      return self.clients.openWindow(targetUrl);
    })
  );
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
