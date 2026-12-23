/* N1 2.0 Versioned Offline Service Worker
 * Security & privacy invariants:
 * 1. NEVER caches /api/*, /ws/*, /d/*, /drop*, /board*, /duel*, /pair*, /admin*
 * 2. NEVER caches requests carrying auth/token/cookie headers or sensitive query params
 * 3. NEVER calls skipWaiting() unsolicited while tabs hold unsaved work
 */

const SW_VERSION = '2026-12-23-icons-v1';
const SHELL_CACHE = 'n1-shell-v2';
const PACKS_CACHE = 'n1-offline-packs-v1';

const PRECACHE_SHELL_URLS = [
  '/',
  '/tools',
  '/privacy',
  '/manifest.webmanifest',
  '/favicon.ico',
  '/apple-touch-icon.png',
  '/icons/n1-32.png',
  '/icons/n1-192.png',
  '/icons/n1-512.png',
  '/icons/n1-maskable-192.png',
  '/icons/n1-maskable-512.png',
];

const NEVER_CACHE_PREFIXES = [
  '/api/',
  '/ws/',
  '/d/',
  '/drop',
  '/board',
  '/duel',
  '/pair',
  '/admin',
];

const AUTH_HEADERS = [
  'authorization',
  'x-pair-token',
  'x-admin-key',
  'x-creator-token',
  'x-unlock-token',
  'x-view-token',
  'x-deletion-token',
];

const SENSITIVE_QUERY_KEYS = ['token', 'secret', 'key', 'auth', 'passphrase', 'password'];

function isNeverCacheRequest(request, url) {
  if (request.method !== 'GET') return true;
  if (url.origin !== self.location.origin) return true;
  if (url.pathname === '/sw.js') return true;

  for (const h of AUTH_HEADERS) {
    if (request.headers && request.headers.has(h)) return true;
  }
  for (const key of SENSITIVE_QUERY_KEYS) {
    if (url.searchParams.has(key)) return true;
  }
  for (const prefix of NEVER_CACHE_PREFIXES) {
    if (
      url.pathname === prefix ||
      url.pathname.startsWith(prefix.endsWith('/') ? prefix : prefix + '/')
    ) {
      return true;
    }
  }
  return false;
}

function isStaticAsset(pathname) {
  return (
    pathname.startsWith('/_next/static/') ||
    pathname === '/favicon.ico' ||
    pathname === '/apple-touch-icon.png' ||
    pathname.startsWith('/icons/') ||
    pathname === '/favicon.svg' ||
    pathname === '/icon.svg' ||
    pathname === '/icon-192.png' ||
    pathname === '/icon-512.png' ||
    pathname === '/manifest.webmanifest'
  );
}

function isEligibleOfflinePage(pathname) {
  return (
    pathname === '/' ||
    pathname.startsWith('/tools') ||
    pathname.startsWith('/studio') ||
    pathname.startsWith('/workspace') ||
    pathname.startsWith('/dashboard') ||
    pathname.startsWith('/flow') ||
    pathname.startsWith('/inspect') ||
    pathname.startsWith('/privacy') ||
    pathname.startsWith('/help') ||
    pathname.startsWith('/terms') ||
    pathname.startsWith('/design-system')
  );
}

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then(cache =>
      Promise.allSettled(
        PRECACHE_SHELL_URLS.map(url =>
          fetch(url, { cache: 'no-store' }).then(res => {
            if (res && res.ok) return cache.put(url, res);
          })
        )
      )
    )
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches
      .keys()
      .then(keys =>
        Promise.all(
          keys.map(key => {
            if (key.startsWith('n1-shell-') && key !== SHELL_CACHE) {
              return caches.delete(key);
            }
            return Promise.resolve(false);
          })
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', event => {
  const data = event.data || {};
  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (data.type === 'GET_STATUS') {
    const port = event.ports && event.ports[0];
    if (port) {
      port.postMessage({
        version: SW_VERSION,
        shellCache: SHELL_CACHE,
        packsCache: PACKS_CACHE,
      });
    }
    return;
  }

  if (data.type === 'CACHE_PACK_URLS' && Array.isArray(data.urls)) {
    const urls = data.urls.filter(u => typeof u === 'string' && u.startsWith('/'));
    const cacheName = data.target === 'shell' ? SHELL_CACHE : PACKS_CACHE;
    event.waitUntil(
      (async () => {
        const cache = await caches.open(cacheName);
        let done = 0;
        for (const u of urls) {
          const parsed = new URL(u, self.location.origin);
          if (isNeverCacheRequest({ method: 'GET', headers: new Headers() }, parsed)) {
            continue;
          }
          const res = await fetch(parsed.href, { cache: 'reload' });
          if (res.ok) {
            await cache.put(parsed.pathname + parsed.search, res.clone());
          }
          done += 1;
          if (event.source && typeof event.source.postMessage === 'function') {
            event.source.postMessage({
              type: 'PACK_CACHE_PROGRESS',
              packId: data.packId,
              completed: done,
              total: urls.length,
              url: u,
            });
          }
        }
      })()
    );
  }
});

self.addEventListener('fetch', event => {
  const { request } = event;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (isNeverCacheRequest(request, url)) {
    return;
  }

  if (url.pathname.startsWith('/workers/')) {
    event.respondWith(
      caches.open(PACKS_CACHE).then(async cache => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const fresh = await fetch(request);
        if (fresh && fresh.ok && fresh.type === 'basic') {
          cache.put(request, fresh.clone()).catch(() => {});
        }
        return fresh;
      })
    );
    return;
  }

  if (isStaticAsset(url.pathname)) {
    event.respondWith(
      caches.open(SHELL_CACHE).then(async cache => {
        const cached = await cache.match(request);
        if (cached) {
          fetch(request)
            .then(fresh => {
              if (fresh && fresh.ok && fresh.type === 'basic') {
                cache.put(request, fresh.clone()).catch(() => {});
              }
            })
            .catch(() => {});
          return cached;
        }
        const fresh = await fetch(request);
        if (fresh && fresh.ok && fresh.type === 'basic') {
          cache.put(request, fresh.clone()).catch(() => {});
        }
        return fresh;
      })
    );
    return;
  }

  if (isEligibleOfflinePage(url.pathname)) {
    event.respondWith(
      caches.open(SHELL_CACHE).then(async cache => {
        try {
          const fresh = await fetch(request);
          if (fresh && fresh.ok && fresh.type === 'basic') {
            cache.put(request, fresh.clone()).catch(() => {});
          }
          return fresh;
        } catch {
          const exact = await cache.match(request);
          if (exact) return exact;
          const byPathname = await cache.match(url.pathname);
          if (byPathname) return byPathname;
          if (request.mode === 'navigate') {
            const toolsShell = await cache.match('/tools');
            if (toolsShell) return toolsShell;
            const home = await cache.match('/');
            if (home) return home;
          }
          return new Response(
            '<!doctype html><html><body style="background:#09090F;color:#F8FAFC;font-family:system-ui;padding:2rem;"><h1>N1 Offline Mode</h1><p>This specific route has not been cached for offline use yet. Connect to load it once or open /tools.</p></body></html>',
            {
              status: 503,
              headers: { 'Content-Type': 'text/html; charset=utf-8' },
            }
          );
        }
      })
    );
  }
});
