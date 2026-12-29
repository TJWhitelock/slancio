// Friends notifications (stage 4, approved 13 Dec) and the Feed bell, on the server. A phone can have three switches on:
// follow requests (r), kudos (k) and comments (c) on your posts. The push says only which kind it is (and, for kudos
// and comments, the post's random id): no names, no text. Never for something you did yourself; at most one of each
// kind per phone per 15 minutes. The bell lists requests waiting, and kudos and comments on your posts from the last 2
// weeks (at most 30, newest first); opening it marks them seen. Made-up people.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { _resetLimitsForTest } from '../../src/worker/api.ts';
import { fromB64u, isPushEndpoint, toB64u } from '../../src/worker/push.ts';
import { weekNow } from '../../src/worker/cards.ts';
import type { Card, Share } from '../../src/shared/social.ts';
import { call, env, setUpServerTests, sqlite, token } from '../harness.ts';

setUpServerTests();
const ALEX = 'alex@example.com',
  SAM = 'sam@example.com',
  KIM = 'kim@example.com',
  JO = 'jo@example.com';
type Who = typeof ALEX | typeof SAM | typeof KIM | typeof JO;
const jwt: Record<string, string> = {};
/** The clock at `iso` (sign-ins signed again, so they are fresh then). */
async function at(iso: string): Promise<void> {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(iso));
  for (const e of [ALEX, SAM, KIM, JO]) jwt[e] = await token({ email: e });
}
const FCM = 'https://fcm.googleapis.com/fcm/send/abc123';
const b = (x: ArrayBuffer) => new Uint8Array(x);
let ua: CryptoKeyPair, uaPub: string, auth: string;
/** What reached the push services: address, headers, and body. */
const sent: { url: string; headers: Headers; body: Uint8Array }[] = [];
let reply = 201;

