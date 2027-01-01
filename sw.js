// Service worker: precaches the whole app (code, fonts, libraries, icons) so it opens instantly and works in Airplane Mode.
// VERSION changes on every release; old caches are removed on activate.
const VERSION = 'fmp-v2.15.0';
const PRECACHE = [
  './',
  './app.css',
  './app.js',
  './apple-touch-icon.png',
  './attendance.js',
  './backup.js',
  './calc.js',
  './chart.umd.min.js',
  './cloud-config.js',
  './common.js',
  './graphs.js',
  './calcbox.js',
  './sums.js',
  './datebox.js',
  './db.js',
  './dom.js',
  './dues.js',
  './entries.js',
  './expdash.js',
  './expenses.js',
  './feedback.js',
  './fest.js',
  './gcloud.js',
  './i18n.js',
  './icon-192.png',
  './icon-32.png',
  './icon-512.png',
  './index.html',
  './inter-latin-wght-normal.woff2',
  './inventory.js',
  './jspdf.umd.min.js',
  './ledger.js',
  './lists.js',
  './lock.js',
  './manifest.json',
  './maskable-512x512.png',
  './money.js',
  './mymoney.js',
  './noto-sans-devanagari-devanagari-wght-normal.woff2',
  './overview.js',
  './paper.js',
  './payments.js',
  './pc-dashboard.png',
  './pc-sale-bill.png',
  './personal.js',
  './phone-dashboard-dark.png',
  './phone-my-money.png',
  './phone-payments.png',
  './plus-jakarta-sans-latin-wght-normal.woff2',
  './production.js',
  './quotes.js',
  './receipts.js',
  './repo.js',
  './reports.js',
  './salary.js',
  './sales.js',
  './screenshot-narrow.png',
  './screenshot-wide.png',
  './secure.js',
  './settings.js',
  './slip.js',
  './sync.js',
  './theme-boot.js',
  './tracker.js',
  './util.js',
  './views.js',
  './workers.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(PRECACHE.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

// The app asks a downloaded new version to take over (only when the user is not in the middle of an entry).
self.addEventListener('message', (e) => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    const scope = new URL(self.registration.scope).pathname;
    const isApp = url.pathname === scope || url.pathname === `${scope}index.html`;
    if (!isApp) {
      // Opening another file of the site directly (README, a screenshot…): show that file, never store it as the app page.
      e.respondWith(fetch(req).catch(() => caches.match(req, { ignoreSearch: true })).then((r) => r || new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } })));
      return;
    }
    // Cache first: the app opens instantly even on a weak signal; the cache is refreshed in the background.
    e.respondWith(caches.open(VERSION).then(async (c) => {
      const cached = await c.match('./index.html');
      const net = fetch(req).then((res) => {
        if (res.ok && res.type === 'basic' && (res.headers.get('content-type') || '').includes('text/html')) c.put('./index.html', res.clone());
        return res;
      }).catch(() => null);
      return cached || (await net) || new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } });
    }));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((cached) => cached || fetch(req).then((res) => {
    if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
    return res;
  })));
});
