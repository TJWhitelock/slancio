// Shopping lists (31 Dec) on the server: every route, who may use it, the merge, the limits, blocks, Delete all my
// data, the bell's invites and the opt-in push. A list is its members' only: anyone else gets "not found". A list is
// shared by @handle only with someone you follow or who follows you (approved). Made-up people and items only.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { _resetLimitsForTest } from '../../src/worker/api.ts';
import { purgeLists } from '../../src/worker/listsdb.ts';
import { _resetSchemaCheckForTest } from '../../src/worker/schemacheck.ts';
import { _resetSocialTablesForTest } from '../../src/worker/socialdb.ts';
import { _resetListNamesForTest } from '../../src/worker/lists.ts';
import { fromB64u, isPushEndpoint, toB64u } from '../../src/worker/push.ts';
import { MAX_ITEMS, MAX_LISTS, MAX_MEMBERS } from '../../src/shared/lists.ts';
import { call, db, env, setUpServerTests, sqlite, token } from '../harness.ts';

setUpServerTests();
const ALEX = 'alex@example.com',
  SAM = 'sam@example.com',
  KIM = 'kim@example.com',
  JO = 'jo@example.com';
type Who = typeof ALEX | typeof SAM | typeof KIM | typeof JO;
const jwt: Record<string, string> = {};
const FCM = 'https://fcm.googleapis.com/fcm/send/lst';
const b8 = (x: ArrayBuffer) => new Uint8Array(x);
let ua: CryptoKeyPair, uaPub: string, auth: string;
const sent: { url: string; body: Uint8Array }[] = [];

