// Network-first: при наличии сети всегда берём свежие файлы и обновляем кэш,
// без сети отдаём последнюю сохранённую версию. Так правки доезжают до телефона сами.
// VERSION поднимать при каждом выпуске. IndexedDB здесь не затрагивается.
const VERSION = 'tracker-v12';
const FILES = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './js/app.js',
  './js/journal.js',
  './js/db.js',
  './js/dates.js',
  './js/schema.js',
  './js/icons.js',
  './js/xlsx.js',
  './js/custom.js',
  './js/cycle.js',
  './js/export.js',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => (k.startsWith('tracker-') || /^v[1-4]$/.test(k)) && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || !FILES.some(path => new URL(path, self.registration.scope).pathname === url.pathname)) return;
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' })
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true })),
  );
});
