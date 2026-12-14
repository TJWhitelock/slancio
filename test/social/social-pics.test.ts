// Profile pictures, on the server (approved 13 Dec: anyone who can see your profile sees your picture). Your phone makes
// a small square JPEG with nothing else in it (no location or camera details); the server keeps it only if it is just
// that, and gives it to exactly the people who may see your profile: never to someone blocked either way, never while
// your profile is paused by a delete, and it goes when your profile does. Made-up people only.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from '../../src/worker/index.ts';
import { changePic, MAX_PIC_BYTES } from '../../src/worker/pics.ts';
import { purgeSocial } from '../../src/worker/socialdb.ts';
import { FMT } from '../../src/shared/model/carry.ts';
import { call, db, env, HOST, setUpServerTests, sqlite, token } from '../harness.ts';

setUpServerTests();
const ALEX = 'alex@example.com',
  SAM = 'sam@example.com',
  KIM = 'kim@example.com';
type Who = typeof ALEX | typeof SAM | typeof KIM;
const jwt: Record<string, string> = {};
beforeAll(async () => {
  for (const e of [ALEX, SAM, KIM]) jwt[e] = await token({ email: e });
});
const TABLES = ['docs', 'kept', 'gens', 'push', 'profiles', 'follows', 'blocks', 'held_handles', 'shares', 'cards'];
beforeEach(() => {
  for (const t of TABLES) sqlite.exec(`DELETE FROM ${t}`);
  sqlite.exec('DELETE FROM pics');
});
afterEach(() => vi.useRealTimers());

