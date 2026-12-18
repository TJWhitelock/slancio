// Social, stage 1, on the server: choosing an @handle, finding people, asking to follow and approving, blocking, and
// what a delete (kept 7 days, Restore, for good, or erased after 7 days) does to it. People are only ever named by
// @handle: no response, log or address holds an email. Nothing is shared yet beyond a name, @handle and initial.
// Made-up people only.
import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from '../../src/worker/index.ts';
import { _resetLimitsForTest, type Db, overLimit } from '../../src/worker/api.ts';
import { FMT } from '../../src/shared/model/carry.ts';
import { call, setUpServerTests, sqlite, token } from '../harness.ts';

setUpServerTests();
const DAY = 86_400_000,
  KEEP = 7 * DAY;
const ALEX = 'alex@example.com',
  SAM = 'sam@example.com',
  KIM = 'kim@example.com',
  JO = 'jo@example.com';
type Who = typeof ALEX | typeof SAM | typeof KIM | typeof JO;
const jwt: Record<string, string> = {};
beforeAll(async () => {
  for (const e of [ALEX, SAM, KIM, JO]) jwt[e] = await token({ email: e });
});
const TABLES = ['docs', 'kept', 'gens', 'push', 'profiles', 'follows', 'blocks', 'held_handles'];
beforeEach(() => {
  for (const t of TABLES) sqlite.exec(`DELETE FROM ${t}`);
});

/* Every social answer in a test is kept, so each test also checks that none of them holds an email address. */
let answers: string[] = [];
afterEach(() => {
  vi.useRealTimers();
  for (const a of answers) {
    expect(a).not.toMatch(/example\.com|@[a-z]/i);
  }
  answers = [];
});
async function api(
  who: Who | null,
  path: string,
  o: { method?: string; body?: unknown; headers?: Record<string, string> } = {},
) {
  const r = await call(path, {
    method: o.method ?? 'GET',
    ...(who ? { jwt: jwt[who] } : {}),
    ...(o.body === undefined ? {} : { body: typeof o.body === 'string' ? o.body : JSON.stringify(o.body) }),
    ...(o.headers ? { headers: o.headers } : {}),
  });
  answers.push(r.text);
  return r;
}
const j = (r: { text: string }) => JSON.parse(r.text);
type P = { handle: string; name: string };
type Mine = {
  me: { handle: string; name: string } | null;
  paused?: { until: number };
  requests: P[];
  following: P[];
  followers: P[];
  blocked: P[];
  counts: { requests: number; following: number; followers: number };
};
const mine = async (who: Who): Promise<Mine> => {
  const r = await api(who, '/api/social');
  expect(r.status).toBe(200);
  return j(r) as Mine;
};
const setMe = (who: Who, body: Record<string, unknown>, headers?: Record<string, string>) =>
  api(who, '/api/social/me', { method: 'PUT', body, ...(headers ? { headers } : {}) });
const act = (who: Who, what: string, handle: unknown, headers?: Record<string, string>) =>
  api(who, `/api/social/${what}`, { method: 'POST', body: { handle }, ...(headers ? { headers } : {}) });
const find = (who: Who, q: string) => api(who, `/api/social/search?q=${encodeURIComponent(q)}`);
const found = async (who: Who, q: string): Promise<string[]> => {
  const r = await find(who, q);
  expect(r.status).toBe(200);
  return (j(r).results as P[]).map((x) => x.handle);
};
const handles = (l: P[]) => l.map((x) => x.handle);
/** Alex, Sam, Kim and Jo, each with a profile everyone can find. */
async function four(): Promise<void> {
  for (const [who, handle, name] of [
    [ALEX, 'alex_k', 'Alex'],
    [SAM, 'sam_p', 'Sam'],
    [KIM, 'kim_r', 'Kim'],
    [JO, 'jo_b', 'Jo'],
  ] as const)
    expect((await setMe(who, { handle, name })).status).toBe(200);
}
/** A follows B, approved. */
async function follows(a: Who, b: Who, bHandle: string, aHandle: string): Promise<void> {
  expect((await act(a, 'request', bHandle)).status).toBe(200);
  expect((await act(b, 'approve', aHandle)).status).toBe(200);
}
const rows = (t: 'profiles' | 'follows' | 'blocks' | 'held_handles') => sqlite.prepare(`SELECT * FROM ${t}`).all();

