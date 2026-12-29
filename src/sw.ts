// Offline helper. It keeps a copy of the app's own files so Slancio opens with no signal.
// It never stores anyone's data: requests to /api/ always go straight to the server.
/// <reference lib="webworker" />
import { mergedNote, type Note, NOTES, PLAIN, reminderHome, studyNote, workoutNote } from './shared/notes.ts';

declare const self: ServiceWorkerGlobalScope;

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
/** A saved app file must be the file, never the page: a file gone after a deploy comes back as the app's page with a
 *  200 (the single-page fallback), and keeping that would serve the page for it for good (review, 17 Dec). */
const isFile = (r: Response): boolean => !(r.headers.get('Content-Type') ?? '').startsWith('text/html');
/** The icons and the manifest keep their names from one version to the next. */
const PLAIN_FILE = /^\/(icon\.svg|apple-touch-icon\.png|icon-\d+\.png|manifest\.webmanifest)$/;
async function keep(req: Request, r: Response): Promise<void> {
  if (!okToKeep(r) || !isFile(r)) return;
  const c = await caches.open(CACHE);
  await c.put(req, r.clone());
}

self.addEventListener('fetch', (e) => {
  const req = e.request,
    url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/cdn-cgi/')) return;

  // The page: always try the network first so sign-in and updates work; fall back to the saved copy offline. Only the
  // app's own page, from its own address, is saved: an icon, a file or any other address opened in the address bar
  // never replaces it (security C-01).
  if (req.mode === 'navigate') {
    e.respondWith(
      (async () => {
        try {
          const r = await fetch(req);
          if (okToKeep(r) && url.pathname === '/' && !isFile(r)) {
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
  // App files have a fingerprint in their name, so a saved copy is always correct: saved first.
  if (url.pathname.startsWith('/assets/')) {
    e.respondWith(
      (async () => {
        const hit = await caches.match(req);
        if (hit) return hit;
        const r = await fetch(req);
        await keep(req, r);
        return r;
      })(),
    );
    return;
  }
  // Icons and the manifest keep their names, so the network first (a new icon reaches the phone), the saved copy
  // offline (review, 17 Dec).
  if (PLAIN_FILE.test(url.pathname)) {
    e.respondWith(
      (async () => {
        try {
          const r = await fetch(req);
          await keep(req, r);
          return r;
        } catch {
          return (await caches.match(req)) ?? Response.error();
        }
      })(),
    );
  }
});

// Reminders. The push only says which reminder it is; the words are in src/shared/notes.ts (F7), so nothing personal
// goes through the push service. Tapping one opens Slancio where it belongs (or brings it to the front, there).
/** Where a tap on a notification opens: Friends for a request, the post for kudos or a comment (by its random id,
 *  checked), and a reminder's own tab (Tom, 28 Dec: a workout's Exercise, study's Study, a meal's Nutrition, the rest
 *  Today; two at once go by the first). */
function whereTo(kind: string, pid: unknown, x?: unknown): string {
  if (kind === 'fr') return '/#friends';
  if (kind === 'fk' || kind === 'fc')
    return typeof pid === 'string' && /^[0-9a-f]{16}$/.test(pid) ? `/#friends/post/${pid}` : '/#feed';
  if (kind === '+') return reminderHome(Array.isArray(x) ? (x[0] as { k?: unknown } | undefined)?.k : undefined);
  return reminderHome(kind);
}
self.addEventListener('push', (e) => {
  let n: Note = PLAIN, // if the message can't be read
    kind = 'plain',
    url = '/';
  try {
    const m = e.data?.json() as { k?: unknown; p?: unknown; a?: unknown; x?: unknown; d?: unknown } | undefined,
      v = m?.k;
    // Two or more due at once (phase 3.5): one notification, "Workout at 18:00 · Dinner".
    const both = v === '+' ? mergedNote(m?.x) : null;
    if (both) {
      n = both;
      kind = '+';
      url = whereTo('+', null, m?.x);
    } else if (v === 'w') {
      n = workoutNote(m?.a);
      kind = 'w';
      url = whereTo('w', null);
    } else if (v === 'y') {
      // Before a study block (phase 3.2): "Study at 19:00".
      n = studyNote(m?.a);
      kind = 'y';
      url = whereTo('y', null);
    } else if (typeof v === 'string' && Object.hasOwn(NOTES, v)) {
      n = NOTES[v] ?? n;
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
        // To its page, whatever tab the app was on (the app follows its address).
        if (url !== '/') await mine.navigate(url).catch(() => undefined);
      } else await self.clients.openWindow(url);
    })(),
  );
});
