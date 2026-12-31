// Reminders: where pushes may go, when they are due, that they are signed and encrypted correctly, and that each
// person can only see and change their own phones.
import { mergedNote, NOTES } from '../../src/shared/notes.ts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import worker from '../../src/worker/index.ts';
import {
  cleanMeals,
  due,
  encrypt,
  fromB64u,
  isPushEndpoint,
  localNow,
  quietNow,
  runReminders,
  purgeRemind,
  sendFriendPush,
  type Sub,
  workDue,
  toB64u,
  vapidAuth,
  vapidReady,
} from '../../src/worker/push.ts';
import { MAX_PHONES, MAX_SCHEDULE } from '../../src/worker/pushapi.ts';
import { MAX_HABITS } from '../../src/shared/limits.ts';
import { call, db, env, sqlite, setUpServerTests, token } from '../harness.ts';
import type { Db } from '../../src/worker/api.ts';

setUpServerTests();

const FCM = 'https://fcm.googleapis.com/fcm/send/abc123';
const b = (x: ArrayBuffer) => new Uint8Array(x);
let ua: CryptoKeyPair,
  uaPub: string,
  auth: string,
  alex = '',
  sam = '';
let vapidPub: CryptoKey;
/** What reached the push services: address, headers, and body. */
const sent: { url: string; headers: Headers; body: Uint8Array }[] = [];
let reply = 201;

beforeAll(async () => {
  alex = await token();
  sam = await token({ email: 'sam@example.com' });
  const site = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  vapidPub = site.publicKey;
  const jwk = await crypto.subtle.exportKey('jwk', site.privateKey);
  env.VAPID_PUBLIC = toB64u(b(await crypto.subtle.exportKey('raw', site.publicKey)));
  env.VAPID_PRIVATE = jwk.d;
  env.VAPID_SUBJECT = 'https://slancio.example.workers.dev';
  ua = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
  uaPub = toB64u(b(await crypto.subtle.exportKey('raw', ua.publicKey)));
  auth = toB64u(crypto.getRandomValues(new Uint8Array(16)));
  const before = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL | Request, o?: RequestInit) => {
    const url = String(u);
    if (isPushEndpoint(url)) {
      sent.push({ url, headers: new Headers(o?.headers), body: new Uint8Array(o?.body as ArrayBuffer) });
      return new Response(null, { status: reply });
    }
    return before(u, o);
  }) as typeof fetch;
});
afterAll(() => {
  delete env.VAPID_PUBLIC;
  delete env.VAPID_PRIVATE;
  delete env.VAPID_SUBJECT;
});
beforeEach(() => {
  sent.length = 0;
  reply = 201;
  sqlite.exec('DELETE FROM push');
  for (const t of ['remind', 'remind_stamp', 'sent'])
    try {
      sqlite.exec(`DELETE FROM ${t}`);
    } catch {
      /* made on first use */
    }
});

/** The phone's side of RFC 8291: decrypts what the Worker sent. */
type Bytes = Uint8Array<ArrayBuffer>;
const bytes = (x: Uint8Array): Bytes => new Uint8Array(x);
async function decrypt(raw: Uint8Array): Promise<string> {
  const msg = bytes(raw);
  const salt = msg.slice(0, 16),
    idlen = msg[20] ?? 0,
    asPub = msg.slice(21, 21 + idlen),
    ct = msg.slice(21 + idlen);
  const hk = async (s: Bytes, ikm: Bytes, info: Bytes, n: number) =>
    b(
      await crypto.subtle.deriveBits(
        { name: 'HKDF', hash: 'SHA-256', salt: s, info },
        await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']),
        n * 8,
      ),
    );
  const theirs = await crypto.subtle.importKey('raw', asPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = b(await crypto.subtle.deriveBits({ name: 'ECDH', public: theirs }, ua.privateKey, 256));
  const e = { encode: (t: string) => bytes(new TextEncoder().encode(t)) };
  const info = new Uint8Array([...e.encode('WebPush: info\0'), ...fromB64u(uaPub), ...asPub]);
  const ikm = await hk(fromB64u(auth), shared, info, 32);
  const cek = await hk(salt, ikm, e.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hk(salt, ikm, e.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
  const plain = b(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, ct));
  expect(plain[plain.length - 1]).toBe(2); // the last-record marker
  return new TextDecoder().decode(plain.slice(0, -1));
}

describe('where reminders may be sent', () => {
  it('accepts the push services browsers use', () => {
    for (const u of [
      FCM,
      'https://updates.push.services.mozilla.com/wpush/v2/gAAAA',
      'https://web.push.apple.com/QGuQyavXutnMH',
      'https://wns2-db5p.notify.windows.com/w/?token=BQYAAAB',
    ])
      expect(isPushEndpoint(u), u).toBe(true);
  });
  it('refuses any other address, look-alikes included', () => {
    for (const u of [
      'http://fcm.googleapis.com/fcm/send/x',
      'https://fcm.googleapis.com.evil.example/x',
      'https://evilfcm.googleapis.com/x',
      'https://fcm.googleapis.com:8443/x',
      'https://user:pw@fcm.googleapis.com/x',
      'https://example.com/push',
      'https://169.254.169.254/latest',
      `https://fcm.googleapis.com/${'a'.repeat(1000)}`,
      'https://FCM.googleapis.com/x',
      42,
    ])
      expect(isPushEndpoint(u), String(u)).toBe(false);
  });
});

describe('when a reminder is due', () => {
  const s = (o: Partial<Sub> = {}): Sub => ({
    user: 'alex@example.com',
    endpoint: FCM,
    t: 0,
    p256dh: '',
    auth: '',
    tz: 'Europe/London',
    morning: '07:30',
    evening: null,
    m_sent: null,
    e_sent: null,
    meals: null,
    meals_sent: null,
    ...o,
  });
  const at = (iso: string) => new Date(iso);
  // F4 (16 Dec): 30 minutes late at most ("Time for lunch" at 13:25 is noise).
  it('goes from its time until 30 minutes later, and not before', () => {
    expect(due(s(), at('2026-12-08T07:29:00Z'))).toEqual([]);
    expect(due(s(), at('2026-12-08T07:30:00Z'))).toEqual(['m']);
    expect(due(s(), at('2026-12-08T07:59:00Z'))).toEqual(['m']);
    expect(due(s(), at('2026-12-08T08:00:00Z'))).toEqual([]);
  });
  it('is not sent twice in a day', () => {
    expect(due(s({ m_sent: '2026-12-08' }), at('2026-12-08T07:45:00Z'))).toEqual([]);
    expect(due(s({ m_sent: '2026-12-07' }), at('2026-12-08T07:45:00Z'))).toEqual(['m']);
  });
  it('follows the phone’s own time zone, through the clocks changing', () => {
    // 7:30 in London on the day the clocks go forward is 6:30 UTC.
    expect(due(s(), at('2027-03-28T06:30:00Z'))).toEqual(['m']);
    expect(due(s(), at('2027-03-28T07:30:00Z'))).toEqual([]);
    expect(due(s({ tz: 'America/New_York' }), at('2026-12-08T12:30:00Z'))).toEqual(['m']);
    expect(localNow(at('2026-12-08T23:30:00Z'), 'Asia/Tokyo').date).toBe('2026-12-09');
  });
  it('can have both, each on its own', () => {
    expect(due(s({ morning: '21:00', evening: '21:00' }), at('2026-12-08T21:10:00Z'))).toEqual(['m', 'e']);
    expect(due(s({ morning: null, evening: '21:00' }), at('2026-12-08T21:10:00Z'))).toEqual(['e']);
  });
  it('meal reminders: each meal at its own time, once a day, by a letter that names only the meal', () => {
    const meals = JSON.stringify({ breakfast: '08:00', lunch: '12:30', snack: '16:00', dinner: '19:00' });
    const m = (o: Partial<Sub> = {}) => s({ morning: null, meals, ...o });
    expect(due(m(), at('2026-12-08T07:59:00Z'))).toEqual([]);
    expect(due(m(), at('2026-12-08T08:10:00Z'))).toEqual(['b']);
    expect(due(m(), at('2026-12-08T12:45:00Z'))).toEqual(['l']);
    expect(due(m(), at('2026-12-08T16:00:00Z'))).toEqual(['s']);
    expect(due(m(), at('2026-12-08T19:29:00Z'))).toEqual(['d']);
    expect(due(m(), at('2026-12-08T19:30:00Z'))).toEqual([]);
    expect(due(m({ meals_sent: JSON.stringify({ lunch: '2026-12-08' }) }), at('2026-12-08T12:45:00Z'))).toEqual([]);
    expect(due(m({ meals_sent: JSON.stringify({ lunch: '2026-12-07' }) }), at('2026-12-08T12:45:00Z'))).toEqual(['l']);
    // With the morning one at the same time; and junk in the stored copy sends nothing rather than failing.
    expect(due(m({ morning: '08:00' }), at('2026-12-08T08:05:00Z'))).toEqual(['m', 'b']);
    for (const junk of ['{', '[]', '"x"', JSON.stringify({ lunch: '25:00', brunch: '11:00' })])
      expect(due(m({ meals: junk }), at('2026-12-08T12:45:00Z')), junk).toEqual([]);
  });
  it('the morning and evening snacks (eating 5 or 6 times a day): their own letters, in the order of the day', () => {
    const meals = JSON.stringify({ amsnack: '10:30', snack: '16:00', evesnack: '21:00', breakfast: '10:30' });
    const m = (o: Partial<Sub> = {}) => s({ morning: null, meals, ...o });
    expect(cleanMeals({ amsnack: '10:30', evesnack: '21:00' })).toEqual({ amsnack: '10:30', evesnack: '21:00' });
    expect(cleanMeals({ amsnack: '10:30', supper: '21:00' })).toBeNull();
    expect(due(m(), at('2026-12-08T10:35:00Z'))).toEqual(['b', 'ma']);
    expect(due(m(), at('2026-12-08T21:05:00Z'))).toEqual(['me']);
    expect(due(m({ meals_sent: JSON.stringify({ evesnack: '2026-12-08' }) }), at('2026-12-08T21:05:00Z'))).toEqual([]);
    // The words: the snack's own.
    expect([NOTES.ma, NOTES.me]).toEqual([NOTES.s, NOTES.s]);
  });
});

describe('signing and encrypting', () => {
  it('encrypts so only the phone can read it', async () => {
    const msg = await encrypt(new TextEncoder().encode('{"k":"m"}'), uaPub, auth);
    expect(await decrypt(msg)).toBe('{"k":"m"}');
    // Nothing readable on the way.
    expect(new TextDecoder().decode(msg)).not.toContain('"k"');
  });
  it('signs a short-lived token for that push service with the site key', async () => {
    const h = await vapidAuth(FCM, env, Date.UTC(2026, 11, 8));
    const [, jwt, k] = /^vapid t=([^,]+), k=(.+)$/.exec(h) ?? [];
    expect(k).toBe(env.VAPID_PUBLIC);
    const [hd, cl, sig] = (jwt ?? '').split('.');
    const claims = JSON.parse(new TextDecoder().decode(fromB64u(cl ?? '')));
    expect(claims).toEqual({
      aud: 'https://fcm.googleapis.com',
      exp: Date.UTC(2026, 11, 8) / 1000 + 12 * 3600,
      sub: env.VAPID_SUBJECT,
    });
    const ok = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      vapidPub,
      fromB64u(sig ?? ''),
      new TextEncoder().encode(`${hd}.${cl}`),
    );
    expect(ok).toBe(true);
  });
  it('is only switched on with all three keys, and halves that belong together', async () => {
    expect(await vapidReady(env)).toBe(true);
    expect(await vapidReady({ ...env, VAPID_SUBJECT: '' })).toBe(false);
    expect(await vapidReady({ ...env, VAPID_PRIVATE: 'short' })).toBe(false);
    const other = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
      'sign',
    ])) as CryptoKeyPair;
    const d = (await crypto.subtle.exportKey('jwk', other.privateKey)).d;
    expect(await vapidReady({ ...env, VAPID_PRIVATE: d })).toBe(false);
  });
  it('matches the worked example in RFC 8291', async () => {
    // Appendix A: application server keys, phone keys, salt and secret, and the message they must produce.
    const asPub = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8';
    const p = fromB64u(asPub),
      jwk = { kty: 'EC', crv: 'P-256', x: toB64u(p.slice(1, 33)), y: toB64u(p.slice(33, 65)) };
    const serverKeys = {
      publicKey: await crypto.subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, true, []),
      privateKey: await crypto.subtle.importKey(
        'jwk',
        { ...jwk, d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' },
        { name: 'ECDH', namedCurve: 'P-256' },
        true,
        ['deriveBits'],
      ),
    } as CryptoKeyPair;
    const out = await encrypt(
      new TextEncoder().encode('When I grow up, I want to be a watermelon'),
      'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
      'BTBZMqHH6r4Tts7J_aSIgg',
      fromB64u('DGv6ra1nlYgDCS1FRnbzlw'),
      serverKeys,
    );
    expect(toB64u(out)).toBe(
      'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8w' +
        'EqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
    );
  });
});

