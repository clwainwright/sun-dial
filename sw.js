// Cache-first service worker. The whole app is one self-contained page with no network
// calls of its own, so once these files are cached it runs entirely offline.
//
// Bump CACHE whenever you change index.html — the old cache is dropped on activate.
const CACHE = 'sundial-v4';
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-32.png',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-640.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  if(e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request).then(hit => hit || fetch(e.request).catch(() => {
      // A navigation with no cache hit and no network: fall back to the app itself.
      if(e.request.mode === 'navigate') return caches.match('./index.html');
      throw new Error('offline');
    }))
  );
});
