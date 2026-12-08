/* Service Worker بسيط: يخزّن ملفات التطبيق ليعمل بدون إنترنت (الخرائط تحتاج إنترنت) */
const CACHE = 'fuelguard-v2';
const FILES = ['./', 'index.html', 'css/style.css', 'vendor/leaflet.js', 'vendor/leaflet.css', 'js/icons.js', 'js/engine.js', 'js/store.js', 'js/geo.js', 'js/charts.js', 'js/ui.js', 'js/pages1.js', 'js/pages2.js', 'js/pages3.js', 'js/app.js', 'icon.svg', 'manifest.json'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return; // الخرائط والخطوط من الشبكة
  e.respondWith(fetch(e.request).then(r => { const cp = r.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); return r; }).catch(() => caches.match(e.request)));
});