/** Every field the app sends with a phone's reminders, as it sends them with nothing else on. */
const ALL_OFF = { meals: {}, friends: '', work: null, paused: false, weigh: false, study: null, habits: {} };
const sub = (o: Record<string, unknown> = {}) =>
  JSON.stringify({
    endpoint: FCM,
    keys: { p256dh: uaPub, auth },
    tz: 'Europe/London',
    morning: '07:30',
    evening: null,
    ...ALL_OFF,
    ...o,
  });

describe('the reminders API', () => {
  it('refuses a save that leaves out any field the app sends', async () => {
    for (const k of Object.keys(ALL_OFF)) {
      const body = JSON.parse(sub()) as Record<string, unknown>;
      delete body[k];
      expect((await call('/api/push', { method: 'PUT', jwt: alex, body: JSON.stringify(body) })).status, k).toBe(400);
    }
    expect((await call('/api/push', { method: 'PUT', jwt: alex, body: sub() })).status).toBe(200);
  });
  it('gives the public key, or says reminders are not set up', async () => {
    const r = await call('/api/push/key', { jwt: alex });
    expect(JSON.parse(r.text)).toEqual({ key: env.VAPID_PUBLIC });
    const saved = env.VAPID_PRIVATE;
    delete env.VAPID_PRIVATE;
    expect((await call('/api/push/key', { jwt: alex })).status).toBe(404);
    expect((await call('/api/push', { method: 'PUT', jwt: alex, body: sub() })).status).toBe(404);
    env.VAPID_PRIVATE = saved;
  });
  it('needs a sign-in, this site and the right account', async () => {
    expect((await call('/api/push/key')).status).toBe(403);
    expect(
      (await call('/api/push', { method: 'PUT', jwt: alex, body: sub(), headers: { Origin: 'https://evil.example' } }))
        .status,
    ).toBe(403);
    expect(
      (await call('/api/push', { method: 'PUT', jwt: alex, body: sub(), headers: { 'X-Slancio-Account': '' } })).status,
    ).toBe(400);
    expect(
      (
        await call('/api/push', {
          method: 'PUT',
          jwt: alex,
          body: sub(),
          headers: { 'X-Slancio-Account': 'sam@example.com' },
        })
      ).status,
    ).toBe(403);
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM push').get()).toEqual({ n: 0 });
  });
  it('refuses a bad subscription', async () => {
    for (const o of [
      { endpoint: 'https://example.com/x' },
      { keys: { p256dh: 'abc', auth } },
      { keys: { p256dh: uaPub, auth: 'abc' } },
      { keys: { p256dh: toB64u(new Uint8Array(65).fill(4)), auth } },
      { tz: 'Mars/Olympus' },
      { morning: '25:00' },
      { morning: null, evening: null },
      { morning: null, evening: null, meals: {} },
      { meals: { brunch: '11:00' } },
      { meals: { lunch: '12:60' } },
      { meals: ['12:30'] },
      { meals: 'lunch' },
    ])
      expect((await call('/api/push', { method: 'PUT', jwt: alex, body: sub(o) })).status, JSON.stringify(o)).toBe(400);
    expect((await call('/api/push', { method: 'PUT', jwt: alex, body: 'x'.repeat(9000) })).status).toBe(413);
  });
  it('saves a phone and reads it back, for its own person only', async () => {
    expect((await call('/api/push', { method: 'PUT', jwt: alex, body: sub({ evening: '21:00' }) })).status).toBe(200);
    const get = (jwt: string) =>
      call('/api/push/get', { method: 'POST', jwt, body: JSON.stringify({ endpoint: FCM }) });
    expect(JSON.parse((await get(alex)).text)).toEqual({
      morning: '07:30',
      evening: '21:00',
      meals: {},
      friends: '',
      work: null,
      paused: false,
      weigh: false,
      study: null,
      habits: {},
    });
    expect(JSON.parse((await get(sam)).text)).toEqual({ sub: null });
    // Someone else can't delete it.
    await call('/api/push', { method: 'DELETE', jwt: sam, body: JSON.stringify({ endpoint: FCM }) });
    expect(JSON.parse((await get(alex)).text)).toEqual({
      morning: '07:30',
      evening: '21:00',
      meals: {},
      friends: '',
      work: null,
      paused: false,
      weigh: false,
      study: null,
      habits: {},
    });
    // Its own person can.
    await call('/api/push', { method: 'DELETE', jwt: alex, body: JSON.stringify({ endpoint: FCM }) });
    expect(JSON.parse((await get(alex)).text)).toEqual({ sub: null });
  });
  // Phase 2 (16 Dec, owner): "Pause all", now the main switch (17 Dec). Kept on the server.
  it('pauses a phone and reads it back; every save says it; anything but true or false is refused', async () => {
    const get = async () =>
      JSON.parse(
        (await call('/api/push/get', { method: 'POST', jwt: alex, body: JSON.stringify({ endpoint: FCM }) })).text,
      );
    const put = (o: Record<string, unknown>) => call('/api/push', { method: 'PUT', jwt: alex, body: sub(o) });
    expect((await put({ paused: true })).status).toBe(200);
    expect((await get()).paused).toBe(true);
    expect((await put({ evening: '21:00', paused: true })).status).toBe(200);
    expect(await get()).toMatchObject({ evening: '21:00', paused: true });
    expect((await put({ paused: false })).status).toBe(200);
    expect((await get()).paused).toBe(false);
    for (const paused of ['true', 1, null, undefined]) expect((await put({ paused })).status, String(paused)).toBe(400);
    // Handed to someone else who signs in on it: not paused for them.
    await put({ paused: true });
    await call('/api/push', { method: 'PUT', jwt: sam, body: sub({}) });
    expect(
      JSON.parse(
        (await call('/api/push/get', { method: 'POST', jwt: sam, body: JSON.stringify({ endpoint: FCM }) })).text,
      ).paused,
    ).toBe(false);
  });
  it('saves meal reminders alone or with the others, and reads them back', async () => {
    const get = () => call('/api/push/get', { method: 'POST', jwt: alex, body: JSON.stringify({ endpoint: FCM }) });
    const meals = { lunch: '12:30', dinner: '19:00' };
    expect((await call('/api/push', { method: 'PUT', jwt: alex, body: sub({ morning: null, meals }) })).status).toBe(
      200,
    );
    expect(JSON.parse((await get()).text)).toEqual({
      morning: null,
      evening: null,
      meals,
      friends: '',
      work: null,
      paused: false,
      weigh: false,
      study: null,
      habits: {},
    });
    // A save with no meals on clears them.
    expect((await call('/api/push', { method: 'PUT', jwt: alex, body: sub() })).status).toBe(200);
    expect(JSON.parse((await get()).text)).toEqual({
      morning: '07:30',
      evening: null,
      meals: {},
      friends: '',
      work: null,
      paused: false,
      weigh: false,
      study: null,
      habits: {},
    });
  });
  it('hands a phone over to whoever signs in on it next', async () => {
    await call('/api/push', { method: 'PUT', jwt: alex, body: sub() });
    sqlite.exec(`UPDATE push SET m_sent = '2026-12-08'`);
    await call('/api/push', { method: 'PUT', jwt: sam, body: sub() });
    expect(sqlite.prepare('SELECT user, m_sent FROM push').all()).toEqual([{ user: 'sam@example.com', m_sent: null }]);
    // The first person no longer has it: their delete doesn't touch it.
    const ep = JSON.stringify({ endpoint: FCM });
    await call('/api/push', { method: 'DELETE', jwt: alex, body: ep });
    expect(sqlite.prepare('SELECT user FROM push').all()).toEqual([{ user: 'sam@example.com' }]);
  });
  it(`allows ${MAX_PHONES} phones a person`, async () => {
    for (let i = 0; i < MAX_PHONES; i++)
      expect(
        (await call('/api/push', { method: 'PUT', jwt: alex, body: sub({ endpoint: `${FCM}${i}` }) })).status,
      ).toBe(200);
    expect((await call('/api/push', { method: 'PUT', jwt: alex, body: sub({ endpoint: `${FCM}x` }) })).status).toBe(
      507,
    );
    // Changing an existing phone is still fine.
    expect(
      (await call('/api/push', { method: 'PUT', jwt: alex, body: sub({ endpoint: `${FCM}0`, morning: '08:00' }) }))
        .status,
    ).toBe(200);
  });
  // "Send a test" went with the end of beta testing (owner, 17 Dec; Tom, 28 Dec): its route is gone.
  it('has no test route any more', async () => {
    await call('/api/push', { method: 'PUT', jwt: alex, body: sub() });
    expect(
      (await call('/api/push/test', { method: 'POST', jwt: alex, body: JSON.stringify({ endpoint: FCM }) })).status,
    ).toBe(404);
    expect(sent).toHaveLength(0);
  });
  it('sends a reminder encrypted and signed, and forgets a phone that has gone', async () => {
    await call('/api/push', { method: 'PUT', jwt: alex, body: sub() });
    const morning = (iso: string) => runReminders({ ...env, DB: db }, new Date(iso));
    expect((await morning('2026-12-08T07:31:00Z')).sent).toBe(1);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.url).toBe(FCM);
    expect(sent[0]?.headers.get('content-encoding')).toBe('aes128gcm');
    expect(sent[0]?.headers.get('authorization')).toMatch(/^vapid t=.+, k=/);
    expect(sent[0]?.headers.get('ttl')).toBe('1800');
    expect(sent[0]?.headers.get('urgency')).toBe('normal');
    expect(await decrypt(sent[0]?.body ?? new Uint8Array())).toBe('{"k":"m"}');
    reply = 410;
    expect((await morning('2026-12-09T07:31:00Z')).gone).toBe(1);
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM push').get()).toEqual({ n: 0 });
  });
  it('still lets a phone be removed after the site’s keys are taken away', async () => {
    await call('/api/push', { method: 'PUT', jwt: alex, body: sub() });
    const saved = env.VAPID_PRIVATE;
    delete env.VAPID_PRIVATE;
    expect(
      (await call('/api/push', { method: 'DELETE', jwt: alex, body: JSON.stringify({ endpoint: FCM }) })).status,
    ).toBe(200);
    env.VAPID_PRIVATE = saved;
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM push').get()).toEqual({ n: 0 });
  });
  it('deleting all data deletes the reminders too', async () => {
    await call('/api/push', { method: 'PUT', jwt: alex, body: sub() });
    await call('/api/push', { method: 'PUT', jwt: sam, body: sub({ endpoint: `${FCM}sam` }) });
    expect((await call('/api/docs', { method: 'DELETE', jwt: alex, body: '' })).status).toBe(200);
    expect(sqlite.prepare('SELECT user FROM push').all()).toEqual([{ user: 'sam@example.com' }]);
  });
});

