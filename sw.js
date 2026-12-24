// Naikkan angka ini setiap kali ada file aplikasi yang berubah.
const VERSION = 3;

const PREFIX = 'satu-ronde-';
const CACHE = `${PREFIX}${VERSION}`;
const ASSETS = [
  'index.html',
  'manifest.webmanifest',
  'css/style.css',
  'js/logic.js',
  'js/store.js',
  'js/music.js',
  'js/settings.js',
  'js/app.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/logo.jpg',
];

self.addEventListener('install', (event) => {
  // cache: 'reload' melewati cache HTTP, agar versi baru tidak berisi file lama.
  event.waitUntil(caches.open(CACHE).then((cache) =>
    cache.addAll(ASSETS.map((url) => new Request(url, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  // Alamat github.io dipakai bersama proyek lain: hapus hanya cache milik aplikasi ini.
  event.waitUntil(caches.keys().then((names) => Promise.all(
    names.filter((n) => n.startsWith(PREFIX) && n !== CACHE).map((n) => caches.delete(n)))));
});

self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const key = request.mode === 'navigate' ? 'index.html' : request;
    return (await cache.match(key, { ignoreSearch: true })) ?? fetch(request);
  })());
});
