/* ==========================================================================
   Service Worker — 100% Offline Cache-First Strategy
   ========================================================================== */

const APP_CACHE_VERSION = 'v2026-64';
const APP_BUILD_DATE = '28-Dec-2026';
const CACHE_NAME = `potsetnik-mvr-${APP_CACHE_VERSION}`;
const PDF_CACHE_NAME = 'potsetnik-mvr-pdfs-v2';
const SIGN_IMG_CACHE = 'potsetnik-mvr-znaci-img-v4';
const ASSETS = [
  './',
  './index.html',
  './privacy.html',
  './install-guide.html',
  './styles.css',
  './app.js',
  './beleski.js',
  './manifest.json',
  './data/potsetnik-db.js',
  './data/advanced-db.js',
  './data/guides-db.js',
  './data/laws-db.js',
  './data/pravilnici-db.js',
  './data/znaci-db.js',
  './vendor/pdfjs/pdf.min.js',
  './vendor/pdfjs/pdf.worker.min.js',
  './icons/favicon-64.png',
  './icons/favicon-32.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png'
];

const PDF_ASSETS = [
  './pravilnici/1.%D0%9F%D0%A0%D0%90%D0%92%D0%98%D0%9B%D0%9D%D0%98%D0%9A%20%D0%97%D0%90%20%D0%97%D0%90%D0%94%D0%9E%D0%9B%D0%96%D0%98%D0%A2%D0%95%D0%9B%D0%9D%D0%90%20%D0%9E%D0%9F%D0%A0%D0%95%D0%9C%D0%90%20%D0%9D%D0%90%20%D0%92%D0%9E%D0%97%D0%98%D0%9B%D0%9E%D0%A2%D0%9E%2C%20%D0%92%D0%95%D0%9B%D0%9E%D0%A1%D0%98%D0%9F%D0%95%D0%94%D0%9E%D0%A2%20%D0%98%20%D0%97%D0%90%D0%9F%D0%A0%D0%95%D0%96%D0%9D%D0%9E%D0%A2%D0%9E%20%D0%92%D0%9E%D0%97%D0%98%D0%9B%D0%9E.pdf',
  './pravilnici/2.%D0%A2%D0%B5%D1%85%D0%BD%D0%B8%D1%87%D0%BA%D0%B8%20%D0%B1%D0%B0%D1%80%D0%B0%D1%9A%D0%B0%20%D0%BD%D0%B0%20%D1%81%D0%B8%D1%81%D1%82%D0%B5%D0%BC%D0%B8%D1%82%D0%B5%2C%20%D0%B2%D0%BA%D1%83%D0%BF%D0%BD%D0%B8%20%D0%BC%D0%B0%D1%81%D0%B8%2C%20%D0%BE%D1%81%D0%BD%D0%BE%20%D0%BE%D0%BF%D1%82%D0%BE%D0%B2%D0%B0%D1%80%D1%83%D0%B2%D0%B0%D1%9A%D0%B5.pdf',
  './pravilnici/3.%D0%9F%D1%80%D0%B0%D0%B2%D0%B8%D0%BB%D0%BD%D0%B8%D0%BA%20%D0%B7%D0%B0%20%D1%81%D0%BE%D0%BE%D0%B1%D1%80%D0%B0%D1%9C%D0%B0%D1%98%D0%BD%D0%B8%D1%82%D0%B5%20%D0%B7%D0%BD%D0%B0%D1%86%D0%B8%2C%20%D0%BE%D0%BF%D1%80%D0%B5%D0%BC%D0%B0%20%D0%B8%20%D1%81%D0%B8%D0%B3%D0%BD%D0%B0%D0%BB%D0%B8%D0%B7%D0%B0%D1%86%D0%B8%D1%98%D0%B0%20%D0%BD%D0%B0%20%D0%BF%D0%B0%D1%82%D0%BE%D1%82.pdf',
  './pravilnici/4.%D0%9F%D0%A0%D0%90%D0%92%D0%98%D0%9B%D0%9D%D0%98%D0%9A%20%D0%97%D0%90%20%D0%9D%D0%90%D0%A7%D0%98%D0%9D%D0%9E%D0%A2%20%D0%9D%D0%90%20%D0%92%D0%A0%D0%A8%D0%95%D0%8A%D0%95%20%D0%9D%D0%90%20%D0%9F%D0%9E%D0%9B%D0%98%D0%A6%D0%98%D0%A1%D0%9A%D0%98%D0%A2%D0%95%20%D0%A0%D0%90%D0%91%D0%9E%D0%A2%D0%98.pdf',
  './pravilnici/5.%D0%A3%D0%BB%D0%BE%D0%B3%D0%B0%D1%82%D0%B0%20%D0%BD%D0%B0%20%D0%9F%D0%BE%D0%BB%D0%B8%D1%86%D0%B8%D1%98%D0%B0%D1%82%D0%B0%20%D0%B7%D0%B0%20%D0%B2%D1%80%D0%B5%D0%BC%D0%B5%20%D0%BD%D0%B0%20%D0%9B%D0%BE%D0%BA%D0%B0%D0%BB%D0%BD%D0%B8%20%D0%B8%D0%B7%D0%B1%D0%BE%D1%80%D0%B8%202025.pdf'
];

