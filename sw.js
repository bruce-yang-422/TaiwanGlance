// Service worker：快取殼層，data/*.json 永遠走網路（資料新鮮度優先）
const CACHE = 'taiwanglance-v23';
const scope = new URL(self.registration.scope);
const SHELL = ['./', 'index.html', 'css/style.css', 'manifest.webmanifest', 'icon.svg',
  'js/app.js', 'js/util.js', 'js/calendar.js', 'js/finance.js', 'js/news.js', 'js/weather.js', 'js/weather-chart.js',
  'js/guide.js', 'js/watchlist.mjs', 'js/ai-providers.mjs', 'js/cameras.js', 'js/market-time.js', 'js/preferences.mjs', 'js/cwa-weather.mjs',
  'js/market-data.js', 'js/market-providers.mjs'];
self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  Promise.all(['taiwanglance-v1', 'taiwanglance-v2', 'taiwanglance-v3', 'taiwanglance-v4', 'taiwanglance-v5', 'taiwanglance-v6', 'taiwanglance-v7', 'taiwanglance-v8', 'taiwanglance-v9', 'taiwanglance-v10', 'taiwanglance-v11', 'taiwanglance-v12', 'taiwanglance-v13', 'taiwanglance-v14', 'taiwanglance-v15', 'taiwanglance-v16', 'taiwanglance-v17', 'taiwanglance-v18', 'taiwanglance-v19', 'taiwanglance-v20', 'taiwanglance-v21', 'taiwanglance-v22'].map(key => caches.delete(key)))
    .then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  if (url.pathname.startsWith(scope.pathname + 'data/') || url.pathname.startsWith(scope.pathname + 'api/')) return;
  e.respondWith(caches.open(CACHE).then(cache => cache.match(e.request)).then(hit => hit || fetch(e.request)));
});