beforeAll(async () => {
  for (const e of [ALEX, SAM, KIM, JO]) jwt[e] = await token({ email: e });
  const site = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey('jwk', site.privateKey);
  env.VAPID_PUBLIC = toB64u(b8(await crypto.subtle.exportKey('raw', site.publicKey)));
  env.VAPID_PRIVATE = jwk.d;
  env.VAPID_SUBJECT = 'https://slancio.example.workers.dev';
  ua = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
  uaPub = toB64u(b8(await crypto.subtle.exportKey('raw', ua.publicKey)));
  auth = toB64u(crypto.getRandomValues(new Uint8Array(16)));
  const before = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL | Request, o?: RequestInit) => {
    const url = String(u);
    if (isPushEndpoint(url)) {
      sent.push({ url, body: new Uint8Array(o?.body as ArrayBuffer) });
      return new Response(null, { status: 201 });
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
  'remind',
  'profiles',
  'follows',
  'blocks',
  'lists',
  'list_members',
  'list_items',
  'social_seen',
];
beforeEach(async () => {
  await call('/api/social', { jwt: jwt[ALEX] });
  for (const t of TABLES) sqlite.exec(`DELETE FROM ${t}`);
  sent.length = 0;
  _resetLimitsForTest();
});
let answers: string[] = [];
afterEach(async () => {
  vi.useRealTimers();
  for (const a of answers) expect(a).not.toContain('example.com');
  answers = [];
  for (const e of [ALEX, SAM, KIM, JO]) jwt[e] = await token({ email: e });
});

type Bytes = Uint8Array<ArrayBuffer>;
const bytes = (x: Uint8Array): Bytes => new Uint8Array(x);
async function decrypt(raw: Uint8Array): Promise<string> {
  const msg = bytes(raw);
  const salt = msg.slice(0, 16),
    idlen = msg[20] ?? 0,
    asPub = msg.slice(21, 21 + idlen),
    ct = msg.slice(21 + idlen);
  const hk = async (s: Bytes, ikm: Bytes, info: Bytes, n: number) =>
    b8(
      await crypto.subtle.deriveBits(
        { name: 'HKDF', hash: 'SHA-256', salt: s, info },
        await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']),
        n * 8,
      ),
    );
  const theirs = await crypto.subtle.importKey('raw', asPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = b8(await crypto.subtle.deriveBits({ name: 'ECDH', public: theirs }, ua.privateKey, 256));
  const e = (t: string) => bytes(new TextEncoder().encode(t));
  const info = new Uint8Array([...e('WebPush: info\0'), ...fromB64u(uaPub), ...asPub]);
  const ikm = await hk(fromB64u(auth), shared, info, 32);
  const cek = await hk(salt, ikm, e('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hk(salt, ikm, e('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
  const plain = b8(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, ct));
  return new TextDecoder().decode(plain.slice(0, -1));
}

async function api(who: Who, path: string, o: { method?: string; body?: unknown } = {}) {
  const r = await call(path, {
    method: o.method ?? 'GET',
    jwt: jwt[who],
    // A DELETE goes with the headers the app sends (an empty body brings them in the harness).
    ...(o.body === undefined ? (o.method === 'DELETE' ? { body: '' } : {}) : { body: JSON.stringify(o.body) }),
  });
  answers.push(r.text);
  return {
    status: r.status,
    text: r.text,
    json: (() => {
      try {
        return JSON.parse(r.text);
      } catch {
        return null;
      }
    })(),
  };
}
const post = (who: Who, path: string, body: unknown = {}) => api(who, path, { method: 'POST', body });
async function profiles(): Promise<void> {
  for (const [who, handle, name] of [
    [ALEX, 'alex_l', 'Alex'],
    [SAM, 'sam_l', 'Sam'],
    [KIM, 'kim_l', 'Kim'],
    [JO, 'jo_l', 'Jo'],
  ] as const)
    expect((await api(who, '/api/social/me', { method: 'PUT', body: { handle, name } })).status).toBe(200);
}
/** a asks to follow b; approved unless `pending`. */
async function follow(a: Who, aH: string, bH: string, b: Who, pending = false): Promise<void> {
  expect((await post(a, '/api/social/request', { handle: bH })).status).toBe(200);
  if (!pending) expect((await post(b, '/api/social/approve', { handle: aH })).status).toBe(200);
}
async function newList(who: Who, name = 'Weekly shop'): Promise<string> {
  const r = await post(who, '/api/lists', { name });
  expect(r.status, r.text).toBe(200);
  return r.json.id as string;
}
let n = 0;
const iid = (): string => `itm${String(++n).padStart(13, '0')}`;
const ops = (who: Who, list: string, o: unknown[], batch = iid()) =>
  post(who, `/api/lists/${list}/ops`, { batch, ops: o });
/** Alex's list shared with Sam (Sam follows Alex), Sam a member. */
async function shared(): Promise<string> {
  await profiles();
  await follow(SAM, 'sam_l', 'alex_l', ALEX);
  const id = await newList(ALEX);
  expect((await post(ALEX, `/api/lists/${id}/invite`, { handle: 'sam_l' })).status).toBe(200);
  expect((await post(SAM, `/api/lists/${id}/accept`)).status).toBe(200);
  return id;
}
const items = async (who: Who, id: string, since?: number) =>
  (await api(who, `/api/lists/${id}${since === undefined ? '' : `?since=${since}`}`)).json;

describe('the tables', () => {
  it('a database without them is served (the schema check never refuses for them), and they are made', async () => {
    sqlite.exec('DROP TABLE list_items; DROP TABLE list_members; DROP TABLE lists');
    _resetSchemaCheckForTest();
    _resetSocialTablesForTest();
    expect((await api(ALEX, '/api/lists')).status).toBe(200);
    expect((await api(ALEX, '/api/social')).status).toBe(200);
    expect(sqlite.prepare("SELECT COUNT(*) AS c FROM sqlite_master WHERE name LIKE 'list%'").get()).toEqual({ c: 7 });
    // One list, not sections (31 Dec): no aisle kept.
    expect(
      sqlite
        .prepare("SELECT name FROM pragma_table_info('list_items')")
        .all()
        .map((r) => (r as { name: string }).name),
    ).not.toContain('aisle');
  });
});

describe('lists of your own', () => {
  it('are made, named, listed and private, with no handle needed', async () => {
    const id = await newList(ALEX, '  Weekly   shop ');
    expect(id).toMatch(/^[0-9a-f]{16}$/);
    const mine = (await api(ALEX, '/api/lists')).json;
    expect(mine.lists).toEqual([{ id, name: 'Weekly shop', mine: true, members: [] }]);
    expect(mine.invites).toEqual([]);
    expect((await api(SAM, '/api/lists')).json.lists).toEqual([]);
  });
  it('refuse a bad name, and a 21st list', async () => {
    for (const name of ['', '   ', 'x'.repeat(41), 5])
      expect((await post(ALEX, '/api/lists', { name })).status).toBe(400);
    for (let i = 0; i < MAX_LISTS; i++) await newList(ALEX, `L${i}`);
    expect((await post(ALEX, '/api/lists', { name: 'One more' })).status).toBe(409);
  });
  it('rename and delete', async () => {
    const id = await newList(ALEX);
    expect((await api(ALEX, `/api/lists/${id}`, { method: 'PATCH', body: { name: 'Big shop' } })).status).toBe(200);
    expect((await items(ALEX, id)).list.name).toBe('Big shop');
    expect((await api(ALEX, `/api/lists/${id}`, { method: 'DELETE' })).status).toBe(200);
    expect((await api(ALEX, `/api/lists/${id}`)).status).toBe(404);
    expect(sqlite.prepare('SELECT COUNT(*) AS c FROM list_members').get()).toEqual({ c: 0 });
  });
  it('are only changed from this site, for this account, as JSON', async () => {
    const id = await newList(ALEX);
    const bad: Record<string, string>[] = [
      { Origin: 'https://evil.example' },
      { 'X-Slancio-Account': 'sam@example.com' },
      { 'X-Slancio-Account': '' },
      { 'Content-Type': 'text/plain' },
    ];
    for (const headers of bad) {
      const r = await call(`/api/lists/${id}/ops`, {
        method: 'POST',
        jwt: jwt[ALEX],
        headers,
        body: JSON.stringify({ batch: iid(), ops: [{ k: 'add', id: iid(), text: 'Eggs' }] }),
      });
      expect(r.status, JSON.stringify(headers)).toBeGreaterThanOrEqual(400);
    }
    expect((await items(ALEX, id)).items).toEqual([]);
  });
});

describe('only members', () => {
  it('a non-member gets 404 on every route, and an unknown list the same', async () => {
    const id = await newList(ALEX);
    const ghost = '0123456789abcdef';
    for (const l of [id, ghost]) {
      expect((await api(SAM, `/api/lists/${l}`)).status).toBe(404);
      expect((await api(SAM, `/api/lists/${l}`, { method: 'PATCH', body: { name: 'Mine' } })).status).toBe(404);
      expect((await api(SAM, `/api/lists/${l}`, { method: 'DELETE' })).status).toBe(404);
      expect((await ops(SAM, l, [{ k: 'add', id: iid(), text: 'Eggs' }])).status).toBe(404);
      for (const what of ['invite', 'accept', 'decline', 'leave', 'remove'])
        expect((await post(SAM, `/api/lists/${l}/${what}`, { handle: 'alex_l' })).status, what).toBe(404);
    }
    expect((await api(SAM, '/api/lists/not-an-id')).status).toBe(404);
    expect((await items(ALEX, id)).list.name).toBe('Weekly shop');
  });
  it('an invite alone does not open the list', async () => {
    await profiles();
    await follow(SAM, 'sam_l', 'alex_l', ALEX);
    const id = await newList(ALEX);
    await post(ALEX, `/api/lists/${id}/invite`, { handle: 'sam_l' });
    expect((await api(SAM, `/api/lists/${id}`)).status).toBe(404);
    expect((await ops(SAM, id, [{ k: 'add', id: iid(), text: 'Eggs' }])).status).toBe(404);
  });
});

describe('sharing', () => {
  it('only with an approved follow, either way; anyone else is the same "not found"', async () => {
    await profiles();
    await follow(SAM, 'sam_l', 'alex_l', ALEX); // Sam follows Alex
    await follow(ALEX, 'alex_l', 'jo_l', JO); // Alex follows Jo
    await follow(KIM, 'kim_l', 'alex_l', ALEX, true); // Kim only asked
    const id = await newList(ALEX);
    expect((await post(ALEX, `/api/lists/${id}/invite`, { handle: 'sam_l' })).status).toBe(200);
    expect((await post(ALEX, `/api/lists/${id}/invite`, { handle: 'jo_l' })).status).toBe(200);
    for (const h of ['kim_l', 'nobody_x', 'alex_l']) {
      const r = await post(ALEX, `/api/lists/${id}/invite`, { handle: h });
      expect(r.status, h).toBe(404);
    }
    expect((await post(ALEX, `/api/lists/${id}/invite`, { handle: 'Not a handle' })).status).toBe(400);
  });
  it('the invite is in the bell, and accepting makes a member; declining leaves nothing', async () => {
    await profiles();
    await follow(SAM, 'sam_l', 'alex_l', ALEX);
    const id = await newList(ALEX);
    await post(ALEX, `/api/lists/${id}/invite`, { handle: 'sam_l' });
    const bell = (await api(SAM, '/api/social/activity')).json;
    expect(bell.items).toContainEqual(
      expect.objectContaining({ kind: 'l', handle: 'alex_l', list: id, text: 'Weekly shop' }),
    );
    expect((await api(SAM, '/api/social')).json.unseen).toBe(1);
    expect((await api(SAM, '/api/lists')).json.invites).toEqual([
      expect.objectContaining({ id, name: 'Weekly shop', from: expect.objectContaining({ handle: 'alex_l' }) }),
    ]);
    // The owner sees Sam as invited.
    expect((await api(ALEX, '/api/lists')).json.lists[0].members).toEqual([
      expect.objectContaining({ handle: 'sam_l', status: 'invited' }),
    ]);
    expect((await post(SAM, `/api/lists/${id}/accept`)).status).toBe(200);
    expect((await api(SAM, '/api/social/activity')).json.items.some((x: { kind: string }) => x.kind === 'l')).toBe(
      false,
    );
    expect((await items(SAM, id)).list).toMatchObject({ id, name: 'Weekly shop', mine: false });
    // Declined: gone from the bell and the list.
    const id2 = await newList(ALEX, 'Party food');
    await post(ALEX, `/api/lists/${id2}/invite`, { handle: 'sam_l' });
    expect((await post(SAM, `/api/lists/${id2}/decline`)).status).toBe(200);
    expect((await api(SAM, `/api/lists/${id2}`)).status).toBe(404);
    expect((await api(ALEX, '/api/lists')).json.lists.find((l: { id: string }) => l.id === id2).members).toEqual([]);
  });
  it('only the owner invites, removes and deletes; a member may leave, the owner may not', async () => {
    const id = await shared();
    await follow(JO, 'jo_l', 'sam_l', SAM);
    expect((await post(SAM, `/api/lists/${id}/invite`, { handle: 'jo_l' })).status).toBe(404);
    expect((await post(SAM, `/api/lists/${id}/remove`, { handle: 'alex_l' })).status).toBe(404);
    expect((await api(SAM, `/api/lists/${id}`, { method: 'DELETE' })).status).toBe(404);
    expect((await post(ALEX, `/api/lists/${id}/leave`)).status).toBe(409);
    expect((await post(SAM, `/api/lists/${id}/leave`)).status).toBe(200);
    expect((await api(SAM, `/api/lists/${id}`)).status).toBe(404);
    // Removed by the owner.
    await post(ALEX, `/api/lists/${id}/invite`, { handle: 'sam_l' });
    await post(SAM, `/api/lists/${id}/accept`);
    expect((await post(ALEX, `/api/lists/${id}/remove`, { handle: 'sam_l' })).status).toBe(200);
    expect((await api(SAM, `/api/lists/${id}`)).status).toBe(404);
  });
  it('at most 6 people on a list, and nobody past 20 lists', async () => {
    await profiles();
    const id = await newList(ALEX);
    // Made-up members put in directly: only the count matters here.
    for (let i = 0; i < MAX_MEMBERS - 1; i++)
      sqlite.exec(
        `INSERT INTO list_members (list, user, status, invited_by, created) VALUES ('${id}', 'm${i}', 'member', 'x', 1)`,
      );
    await follow(SAM, 'sam_l', 'alex_l', ALEX);
    expect((await post(ALEX, `/api/lists/${id}/invite`, { handle: 'sam_l' })).status).toBe(409);
    const id2 = await newList(ALEX, 'Second');
    for (let i = 0; i < MAX_LISTS; i++) await newList(SAM, `S${i}`);
    expect((await post(ALEX, `/api/lists/${id2}/invite`, { handle: 'sam_l' })).status).toBe(409);
  });
  it('a block removes access both ways', async () => {
    const id = await shared();
    expect((await post(SAM, '/api/social/block', { handle: 'alex_l' })).status).toBe(200);
    expect((await api(SAM, `/api/lists/${id}`)).status).toBe(404);
    expect((await api(ALEX, '/api/lists')).json.lists[0].members).toEqual([]);
    // The other way: Alex blocks Sam on Sam's list.
    await post(SAM, '/api/social/unblock', { handle: 'alex_l' });
    await follow(ALEX, 'alex_l', 'sam_l', SAM);
    const theirs = await newList(SAM, 'Sam’s');
    expect((await post(SAM, `/api/lists/${theirs}/invite`, { handle: 'alex_l' })).status).toBe(200);
    await post(ALEX, `/api/lists/${theirs}/accept`);
    expect((await post(ALEX, '/api/social/block', { handle: 'sam_l' })).status).toBe(200);
    expect((await api(ALEX, `/api/lists/${theirs}`)).status).toBe(404);
    // And an invite is refused across a block.
    expect((await post(SAM, `/api/lists/${theirs}/invite`, { handle: 'alex_l' })).status).toBe(404);
  });
  it('unfollowing keeps the list', async () => {
    const id = await shared();
    expect((await post(SAM, '/api/social/unfollow', { handle: 'alex_l' })).status).toBe(200);
    expect((await api(SAM, `/api/lists/${id}`)).status).toBe(200);
  });
});

describe('items and the merge', () => {
  it('both members add, edit and tick; each sees the other’s, and who added it by handle', async () => {
    const id = await shared();
    const eggs = iid(),
      milk = iid();
    expect((await ops(ALEX, id, [{ k: 'add', id: eggs, text: 'Eggs' }])).status).toBe(200);
    // No aisles (31 Dec): a change with one is refused whole.
    expect((await ops(ALEX, id, [{ k: 'add', id: iid(), text: 'Rice', aisle: 'cupboard' }])).status).toBe(400);
    expect(
      (
        await ops(SAM, id, [
          { k: 'add', id: milk, text: 'Oat milk', note: '2' },
          { k: 'tick', id: eggs },
        ])
      ).status,
    ).toBe(200);
    const s = await items(ALEX, id);
    expect(s.items).toEqual(
      expect.arrayContaining([
        {
          id: eggs,
          text: 'Eggs',
          note: '',
          ticked: true,
          by: 'alex_l',
          added: expect.any(Number),
          ver: expect.any(Number),
        },
        {
          id: milk,
          text: 'Oat milk',
          note: '2',
          ticked: false,
          by: 'sam_l',
          added: expect.any(Number),
          ver: expect.any(Number),
        },
      ]),
    );
    expect(s.list.members).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ handle: 'alex_l', owner: true, me: true }),
        expect.objectContaining({ handle: 'sam_l', owner: false, status: 'member' }),
      ]),
    );
  });
  it('?since gives only what changed, deleted ones as gone', async () => {
    const id = await newList(ALEX);
    const a = iid(),
      b = iid();
    await ops(ALEX, id, [
      { k: 'add', id: a, text: 'A' },
      { k: 'add', id: b, text: 'B' },
    ]);
    const v1 = (await items(ALEX, id)).ver;
    await ops(ALEX, id, [{ k: 'delete', id: a, seen: v1 }]);
    const ch = await items(ALEX, id, v1);
    expect(ch.full).toBe(false);
    expect(ch.items).toEqual([{ id: a, deleted: true, ver: v1 + 1 }]);
    expect((await items(ALEX, id, v1 + 1)).items).toEqual([]);
    // A full read leaves the deleted one out.
    expect((await items(ALEX, id)).items.map((i: { id: string }) => i.id)).toEqual([b]);
  });
  it('an edit beats a delete; a delete after an unseen tick keeps the item', async () => {
    const id = await shared();
    const a = iid();
    await ops(ALEX, id, [{ k: 'add', id: a, text: 'Spinach' }]);
    const v = (await items(ALEX, id)).ver;
    await ops(SAM, id, [{ k: 'tick', id: a }]);
    await ops(ALEX, id, [{ k: 'delete', id: a, seen: v }]);
    expect((await items(ALEX, id)).items).toEqual([expect.objectContaining({ id: a, ticked: true })]);
    await ops(ALEX, id, [{ k: 'delete', id: a, seen: (await items(ALEX, id)).ver }]);
    expect((await items(ALEX, id)).items).toEqual([]);
    await ops(SAM, id, [{ k: 'edit', id: a, note: 'bag' }]);
    expect((await items(ALEX, id)).items).toEqual([expect.objectContaining({ id: a, note: 'bag' })]);
  });
  it('a batch sent again changes nothing, even two at once', async () => {
    const id = await newList(ALEX);
    const a = iid(),
      batch = iid();
    await ops(ALEX, id, [{ k: 'add', id: a, text: 'Eggs' }]);
    const body = [{ k: 'edit', id: a, text: 'Free range eggs' }];
    expect((await ops(ALEX, id, body, batch)).status).toBe(200);
    const v = (await items(ALEX, id)).ver;
    await ops(ALEX, id, [{ k: 'edit', id: a, text: 'Duck eggs' }]);
    const [r1, r2] = await Promise.all([ops(ALEX, id, body, batch), ops(ALEX, id, body, batch)]);
    expect([r1.status, r2.status]).toEqual([200, 200]);
    const s = await items(ALEX, id);
    expect(s.items[0].text).toBe('Duck eggs');
    expect(s.ver).toBe(v + 1);
  });
  it('clear removes the ticked items seen; a bad change refuses the whole batch', async () => {
    const id = await newList(ALEX);
    const [a, b2] = [iid(), iid()];
    await ops(ALEX, id, [
      { k: 'add', id: a, text: 'A' },
      { k: 'add', id: b2, text: 'B' },
      { k: 'tick', id: a },
    ]);
    const v = (await items(ALEX, id)).ver;
    expect((await ops(ALEX, id, [{ k: 'clear', seen: v }, { k: 'oops' }])).status).toBe(400);
    expect((await ops(ALEX, id, [{ k: 'clear', seen: v }])).status).toBe(200);
    expect((await items(ALEX, id)).items.map((i: { id: string }) => i.id)).toEqual([b2]);
  });
  it('stops at 300 items, and refuses text over 120 characters', async () => {
    const id = await newList(ALEX);
    for (let k = 0; k < MAX_ITEMS / 25; k++)
      await ops(
        ALEX,
        id,
        Array.from({ length: 25 }, () => ({ k: 'add', id: iid(), text: 'x' })),
      );
    await ops(ALEX, id, [{ k: 'add', id: iid(), text: 'One too many' }]);
    expect((await items(ALEX, id)).items).toHaveLength(MAX_ITEMS);
    expect((await ops(ALEX, id, [{ k: 'add', id: iid(), text: 'y'.repeat(121) }])).status).toBe(400);
    expect(
      (
        await ops(
          ALEX,
          id,
          Array.from({ length: 26 }, () => ({ k: 'tick', id: iid() })),
        )
      ).status,
    ).toBe(400);
  });
  it('deleted items go after 14 days; a phone behind that gets the whole list', async () => {
    const id = await newList(ALEX);
    const a = iid(),
      b2 = iid();
    await ops(ALEX, id, [
      { k: 'add', id: a, text: 'A' },
      { k: 'add', id: b2, text: 'B' },
    ]);
    await ops(ALEX, id, [{ k: 'delete', id: a, seen: -1 }]);
    await purgeLists(db, Date.now() + 15 * 86_400_000);
    expect(sqlite.prepare('SELECT COUNT(*) AS c FROM list_items').get()).toEqual({ c: 1 });
    const r = await items(ALEX, id, 1);
    expect(r.full).toBe(true);
    expect(r.items.map((i: { id: string }) => i.id)).toEqual([b2]);
  });
});