const SIGN_IMG_COUNTS = [
  ['opasnost', 42],
  ['zabrani', 44],
  ['obvrski', 10],
  ['izvestuvanje', 125],
  ['vodenje', 22],
  ['tabli', 47],
  ['turisticki', 19]
];

const SIGN_IMG_ASSETS = [];
for (const [prefix, count] of SIGN_IMG_COUNTS) {
  for (let i = 1; i <= count; i++) {
    SIGN_IMG_ASSETS.push(`./znaci-img/${prefix}-${i}.jpg`);
  }
}

async function precacheSignImagesIfMissing() {
  try {
    const imgCache = await caches.open(SIGN_IMG_CACHE);
    const missing = [];
    for (const url of SIGN_IMG_ASSETS) {
      const existing = await imgCache.match(url, { ignoreSearch: true });
      if (!existing) missing.push(url);
    }
    const BATCH = 12;
    for (let i = 0; i < missing.length; i += BATCH) {
      const slice = missing.slice(i, i + BATCH);
      await Promise.all(slice.map(async (url) => {
        try {
          const resp = await fetch(url);
          const ct = (resp.headers.get('content-type') || '').toLowerCase();
          if (resp && resp.ok && !ct.includes('text/html')) {
            await imgCache.put(url, resp);
          }
        } catch (e) {}
      }));
    }
  } catch (e) {}
}

async function precachePdfsIfMissing() {
  try {
    const pdfCache = await caches.open(PDF_CACHE_NAME);
    for (const url of PDF_ASSETS) {
      const existing = await pdfCache.match(url, { ignoreSearch: true });
      if (!existing) {
        try {
          const resp = await fetch(url);
          const ct = (resp.headers.get('content-type') || '').toLowerCase();
          if (resp && resp.ok && !ct.includes('text/html')) {
            await pdfCache.put(url, resp);
          }
        } catch (e) {}
      }
    }
  } catch (e) {}
}

async function precacheCoreAssets() {
  const cache = await caches.open(CACHE_NAME);
  // Resilient per-asset caching so a single slow or interrupted request never blocks SW install
  await Promise.allSettled(
    ASSETS.map(async (url) => {
      try {
        const resp = await fetch(url, { cache: 'reload' });
        if (resp && resp.ok) {
          await cache.put(url, resp);
        }
      } catch (e) {}
    })
  );
}

self.addEventListener('install', (event) => {
  // Fast install (< 1s): only precache lightweight core app shell so Android Chrome PWA / WebAPK install never times out.
  // Heavy assets (309 sign images + 5 PDFs = ~29 MB) are cached automatically in the background after activation.
  event.waitUntil(
    precacheCoreAssets().then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((k) => k !== CACHE_NAME && k !== PDF_CACHE_NAME && k !== SIGN_IMG_CACHE)
          .map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
      .then(() => self.clients.matchAll({ type: 'window', includeUncontrolled: true }))
      .then((clients) => {
        for (const client of clients) {
          client.postMessage({
            type: 'SW_VERSION_INFO',
            version: APP_CACHE_VERSION,
            buildDate: APP_BUILD_DATE,
            cacheName: CACHE_NAME
          });
        }
      })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.focus();
          client.postMessage({ type: 'OPEN_REMINDERS_TAB' });
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow('./index.html#beleski');
      }
    })
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'GET_SW_VERSION' && event.source) {
    event.source.postMessage({
      type: 'SW_VERSION_INFO',
      version: APP_CACHE_VERSION,
      buildDate: APP_BUILD_DATE,
      cacheName: CACHE_NAME
    });
  } else if (event.data && event.data.type === 'PRECACHE_ALL_OFFLINE') {
    event.waitUntil(Promise.all([
      precacheSignImagesIfMissing(),
      precachePdfsIfMissing()
    ]));
  }
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  let url;
  try {
    url = new URL(event.request.url);
  } catch (e) {
    return;
  }
  if (url.origin !== self.location.origin) return;

  const isPdf = /\.pdf$/i.test(url.pathname);
  const isSignImg = /\/znaci-img\/.+\.(jpg|jpeg|png|webp)$/i.test(url.pathname);
  const targetCache = isPdf ? PDF_CACHE_NAME : (isSignImg ? SIGN_IMG_CACHE : CACHE_NAME);

  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then((cached) => {
      if (cached) {
        const ct = (cached.headers.get('content-type') || '').toLowerCase();
        if (!isPdf || !ct.includes('text/html')) return cached;
      }
      return fetch(event.request)
        .then((response) => {
          const ct = (response && response.headers ? response.headers.get('content-type') || '' : '').toLowerCase();
          if (response && response.status === 200 && response.type === 'basic' && (!isPdf || !ct.includes('text/html'))) {
            const copy = response.clone();
            caches.open(targetCache).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => {
          if (isPdf) return new Response('PDF не е зачуван офлајн.', { status: 503 });
          if (event.request.mode === 'navigate') return caches.match('./index.html');
          return new Response('', { status: 503 });
        });
    })
  );
});
