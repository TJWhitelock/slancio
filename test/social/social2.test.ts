// Social, stage 2, on the server: "What I share" and the weekly card. The owner's app sends its own card; the server
// checks it strictly, keeps only the areas switched on, and shows it only to the owner's approved followers (and the
// owner), with no block either way, while neither is paused or deleted, and only for the current week. One permission
// function (cards.ts readCards) answers every read. No answer ever holds an email. Made-up people only.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from '../../src/worker/index.ts';
import { _resetLimitsForTest } from '../../src/worker/api.ts';
import { readCards, weekNow } from '../../src/worker/cards.ts';
import { FMT } from '../../src/shared/model/carry.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { type Card, parseCard, SHARE_OFF, type Share } from '../../src/shared/social.ts';
/** Finished workouts and the week's study target on (the page's defaults before 17 Dec; now off until chosen). */
const WT: Share = { ...SHARE_OFF, workouts: true, target: true };
import { call, db, env, setUpServerTests, sqlite, token } from '../harness.ts';

setUpServerTests();
const ALEX = 'alex@example.com',
  SAM = 'sam@example.com',
  KIM = 'kim@example.com',
  JO = 'jo@example.com';
type Who = typeof ALEX | typeof SAM | typeof KIM | typeof JO;
const jwt: Record<string, string> = {};
const sign = async (): Promise<void> => {
  for (const e of [ALEX, SAM, KIM, JO]) jwt[e] = await token({ email: e });
};
beforeAll(sign);
const TABLES = ['docs', 'kept', 'gens', 'push', 'profiles', 'follows', 'blocks', 'held_handles', 'shares', 'cards'];
beforeEach(async () => {
  // The tables are made on first use; the first test makes them.
  await call('/api/social', { jwt: jwt[ALEX] });
  for (const t of TABLES) sqlite.exec(`DELETE FROM ${t}`);
  _resetLimitsForTest();
});

/* Every answer in a test is kept, so each test also checks that none of them holds an email address. */
let answers: string[] = [];
afterEach(() => {
  vi.useRealTimers();
  for (const a of answers) {
    expect(a).not.toContain('example.com');
    expect(a).not.toContain('@');
  }
  answers = [];
});
async function api(
  who: Who,
  path: string,
  o: { method?: string; body?: unknown; headers?: Record<string, string> } = {},
) {
  const r = await call(path, {
    method: o.method ?? 'GET',
    jwt: jwt[who],
    ...(o.body === undefined ? {} : { body: typeof o.body === 'string' ? o.body : JSON.stringify(o.body) }),
    ...(o.headers ? { headers: o.headers } : {}),
  });
  answers.push(r.text);
  return r;
}
const j = (r: { text: string }) => JSON.parse(r.text);
const setMe = (who: Who, handle: string, name: string) =>
  api(who, '/api/social/me', { method: 'PUT', body: { handle, name } });
const act = (who: Who, what: string, handle: string) =>
  api(who, `/api/social/${what}`, { method: 'POST', body: { handle } });
async function four(): Promise<void> {
  for (const [who, handle, name] of [
    [ALEX, 'alex_k', 'Alex'],
    [SAM, 'sam_p', 'Sam'],
    [KIM, 'kim_r', 'Kim'],
    [JO, 'jo_b', 'Jo'],
  ] as const)
    expect((await setMe(who, handle, name)).status).toBe(200);
}
async function follows(a: Who, b: Who, bHandle: string, aHandle: string): Promise<void> {
  expect((await act(a, 'request', bHandle)).status).toBe(200);
  expect((await act(b, 'approve', aHandle)).status).toBe(200);
}
const ALL: Share = { workouts: true, tops: true, target: true, names: true, protein: true };
const share = (who: Who, s: unknown, headers?: Record<string, string>) =>
  api(who, '/api/social/share', { method: 'PUT', body: s, ...(headers ? { headers } : {}) });
const putCard = (who: Who, c: unknown, headers?: Record<string, string>) =>
  api(who, '/api/social/card', { method: 'PUT', body: c, ...(headers ? { headers } : {}) });