beforeAll(async () => {
  for (const e of [ALEX, SAM, KIM, JO]) jwt[e] = await token({ email: e });
  const site = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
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
const TABLES = [
  'push',
  'profiles',
  'follows',
  'blocks',
  'shares',
  'cards',
  'posts',
  'kudos',
  'comments',
  'social_seen',
];
beforeEach(async () => {
  await call('/api/social', { jwt: jwt[ALEX] });
  for (const t of TABLES) sqlite.exec(`DELETE FROM ${t}`);
  sent.length = 0;
  reply = 201;
  _resetLimitsForTest();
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

/* Every answer is kept, and none may hold an email address. */
let answers: string[] = [];
afterEach(async () => {
  vi.useRealTimers();
  for (const a of answers) expect(a).not.toContain('example.com');
  answers = [];
  // Sign-ins for the real clock again.
  for (const e of [ALEX, SAM, KIM, JO]) jwt[e] = await token({ email: e });
});
async function api(who: Who, path: string, o: { method?: string; body?: unknown } = {}) {
  const r = await call(path, {
    method: o.method ?? 'GET',
    jwt: jwt[who],
    ...(o.body === undefined ? {} : { body: JSON.stringify(o.body) }),
  });
  answers.push(r.text);
  return r;
}
const j = (r: { text: string }) => JSON.parse(r.text);
const act = (who: Who, what: string, handle: string) =>
  api(who, `/api/social/${what}`, { method: 'POST', body: { handle } });
async function four(): Promise<void> {
  for (const [who, handle, name] of [
    [ALEX, 'alex_k', 'Alex'],
    [SAM, 'sam_p', 'Sam'],
    [KIM, 'kim_r', 'Kim'],
    [JO, 'jo_b', 'Jo'],
  ] as const)
    expect((await api(who, '/api/social/me', { method: 'PUT', body: { handle, name } })).status).toBe(200);
}
async function follows(a: Who, b: Who, bHandle: string, aHandle: string): Promise<void> {
  expect((await act(a, 'request', bHandle)).status).toBe(200);
  expect((await act(b, 'approve', aHandle)).status).toBe(200);
}
const ALL: Share = { workouts: true, tops: true, target: true, names: true };
const card = (week = weekNow()): Card => ({ week, workouts: { n: 1, last: { name: 'Lower A', d: week, mins: 52 } } });
/** Sam's post (a finished workout), seen by Alex and Kim, who follow Sam. */
async function samsPost(): Promise<string> {
  await four();
  await follows(ALEX, SAM, 'sam_p', 'alex_k');
  await follows(KIM, SAM, 'sam_p', 'kim_r');
  expect((await api(SAM, '/api/social/share', { method: 'PUT', body: ALL })).status).toBe(200);
  const pc = await api(SAM, '/api/social/card', { method: 'PUT', body: card() });
  expect(pc.status, pc.text).toBe(200);
  const feed = j(await api(ALEX, '/api/social/feed'));
  return feed.posts[0].pid as string;
}
/** The other fields the app sends with a phone's reminders, all off. */
const OFF = { meals: {}, work: null, paused: false, weigh: false, study: null, habits: {} };
/** A phone for `who` with these friend switches (and no reminder times). */
const ENDPOINTS: Record<string, string> = {};
async function phone(who: Who, friends: string, n = 1) {
  const endpoint = `${FCM}-${who.split('@')[0]}-${n}`;
  ENDPOINTS[`${who}${n}`] = endpoint;
  return api(who, '/api/push', {
    method: 'PUT',
    body: {
      endpoint,
      keys: { p256dh: uaPub, auth },
      tz: 'Europe/London',
      morning: null,
      evening: null,
      friends,
      ...OFF,
    },
  });
}
/** What reached each phone, decrypted. */
const got = async (): Promise<{ url: string; msg: unknown }[]> =>
  Promise.all(sent.map(async (s) => ({ url: s.url, msg: JSON.parse(await decrypt(s.body)) })));
const kudos = (who: Who, pid: string, on = true) =>
  api(who, '/api/social/kudos', { method: 'POST', body: { pid, on } });
const comment = (who: Who, pid: string, text: string) =>
  api(who, '/api/social/comment', { method: 'POST', body: { pid, text } });

describe('the friend switches on a phone', () => {
  it('are kept with the phone, with or without reminder times, and read back', async () => {
    await four();
    expect((await phone(SAM, 'rkc')).status).toBe(200);
    const r = j(await api(SAM, '/api/push/get', { method: 'POST', body: { endpoint: ENDPOINTS[`${SAM}1`] } }));
    expect(r.friends).toBe('rkc');
    expect(r.morning).toBeNull();
  });
  it('refuse anything but the three letters, once each', async () => {
    await four();
    for (const f of ['x', 'rr', 'rkcr', 5, ['r']]) expect((await phone(SAM, f as string)).status, String(f)).toBe(400);
  });
  it('all off with no reminder times is no phone at all (refused as before)', async () => {
    await four();
    expect((await phone(SAM, '')).status).toBe(400);
  });
  it('a save without the switches is refused', async () => {
    await four();
    const endpoint = `${FCM}-old`;
    expect(
      (
        await api(SAM, '/api/push', {
          method: 'PUT',
          body: {
            endpoint,
            keys: { p256dh: uaPub, auth },
            tz: 'Europe/London',
            morning: '07:30',
            evening: null,
            ...OFF,
          },
        })
      ).status,
    ).toBe(400);
  });
});

describe('what is sent, and to whom', () => {
  // Friends notifications are quiet from 22:00 to 07:00 (16 Dec): these run at midday, whatever the real clock says.
  beforeEach(async () => {
    await at('2026-12-14T12:00:00Z');
  });
  it('a follow request: "fr" to the person asked, on each phone with requests on, and nothing else in it', async () => {
    await four();
    await phone(SAM, 'r', 1);
    await phone(SAM, 'kc', 2);
    await phone(ALEX, 'rkc');
    expect((await act(ALEX, 'request', 'sam_p')).status).toBe(200);
    expect(await got()).toEqual([{ url: ENDPOINTS[`${SAM}1`], msg: { k: 'fr' } }]);
    // Asking again (already asked) sends nothing more.
    sent.length = 0;
    expect((await act(ALEX, 'request', 'sam_p')).status).toBe(200);
    expect(sent).toHaveLength(0);
  });
  // Tom, 28 Dec: kudos and comments go combined, "New on your posts" ("fp", no post id), at most one an hour per phone.
  it('kudos and a comment: one "fp" to the post’s owner, with no post id; never for your own', async () => {
    const pid = await samsPost();
    await phone(SAM, 'rkc');
    await phone(ALEX, 'rkc');
    expect((await kudos(ALEX, pid)).status).toBe(200);
    expect((await comment(ALEX, pid, 'Strong session!')).status).toBe(200);
    expect(await got()).toEqual([{ url: ENDPOINTS[`${SAM}1`], msg: { k: 'fp' } }]);
    sent.length = 0;
    // Sam's own kudos and comment on Sam's own post: nothing.
    expect((await kudos(SAM, pid)).status).toBe(200);
    expect((await comment(SAM, pid, 'Thanks!')).status).toBe(200);
    expect(sent).toHaveLength(0);
  });
  it('kudos and comments: at most one push an hour per phone, together; follow requests still come at once', async () => {
    await at('2026-12-14T09:00:00Z');
    const pid = await samsPost();
    await phone(SAM, 'rkc');
    await kudos(ALEX, pid);
    await comment(KIM, pid, 'Nice one');
    expect(sent).toHaveLength(1);
    await at('2026-12-14T09:59:00Z');
    await kudos(KIM, pid);
    await comment(ALEX, pid, 'Again');
    expect(sent).toHaveLength(1);
    // A follow request in that hour still comes at once.
    await act(JO, 'request', 'sam_p');
    expect((await got()).map((g) => g.msg)).toEqual([{ k: 'fp' }, { k: 'fr' }]);
    await at('2026-12-14T10:00:00Z');
    await comment(KIM, pid, 'Later');
    expect(sent).toHaveLength(3);
  });
  it('a phone the push service says is gone is forgotten', async () => {
    const pid = await samsPost();
    await phone(SAM, 'k');
    reply = 410;
    await kudos(ALEX, pid);
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM push WHERE user = ?').get(SAM)).toEqual({ n: 0 });
  });
});

describe('the bell', () => {
  const bell = async (who: Who) => j(await api(who, '/api/social/activity'));
  it('lists requests waiting, kudos and comments on your posts, newest first, without your own', async () => {
    await at('2026-12-14T09:00:00Z');
    const pid = await samsPost();
    await at('2026-12-14T09:01:00Z');
    await kudos(ALEX, pid);
    await at('2026-12-14T09:02:00Z');
    await comment(KIM, pid, 'Strong session!');
    await at('2026-12-14T09:03:00Z');
    await act(JO, 'request', 'sam_p');
    await kudos(SAM, pid);
    const b = await bell(SAM);
    expect(b.items.map((x: { kind: string; handle: string }) => `${x.kind}:${x.handle}`)).toEqual([
      'r:jo_b',
      'c:kim_r',
      'k:alex_k',
    ]);
    expect(b.items[1]).toMatchObject({ kind: 'c', pid, text: 'Strong session!', post: { kind: 'w' } });
    expect(b.items[2]).toMatchObject({ kind: 'k', pid, name: 'Alex' });
    expect(b.seen).toBe(0);
  });
  it('leaves out anything older than 2 weeks (a request stays until it is answered), and keeps 30 at most', async () => {
    await at('2026-12-01T09:00:00Z');
    const pid = await samsPost();
    await act(JO, 'request', 'sam_p');
    await kudos(ALEX, pid);
    await at('2026-12-16T09:00:00Z');
    expect((await bell(SAM)).items.map((x: { kind: string }) => x.kind)).toEqual(['r']);
    const add = sqlite.prepare('INSERT INTO comments (pid, author, text, created) VALUES (?, ?, ?, ?)');
    for (let i = 0; i < 40; i++) add.run(pid, KIM, `Note ${i}`, Date.now() - i * 1000);
    expect((await bell(SAM)).items).toHaveLength(30);
  });
  it('leaves out people removed or blocked', async () => {
    const pid = await samsPost();
    await kudos(ALEX, pid);
    await comment(KIM, pid, 'Nice');
    await act(SAM, 'remove', 'alex_k');
    await act(SAM, 'block', 'kim_r');
    expect((await bell(SAM)).items).toEqual([]);
  });
  it('counts what is new on Friends’ answer, and opening it marks all seen', async () => {
    await at('2026-12-14T09:00:00Z');
    const pid = await samsPost();
    await kudos(ALEX, pid);
    await act(JO, 'request', 'sam_p');
    expect(j(await api(SAM, '/api/social')).unseen).toBe(2);
    await at('2026-12-14T09:05:00Z');
    // Opened: seen up to the newest item it showed (the request, at 09:00).
    const shown = (await bell(SAM)).items[0].at as number;
    expect((await api(SAM, '/api/social/seen', { method: 'POST', body: { upTo: shown } })).status).toBe(200);
    expect(j(await api(SAM, '/api/social')).unseen).toBe(0);
    expect((await bell(SAM)).seen).toBe(Date.parse('2026-12-14T09:00:59.999Z'));
    await at('2026-12-14T09:06:00Z');
    await comment(KIM, pid, 'Go on!');
    expect(j(await api(SAM, '/api/social')).unseen).toBe(1);
  });
  it('is only for someone with a handle (the same answer as the feed’s without one)', async () => {
    const feed = (await api(ALEX, '/api/social/feed')).status;
    expect(feed).toBeGreaterThanOrEqual(400);
    expect((await api(ALEX, '/api/social/activity')).status).toBe(feed);
    expect((await api(ALEX, '/api/social/seen', { method: 'POST', body: { upTo: 0 } })).status).toBe(feed);
  });
});

describe('review r1', () => {
  // Friends notifications are quiet from 22:00 to 07:00 (16 Dec): these run at midday, whatever the real clock says.
  beforeEach(async () => {
    await at('2026-12-14T12:00:00Z');
  });
  const bell = async (who: Who) => j(await api(who, '/api/social/activity'));
  it('something that came after the bell was loaded stays new, and the mark never goes back', async () => {
    await at('2026-12-14T09:00:00Z');
    const pid = await samsPost();
    await kudos(ALEX, pid);
    const shown = (await bell(SAM)).items[0].at as number;
    // Kim comments a few minutes later, before Sam's bell tells the account it was seen.
    await at('2026-12-14T09:03:00Z');
    await comment(KIM, pid, 'Late one');
    await api(SAM, '/api/social/seen', { method: 'POST', body: { upTo: shown } });
    expect(j(await api(SAM, '/api/social')).unseen).toBe(1);
    // An older mark sent afterwards doesn't undo a newer one; a mark from the future is taken as now.
    await api(SAM, '/api/social/seen', { method: 'POST', body: { upTo: shown + 10 * 86_400_000 } });
    expect((await bell(SAM)).seen).toBe(Date.now());
    await api(SAM, '/api/social/seen', { method: 'POST', body: { upTo: 0 } });
    expect((await bell(SAM)).seen).toBe(Date.now());
    for (const bad of [-1, 'x', null])
      expect((await api(SAM, '/api/social/seen', { method: 'POST', body: { upTo: bad } })).status).toBe(400);
  });
  it('the seen mark is a change like any other: refused from another site or without the account', async () => {
    await four();
    const r1 = await call('/api/social/seen', {
      method: 'POST',
      jwt: jwt[SAM],
      body: JSON.stringify({ upTo: 0 }),
      headers: { Origin: 'https://evil.example' },
    });
    expect(r1.status).toBe(403);
    const r2 = await call('/api/social/seen', {
      method: 'POST',
      jwt: jwt[SAM],
      body: JSON.stringify({ upTo: 0 }),
      headers: { 'X-Slancio-Account': '' },
    });
    expect(r2.status).toBeGreaterThanOrEqual(400);
  });
  it('kudos taken back and given again within the 15 minutes sends nothing more', async () => {
    const pid = await samsPost();
    await phone(SAM, 'k');
    await kudos(ALEX, pid);
    await kudos(ALEX, pid, false);
    await kudos(ALEX, pid);
    expect(sent).toHaveLength(1);
  });
  it('kudos given again (not taken back first) after the hour sends nothing: only new kudos count (review r2)', async () => {
    await at('2026-12-14T09:00:00Z');
    const pid = await samsPost();
    await phone(SAM, 'k');
    await kudos(ALEX, pid);
    expect(sent).toHaveLength(1);
    await at('2026-12-14T10:20:00Z');
    await kudos(ALEX, pid);
    expect(sent).toHaveLength(1);
    // Someone new does send one, now the hour is up (Tom, 28 Dec: at most one an hour).
    await kudos(KIM, pid);
    expect(sent).toHaveLength(2);
  });
  it('a comment on a post in an area switched off since isn’t listed or counted (review r2)', async () => {
    const pid = await samsPost();
    await comment(ALEX, pid, 'Nice one');
    expect((await bell(SAM)).items).toHaveLength(1);
    expect(j(await api(SAM, '/api/social')).unseen).toBe(1);
    await api(SAM, '/api/social/share', {
      method: 'PUT',
      body: { workouts: false, tops: true, target: true, names: true },
    });
    expect((await bell(SAM)).items).toEqual([]);
    expect(j(await api(SAM, '/api/social')).unseen).toBe(0);
  });
  it('kudos on a post in an area switched off since isn’t listed (it couldn’t be opened)', async () => {
    const pid = await samsPost();
    await kudos(ALEX, pid);
    expect((await bell(SAM)).items).toHaveLength(1);
    await api(SAM, '/api/social/share', {
      method: 'PUT',
      body: { workouts: false, tops: true, target: true, names: true },
    });
    expect((await bell(SAM)).items).toEqual([]);
  });
  it('the hour’s record stays with the phone for the same person, and starts again for someone else', async () => {
    const pid = await samsPost();
    await phone(SAM, 'k');
    await kudos(ALEX, pid);
    expect(sent).toHaveLength(1);
    // Sam saves the phone again (another switch on): still within the hour.
    await phone(SAM, 'kc');
    await kudos(KIM, pid);
    expect(sent).toHaveLength(1);
    // Alex takes the phone over: nothing of Sam's goes there.
    const endpoint = ENDPOINTS[`${SAM}1`];
    await api(ALEX, '/api/push', {
      method: 'PUT',
      body: {
        endpoint,
        keys: { p256dh: uaPub, auth },
        tz: 'Europe/London',
        morning: null,
        evening: null,
        friends: 'k',
        ...OFF,
      },
    });
    expect(sqlite.prepare('SELECT user, friends_sent FROM push WHERE endpoint = ?').get(endpoint ?? '')).toEqual({
      user: ALEX,
      friends_sent: null,
    });
    await comment(KIM, pid, 'One more');
    expect(sent).toHaveLength(1);
  });
});

// Last: deleting for good changes the account's generation, which the later tests' sign-ins don't follow.
describe('erasing', () => {
  it('deleting for good takes the seen mark too', async () => {
    await four();
    await api(SAM, '/api/social/seen', { method: 'POST', body: { upTo: Date.now() } });
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM social_seen').get()).toEqual({ n: 1 });
    const tag = JSON.parse((await call('/api/docs', { jwt: jwt[SAM] })).text).user as string;
    const r = await call('/api/docs', {
      method: 'DELETE',
      jwt: jwt[SAM],
      body: '',
      headers: { 'X-Slancio-Account': tag },
    });
    expect(r.status).toBe(200);
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM social_seen').get()).toEqual({ n: 0 });
  });
});
