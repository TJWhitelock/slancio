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

// Reminders. The push only says which reminder it is; the words are here, so nothing personal goes through the
// push service. Tapping one opens Slancio (or brings it to the front).
const NOTE: Record<string, { title: string; body: string }> = {
  m: { title: 'Good morning', body: 'Your plan for today is ready.' },
  e: { title: 'Evening check-in', body: 'A minute to tick off today?' },
  t: { title: 'Reminders are working', body: 'This is how Slancio will remind you.' },
  // Meals: only which meal it is.
  b: { title: 'Breakfast', body: 'Time for breakfast.' },
  l: { title: 'Lunch', body: 'Time for lunch.' },
  s: { title: 'Snack', body: 'Time for a snack.' },
  d: { title: 'Dinner', body: 'Time for dinner.' },
  // Friends (stage 4): which kind only, never who (the lock screen can be seen by anyone).
  fr: { title: 'New follow request', body: 'Open Slancio to see who.' },
  fk: { title: 'New kudos', body: 'Open Slancio to see who.' },
  fc: { title: 'New comment', body: 'Open Slancio to see it.' },
};
/** Where a tap on a notification opens: Friends for a request, the post for kudos or a comment (by its random id,
 *  checked), and the app's start for a reminder. */
function whereTo(kind: string, pid: unknown): string {
  if (kind === 'fr') return '/#friends';
  if (kind === 'fk' || kind === 'fc')
    return typeof pid === 'string' && /^[0-9a-f]{16}$/.test(pid) ? `/#friends/post/${pid}` : '/#feed';
  return '/';
}
self.addEventListener('push', (e) => {
  let n = { title: 'Slancio', body: 'Time to look at your plan.' }, // if the message can't be read
    kind = 'plain',
    url = '/';
  try {
    const m = e.data?.json() as { k?: unknown; p?: unknown; a?: unknown } | undefined,
      v = m?.k;
    // Before a workout (16 Dec): "Workout at 18:00", no body (Fable's review), and only a time that reads as one.
    if (v === 'w') {
      const a = typeof m?.a === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(m.a) ? m.a : null;
      n = { title: a ? `Workout at ${a}` : 'Workout soon', body: '' };
      kind = 'w';
    } else if (typeof v === 'string' && Object.hasOwn(NOTE, v)) {
      n = NOTE[v] ?? n;
      kind = v;
      url = whereTo(v, m?.p);
    }
  } catch {
    /* browsers require something to be shown for every push, so the plain note above is used */
  }
  e.waitUntil(
    // `renotify` is in the standard but not yet in TypeScript's types for NotificationOptions.
    self.registration.showNotification(n.title, {
      body: n.body,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      // One per kind, so a meal's never silently replaces an unread morning one (or the other way round); a newer
      // friend's of a kind replaces the older one on the lock screen.
      tag: `slancio-reminder-${kind}`,
      // A new one of a kind still alerts when the older one hasn't been read (Fable's review).
      renotify: true,
      data: { url },
    } as NotificationOptions),
  );
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(
    (async () => {
      const raw = (e.notification.data as { url?: unknown } | null)?.url,
        // Only an address of this app's own (set above), never anything else a message might carry.
        url = typeof raw === 'string' && /^\/(#[a-z0-9/]*)?$/.test(raw) ? raw : '/';
      const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const mine = open.find((c) => new URL(c.url).origin === self.location.origin);
      if (mine) {
        await mine.focus();
        // A friend's: to the right page (the app follows its address).
        if (url !== '/') await mine.navigate(url).catch(() => undefined);
      } else await self.clients.openWindow(url);
    })(),
  );
});
