// Social, stage 1: the fixes from the security review (r1). A block someone placed on you survives your delete (B1). Errors say nothing about whether a handle exists or
// whether someone is in their 7-day undo (S1); no email typed into search reaches the server (S2); the single-statement
// race guards are each proven by a race (S4); a released handle is held for its last owner for 30 days, and a change
// from a list names the follow it was shown (S5); names hold no @-like or invisible characters (N1); reserved handles
// can't be imitated (N2); a profile with nothing kept is erased by a delete, not paused (N3); profile and handle
// look-ups share search's budget (N7); the follow cap says so (N8). Made-up people only.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from '../../src/worker/index.ts';
import { _resetLimitsForTest, type Db, overLimit } from '../../src/worker/api.ts';
import { purgeKept } from '../../src/worker/gen.ts';
import { HOLD_MS, handleOwner } from '../../src/worker/socialdb.ts';
import { FMT } from '../../src/shared/model/carry.ts';
import { call, db, env, HOST, setUpServerTests, sqlite, token } from '../harness.ts';

setUpServerTests();
const DAY = 86_400_000;
const ALEX = 'alex@example.com',
  SAM = 'sam@example.com',
  KIM = 'kim@example.com',
  JO = 'jo@example.com';
type Who = typeof ALEX | typeof SAM | typeof KIM | typeof JO;
const jwt: Record<string, string> = {};
const signIn = async (): Promise<void> => {
  for (const e of [ALEX, SAM, KIM, JO]) jwt[e] = await token({ email: e });
};
beforeAll(signIn);
const TABLES = ['docs', 'kept', 'gens', 'push', 'profiles', 'follows', 'blocks', 'held_handles'];
beforeEach(() => {
  for (const t of TABLES) sqlite.exec(`DELETE FROM ${t}`);
});

/* Every social answer in a test is kept, so each test also checks that none of them holds an email address. */
let answers: string[] = [];
afterEach(async () => {
  if (vi.isFakeTimers()) {
    vi.useRealTimers();
    await signIn();
  }
  for (const a of answers) expect(a).not.toMatch(/example\.com|@[a-z]/i);
  answers = [];
});
async function api(who: Who, path: string, o: { method?: string; body?: unknown; via?: Db } = {}) {
  const r = o.via
    ? await callVia(o.via, who, path, o)
    : await call(path, {
        method: o.method ?? 'GET',
        jwt: jwt[who],
        ...(o.body === undefined ? {} : { body: JSON.stringify(o.body) }),
      });
  answers.push(r.text);
  return r;
}
/** As harness.call, but against another database (one with a race in it). */
async function callVia(via: Db, who: Who, path: string, o: { method?: string; body?: unknown }) {
  const h = new Headers({ 'cf-access-jwt-assertion': jwt[who] as string });
  if (o.body !== undefined) {
    h.set('Content-Type', 'application/json');
    h.set('Origin', HOST);
    h.set('X-Slancio-Account', who);
  }
  const res = await worker.fetch(
    new Request(HOST + path, {
      method: o.method ?? 'GET',
      headers: h,
      body: o.body === undefined ? null : JSON.stringify(o.body),
      duplex: 'half',
    } as RequestInit),
    { ...env, DB: via },
  );
  return { status: res.status, text: await res.text() };
}
const j = (r: { text: string }) => JSON.parse(r.text);
type P = { handle: string; name: string; since?: number };
type Mine = {
  me: { handle: string; name: string; findable: boolean } | null;
  paused?: { until: number };
  requests: P[];
  following: P[];
  followers: P[];
  blocked: P[];
};
const mine = async (who: Who): Promise<Mine> => j(await api(who, '/api/social')) as Mine;
const setMe = (who: Who, body: Record<string, unknown>, via?: Db) =>
  api(who, '/api/social/me', { method: 'PUT', body, ...(via ? { via } : {}) });
const act = (who: Who, what: string, handle: unknown, extra: Record<string, unknown> = {}, via?: Db) =>
  api(who, `/api/social/${what}`, { method: 'POST', body: { handle, ...extra }, ...(via ? { via } : {}) });
const find = (who: Who, q: string) => api(who, `/api/social/search?q=${encodeURIComponent(q)}`);
const handles = (l: P[]) => l.map((x) => x.handle);
async function four(): Promise<void> {
  for (const [who, handle, name] of [
    [ALEX, 'alex_k', 'Alex'],
    [SAM, 'sam_p', 'Sam'],
    [KIM, 'kim_r', 'Kim'],
    [JO, 'jo_b', 'Jo'],
  ] as const)
    expect((await setMe(who, { handle, name })).status).toBe(200);
}
async function follows(a: Who, b: Who, bHandle: string, aHandle: string): Promise<void> {
  expect((await act(a, 'request', bHandle)).status).toBe(200);
  expect((await act(b, 'approve', aHandle)).status).toBe(200);
}
const rows = (t: 'profiles' | 'follows' | 'blocks' | 'held_handles') =>
  sqlite.prepare(t === 'blocks' ? 'SELECT blocker, blocked FROM blocks' : `SELECT * FROM ${t}`).all();
