const scope = new URL(self.registration.scope);
const cachePrefix = `descomplica-shell:${scope.href}:`;
const worker = new URL(self.location.href);
const cacheName = cachePrefix + worker.search;
const assets = new Set([new URL("icon.svg", scope).href]);
for (const entry of worker.searchParams.getAll("entry")) {
  try {
    const entryUrl = new URL(entry, scope);
    if (entryUrl.origin === scope.origin) assets.add(entryUrl.href);
  } catch {
    // Ignore malformed entry URLs.
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) =>
    cache.addAll([scope.href, ...assets].map((url) => new Request(url, { cache: "reload" })))
  ));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) => key.startsWith(cachePrefix) && key !== cacheName)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== scope.origin) return;
  if (request.mode === "navigate" && (url.pathname === scope.pathname || url.pathname === `${scope.pathname}index.html`)) {
    event.respondWith(fetch(request).catch(async () =>
      (await (await caches.open(cacheName)).match(scope.href)) || Response.error()
    ));
  } else if (assets.has(url.href)) {
    event.respondWith((async () =>
      (await (await caches.open(cacheName)).match(request)) || fetch(request)
    )());
  }
});