/** A card for this week with every area. */
const full = (week = weekNow()): Card => ({
  week,
  workouts: { n: 3, last: { name: 'Lower A', d: week, mins: 52 } },
  tops: [{ name: 'Squat', w: 80, r: 5 }],
  target: true,
  names: { hit: ['Practice Exam'], done: [{ plan: 'Practice Exam', exam: 'Part A', d: week }] },
  protein: { days: 4 },
});
/** What `viewer` is shown of the person with `handle` on their profile: the card, null for nothing, or the status. */
async function seen(viewer: Who, handle: string): Promise<Card | null | number> {
  const r = await api(viewer, `/api/social/p/${handle}`);
  if (r.status !== 200) return r.status;
  return (j(r).profile.card ?? null) as Card | null;
}
/** The cards of everyone `viewer` follows, by handle, as Friends gets them. */
async function cards(viewer: Who): Promise<Record<string, Card | null> | number> {
  const r = await api(viewer, '/api/social/cards');
  if (r.status !== 200) return r.status;
  return Object.fromEntries((j(r).cards as { handle: string; card: Card | null }[]).map((x) => [x.handle, x.card]));
}
/** Sam shares everything and has sent a full card; Alex follows Sam (approved). */
async function samShares(s: Share = ALL): Promise<void> {
  await four();
  await follows(ALEX, SAM, 'sam_p', 'alex_k');
  expect((await share(SAM, s)).status).toBe(200);
  expect((await putCard(SAM, full())).status).toBe(200);
}

/* The data API, for deleting and restoring. */
const docsOf = async (who: Who) => JSON.parse((await call('/api/docs', { jwt: jwt[who] })).text);
const saveMonth = async (who: Who) => {
  const tag = (await docsOf(who)).user as string;
  const r = await call('/api/docs/m-2026-11', {
    method: 'PUT',
    jwt: jwt[who],
    body: JSON.stringify({ t: Date.now(), data: { '2026-11-20': { brisk: 30 } }, base: 0, fmt: FMT }),
    headers: { 'X-Slancio-Account': tag },
  });
  expect(r.status).toBe(200);
};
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
async function run(): Promise<void> {
  const jobs: Promise<unknown>[] = [];
  await worker.scheduled({}, env, { waitUntil: (p) => void jobs.push(p) });
  await Promise.all(jobs);
}
const rowsOf = (t: 'shares' | 'cards', user: string) => sqlite.prepare(`SELECT * FROM ${t} WHERE user = ?`).all(user);

describe('What I share', () => {
  it('is nothing until saved, then exactly the five switches as saved', async () => {
    await four();
    expect(j(await api(ALEX, '/api/social/share'))).toEqual({ share: null });
    const r = await share(ALEX, WT);
    expect(r.status).toBe(200);
    expect(j(r)).toEqual({ share: WT });
    expect(j(await api(ALEX, '/api/social/share'))).toEqual({ share: WT });
    expect((await share(ALEX, { ...WT, protein: true })).status).toBe(200);
    expect(j(await api(ALEX, '/api/social/share')).share.protein).toBe(true);
  });
  it('refuses anything else: another key, a missing one, a string, too large, not JSON, another site or account', async () => {
    await four();
    for (const bad of [
      { ...ALL, weight: true },
      { ...ALL, user: SAM.replace('@example.com', '') },
      { workouts: true },
      { ...ALL, tops: 'on' },
      [true],
      'all',
    ])
      expect((await share(ALEX, bad)).status, JSON.stringify(bad)).toBe(400);
    expect((await share(ALEX, `{"x":"${'a'.repeat(2000)}"}`)).status).toBe(413);
    expect((await share(ALEX, '{not json')).status).toBe(400);
    expect((await share(ALEX, ALL, { Origin: 'https://evil.example.net' })).status).toBe(403);
    expect((await share(ALEX, ALL, { 'X-Slancio-Account': SAM })).status).toBe(403);
    expect((await share(ALEX, ALL, { 'Content-Type': 'text/plain' })).status).toBe(415);
    expect(rowsOf('shares', ALEX)).toEqual([]);
  });
  it('needs a profile, not paused', async () => {
    expect((await share(ALEX, ALL)).status).toBe(409);
    expect((await api(ALEX, '/api/social/share')).status).toBe(409);
  });
});

