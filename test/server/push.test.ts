// Reminders: where pushes may go, when they are due, that they are signed and encrypted correctly, and that each
// person can only see and change their own phones.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import worker from '../../src/worker/index.ts';
import {
  _resetPushTableForTest,
  due,
  encrypt,
  fromB64u,
  isPushEndpoint,
  localNow,
  runReminders,
  type Sub,
  toB64u,
  vapidAuth,
  vapidReady,
} from '../../src/worker/push.ts';
import { MAX_PHONES } from '../../src/worker/pushapi.ts';
import { call, db, env, sqlite, setUpServerTests, token } from '../harness.ts';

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
  it('goes from its time until an hour later, and not before', () => {
    expect(due(s(), at('2026-12-08T07:29:00Z'))).toEqual([]);
    expect(due(s(), at('2026-12-08T07:30:00Z'))).toEqual(['m']);
    expect(due(s(), at('2026-12-08T08:29:00Z'))).toEqual(['m']);
    expect(due(s(), at('2026-12-08T08:30:00Z'))).toEqual([]);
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
    expect(due(m(), at('2026-12-08T19:59:00Z'))).toEqual(['d']);
    expect(due(m(), at('2026-12-08T20:00:00Z'))).toEqual([]);
    expect(due(m({ meals_sent: JSON.stringify({ lunch: '2026-12-08' }) }), at('2026-12-08T12:45:00Z'))).toEqual([]);
    expect(due(m({ meals_sent: JSON.stringify({ lunch: '2026-12-07' }) }), at('2026-12-08T12:45:00Z'))).toEqual(['l']);
    // With the morning one at the same time; and junk in the stored copy sends nothing rather than failing.
    expect(due(m({ morning: '08:00' }), at('2026-12-08T08:05:00Z'))).toEqual(['m', 'b']);
    for (const junk of ['{', '[]', '"x"', JSON.stringify({ lunch: '25:00', brunch: '11:00' })])
      expect(due(m({ meals: junk }), at('2026-12-08T12:45:00Z')), junk).toEqual([]);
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

const sub = (o: Record<string, unknown> = {}) =>
  JSON.stringify({
    endpoint: FCM,
    keys: { p256dh: uaPub, auth },
    tz: 'Europe/London',
    morning: '07:30',
    evening: null,
    ...o,
  });

describe('the reminders API', () => {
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
    expect((await call('/api/push', { method: 'PUT', jwt: alex, body: 'x'.repeat(3000) })).status).toBe(413);
  });
  it('saves a phone and reads it back, for its own person only', async () => {
    expect((await call('/api/push', { method: 'PUT', jwt: alex, body: sub({ evening: '21:00' }) })).status).toBe(200);
    const get = (jwt: string) =>
      call('/api/push/get', { method: 'POST', jwt, body: JSON.stringify({ endpoint: FCM }) });
    expect(JSON.parse((await get(alex)).text)).toEqual({ morning: '07:30', evening: '21:00', meals: {}, friends: '' });
    expect(JSON.parse((await get(sam)).text)).toEqual({ sub: null });
    // Someone else can't delete it, or send to it.
    await call('/api/push', { method: 'DELETE', jwt: sam, body: JSON.stringify({ endpoint: FCM }) });
    expect(
      (await call('/api/push/test', { method: 'POST', jwt: sam, body: JSON.stringify({ endpoint: FCM }) })).status,
    ).toBe(404);
    expect(JSON.parse((await get(alex)).text)).toEqual({ morning: '07:30', evening: '21:00', meals: {}, friends: '' });
    // Its own person can.
    await call('/api/push', { method: 'DELETE', jwt: alex, body: JSON.stringify({ endpoint: FCM }) });
    expect(JSON.parse((await get(alex)).text)).toEqual({ sub: null });
  });
  it('saves meal reminders alone or with the others, and reads them back', async () => {
    const get = () => call('/api/push/get', { method: 'POST', jwt: alex, body: JSON.stringify({ endpoint: FCM }) });
    const meals = { lunch: '12:30', dinner: '19:00' };
    expect((await call('/api/push', { method: 'PUT', jwt: alex, body: sub({ morning: null, meals }) })).status).toBe(
      200,
    );
    expect(JSON.parse((await get()).text)).toEqual({ morning: null, evening: null, meals, friends: '' });
    // An older app's save (no meals) keeps working, and clears them.
    expect((await call('/api/push', { method: 'PUT', jwt: alex, body: sub() })).status).toBe(200);
    expect(JSON.parse((await get()).text)).toEqual({ morning: '07:30', evening: null, meals: {}, friends: '' });
  });
  it('hands a phone over to whoever signs in on it next', async () => {
    await call('/api/push', { method: 'PUT', jwt: alex, body: sub() });
    sqlite.exec(`UPDATE push SET m_sent = '2026-12-08'`);
    await call('/api/push', { method: 'PUT', jwt: sam, body: sub() });
    expect(sqlite.prepare('SELECT user, m_sent FROM push').all()).toEqual([{ user: 'sam@example.com', m_sent: null }]);
    // The first person no longer has it: no test, and their delete doesn't touch it.
    const ep = JSON.stringify({ endpoint: FCM });
    expect((await call('/api/push/test', { method: 'POST', jwt: alex, body: ep })).status).toBe(404);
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
  it('sends a test, encrypted and signed, and forgets a phone that has gone', async () => {
    await call('/api/push', { method: 'PUT', jwt: alex, body: sub() });
    const test = () => call('/api/push/test', { method: 'POST', jwt: alex, body: JSON.stringify({ endpoint: FCM }) });
    expect((await test()).status).toBe(200);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.url).toBe(FCM);
    expect(sent[0]?.headers.get('content-encoding')).toBe('aes128gcm');
    expect(sent[0]?.headers.get('authorization')).toMatch(/^vapid t=.+, k=/);
    expect(sent[0]?.headers.get('ttl')).toBe('3600');
    expect(sent[0]?.headers.get('urgency')).toBe('normal');
    expect(await decrypt(sent[0]?.body ?? new Uint8Array())).toBe('{"k":"t"}');
    reply = 410;
    expect((await test()).status).toBe(410);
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
  it('a phone made before meal reminders (no meal columns) is brought up to date', async () => {
    sqlite.exec('DROP TABLE push');
    sqlite.exec(
      'CREATE TABLE push (endpoint TEXT PRIMARY KEY, user TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL, tz TEXT NOT NULL, morning TEXT, evening TEXT, m_sent TEXT, e_sent TEXT, t INTEGER NOT NULL)',
    );
    _resetPushTableForTest();
    await add({ morning: null, meals: { lunch: '12:30' } });
    expect((await runReminders({ ...env, DB: db }, new Date('2026-12-08T12:40:00Z'))).sent).toBe(1);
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
