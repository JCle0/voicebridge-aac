const CACHE = 'voicebridge-v13';
const FILES = ['./', './index.html', './app.js?v=13', './manifest.json', './icon-192.png', './icon-512.png'];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.map((k) => k !== CACHE && caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Use the network when it answers quickly, otherwise the saved copy, so weak Wi-Fi never leaves a blank screen
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;

  e.respondWith((async () => {
    const fromCache = async () =>
      (await caches.match(e.request)) ||
      (e.request.mode === 'navigate' ? caches.match('./index.html') : undefined);

    const network = fetch(e.request);
    const slow = new Promise((resolve) => setTimeout(resolve, 3000));
    const first = await Promise.race([network.catch(() => null), slow]);
    if (first) return first;
    return (await fromCache()) || network;
  })());
});