describe('the card, as sent', () => {
  it('is taken for this week, with every area on the list', async () => {
    await samShares();
    expect(await seen(ALEX, 'sam_p')).toEqual(full());
  });
  it('is refused with extra keys, values out of range, another week, too large, or not JSON', async () => {
    await four();
    await share(SAM, ALL);
    const w = weekNow();
    for (const bad of [
      { ...full(), weight: 70 },
      { ...full(), meals: ['Bean chilli'] },
      { ...full(), workouts: { n: 3, last: { name: 'Lower A', d: w }, kg: 900 } },
      { ...full(), protein: { days: 9 } },
      { ...full(), tops: [{ name: 'Squat', w: -5, r: 5 }] },
      { ...full(), tops: [{ name: 'x'.repeat(41), w: 80, r: 5 }] },
      { ...full(), names: { hit: ['alexorg@example.com'] } },
      { ...full(), week: addD(w, -7) },
      { ...full(), week: addD(w, 7) },
      { ...full(w), workouts: { n: 1, last: { name: 'Lower A', d: addD(w, -1) } } },
      { workouts: full().workouts },
      [full()],
      'card',
    ])
      expect((await putCard(SAM, bad)).status, JSON.stringify(bad)).toBe(400);
    expect((await putCard(SAM, '{not json')).status).toBe(400);
    expect((await putCard(SAM, { ...full(), tops: [{ name: 'S', w: 1, r: 1 }], pad: 'x'.repeat(2100) })).status).toBe(
      413,
    );
    expect(rowsOf('cards', SAM)).toEqual([]);
  });
  it('is only ever your own: another person named in it is an extra key, and another account is refused', async () => {
    await four();
    await share(SAM, ALL);
    await share(ALEX, ALL);
    expect((await putCard(SAM, { ...full(), handle: 'alex_k' })).status).toBe(400);
    expect((await putCard(SAM, { ...full(), user: 'alex' })).status).toBe(400);
    // Sam's sign-in, Alex's account in the header: refused, and Alex has no card.
    expect((await putCard(SAM, full(), { 'X-Slancio-Account': ALEX })).status).toBe(403);
    expect(rowsOf('cards', ALEX)).toEqual([]);
    expect((await putCard(SAM, full(), { Origin: 'https://evil.example.net' })).status).toBe(403);
    expect((await putCard(SAM, full(), { 'Content-Type': 'text/plain' })).status).toBe(415);
  });
  it('needs a profile, not paused, and the switches saved', async () => {
    expect((await putCard(SAM, full())).status).toBe(409);
    await four();
    expect((await putCard(SAM, full())).status).toBe(409);
    expect(rowsOf('cards', SAM)).toEqual([]);
  });
  it('is stored with only the areas switched on', async () => {
    await samShares(WT);
    const stored = JSON.parse((rowsOf('cards', SAM)[0] as { data: string }).data) as Card;
    expect(Object.keys(stored).sort()).toEqual(['target', 'week', 'workouts']);
  });
  it('from a phone whose copy is from before a delete or restore is refused', async () => {
    await four();
    await saveMonth(SAM);
    await share(SAM, ALL);
    await del(SAM);
    expect(await restore(SAM)).toBe(200);
    // The plain account name is from before both: refused as "wrong account".
    const r = await putCard(SAM, full(), { 'X-Slancio-Account': SAM });
    expect(r.status).toBe(403);
    expect(j(r)).toEqual({ error: 'wrong account' });
  });
  it('has a budget of its own: 20 a minute', async () => {
    await four();
    await share(SAM, ALL);
    const got: number[] = [];
    for (let i = 0; i < 21; i++) got.push((await putCard(SAM, full())).status);
    expect(got.slice(0, 20).every((s) => s === 200)).toBe(true);
    expect(got[20]).toBe(429);
  });
});