describe('Delete all my data', () => {
  it('removes their lists, memberships and invites, and who added items to others’ lists', async () => {
    const id = await shared();
    await ops(SAM, id, [{ k: 'add', id: iid(), text: 'Eggs' }]);
    const own = await newList(SAM, 'Sam’s own');
    await ops(SAM, own, [{ k: 'add', id: iid(), text: 'Bread' }]);
    const r = await call('/api/docs', { method: 'DELETE', jwt: jwt[SAM], body: '' });
    expect(r.status, r.text).toBe(200);
    expect(sqlite.prepare("SELECT COUNT(*) AS c FROM list_members WHERE user = 'sam@example.com'").get()).toEqual({
      c: 0,
    });
    expect(sqlite.prepare(`SELECT COUNT(*) AS c FROM lists WHERE id = '${own}'`).get()).toEqual({ c: 0 });
    expect(sqlite.prepare(`SELECT COUNT(*) AS c FROM list_items WHERE list = '${own}'`).get()).toEqual({ c: 0 });
    expect(sqlite.prepare("SELECT COUNT(*) AS c FROM list_items WHERE by = 'sam@example.com'").get()).toEqual({ c: 0 });
    const left = await items(ALEX, id);
    expect(left.items).toEqual([expect.objectContaining({ text: 'Eggs', by: null })]);
  });
});

