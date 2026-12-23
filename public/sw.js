// Vampir Köylü arka plan betiği.
// Oyun durumu (/api) hiçbir zaman saklanmaz. Sayfa her zaman önce ağdan gelir, böylece yeni sürüm hemen görünür;
// yalnızca çizimler ve derlenmiş dosyalar telefonda tutulur.
const CACHE = "vampir-koylu-v1";
const OFFLINE_URL = "/offline.html";
const SHELL = [OFFLINE_URL, "/icons/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

async function save(request, response) {
  if (response.status !== 200 || response.redirected) return;
  const cache = await caches.open(CACHE);
  await cache.put(request, response);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match(OFFLINE_URL)));
    return;
  }

  // Adında sürüm özeti olan dosyalar değişmez: varsa doğrudan telefondan.
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(caches.match(request).then((cached) => cached ?? fetch(request).then((response) => {
      event.waitUntil(save(request, response.clone()));
      return response;
    })));
    return;
  }

  // Çizimler: telefondaki hemen gösterilir, arkada yenisi alınır.
  if (url.pathname.startsWith("/game/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(caches.match(request).then((cached) => {
      const fresh = fetch(request).then((response) => {
        event.waitUntil(save(request, response.clone()));
        return response;
      });
      if (!cached) return fresh;
      event.waitUntil(fresh.catch(() => undefined));
      return cached;
    }));
  }
});
