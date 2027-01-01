/**
 * JG-GA Holding Command Center — Service Worker (v2.0.0)
 * Offline-first asset caching with versioned invalidation and in-app update trigger.
 */

const CACHE_VERSION = 'jg-ga-cache-v2.6.0';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './assets/icon.svg',
  './css/style.css',
  './css/print.css',
  './js/app.js',
  './js/config.js',
  './js/storage.js',
  './js/data/seed.js',
  './js/data/log-surat-sheet.js',
  './js/sync/supabase-sync.js',
  './js/sync/sheets-sync.js',
  './js/utils/format.js',
  './js/utils/numbering.js',
  './js/utils/anomaly.js',
  './js/utils/ui.js',
  './js/importers/data-loader.js',
  './js/pages/dashboard.js',
  './js/pages/documents.js',
  './js/pages/fleet.js',
  './js/pages/payment-plan.js',
  './js/pages/stock-opname.js',
  './js/pages/activity.js',
  './js/pages/settings.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => {
      return cache.addAll(CORE_ASSETS).catch((err) => {
        console.warn('[SW] Some assets failed initial pre-cache:', err);
      });
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith('jg-ga-cache-') && key !== CACHE_VERSION)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Never cache Supabase API calls
  if (url.hostname.includes('supabase.co') || url.pathname.includes('/rest/v1/')) {
    return;
  }

  // Network-first for HTML navigations so updates propagate when online, fallback to cache offline
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy));
          return response;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // Stale-while-revalidate for same-origin static assets & CDN fonts/SheetJS
  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((response) => {
          if (response && response.status === 200 && (response.type === 'basic' || response.type === 'cors')) {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);

      return cached || networkFetch;
    })
  );
});