/* The data API, for deleting and restoring. */
const docsOf = async (who: Who) => JSON.parse((await call('/api/docs', { jwt: jwt[who] })).text);
const saveMonth = (who: Who, tag?: string) =>
  call('/api/docs/m-2026-11', {
    method: 'PUT',
    jwt: jwt[who],
    body: JSON.stringify({ t: Date.now(), data: { '2026-11-20': { brisk: 30 } }, base: 0, fmt: FMT }),
    ...(tag ? { headers: { 'X-Slancio-Account': tag } } : {}),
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
async function restore(who: Who): Promise<number> {
  const tag = (await docsOf(who)).user as string;
  return (
    await call('/api/kept/restore', { method: 'POST', jwt: jwt[who], body: '', headers: { 'X-Slancio-Account': tag } })
  ).status;
}
async function eraseKept(who: Who): Promise<number> {
  const tag = (await docsOf(who)).user as string;
  return (await call('/api/kept', { method: 'DELETE', jwt: jwt[who], body: '', headers: { 'X-Slancio-Account': tag } }))
    .status;
}
/** The 15-minute run, as Cloudflare calls it. */
async function run(): Promise<void> {
  const jobs: Promise<unknown>[] = [];
  const { env } = await import('../harness.ts');
  await worker.scheduled({}, env, { waitUntil: (p) => void jobs.push(p) });
  await Promise.all(jobs);
}

const ROUTES: [string, string][] = [
  ['GET', '/api/social'],
  ['PUT', '/api/social/me'],
  ['GET', '/api/social/search?q=al'],
  ['GET', '/api/social/p/alex_k'],
  ['POST', '/api/social/request'],
  ['POST', '/api/social/cancel'],
  ['POST', '/api/social/approve'],
  ['POST', '/api/social/decline'],
  ['POST', '/api/social/unfollow'],
  ['POST', '/api/social/remove'],
  ['POST', '/api/social/block'],
  ['POST', '/api/social/unblock'],
];
const WRITES = ROUTES.filter(([m]) => m !== 'GET');

describe('every route', () => {
  it('needs a sign-in', async () => {
    await four();
    for (const [method, path] of ROUTES) {
      const r = await api(null, path, method === 'GET' ? { method } : { method, body: { handle: 'alex_k' } });
      expect(r.status, path).toBe(403);
    }
  });
  it('refuses a change from another site, for another account, or with no account named', async () => {
    await four();
    for (const [method, path] of WRITES) {
      const body = path.endsWith('/me') ? { handle: 'alex_new', name: 'Alex' } : { handle: 'sam_p' };
      expect((await api(ALEX, path, { method, body, headers: { Origin: 'https://evil.example' } })).status, path).toBe(
        403,
      );
      const other = await api(ALEX, path, { method, body, headers: { 'X-Slancio-Account': SAM } });
      expect(other.status, path).toBe(403);
      expect(j(other).error).toBe('wrong account');
      expect((await api(ALEX, path, { method, body, headers: { 'X-Slancio-Account': '' } })).status, path).toBe(400);
      expect((await api(ALEX, path, { method, body, headers: { 'Content-Type': 'text/plain' } })).status, path).toBe(
        415,
      );
    }
    // Nothing changed for anyone.
    expect((await mine(ALEX)).me?.handle).toBe('alex_k');
    expect(rows('follows')).toEqual([]);
    expect(rows('blocks')).toEqual([]);
  });
  it('refuses a body that is too large or not an object', async () => {
    await four();
    for (const [method, path] of WRITES) {
      expect((await api(ALEX, path, { method, body: { handle: 'x'.repeat(5000) } })).status, path).toBe(413);
      for (const bad of ['[]', '"sam_p"', 'null', '{'])
        expect((await api(ALEX, path, { method, body: bad })).status, `${path} ${bad}`).toBe(400);
    }
  });
  it('refuses anything else under /api/social', async () => {
    await four();
    for (const [method, path] of [
      ['POST', '/api/social'],
      ['DELETE', '/api/social'],
      ['GET', '/api/social/me'],
      ['POST', '/api/social/me'],
      ['GET', '/api/social/request'],
      ['POST', '/api/social/follow'],
      ['POST', '/api/social/search'],
      ['GET', '/api/social/p'],
      ['GET', '/api/social/p/alex_k/x'],
      ['GET', '/api/social/x'],
    ] as const)
      expect((await api(ALEX, path, method === 'GET' ? { method } : { method, body: {} })).status, path).toBe(404);
  });
  it('takes the person from the sign-in, never from the request', async () => {
    // A body or address naming someone else changes nothing for them.
    expect((await setMe(ALEX, { handle: 'alex_k', name: 'Alex', user: SAM, email: SAM })).status).toBe(200);
    expect((await mine(SAM)).me).toBeNull();
    expect((await api(SAM, `/api/social?user=${encodeURIComponent(ALEX)}`)).text).not.toContain('alex_k');
    // The same person signed in with their email in capitals has the same profile.
    const caps = await call('/api/social', { jwt: await token({ email: 'ALEX@Example.COM' }) });
    answers.push(caps.text);
    expect(j(caps).me.handle).toBe('alex_k');
  });
});

describe('your profile', () => {
  it('starts with none, then has the handle, name and search setting chosen, found in search by default', async () => {
    const first = await mine(ALEX);
    expect(first).toEqual({
      me: null,
      requests: [],
      following: [],
      followers: [],
      blocked: [],
      counts: { requests: 0, following: 0, followers: 0 },
    });
    const r = await setMe(ALEX, { handle: 'alex_k', name: '  Alex  ' });
    expect(r.status).toBe(200);
    expect(j(r)).toEqual({ me: { handle: 'alex_k', name: 'Alex' } });
    expect((await mine(ALEX)).me).toEqual({ handle: 'alex_k', name: 'Alex' });
    expect((await setMe(ALEX, { handle: 'alex_k', name: 'Alex K' })).status).toBe(200);
    expect((await mine(ALEX)).me).toEqual({ handle: 'alex_k', name: 'Alex K' });
  });
  it('refuses a handle of the wrong shape', async () => {
    for (const handle of [
      'ab',
      'a'.repeat(21),
      '1abc',
      'Abc',
      'ab-c',
      'ab c',
      '_abc',
      'abc\n',
      '@abc',
      'äbc',
      '',
      123,
      null,
      undefined,
      ['abc'],
    ]) {
      const r = await setMe(ALEX, { handle, name: 'Alex' });
      expect(r.status, String(handle)).toBe(400);
      expect(j(r).error).toBe('bad handle');
    }
    expect(rows('profiles')).toEqual([]);
  });
  it('refuses the reserved handles', async () => {
    for (const handle of ['slancio', 'admin', 'support', 'help', 'settings', 'you', 'friends']) {
      const r = await setMe(ALEX, { handle, name: 'Alex' });
      expect(r.status, handle).toBe(400);
      expect(j(r).error).toBe('bad handle');
    }
  });
  it('refuses a handle someone else has: "handle taken"; a changed handle is held for its owner (review S5)', async () => {
    expect((await setMe(ALEX, { handle: 'alex_k', name: 'Alex' })).status).toBe(200);
    const r = await setMe(SAM, { handle: 'alex_k', name: 'Sam' });
    expect(r.status).toBe(409);
    expect(j(r).error).toBe('handle taken');
    expect((await mine(SAM)).me).toBeNull();
    // Choosing your own handle again is fine.
    expect((await setMe(ALEX, { handle: 'alex_k', name: 'Alex' })).status).toBe(200);
    expect((await setMe(ALEX, { handle: 'alex_two', name: 'Alex' })).status).toBe(200);
    // Held for Alex for 30 days (test/social/social-fixes.test.ts has the rest): still "handle taken" for Sam.
    const held = await setMe(SAM, { handle: 'alex_k', name: 'Sam' });
    expect(held.status).toBe(409);
    expect(j(held).error).toBe('handle taken');
    // A handle nobody has held is free.
    expect((await setMe(SAM, { handle: 'sam_p', name: 'Sam' })).status).toBe(200);
  });
  it('refuses a name that is empty or holds an @, and cleans the rest as Slancio names are', async () => {
    for (const name of ['', '   ', 'alexorg@example.com', '@alex', 42, null, undefined]) {
      const r = await setMe(ALEX, { handle: 'alex_k', name });
      expect(r.status, String(name)).toBe(400);
      expect(j(r).error).toBe('bad name');
    }
    expect((await setMe(ALEX, { handle: 'alex_k', name: `Alex\nK‮${'x'.repeat(60)}` })).status).toBe(200);
    const me = (await mine(ALEX)).me;
    expect(me?.name).toBe(`Alex K${'x'.repeat(34)}`);
  });
  it('ignores a search setting an older app sends: everyone can be found (13 Dec)', async () => {
    for (const findable of [false, 'yes', 1, null]) {
      const r = await setMe(ALEX, { handle: 'alex_k', name: 'Alex', findable });
      expect(r.status).toBe(200);
      expect(j(r).me).toEqual({ handle: 'alex_k', name: 'Alex' });
    }
  });
});

describe('search', () => {
  it('finds people by any part of their handle, and by the start of a name or a word in it from three letters (14 Dec)', async () => {
    await four();
    expect(await found(ALEX, 'sa')).toEqual(['sam_p']);
    expect(await found(ALEX, '@SAM')).toEqual(['sam_p']);
    expect(await found(ALEX, 'm_p')).toEqual(['sam_p']);
    expect(await found(ALEX, 'KI')).toEqual(['kim_r']);
    expect((await find(ALEX, '_')).status).toBe(400); // one character
    expect((await setMe(KIM, { handle: 'kim_r', name: 'Zoë Kerr-Brown' })).status).toBe(200);
    // The start of the name or of a word in it, whatever the case.
    expect(await found(ALEX, 'ZOË')).toEqual(['kim_r']);
    expect(await found(ALEX, 'ker')).toEqual(['kim_r']);
    expect(await found(ALEX, 'bro')).toEqual(['kim_r']);
    // Not the middle of a name, and not a name from two letters (so the list of everyone's names can't be pulled).
    expect(await found(ALEX, 'oë k')).toEqual([]);
    expect(await found(ALEX, 'err')).toEqual([]);
    expect(await found(ALEX, 'zo')).toEqual([]);
  });
  it('shows a name, @handle and where you stand with them, and nothing else', async () => {
    await four();
    const r = await find(ALEX, 'sam');
    expect(j(r)).toEqual({ results: [{ handle: 'sam_p', name: 'Sam', state: 'none' }] });
    await act(ALEX, 'request', 'sam_p');
    expect(j(await find(ALEX, 'sam')).results[0].state).toBe('requested');
    await act(SAM, 'approve', 'alex_k');
    expect(j(await find(ALEX, 'sam')).results[0].state).toBe('following');
  });
  it('never finds yourself', async () => {
    await four();
    expect(await found(ALEX, 'alex')).toEqual([]);
    expect(await found(ALEX, 'ALEX_K')).toEqual([]);
    expect(await found(SAM, 'alex')).toEqual(['alex_k']);
  });
  it('needs at least two characters, and at most 40', async () => {
    await four();
    for (const q of ['', 'a', '@a', ' a ', 'x'.repeat(41)]) {
      const r = await find(ALEX, q);
      expect(r.status, q).toBe(400);
      expect(j(r).error).toBe('bad search');
    }
    expect((await api(ALEX, '/api/social/search')).status).toBe(400);
  });
  it('finds everyone (there is no switch for it): even someone an older app tried to hide, or hidden before', async () => {
    await four();
    expect((await setMe(SAM, { handle: 'sam_p', name: 'Sam', findable: false })).status).toBe(200);
    expect(await found(ALEX, 'sam')).toEqual(['sam_p']);
    // A profile switched off before 13 Dec is found too, and anyone can ask to follow it.
    sqlite.prepare('UPDATE profiles SET findable = 0 WHERE user = ?').run(SAM);
    expect(await found(KIM, 'sa')).toEqual(['sam_p']);
    expect((await api(KIM, '/api/social/p/sam_p')).status).toBe(200);
    expect((await act(KIM, 'request', 'sam_p')).status).toBe(200);
  });
  it('returns at most 20, best matches first', async () => {
    await four();
    const add = sqlite.prepare(
      'INSERT INTO profiles (user, handle, name, fold, findable, created) VALUES (?, ?, ?, ?, 1, 1)',
    );
    // Made-up keys of letters only (pal + two letters), at example.com.
    const letters = (i: number) => String.fromCharCode(97 + (i % 26), 97 + Math.floor(i / 26));
    for (let i = 0; i < 30; i++) add.run(`pal${letters(i)}@example.com`, `pal_${i}`, `Pal ${i}`, `pal ${i}`);
    add.run('palone@example.com', 'pal', 'Someone', 'someone');
    const r = await found(ALEX, 'pal');
    expect(r).toHaveLength(20);
    expect(r[0]).toBe('pal');
  });
  it('needs your own profile first', async () => {
    await setMe(SAM, { handle: 'sam_p', name: 'Sam' });
    const r = await find(ALEX, 'sam');
    expect(r.status).toBe(409);
    expect(j(r).error).toBe('no profile');
  });
  it('has its own, stricter rate limit: 30 a minute, and other routes still answer', async () => {
    await four();
    _resetLimitsForTest(); // choosing a handle shares this budget (review N7)
    for (let i = 0; i < 30; i++) expect((await find(ALEX, 'sam')).status).toBe(200);
    const r = await find(ALEX, 'sam');
    expect(r.status).toBe(429);
    expect((await api(ALEX, '/api/social')).status).toBe(200);
    expect((await find(SAM, 'alex')).status).toBe(200);
  });
});

describe('asking to follow, and approving', () => {
  it('a request waits for approval; approved, each appears in the other’s list with counts that match', async () => {
    await four();
    const r = await act(ALEX, 'request', 'sam_p');
    expect(r.status).toBe(200);
    expect(j(r)).toEqual({ ok: true, state: 'requested' });
    let a = await mine(ALEX),
      s = await mine(SAM);
    expect(a.following).toEqual([]);
    expect(s.requests).toEqual([{ handle: 'alex_k', name: 'Alex', since: expect.any(Number) }]);
    expect(s.counts).toEqual({ requests: 1, following: 0, followers: 0 });
    expect((await act(SAM, 'approve', 'alex_k')).status).toBe(200);
    a = await mine(ALEX);
    s = await mine(SAM);
    expect(a.following).toEqual([{ handle: 'sam_p', name: 'Sam', since: expect.any(Number) }]);
    expect(a.counts).toEqual({ requests: 0, following: 1, followers: 0 });
    expect(s.followers).toEqual([{ handle: 'alex_k', name: 'Alex', since: expect.any(Number) }]);
    expect(s.requests).toEqual([]);
    expect(s.counts).toEqual({ requests: 0, following: 0, followers: 1 });
  });
  it('refuses asking to follow yourself', async () => {
    await four();
    const r = await act(ALEX, 'request', 'alex_k');
    expect(r.status).toBe(400);
    expect(j(r).error).toBe('that is you');
    expect(rows('follows')).toEqual([]);
  });
  it('takes a repeated request once, and a request to someone you follow says so', async () => {
    await four();
    expect((await act(ALEX, 'request', 'sam_p')).status).toBe(200);
    const again = await act(ALEX, 'request', 'sam_p');
    expect(again.status).toBe(200);
    expect(j(again).state).toBe('requested');
    expect(rows('follows')).toHaveLength(1);
    await act(SAM, 'approve', 'alex_k');
    expect(j(await act(ALEX, 'request', 'sam_p')).state).toBe('following');
    expect(rows('follows')).toHaveLength(1);
  });
  it('refuses a handle of the wrong shape, and says "not found" for one nobody has', async () => {
    await four();
    for (const what of ['request', 'cancel', 'approve', 'decline', 'unfollow', 'remove', 'block', 'unblock']) {
      expect((await act(ALEX, what, 'Sam_P')).status, what).toBe(400);
      expect((await act(ALEX, what, 42)).status, what).toBe(400);
      // Unblock always says yes, so it never tells whether a handle exists (review S1).
      expect((await act(ALEX, what, 'nobody_here')).status, what).toBe(what === 'unblock' ? 200 : 404);
    }
  });
  it('can ask anyone shown: an older app’s “hide me from search” changes nothing (13 Dec)', async () => {
    await four();
    await setMe(SAM, { handle: 'sam_p', name: 'Sam', findable: false });
    expect((await act(ALEX, 'request', 'sam_p')).status).toBe(200);
  });
  it('Cancel takes your request back; nothing to cancel is "not found"', async () => {
    await four();
    await act(ALEX, 'request', 'sam_p');
    expect((await act(ALEX, 'cancel', 'sam_p')).status).toBe(200);
    expect((await mine(SAM)).requests).toEqual([]);
    expect((await act(ALEX, 'cancel', 'sam_p')).status).toBe(404);
    // Cancel doesn't unfollow.
    await follows(ALEX, SAM, 'sam_p', 'alex_k');
    expect((await act(ALEX, 'cancel', 'sam_p')).status).toBe(404);
    expect(handles((await mine(ALEX)).following)).toEqual(['sam_p']);
  });
  it('refuses approving a request that doesn’t exist', async () => {
    await four();
    const r = await act(SAM, 'approve', 'alex_k');
    expect(r.status).toBe(404);
    // The same "not found" as for a handle nobody has (review S1).
    expect(j(r).error).toBe('not found');
    expect(rows('follows')).toEqual([]);
  });
  it('refuses approving someone else’s request: only the person asked can approve it', async () => {
    await four();
    expect((await act(ALEX, 'request', 'kim_r')).status).toBe(200);
    // Sam tries to approve Alex's request to Kim.
    expect((await act(SAM, 'approve', 'alex_k')).status).toBe(404);
    // Alex tries to approve her own request.
    expect((await act(ALEX, 'approve', 'kim_r')).status).toBe(404);
    expect(handles((await mine(KIM)).requests)).toEqual(['alex_k']);
    expect((await mine(KIM)).followers).toEqual([]);
    expect((await mine(ALEX)).following).toEqual([]);
    expect((await mine(SAM)).followers).toEqual([]);
  });
  it('Decline turns a request down; nothing to decline is "not found"; it can’t decline a follower', async () => {
    await four();
    await act(ALEX, 'request', 'sam_p');
    expect((await act(KIM, 'decline', 'alex_k')).status).toBe(404); // not Kim's
    expect(handles((await mine(SAM)).requests)).toEqual(['alex_k']);
    expect((await act(SAM, 'decline', 'alex_k')).status).toBe(200);
    expect((await mine(SAM)).requests).toEqual([]);
    expect((await act(SAM, 'decline', 'alex_k')).status).toBe(404);
    await follows(ALEX, SAM, 'sam_p', 'alex_k');
    expect((await act(SAM, 'decline', 'alex_k')).status).toBe(404);
    expect(handles((await mine(SAM)).followers)).toEqual(['alex_k']);
  });
  it('Unfollow and Remove end a follow from either side, and only your own', async () => {
    await four();
    await follows(ALEX, SAM, 'sam_p', 'alex_k');
    await follows(KIM, SAM, 'sam_p', 'kim_r');
    // Jo can't end other people's follows.
    expect((await act(JO, 'unfollow', 'sam_p')).status).toBe(404);
    expect((await act(JO, 'remove', 'alex_k')).status).toBe(404);
    expect((await act(SAM, 'unfollow', 'alex_k')).status).toBe(404); // Sam doesn't follow Alex
    expect((await mine(SAM)).counts.followers).toBe(2);
    expect((await act(ALEX, 'unfollow', 'sam_p')).status).toBe(200);
    expect(handles((await mine(SAM)).followers)).toEqual(['kim_r']);
    expect((await act(SAM, 'remove', 'kim_r')).status).toBe(200);
    expect((await mine(SAM)).followers).toEqual([]);
    expect((await mine(KIM)).following).toEqual([]);
    expect((await act(SAM, 'remove', 'kim_r')).status).toBe(404);
    // Unfollow doesn't take back a request still waiting.
    await act(ALEX, 'request', 'sam_p');
    expect((await act(ALEX, 'unfollow', 'sam_p')).status).toBe(404);
  });
  it('needs your own profile first', async () => {
    await four();
    sqlite.prepare('DELETE FROM profiles WHERE user = ?').run(JO);
    for (const what of ['request', 'cancel', 'approve', 'decline', 'unfollow', 'remove', 'block']) {
      const r = await act(JO, what, 'sam_p');
      expect(r.status, what).toBe(409);
      expect(j(r).error).toBe('no profile');
    }
    expect((await api(JO, '/api/social/p/sam_p')).status).toBe(409);
  });
  it('has the usual limit on changes', async () => {
    await four();
    for (let i = 0; i < 120; i++) overLimit(ALEX, 'write');
    expect((await act(ALEX, 'request', 'sam_p')).status).toBe(429);
    expect((await setMe(ALEX, { handle: 'alex_k', name: 'A' })).status).toBe(429);
    expect(rows('follows')).toEqual([]);
    for (let i = 0; i < 60; i++) overLimit(SAM, 'read');
    expect((await api(SAM, '/api/social')).status).toBe(429);
    expect((await api(SAM, '/api/social/p/alex_k')).status).toBe(429);
  });
});

describe('a profile before approval', () => {
  it('shows the name, @handle and where you stand, and nothing else', async () => {
    await four();
    const r = await api(ALEX, '/api/social/p/sam_p');
    expect(r.status).toBe(200);
    expect(j(r)).toEqual({ profile: { handle: 'sam_p', name: 'Sam', state: 'none' } });
    await act(ALEX, 'request', 'sam_p');
    expect(j(await api(ALEX, '/api/social/p/sam_p')).profile.state).toBe('requested');
  });
  it('is "not found" for nobody, yourself, or a bad handle; anyone else shown can be seen', async () => {
    await four();
    await setMe(SAM, { handle: 'sam_p', name: 'Sam', findable: false });
    for (const h of ['nobody_here', 'alex_k']) expect((await api(ALEX, `/api/social/p/${h}`)).status, h).toBe(404);
    for (const h of ['Sam_P', '__proto__', 'constructor%2F..', 'a', '%00'])
      expect((await api(ALEX, `/api/social/p/${h}`)).status, h).toBeGreaterThanOrEqual(400);
    expect((await api(ALEX, '/api/social/p/sam_p')).status).toBe(200);
  });
});

describe('blocking', () => {
  it('ends any follow both ways, hides each from the other’s search and stops requests both ways', async () => {
    await four();
    await follows(ALEX, SAM, 'sam_p', 'alex_k');
    await follows(SAM, ALEX, 'alex_k', 'sam_p');
    expect((await act(ALEX, 'block', 'sam_p')).status).toBe(200);
    const a = await mine(ALEX),
      s = await mine(SAM);
    expect(a.following).toEqual([]);
    expect(a.followers).toEqual([]);
    expect(a.blocked).toEqual([{ handle: 'sam_p', name: 'Sam' }]);
    expect(s.following).toEqual([]);
    expect(s.followers).toEqual([]);
    expect(rows('follows')).toEqual([]);
    expect(await found(ALEX, 'sam')).toEqual([]);
    expect(await found(SAM, 'alex')).toEqual([]);
    expect((await api(SAM, '/api/social/p/alex_k')).status).toBe(404);
    expect((await api(ALEX, '/api/social/p/sam_p')).status).toBe(404);
    // Sam's request is "not found", as for someone who doesn't exist; Alex can't ask Sam either until she unblocks.
    const r = await act(SAM, 'request', 'alex_k');
    expect(r.status).toBe(404);
    expect(j(r).error).toBe('not found');
    expect((await act(ALEX, 'request', 'sam_p')).status).toBe(404);
    expect(rows('follows')).toEqual([]);
    // Kim still finds both.
    expect((await found(KIM, 'al')).concat(await found(KIM, 'sa'))).toEqual(['alex_k', 'sam_p']);
  });
  it('the blocked person isn’t told: nothing in their answers says so', async () => {
    await four();
    await act(SAM, 'request', 'alex_k');
    await act(ALEX, 'block', 'sam_p');
    const s = await mine(SAM);
    expect(s).toEqual({
      me: { handle: 'sam_p', name: 'Sam' },
      requests: [],
      following: [],
      followers: [],
      blocked: [],
      counts: { requests: 0, following: 0, followers: 0 },
      unseen: 0,
    });
    // The same "not found" as a handle nobody has.
    const a = await act(SAM, 'request', 'alex_k'),
      n = await act(SAM, 'request', 'nobody_here');
    expect([a.status, a.text]).toEqual([n.status, n.text]);
  });
  it('Unblock lets each find the other again; follows don’t come back', async () => {
    await four();
    await follows(ALEX, SAM, 'sam_p', 'alex_k');
    await act(ALEX, 'block', 'sam_p');
    expect((await act(ALEX, 'unblock', 'sam_p')).status).toBe(200);
    expect((await mine(ALEX)).blocked).toEqual([]);
    expect(await found(ALEX, 'sam')).toEqual(['sam_p']);
    expect(await found(SAM, 'alex')).toEqual(['alex_k']);
    expect((await mine(ALEX)).following).toEqual([]);
    // Sam can't unblock for Alex (nothing to unblock: it is Alex's block).
    await act(ALEX, 'block', 'sam_p');
    expect((await act(SAM, 'unblock', 'alex_k')).status).toBe(200);
    expect(await found(SAM, 'alex')).toEqual([]);
  });
  it('refuses blocking yourself', async () => {
    await four();
    expect((await act(ALEX, 'block', 'alex_k')).status).toBe(400);
    expect(rows('blocks')).toEqual([]);
  });
  it('can block anyone shown, with or without a link (everyone can be found since 13 Dec)', async () => {
    await four();
    await setMe(SAM, { handle: 'sam_p', name: 'Sam', findable: false });
    expect((await act(ALEX, 'block', 'sam_p')).status).toBe(200);
    expect(rows('blocks')).toHaveLength(1);
  });
});

describe('Delete all data, the 7-day undo, and deleting for good', () => {
  async function linked(): Promise<void> {
    await four();
    for (const w of [ALEX, SAM, KIM] as const) expect((await saveMonth(w)).status).toBe(200);
    await follows(ALEX, SAM, 'sam_p', 'alex_k');
    await follows(KIM, ALEX, 'alex_k', 'kim_r');
    await act(JO, 'request', 'alex_k');
  }
  it('a delete hides your profile for 7 days: not found, follows invisible to others, handle still yours', async () => {
    await linked();
    await del(ALEX);
    expect(await found(SAM, 'alex')).toEqual([]);
    expect(await found(KIM, 'al')).toEqual([]);
    const s = await mine(SAM),
      k = await mine(KIM),
      jo = await mine(JO);
    expect(s.followers).toEqual([]);
    expect(s.counts.followers).toBe(0);
    expect(k.following).toEqual([]);
    expect(k.counts.following).toBe(0);
    expect(jo.following).toEqual([]);
    expect((await api(SAM, '/api/social/p/alex_k')).status).toBe(404);
    expect((await act(SAM, 'request', 'alex_k')).status).toBe(404);
    expect((await act(SAM, 'remove', 'alex_k')).status).toBe(404);
    expect((await act(KIM, 'unfollow', 'alex_k')).status).toBe(404);
    const taken = await setMe(JO, { handle: 'alex_k', name: 'Jo' });
    expect(taken.status).toBe(409);
    // Alex sees that Friends is paused until the date, and can change nothing.
    const a = await mine(ALEX);
    expect(a.me).toBeNull();
    expect(Math.abs((a.paused?.until ?? 0) - (Date.now() + KEEP))).toBeLessThan(5000);
    expect(a.following).toEqual([]);
    expect((await setMe(ALEX, { handle: 'alex_x', name: 'Alex' })).status).toBe(409);
    expect((await act(ALEX, 'request', 'jo_b')).status).toBe(409);
    expect((await find(ALEX, 'jo')).status).toBe(409);
    // The rows themselves are kept, for Restore.
    expect(rows('follows')).toHaveLength(3);
  });
  it('Restore brings it all back', async () => {
    await linked();
    const before = [await mine(ALEX), await mine(SAM), await mine(KIM), await mine(JO)];
    await del(ALEX);
    expect(await restore(ALEX)).toBe(200);
    expect([await mine(ALEX), await mine(SAM), await mine(KIM), await mine(JO)]).toEqual(before);
    expect(await found(SAM, 'alex')).toEqual(['alex_k']);
    // Writes work again, under the account's new name (its letters' case changed) as under the old.
    const tag = (await docsOf(ALEX)).user as string;
    expect(tag).not.toBe(ALEX);
    expect((await act(ALEX, 'approve', 'jo_b', { 'X-Slancio-Account': tag })).status).toBe(200);
    expect((await act(ALEX, 'unfollow', 'sam_p')).status).toBe(200);
  });
  it('a block made before the delete is still in force after Restore', async () => {
    await linked();
    await act(ALEX, 'block', 'jo_b');
    await del(ALEX);
    await restore(ALEX);
    expect(await found(JO, 'alex')).toEqual([]);
    expect(handles((await mine(ALEX)).blocked)).toEqual(['jo_b']);
  });
  it('"Delete for good" removes the profile, follows and own blocks at once (blocks on them stay), and holds the handle', async () => {
    await linked();
    await act(ALEX, 'block', 'jo_b');
    await act(SAM, 'block', 'alex_k');
    await del(ALEX, true);
    for (const t of ['profiles', 'follows'] as const) expect(JSON.stringify(rows(t))).not.toContain(ALEX);
    // Alex's own block goes; Sam's block on Alex is Sam's, and stays (owner's decision on review B1).
    expect(sqlite.prepare('SELECT blocker, blocked FROM blocks').all()).toEqual([{ blocker: SAM, blocked: ALEX }]);
    expect((await mine(ALEX)).me).toBeNull();
    expect((await mine(ALEX)).paused).toBeUndefined();
    // Held for Alex for 30 days (review S5), by a one-way code: no email is left in any Social table.
    expect((await setMe(JO, { handle: 'alex_k', name: 'Jo' })).status).toBe(409);
    expect(JSON.stringify(rows('held_handles'))).not.toContain(ALEX);
    expect((await mine(KIM)).counts.following).toBe(0);
    expect((await setMe(ALEX, { handle: 'alex_k', name: 'Alex' })).status).toBe(200);
  });
  it('a delete for good during the 7 days removes it all too', async () => {
    await linked();
    await del(ALEX);
    await del(ALEX, true);
    for (const t of ['profiles', 'follows', 'blocks'] as const) expect(JSON.stringify(rows(t))).not.toContain(ALEX);
  });
  it('"Delete for good now" on the restore card removes the hidden profile; a visible one stays', async () => {
    await linked();
    await del(ALEX);
    expect(await eraseKept(ALEX)).toBe(200);
    for (const t of ['profiles', 'follows', 'blocks'] as const) expect(JSON.stringify(rows(t))).not.toContain(ALEX);
    // Sam: delete, set up again, Restore (the new set-up is kept in its place), then erase that: Sam's profile stays.
    await del(SAM);
    expect((await saveMonth(SAM, (await docsOf(SAM)).user)).status).toBe(200);
    expect(await restore(SAM)).toBe(200);
    expect(await eraseKept(SAM)).toBe(200);
    expect((await mine(SAM)).me?.handle).toBe('sam_p');
  });
  it('"Delete for good now" racing a Restore from another phone leaves the restored profile as it is', async () => {
    await linked();
    await del(ALEX);
    const tag = (await docsOf(ALEX)).user as string;
    // Phone 1 taps "Delete for good now" on the card; just before its erase runs, phone 2's Restore lands.
    const { db, env, HOST } = await import('../harness.ts');
    let fired = false;
    const racing: Db = {
      prepare(sql) {
        const st = db.prepare(sql);
        return {
          bind(...v: unknown[]) {
            const b = st.bind(...v);
            if (fired || !/^\s*DELETE FROM kept WHERE user = \?/.test(sql)) return b;
            return {
              ...b,
              async run() {
                fired = true;
                expect(await restore(ALEX)).toBe(200);
                return b.run();
              },
            };
          },
        };
      },
      batch: (list) => db.batch(list),
    };
    const h = new Headers({ 'cf-access-jwt-assertion': jwt[ALEX] as string, Origin: HOST, 'X-Slancio-Account': tag });
    const res = await worker.fetch(new Request(`${HOST}/api/kept`, { method: 'DELETE', headers: h }), {
      ...env,
      DB: racing,
    });
    expect(fired).toBe(true);
    expect(res.status).toBe(403);
    expect((await mine(ALEX)).me?.handle).toBe('alex_k');
    expect(handles((await mine(SAM)).followers)).toEqual(['alex_k']);
  });
  it('the 15-minute run removes it all after 7 days, and not before', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const t0 = Date.parse('2026-12-09T10:00:00Z');
    vi.setSystemTime(t0);
    for (const e of [ALEX, SAM, KIM, JO]) jwt[e] = await token({ email: e });
    await linked();
    await del(ALEX);
    vi.setSystemTime(t0 + KEEP - 60_000);
    for (const e of [ALEX, SAM, KIM, JO]) jwt[e] = await token({ email: e });
    await run();
    expect(rows('profiles')).toHaveLength(4);
    expect((await setMe(JO, { handle: 'alex_k', name: 'Jo' })).status).toBe(409);
    vi.setSystemTime(t0 + KEEP + 1000);
    for (const e of [ALEX, SAM, KIM, JO]) jwt[e] = await token({ email: e });
    // Past the 7 days it can't be restored, even before the run.
    expect(await restore(ALEX)).toBe(404);
    expect(await found(SAM, 'alex')).toEqual([]);
    await run();
    for (const t of ['profiles', 'follows', 'blocks'] as const) expect(JSON.stringify(rows(t))).not.toContain(ALEX);
    // The handle is held for Alex for 30 days from the run (review S5), then free for anyone.
    expect((await setMe(JO, { handle: 'alex_k', name: 'Jo' })).status).toBe(409);
    expect((await mine(SAM)).followers).toEqual([]);
    vi.setSystemTime(t0 + KEEP + 30 * DAY + 2000);
    for (const e of [ALEX, SAM, KIM, JO]) jwt[e] = await token({ email: e });
    expect((await setMe(JO, { handle: 'alex_k', name: 'Jo' })).status).toBe(200);
    vi.useRealTimers();
    for (const e of [ALEX, SAM, KIM, JO]) jwt[e] = await token({ email: e });
  });
  it('deleting again after a new set-up keeps it hidden until the newer copy runs out', async () => {
    await linked();
    await del(ALEX);
    const first = (await mine(ALEX)).paused?.until ?? 0;
    // Nothing set up since: the date stays.
    await del(ALEX);
    expect((await mine(ALEX)).paused?.until).toBe(first);
    // Set up again, then delete again: hidden until the new copy runs out.
    await new Promise((ok) => setTimeout(ok, 5));
    expect((await saveMonth(ALEX, (await docsOf(ALEX)).user)).status).toBe(200);
    await del(ALEX);
    expect((await mine(ALEX)).paused?.until).toBeGreaterThan(first);
  });
  it('a delete with no data kept removes the profile at once: nothing to restore, so not paused (review N3)', async () => {
    await four();
    await follows(ALEX, SAM, 'sam_p', 'alex_k');
    await del(ALEX);
    expect(await found(SAM, 'alex')).toEqual([]);
    expect(await restore(ALEX)).toBe(404);
    expect((await mine(ALEX)).paused).toBeUndefined();
    expect(JSON.stringify(rows('profiles'))).not.toContain(ALEX);
    expect(rows('follows')).toEqual([]);
  });
  it('someone else’s delete never touches your own profile, follows or blocks with others', async () => {
    await linked();
    await act(SAM, 'block', 'jo_b');
    await del(ALEX, true);
    expect((await mine(SAM)).me?.handle).toBe('sam_p');
    expect(handles((await mine(SAM)).blocked)).toEqual(['jo_b']);
  });
});

describe('older app versions and the rest of the server', () => {
  it('stored documents and their format are unchanged: the data API answers exactly as before', async () => {
    // Social needed no new format (8 then); the first run's follow-ups made it 9, the last name 10, your own colour 11, sex 12.
    expect(FMT).toBe(19);
    expect((await saveMonth(ALEX)).status).toBe(200);
    const before = await docsOf(ALEX);
    await four();
    await follows(ALEX, SAM, 'sam_p', 'alex_k');
    await act(ALEX, 'block', 'kim_r');
    const after = await docsOf(ALEX);
    expect(after).toEqual(before);
    expect(Object.keys(after).sort()).toEqual(['docs', 'user']);
    expect(sqlite.prepare('SELECT name FROM docs').all()).toEqual([{ name: 'm-2026-11' }]);
  });
  it('logs no email addresses or handles', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await four();
    await act(ALEX, 'request', 'nobody_here');
    await act(ALEX, 'request', 'alex_k');
    await setMe(SAM, { handle: 'alex_k', name: 'Sam' });
    await act(ALEX, 'request', 'sam_p', { 'X-Slancio-Account': SAM });
    await api(ALEX, '/api/social/p/nobody_here');
    for (let i = 0; i < 31; i++) await find(ALEX, 'sam');
    const lines = log.mock.calls.map((c) => String(c[0]));
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) {
      expect(l).not.toMatch(/@|alex_k|sam_p|nobody_here/i);
      expect(l).toMatch(/"route":"\/api\/social"/);
    }
    log.mockRestore();
  });
  it('the new tables are made on first use, as on a database made before this version', async () => {
    sqlite.exec('DROP TABLE follows; DROP TABLE blocks; DROP TABLE profiles; DROP TABLE held_handles');
    const { _resetSocialTablesForTest } = await import('../../src/worker/socialdb.ts');
    try {
      _resetSocialTablesForTest();
      expect((await mine(ALEX)).me).toBeNull();
      expect((await setMe(ALEX, { handle: 'alex_k', name: 'Alex' })).status).toBe(200);
      expect((await setMe(ALEX, { handle: 'alex_two', name: 'Alex' })).status).toBe(200);
      expect(rows('held_handles')).toHaveLength(1);
      // And a delete, a restore and the run work on such a database before anyone has opened Friends.
      sqlite.exec('DROP TABLE follows; DROP TABLE blocks; DROP TABLE profiles; DROP TABLE held_handles');
      _resetSocialTablesForTest();
      expect((await saveMonth(SAM)).status).toBe(200);
      await del(SAM);
      expect(await restore(SAM)).toBe(200);
      _resetSocialTablesForTest();
      sqlite.exec('DROP TABLE follows; DROP TABLE blocks; DROP TABLE profiles; DROP TABLE held_handles');
      await run();
      expect(rows('profiles')).toEqual([]);
    } finally {
      _resetSocialTablesForTest();
      sqlite.exec(readFileSync(new URL('../../schema.sql', import.meta.url), 'utf8'));
    }
  });
});

