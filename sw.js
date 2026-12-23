/* Kashkha · works offline. Made by tools/release.py: don't edit the list by hand. */
const VERSION = '1.0.12';
const RELEASED = '2026-12-23';
const NOTES = 'Front and back: the camera takes the front, then asks you to turn the piece over for the back (or tap Front only)|Choose from Photos: pick fronts and backs together, Kashkha pairs them for you|Cleaner cut-outs, and the 360° try-on shows your real backs';
const CACHE = 'kashkha-' + VERSION;
const FILES = [
  "./",
  "index.html",
  "assets/samples/blazer-navy.webp",
  "assets/samples/chinos-beige.webp",
  "assets/samples/jacket-denim.webp",
  "assets/samples/jeans-dark.webp",
  "assets/samples/knit-cream.webp",
  "assets/samples/loafers-brown.webp",
  "assets/samples/overshirt-olive.webp",
  "assets/samples/polo-navy.webp",
  "assets/samples/shirt-lightblue.webp",
  "assets/samples/shirt-white.webp",
  "assets/samples/shoes-black.webp",
  "assets/samples/shorts-black.webp",
  "assets/samples/sneakers-white.webp",
  "assets/samples/tee-black.webp",
  "assets/samples/tee-white.webp",
  "assets/samples/trousers-charcoal.webp",
  "assets/samples/watch-brown.webp",
  "css/app.css",
  "css/lilac.css",
  "css/looks.css",
  "fonts/brico-700.woff2",
  "fonts/brico-800.woff2",
  "fonts/inter-400.woff2",
  "fonts/inter-500.woff2",
  "fonts/inter-600.woff2",
  "fonts/inter-700.woff2",
  "fonts/serif-italic.woff2",
  "icons/apple-touch-icon.png",
  "icons/favicon.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-512.png",
  "js/ai.js",
  "js/app.js",
  "js/deals.js",
  "js/engine.js",
  "js/images.js",
  "js/palette.js",
  "js/samples.js",
  "js/sides.js",
  "js/store.js",
  "js/tryon3d.js",
  "js/ui.js",
  "js/util.js",
  "js/views/add.js",
  "js/views/closet.js",
  "js/views/item.js",
  "js/views/look.js",
  "js/views/looks.js",
  "js/views/pin.js",
  "js/views/profile.js",
  "js/views/shop.js",
  "js/views/stylist.js",
  "js/views/today.js",
  "js/weather.js",
  "manifest.webmanifest"
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      // each file is fetched with this version in its address, so no older copy kept along the way can slip in
      .then(cache => Promise.all(FILES.map(f => fetch(new Request(f + (f.includes('?') ? '&' : '?') + 'v=' + VERSION, { cache: 'reload' }))
        .then(res => { if (!res.ok) throw new Error('Could not download ' + f); return cache.put(f, res); }))))
      .then(() => self.skipWaiting())
  );
});
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('kashkha-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener('message', event => {
  if (event.data === 'version' && event.ports && event.ports[0]) event.ports[0].postMessage(VERSION);
});
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;      // AI, weather: always live
  if (url.pathname.endsWith('/sw.js')) return;          // update checks always go to GitHub
  if (req.mode === 'navigate') {
    event.respondWith(caches.open(CACHE).then(c => c.match('index.html')).then(hit => hit || fetch(req)));
    return;
  }
  event.respondWith(
    caches.open(CACHE).then(cache => cache.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(res => {
      if (res && res.ok && res.type === 'basic') cache.put(req, res.clone());
      return res;
    })))
  );
});
