// Service worker of createIt (generated at build time from build/sw.template.js).
const CACHE = __CACHE__;
const FILES = __FILES__;
const base = new URL('./', self.location.href);
const urls = FILES.map((file) => new URL(file, base).href);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(urls))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('createit-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    // The page itself: newest version when online, the cached one offline.
    event.respondWith(
      fetch(request).catch(() => caches.match(new URL('index.html', base).href, { ignoreVary: true }).then((r) => r || Response.error())),
    );
    return;
  }
  // Build files have content hashes in their names: the cache is always right. ignoreVary:
  // module scripts are CORS requests, the precache requests were not (Vary: Origin).
  event.respondWith(caches.match(request, { ignoreSearch: true, ignoreVary: true }).then((cached) => cached || fetch(request)));
});