describe('the scheduled run', () => {
  const add = async (o: Record<string, unknown> = {}) =>
    expect((await call('/api/push', { method: 'PUT', jwt: alex, body: sub(o) })).status).toBe(200);
  it('sends what is due once, and nothing else', async () => {
    await add({ evening: '21:00' });
    // The app's schedule: something is left on 8 December, so its evening reminder comes.
    await call('/api/push/schedule', {
      method: 'PUT',
      jwt: alex,
      body: JSON.stringify({ stamp: Date.now(), items: [['2026-12-08', 'x']] }),
    });
    expect(await runReminders({ ...env, DB: db }, new Date('2026-12-08T07:40:00Z'))).toEqual({
      sent: 1,
      gone: 0,
      failed: 0,
    });
    expect(await decrypt(sent[0]?.body ?? new Uint8Array())).toBe('{"k":"m"}');
    expect((await runReminders({ ...env, DB: db }, new Date('2026-12-08T07:55:00Z'))).sent).toBe(0);
    expect((await runReminders({ ...env, DB: db }, new Date('2026-12-08T12:00:00Z'))).sent).toBe(0);
    expect((await runReminders({ ...env, DB: db }, new Date('2026-12-08T21:05:00Z'))).sent).toBe(1);
    expect((await runReminders({ ...env, DB: db }, new Date('2026-12-09T07:31:00Z'))).sent).toBe(1);
  });
  it('a paused phone gets nothing: no morning, meal, workout or Friends notification', async () => {
    await add({ evening: '21:00', meals: { lunch: '12:30' }, work: 15, friends: 'k', paused: true });
    await call('/api/push/schedule', {
      method: 'PUT',
      jwt: alex,
      body: JSON.stringify({
        stamp: 1000,
        items: [
          ['2026-12-08T18:00', 'w'],
          ['2026-12-08', 'x'],
        ],
      }),
    });
    for (const at of ['07:31', '12:31', '17:46', '21:01'])
      expect((await runReminders({ ...env, DB: db }, new Date(`2026-12-08T${at}:00Z`))).sent, at).toBe(0);
    expect(
      await sendFriendPush(
        { ...env, DB: db },
        { to: 'alex@example.com', kind: 'k' },
        Date.parse('2026-12-08T12:00:00Z'),
      ),
    ).toBe(0);
    // Back on, the same switches: each kind comes again (so the zeros above were the pause, not something else).
    await add({ evening: '21:00', meals: { lunch: '12:30' }, work: 15, friends: 'k', paused: false });
    await call('/api/push/schedule', {
      method: 'PUT',
      jwt: alex,
      body: JSON.stringify({
        stamp: 2000,
        items: [
          ['2026-12-09T18:00', 'w'],
          ['2026-12-09', 'x'],
        ],
      }),
    });
    for (const at of ['07:31', '12:31', '17:46', '21:01'])
      expect((await runReminders({ ...env, DB: db }, new Date(`2026-12-09T${at}:00Z`))).sent, at).toBe(1);
    expect(
      await sendFriendPush(
        { ...env, DB: db },
        { to: 'alex@example.com', kind: 'k' },
        Date.parse('2026-12-09T12:00:00Z'),
      ),
    ).toBe(1);
  });
  it('an endOnly sent by an app from before #195 is ignored: morning and meal reminders come as chosen (31 Dec)', async () => {
    await add({ morning: '07:30', evening: '21:00', meals: { lunch: '12:30' } });
    const put = (body: Record<string, unknown>) =>
      call('/api/push/schedule', { method: 'PUT', jwt: alex, body: JSON.stringify(body) });
    // Plan by is gone (#195): the Worker no longer reads the old end-of-day flag, whatever it holds.
    expect((await put({ stamp: 1000, items: [['2026-12-08', 'x']], endOnly: true })).status).toBe(200);
    for (const at of ['07:31', '12:31'])
      expect((await runReminders({ ...env, DB: db }, new Date(`2026-12-08T${at}:00Z`))).sent, at).toBe(1);
  });
  it('a stamp table that still has the old endonly column, a row holding 1: uploads work and the morning comes (31 Dec)', async () => {
    // A database made before #195 until the column is dropped by hand after the deploy.
    sqlite.exec('DROP TABLE remind_stamp');
    sqlite.exec(
      'CREATE TABLE remind_stamp (user TEXT PRIMARY KEY, stamp INTEGER NOT NULL, t INTEGER, endonly INTEGER)',
    );
    try {
      sqlite
        .prepare('INSERT INTO remind_stamp (user, stamp, t, endonly) VALUES (?, ?, ?, 1)')
        .run('alex@example.com', 500, 1);
      await add({ morning: '07:30' });
      const r = await call('/api/push/schedule', {
        method: 'PUT',
        jwt: alex,
        body: JSON.stringify({ stamp: 1000, items: [['2026-12-08', 'x']] }),
      });
      expect(r.status).toBe(200);
      expect(sqlite.prepare('SELECT stamp FROM remind_stamp').get()).toEqual({ stamp: 1000 });
      // Whatever the old column still holds, it is never read.
      sqlite.exec('UPDATE remind_stamp SET endonly = 1');
      expect((await runReminders({ ...env, DB: db }, new Date('2026-12-08T07:31:00Z'))).sent).toBe(1);
    } finally {
      // The database is shared by the file's tests: the table as the Worker makes it now, again.
      sqlite.exec('DROP TABLE remind_stamp');
      sqlite.exec('CREATE TABLE remind_stamp (user TEXT PRIMARY KEY, stamp INTEGER NOT NULL, t INTEGER)');
    }
  });
  it('habits (Tom, 28 Dec: "at this time"): at each habit’s own time on the days the schedule lists it, once a day, titled "Habits" only', async () => {
    await add({ morning: null, habits: { hab1: '20:00', hab2: '21:00' } });
    const put = (stamp: number, items: [string, string][]) =>
      call('/api/push/schedule', { method: 'PUT', jwt: alex, body: JSON.stringify({ stamp, items }) });
    // Not in the schedule (not one of its days): nothing.
    expect((await put(1000, [['2026-12-08|hab2', 'h']])).status).toBe(200);
    expect((await runReminders({ ...env, DB: db }, new Date('2026-12-08T20:05:00Z'))).sent).toBe(0);
    // Listed, ticked or not: one push at its time, the words on the phone ("Habits", no body); not again that day.
    expect((await put(2000, [['2026-12-08|hab1,hab2', 'h']])).status).toBe(200);
    expect((await runReminders({ ...env, DB: db }, new Date('2026-12-08T20:06:00Z'))).sent).toBe(1);
    expect(await decrypt(sent.at(-1)?.body ?? new Uint8Array())).toBe('{"k":"h"}');
    expect(NOTES.h).toEqual({ title: 'Habits', body: '' });
    expect((await runReminders({ ...env, DB: db }, new Date('2026-12-08T20:20:00Z'))).sent).toBe(0);
    // The second habit at its own time; more than 30 minutes late, nothing.
    expect((await runReminders({ ...env, DB: db }, new Date('2026-12-08T21:01:00Z'))).sent).toBe(1);
    expect((await runReminders({ ...env, DB: db }, new Date('2026-12-09T20:45:00Z'))).sent).toBe(0);
    // The API keeps the times, and refuses names, junk and more than the silent ceiling (no habit limit, 28 Dec).
    const got = await call('/api/push/get', { method: 'POST', jwt: alex, body: JSON.stringify({ endpoint: FCM }) });
    expect(JSON.parse(got.text).habits).toEqual({ hab1: '20:00', hab2: '21:00' });
    for (const habits of [
      { 'Read a book': '20:00' },
      { hab1: '25:00' },
      ['hab1'],
      Object.fromEntries(Array.from({ length: MAX_HABITS + 1 }, (_, i) => [`h${i}`, '20:00'])),
    ])
      expect((await call('/api/push', { method: 'PUT', jwt: alex, body: sub({ habits }) })).status).toBe(400);
    expect((await put(3000, [['2026-12-08|Read a book', 'h']])).status).toBe(400);
    // Habits alone are enough to keep a phone.
    expect(
      (await call('/api/push', { method: 'PUT', jwt: alex, body: sub({ morning: null, habits: { hab1: '20:00' } }) }))
        .status,
    ).toBe(200);
  });
  it('no habit limit (owner, 28 Dec): every habit’s time is kept, and every habit can be in the schedule', async () => {
    // The longest keys the plan allows, as many as the plan keeps: the save and the 14 days' schedule both fit.
    const ks = Array.from({ length: MAX_HABITS }, (_, i) => `h${String(i).padStart(39, '0')}`),
      habits = Object.fromEntries(ks.map((k) => [k, '20:00']));
    expect((await call('/api/push', { method: 'PUT', jwt: alex, body: sub({ morning: null, habits }) })).status).toBe(
      200,
    );
    const got = await call('/api/push/get', { method: 'POST', jwt: alex, body: JSON.stringify({ endpoint: FCM }) });
    expect(Object.keys(JSON.parse(got.text).habits)).toHaveLength(MAX_HABITS);
    const days = Array.from({ length: 14 }, (_, i) => `2026-12-${String(8 + i).padStart(2, '0')}`),
      items = days.map((d) => [`${d}|${ks.join(',')}`, 'h']);
    expect(
      (await call('/api/push/schedule', { method: 'PUT', jwt: alex, body: JSON.stringify({ stamp: 1000, items }) }))
        .status,
    ).toBe(200);
    // The 13th habit's reminder comes, as the first's does.
    expect(
      (
        await call('/api/push', {
          method: 'PUT',
          jwt: alex,
          body: sub({ morning: null, habits: { [ks[12] as string]: '20:00' } }),
        })
      ).status,
    ).toBe(200);
    expect((await runReminders({ ...env, DB: db }, new Date('2026-12-08T20:05:00Z'))).sent).toBe(1);
  });
  it('two runs at the same minute send a habit due once (re-review, 28 Dec: the claim only while the record is as read)', async () => {
    await add({ morning: null, habits: { hab1: '20:00', hab2: '20:00' } });
    expect(
      (
        await call('/api/push/schedule', {
          method: 'PUT',
          jwt: alex,
          body: JSON.stringify({ stamp: 1000, items: [['2026-12-08|hab1,hab2', 'h']] }),
        })
      ).status,
    ).toBe(200);
    const before = sent.length,
      at = new Date('2026-12-08T20:05:00Z'),
      runs = await Promise.all([runReminders({ ...env, DB: db }, at), runReminders({ ...env, DB: db }, at)]);
    expect(runs.map((r) => r.sent).sort()).toEqual([0, 1]);
    expect(sent.length - before).toBe(1);
  });
  it('every habit due on a phone is claimed, and given back, in one statement, however many (review, 28 Dec)', async () => {
    const ks = Array.from({ length: MAX_HABITS }, (_, i) => `hab${i}`),
      habits = Object.fromEntries(ks.map((k) => [k, '20:00']));
    await add({ morning: null, habits });
    expect(
      (
        await call('/api/push/schedule', {
          method: 'PUT',
          jwt: alex,
          body: JSON.stringify({ stamp: 1000, items: [[`2026-12-08|${ks.join(',')}`, 'h']] }),
        })
      ).status,
    ).toBe(200);
    // The test database, noting each statement that writes the habits' "sent" record (a batch's each counted).
    const writes: string[] = [];
    const counted: Db = {
      prepare(q) {
        if (/UPDATE push SET habits_sent/.test(q)) writes.push(q);
        return db.prepare(q);
      },
      batch(list) {
        return db.batch(list);
      },
    };
    const sentRec = () =>
      JSON.parse(
        (sqlite.prepare('SELECT habits_sent FROM push WHERE endpoint = ?').get(FCM) as { habits_sent: string | null })
          .habits_sent ?? '{}',
      ) as Record<string, string>;
    // A failed send gives every habit back at once, so the next run sends them.
    reply = 500;
    expect((await runReminders({ ...env, DB: counted }, new Date('2026-12-08T20:05:00Z'))).failed).toBe(1);
    expect(writes).toHaveLength(2);
    expect(sentRec()).toEqual({});
    reply = 201;
    writes.length = 0;
    expect((await runReminders({ ...env, DB: counted }, new Date('2026-12-08T20:06:00Z'))).sent).toBe(1);
    expect(writes).toHaveLength(1);
    expect(Object.keys(sentRec())).toHaveLength(MAX_HABITS);
    expect(Object.values(sentRec()).every((d) => d === '2026-12-08')).toBe(true);
    // Claimed: not sent again that day.
    expect((await runReminders({ ...env, DB: counted }, new Date('2026-12-08T20:10:00Z'))).sent).toBe(0);
  });
  it('sends each meal reminder once, saying only which meal', async () => {
    await add({ morning: null, meals: { lunch: '12:30', dinner: '19:00' } });
    expect((await runReminders({ ...env, DB: db }, new Date('2026-12-08T12:40:00Z'))).sent).toBe(1);
    expect(await decrypt(sent.at(-1)?.body ?? new Uint8Array())).toBe('{"k":"l"}');
    expect((await runReminders({ ...env, DB: db }, new Date('2026-12-08T12:55:00Z'))).sent).toBe(0);
    reply = 500;
    expect((await runReminders({ ...env, DB: db }, new Date('2026-12-08T19:05:00Z'))).failed).toBe(1);
    reply = 201;
    // Given back after the failure, so the next run sends it; lunch stays sent.
    expect((await runReminders({ ...env, DB: db }, new Date('2026-12-08T19:20:00Z'))).sent).toBe(1);
    expect(await decrypt(sent.at(-1)?.body ?? new Uint8Array())).toBe('{"k":"d"}');
    expect((await runReminders({ ...env, DB: db }, new Date('2026-12-08T19:35:00Z'))).sent).toBe(0);
    expect((await runReminders({ ...env, DB: db }, new Date('2026-12-09T12:31:00Z'))).sent).toBe(1);
  });
  it('junk in the stored "sent" record (never written by the app) never sends a meal twice, or stops the run', async () => {
    for (const junk of ['[]', '"x"', '5', 'null', '{', JSON.stringify({ lunch: { a: 1 } })]) {
      sqlite.exec('DELETE FROM push');
      sent.length = 0;
      await add({ morning: null, meals: { lunch: '12:30' } });
      sqlite.prepare('UPDATE push SET meals_sent = ?').run(junk);
      for (const t of ['12:31', '12:46', '13:01', '13:16'])
        await runReminders({ ...env, DB: db }, new Date(`2026-12-08T${t}:00Z`));
      expect(sent.length, junk).toBe(1);
    }
    // A failed send with junk there: given back cleanly, and the run carries on to the next phone.
    sqlite.exec('DELETE FROM push');
    await add({ morning: null, meals: { lunch: '12:30' } });
    sqlite.prepare('UPDATE push SET meals_sent = ?').run(JSON.stringify({ lunch: { a: 1 } }));
    reply = 500;
    const r = await runReminders({ ...env, DB: db }, new Date('2026-12-08T12:40:00Z'));
    expect(r.failed).toBe(1);
    reply = 201;
    expect((await runReminders({ ...env, DB: db }, new Date('2026-12-08T12:55:00Z'))).sent).toBe(1);
  });
  it('the schedule’s stamp is never lowered, even when two uploads land at once', async () => {
    const { STAMP_UPSERT } = await import('../../src/worker/pushapi.ts');
    await add({ morning: '07:30' });
    // A newer upload (stamp 3000) has landed; an older one (2000) arrives in the same moment, past the "older schedule"
    // check.
    expect(
      (
        await call('/api/push/schedule', {
          method: 'PUT',
          jwt: alex,
          body: JSON.stringify({ stamp: 3000, items: [] }),
        })
      ).status,
    ).toBe(200);
    sqlite.prepare(STAMP_UPSERT).run('alex@example.com', 2000, Date.now());
    expect(sqlite.prepare('SELECT stamp FROM remind_stamp').get()).toEqual({ stamp: 3000 });
    sqlite.prepare(STAMP_UPSERT).run('alex@example.com', 4000, Date.now());
    expect(sqlite.prepare('SELECT stamp FROM remind_stamp').get()).toEqual({ stamp: 4000 });
    // The table holds no end-of-day flag (Plan by went in #195).
    expect(
      sqlite.prepare("SELECT COUNT(*) AS n FROM pragma_table_info('remind_stamp') WHERE name = 'endonly'").get(),
    ).toEqual({ n: 0 });
  });
  it('sends once even when two runs overlap', async () => {
    await add();
    const at = new Date('2026-12-08T07:40:00Z');
    const [a, c] = await Promise.all([runReminders({ ...env, DB: db }, at), runReminders({ ...env, DB: db }, at)]);
    expect(a.sent + c.sent).toBe(1);
    expect(sent).toHaveLength(1);
  });
  it('tries again after a failure, and forgets a phone that has gone', async () => {
    await add();
    reply = 500;
    expect((await runReminders({ ...env, DB: db }, new Date('2026-12-08T07:40:00Z'))).failed).toBe(1);
    reply = 201;
    expect((await runReminders({ ...env, DB: db }, new Date('2026-12-08T07:55:00Z'))).sent).toBe(1);
    // A redirect is not followed, and counts as not delivered.
    reply = 301;
    expect((await runReminders({ ...env, DB: db }, new Date('2026-12-09T07:35:00Z'))).failed).toBe(1);
    expect(sent.at(-1)?.url).toBe(FCM);
    reply = 404;
    expect((await runReminders({ ...env, DB: db }, new Date('2026-12-09T07:40:00Z'))).gone).toBe(1);
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM push').get()).toEqual({ n: 0 });
  });
  it('does nothing on a site without the keys', async () => {
    await add();
    expect(await runReminders({ DB: db }, new Date('2026-12-08T07:40:00Z'))).toEqual({ sent: 0, gone: 0, failed: 0 });
    expect(sent).toHaveLength(0);
  });
  it('runs from the Worker’s schedule', async () => {
    await add({ morning: localNowHHMM() });
    const waits: Promise<unknown>[] = [];
    await worker.scheduled({}, env, { waitUntil: (p) => waits.push(p) });
    await Promise.all(waits);
    expect(sent).toHaveLength(1);
  });
});

