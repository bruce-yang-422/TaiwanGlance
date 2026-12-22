// Service worker：快取殼層，data/*.json 永遠走網路（資料新鮮度優先）
const CACHE = 'taiwanglance-v1';
const SHELL = ['./', 'index.html', 'css/style.css', 'manifest.webmanifest', 'icon.svg',
  'js/app.js', 'js/util.js', 'js/calendar.js', 'js/finance.js', 'js/news.js', 'js/weather.js', 'js/guide.js'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL))));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))));
self.addEventListener('fetch', e => {
  if (e.request.url.includes('/data/')) return; // 資料不快取
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request)));
});