const docsOf = async (who: Who) => JSON.parse((await call('/api/docs', { jwt: jwt[who] })).text);
const saveMonth = async (who: Who) =>
  call('/api/docs/m-2026-11', {
    method: 'PUT',
    jwt: jwt[who],
    body: JSON.stringify({ t: Date.now(), data: { '2026-11-20': { brisk: 30 } }, base: 0, fmt: FMT }),
    headers: { 'X-Slancio-Account': (await docsOf(who)).user as string },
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
/** Same status and the very same bytes. */
const same = (a: { status: number; text: string }, b: { status: number; text: string }, what: string) =>
  expect([a.status, a.text], what).toEqual([b.status, b.text]);

/**
 * The test database, with a change made by someone else landing just before the first statement whose SQL matches:
 * as that statement runs on its own, or at the start of the batch it is part of. So it lands between the route's
 * checks and its write.
 */
function racing(match: RegExp, meanwhile: () => void): { db: Db; fired: () => boolean } {
  let armed = false,
    fired = false;
  const land = (): void => {
    if (armed && !fired) {
      fired = true;
      meanwhile();
    }
  };
  const via: Db = {
    prepare(sql) {
      const st = db.prepare(sql);
      return {
        bind(...v: unknown[]) {
          const b = st.bind(...v);
          if (fired || !match.test(sql)) return b;
          armed = true;
          const run = b.run.bind(b);
          b.run = async () => {
            land();
            return run();
          };
          return b;
        },
      };
    },
    async batch(list) {
      land();
      return db.batch(list);
    },
  };
  return { db: via, fired: () => fired };
}

describe('B1: blocks stick (owner’s decision): a block someone placed on you survives your delete', () => {
  type Left = { left: true; ref: string };
  /** Sam follows Alex; Alex blocks Sam. */
  async function blocked(): Promise<void> {
    await four();
    await follows(SAM, ALEX, 'alex_k', 'sam_p');
    expect((await act(ALEX, 'block', 'sam_p')).status).toBe(200);
    expect(await findHandles(SAM, 'alex')).toEqual([]);
  }
  const findHandles = async (who: Who, q: string) => (j(await find(who, q)).results as P[]).map((x) => x.handle);
  const ways: [string, () => Promise<void>][] = [
    ['deleting for good', () => del(SAM, true)],
    ['a delete with nothing kept', () => del(SAM)],
    [
      'the 7-day run',
      async () => {
        expect((await saveMonth(SAM)).status).toBe(200);
        await del(SAM);
        await purgeKept(db, Date.now() + 7 * DAY + 1000);
      },
    ],
    [
      '"Delete for good now" on the card',
      async () => {
        expect((await saveMonth(SAM)).status).toBe(200);
        await del(SAM);
        const tag = (await docsOf(SAM)).user as string;
        const r = await call('/api/kept', {
          method: 'DELETE',
          jwt: jwt[SAM],
          body: '',
          headers: { 'X-Slancio-Account': tag },
        });
        expect(r.status).toBe(200);
      },
    ],
  ];
  it.each(ways)(
    'after %s and a new handle, the blocked person still can’t find, see or ask the blocker (review R3)',
    async (_, leave) => {
      await blocked();
      await leave();
      expect(JSON.stringify(rows('profiles'))).not.toContain(SAM);
      // Alex still has the block: as someone who left, named by nothing but a random ref.
      const gone = (await mine(ALEX)).blocked as unknown as Left[];
      expect(gone).toEqual([{ left: true, ref: expect.stringMatching(/^[0-9a-f]{32}$/) }]);
      // Sam comes back with a new handle.
      expect((await setMe(SAM, { handle: 'sam_p2', name: 'Sam' })).status).toBe(200);
      expect(await findHandles(SAM, 'alex')).toEqual([]);
      expect(await findHandles(ALEX, 'sam')).toEqual([]);
      same(await act(SAM, 'request', 'alex_k'), await act(SAM, 'request', 'nobody_x'), 'request');
      same(await api(SAM, '/api/social/p/alex_k'), await api(SAM, '/api/social/p/nobody_x'), 'profile');
      expect((await mine(ALEX)).requests).toEqual([]);
      expect(rows('follows')).toEqual([]);
      // Alex's Blocked list shows the person she blocked, as they are now.
      expect((await mine(ALEX)).blocked).toEqual([{ handle: 'sam_p2', name: 'Sam' }]);
    },
  );
  it('Unblock lifts a block on someone who left, by its ref; only your own', async () => {
    await blocked();
    await del(SAM, true);
    const ref = ((await mine(ALEX)).blocked as unknown as Left[])[0]?.ref as string;
    // Kim can't lift Alex's block with it (and is told nothing either way).
    expect((await act(KIM, 'unblock', undefined, { ref })).status).toBe(200);
    expect(rows('blocks')).toEqual([{ blocker: ALEX, blocked: SAM }]);
    for (const bad of ['x', 42, ref.toUpperCase(), `${ref}0`]) {
      const r = await act(ALEX, 'unblock', undefined, { ref: bad });
      expect(r.status, String(bad)).toBe(400);
    }
    expect((await act(ALEX, 'unblock', undefined, { ref })).status).toBe(200);
    expect(rows('blocks')).toEqual([]);
    expect((await mine(ALEX)).blocked).toEqual([]);
    expect((await setMe(SAM, { handle: 'sam_p2', name: 'Sam' })).status).toBe(200);
    expect(await findHandles(SAM, 'alex')).toEqual(['alex_k']);
  });
  it('the blocker’s own delete still takes their blocks with it', async () => {
    await blocked();
    await del(ALEX, true);
    expect(rows('blocks')).toEqual([]);
    expect((await setMe(ALEX, { handle: 'alex_k', name: 'Alex' })).status).toBe(200);
    expect(await findHandles(SAM, 'alex')).toEqual(['alex_k']);
  });
  it('a block on someone paused is kept unseen, as before, and shown again on Restore', async () => {
    await blocked();
    expect((await saveMonth(SAM)).status).toBe(200);
    await del(SAM);
    expect((await mine(ALEX)).blocked).toEqual([]);
    expect(await restore(SAM)).toBe(200);
    expect((await mine(ALEX)).blocked).toEqual([{ handle: 'sam_p', name: 'Sam' }]);
  });
});

describe('S1: errors say nothing about whether a handle exists, or about a delete', () => {
  /** Kim can't be found and has no link with Alex; Jo has blocked Alex; Sam is in his 7-day undo. */
  async function hidden(): Promise<void> {
    await four();
    expect((await setMe(KIM, { handle: 'kim_r', name: 'Kim', findable: false })).status).toBe(200);
    expect((await act(JO, 'block', 'alex_k')).status).toBe(200);
    expect((await saveMonth(SAM)).status).toBe(200);
    await del(SAM);
  }
  it('approve and decline: one body and status for no request, no such handle, hidden, blocking you or paused', async () => {
    await hidden();
    for (const what of ['approve', 'decline']) {
      const none = await act(ALEX, what, 'nobody_x');
      expect(none.status).toBe(404);
      for (const h of ['kim_r', 'jo_b', 'sam_p']) same(await act(ALEX, what, h), none, `${what} ${h}`);
      // Someone Alex can see but who hasn't asked: the same.
      expect((await setMe(KIM, { handle: 'kim_r', name: 'Kim', findable: true })).status).toBe(200);
      same(await act(ALEX, what, 'kim_r'), none, `${what} kim_r, no request`);
      expect((await setMe(KIM, { handle: 'kim_r', name: 'Kim', findable: false })).status).toBe(200);
    }
    // And the rest of the changes, already uniform, stay so.
    for (const what of ['cancel', 'unfollow', 'remove']) {
      const none = await act(ALEX, what, 'nobody_x');
      for (const h of ['kim_r', 'jo_b', 'sam_p']) same(await act(ALEX, what, h), none, `${what} ${h}`);
    }
  });
  it('unblock always answers 200, the same bytes whoever the handle is', async () => {
    await hidden();
    const none = await act(ALEX, 'unblock', 'nobody_x');
    expect(none.status).toBe(200);
    for (const h of ['kim_r', 'jo_b', 'sam_p']) same(await act(ALEX, 'unblock', h), none, h);
    // And it still unblocks.
    expect((await act(ALEX, 'block', 'kim_r', {})).status).toBe(404); // can't see Kim: see below
    expect((await setMe(KIM, { handle: 'kim_r', name: 'Kim', findable: true })).status).toBe(200);
    expect((await act(ALEX, 'block', 'kim_r')).status).toBe(200);
    same(await act(ALEX, 'unblock', 'kim_r'), none, 'a real unblock');
    expect(rows('blocks')).toEqual([{ blocker: JO, blocked: ALEX }]);
  });
  it('block: "not found" unless you could see them (found in search, or a follow or request either way)', async () => {
    await hidden();
    const none = await act(ALEX, 'block', 'nobody_x');
    expect(none.status).toBe(404);
    for (const h of ['kim_r', 'jo_b', 'sam_p']) same(await act(ALEX, 'block', h), none, h);
    expect(rows('blocks')).toEqual([{ blocker: JO, blocked: ALEX }]);
    // Linked by a request (Kim asked Alex), Kim can be blocked though she can't be found.
    expect((await act(KIM, 'request', 'alex_k')).status).toBe(200);
    expect((await act(ALEX, 'block', 'kim_r')).status).toBe(200);
    // Blocking again is still fine: it is your own block.
    expect((await act(ALEX, 'block', 'kim_r')).status).toBe(200);
    expect(handles((await mine(ALEX)).blocked)).toEqual(['kim_r']);
  });
  it('a blocked person gets "not found" from every route, byte for byte as for a handle nobody has', async () => {
    await four();
    await follows(SAM, ALEX, 'alex_k', 'sam_p');
    expect((await act(ALEX, 'block', 'sam_p')).status).toBe(200);
    for (const what of ['request', 'cancel', 'approve', 'decline', 'unfollow', 'remove', 'block', 'unblock'])
      same(await act(SAM, what, 'alex_k'), await act(SAM, what, 'nobody_x'), what);
    same(await api(SAM, '/api/social/p/alex_k'), await api(SAM, '/api/social/p/nobody_x'), 'profile');
    // Sam's unblock didn't lift Alex's block.
    expect(rows('blocks')).toEqual([{ blocker: ALEX, blocked: SAM }]);
  });
  it('"handle taken" with the other routes no longer tells a paused person from anyone hidden', async () => {
    await hidden();
    for (const what of ['approve', 'block', 'unblock'])
      same(await act(ALEX, what, 'sam_p'), await act(ALEX, what, 'kim_r'), what);
  });
});

describe('S2: an email typed into search never reaches the server', () => {
  it('refuses any @ but one at the start: 400, as for a search too short', async () => {
    await four();
    for (const q of ['bob@example.com', 'sam@', '@@sam', '@sam@x', 'sa@m', 'sam＠example', 'sam﹫x']) {
      const r = await find(ALEX, q);
      expect(r.status, q).toBe(400);
      expect(j(r).error).toBe('bad search');
    }
    expect((await find(ALEX, '@sam')).status).toBe(200);
    expect((await find(ALEX, ' @sam ')).status).toBe(200);
  });
});

describe('checked and kept (review R4, R10)', () => {
  it('search takes % and _ literally', async () => {
    await four();
    for (const q of ['%%', '%a', '__']) expect(j(await find(ALEX, q)).results, q).toEqual([]);
    expect(j(await find(ALEX, '_p')).results.map((x: P) => x.handle)).toEqual(['sam_p']);
  });
  it('a paused person’s request is hidden and can’t be approved; Restore brings it back', async () => {
    await four();
    expect((await act(SAM, 'request', 'alex_k')).status).toBe(200);
    expect((await saveMonth(SAM)).status).toBe(200);
    await del(SAM);
    expect((await mine(ALEX)).requests).toEqual([]);
    same(await act(ALEX, 'approve', 'sam_p'), await act(ALEX, 'approve', 'nobody_x'), 'paused');
    expect(await restore(SAM)).toBe(200);
    expect(handles((await mine(ALEX)).requests)).toEqual(['sam_p']);
    expect((await act(ALEX, 'approve', 'sam_p')).status).toBe(200);
  });
});

describe('S4: each single-statement guard holds against a change landing between the checks and the write', () => {
  const INSERT_FOLLOW = /^\s*INSERT INTO follows/;
  it('request: a block landing meanwhile is respected (the block check in the INSERT)', async () => {
    await four();
    const race = racing(INSERT_FOLLOW, () =>
      sqlite.prepare('INSERT INTO blocks (blocker, blocked) VALUES (?, ?)').run(SAM, ALEX),
    );
    const r = await act(ALEX, 'request', 'sam_p', {}, race.db);
    expect(race.fired()).toBe(true);
    same(r, await act(ALEX, 'request', 'nobody_x'), 'not found');
    expect(rows('follows')).toEqual([]);
  });
  it('request: switching off being found meanwhile is respected (the findable check in the INSERT)', async () => {
    await four();
    const race = racing(INSERT_FOLLOW, () =>
      sqlite.prepare('UPDATE profiles SET findable = 0 WHERE user = ?').run(SAM),
    );
    const r = await act(ALEX, 'request', 'sam_p', {}, race.db);
    expect(race.fired()).toBe(true);
    expect(r.status).toBe(404);
    expect(rows('follows')).toEqual([]);
  });
  it('request: the asker’s own delete landing meanwhile is respected (the asker-still-shown check)', async () => {
    await four();
    const race = racing(INSERT_FOLLOW, () =>
      sqlite.prepare('UPDATE profiles SET until = ? WHERE user = ?').run(Date.now() + 7 * DAY, ALEX),
    );
    const r = await act(ALEX, 'request', 'sam_p', {}, race.db);
    expect(race.fired()).toBe(true);
    expect(r.status).toBe(404);
    expect(rows('follows')).toEqual([]);
  });
  it('your handle: a delete landing meanwhile leaves the profile as the delete left it (the not-hidden check)', async () => {
    await four();
    const race = racing(/^\s*UPDATE profiles SET handle/, () =>
      sqlite.prepare('UPDATE profiles SET until = ? WHERE user = ?').run(Date.now() + 7 * DAY, ALEX),
    );
    const r = await setMe(ALEX, { handle: 'alex_new', name: 'Alex' }, race.db);
    expect(race.fired()).toBe(true);
    expect(r.status).toBe(409);
    expect(j(r).error).toBe('paused');
    expect(sqlite.prepare('SELECT handle FROM profiles WHERE user = ?').get(ALEX)).toEqual({ handle: 'alex_k' });
    // Nothing was held for a change that didn't happen.
    expect(rows('held_handles')).toEqual([]);
  });
  it.each([
    ['a new profile', 'INSERT INTO profiles'],
    ['a changed handle', 'UPDATE profiles SET handle'],
  ])('your handle (%s): a hold landing meanwhile is respected (the not-held check in the write)', async (_, sql) => {
    await four();
    if (sql.startsWith('INSERT')) sqlite.prepare('DELETE FROM profiles WHERE user = ?').run(KIM);
    // Someone else took zed_x and let it go again, just after Kim's checks.
    const jo = await handleOwner(JO);
    const race = racing(new RegExp(`^\\s*${sql}`), () =>
      sqlite.prepare('INSERT INTO held_handles (handle, owner, at) VALUES (?, ?, ?)').run('zed_x', jo, Date.now()),
    );
    const r = await setMe(KIM, { handle: 'zed_x', name: 'Kim' }, race.db);
    expect(race.fired()).toBe(true);
    expect(r.status).toBe(409);
    expect(j(r).error).toBe('handle taken');
    expect(JSON.stringify(rows('profiles'))).not.toContain('zed_x');
  });
  it('"Delete for good now": a delete landing between the kept data’s erase and the profile’s leaves the profile', async () => {
    await four();
    await follows(SAM, ALEX, 'alex_k', 'sam_p');
    expect((await saveMonth(ALEX)).status).toBe(200);
    await del(ALEX);
    const tag = (await docsOf(ALEX)).user as string;
    const before = [rows('profiles'), rows('follows')];
    // Another phone's delete moves the generation on just as the Social erase starts.
    const race = racing(/^\s*(INSERT OR REPLACE INTO held_handles|DELETE FROM follows)/, () =>
      sqlite.prepare('UPDATE gens SET gen = gen + 1 WHERE user = ?').run(ALEX),
    );
    const h = new Headers({ 'cf-access-jwt-assertion': jwt[ALEX] as string, Origin: HOST, 'X-Slancio-Account': tag });
    const res = await worker.fetch(new Request(`${HOST}/api/kept`, { method: 'DELETE', headers: h }), {
      ...env,
      DB: race.db,
    });
    expect(race.fired()).toBe(true);
    expect(res.status).toBe(403);
    expect([rows('profiles'), rows('follows')]).toEqual(before);
    expect(rows('held_handles')).toEqual([]);
  });
});

describe('S5: a released handle is held for 30 days, for its last owner only', () => {
  it('a changed handle: nobody else can take it for 30 days; its owner can take it back at once', async () => {
    await four();
    expect((await setMe(SAM, { handle: 'sam_new', name: 'Sam' })).status).toBe(200);
    const r = await setMe(KIM, { handle: 'sam_p', name: 'Kim' });
    expect(r.status).toBe(409);
    expect(j(r).error).toBe('handle taken');
    expect((await mine(KIM)).me?.handle).toBe('kim_r');
    // Sam takes it back: then it is his, and nothing is held for it.
    expect((await setMe(SAM, { handle: 'sam_p', name: 'Sam' })).status).toBe(200);
    expect(JSON.stringify(rows('held_handles'))).not.toContain('"sam_p"');
    expect(JSON.stringify(rows('held_handles'))).toContain('"sam_new"');
  });
  it('a new profile can’t take a held handle either', async () => {
    await four();
    expect((await setMe(SAM, { handle: 'sam_new', name: 'Sam' })).status).toBe(200);
    sqlite.prepare('DELETE FROM profiles WHERE user = ?').run(JO);
    expect((await setMe(JO, { handle: 'sam_p', name: 'Jo' })).status).toBe(409);
    expect((await mine(JO)).me).toBeNull();
  });
  it('after 30 days anyone can take it, and the run clears the hold', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const t0 = Date.parse('2026-12-09T10:00:00Z');
    vi.setSystemTime(t0);
    await signIn();
    await four();
    expect((await setMe(SAM, { handle: 'sam_new', name: 'Sam' })).status).toBe(200);
    vi.setSystemTime(t0 + HOLD_MS - 60_000);
    await signIn();
    expect((await setMe(KIM, { handle: 'sam_p', name: 'Kim' })).status).toBe(409);
    await purgeKept(db, Date.now());
    expect(rows('held_handles')).toHaveLength(1);
    vi.setSystemTime(t0 + HOLD_MS + 1000);
    await signIn();
    await purgeKept(db, Date.now());
    expect(rows('held_handles')).toEqual([]);
    expect((await setMe(KIM, { handle: 'sam_p', name: 'Kim' })).status).toBe(200);
  });
  it('the hold holds no email: a handle, a date and a one-way code', async () => {
    await four();
    expect((await setMe(SAM, { handle: 'sam_new', name: 'Sam' })).status).toBe(200);
    await del(ALEX, true);
    const held = rows('held_handles') as { handle: string; owner: string; at: number }[];
    expect(held.map((x) => x.handle).sort()).toEqual(['alex_k', 'sam_p']);
    expect(JSON.stringify(held)).not.toMatch(/@|example/);
    for (const x of held) expect(x.owner).toMatch(/^[a-f0-9]{64}$/);
    expect(held[0]?.owner).not.toBe(held[1]?.owner);
  });
  it('deleting for good holds the handle too: only its owner can set it up again', async () => {
    await four();
    await del(ALEX, true);
    expect((await setMe(JO, { handle: 'alex_k', name: 'Jo' })).status).toBe(409);
    expect((await setMe(ALEX, { handle: 'alex_k', name: 'Alex' })).status).toBe(200);
  });
  it('the 7-day run holds the handle of a profile it removes', async () => {
    await four();
    expect((await saveMonth(ALEX)).status).toBe(200);
    await del(ALEX);
    await purgeKept(db, Date.now() + 7 * DAY + 1000);
    expect(JSON.stringify(rows('profiles'))).not.toContain(ALEX);
    expect((await setMe(JO, { handle: 'alex_k', name: 'Jo' })).status).toBe(409);
    expect((await setMe(ALEX, { handle: 'alex_k', name: 'Alex' })).status).toBe(200);
  });
  it('lists say when each follow or request began', async () => {
    await four();
    await follows(SAM, ALEX, 'alex_k', 'sam_p');
    await follows(ALEX, KIM, 'kim_r', 'alex_k');
    expect((await act(JO, 'request', 'alex_k')).status).toBe(200);
    const m = await mine(ALEX);
    const created = (a: string, b: string) =>
      (
        sqlite.prepare('SELECT created FROM follows WHERE follower = ? AND followee = ?').get(a, b) as {
          created: number;
        }
      ).created;
    expect(m.followers).toEqual([{ handle: 'sam_p', name: 'Sam', since: created(SAM, ALEX) }]);
    expect(m.following).toEqual([{ handle: 'kim_r', name: 'Kim', since: created(ALEX, KIM) }]);
    expect(m.requests).toEqual([{ handle: 'jo_b', name: 'Jo', since: created(JO, ALEX) }]);
  });
  it.each(['block', 'remove'])(
    '%s from Followers names the follow it was shown: another follow under that handle is "not found"',
    async (what) => {
      await four();
      await follows(SAM, ALEX, 'alex_k', 'sam_p');
      const since = (await mine(ALEX)).followers[0]?.since as number;
      expect(typeof since).toBe('number');
      const none = await act(ALEX, what, 'nobody_x', { since });
      same(await act(ALEX, what, 'sam_p', { since: since + 1 }), none, 'a different follow');
      expect(handles((await mine(ALEX)).followers)).toEqual(['sam_p']);
      expect(rows('blocks')).toEqual([]);
      expect((await act(ALEX, what, 'sam_p', { since })).status).toBe(200);
      expect((await mine(ALEX)).followers).toEqual([]);
    },
  );
  it('unfollow from Following names the follow it was shown', async () => {
    await four();
    await follows(ALEX, SAM, 'sam_p', 'alex_k');
    const since = (await mine(ALEX)).following[0]?.since as number;
    same(await act(ALEX, 'unfollow', 'sam_p', { since: since - 1 }), await act(ALEX, 'unfollow', 'nobody_x'), 'stale');
    expect(handles((await mine(ALEX)).following)).toEqual(['sam_p']);
    expect((await act(ALEX, 'unfollow', 'sam_p', { since })).status).toBe(200);
    expect((await mine(ALEX)).following).toEqual([]);
  });
  it('a handle that changed hands can’t be blocked by mistake from an old list (review R8)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const t0 = Date.parse('2026-12-09T10:00:00Z');
    vi.setSystemTime(t0);
    await signIn();
    await four();
    await follows(SAM, ALEX, 'alex_k', 'sam_p');
    const shown = (await mine(ALEX)).followers[0] as P;
    expect((await setMe(SAM, { handle: 'sam_new', name: 'Sam' })).status).toBe(200);
    // Within 30 days Kim can't take it; after, she can, and she follows Alex too.
    expect((await setMe(KIM, { handle: 'sam_p', name: 'Kim' })).status).toBe(409);
    vi.setSystemTime(t0 + HOLD_MS + 1000);
    await signIn();
    expect((await setMe(KIM, { handle: 'sam_p', name: 'Sam' })).status).toBe(200);
    await follows(KIM, ALEX, 'alex_k', 'sam_p');
    // Alex's screen still shows the old Followers row: Block names that follow, so Kim is not blocked.
    const r = await act(ALEX, 'block', shown.handle, { since: shown.since });
    expect(r.status).toBe(404);
    expect(j(r).error).toBe('not found');
    expect(rows('blocks')).toEqual([]);
    expect(handles((await mine(ALEX)).followers).sort()).toEqual(['sam_new', 'sam_p']);
  });
  it('refuses a "since" that is not a whole number', async () => {
    await four();
    await follows(SAM, ALEX, 'alex_k', 'sam_p');
    for (const since of ['1', 1.5, null, -1, Number.MAX_SAFE_INTEGER + 2]) {
      const r = await act(ALEX, 'remove', 'sam_p', { since });
      expect(r.status, String(since)).toBe(400);
    }
    expect(handles((await mine(ALEX)).followers)).toEqual(['sam_p']);
  });
});

