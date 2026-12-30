const APP_SHELL_CACHE = "siput-shell-v2";
const API_CACHE = "siput-api-v2";
const STATIC_ASSET_REGEX = /\.(?:js|css|png|jpg|jpeg|webp|svg|ico|woff2?|ttf|webmanifest)$/i;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(APP_SHELL_CACHE)
      .then((cache) => cache.addAll(["/", "/index.html", "/manifest.webmanifest", "/favicon.png"]).catch(() => undefined))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== APP_SHELL_CACHE && k !== API_CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("push", (event) => {
  let payload = {
    title: "SIPUT PKBM",
    body: "Ada pemberitahuan baru dari sekolah Anda.",
    url: "/",
    tag: "siput-pkbm-notif",
  };
  try {
    if (event.data) {
      const parsed = event.data.json();
      payload = {
        title: parsed.title || payload.title,
        body: parsed.body || payload.body,
        url: parsed.url || payload.url,
        tag: parsed.tag || payload.tag,
      };
    }
  } catch {
    if (event.data) {
      payload.body = event.data.text() || payload.body;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: payload.tag,
      renotify: true,
      data: { url: payload.url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.startsWith(self.location.origin) && "focus" in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    }),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // 1. Navigasi halaman SPA: Network-First, fallback ke cached index.html agar PWA tetap terbuka saat offline
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(APP_SHELL_CACHE).then((cache) => cache.put("/index.html", copy)).catch(() => undefined);
          }
          return res;
        })
        .catch(async () => {
          const cache = await caches.open(APP_SHELL_CACHE);
          const cachedShell = (await cache.match("/index.html")) || (await cache.match("/"));
          if (cachedShell) return cachedShell;
          return new Response(
            '<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SIPUT PKBM — Mode Offline</title><body style="font-family:system-ui,sans-serif;padding:2rem;background:#0f172a;color:#f8fafc"><main style="max-width:480px;margin:2rem auto"><h1>Tidak terhubung ke internet</h1><p>Buka SIPUT PKBM sekali saat online agar tampilan offline tersimpan otomatis di perangkat Anda.</p></main></body></html>',
            { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
          );
        }),
    );
    return;
  }

  // 2. Aset statis (JS/CSS/gambar/font): Cache-First dengan pembaruan latar belakang
  if (url.pathname.startsWith("/assets/") || STATIC_ASSET_REGEX.test(url.pathname)) {
    event.respondWith(
      caches.open(APP_SHELL_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        const networkPromise = fetch(req)
          .then((res) => {
            if (res && res.ok) cache.put(req, res.clone()).catch(() => undefined);
            return res;
          })
          .catch(() => null);
        if (cached) return cached;
        const fresh = await networkPromise;
        return fresh || new Response("", { status: 504 });
      }),
    );
    return;
  }

  // 3. Read-only GET /api/* (kecuali auth & internal): Network-First dengan fallback cache data terakhir
  if (
    url.pathname.startsWith("/api/") &&
    !url.pathname.startsWith("/api/auth/") &&
    !url.pathname.startsWith("/api/internal/")
  ) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(API_CACHE).then((cache) => cache.put(req, copy)).catch(() => undefined);
          }
          return res;
        })
        .catch(async () => {
          const cache = await caches.open(API_CACHE);
          const cached = await cache.match(req);
          if (cached) return cached;
          return new Response(
            JSON.stringify({ error: "Sedang offline dan data halaman ini belum pernah tersimpan di perangkat." }),
            { status: 503, headers: { "Content-Type": "application/json; charset=utf-8" } },
          );
        }),
    );
  }
});
