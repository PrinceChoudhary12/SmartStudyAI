/* global self, caches, fetch, Request, Response, URL, BUILD */
const prefix = 'smartstudy-public-';
const cacheName = prefix + BUILD.version;
const offline = '/pwa/offline.html';
const publicFiles = new Set(BUILD.files);

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      await cache.addAll(
        BUILD.files.map((path) => new Request(path, { credentials: 'omit', redirect: 'error' })),
      );
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // Keep one previous asset generation available for tabs still using its hashed chunks.
      const previous = (await caches.keys()).filter(
        (name) => name.startsWith(prefix) && name !== cacheName,
      );
      await Promise.all(previous.slice(0, -1).map((name) => caches.delete(name)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'ACTIVATE_UPDATE' && event.source?.type === 'window') {
    event.waitUntil(self.skipWaiting());
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  const lowerPath = url.pathname.toLowerCase();
  if (
    request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    lowerPath === '/api' ||
    lowerPath.startsWith('/api/') ||
    lowerPath === '/healthz'
  ) {
    return;
  }

  if (request.mode === 'navigate' && !url.pathname.includes('.') && !url.pathname.includes('%')) {
    event.respondWith(
      fetch(request, { cache: 'no-store' }).catch(
        async () => (await (await caches.open(cacheName)).match(offline)) ?? Response.error(),
      ),
    );
    return;
  }

  if (url.search || request.headers.has('Range')) return;
  if (publicFiles.has(url.pathname)) {
    event.respondWith(
      (async () => (await (await caches.open(cacheName)).match(request)) ?? fetch(request))(),
    );
  } else if (/^\/assets\/[\w-]+\.(?:js|css|woff2?)$/.test(url.pathname)) {
    event.respondWith(
      (async () => {
        const previous = (await caches.keys())
          .filter((name) => name.startsWith(prefix) && name !== cacheName)
          .at(-1);
        return (previous && (await (await caches.open(previous)).match(request))) || fetch(request);
      })(),
    );
  }
});
