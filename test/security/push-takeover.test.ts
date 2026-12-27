// Security A-5: a phone's reminders row can't be taken by someone who only knows its push address. A phone handed to
// another person moves to them (the same browser subscription, so the same keys, which the API never gives out); a
// different key for an address someone else holds is refused, and their row stays as it was until they remove it.
// Made-up people only.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { toB64u } from '../../src/worker/push.ts';
import { call, env, setUpServerTests, sqlite, token } from '../harness.ts';

setUpServerTests();
const FCM = 'https://fcm.googleapis.com/fcm/send/takeover123';
const b = (x: ArrayBuffer) => new Uint8Array(x);
let alex = '',
  sam = '';
type Keys = { p256dh: string; auth: string };
let phone: Keys, other: Keys;
const newKeys = async (): Promise<Keys> => {
  const k = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ])) as CryptoKeyPair;
  return {
    p256dh: toB64u(b(await crypto.subtle.exportKey('raw', k.publicKey))),
    auth: toB64u(crypto.getRandomValues(new Uint8Array(16))),
  };
};
beforeAll(async () => {
  alex = await token();
  sam = await token({ email: 'sam@example.com' });
  const site = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  env.VAPID_PUBLIC = toB64u(b(await crypto.subtle.exportKey('raw', site.publicKey)));
  env.VAPID_PRIVATE = (await crypto.subtle.exportKey('jwk', site.privateKey)).d;
  env.VAPID_SUBJECT = 'https://slancio.example.workers.dev';
  phone = await newKeys();
  other = await newKeys();
});
afterAll(() => {
  delete env.VAPID_PUBLIC;
  delete env.VAPID_PRIVATE;
  delete env.VAPID_SUBJECT;
});
beforeEach(() => sqlite.exec('DELETE FROM push'));
const put = (jwt: string, keys: Keys, morning = '07:30') =>
  call('/api/push', {
    method: 'PUT',
    jwt,
    body: JSON.stringify({
      endpoint: FCM,
      keys,
      tz: 'Europe/London',
      morning,
      evening: null,
      friends: '',
      meals: {},
      work: null,
      paused: false,
      weigh: false,
      study: null,
      habits: {},
    }),
  });
const row = () => sqlite.prepare('SELECT user, p256dh, auth, morning FROM push WHERE endpoint = ?').get(FCM);

describe('taking over a phone’s reminders row', () => {
  it('refuses someone with the address but other keys, and leaves the owner’s row as it was', async () => {
    expect((await put(alex, phone)).status).toBe(200);
    const before = row();
    const r = await put(sam, other, '05:00');
    expect(r.status).toBe(409);
    expect(row()).toEqual(before);
  });
  it('hands the phone over when it is the same subscription (the same keys)', async () => {
    expect((await put(alex, phone)).status).toBe(200);
    expect((await put(sam, phone, '06:00')).status).toBe(200);
    expect(row()).toMatchObject({ user: 'sam@example.com', morning: '06:00' });
  });
  it('once the owner removes it, anyone signed in on that phone can add it', async () => {
    expect((await put(alex, phone)).status).toBe(200);
    const del = await call('/api/push', { method: 'DELETE', jwt: alex, body: JSON.stringify({ endpoint: FCM }) });
    expect(del.status).toBe(200);
    expect((await put(sam, other)).status).toBe(200);
    expect(row()).toMatchObject({ user: 'sam@example.com', p256dh: other.p256dh });
  });
  it('the owner can still change their own row’s keys (the browser renewed them)', async () => {
    expect((await put(alex, phone)).status).toBe(200);
    expect((await put(alex, other)).status).toBe(200);
    expect(row()).toMatchObject({ user: 'alex@example.com', p256dh: other.p256dh });
  });
});
