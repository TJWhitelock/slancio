// Security B-05: signing out stops this phone's reminders in the browser before the site is told, so a slow or
// unreachable site never leaves the phone subscribed, and nothing else that fails on the way (closing notifications
// still showing) stops it either. The browser's push parts are stand-ins.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const order: string[] = [];
let notifications: () => Promise<{ close(): void }[]>;
let deleteAnswer: () => Promise<Response>;
beforeEach(() => {
  vi.resetModules();
  order.length = 0;
  notifications = async () => [{ close: () => void order.push('close') }];
  deleteAnswer = async () => Response.json({ ok: true });
  const sub = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/b05',
    unsubscribe: async () => {
      order.push('unsubscribe');
      return true;
    },
  };
  const reg = { pushManager: { getSubscription: async () => sub }, getNotifications: () => notifications() };
  const store = new Map([['plantracker:who', 'alex@example.com']]);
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
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    order.push(`${init.method} ${path}${init.keepalive ? ' keepalive' : ''}`);
    return deleteAnswer();
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});
const forget = async () => (await import('../../src/app/lib/notify.ts')).forgetThisPhone();

describe('forgetting this phone at sign-out', () => {
  it('unsubscribes in the browser before telling the site, which is told with keepalive', async () => {
    await forget();
    expect(order).toEqual(['close', 'unsubscribe', 'DELETE /api/push keepalive']);
  });
  it('a site that never answers still leaves the browser unsubscribed', async () => {
    deleteAnswer = () => new Promise(() => undefined);
    void forget();
    await vi.waitFor(() => expect(order).toContain('unsubscribe'));
  });
  it('notifications that can’t be read or closed don’t stop the unsubscribe', async () => {
    notifications = () => Promise.reject(new Error('no notifications'));
    await forget();
    expect(order).toEqual(['unsubscribe', 'DELETE /api/push keepalive']);
  });
});
