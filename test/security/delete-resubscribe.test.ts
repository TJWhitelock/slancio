// "Delete all my data" has the same window as sign-out (re-review, 28 Dec): after the delete, the browser unsubscribes
// and then waits up to 3 seconds (for the picture cache to clear) before the page reloads. A refresh landing then (the
// one 5 seconds after the app opened, or one from Settings) found the account and saved settings still there, and
// subscribed the phone and registered it again. Now the delete stops all of that before it unsubscribes, as sign-out
// does. The real delete flow (sync.ts) with the browser's push parts as stand-ins; the timing is forced.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultCfg } from '../../src/shared/model/defaults.ts';

/** A made-up site key, the size of a real one. */
const KEY = Buffer.from(new Uint8Array(65).fill(4)).toString('base64url');
const order: string[] = [];
let hold: Record<string, Promise<void>>;
/** Who the site says is signed in. */
let signedIn = 'alex@example.com';
let sub: { endpoint: string; toJSON(): unknown; unsubscribe(): Promise<boolean> } | null;
const made = () => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/del${order.length}`,
  toJSON: () => ({ keys: { p256dh: 'p', auth: 'a' } }),
  unsubscribe: async () => {
    order.push('unsubscribe');
    sub = null;
    return true;
  },
});

beforeEach(() => {
  vi.resetModules();
  order.length = 0;
  hold = {};
  signedIn = 'alex@example.com';
  sub = made();
  const reg = {
    pushManager: {
      getSubscription: async () => sub,
      subscribe: async () => {
        order.push('subscribe');
        sub = made();
        return sub;
      },
    },
    getNotifications: async () => [],
  };
  const store = new Map([
    ['plantracker:who', 'alex@example.com'],
    ['plantracker:cfg', JSON.stringify({ t: 5, data: defaultCfg() })],
    [
      'plantracker:reminders',
      JSON.stringify({ account: 'alex@example.com', morning: '07:30', endpoint: 'old', tz: 'Europe/London', at: 1 }),
    ],
  ]);
  vi.stubGlobal('localStorage', {
    get length() {
      return store.size;
    },
    key: (i: number) => [...store.keys()][i] ?? null,
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
  });
  vi.stubGlobal('navigator', { serviceWorker: { ready: Promise.resolve(reg) }, userAgent: 'test', onLine: true });
  vi.stubGlobal('window', { PushManager: {}, Notification: {} });
  vi.stubGlobal('Notification', { permission: 'granted' });
  vi.stubGlobal('document', { addEventListener: () => undefined, visibilityState: 'visible' });
  vi.stubGlobal('location', { pathname: '/', reload: vi.fn(), assign: vi.fn() });
  vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
    const what = `${init.method ?? 'GET'} ${path}`;
    order.push(what);
    await hold[what];
    if (path === '/api/push/key') return Response.json({ key: KEY });
    if (what === 'DELETE /api/docs') return Response.json({ ok: true, deleted: 1, user: 'Alex@example.com' });
    if (what === 'GET /api/docs') return Response.json({ user: signedIn, docs: {} });
    return Response.json({ ok: true });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});
async function load() {
  const sync = await import('../../src/app/lib/sync.ts');
  sync.loadPhoneCopy();
  sync._setConfirmedForTest(true);
  return { sync, notify: await import('../../src/app/lib/notify.ts') };
}
const afterUnsubscribe = () => order.slice(order.indexOf('unsubscribe') + 1);
const gate = () => {
  let open: () => void = () => undefined;
  const p = new Promise<void>((ok) => {
    open = ok;
  });
  return { p, open };
};

describe('after Delete all my data, nothing subscribes or registers this phone again', () => {
  it('a refresh while the delete waits, after the browser unsubscribed', async () => {
    const { sync, notify } = await load();
    const cache = gate();
    hold['POST /api/forget'] = cache.p;
    const del = sync.deleteAccountData();
    await vi.waitFor(() => expect(order).toContain('unsubscribe'));
    await notify.refreshReminders();
    cache.open();
    expect(await del).toBe(true);
    // Nothing at all after the unsubscribe but the picture cache's request (which may go before or after it).
    expect(afterUnsubscribe().filter((x) => x !== 'POST /api/forget')).toEqual([]);
    expect(location.reload).toHaveBeenCalled();
  });
  it('switching reminders on in Settings while it waits', async () => {
    const { sync, notify } = await load();
    const cache = gate();
    hold['POST /api/forget'] = cache.p;
    const del = sync.deleteAccountData();
    await vi.waitFor(() => expect(order).toContain('unsubscribe'));
    expect((await notify.saveReminders({ ...notify.savedReminders(), morning: '07:30' })).k).toBe('not-saved');
    cache.open();
    await del;
    expect(afterUnsubscribe()).not.toContain('subscribe');
    expect(afterUnsubscribe()).not.toContain('PUT /api/push');
  });
  it('the refresh waiting to start after the app opened is cancelled before the unsubscribe', async () => {
    const { sync, notify } = await load();
    const set = vi.spyOn(globalThis, 'setTimeout');
    notify.refreshLater(5000);
    const id = set.mock.results.at(-1)?.value;
    const clear = vi.spyOn(globalThis, 'clearTimeout');
    let clearedFirst = false;
    clear.mockImplementation((t) => {
      if (t === id) clearedFirst = !order.includes('unsubscribe');
    });
    await sync.deleteAccountData();
    expect(clearedFirst).toBe(true);
  });
});

// Re-review (28 Dec): the other place that stops reminders, another person found signed in on this phone, only
// unsubscribes the previous person's: the page goes on for the new person, who can still switch reminders on.
describe('another person signed in on this phone', () => {
  it('the previous person’s reminders stop, and the new person can switch theirs on', async () => {
    const { sync, notify } = await load();
    signedIn = 'sam@example.com';
    await sync.pull();
    expect(sync.account).toBe('sam@example.com');
    await vi.waitFor(() => expect(order).toContain('unsubscribe'));
    expect((await notify.saveReminders({ ...notify.savedReminders(), morning: '08:00' })).k).toBe('ready');
    expect(afterUnsubscribe()).toContain('subscribe');
    expect(afterUnsubscribe()).toContain('PUT /api/push');
  });
});
