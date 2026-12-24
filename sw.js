const scope = new URL(self.registration.scope);
const prefix = `taiwanglance-shell:${scope.pathname}:`;
const release = 'v38'; // GitHub Pages 以部署的頁面檔案雜湊取代此版本。
const cacheName = prefix + release;
const legacyCache = /^taiwanglance-v\d+$/;
const shell = [
  './', 'index.html', 'css/style.css', 'manifest.webmanifest',
  'icons/logo.svg', 'icons/favicon.ico', 'icons/api-key.svg', 'icons/env-file.svg', 'icons/trend-up.svg', 'icons/trend-down.svg', 'icons/disclosure.svg',
  'icons/edit.svg', 'icons/check.svg', 'icons/locked.svg', 'icons/scheduled.svg', 'icons/live.svg', 'icons/refresh.svg',
  'icons/weather-sunny.svg', 'icons/weather-partly.svg', 'icons/weather-cloudy.svg', 'icons/weather-showers.svg',
  'icons/weather-rainy.svg', 'icons/weather-thunder.svg', 'icons/weather-foggy.svg', 'icons/weather-snowy.svg',
  'icons/app-192.png', 'icons/app-512.png', 'icons/app-maskable-512.png', 'icons/apple-touch-icon.png',
  'js/app.js', 'js/pwa.js', 'js/util.js', 'js/calendar.js', 'js/finance.js', 'js/news.js', 'js/weather.js', 'js/weather-chart.js',
  'js/guide.js', 'js/watchlist.mjs', 'js/ai-providers.mjs', 'js/cameras.js', 'js/market-time.js', 'js/preferences.mjs', 'js/cwa-weather.mjs',
  'js/market-data.js', 'js/market-providers.mjs', 'js/open-data.mjs', 'js/stock-history.mjs', 'js/scrap.mjs', 'js/export-data.mjs', 'js/export-dialog.js',
].map(path => new URL(path, scope).href);
const shellUrls = new Set(shell);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll(shell.map(url => new Request(url, { cache: 'reload' })));
    // 舊版頁面沒有套用新版按鈕，第一次遷移時讓新版接手。
    if (self.registration.active && (await caches.keys()).some(name => legacyCache.test(name))) {
      await self.skipWaiting();
    }
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name !== cacheName && (name.startsWith(prefix) || legacyCache.test(name)))
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data?.type === 'ACTIVATE_UPDATE') event.waitUntil(self.skipWaiting());
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || event.request.headers.has('range')) return;
  const url = new URL(event.request.url);
  url.search = '';
  if (!shellUrls.has(url.href)) return;
  event.respondWith(caches.match(url.href, { cacheName }).catch(() => undefined)
    .then(response => response || fetch(event.request)));
});
