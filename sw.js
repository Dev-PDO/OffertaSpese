// Service worker: cache solo dei file statici dell'app. Le chiamate ad API esterne (OSM, Prezzi in Vista, Open Food Facts) non vengono mai memorizzate.
const CACHE = 'offertespesa-v3';
const ASSETS = [
  './', './index.html', './styles.css', './manifest.json',
  './js/app.js', './js/geo.js', './js/stores.js', './js/prices.js', './js/cart.js', './js/scanner.js',
  './data/catalogo-esempio.json',
  './icons/icon-192.png', './icons/icon-512.png', './icons/maskable-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Solo file della stessa origine (app); tutto il resto va in rete senza cache.
  if (url.origin !== self.location.origin) return;
  // Rete prima (versione sempre aggiornata), cache se offline.
  e.respondWith(
    fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then(m => m || caches.match('./index.html')))
  );
});
