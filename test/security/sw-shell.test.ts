// Security C-01: the offline page is only ever the app's own page. Opening any other address of the site (an icon, the
// manifest, the service worker, an app file, a made-up path or /api/) online never replaces the page saved for opening
// Slancio with no signal.
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const SW = fileURLToPath(new URL('../../src/sw.ts', import.meta.url)),
  ORIGIN = 'https://slancio.example';
type Listener = (e: unknown) => void;
let listeners: Record<string, Listener>;
let saved: Map<string, unknown>;

/** A same-origin answer as the browser hands it to the service worker. */
function answer(type: string): Response {
  const r = {
    ok: true,
    status: 200,
    type: 'basic',
    redirected: false,
    headers: new Headers({ 'Content-Type': type }),
    clone: () => r,
  };
  return r as unknown as Response;
}
const keyOf = (k: Request | string): string => (typeof k === 'string' ? k : new URL(k.url).pathname);

beforeEach(async () => {
  vi.resetModules();
  listeners = {};
  saved = new Map();
  const cache = {
    put: async (k: Request | string, v: unknown) => void saved.set(keyOf(k), v),
    match: async (k: Request | string) => saved.get(keyOf(k)),
  };
  vi.stubGlobal('self', {
    addEventListener: (t: string, f: Listener) => {
      listeners[t] = f;
    },
    location: { origin: ORIGIN },
    skipWaiting: async () => undefined,
  });
  vi.stubGlobal('caches', {
    open: async () => cache,
    match: async (k: Request | string) => saved.get(keyOf(k)),
    keys: async () => [],
    delete: async () => true,
  });
  await import(/* @vite-ignore */ SW);
});

/** Opens `path` in the address bar with the network answering `r` (null: no signal). */
async function open(path: string, r: Response | null): Promise<{ handled: boolean; shown: unknown }> {
  vi.stubGlobal('fetch', async () => {
    if (!r) throw new TypeError('offline');
    return r;
  });
  let p: Promise<unknown> | undefined;
  listeners.fetch?.({
    request: { method: 'GET', url: `${ORIGIN}${path}`, mode: 'navigate' },
    respondWith: (x: Promise<unknown>) => {
      p = x;
    },
  });
  return { handled: !!p, shown: await p };
}

describe('the offline page (security C-01)', () => {
  it('is saved from the app’s own page', async () => {
    const page = answer('text/html; charset=utf-8');
    await open('/', page);
    expect(saved.get('/')).toBe(page);
    expect((await open('/', null)).shown).toBe(page);
  });
  it('is never replaced by a file opened in the address bar', async () => {
    const page = answer('text/html');
    await open('/', page);
    for (const [path, type] of [
      ['/icon.svg', 'image/svg+xml'],
      ['/manifest.webmanifest', 'application/manifest+json'],
      ['/sw.js', 'text/javascript'],
      ['/assets/index-abc123.js', 'text/javascript'],
      ['/robots.txt', 'text/plain'],
    ] as const) {
      await open(path, answer(type));
      expect(saved.get('/'), path).toBe(page);
    }
    expect((await open('/', null)).shown).toBe(page);
  });
  it('is never saved from any other address, even one answered with a page', async () => {
    await open('/somewhere/else', answer('text/html'));
    await open('/index.html?x=1', answer('text/html'));
    expect(saved.has('/')).toBe(false);
  });
  it('never handles /api/ (or Cloudflare’s own addresses)', async () => {
    for (const path of ['/api/docs', '/cdn-cgi/access/logout']) {
      const { handled } = await open(path, answer('text/html'));
      expect(handled, path).toBe(false);
    }
    expect(saved.size).toBe(0);
  });
});
