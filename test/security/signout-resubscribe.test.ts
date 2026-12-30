// Sign-out race (review of the 28 Dec fixes, already on main): the app sends this phone's reminders again 5 seconds
// after it opens (main.tsx), and sign-out waits up to 3 seconds for the site to forget the phone after the browser has
// unsubscribed. A refresh landing in that window found the account and saved settings still there, subscribed again
// and registered the phone with the server, so reminders went on for someone who had signed out. Now, once sign-out
// has begun, nothing on this page subscribes or registers again, and the refresh waiting to start never runs. The
// browser's push parts are stand-ins; the timing is forced, not waited for.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** A made-up site key, the size of a real one. */
const KEY = Buffer.from(new Uint8Array(65).fill(4)).toString('base64url');
const order: string[] = [];
/** Answers held back until the test lets them go, by "METHOD path". */
let hold: Record<string, Promise<void>>;
/** The browser's own steps held back the same way: subscribing, and reading the notifications showing. */
let holdBrowser: { subscribe?: Promise<void>; notifications?: Promise<void> };
let ask: ReturnType<typeof vi.fn>;
let sub: { endpoint: string; toJSON(): unknown; unsubscribe(): Promise<boolean> } | null;
const made = () => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/race${order.length}`,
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
  holdBrowser = {};
  sub = made();
  const reg = {
    pushManager: {
      getSubscription: async () => sub,
      subscribe: async () => {
        order.push('subscribe');
        await holdBrowser.subscribe;
        sub = made();
        return sub;
      },
    },
    getNotifications: async () => {
      await holdBrowser.notifications;
      return [];
    },
  };
  const store = new Map([
    ['plantracker:who', 'alex@example.com'],
    // Reminders were on here, sent more than a day ago, so the refresh sends them again.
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
  });
  vi.stubGlobal('navigator', { serviceWorker: { ready: Promise.resolve(reg) }, userAgent: 'test' });
  vi.stubGlobal('window', { PushManager: {}, Notification: {} });
  ask = vi.fn(async () => 'granted');
  vi.stubGlobal('Notification', { permission: 'granted', requestPermission: ask });
  vi.stubGlobal('document', { addEventListener: () => undefined, visibilityState: 'visible' });
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    const what = `${init.method} ${path}`;
    order.push(what);
    await hold[what];
    return path === '/api/push/key' ? Response.json({ key: KEY }) : Response.json({ ok: true });
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const notify = () => import('../../src/app/lib/notify.ts');
/** What reached the push service or the server after the browser unsubscribed. */
const afterUnsubscribe = () => order.slice(order.indexOf('unsubscribe') + 1);
/** A promise and the function that settles it. */
const gate = () => {
  let open: () => void = () => undefined;
  const p = new Promise<void>((ok) => {
    open = ok;
  });
  return { p, open };
};

describe('once sign-out has begun, nothing subscribes or registers this phone again', () => {
  it('a refresh while sign-out waits for a slow site', async () => {
    const m = await notify();
    const slow = gate();
    hold['DELETE /api/push'] = slow.p;
    const out = m.forgetThisPhone();
    await vi.waitFor(() => expect(order).toContain('DELETE /api/push'));
    await m.refreshReminders();
    slow.open();
    await out;
    expect(afterUnsubscribe()).toEqual(['DELETE /api/push']);
  });
  it('a refresh already under way when sign-out begins', async () => {
    const m = await notify();
    const keyAnswer = gate();
    hold['GET /api/push/key'] = keyAnswer.p;
    const refresh = m.refreshReminders();
    await vi.waitFor(() => expect(order).toContain('GET /api/push/key'));
    await m.forgetThisPhone();
    keyAnswer.open();
    await refresh;
    expect(order).not.toContain('subscribe');
    expect(order).not.toContain('PUT /api/push');
  });
  it('switching reminders on in Settings, after sign-out began', async () => {
    const m = await notify();
    await m.forgetThisPhone();
    const r = await m.saveReminders({ ...m.savedReminders(), morning: '07:30' });
    expect(r.k).not.toBe('ready');
    expect(afterUnsubscribe()).not.toContain('subscribe');
    expect(afterUnsubscribe()).not.toContain('PUT /api/push');
  });
  it('the refresh waiting to start after the app opened never runs', async () => {
    vi.useFakeTimers();
    const m = await notify();
    m.refreshLater(5000);
    await m.forgetThisPhone();
    order.length = 0;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(order).toEqual([]);
  });
  it('without a sign-out, the refresh still sends the reminders again', async () => {
    vi.useFakeTimers();
    const m = await notify();
    m.refreshLater(5000);
    await vi.advanceTimersByTimeAsync(6000);
    expect(order).toContain('PUT /api/push');
  });
});

// Review of the fix (28 Dec): each of its guards, on its own, decides one of these.
describe('each guard holds on its own', () => {
  it('Settings, after sign-out began, asks nothing and reaches nothing: no permission prompt, no network', async () => {
    vi.stubGlobal('Notification', { permission: 'default', requestPermission: ask });
    const m = await notify();
    await m.forgetThisPhone();
    order.length = 0;
    expect((await m.saveReminders({ ...m.savedReminders(), morning: '07:30' })).k).toBe('not-saved');
    expect(ask).not.toHaveBeenCalled();
    expect(order).toEqual([]);
  });
  it('a refresh that finds the phone still subscribed, while sign-out closes its notifications, sends nothing', async () => {
    const m = await notify();
    const keyAnswer = gate(),
      closing = gate();
    hold['GET /api/push/key'] = keyAnswer.p;
    holdBrowser.notifications = closing.p;
    const refresh = m.refreshReminders();
    await vi.waitFor(() => expect(order).toContain('GET /api/push/key'));
    // Sign-out has begun, but hasn't unsubscribed yet.
    const out = m.forgetThisPhone();
    keyAnswer.open();
    await refresh;
    closing.open();
    await out;
    expect(order).not.toContain('subscribe');
    expect(order).not.toContain('PUT /api/push');
  });
  it('a subscribe the browser was still making when sign-out began is undone', async () => {
    sub = null;
    const m = await notify();
    const subscribing = gate();
    holdBrowser.subscribe = subscribing.p;
    const refresh = m.refreshReminders();
    await vi.waitFor(() => expect(order).toContain('subscribe'));
    await m.forgetThisPhone();
    subscribing.open();
    await refresh;
    expect(sub).toBeNull();
    expect(order.slice(order.indexOf('subscribe'))).toEqual(['subscribe', 'unsubscribe']);
  });
  it('sign-out cancels the timer of the refresh waiting to start', async () => {
    const m = await notify();
    const set = vi.spyOn(globalThis, 'setTimeout');
    m.refreshLater(5000);
    const id = set.mock.results.at(-1)?.value;
    const clear = vi.spyOn(globalThis, 'clearTimeout');
    await m.forgetThisPhone();
    expect(clear).toHaveBeenCalledWith(id);
  });
});