describe('N1: display names', () => {
  it('refuses any @-like character, however it is written', async () => {
    for (const name of ['alex＠example', 'alex﹫x', 'a@b', '＠', 'Alex\u{FE6B}']) {
      const r = await setMe(ALEX, { handle: 'alex_k', name });
      expect(r.status, name).toBe(400);
      expect(j(r).error).toBe('bad name');
    }
    expect(rows('profiles')).toEqual([]);
  });
  it('strips zero-width and direction marks, and refuses a name with nothing else', async () => {
    for (const name of ['​​', '‎', ' ﻿ ', '⁦⁩', '‪‮', '‌‍‏']) {
      const r = await setMe(ALEX, { handle: 'alex_k', name });
      expect(r.status, JSON.stringify(name)).toBe(400);
    }
    expect((await setMe(ALEX, { handle: 'alex_k', name: '‎A​l‏e‪x⁦ K﻿' })).status).toBe(200);
    expect((await mine(ALEX)).me?.name).toBe('Alex K');
  });
});

describe('N2: reserved handles can’t be imitated', () => {
  it('refuses look-alikes of slancio, admin and support, and the other reserved words', async () => {
    const look = ['slancio_team', 's1ancio', 'slanci0_x', 'admin_1', 'a_d_m_i_n', 'adm_in', 'supp0rt', 'sup_p0rt'];
    const words = ['he1p', 'h_e_l_p', 'm_e', 'y0u', 'y_o_u', 'friends_', 'settings_'];
    for (const handle of [...look, ...words, 'admin', 'support', 'slancio']) {
      const r = await setMe(ALEX, { handle, name: 'Alex' });
      expect(r.status, handle).toBe(400);
      expect(j(r).error).toBe('bad handle');
    }
    // Near but not the same: still free.
    for (const handle of ['slancy', 'admiral', 'helper', 'mel', 'youth', 'friend', 'supper'])
      expect((await setMe(ALEX, { handle, name: 'Alex' })).status, handle).toBe(200);
  });
});

