const cachePrefix = 'italy-2027-shell-';
const cacheName = cachePrefix + '2';
const resolve = (path) => new URL(path, self.registration.scope).href;
const shell = resolve('index.html');
const assets = new Set([
  shell,
  resolve('style.css?v=10'),
  resolve('app.js?v=8'),
  resolve('guide.js?v=7'),
  resolve('offline.js?v=1'),
  resolve('vendor/leaflet.css'),
  resolve('vendor/leaflet.js'),
]);

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll([...assets].map((url) => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith(cachePrefix) && name !== cacheName)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const page = url.origin + url.pathname;
  if (request.mode === 'navigate' && (page === shell || page === self.registration.scope)) {
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(cacheName);
      return (await cache.match(shell)) ?? Response.error();
    }));
  } else if (assets.has(request.url)) {
    event.respondWith((async () => {
      const cache = await caches.open(cacheName);
      return (await cache.match(request)) ?? fetch(request);
    })());
  }
});