describe('the shop names', () => {
  it('come from the live recipes, names only, the most used first, each once', async () => {
    _resetListNamesForTest();
    await call('/api/recipes/status', { jwt: jwt[ALEX] });
    const body = (ings: [string, string][]) =>
      JSON.stringify({ ingredients: ings.map(([shop, aisle]) => ({ shop, aisle, key: shop })) });
    sqlite.exec("DELETE FROM recipes; UPDATE recipe_live SET import_id = 'imp1'");
    const ins = sqlite.prepare(
      "INSERT INTO recipes (import_id, code, meal, diet, name, summary, body, sizes) VALUES ('imp1', ?, 'dinner', 'vegan', 'R', '{}', ?, '[]')",
    );
    ins.run(
      'r1',
      body([
        ['chickpeas', 'cupboard'],
        ['spinach', 'veg'],
      ]),
    );
    ins.run(
      'r2',
      body([
        ['chickpeas', 'cupboard'],
        ['firm tofu', 'chilled'],
      ]),
    );
    ins.run('r3', body([['chickpeas', 'veg']]));
    const r = (await api(ALEX, '/api/lists/names')).json;
    expect(r.import).toBe('imp1');
    expect(r.names).toEqual(['chickpeas', 'firm tofu', 'spinach']);
    sqlite.exec('DELETE FROM recipes; UPDATE recipe_live SET import_id = NULL');
    _resetListNamesForTest();
    expect((await api(ALEX, '/api/lists/names')).json).toEqual({ import: null, names: [] });
  });
});