describe('N3: a profile with nothing kept is erased by a delete, not paused', () => {
  it('no documents: the profile, its follows and blocks go at once; the handle stays its owner’s to take back', async () => {
    await four();
    await follows(SAM, ALEX, 'alex_k', 'sam_p');
    expect((await act(SAM, 'block', 'jo_b')).status).toBe(200);
    await del(SAM);
    const s = await mine(SAM);
    expect(s.me).toBeNull();
    expect(s.paused).toBeUndefined();
    expect(JSON.stringify([rows('profiles'), rows('follows'), rows('blocks')])).not.toContain(SAM);
    expect(await restore(SAM)).toBe(404);
    expect((await setMe(JO, { handle: 'sam_p', name: 'Jo' })).status).toBe(409);
    expect((await setMe(SAM, { handle: 'sam_p', name: 'Sam' })).status).toBe(200);
  });
  it('with documents kept it is still paused until the kept copy runs out', async () => {
    await four();
    expect((await saveMonth(SAM)).status).toBe(200);
    await del(SAM);
    expect((await mine(SAM)).paused).toBeDefined();
    // Deleting again with nothing set up since: still kept, still paused.
    await del(SAM);
    expect((await mine(SAM)).paused).toBeDefined();
    expect(await restore(SAM)).toBe(200);
    expect((await mine(SAM)).me?.handle).toBe('sam_p');
  });
});

