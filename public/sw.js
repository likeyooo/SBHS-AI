// Server fills the version and exact allowlist from the same build it serves.
const version = '__SBHS_BUILD__';
const paths = new Set(/*SBHS_FILES*/[]);
const prefix = 'sbhs-static-';
const bucket = prefix + version;
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(bucket);
    await cache.addAll(Array.from(paths, path => new Request(path, {cache:'reload',credentials:'omit'})));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith(prefix) && k !== bucket).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const { origin, pathname, search } = new URL(request.url);
  if (request.method !== 'GET' || origin !== self.location.origin || search || !paths.has(pathname)) return;
  event.respondWith((async () => {
    try {
      const response = await fetch(request);
      if (response.ok || response.status < 500) return response;
    } catch {}
    const cache = await caches.open(bucket);
    return await cache.match(pathname) || Response.error();
  })());
});