const seg = (marker: number, body: number[]): number[] => [
  0xff,
  marker,
  (body.length + 2) >> 8,
  (body.length + 2) & 255,
  ...body,
];
const ascii = (t: string): number[] => [...t].map((c) => c.charCodeAt(0));
/** The JFIF header a browser's canvas writes: version 1.1, no units, 1:1, and no thumbnail (0 by 0). */
const JFIF = [...ascii('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 0, 0];
/** A JPEG's structure (the server reads its markers, never decodes it): start, JFIF, a table, the frame with its size,
 *  the scan and its data, end. `extra` adds segments before the frame (to test what is refused); `app0` replaces the
 *  JFIF header's body (null: none, as some browsers write); `data` is put at the start of the picture's data. */
function jpeg(
  o: {
    w?: number;
    h?: number;
    extra?: number[][];
    size?: number;
    end?: boolean;
    sof?: number;
    app0?: number[] | null;
    data?: number[];
  } = {},
): Uint8Array {
  const w = o.w ?? 192,
    h = o.h ?? 192;
  const head = [
    0xff,
    0xd8,
    ...(o.app0 === null ? [] : seg(0xe0, o.app0 ?? JFIF)),
    ...(o.extra ?? []).flat(),
    ...seg(0xdb, [0, ...Array.from({ length: 64 }, () => 1)]),
    ...seg(o.sof ?? 0xc0, [8, h >> 8, h & 255, w >> 8, w & 255, 1, 1, 0x11, 0]),
    ...seg(0xc4, [0, ...Array.from({ length: 16 }, () => 0), 0]),
    ...seg(0xda, [1, 1, 0, 0, 63, 0]),
  ];
  const own = o.data ?? [];
  const data = [
    ...own,
    ...Array.from({ length: Math.max(0, (o.size ?? 4000) - head.length - own.length - 2) }, (_, i) => (i * 7) % 250),
  ];
  return Uint8Array.from([...head, ...data, ...(o.end === false ? [] : [0xff, 0xd9])]);
}
const b64 = (b: Uint8Array): string => Buffer.from(b).toString('base64');

async function api(
  who: Who | null,
  path: string,
  o: { method?: string; body?: unknown; headers?: Record<string, string> } = {},
) {
  return call(path, {
    method: o.method ?? 'GET',
    ...(who ? { jwt: jwt[who] } : {}),
    ...(o.body === undefined ? {} : { body: typeof o.body === 'string' ? o.body : JSON.stringify(o.body) }),
    ...(o.headers ? { headers: o.headers } : {}),
  });
}
const j = (r: { text: string }) => JSON.parse(r.text);
/** `findable` as an older app might still send it (ignored since 13 Dec). */
const setMe = (who: Who, handle: string, name: string, findable?: boolean) =>
  api(who, '/api/social/me', {
    method: 'PUT',
    body: { handle, name, ...(findable === undefined ? {} : { findable }) },
  });
const act = (who: Who, what: string, handle: string) =>
  api(who, `/api/social/${what}`, { method: 'POST', body: { handle } });
const putPic = (who: Who, img: unknown, headers?: Record<string, string>) =>
  api(who, '/api/social/pic', { method: 'PUT', body: { img }, ...(headers ? { headers } : {}) });
/** The picture as the browser gets it: status, headers and the bytes. */
async function getPic(who: Who | null, handle: string, v?: number | string) {
  const h = new Headers();
  if (who) h.set('cf-access-jwt-assertion', jwt[who] ?? '');
  const q = v === undefined ? '' : `?v=${v}`;
  const r = await worker.fetch(new Request(`${HOST}/api/social/pic/${handle}${q}`, { headers: h }), env);
  return { status: r.status, headers: r.headers, bytes: new Uint8Array(await r.arrayBuffer()) };
}
/* The data API, for deleting (as social.test.ts does it). */
const docsOf = async (who: Who) => JSON.parse((await call('/api/docs', { jwt: jwt[who] })).text);
const saveMonth = (who: Who) =>
  call('/api/docs/m-2026-11', {
    method: 'PUT',
    jwt: jwt[who],
    body: JSON.stringify({ t: Date.now(), data: { '2026-11-20': { brisk: 30 } }, base: 0, fmt: FMT }),
  });
async function del(who: Who, forever = false): Promise<void> {
  const tag = (await docsOf(who)).user as string;
  const r = await call(`/api/docs${forever ? '?forever=1' : ''}`, {
    method: 'DELETE',
    jwt: jwt[who],
    body: '',
    headers: { 'X-Slancio-Account': tag },
  });
  expect(r.status).toBe(200);
}
async function three(): Promise<void> {
  expect((await setMe(ALEX, 'alex_k', 'Alex')).status).toBe(200);
  expect((await setMe(SAM, 'sam_p', 'Sam')).status).toBe(200);
  expect((await setMe(KIM, 'kim_r', 'Kim')).status).toBe(200);
}

describe('your picture', () => {
  it('is kept as sent and given back as a JPEG nothing else can read as a page', async () => {
    await three();
    const img = jpeg();
    expect((await putPic(ALEX, b64(img))).status).toBe(200);
    const r = await getPic(ALEX, 'alex_k');
    expect(r.status).toBe(200);
    expect(r.bytes).toEqual(img);
    expect(r.headers.get('Content-Type')).toBe('image/jpeg');
    expect(r.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(r.headers.get('Content-Security-Policy')).toMatch(/^default-src 'none'/);
    expect(r.headers.get('Cache-Control')).toBe('private, max-age=300');
  });
  it('shows in every list as a version number, so the app knows there is one (a new one each time)', async () => {
    await three();
    await putPic(SAM, b64(jpeg()));
    expect((await act(ALEX, 'request', 'sam_p')).status).toBe(200);
    const mineSam = j(await api(SAM, '/api/social'));
    expect(typeof mineSam.me.pic).toBe('number');
    expect(mineSam.requests[0]).not.toHaveProperty('pic');
    const alex = j(await api(ALEX, '/api/social'));
    expect(alex.me).not.toHaveProperty('pic');
    expect(j(await api(ALEX, '/api/social/search?q=sam')).results[0].pic).toBe(mineSam.me.pic);
    expect(j(await api(ALEX, '/api/social/p/sam_p')).profile.pic).toBe(mineSam.me.pic);
    await act(SAM, 'approve', 'alex_k');
    expect(j(await api(ALEX, '/api/social')).following[0].pic).toBe(mineSam.me.pic);
    expect(j(await api(SAM, '/api/social')).followers[0]).not.toHaveProperty('pic');
    // A new picture: a new number. It is random, so it doesn't tell anyone when the picture was set.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 5000);
    await putPic(SAM, b64(jpeg({ size: 4100 })));
    const now = j(await api(SAM, '/api/social')).me.pic;
    expect(Number.isSafeInteger(now) && now > 0).toBe(true);
    expect(now).not.toBe(mineSam.me.pic);
    expect(Math.abs(now - Date.now())).toBeGreaterThan(86_400_000);
  });
  it('an address with an old version is not found, so a list loaded earlier never shows someone else’s face', async () => {
    await three();
    await putPic(ALEX, b64(jpeg()));
    const v = j(await api(ALEX, '/api/social')).me.pic as number;
    expect((await getPic(SAM, 'alex_k', v)).status).toBe(200);
    expect((await getPic(SAM, 'alex_k', v + 1)).status).toBe(404);
    expect((await getPic(SAM, 'alex_k', 'x')).status).toBe(404);
    expect((await getPic(SAM, 'alex_k')).status).toBe(200);
  });
  it('can be taken away', async () => {
    await three();
    await putPic(ALEX, b64(jpeg()));
    expect((await api(ALEX, '/api/social/pic', { method: 'DELETE', body: {} })).status).toBe(200);
    expect((await getPic(ALEX, 'alex_k')).status).toBe(404);
    expect(j(await api(ALEX, '/api/social')).me).not.toHaveProperty('pic');
  });
  it('stays with you when you change your handle', async () => {
    await three();
    await putPic(ALEX, b64(jpeg()));
    expect((await setMe(ALEX, 'alex_new', 'Alex')).status).toBe(200);
    expect((await getPic(SAM, 'alex_new')).status).toBe(200);
    expect((await getPic(SAM, 'alex_k')).status).toBe(404);
  });
});

describe('only a small square JPEG with nothing in it but the picture', () => {
  it('refuses anything else', async () => {
    await three();
    const exif = seg(0xe1, [0x45, 0x78, 0x69, 0x66, 0, 0, 1, 2, 3, 4]),
      comment = seg(0xfe, [0x68, 0x69]),
      xmp = seg(0xe2, [1, 2, 3]);
    const bad: [string, unknown][] = [
      ['not text', 42],
      ['not base64', '%%%'],
      ['a PNG', b64(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, ...jpeg().slice(8)]))],
      ['no end', b64(jpeg({ end: false }))],
      ['location or camera details (EXIF)', b64(jpeg({ extra: [exif] }))],
      ['other metadata', b64(jpeg({ extra: [xmp] }))],
      ['a comment', b64(jpeg({ extra: [comment] }))],
      ['not square', b64(jpeg({ w: 192, h: 160 }))],
      ['too small', b64(jpeg({ w: 64, h: 64 }))],
      ['too large', b64(jpeg({ w: 512, h: 512 }))],
      ['a kind of JPEG phones don’t make', b64(jpeg({ sof: 0xc3 }))],
      ['too many bytes', b64(jpeg({ size: MAX_PIC_BYTES + 1 }))],
      ['too few bytes', b64(jpeg({ size: 200 }))],
    ];
    for (const [why, img] of bad) expect((await putPic(ALEX, img)).status, why).toBe(400);
    expect((await getPic(ALEX, 'alex_k')).status).toBe(404);
    // Base64 either way round is fine.
    expect((await putPic(ALEX, Buffer.from(jpeg()).toString('base64url'))).status).toBe(200);
  });
  it('only what a browser’s canvas makes: one JFIF header with no thumbnail, one frame, nothing hidden', async () => {
    await three();
    const exif = [0xff, 0xd8, ...seg(0xe1, ascii('Exif\0\0GPS')), 0xff, 0xd9];
    const html = ascii('<html><script>alert(1)</script></html>');
    const plain = jpeg();
    const bad: [string, Uint8Array][] = [
      ['a header that isn’t JFIF, carrying text', jpeg({ app0: ascii('GPS 51.7N 0.4E taken 09:14 on a phone') })],
      [
        'a JFIF header with a thumbnail',
        jpeg({ app0: [...ascii('JFIF\0'), 1, 2, 0, 0, 1, 0, 1, 2, 2, ...Array(12).fill(128)] }),
      ],
      ['a JFXX header holding another JPEG', jpeg({ app0: [...ascii('JFXX\0'), 0x10, ...exif] })],
      ['a second header', jpeg({ extra: [seg(0xe0, JFIF)] })],
      ['many headers', jpeg({ extra: Array.from({ length: 50 }, () => seg(0xe0, ascii('x'.repeat(200)))) })],
      ['text in the restart interval', jpeg({ extra: [seg(0xdd, ascii('any text at all'))] })],
      ['two frames', jpeg({ extra: [seg(0xc0, [8, 0, 255, 0, 255, 1, 1, 0x11, 0])] })],
      ['an end, then a page, then an end', Uint8Array.from([...plain.slice(0, -2), 0xff, 0xd9, ...html, 0xff, 0xd9])],
      ['another JPEG inside the picture’s data', jpeg({ data: exif })],
      ['a comment inside the picture’s data', jpeg({ data: [0xff, 0xfe, 0, 4, 0x68, 0x69] })],
      ['a second start', Uint8Array.from([0xff, 0xd8, 0xff, 0xd8, ...plain.slice(2)])],
    ];
    for (const [why, img] of bad) expect((await putPic(ALEX, b64(img))).status, why).toBe(400);
    expect((await getPic(ALEX, 'alex_k')).status).toBe(404);
    // What browsers write is kept: no JFIF header at all; a restart interval, with its markers in the data; a 0xFF in
    // the data (written FF 00); fill bytes before a marker.
    const good: [string, Uint8Array][] = [
      ['no JFIF header', jpeg({ app0: null })],
      ['restarts', jpeg({ extra: [seg(0xdd, [0, 8])], data: [1, 2, 0xff, 0xd0, 3, 0xff, 0xd7, 4] })],
      ['a 0xFF in the data', jpeg({ data: [0xff, 0, 9, 0xff, 0, 0xff, 0xff, 0] })],
      ['fill bytes', Uint8Array.from([0xff, 0xd8, 0xff, 0xff, ...plain.slice(2)])],
    ];
    for (const [why, img] of good) expect((await putPic(ALEX, b64(img))).status, why).toBe(200);
  });
  it('only from this site, for the account signed in, with a profile shown', async () => {
    expect((await putPic(ALEX, b64(jpeg()))).status).toBe(409);
    await three();
    expect((await putPic(ALEX, b64(jpeg()), { Origin: 'https://evil.example' })).status).toBe(403);
    expect((await putPic(ALEX, b64(jpeg()), { 'X-Slancio-Account': SAM })).status).toBe(403);
    expect((await api(null, '/api/social/pic', { method: 'PUT', body: { img: b64(jpeg()) } })).status).toBe(403);
    expect((await getPic(null, 'alex_k')).status).toBe(403);
  });
});

describe('who sees it: whoever may see your profile', () => {
  it('anyone who can find you, even without following; not someone blocked, either way', async () => {
    await three();
    await putPic(ALEX, b64(jpeg()));
    expect((await getPic(SAM, 'alex_k')).status).toBe(200);
    expect((await act(ALEX, 'block', 'sam_p')).status).toBe(200);
    expect((await getPic(SAM, 'alex_k')).status).toBe(404);
    await act(ALEX, 'unblock', 'sam_p');
    expect((await act(SAM, 'block', 'alex_k')).status).toBe(200);
    expect((await getPic(SAM, 'alex_k')).status).toBe(404);
    expect((await getPic(KIM, 'alex_k')).status).toBe(200);
  });
  it('anyone shown can be seen (everyone can be found since 13 Dec), even after an older app asked to hide', async () => {
    await three();
    await setMe(ALEX, 'alex_k', 'Alex', false);
    await putPic(ALEX, b64(jpeg()));
    expect((await getPic(KIM, 'alex_k')).status).toBe(200);
  });
  it('a handle nobody has, and a paused profile, are the same "not found"', async () => {
    await three();
    await putPic(ALEX, b64(jpeg()));
    expect((await getPic(SAM, 'nobody_here')).status).toBe(404);
    expect((await getPic(SAM, 'Not A Handle')).status).toBe(400);
    sqlite.prepare('UPDATE profiles SET until = ? WHERE user = ?').run(Date.now() + 86_400_000, ALEX);
    expect((await getPic(SAM, 'alex_k')).status).toBe(404);
    expect((await getPic(ALEX, 'alex_k')).status).toBe(404);
    sqlite.prepare('UPDATE profiles SET until = NULL WHERE user = ?').run(ALEX);
    expect((await getPic(SAM, 'alex_k')).status).toBe(200);
  });
  it('goes when your profile goes: deleted for good, or the kept copy running out', async () => {
    await three();
    await putPic(ALEX, b64(jpeg()));
    await putPic(SAM, b64(jpeg()));
    const users = () => (sqlite.prepare('SELECT user FROM pics').all() as { user: string }[]).map((x) => x.user);
    // A delete with a kept copy: hidden (not shown, above), and still there for a Restore.
    await saveMonth(ALEX);
    await del(ALEX);
    expect(users()).toContain(ALEX);
    expect((await getPic(SAM, 'alex_k')).status).toBe(404);
    // For good: gone.
    await del(ALEX, true);
    expect(users()).not.toContain(ALEX);
    // The kept copy running out (the 15-minute run): gone too.
    await saveMonth(SAM);
    await del(SAM);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 8 * 86_400_000);
    await purgeSocial(db, Date.now());
    expect(users()).toEqual([]);
  });
  it('a delete that keeps data hides it until Restore; Delete for good now, or nothing kept, removes it', async () => {
    await three();
    const users = () => (sqlite.prepare('SELECT user FROM pics').all() as { user: string }[]).map((x) => x.user);
    const kept = async (who: Who, path: string, method: string) => {
      const tag = (await docsOf(who)).user as string;
      return (await call(path, { method, jwt: jwt[who], body: '', headers: { 'X-Slancio-Account': tag } })).status;
    };
    await putPic(ALEX, b64(jpeg()));
    await saveMonth(ALEX);
    await del(ALEX);
    expect((await getPic(SAM, 'alex_k')).status).toBe(404);
    expect((await putPic(ALEX, b64(jpeg()))).status).toBe(409);
    expect(await kept(ALEX, '/api/kept/restore', 'POST')).toBe(200);
    expect((await getPic(SAM, 'alex_k')).status).toBe(200);
    await del(ALEX);
    expect(await kept(ALEX, '/api/kept', 'DELETE')).toBe(200);
    expect(users()).not.toContain(ALEX);
    // Nothing kept: the profile and its picture go at once.
    await putPic(SAM, b64(jpeg()));
    await del(SAM);
    expect(users()).not.toContain(SAM);
  });
  it('a handle let go and taken by someone else shows their picture, never the old one', async () => {
    await three();
    const a = jpeg({ size: 4000 }),
      k = jpeg({ size: 4100 });
    await putPic(ALEX, b64(a));
    await setMe(ALEX, 'alex_2', 'Alex');
    expect((await getPic(SAM, 'alex_k')).status).toBe(404);
    await setMe(ALEX, 'alex_3', 'Alex'); // one hold each: alex_k is let go
    expect((await setMe(KIM, 'alex_k', 'Kim')).status).toBe(200);
    expect((await getPic(SAM, 'alex_k')).status).toBe(404);
    await putPic(KIM, b64(k));
    expect((await getPic(SAM, 'alex_k')).bytes).toEqual(k);
    expect((await getPic(SAM, 'alex_3')).bytes).toEqual(a);
  });
  it('every “not found” is the same answer: nobody, blocked, or no picture', async () => {
    await three();
    const raw = async (who: Who, handle: string) => {
      const h = new Headers({ 'cf-access-jwt-assertion': jwt[who] as string });
      const r = await worker.fetch(new Request(`${HOST}/api/social/pic/${handle}`, { headers: h }), env);
      return [r.status, await r.text()];
    };
    await putPic(ALEX, b64(jpeg()));
    const nobody = await raw(SAM, 'nobody_zz');
    expect(nobody[0]).toBe(404);
    expect(await raw(ALEX, 'sam_p')).toEqual(nobody);
    await act(ALEX, 'block', 'sam_p');
    expect(await raw(SAM, 'alex_k')).toEqual(nobody);
  });
  it('a picture sent as the profile is hidden is not kept, and the phone is told', async () => {
    await three();
    sqlite.prepare('UPDATE profiles SET until = ? WHERE user = ?').run(Date.now() + 86_400_000, ALEX);
    // As if the profile was found shown just before a delete hid it.
    const req = new Request(`${HOST}/api/social/pic`, {
      method: 'PUT',
      headers: { Origin: HOST, 'X-Slancio-Account': ALEX, 'Content-Type': 'application/json' },
      body: JSON.stringify({ img: b64(jpeg()) }),
    });
    const r = await changePic(req, db, new URL(`${HOST}/api/social/pic`), ALEX, async () => true);
    expect(r.res.status).toBe(409);
    expect(sqlite.prepare('SELECT 1 FROM pics WHERE user = ?').get(ALEX)).toBeUndefined();
  });
  it('a look-up of a handle with no picture to show uses the search budget, as a profile look-up does', async () => {
    await three();
    let hit = 0;
    for (let i = 0; i < 40; i++) if ((await getPic(SAM, `guess_${i}`)).status === 429) hit++;
    expect(hit).toBeGreaterThan(0);
    expect((await api(SAM, '/api/social/search?q=kim')).status).toBe(429);
  });
  it('signing out or deleting clears pictures from this browser’s cache at once (review leftovers, 13 Dec)', async () => {
    await three();
    const tag = (await docsOf(ALEX)).user as string;
    const raw = await worker.fetch(
      new Request(`${HOST}/api/forget`, {
        method: 'POST',
        headers: { 'cf-access-jwt-assertion': jwt[ALEX] as string, Origin: HOST, 'X-Slancio-Account': tag },
      }),
      env,
    );
    expect(raw.status).toBe(200);
    expect(raw.headers.get('Clear-Site-Data')).toBe('"cache"');
    // From another site: refused, and nothing cleared.
    const other = await worker.fetch(
      new Request(`${HOST}/api/forget`, {
        method: 'POST',
        headers: {
          'cf-access-jwt-assertion': jwt[ALEX] as string,
          Origin: 'https://evil.example',
          'X-Slancio-Account': tag,
        },
      }),
      env,
    );
    expect(other.status).toBe(403);
    expect(other.headers.get('Clear-Site-Data')).toBeNull();
    // Delete all my data's own answer doesn't.
    await saveMonth(ALEX);
    const d = await worker.fetch(
      new Request(`${HOST}/api/docs`, {
        method: 'DELETE',
        headers: {
          'cf-access-jwt-assertion': jwt[ALEX] as string,
          Origin: HOST,
          'X-Slancio-Account': (await docsOf(ALEX)).user,
        },
      }),
      env,
    );
    expect(d.status).toBe(200);
    // Not on the delete's own answer (hotfix, 14 Dec): Chrome can hold an answer until the cache is cleared, which
    // left "Deleting…" up for minutes on a phone. The app asks /api/forget for it afterwards, apart.
    expect(d.headers.get('Clear-Site-Data')).toBeNull();
    // The app then asks /api/forget with the account's new name from that answer: it clears the cache.
    const after = await worker.fetch(
      new Request(`${HOST}/api/forget`, {
        method: 'POST',
        headers: {
          'cf-access-jwt-assertion': jwt[ALEX] as string,
          Origin: HOST,
          'X-Slancio-Account': (JSON.parse(await d.text()) as { user: string }).user,
        },
      }),
      env,
    );
    expect(after.status).toBe(200);
    expect(after.headers.get('Clear-Site-Data')).toBe('"cache"');
  });
  it('has a budget of its own, roomy enough for a long list', async () => {
    await three();
    await putPic(ALEX, b64(jpeg()));
    let last = 0;
    for (let i = 0; i < 301; i++) last = (await getPic(SAM, 'alex_k')).status;
    expect(last).toBe(429);
    // Other reads are not used up by it.
    expect((await api(SAM, '/api/social')).status).toBe(200);
  });
});