describe('who may see a card', () => {
  it('an approved follower: yes; not following, asked and waiting, or following the other way: no', async () => {
    await samShares();
    expect(await seen(ALEX, 'sam_p')).toEqual(full());
    expect(await cards(ALEX)).toEqual({ sam_p: full() });
    // Kim doesn't follow Sam: the profile, but no card.
    expect(await seen(KIM, 'sam_p')).toBeNull();
    expect(await cards(KIM)).toEqual({});
    // Jo has asked and is waiting.
    await act(JO, 'request', 'sam_p');
    expect(await seen(JO, 'sam_p')).toBeNull();
    expect(await cards(JO)).toEqual({});
    // The permission check itself says no to a request still waiting, whatever asks it.
    expect(await readCards(db, JO, { handle: 'sam_p' })).toEqual([]);
    expect(await readCards(db, ALEX, { handle: 'sam_p' })).toEqual([{ handle: 'sam_p', card: full() }]);
    // Sam follows Kim, so Kim is linked to Sam, but Kim doesn't follow Sam.
    await follows(SAM, KIM, 'kim_r', 'sam_p');
    expect(await seen(KIM, 'sam_p')).toBeNull();
    expect(await cards(KIM)).toEqual({});
  });
  it('the owner: yes, through the same function', async () => {
    await samShares();
    expect(await readCards(db, SAM, { handle: 'sam_p' })).toEqual([{ handle: 'sam_p', card: full() }]);
    expect(await readCards(db, KIM, { handle: 'sam_p' })).toEqual([]);
  });
  it('a block either way ends it', async () => {
    await samShares();
    await act(SAM, 'block', 'alex_k');
    expect(await seen(ALEX, 'sam_p')).toBe(404);
    expect(await cards(ALEX)).toEqual({});
    expect(await readCards(db, ALEX, { handle: 'sam_p' })).toEqual([]);
    await act(SAM, 'unblock', 'alex_k');
    await follows(ALEX, SAM, 'sam_p', 'alex_k');
    expect(await seen(ALEX, 'sam_p')).toEqual(full());
    // Alex blocks Sam: Alex no longer follows (the block ended it), and sees nothing.
    await act(ALEX, 'block', 'sam_p');
    expect(await cards(ALEX)).toEqual({});
    expect(await readCards(db, ALEX, { handle: 'sam_p' })).toEqual([]);
    // Even a follow row put back by hand doesn't get past a block.
    sqlite
      .prepare("INSERT INTO follows (follower, followee, status, created) VALUES (?, ?, 'approved', 1)")
      .run(ALEX, SAM);
    expect(await readCards(db, ALEX, { handle: 'sam_p' })).toEqual([]);
    sqlite.exec('DELETE FROM blocks');
    sqlite.prepare('INSERT INTO blocks (blocker, blocked) VALUES (?, ?)').run(SAM, ALEX);
    expect(await readCards(db, ALEX, { handle: 'sam_p' })).toEqual([]);
    expect(await readCards(db, ALEX, 'following')).toEqual([]);
  });
  it('unfollow and remove end it at once', async () => {
    await samShares();
    await act(ALEX, 'unfollow', 'sam_p');
    expect(await seen(ALEX, 'sam_p')).toBeNull();
    expect(await cards(ALEX)).toEqual({});
    await follows(ALEX, SAM, 'sam_p', 'alex_k');
    expect(await seen(ALEX, 'sam_p')).toEqual(full());
    await act(SAM, 'remove', 'alex_k');
    expect(await seen(ALEX, 'sam_p')).toBeNull();
    expect(await cards(ALEX)).toEqual({});
  });
  it('the owner paused (deleted, kept 7 days): nothing; Restore brings sharing back with a new card', async () => {
    await four();
    await saveMonth(SAM);
    await follows(ALEX, SAM, 'sam_p', 'alex_k');
    await share(SAM, ALL);
    await putCard(SAM, full());
    await del(SAM);
    expect(await seen(ALEX, 'sam_p')).toBe(404);
    expect(await cards(ALEX)).toEqual({});
    expect(await readCards(db, ALEX, { handle: 'sam_p' })).toEqual([]);
    // The card went with the data; the switches wait for Restore.
    expect(rowsOf('cards', SAM)).toEqual([]);
    expect(rowsOf('shares', SAM)).toHaveLength(1);
    // While paused, Sam can't send a card or change what is shared.
    const tag = (await docsOf(SAM)).user as string;
    expect((await putCard(SAM, full(), { 'X-Slancio-Account': tag })).status).toBe(409);
    expect((await share(SAM, ALL, { 'X-Slancio-Account': tag })).status).toBe(409);
    expect(await restore(SAM)).toBe(200);
    expect(await seen(ALEX, 'sam_p')).toBeNull();
    const now = (await docsOf(SAM)).user as string;
    expect((await putCard(SAM, full(), { 'X-Slancio-Account': now })).status).toBe(200);
    expect(await seen(ALEX, 'sam_p')).toEqual(full());
  });
  it('the viewer paused: nothing', async () => {
    await samShares();
    await saveMonth(ALEX);
    await del(ALEX);
    expect(await seen(ALEX, 'sam_p')).toBe(409);
    expect(await cards(ALEX)).toBe(409);
    expect(await readCards(db, ALEX, { handle: 'sam_p' })).toEqual([]);
  });
  it('the owner deleted for good, the restore card’s erase, and the 7-day run: card and switches gone', async () => {
    await samShares();
    await saveMonth(SAM);
    await del(SAM, true);
    expect([rowsOf('cards', SAM), rowsOf('shares', SAM)]).toEqual([[], []]);
    expect(await seen(ALEX, 'sam_p')).toBe(404);

    await setMe(SAM, 'sam_p', 'Sam');
    await follows(ALEX, SAM, 'sam_p', 'alex_k');
    await share(SAM, ALL);
    await saveMonth(SAM);
    await putCard(SAM, full(), { 'X-Slancio-Account': (await docsOf(SAM)).user as string });
    await del(SAM);
    expect(rowsOf('shares', SAM)).toHaveLength(1);
    expect(await eraseKept(SAM)).toBe(200);
    expect([rowsOf('cards', SAM), rowsOf('shares', SAM)]).toEqual([[], []]);

    await setMe(KIM, 'kim_r', 'Kim');
    await follows(ALEX, KIM, 'kim_r', 'alex_k');
    await share(KIM, ALL);
    await saveMonth(KIM);
    await putCard(KIM, full());
    await del(KIM);
    expect(rowsOf('shares', KIM)).toHaveLength(1);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 8 * 86_400_000);
    await run();
    expect([rowsOf('cards', KIM), rowsOf('shares', KIM)]).toEqual([[], []]);
  });
  it('a delete with nothing to keep: card and switches go at once', async () => {
    await samShares();
    await del(SAM);
    expect([rowsOf('cards', SAM), rowsOf('shares', SAM)]).toEqual([[], []]);
  });
});

