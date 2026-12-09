const CACHE_NAME = 'jivanlekh-native-pwa-v3.5.0';
const CORE_ASSETS = [
  '/manifest.webmanifest',
  '/assets/aistudio/JivanLekh-Orange-Cream_27525b69.png',
];

function isDevHost(hostname) {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname.startsWith('ais-dev-')
  );
}

function isDevAssetOrHmrUrl(url) {
  const { pathname, search } = url;
  if (
    pathname === '/sw.js' ||
    pathname.startsWith('/@') ||
    pathname.startsWith('/src/') ||
    pathname.startsWith('/node_modules/')
  ) {
    return true;
  }
  return /[?&](v|t|import|direct|html-proxy)=/.test(search);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .catch(() => undefined)
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const devMode = isDevHost(self.location.hostname);
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => devMode || key !== CACHE_NAME)
          .map((oldKey) => caches.delete(oldKey))
      );

      if (devMode) {
        try {
          await self.registration.unregister();
        } catch {
          // Ignore unregister errors
        }
      }

      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (isDevHost(self.location.hostname) || isDevAssetOrHmrUrl(url)) return;

  const isNavigation =
    req.mode === 'navigate' ||
    req.destination === 'document' ||
    url.pathname === '/' ||
    url.pathname.endsWith('.html');

  if (isNavigation) {
    // Always fetch fresh HTML first so new chunk hashes never get stuck behind stale index.html
    event.respondWith(
      fetch(req)
        .then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return response;
        })
        .catch(async () => {
          return (
            (await caches.match(req)) ||
            (await caches.match('/index.html')) ||
            (await caches.match('/')) ||
            Response.error()
          );
        })
    );
    return;
  }

  // Network-first for scripts/styles/assets; NEVER return index.html for failed non-document requests
  event.respondWith(
    fetch(req)
      .then((response) => {
        if (response && response.status === 200 && response.type === 'basic') {
          const contentType = response.headers.get('content-type') || '';
          const expectsCodeOrStyle =
            url.pathname.endsWith('.js') ||
            url.pathname.endsWith('.mjs') ||
            url.pathname.endsWith('.css');
          if (!(expectsCodeOrStyle && contentType.includes('text/html'))) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
        }
        return response;
      })
      .catch(async () => (await caches.match(req)) || Response.error())
  );
});
