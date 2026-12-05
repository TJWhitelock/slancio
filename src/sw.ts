// Offline helper. It keeps a copy of the app's own files so Slancio opens with no signal.
// It never stores anyone's data: requests to /api/ always go straight to the server.
/// <reference lib="webworker" />
declare const self: ServiceWorkerGlobalScope;
export {};

const CACHE = 'slancio-app-v1';

self.addEventListener('install', () => {
  void self.skipWaiting();
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
      await self.clients.claim();
    })(),
  );
});

const okToKeep = (r: Response): boolean => r.ok && r.type === 'basic' && !r.redirected;

self.addEventListener('fetch', (e) => {
  const req = e.request,
    url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/cdn-cgi/')) return;

  // The page: always try the network first so sign-in and updates work; fall back to the saved copy offline.
  if (req.mode === 'navigate') {
    e.respondWith(
      (async () => {
        try {
          const r = await fetch(req);
          if (okToKeep(r)) {
            const c = await caches.open(CACHE);
            await c.put('/', r.clone());
          }
          return r;
        } catch {
          return (
            (await caches.match('/')) ??
            new Response('You are offline.', { status: 503, headers: { 'Content-Type': 'text/plain' } })
          );
        }
      })(),
    );
    return;
  }
  // App files have a fingerprint in their name, so a saved copy is always correct.
  if (
    url.pathname.startsWith('/assets/') ||
    /^\/(icon\.svg|apple-touch-icon\.png|icon-\d+\.png|manifest\.webmanifest)$/.test(url.pathname)
  ) {
    e.respondWith(
      (async () => {
        const hit = await caches.match(req);
        if (hit) return hit;
        const r = await fetch(req);
        if (okToKeep(r)) {
          const c = await caches.open(CACHE);
          await c.put(req, r.clone());
        }
        return r;
      })(),
    );
  }
});