function localNowHHMM(): string {
  const { mins } = localNow(new Date(), 'Europe/London');
  const m = Math.floor(mins / 15) * 15;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

describe('before a workout (16 Dec, phase 1)', () => {
  const put = (items: unknown, stamp = 1000, jwt = alex) =>
    call('/api/push/schedule', { method: 'PUT', jwt, body: JSON.stringify({ stamp, items }) });
  const run = (iso: string) => runReminders({ ...env, DB: db }, new Date(iso));
  const phone = (o: Record<string, unknown> = {}) =>
    call('/api/push', { method: 'PUT', jwt: alex, body: sub({ morning: null, work: 15, ...o }) });
  const samPhone = () =>
    call('/api/push', {
      method: 'PUT',
      jwt: sam,
      body: sub({ endpoint: `${FCM}sam`, morning: null, work: 15 }),
    });
  it('the schedule: only workouts and days with something left, small, newest wins, each person their own', async () => {
    await phone();
    await samPhone();
    expect(
      (
        await put([
          ['2026-12-08T18:00', 'w'],
          ['2026-12-08', 'x'],
        ])
      ).status,
    ).toBe(200);
    for (const bad of [
      [['2026-12-08 18:00', 'w']],
      [['2026-12-08T18:00', 'x']],
      [['2026-12-08', 'w']],
      [['2026-12-08T24:00', 'w']],
      [['2026-12-08T18:00', 'meal']],
      [['2026-12-08T18:00', 'o']],
      [['2026-12-08T18:00']],
      'x',
      Array.from({ length: MAX_SCHEDULE + 1 }, () => ['2026-12-08', 'x']),
    ])
      expect((await put(bad, 2000)).status, JSON.stringify(bad).slice(0, 60)).toBe(400);
    expect(
      (await call('/api/push/schedule', { method: 'PUT', jwt: alex, body: '{"stamp":"1","items":[]}' })).status,
    ).toBe(400);
    // A phone that was behind can't replace a newer schedule.
    expect((await put([], 999)).status).toBe(409);
    await put([['2026-12-09T07:00', 'w']], 1001, sam);
    expect(sqlite.prepare('SELECT user, at, k FROM remind ORDER BY user, at').all()).toEqual([
      { user: 'alex@example.com', at: '2026-12-08', k: 'x' },
      { user: 'alex@example.com', at: '2026-12-08T18:00', k: 'w' },
      { user: 'sam@example.com', at: '2026-12-09T07:00', k: 'w' },
    ]);
    // Replaced whole.
    expect((await put([['2026-12-10T19:00', 'w']], 1002)).status).toBe(200);
    expect(sqlite.prepare("SELECT at FROM remind WHERE user = 'alex@example.com'").all()).toEqual([
      { at: '2026-12-10T19:00' },
    ]);
  });
  // F3 (16 Dec): every signed-in copy sends its schedule (a tick on a laptop counts), but it is kept only while the
  // person has a phone with reminders.
  it('a schedule from someone with no phone is taken (200) and nothing is kept; with a phone, it is', async () => {
    expect((await put([['2026-12-08', 'x']])).status).toBe(200);
    expect(sqlite.prepare('SELECT * FROM remind').all()).toEqual([]);
    expect(sqlite.prepare('SELECT * FROM remind_stamp').all()).toEqual([]);
    await phone();
    expect((await put([['2026-12-08', 'x']], 1001)).status).toBe(200);
    expect(sqlite.prepare('SELECT user, at, k FROM remind').all()).toEqual([
      { user: 'alex@example.com', at: '2026-12-08', k: 'x' },
    ]);
  });
  // F5 (16 Dec): a day off is quiet: no morning and no meals that day. Evening already needs something left.
  it('a day off ("o") stops the morning and meal reminders that day only', async () => {
    await phone({ morning: '07:30', meals: { lunch: '12:30' }, work: null });
    expect((await put([['2026-12-08', 'o']])).status).toBe(200);
    expect((await run('2026-12-08T07:31:00Z')).sent).toBe(0);
    expect((await run('2026-12-08T12:31:00Z')).sent).toBe(0);
    expect((await run('2026-12-09T07:31:00Z')).sent).toBe(1);
    // Ttl follows F4: 30 minutes.
    expect(sent.at(-1)?.headers.get('TTL')).toBe('1800');
  });
  // Audit change 3 (Tom, 28 Dec): a meal logged or ticked ('n', by the meals' letters) has no reminder that day.
  it('a meal logged or ticked ("n") gets no reminder that day; the others, and the next day, still come', async () => {
    await phone({ morning: null, meals: { breakfast: '08:00', lunch: '12:30', evesnack: '21:00' }, work: null });
    expect((await put([['2026-12-08|l,me', 'n']])).status).toBe(200);
    expect((await run('2026-12-08T08:01:00Z')).sent).toBe(1);
    expect((await run('2026-12-08T12:31:00Z')).sent).toBe(0);
    expect((await run('2026-12-08T21:01:00Z')).sent).toBe(0);
    expect((await run('2026-12-09T12:31:00Z')).sent).toBe(1);
    // Only the six letters, each once at most, after a day: anything else is refused.
    for (const bad of ['2026-12-08|x', '2026-12-08|', '2026-12-08|l,l,l,l,l,l,l', '2026-12-08T12:00', 'l'])
      expect((await put([[bad, 'n']], 3000)).status, bad).toBe(400);
  });
  // Review (16 Dec): the last phone gone by itself (its push service says so) takes the schedule with it too.
  it('a phone whose push service says it has gone takes the schedule with it when it was the last', async () => {
    await phone({ morning: '07:30', work: null });
    await put([['2026-12-08', 'x']]);
    reply = 410;
    expect((await run('2026-12-08T07:31:00Z')).gone).toBe(1);
    expect(sqlite.prepare('SELECT * FROM remind').all()).toEqual([]);
    expect(sqlite.prepare('SELECT * FROM remind_stamp').all()).toEqual([]);
  });
  it('the lead time is saved with the phone (15, 30 or 60) and read back; anything else is refused', async () => {
    expect((await phone({ work: 30 })).status).toBe(200);
    const get = await call('/api/push/get', { method: 'POST', jwt: alex, body: JSON.stringify({ endpoint: FCM }) });
    expect(JSON.parse(get.text).work).toBe(30);
    for (const work of [10, '15', 0, true]) expect((await phone({ work })).status, String(work)).toBe(400);
    // On its own, it is enough to keep the phone.
    expect((await phone({ work: 15, evening: null })).status).toBe(200);
  });
  it('sends "Workout at 18:00" from the lead time until 10 minutes after, once, never after the start', async () => {
    await phone();
    await put([['2026-12-08T18:00', 'w']]);
    expect((await run('2026-12-08T17:44:00Z')).sent).toBe(0);
    expect((await run('2026-12-08T17:47:00Z')).sent).toBe(1);
    expect(await decrypt(sent.at(-1)?.body ?? new Uint8Array())).toBe('{"k":"w","a":"18:00"}');
    expect(sent.at(-1)?.headers.get('TTL')).toBe('780'); // 13 minutes to the start
    expect(sent.at(-1)?.headers.get('Urgency')).toBe('high');
    expect((await run('2026-12-08T17:50:00Z')).sent).toBe(0);
    expect(workDue({ ...base(), w_sent: null }, ['2026-12-08T18:00'], new Date('2026-12-08T17:56:00Z'))).toBeNull();
  });
  it('a failed push is given back for the next minute; two runs at once send it once', async () => {
    await phone();
    await put([['2026-12-08T18:00', 'w']]);
    reply = 500;
    expect((await run('2026-12-08T17:45:00Z')).failed).toBe(1);
    reply = 201;
    const [a, b2] = await Promise.all([run('2026-12-08T17:46:00Z'), run('2026-12-08T17:46:00Z')]);
    expect(a.sent + b2.sent).toBe(1);
  });
  it('the evening reminder comes only on days with something left, once the app has sent a schedule', async () => {
    await phone({ evening: '21:00', work: null });
    // No schedule sent yet: nothing to say a day has something left, so no evening reminder.
    expect((await run('2026-12-08T21:01:00Z')).sent).toBe(0);
    await put([['2026-12-10', 'x']]);
    expect((await run('2026-12-09T21:01:00Z')).sent).toBe(0);
    expect((await run('2026-12-10T21:01:00Z')).sent).toBe(1);
  });
  it('Friends notifications are quiet from 22:00 to 07:00 on the phone’s clock', async () => {
    expect([
      quietNow('Europe/London', new Date('2026-12-08T22:30:00Z')),
      quietNow('Europe/London', new Date('2026-12-08T06:59:00Z')),
      quietNow('Europe/London', new Date('2026-12-08T07:00:00Z')),
    ]).toEqual([true, true, false]);
    await call('/api/push', { method: 'PUT', jwt: alex, body: sub({ friends: 'k' }) });
    expect(
      await sendFriendPush(
        { ...env, DB: db },
        { to: 'alex@example.com', kind: 'k' },
        Date.parse('2026-12-08T23:00:00Z'),
      ),
    ).toBe(0);
    expect(
      await sendFriendPush(
        { ...env, DB: db },
        { to: 'alex@example.com', kind: 'k' },
        Date.parse('2026-12-08T12:00:00Z'),
      ),
    ).toBe(1);
    // Friends may wait an hour on the way, as before (F4 is for the clock-time reminders).
    expect(sent.at(-1)?.headers.get('TTL')).toBe('3600');
  });
  // Phase 3.4 (16 Dec): one quiet period a night, from the person's own Planner times (sent by the app as 'q' and 'u').
  it('quiet hours from the schedule: Friends wait, a chosen time still comes; none sent or run out means 22:00 to 07:00', async () => {
    await phone({ evening: '21:45', morning: '05:30', friends: 'k', work: null });
    expect(
      (
        await put([
          ['2026-12-08T21:30', 'q'],
          ['2026-12-09T06:00', 'u'],
          ['2026-12-09T21:30', 'q'],
          ['2026-12-08', 'x'],
          ['2026-12-09', 'x'],
        ])
      ).status,
    ).toBe(200);
    const marks = [
      ['2026-12-08T21:30', 'q'],
      ['2026-12-09T06:00', 'u'],
      ['2026-12-09T21:30', 'q'],
    ] as const;
    expect(
      ['2026-12-08T21:29:00Z', '2026-12-08T21:30:00Z', '2026-12-09T05:59:00Z', '2026-12-09T06:00:00Z'].map((t) =>
        quietNow('Europe/London', new Date(t), marks),
      ),
    ).toEqual([false, true, true, false]);
    // Run out (more than a night and a bit after the last mark): the fixed hours again.
    expect(quietNow('Europe/London', new Date('2026-12-10T23:30:00Z'), marks)).toBe(true);
    expect(quietNow('Europe/London', new Date('2026-12-10T21:45:00Z'), marks)).toBe(false);
    const friend = (iso: string) =>
      sendFriendPush({ ...env, DB: db }, { to: 'alex@example.com', kind: 'k' }, Date.parse(iso));
    // Kudos at 21:40 waits (the fixed hours would have let it through); at 06:05 it comes (they would have held it).
    expect(await friend('2026-12-08T21:40:00Z')).toBe(0);
    expect(await friend('2026-12-09T06:05:00Z')).toBe(1);
    // The evening check-in at 21:45 is inside: not sent. The 05:30 morning is a time they chose: sent.
    expect((await run('2026-12-08T21:46:00Z')).sent).toBe(0);
    expect((await run('2026-12-09T05:31:00Z')).sent).toBe(1);
    // The last night sent (a 'q' with nothing after it: the schedule ends there): the fixed hours, so the evening
    // check-in at 21:45 comes, as before 22:00.
    expect((await run('2026-12-09T21:46:00Z')).sent).toBe(1);
    // Kinds and times are checked as for workouts.
    for (const bad of [[['2026-12-08', 'q']], [['2026-12-08T25:00', 'u']], [['2026-12-08T21:30', 'z']]])
      expect((await put(bad, 2000)).status).toBe(400);
  });
  it('review: the schedule running out means the fixed hours that same night; odd marks; clock-change nights', async () => {
    const marks = [
      ['2026-12-08T21:30', 'q'],
      ['2026-12-09T06:00', 'u'],
    ] as const;
    // The last mark is a 'u' with nothing after it: that night keeps 22:00 to 07:00, not "not quiet" for 36 hours.
    expect(quietNow('Europe/London', new Date('2026-12-09T23:30:00Z'), marks)).toBe(true);
    expect(quietNow('Europe/London', new Date('2026-12-09T21:45:00Z'), marks)).toBe(false);
    // A malformed mark is ignored; two at one time, 'q' wins.
    expect(quietNow('Europe/London', new Date('2026-12-08T21:00:00Z'), [['bad', 'q'], ...marks])).toBe(false);
    expect(
      quietNow('Europe/London', new Date('2026-12-09T06:30:00Z'), [
        ['2026-12-09T06:00', 'u'],
        ['2026-12-09T06:00', 'q'],
        ['2026-12-09T08:00', 'u'],
      ]),
    ).toBe(true);
    // Clocks forward (29 Mar 2026: 01:00 GMT becomes 02:00 BST) and back (25 Oct: 01:00 to 01:59 happens twice).
    const spring = [
        ['2026-03-28T22:00', 'q'],
        ['2026-03-29T07:00', 'u'],
        ['2026-03-29T22:00', 'q'],
      ] as const,
      autumn = [
        ['2026-10-24T23:00', 'q'],
        ['2026-10-25T06:00', 'u'],
        ['2026-10-25T23:00', 'q'],
      ] as const;
    expect(
      ['2026-03-29T01:30:00Z', '2026-03-29T05:59:00Z', '2026-03-29T06:00:00Z'].map((t) =>
        quietNow('Europe/London', new Date(t), spring),
      ),
    ).toEqual([true, true, false]);
    expect(
      ['2026-10-25T00:30:00Z', '2026-10-25T01:30:00Z', '2026-10-25T05:59:00Z', '2026-10-25T06:00:00Z'].map((t) =>
        quietNow('Europe/London', new Date(t), autumn),
      ),
    ).toEqual([true, true, true, false]);
  });
  it('review: one person’s quiet hours are theirs alone; the evening check-in is judged at its own time', async () => {
    await phone({ evening: '21:15', friends: 'k', work: null });
    await call('/api/push', {
      method: 'PUT',
      jwt: sam,
      body: sub({ endpoint: `${FCM}sam`, morning: null, friends: 'k' }),
    });
    // Sam's day is quiet from noon; Alex has sent no marks.
    await put(
      [
        ['2026-12-08T12:00', 'q'],
        ['2026-12-08T23:00', 'u'],
        ['2026-12-09T12:00', 'q'],
      ],
      1000,
      sam,
    );
    expect(
      await sendFriendPush(
        { ...env, DB: db },
        { to: 'alex@example.com', kind: 'k' },
        Date.parse('2026-12-08T12:30:00Z'),
      ),
    ).toBe(1);
    expect(
      await sendFriendPush(
        { ...env, DB: db },
        { to: 'sam@example.com', kind: 'k' },
        Date.parse('2026-12-08T12:30:00Z'),
      ),
    ).toBe(0);
    // Alex: quiet from 21:30. The 21:15 check-in, reached 20 minutes late (21:35, inside), still goes: its time isn't.
    await put([
      ['2026-12-08T21:30', 'q'],
      ['2026-12-09T06:00', 'u'],
      ['2026-12-08', 'x'],
    ]);
    expect((await run('2026-12-08T21:35:00Z')).sent).toBe(1);
  });
  // Phase 3.3 (16 Dec): the morning reminder says "Weigh-in today." on a weigh-in day, only if this phone asked.
  it('weigh-in day in the morning reminder: only with the switch on and a "g" day', async () => {
    const kinds = () =>
      (sqlite.prepare("SELECT k FROM sent WHERE user = 'alex@example.com' ORDER BY at").all() as { k: string }[]).map(
        (r) => r.k,
      );
    await phone({ morning: '07:30', work: null, weigh: true });
    await put([['2026-12-08', 'g']]);
    expect((await run('2026-12-08T07:31:00Z')).sent).toBe(1);
    // Not a weigh-in day: the plain morning.
    expect((await run('2026-12-09T07:31:00Z')).sent).toBe(1);
    expect(kinds()).toEqual(['mg', 'm']);
    // The words: never a weight, a trend or a target.
    expect(NOTES.mg).toEqual({ title: 'Good morning', body: 'Weigh-in today.' });
    // False turns it off; anything else, or leaving it out, is refused.
    await phone({ morning: '07:30', work: null, weigh: false });
    await put([['2026-12-10', 'g']], 2000);
    expect((await run('2026-12-10T07:31:00Z')).sent).toBe(1);
    expect(kinds().at(-1)).toBe('m');
    expect((await phone({ morning: '07:30', work: null, weigh: 'yes' })).status).toBe(400);
    expect((await phone({ morning: '07:30', work: null, weigh: undefined })).status).toBe(400);
    expect((await put([['2026-12-10T07:00', 'g']], 3000)).status).toBe(400);
  });
  // Audit change 6 (Tom, 28 Dec): the study cap of 3 blocks a day is kept by the server too; "10 min before" adds no
  // blocks, only a second push for each of the 3.
  it('study: 3 blocks a day per person on the server, the first by time; "10 min before" adds no blocks', async () => {
    expect((await phone({ morning: null, work: null, study: 10 })).status).toBe(200);
    // Five on one day, out of order, and one the next day.
    await put([
      ['2026-12-08T21:00', 'y'],
      ['2026-12-08T08:00', 'y'],
      ['2026-12-08T19:00', 'y'],
      ['2026-12-08T12:00', 'y'],
      ['2026-12-08T15:00', 'y'],
      ['2026-12-09T21:00', 'y'],
    ]);
    expect(
      (sqlite.prepare("SELECT at FROM remind WHERE k = 'y' ORDER BY at").all() as { at: string }[]).map((r) => r.at),
    ).toEqual(['2026-12-08T08:00', '2026-12-08T12:00', '2026-12-08T15:00', '2026-12-09T21:00']);
    // Rows stored some other way (an older schedule) are capped when sending too.
    sqlite.exec("INSERT INTO remind (user, at, k) VALUES ('alex@example.com', '2026-12-08T19:00', 'y')");
    let pushes = 0;
    for (let m = 7 * 60; m < 23 * 60; m++) {
      const at = `2026-12-08T${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:00Z`;
      pushes += (await run(at)).sent;
    }
    // Three blocks, each 10 minutes before and at the start.
    expect(pushes).toBe(6);
  });
  // Phase 3.2 (16 Dec): before study blocks, at the start (it may go up to 10 minutes in), and 10 minutes before
  // only if asked. A chosen time, so quiet hours don't hold it.
  it('study reminders: at the start, and 10 minutes before when asked; each once; the bell names them', async () => {
    const sentRows = () =>
      (
        sqlite.prepare("SELECT k, ref, a FROM sent WHERE user = 'alex@example.com' ORDER BY at").all() as {
          k: string;
          ref: string;
          a: string;
        }[]
      ).filter((r) => r.k === 'y');
    // Only study on: allowed (not "nothing on").
    expect((await phone({ morning: null, work: null, study: 0 })).status).toBe(200);
    await put([
      ['2026-12-08T19:00', 'y'],
      ['2026-12-09T19:00', 'y'],
    ]);
    expect((await run('2026-12-08T18:55:00Z')).sent).toBe(0);
    expect((await run('2026-12-08T19:00:00Z')).sent).toBe(1);
    expect((await run('2026-12-08T19:05:00Z')).sent).toBe(0);
    expect(sent.at(-1)?.headers.get('TTL')).toBe('600');
    // Also 10 minutes before: 18:50 to 18:59, then the start.
    await phone({ morning: null, work: null, study: 10 });
    expect((await run('2026-12-09T18:49:00Z')).sent).toBe(0);
    expect((await run('2026-12-09T18:52:00Z')).sent).toBe(1);
    expect((await run('2026-12-09T18:58:00Z')).sent).toBe(0);
    expect((await run('2026-12-09T19:09:00Z')).sent).toBe(1);
    expect((await run('2026-12-09T19:10:00Z')).sent).toBe(0);
    expect(sentRows().map((r) => r.ref)).toEqual(['2026-12-08T19:00#s', '2026-12-09T19:00#b', '2026-12-09T19:00#s']);
    const listed = JSON.parse((await call('/api/push/sent', { jwt: alex })).text) as { items: { title: string }[] };
    expect(listed.items.map((x) => x.title)).toContain('Study at 19:00');
    // Switched from 10 to 0 after the "10 before" went: the start still comes; from 0 to 10 after the start went, the
    // earlier one never does.
    await put([['2026-12-11T19:00', 'y']], 1500);
    expect((await run('2026-12-11T18:52:00Z')).sent).toBe(1);
    await phone({ morning: null, work: null, study: 0 });
    expect((await run('2026-12-11T19:01:00Z')).sent).toBe(1);
    await phone({ morning: null, work: null, study: 10 });
    expect((await run('2026-12-11T18:59:00Z')).sent).toBe(0);
    // A push service error gives it back for the next minute; a refusal keeps the claim.
    await put([['2026-12-12T19:00', 'y']], 1600);
    reply = 500;
    expect((await run('2026-12-12T19:00:00Z')).failed).toBe(1);
    reply = 201;
    expect((await run('2026-12-12T19:01:00Z')).sent).toBe(1);
    await put([['2026-12-13T19:00', 'y']], 1700);
    reply = 400;
    expect((await run('2026-12-13T19:00:00Z')).failed).toBe(1);
    reply = 201;
    expect((await run('2026-12-13T19:01:00Z')).sent).toBe(0);
    // Ten or more minutes in, a block never sent for is left alone.
    await put([['2026-12-10T19:00', 'y']], 2000);
    expect((await run('2026-12-10T19:10:00Z')).sent).toBe(0);
    // Only 0, 10 or null (leaving it out is refused); 'y' needs a time.
    expect((await phone({ morning: '07:30', work: null, study: undefined })).status).toBe(400);
    expect((await phone({ morning: null, work: null, study: 5 })).status).toBe(400);
    // Nothing on at all (study off): refused, as before.
    expect((await phone({ morning: null, work: null, study: null })).status).toBe(400);
    expect((await put([['2026-12-10', 'y']], 3000)).status).toBe(400);
  });
  // Phase 3.5 (16 Dec): reminders due in the same run make one push; nothing is moved earlier or later.
  it('two due at once make one notification listing both; each is claimed and listed in the bell', async () => {
    await phone({ morning: null, work: 15, meals: { dinner: '17:45' } });
    await put([['2026-12-08T18:00', 'w']]);
    const before = sent.length;
    expect((await run('2026-12-08T17:45:00Z')).sent).toBe(1);
    expect(sent.length - before).toBe(1);
    const last = sent.at(-1);
    expect(JSON.parse(await decrypt(last?.body ?? new Uint8Array()))).toEqual({
      k: '+',
      x: [{ k: 'w', a: '18:00' }, { k: 'd' }],
    });
    // Woken for, as the workout one alone would be; kept only as long as the shorter may wait.
    expect(last?.headers.get('Urgency')).toBe('high');
    expect(Number(last?.headers.get('TTL'))).toBeLessThanOrEqual(15 * 60);
    expect(
      (sqlite.prepare("SELECT k FROM sent WHERE user = 'alex@example.com' ORDER BY k").all() as { k: string }[]).map(
        (r) => r.k,
      ),
    ).toEqual(['d', 'w']);
    // Both claimed: the next minute sends neither again.
    expect((await run('2026-12-08T17:46:00Z')).sent).toBe(0);
    // Words: "Workout at 18:00 · Dinner", no body; unknown kinds and Friends left out.
    expect(mergedNote([{ k: 'w', a: '18:00' }, { k: 'd' }])).toEqual({ title: 'Workout at 18:00 · Dinner', body: '' });
    expect(mergedNote([{ k: 'zz' }, { k: 'fp' }])).toBeNull();
    expect(mergedNote('x')).toBeNull();
  });
  it('a failed merged push gives each back by its own rule; one alone is sent as before', async () => {
    await phone({ morning: null, work: 15, meals: { dinner: '17:45' } });
    await put([['2026-12-08T18:00', 'w']]);
    reply = 500;
    expect((await run('2026-12-08T17:45:00Z')).failed).toBe(1);
    reply = 201;
    expect((await run('2026-12-08T17:46:00Z')).sent).toBe(1);
    expect(JSON.parse(await decrypt(sent.at(-1)?.body ?? new Uint8Array())).k).toBe('+');
    // A refusal: the workout keeps its claim, the meal is given back and goes alone next minute.
    await put([['2026-12-09T18:00', 'w']], 2000);
    reply = 400;
    expect((await run('2026-12-09T17:45:00Z')).failed).toBe(1);
    reply = 201;
    expect((await run('2026-12-09T17:46:00Z')).sent).toBe(1);
    expect(JSON.parse(await decrypt(sent.at(-1)?.body ?? new Uint8Array()))).toEqual({ k: 'd' });
  });
  it('review: one already claimed goes alone; study, a morning and a meal merge; a gone phone gives nothing back', async () => {
    const body = async () => JSON.parse(await decrypt(sent.at(-1)?.body ?? new Uint8Array()));
    // The workout already sent by another run: the dinner goes alone, as it always did.
    await phone({ morning: null, work: 15, meals: { dinner: '17:45' } });
    await put([['2026-12-08T18:00', 'w']]);
    sqlite.exec("UPDATE push SET w_sent = '2026-12-08T18:00'");
    expect((await run('2026-12-08T17:45:00Z')).sent).toBe(1);
    expect(await body()).toEqual({ k: 'd' });
    // Three at once: a study block's start, the morning on a weigh-in day, and breakfast.
    await phone({ morning: '07:30', work: null, meals: { breakfast: '07:30' }, study: 0, weigh: true });
    await put(
      [
        ['2026-12-09T07:30', 'y'],
        ['2026-12-09', 'g'],
      ],
      2000,
    );
    expect((await run('2026-12-09T07:30:00Z')).sent).toBe(1);
    const b = await body();
    expect(b).toEqual({ k: '+', x: [{ k: 'y', a: '07:30' }, { k: 'mg' }, { k: 'b' }] });
    expect(mergedNote(b.x)?.title).toBe('Study at 07:30 · Weigh-in today · Breakfast');
    // The morning and breakfast at the same time, no weigh-in: "Good morning · Breakfast" (nothing moved).
    expect(mergedNote([{ k: 'm' }, { k: 'b' }])?.title).toBe('Good morning · Breakfast');
    // Gone (410): the phone is forgotten, nothing is given back or listed.
    await phone({ morning: '07:30', work: null, meals: { breakfast: '07:30' } });
    reply = 410;
    expect((await run('2026-12-10T07:30:00Z')).gone).toBe(1);
    reply = 201;
    expect(sqlite.prepare('SELECT * FROM push').all()).toEqual([]);
  });
  // Discreet went (17 Dec, owner): a field the app doesn't send is refused, and no push carries a flag.
  it('a save with a field the app does not send (discreet, say) is refused; no push carries a flag', async () => {
    const body = async () => JSON.parse(await decrypt(sent.at(-1)?.body ?? new Uint8Array()));
    for (const extra of [{ discreet: true }, { discreet: 'yes' }, { other: 1 }])
      expect((await phone({ morning: '07:30', work: 15, ...extra })).status, JSON.stringify(extra)).toBe(400);
    expect((await phone({ morning: '07:30', work: 15 })).status).toBe(200);
    expect((await run('2026-12-08T07:31:00Z')).sent).toBe(1);
    expect(await body()).toEqual({ k: 'm' });
    expect(
      JSON.parse(
        (await call('/api/push/get', { method: 'POST', jwt: alex, body: JSON.stringify({ endpoint: FCM }) })).text,
      ),
    ).not.toHaveProperty('discreet');
  });
  it('with no quiet marks (no bedtime planned), the evening reminder comes at any time', async () => {
    await phone({ evening: '22:30', work: null });
    await put([['2026-12-08', 'x']]);
    expect((await run('2026-12-08T22:31:00Z')).sent).toBe(1);
  });
  it('review: a stamp far ahead is refused; the last phone gone takes the schedule with it', async () => {
    expect((await put([], Date.now() + 3_600_000)).status).toBe(400);
    expect((await put([['2026-12-08T18:00', 'w']], Date.now())).status).toBe(200);
    await phone();
    await call('/api/push', { method: 'DELETE', jwt: alex, body: JSON.stringify({ endpoint: FCM }) });
    expect(sqlite.prepare("SELECT * FROM remind WHERE user = 'alex@example.com'").all()).toEqual([]);
    expect(sqlite.prepare("SELECT * FROM remind_stamp WHERE user = 'alex@example.com'").all()).toEqual([]);
  });
  it('review: a late reminder may wait only until the start; a refusal is not tried again', async () => {
    await phone();
    await put([['2026-12-08T18:00', 'w']]);
    expect((await run('2026-12-08T17:54:00Z')).sent).toBe(1);
    expect(sent.at(-1)?.headers.get('TTL')).toBe('360');
    sqlite.exec('UPDATE push SET w_sent = NULL');
    reply = 400;
    expect((await run('2026-12-08T17:45:00Z')).failed).toBe(1);
    reply = 201;
    expect((await run('2026-12-08T17:46:00Z')).sent).toBe(0);
  });
  // F2 (16 Dec, owner): the schedule decides for all it covers; a week with no schedule sent (the app not opened)
  // stops the evening reminder, until the app is opened again.
  it('a schedule 6 days old still decides the evening; after 7 days with none sent, the evening stops', async () => {
    await phone({ evening: '21:00', work: null });
    await put([['2026-12-14', 'x']]);
    const day = 86_400_000;
    sqlite.exec(`UPDATE remind_stamp SET t = ${Date.parse('2026-12-14T21:01:00Z') - 6 * day}`);
    expect((await run('2026-12-13T21:01:00Z')).sent).toBe(0);
    expect((await run('2026-12-14T21:01:00Z')).sent).toBe(1);
    sqlite.exec('UPDATE push SET e_sent = NULL');
    sqlite.exec(`UPDATE remind_stamp SET t = ${Date.parse('2026-12-14T21:01:00Z') - 8 * day}`);
    expect((await run('2026-12-14T21:01:00Z')).sent).toBe(0);
    // Opened again: a new schedule, and it comes back.
    await put([['2026-12-14', 'x']], 2000);
    expect((await run('2026-12-14T21:02:00Z')).sent).toBe(1);
  });
  // Audit change 2 (Tom, 28 Dec): as the evening one, the morning and meal reminders stop after 7 days with no schedule
  // sent (the app not opened), and come back on the next open: a schedule sent, or this phone saved again.
  it('morning and meal reminders stop after 7 days with no schedule sent, and come back on the next open', async () => {
    await phone({ morning: '07:30', meals: { lunch: '12:30' }, work: null });
    await put([['2026-12-20', 'x']]);
    const day = 86_400_000,
      at = Date.parse('2026-12-14T07:31:00Z'),
      age = (d: number) => {
        sqlite.exec(`UPDATE remind_stamp SET t = ${at - d * day}`);
        sqlite.exec(`UPDATE push SET t = ${at - d * day}, m_sent = NULL, meals_sent = NULL`);
      };
    age(6);
    expect((await run('2026-12-14T07:31:00Z')).sent).toBe(1);
    expect((await run('2026-12-14T12:31:00Z')).sent).toBe(1);
    age(8);
    expect((await run('2026-12-14T07:31:00Z')).sent).toBe(0);
    expect((await run('2026-12-14T12:31:00Z')).sent).toBe(0);
    // Opened again: a new schedule, and they come back.
    await put([['2026-12-20', 'x']], 2000);
    expect((await run('2026-12-14T07:32:00Z')).sent).toBe(1);
    // Or this phone saved again (the app sends it once a day when opened), with no schedule at all.
    sqlite.exec('DELETE FROM remind_stamp');
    sqlite.exec(`UPDATE push SET t = ${at - 8 * day}, m_sent = NULL`);
    expect((await run('2026-12-14T07:33:00Z')).sent).toBe(0);
    sqlite.exec(`UPDATE push SET t = ${at - day}`);
    expect((await run('2026-12-14T07:34:00Z')).sent).toBe(1);
  });
  // Review nit (28 Dec): a Friends push the push service fails (busy, a server error, no answer) gives its claim back,
  // so one failure doesn't silence "New on your posts" for an hour; a refusal keeps it.
  it('a failed Friends push gives its claim back; a refused one keeps it', async () => {
    await phone({ morning: null, work: null, friends: 'k' });
    const t0 = Date.parse('2026-12-08T12:00:00Z'),
      send = (at: number) => sendFriendPush({ ...env, DB: db }, { to: 'alex@example.com', kind: 'k' }, at);
    reply = 500;
    expect(await send(t0)).toBe(0);
    reply = 201;
    expect(await send(t0 + 60_000)).toBe(1);
    expect(await send(t0 + 120_000)).toBe(0);
    sqlite.exec('UPDATE push SET friends_sent = NULL');
    reply = 400;
    expect(await send(t0 + 180_000)).toBe(0);
    reply = 201;
    expect(await send(t0 + 240_000)).toBe(0);
  });
  // Phase 2 (16 Dec): the bell lists reminders already sent, for 2 days: kind and time only, one row per reminder even
  // with two phones, only for its own person.
  const sentList = async (jwt = alex) =>
    JSON.parse((await call('/api/push/sent', { jwt })).text) as { items: unknown[] };
  it('the bell: reminders sent are listed for 2 days, kind and time only, once each, to their own person only', async () => {
    await phone({ morning: '07:30', work: 15 });
    await call('/api/push', {
      method: 'PUT',
      jwt: alex,
      body: sub({ endpoint: `${FCM}two`, morning: '07:30', work: 15 }),
    });
    await put([['2026-12-08T18:00', 'w']]);
    await run('2026-12-08T07:31:00Z');
    await run('2026-12-08T17:46:00Z');
    expect(sent.length).toBe(4); // two phones, two reminders each
    const items = (await sentList()).items as { k: string; a: string | null; at: number }[];
    expect(items.map((x) => [x.k, x.a, (x as { title?: string }).title])).toEqual([
      ['w', '18:00', 'Workout at 18:00'],
      ['m', null, 'Good morning'],
    ]);
    expect(items[0]?.at).toBe(Date.parse('2026-12-08T17:46:00Z'));
    expect(JSON.stringify(items)).not.toMatch(/endpoint|p256dh|alex/);
    expect((await sentList(sam)).items).toEqual([]);
    // Gone after 2 days.
    await purgeRemind(db, new Date('2026-12-10T17:00:00Z'));
    expect((await sentList()).items.map((x) => (x as { k: string }).k)).toEqual(['w']);
    await purgeRemind(db, new Date('2026-12-11T07:00:00Z'));
    expect((await sentList()).items).toEqual([]);
    // A push the service refused isn't listed.
    reply = 410;
    await call('/api/push', { method: 'PUT', jwt: sam, body: sub({ endpoint: `${FCM}sam`, morning: '07:30' }) });
    await runReminders({ ...env, DB: db }, new Date('2026-12-09T07:31:00Z'));
    expect((await sentList(sam)).items).toEqual([]);
    reply = 201;
  });
  it('the last phone gone takes the sent list with it (deleting all data: the test below)', async () => {
    await phone({ morning: '07:30', work: null });
    await run('2026-12-08T07:31:00Z');
    expect((await sentList()).items).toHaveLength(1);
    await call('/api/push', { method: 'DELETE', jwt: alex, body: JSON.stringify({ endpoint: FCM }) });
    expect(sqlite.prepare('SELECT * FROM sent').all()).toEqual([]);
  });
  it('deleting all data deletes the schedule too', async () => {
    // Sam's: Alex's account has already been deleted once in these tests.
    await samPhone();
    await put([['2026-12-08T18:00', 'w']], 1000, sam);
    expect(sqlite.prepare('SELECT * FROM remind').all()).toHaveLength(1);
    // And the bell's sent list (phase 2).
    await runReminders({ ...env, DB: db }, new Date('2026-12-08T17:46:00Z'));
    expect(sqlite.prepare('SELECT * FROM sent').all()).toHaveLength(1);
    expect((await call('/api/docs', { method: 'DELETE', jwt: sam, body: '' })).status).toBe(200);
    expect(sqlite.prepare('SELECT * FROM remind').all()).toEqual([]);
    expect(sqlite.prepare('SELECT * FROM remind_stamp').all()).toEqual([]);
    expect(sqlite.prepare('SELECT * FROM sent').all()).toEqual([]);
  });
});
const base = (): Sub => ({
  user: 'alex@example.com',
  endpoint: FCM,
  t: 0,
  p256dh: '',
  auth: '',
  tz: 'Europe/London',
  morning: null,
  evening: null,
  m_sent: null,
  e_sent: null,
  meals: null,
  meals_sent: null,
  work: '15',
});