describe('the switches, read at once', () => {
  it('switching an area off hides it at once, from every read; on again, a new card brings it back', async () => {
    await samShares();
    for (const k of ['workouts', 'tops', 'target', 'names', 'protein'] as const) {
      expect((await share(SAM, { ...ALL, [k]: false })).status).toBe(200);
      const p = (await seen(ALEX, 'sam_p')) as Card,
        l = ((await cards(ALEX)) as Record<string, Card>).sam_p as Card;
      expect(p[k], k).toBeUndefined();
      expect(l[k], k).toBeUndefined();
      // And off in what is stored, too.
      expect(JSON.parse((rowsOf('cards', SAM)[0] as { data: string }).data)[k], k).toBeUndefined();
      await share(SAM, ALL);
      await putCard(SAM, full());
    }
    // The target off: the plans that hit it go too, even with names on.
    await share(SAM, { ...ALL, target: false });
    expect(((await seen(ALEX, 'sam_p')) as Card).names).toEqual({ done: full().names?.done });
    // Everything off: nothing.
    await share(SAM, SHARE_OFF);
    expect(await seen(ALEX, 'sam_p')).toBeNull();
    expect(await cards(ALEX)).toEqual({ sam_p: null });
  });
  it('re-filters at read time, even if what is stored has more (an old card, or a change landing meanwhile)', async () => {
    await samShares(WT);
    sqlite.prepare('UPDATE cards SET data = ? WHERE user = ?').run(JSON.stringify(full()), SAM);
    expect(await seen(ALEX, 'sam_p')).toEqual({ week: weekNow(), workouts: full().workouts, target: true });
    // A stored card that no longer reads as a card at all shows nothing.
    sqlite.prepare('UPDATE cards SET data = ? WHERE user = ?').run('{"week":1', SAM);
    expect(await seen(ALEX, 'sam_p')).toBeNull();
    sqlite.prepare('UPDATE cards SET data = ? WHERE user = ?').run(JSON.stringify({ ...full(), weight: 70 }), SAM);
    expect(await seen(ALEX, 'sam_p')).toBeNull();
    // Switches missing (never saved): nothing, whatever is stored.
    sqlite.prepare('UPDATE cards SET data = ? WHERE user = ?').run(JSON.stringify(full()), SAM);
    sqlite.exec('DELETE FROM shares');
    expect(await seen(ALEX, 'sam_p')).toBeNull();
  });
});