describe('first run: is a handle free? (14 Dec)', () => {
  const free = (who: Who, h: string) => api(who, `/api/social/handle?h=${encodeURIComponent(h)}`);
  it('says whether a handle can be taken, before you have a profile, without taking it', async () => {
    await four();
    expect((await api(ALEX, '/api/social')).status).toBe(200);
    sqlite.exec(`DELETE FROM profiles WHERE handle = 'jo_b'`);
    // JO has no profile now: a free handle, a taken one, and nothing is claimed by asking.
    expect(j(await free(JO, 'robin_kerr'))).toEqual({ free: true });
    expect(j(await free(JO, 'sam_p'))).toEqual({ free: false });
    expect(rows('profiles').map((r) => (r as { handle: string }).handle)).not.toContain('robin_kerr');
    // Your own handle is free for you.
    expect(j(await free(SAM, 'sam_p'))).toEqual({ free: true });
  });
  it('a handle held for someone else is not free; a bad or reserved one is refused', async () => {
    await four();
    expect((await setMe(SAM, { handle: 'sam_new', name: 'Sam' })).status).toBe(200);
    expect(j(await free(KIM, 'sam_p'))).toEqual({ free: false });
    for (const h of ['ab', 'Admin', 'admin', '9lives', '', 'x'.repeat(21)]) {
      const r = await free(KIM, h);
      expect(r.status, h).toBe(400);
      expect(j(r).error).toBe('bad handle');
    }
  });
  it('is on the search budget, and only for GET from the app', async () => {
    await four();
    _resetLimitsForTest();
    let last = 0;
    for (let i = 0; i < 40; i++) last = (await free(KIM, `kim_${i}x`)).status;
    expect(last).toBe(429);
    expect((await api(KIM, '/api/social/handle?h=kim_r', { method: 'POST', body: {} })).status).toBe(404);
  });
});