describe('N7: profile and handle look-ups share search’s budget of 30 a minute', () => {
  it('a profile look-up counts: the 31st look-up or search in a minute is refused', async () => {
    await four();
    _resetLimitsForTest(); // choosing the four handles counted too (below)
    for (let i = 0; i < 20; i++) expect((await find(ALEX, 'sam')).status).toBe(200);
    for (let i = 0; i < 10; i++) expect((await api(ALEX, '/api/social/p/sam_p')).status).toBe(200);
    expect((await api(ALEX, '/api/social/p/sam_p')).status).toBe(429);
    expect((await find(ALEX, 'sam')).status).toBe(429);
    // Others, and Alex's other routes, still answer.
    expect((await api(SAM, '/api/social/p/alex_k')).status).toBe(200);
    expect((await api(ALEX, '/api/social')).status).toBe(200);
  });
  it('trying a handle on your profile counts; saving your own again does not', async () => {
    await four();
    _resetLimitsForTest();
    for (let i = 0; i < 29; i++) overLimit(ALEX, 'search');
    expect((await setMe(ALEX, { handle: 'alex_new', name: 'Alex' })).status).toBe(200); // the 30th
    expect((await setMe(ALEX, { handle: 'alex_new', name: 'Alex' })).status).toBe(200); // her own: not counted
    _resetLimitsForTest();
    for (let i = 0; i < 30; i++) overLimit(ALEX, 'search');
    const r = await setMe(ALEX, { handle: 'kim_r', name: 'Alex' });
    expect(r.status).toBe(429);
    expect((await setMe(ALEX, { handle: 'alex_new', name: 'Alex', findable: false })).status).toBe(200);
    expect((await mine(ALEX)).me).toEqual({ handle: 'alex_new', name: 'Alex', findable: false });
  });
});