describe('notifications (opt-in)', () => {
  const OFF = {
    meals: {},
    work: null,
    paused: false,
    weigh: false,
    study: null,
    habits: {},
    morning: null,
    evening: null,
  };
  const phone = (who: Who, friends: string) =>
    api(who, '/api/push', {
      method: 'PUT',
      body: {
        endpoint: `${FCM}-${who.split('@')[0]}`,
        keys: { p256dh: uaPub, auth },
        tz: 'Europe/London',
        friends,
        ...OFF,
      },
    });
  it('only items someone else added; only to members with the switch on; one in 15 minutes; never at night', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-30T12:00:00Z'));
    for (const e of [ALEX, SAM, KIM, JO]) jwt[e] = await token({ email: e });
    const id = await shared();
    expect((await phone(ALEX, 'l')).status).toBe(200);
    expect((await phone(SAM, 'r')).status).toBe(200);
    // Alex's own add and Sam's tick: nothing.
    await ops(ALEX, id, [{ k: 'add', id: iid(), text: 'Eggs' }]);
    await ops(SAM, id, [{ k: 'tick', id: iid() }]);
    expect(sent).toHaveLength(0);
    // Sam adds: Alex hears, with the kind only.
    await ops(SAM, id, [{ k: 'add', id: iid(), text: 'Bread' }]);
    expect(sent).toHaveLength(1);
    expect(JSON.parse(await decrypt(sent[0]?.body ?? new Uint8Array()))).toEqual({ k: 'fl' });
    // Again within 15 minutes: no more.
    await ops(SAM, id, [{ k: 'add', id: iid(), text: 'Jam' }]);
    expect(sent).toHaveLength(1);
    // At night (23:30 in London): none.
    vi.setSystemTime(new Date('2026-12-30T23:30:00Z'));
    for (const e of [ALEX, SAM]) jwt[e] = await token({ email: e });
    await ops(SAM, id, [{ k: 'add', id: iid(), text: 'Tea' }]);
    expect(sent).toHaveLength(1);
    // The next day: one.
    vi.setSystemTime(new Date('2026-12-31T10:00:00Z'));
    for (const e of [ALEX, SAM]) jwt[e] = await token({ email: e });
    await ops(SAM, id, [{ k: 'add', id: iid(), text: 'Rice' }]);
    expect(sent).toHaveLength(2);
  });
  it('the switch letter l is taken with the others', async () => {
    await profiles();
    expect((await phone(SAM, 'rkcl')).status).toBe(200);
    expect((await phone(SAM, 'll')).status).toBe(400);
  });
});