describe('the week', () => {
  it('a card from last week shows nothing this week, never last week’s numbers as this week’s', async () => {
    await samShares();
    sqlite
      .prepare('UPDATE cards SET week = ?, data = ? WHERE user = ?')
      .run(addD(weekNow(), -7), JSON.stringify(full(addD(weekNow(), -7))), SAM);
    expect(await seen(ALEX, 'sam_p')).toBeNull();
    expect(await cards(ALEX)).toEqual({ sam_p: null });
  });
  it('when the week turns, the card sent last week shows nothing until a new one comes', async () => {
    await samShares();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${addD(weekNow(), 7)}T09:00:00Z`));
    await sign();
    expect(await seen(ALEX, 'sam_p')).toBeNull();
    expect(await cards(ALEX)).toEqual({ sam_p: null });
    // Last week's card can't be sent again now.
    expect((await putCard(SAM, full(addD(weekNow(), -7)))).status).toBe(400);
    expect((await putCard(SAM, full())).status).toBe(200);
    expect(await seen(ALEX, 'sam_p')).toEqual(full());
  });
  it('the week is London’s: Sunday 23:30 in summer time is still that week', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // Sunday 5 July 2026, 23:30 in London is 22:30 UTC.
    vi.setSystemTime(new Date('2026-07-05T22:30:00Z'));
    expect(weekNow()).toBe('2026-06-29');
    vi.setSystemTime(new Date('2026-07-05T23:30:00Z'));
    expect(weekNow()).toBe('2026-07-06');
  });
});

describe('a change landing meanwhile', () => {
  /** Runs `sql` once, just before the first statement starting with `before` (a delete or restore landing between a
   *  route's checks and its write). */
  async function between<T>(before: string, sql: string, act: () => Promise<T>): Promise<T> {
    const prep = db.prepare.bind(db);
    let done = false;
    db.prepare = (q: string) => {
      if (!done && q.trimStart().startsWith(before)) {
        done = true;
        sqlite.exec(sql);
      }
      return prep(q);
    };
    try {
      return await act();
    } finally {
      db.prepare = prep;
    }
  }
  it('a card sent as a delete pauses the profile is not stored', async () => {
    await four();
    await share(SAM, ALL);
    await between(
      'INSERT INTO cards',
      `UPDATE profiles SET until = ${Date.now() + 86_400_000} WHERE handle = 'sam_p'`,
      () => putCard(SAM, full()),
    );
    expect(rowsOf('cards', SAM)).toEqual([]);
  });
  it('a card sent as a delete and restore land is not stored (the generation moved on)', async () => {
    await four();
    await share(SAM, ALL);
    await between('INSERT INTO cards', `INSERT INTO gens (user, gen) VALUES ('${SAM}', 2)`, () => putCard(SAM, full()));
    expect(rowsOf('cards', SAM)).toEqual([]);
  });
  /** The areas of Sam's stored card (what D1 holds, not what a follower is shown). */
  const storedAreas = (): string[] => {
    const [row] = rowsOf('cards', SAM) as { data: string }[];
    return row ? Object.keys(JSON.parse(row.data) as object).sort() : [];
  };
  it('a card sent as top sets are switched off is stored without them', async () => {
    await four();
    await share(SAM, ALL);
    // The switches are read, then tops goes off, then the card is written.
    await between('INSERT INTO cards', `UPDATE shares SET tops = 0 WHERE user = '${SAM}'`, () => putCard(SAM, full()));
    expect(storedAreas()).not.toContain('tops');
    expect(storedAreas()).toContain('workouts');
  });
  it('top sets switched off as a card lands: the stored card loses them all the same', async () => {
    await four();
    await share(SAM, ALL);
    await putCard(SAM, full());
    // A card (sent with tops on) is stored just as the switch-off is being saved.
    await between(
      'INSERT INTO shares',
      `UPDATE cards SET data = '${JSON.stringify(full())}', updated = updated + 1 WHERE user = '${SAM}'`,
      () => share(SAM, { ...ALL, tops: false }),
    );
    expect(storedAreas()).not.toContain('tops');
    expect(storedAreas()).toContain('workouts');
  });
  it('switching the study target off takes the plans that hit it off the stored card; names off takes all names', async () => {
    await four();
    await share(SAM, ALL);
    await putCard(SAM, full());
    await share(SAM, { ...ALL, target: false });
    const [a] = rowsOf('cards', SAM) as { data: string }[];
    const c = JSON.parse(a?.data ?? '{}') as Card;
    expect(c.target).toBeUndefined();
    expect(c.names?.hit).toBeUndefined();
    await share(SAM, { ...ALL, target: false, names: false });
    expect(storedAreas()).not.toContain('names');
  });
  it('plans that hit the target were all the names: switching the target off takes names away whole, never an empty {}', async () => {
    await samShares();
    await putCard(SAM, { ...full(), names: { hit: ['Practice Exam'] } });
    await share(SAM, { ...ALL, target: false });
    const [a] = rowsOf('cards', SAM) as { data: string }[];
    const c = JSON.parse(a?.data ?? '{}') as Card;
    expect(c).not.toHaveProperty('names');
    // The card is still a good card, so its workouts still show.
    expect(parseCard(c, weekNow())).not.toBeNull();
    expect((await seen(ALEX, 'sam_p')) as Card).toHaveProperty('workouts');
  });
  it('a stored card that is not good JSON is dropped when the switches are saved, never an error', async () => {
    await four();
    await share(SAM, ALL);
    await putCard(SAM, full());
    sqlite.prepare("UPDATE cards SET data = '{not json' WHERE user = ?").run(SAM);
    expect((await share(SAM, { ...ALL, tops: false })).status).toBe(200);
    expect(rowsOf('cards', SAM)).toEqual([]);
  });
  it('switches saved as a delete pauses the profile are not stored', async () => {
    await four();
    await between(
      'INSERT INTO shares',
      `UPDATE profiles SET until = ${Date.now() + 86_400_000} WHERE handle = 'sam_p'`,
      () => share(SAM, ALL),
    );
    expect(rowsOf('shares', SAM)).toEqual([]);
  });
});

describe('budgets and answers', () => {
  it('the profile with its card is on search’s budget; Friends’ cards on the read budget', async () => {
    await samShares();
    _resetLimitsForTest();
    const got: number[] = [];
    for (let i = 0; i < 31; i++) got.push((await api(ALEX, '/api/social/p/sam_p')).status);
    expect(got.indexOf(429)).toBe(30);
    _resetLimitsForTest();
    const list: number[] = [];
    for (let i = 0; i < 61; i++) list.push((await api(ALEX, '/api/social/cards')).status);
    expect(list.indexOf(429)).toBe(60);
  });
  it('unknown methods and paths are "not found"', async () => {
    await four();
    for (const [m, p] of [
      ['POST', '/api/social/share'],
      ['GET', '/api/social/card'],
      ['DELETE', '/api/social/card'],
      ['PUT', '/api/social/cards'],
      ['GET', '/api/social/cards/sam_p'],
    ] as const)
      expect((await api(ALEX, p, { method: m, ...(m === 'GET' ? {} : { body: {} }) })).status, `${m} ${p}`).toBe(404);
  });
  it('no answer, error or log line holds an email, and the documents are never read for anyone else', async () => {
    const logs: string[] = [];
    const spy = vi.spyOn(console, 'log').mockImplementation((s: unknown) => void logs.push(String(s)));
    await samShares();
    await putCard(SAM, { ...full(), weight: 1 });
    await api(ALEX, '/api/social/p/sam_p');
    await api(ALEX, '/api/social/cards');
    spy.mockRestore();
    for (const l of logs) expect(l).not.toContain('example.com');
    // The card routes read no documents: only Sam's own app built Sam's card.
    const reads: string[] = [];
    const prep = db.prepare.bind(db);
    db.prepare = (sql: string) => {
      reads.push(sql);
      return prep(sql);
    };
    try {
      await api(ALEX, '/api/social/p/sam_p');
      await api(ALEX, '/api/social/cards');
      await putCard(SAM, full());
    } finally {
      db.prepare = prep;
    }
    expect(reads.filter((s) => /\b(docs|kept)\b/.test(s) && !/gens/.test(s))).toEqual([]);
  });
});

describe('older app versions', () => {
  it('nothing in the documents or their format changed: an old app simply never sends a card', async () => {
    // Social needed no new format (8 then); the first run's follow-ups made it 9, the last name 10, your own colour 11, sex 12.
    expect(FMT).toBe(20);
    await four();
    await follows(ALEX, SAM, 'sam_p', 'alex_k');
    await saveMonth(SAM);
    expect(await seen(ALEX, 'sam_p')).toBeNull();
    expect(await cards(ALEX)).toEqual({ sam_p: null });
  });
});
