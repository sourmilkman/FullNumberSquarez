const CACHE_NAME = 'number-squarez-v12';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './styles.css?v=15',
  './app.js',
  './app.js?v=15',
  './manifest.json',
  './games/numberSquarez1/index.html',
  './games/numberSquarez1/manifest.json',
  './games/numberSquarez1/service-worker.js',
  './games/numberSquarez1/icon192.png',
  './games/numberSquarez1/icon512.png',
  './games/numberSquarez2/index.html',
  './games/numberSquarez2/game.js',
  './games/numberSquarez2/manifest.json',
  './games/numberSquarez2/service-worker.js',
  './games/numberSquarez2/icon192.png',
  './games/numberSquarez2/icon512.png',
  './games/numberSquarez3/index.html',
  './games/numberSquarez3/game.js',
  './games/numberSquarez3/manifest.json',
  './games/numberSquarez3/service-worker.js',
  './games/numberSquarez3/icon192.png',
  './games/numberSquarez3/icon512.png',
  './games/numberSquarez4/index.html',
  './games/numberSquarez4/game.js',
  './games/numberSquarez4/manifest.json',
  './games/numberSquarez4/service-worker.js',
  './games/numberSquarez4/icon.svg',
  './games/numberSquarez4/icon192.png',
  './games/numberSquarez4/icon512.png',
  './games/numberSquarez5/index.html',
  './games/numberSquarez5/game.js',
  './games/numberSquarez5/manifest.json',
  './games/numberSquarez5/service-worker.js',
  './games/numberSquarez5/icon192.png',
  './games/numberSquarez5/icon512.png',
  './games/numberSquarez6/index.html',
  './games/numberSquarez6/game.js',
  './games/numberSquarez6/manifest.json',
  './games/numberSquarez6/service-worker.js',
  './games/numberSquarez6/icon.svg',
  './games/numberSquarez6/icon192.png',
  './games/numberSquarez6/icon512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request).then(cached => {
      if (cached) return cached;
      return fetch(event.request).then(response => {
        if (response && response.status === 200) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy)).catch(() => {});
        }
        return response;
      }).catch(() => caches.match('./index.html'));
    })
  );
});
