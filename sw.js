const CACHE = 'voicebridge-v16';
const FILES = ['./', './index.html', './app.js?v=16', './manifest.json', './icon-192.png', './icon-512.png', './icon-maskable-512.png'];

// The face tracker is a large download that never changes, so it is kept across app updates.
// After the first time, eye tracking starts quickly and works without internet.
const TRACKER_CACHE = 'voicebridge-tracker-0.10.3';
const TRACKER_FILES = [
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.3',
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/'
];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
});

self.addEventListener('activate', (e) => {
  const keep = [CACHE, TRACKER_CACHE];
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.map((k) => !keep.includes(k) && caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function trackerFile(url) {
  const cache = await caches.open(TRACKER_CACHE);
  const saved = await cache.match(url);
  if (saved) return saved;
  const fresh = await fetch(url, { mode: 'cors', credentials: 'omit' });
  if (fresh.ok) cache.put(url, fresh.clone()).catch(() => {}); // no room to keep it is not a reason to fail
  return fresh;
}

// Use the network when it answers quickly, otherwise the saved copy, so weak Wi-Fi never leaves a blank screen
async function appFile(request) {
  const fromCache = async () =>
    (await caches.match(request)) ||
    (request.mode === 'navigate' ? caches.match('./index.html') : undefined);

  const network = fetch(request);
  const slow = new Promise((resolve) => setTimeout(resolve, 3000));
  const first = await Promise.race([network.catch(() => null), slow]);
  if (first) return first;
  return (await fromCache()) || network;
}

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  if (TRACKER_FILES.some((start) => e.request.url.startsWith(start))) return e.respondWith(trackerFile(e.request.url));
  if (new URL(e.request.url).origin === self.location.origin) e.respondWith(appFile(e.request));
});