describe('N8: the follow cap', () => {
  it('says "too many" with 409, and only for someone you could ask', async () => {
    await four();
    expect((await act(JO, 'block', 'alex_k')).status).toBe(200);
    const ins = sqlite.prepare("INSERT INTO follows (follower, followee, status, created) VALUES (?, ?, 'pending', 1)");
    const letters = (i: number) => String.fromCharCode(97 + (i % 26), 97 + (Math.floor(i / 26) % 26));
    for (let i = 0; i < 500; i++) ins.run(ALEX, `ghost${letters(i)}${i}`);
    const r = await act(ALEX, 'request', 'sam_p');
    expect(r.status).toBe(409);
    expect(j(r).error).toBe('too many');
    same(await act(ALEX, 'request', 'jo_b'), await act(ALEX, 'request', 'nobody_x'), 'blocked vs nobody');
  });
});

describe('review r2', () => {
  it('S6: one held handle per person: stepping through ten handles holds only the latest given up (review P4)', async () => {
    await four();
    _resetLimitsForTest();
    const names = ['zoe_h', 'max_h', 'ben_h', 'amy_h', 'ray_h', 'eve_h', 'liz_h', 'ian_h', 'joe_h', 'kat_h'];
    for (const n of names) expect((await setMe(ALEX, { handle: n, name: 'Alex' })).status, n).toBe(200);
    expect((await setMe(ALEX, { handle: 'alex_k', name: 'Alex' })).status).toBe(200);
    // Only the handle Alex gave up last is held, and only one hold is hers.
    expect((rows('held_handles') as { handle: string }[]).map((x) => x.handle)).toEqual(['kat_h']);
    _resetLimitsForTest();
    const refused: string[] = [];
    for (const n of names) {
      const r = await setMe(KIM, { handle: n, name: 'Kim' });
      if (r.status === 409) refused.push(n);
      else expect(r.status, n).toBe(200);
    }
    expect(refused).toEqual(['kat_h']);
  });
  it('S6: a removal holds only the person’s current handle, not one held before', async () => {
    await four();
    expect((await setMe(SAM, { handle: 'sam_new', name: 'Sam' })).status).toBe(200);
    await del(SAM, true);
    expect((rows('held_handles') as { handle: string }[]).map((x) => x.handle)).toEqual(['sam_new']);
    expect((await setMe(KIM, { handle: 'sam_p', name: 'Kim' })).status).toBe(200);
  });
  it('S6: other people’s holds are untouched', async () => {
    await four();
    expect((await setMe(SAM, { handle: 'sam_new', name: 'Sam' })).status).toBe(200);
    expect((await setMe(ALEX, { handle: 'alex_new', name: 'Alex' })).status).toBe(200);
    expect((await setMe(ALEX, { handle: 'alex_3rd', name: 'Alex' })).status).toBe(200);
    expect((rows('held_handles') as { handle: string }[]).map((x) => x.handle).sort()).toEqual(['alex_new', 'sam_p']);
  });
  it('names made only of blank-looking fillers are refused; with letters they are kept', async () => {
    for (const name of ['ㅤ', '⠀⠀', 'ᅟ', 'ᅠ', 'ﾠ', ' ㅤ ⠀ ', '​ㅤ']) {
      const r = await setMe(ALEX, { handle: 'alex_k', name });
      expect(r.status, JSON.stringify(name)).toBe(400);
      expect(j(r).error).toBe('bad name');
    }
    expect((await setMe(ALEX, { handle: 'alex_k', name: 'Alex' })).status).toBe(200);
  });
  it('reserved handles read with 1 as i or l, 0 as o, 5 as s, 3 as e and 4 as a', async () => {
    for (const handle of [
      'adm1n',
      'sett1ngs',
      'fr1ends',
      'slancl0',
      'h3lp',
      'y_0_u',
      'sl4ncio',
      'supp0rt_1',
      's_1ancio',
    ]) {
      const r = await setMe(ALEX, { handle, name: 'Alex' });
      expect(r.status, handle).toBe(400);
      expect(j(r).error).toBe('bad handle');
    }
    for (const handle of ['adm1ral', 'he1per', 'a1ex_k', 'jo_b4', 'fr1end'])
      expect((await setMe(ALEX, { handle, name: 'Alex' })).status, handle).toBe(200);
  });
});
