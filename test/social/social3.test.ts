// Social, stage 3, on the server: the feed, kudos and comments (approved 13 Dec). A post is made from the weekly card
// the owner's own app sends (a workout finished, the week's study target hit, an exam or plan finished), only for an
// area switched on, and is seen only by the owner and their approved followers, with no block either way, while
// neither is paused, for 8 weeks. Kudos and comments come only from the owner and their approved followers; removing
// or blocking someone hides theirs. One gate (posts.ts) answers every read. No answer holds an email. Made-up people.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from '../../src/worker/index.ts';
import { _resetLimitsForTest } from '../../src/worker/api.ts';
import { weekNow } from '../../src/worker/cards.ts';
import { purgeSocial } from '../../src/worker/socialdb.ts';
import { POST_WEEKS } from '../../src/worker/posts.ts';
import { FMT } from '../../src/shared/model/carry.ts';
import type { Card, Share } from '../../src/shared/social.ts';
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
const TABLES = [
  'docs',
  'kept',
  'gens',
  'push',
  'profiles',
  'follows',
  'blocks',
  'held_handles',
  'shares',
  'cards',
  'pics',
  'posts',
  'kudos',
  'comments',
  'posts_gone',
];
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
async function _seen(viewer: Who, handle: string): Promise<Card | null | number> {
  const r = await api(viewer, `/api/social/p/${handle}`);
  if (r.status !== 200) return r.status;
  return (j(r).profile.card ?? null) as Card | null;
}
/** The cards of everyone `viewer` follows, by handle, as Friends gets them. */
async function _cards(viewer: Who): Promise<Record<string, Card | null> | number> {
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
async function _restore(who: Who): Promise<number> {
  const tag = (await docsOf(who)).user as string;
  return (
    await call('/api/kept/restore', { method: 'POST', jwt: jwt[who], body: '', headers: { 'X-Slancio-Account': tag } })
  ).status;
}
async function _eraseKept(who: Who): Promise<number> {
  const tag = (await docsOf(who)).user as string;
  return (await call('/api/kept', { method: 'DELETE', jwt: jwt[who], body: '', headers: { 'X-Slancio-Account': tag } }))
    .status;
}
async function _run(): Promise<void> {
  const jobs: Promise<unknown>[] = [];
  await worker.scheduled({}, env, { waitUntil: (p) => void jobs.push(p) });
  await Promise.all(jobs);
}
const _rowsOf = (t: 'shares' | 'cards', user: string) => sqlite.prepare(`SELECT * FROM ${t} WHERE user = ?`).all(user);

type Post = {
  pid: string;
  handle: string;
  name: string;
  kind: 'w' | 't' | 'x';
  d: string;
  data: Record<string, unknown>;
  kudos: number;
  given: boolean;
  comments: number;
  own: boolean;
  latest?: { name: string; text: string };
};
const feed = async (who: Who): Promise<Post[]> => {
  const r = await api(who, '/api/social/feed');
  expect(r.status).toBe(200);
  return j(r).posts as Post[];
};
/** The day a week before `d`. */
const weekAgo = (d: string): string =>
  new Date(Date.parse(`${d}T12:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10);
const kinds = (ps: Post[]) => ps.map((p) => `${p.handle}:${p.kind}`).sort();
const kudos = (who: Who, pid: string, on = true) =>
  api(who, '/api/social/kudos', { method: 'POST', body: { pid, on } });
const comment = (who: Who, pid: string, text: string) =>
  api(who, '/api/social/comment', { method: 'POST', body: { pid, text } });
const uncomment = (who: Who, cid: string) => api(who, '/api/social/uncomment', { method: 'POST', body: { cid } });
const post = async (who: Who, pid: string) => api(who, `/api/social/post/${pid}`);
type PostPage = {
  post: Post;
  kudos: { handle: string; name: string }[];
  comments: { cid: string; handle: string; name: string; text: string; mine: boolean; canDelete: boolean }[];
};
/** Sam's workout post, as Alex (an approved follower) sees it in the feed. */
const samsWorkout = async (): Promise<Post> => {
  const p = (await feed(ALEX)).find((x) => x.handle === 'sam_p' && x.kind === 'w');
  expect(p).toBeDefined();
  return p as Post;
};

describe('posts come from the card', () => {
  it('a workout finished, the study target hit and an exam sat each make one post; sending again makes no more', async () => {
    await samShares();
    const ps = await feed(SAM);
    expect(kinds(ps)).toEqual(['sam_p:t', 'sam_p:w', 'sam_p:x']);
    const w = ps.find((p) => p.kind === 'w') as Post;
    expect(w.data).toEqual({ name: 'Lower A', mins: 52 });
    expect(ps.find((p) => p.kind === 'x')?.data).toEqual({ plan: 'Practice Exam', exam: 'Part A' });
    expect(ps.find((p) => p.kind === 't')?.data).toEqual({ hit: ['Practice Exam'] });
    expect(w.own).toBe(true);
    await putCard(SAM, full());
    expect(await feed(SAM)).toHaveLength(3);
    // Another workout: another post.
    const c = full();
    c.workouts = { n: 4, last: { name: 'Upper B', d: c.week, mins: 48 } };
    await putCard(SAM, c);
    expect(kinds(await feed(SAM))).toEqual(['sam_p:t', 'sam_p:w', 'sam_p:w', 'sam_p:x']);
  });
  it('only for areas switched on: nothing for a switched-off area, and none of its posts shows while it is off', async () => {
    await samShares({ ...ALL, target: false, names: false });
    expect(kinds(await feed(ALEX))).toEqual(['sam_p:w']);
    await share(SAM, { ...ALL, names: false, target: false, workouts: false });
    expect(await feed(ALEX)).toEqual([]);
    await share(SAM, ALL);
    expect(kinds(await feed(ALEX))).toEqual(['sam_p:w']);
    // The target post names the plan only while "Finished a plan or an exam" (names) is on.
    await putCard(SAM, full());
    await share(SAM, { ...ALL, names: false });
    expect((await feed(ALEX)).find((p) => p.kind === 't')?.data).toEqual({});
  });
});

describe('who sees a post: the owner and approved followers', () => {
  it('not a pending follower, someone not following, or anyone blocked either way; nobody while paused', async () => {
    await samShares();
    expect(kinds(await feed(ALEX))).toEqual(['sam_p:t', 'sam_p:w', 'sam_p:x']);
    expect(await feed(KIM)).toEqual([]);
    await act(KIM, 'request', 'sam_p');
    expect(await feed(KIM)).toEqual([]);
    const pid = (await samsWorkout()).pid;
    expect((await post(KIM, pid)).status).toBe(404);
    expect((await kudos(KIM, pid)).status).toBe(404);
    expect((await comment(KIM, pid, 'hi')).status).toBe(404);
    await act(ALEX, 'block', 'sam_p');
    expect(await feed(ALEX)).toEqual([]);
    expect((await post(ALEX, pid)).status).toBe(404);
    await act(ALEX, 'unblock', 'sam_p');
    await follows(ALEX, SAM, 'sam_p', 'alex_k');
    await act(SAM, 'block', 'alex_k');
    expect(await feed(ALEX)).toEqual([]);
    sqlite.prepare('DELETE FROM blocks').run();
    await follows(ALEX, SAM, 'sam_p', 'alex_k');
    sqlite.prepare('UPDATE profiles SET until = ? WHERE user = ?').run(Date.now() + 86_400_000, SAM);
    expect(await feed(ALEX)).toEqual([]);
    sqlite.prepare('UPDATE profiles SET until = NULL WHERE user = ?').run(SAM);
    expect((await feed(ALEX)).length).toBe(3);
  });
  it('a block either way hides posts even if a follow row were somehow left; a paused viewer sees nothing', async () => {
    await samShares();
    const pid = (await samsWorkout()).pid;
    // Blocks normally end the follow; the gate checks the block itself too.
    for (const [a, b] of [
      [SAM, ALEX],
      [ALEX, SAM],
    ] as const) {
      sqlite.prepare('INSERT INTO blocks (blocker, blocked) VALUES (?, ?)').run(a, b);
      expect(await feed(ALEX)).toEqual([]);
      expect((await post(ALEX, pid)).status).toBe(404);
      expect((await kudos(ALEX, pid)).status).toBe(404);
      sqlite.prepare('DELETE FROM blocks').run();
    }
    sqlite.prepare('UPDATE profiles SET until = ? WHERE user = ?').run(Date.now() + 86_400_000, ALEX);
    expect((await api(ALEX, '/api/social/feed')).status).toBe(409);
    expect((await post(ALEX, pid)).status).toBe(409);
  });
  it(`posts older than ${POST_WEEKS} weeks are gone`, async () => {
    await samShares();
    sqlite.prepare('UPDATE posts SET created = ?').run(Date.now() - (POST_WEEKS * 7 + 1) * 86_400_000);
    expect(await feed(ALEX)).toEqual([]);
    await purgeSocial(db, Date.now());
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM posts').get()).toEqual({ n: 0 });
  });
});

describe('kudos', () => {
  it('a follower gives kudos once, can take it back; the owner sees who', async () => {
    await samShares();
    const pid = (await samsWorkout()).pid;
    expect((await kudos(ALEX, pid)).status).toBe(200);
    expect((await kudos(ALEX, pid)).status).toBe(200);
    expect(await samsWorkout()).toMatchObject({ kudos: 1, given: true });
    const page = j(await post(SAM, pid)) as PostPage;
    expect(page.kudos.map((k) => k.handle)).toEqual(['alex_k']);
    await kudos(ALEX, pid, false);
    expect(await samsWorkout()).toMatchObject({ kudos: 0, given: false });
  });
  it('removed or blocked, someone’s kudos no longer counts', async () => {
    await samShares();
    await follows(KIM, SAM, 'sam_p', 'kim_r');
    const pid = (await samsWorkout()).pid;
    await kudos(ALEX, pid);
    await kudos(KIM, pid);
    expect((await samsWorkout()).kudos).toBe(2);
    await act(SAM, 'remove', 'kim_r');
    expect((await samsWorkout()).kudos).toBe(1);
  });
  it('a block either way: the count and the list agree, and neither shows the blocked person (review r1)', async () => {
    await samShares();
    await follows(KIM, SAM, 'sam_p', 'kim_r');
    const pid = (await samsWorkout()).pid;
    await kudos(KIM, pid);
    const agree = async (who: Who, n: number) => {
      const page = j(await post(who, pid)) as PostPage;
      expect(page.post.kudos, who).toBe(n);
      expect(page.kudos.length, who).toBe(n);
    };
    await agree(ALEX, 1);
    await act(ALEX, 'block', 'kim_r');
    await agree(ALEX, 0);
    expect((await samsWorkout()).kudos).toBe(0);
    await act(ALEX, 'unblock', 'kim_r');
    await act(KIM, 'block', 'alex_k');
    await agree(ALEX, 0);
    await agree(SAM, 1);
  });
});

describe('the feed', () => {
  it('never says when a post was made (when the owner’s phone sent its card), only its day', async () => {
    await samShares();
    const r = await api(ALEX, '/api/social/feed');
    for (const p of j(r).posts as Record<string, unknown>[]) expect(p).not.toHaveProperty('created');
    expect(j(await post(ALEX, (await samsWorkout()).pid)).post).not.toHaveProperty('created');
  });
  it('pages by post: many posts from one card are all shown, each once, newest day first', async () => {
    await samShares();
    const day = (await samsWorkout()).d,
      at = Date.now();
    const add = sqlite.prepare(
      "INSERT INTO posts (pid, owner, key, kind, d, data, created) VALUES (?, ?, ?, 'w', ?, '{}', ?)",
    );
    for (let i = 0; i < 33; i++)
      add.run(i.toString(16).padStart(16, 'a'), SAM, `w|${day}|extra ${i}`, i < 3 ? weekAgo(day) : day, at);
    const seen: Post[] = [];
    let page = await feed(ALEX);
    while (page.length) {
      seen.push(...page);
      const r = await api(ALEX, `/api/social/feed?before=${page[page.length - 1]?.pid}`);
      expect(r.status).toBe(200);
      page = j(r).posts as Post[];
    }
    const ids = seen.map((p) => p.pid);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(33 + 3); // and the card's own workout, target and exam posts
    const days = seen.map((p) => p.d);
    expect([...days].sort().reverse()).toEqual(days);
    // A post the viewer can't see as the place to start: nothing, and the answer says so (the app then starts from
    // an earlier post it has).
    expect(j(await api(KIM, `/api/social/feed?before=${ids[0]}`))).toEqual({ posts: [], anchor: false });
    expect((await api(ALEX, '/api/social/feed?before=nope')).status).toBe(200);
  });
});

describe('comments', () => {
  it('a follower comments; everyone who sees the post sees it; its author or the post’s owner can delete it', async () => {
    await samShares();
    await follows(KIM, SAM, 'sam_p', 'kim_r');
    const pid = (await samsWorkout()).pid;
    expect((await comment(ALEX, pid, '  Strong\nsession!  ')).status).toBe(200);
    await comment(KIM, pid, 'Same time next week?');
    let page = j(await post(KIM, pid)) as PostPage;
    expect(page.comments.map((c) => [c.handle, c.text, c.canDelete])).toEqual([
      ['alex_k', 'Strong session!', false],
      ['kim_r', 'Same time next week?', true],
    ]);
    expect((await samsWorkout()).comments).toBe(2);
    const alexs = page.comments[0]?.cid as string,
      kims = page.comments[1]?.cid as string;
    // Not someone else's.
    expect((await uncomment(KIM, alexs)).status).toBe(404);
    // The author, and the post's owner.
    expect((await uncomment(ALEX, alexs)).status).toBe(200);
    expect((j(await post(SAM, pid)) as PostPage).comments.map((c) => c.canDelete)).toEqual([true]);
    expect((await uncomment(SAM, kims)).status).toBe(200);
    page = j(await post(SAM, pid)) as PostPage;
    expect(page.comments).toEqual([]);
  });
  it('the author can always delete their own comment, even once no longer following', async () => {
    await samShares();
    const pid = (await samsWorkout()).pid;
    await comment(ALEX, pid, 'Good work');
    const cid = ((j(await post(ALEX, pid)) as PostPage).comments[0]?.cid ?? '') as string;
    await act(ALEX, 'unfollow', 'sam_p');
    expect((await uncomment(ALEX, cid)).status).toBe(200);
    expect(sqlite.prepare('SELECT 1 FROM comments WHERE cid = ?').get(cid)).toBeUndefined();
  });
  it('a post takes at most 200 comments, all shown on its page', async () => {
    await samShares();
    const pid = (await samsWorkout()).pid;
    const add = sqlite.prepare('INSERT INTO comments (pid, author, text, created) VALUES (?, ?, ?, ?)');
    for (let i = 0; i < 200; i++) add.run(pid, SAM, `Note ${i}`, i);
    const r = await comment(ALEX, pid, 'One more');
    expect(r.status).toBe(409);
    expect(j(r).error).toBe('post full');
    expect((j(await post(ALEX, pid)) as PostPage).comments).toHaveLength(200);
  });
  it('the 200-comment limit counts only comments that show: not those of people removed, blocked or paused (13 Dec)', async () => {
    await samShares();
    await follows(KIM, SAM, 'sam_p', 'kim_r');
    const pid = (await samsWorkout()).pid;
    const add = sqlite.prepare('INSERT INTO comments (pid, author, text, created) VALUES (?, ?, ?, ?)');
    for (let i = 0; i < 199; i++) add.run(pid, SAM, `Note ${i}`, i);
    add.run(pid, KIM, 'From Kim', 500);
    expect((await comment(ALEX, pid, 'One more')).status).toBe(409);
    // Sam removes Kim: her comment no longer shows, so it no longer counts.
    await act(SAM, 'remove', 'kim_r');
    expect((await comment(ALEX, pid, 'One more')).status).toBe(200);
    expect((await comment(ALEX, pid, 'And another')).status).toBe(409);
    // A comment from someone the owner blocked doesn't count either: Alex's own comment out, Jo's in, so 200 show.
    sqlite.prepare('DELETE FROM comments WHERE author = ? AND text = ?').run(ALEX, 'One more');
    await follows(JO, SAM, 'sam_p', 'jo_b');
    add.run(pid, JO, 'From Jo', 600);
    expect((await comment(ALEX, pid, 'Not yet')).status).toBe(409);
    // The block itself (as a row: blocking in the app also ends the follow, which on its own would take Jo out).
    const block = sqlite.prepare('INSERT INTO blocks (blocker, blocked) VALUES (?, ?)');
    block.run(SAM, JO);
    expect((await comment(ALEX, pid, 'Now it fits')).status).toBe(200);
    // Unblocked: Jo's comment shows again. Then paused by a delete: it doesn't.
    sqlite.prepare('DELETE FROM comments WHERE author = ? AND text = ?').run(ALEX, 'Now it fits');
    sqlite.prepare('DELETE FROM blocks WHERE blocker = ? AND blocked = ?').run(SAM, JO);
    expect((await comment(ALEX, pid, 'Still full')).status).toBe(409);
    sqlite.prepare('UPDATE profiles SET until = ? WHERE user = ?').run(Date.now() + 86_400_000, JO);
    expect((await comment(ALEX, pid, 'Room again')).status).toBe(200);
  });
  it('refuses links, @ and anything too long', async () => {
    await samShares();
    const pid = (await samsWorkout()).pid;
    for (const t of ['see example.com', '@sam_p', 'x'.repeat(281), '', '   '])
      expect((await comment(ALEX, pid, t)).status, t).toBe(400);
    // The longest allowed, in emoji (4 bytes each), fits.
    expect((await comment(ALEX, pid, '💪'.repeat(280))).status).toBe(200);
  });
  it('removing or blocking someone hides their comments; a block hides them from the person who blocked', async () => {
    await samShares();
    await follows(KIM, SAM, 'sam_p', 'kim_r');
    const pid = (await samsWorkout()).pid;
    await comment(KIM, pid, 'Nice one');
    await comment(ALEX, pid, 'Good work');
    // Alex blocks Kim: Alex no longer sees Kim's comment; Sam still does.
    await act(ALEX, 'block', 'kim_r');
    expect((j(await post(ALEX, pid)) as PostPage).comments.map((c) => c.handle)).toEqual(['alex_k']);
    expect((j(await post(SAM, pid)) as PostPage).comments.map((c) => c.handle)).toEqual(['kim_r', 'alex_k']);
    // Sam removes Kim: nobody sees Kim's comment.
    await act(SAM, 'remove', 'kim_r');
    expect((j(await post(SAM, pid)) as PostPage).comments.map((c) => c.handle)).toEqual(['alex_k']);
  });
  it('has a budget of its own', async () => {
    await samShares();
    const pid = (await samsWorkout()).pid;
    let last = 0;
    for (let i = 0; i < 21; i++) last = (await comment(ALEX, pid, `Note ${i}`)).status;
    expect(last).toBe(429);
  });
});

describe('deleting a post (13 Dec)', () => {
  const unpost = (who: Who, pid: unknown) => api(who, '/api/social/unpost', { method: 'POST', body: { pid } });
  it('the owner deletes one post: it goes for everyone, with its kudos and comments', async () => {
    await samShares();
    const pid = (await samsWorkout()).pid;
    await kudos(ALEX, pid);
    await comment(ALEX, pid, 'Good work');
    const others = (await feed(SAM)).filter((p) => p.pid !== pid).map((p) => p.pid);
    expect((await unpost(SAM, pid)).status).toBe(200);
    expect((await feed(ALEX)).some((p) => p.pid === pid)).toBe(false);
    expect((await feed(SAM)).map((p) => p.pid)).toEqual(others);
    expect((await post(SAM, pid)).status).toBe(404);
    for (const t of ['posts', 'kudos', 'comments'])
      expect(sqlite.prepare(`SELECT 1 FROM ${t} WHERE pid = ?`).get(pid), t).toBeUndefined();
  });
  it('sending the card again doesn’t make it again; the same kind of thing on another day still posts', async () => {
    await samShares();
    const pid = (await samsWorkout()).pid;
    await unpost(SAM, pid);
    expect((await putCard(SAM, full())).status).toBe(200);
    expect((await feed(ALEX)).filter((p) => p.handle === 'sam_p' && p.kind === 'w')).toEqual([]);
    // The note keeps a fingerprint of which post it was: not the workout's name or day (review r1).
    const notes = sqlite.prepare('SELECT * FROM posts_gone').all() as Record<string, string>[];
    expect(notes).toHaveLength(1);
    expect(Object.keys(notes[0] ?? {}).sort()).toEqual(['created', 'key', 'owner']);
    expect(notes[0]?.key).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(notes)).not.toMatch(/Lower A|\d{4}-\d{2}-\d{2}/);
    // A different workout later (a new key) posts as usual.
    const c = full();
    c.workouts = { n: 4, last: { name: 'Upper B', d: c.week, mins: 40 } };
    await putCard(SAM, c);
    expect((await feed(ALEX)).filter((p) => p.handle === 'sam_p' && p.kind === 'w')).toHaveLength(1);
  });
  it('nobody else can delete it: a follower, someone blocked, or an unknown id are the same “not found”', async () => {
    await samShares();
    await follows(KIM, SAM, 'sam_p', 'kim_r');
    const pid = (await samsWorkout()).pid;
    const nobody = await unpost(ALEX, 'f'.repeat(16));
    expect(nobody.status).toBe(404);
    expect((await unpost(ALEX, pid)).text).toBe(nobody.text);
    expect((await unpost(JO, pid)).text).toBe(nobody.text);
    expect((await unpost(ALEX, 'not a pid')).status).toBe(404);
    expect((await samsWorkout()).pid).toBe(pid);
  });
  it('twice: done, then “not found”; another person’s same workout still posts; paused, refused', async () => {
    await samShares();
    await follows(SAM, ALEX, 'alex_k', 'sam_p');
    await share(ALEX, ALL);
    await putCard(ALEX, full()); // the very same card: the same keys as Sam's
    const pid = (await samsWorkout()).pid;
    expect((await unpost(SAM, pid)).status).toBe(200);
    expect((await unpost(SAM, pid)).status).toBe(404);
    expect((await feed(SAM)).some((p) => p.handle === 'alex_k' && p.kind === 'w')).toBe(true);
    // Paused by a delete: refused, and the post stays.
    const alexs = (await feed(ALEX)).find((p) => p.own && p.kind === 'w')?.pid as string;
    sqlite.prepare('UPDATE profiles SET until = ? WHERE user = ?').run(Date.now() + 86_400_000, ALEX);
    expect((await unpost(ALEX, alexs)).status).toBe(409);
    expect(sqlite.prepare('SELECT 1 FROM posts WHERE pid = ?').get(alexs)).toBeDefined();
  });
  it('a delete that keeps data keeps the note through Restore, so the post still doesn’t come back', async () => {
    await samShares();
    await unpost(SAM, (await samsWorkout()).pid);
    await saveMonth(SAM);
    await del(SAM);
    expect(sqlite.prepare('SELECT 1 FROM posts_gone').get()).toBeDefined();
    expect(await _restore(SAM)).toBe(200);
    expect(sqlite.prepare('SELECT 1 FROM posts_gone').get()).toBeDefined();
    // The card again, as Sam's app sends it after the Restore (with the account as it is now).
    const tag = (await docsOf(SAM)).user as string;
    expect((await putCard(SAM, full(), { 'X-Slancio-Account': tag })).status).toBe(200);
    expect((await feed(ALEX)).filter((p) => p.handle === 'sam_p' && p.kind === 'w')).toEqual([]);
    // Delete for good now (from the restore card), and a delete with nothing kept: the notes go.
    await del(SAM);
    expect(await _eraseKept(SAM)).toBe(200);
    expect(sqlite.prepare('SELECT 1 FROM posts_gone').get()).toBeUndefined();
    expect((await share(KIM, ALL)).status).toBe(200);
    expect((await putCard(KIM, full())).status).toBe(200);
    expect((await unpost(KIM, (await feed(KIM)).find((p) => p.kind === 'w')?.pid as string)).status).toBe(200);
    expect(sqlite.prepare('SELECT 1 FROM posts_gone').get()).toBeDefined();
    await del(KIM);
    expect(sqlite.prepare('SELECT 1 FROM posts_gone').get()).toBeUndefined();
  });
  it('the notes go with the account, and after 8 weeks', async () => {
    await samShares();
    await unpost(SAM, (await samsWorkout()).pid);
    await saveMonth(SAM);
    await del(SAM, true);
    expect(sqlite.prepare('SELECT 1 FROM posts_gone').get()).toBeUndefined();
    // Kim deletes one of hers; eight weeks on, the note goes too.
    await share(KIM, ALL);
    await putCard(KIM, full());
    const kims = (await feed(KIM)).find((p) => p.kind === 'w')?.pid as string;
    expect((await unpost(KIM, kims)).status).toBe(200);
    expect(sqlite.prepare('SELECT 1 FROM posts_gone').get()).toBeDefined();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + (POST_WEEKS * 7 + 1) * 86_400_000);
    await purgeSocial(db, Date.now());
    expect(sqlite.prepare('SELECT 1 FROM posts_gone').get()).toBeUndefined();
  });
});

describe('deleting', () => {
  it('for good: the person’s posts go, with every kudos and comment on them, and their kudos and comments elsewhere', async () => {
    await samShares();
    await follows(SAM, ALEX, 'alex_k', 'sam_p');
    await share(ALEX, ALL);
    await putCard(ALEX, full());
    const samPid = (await samsWorkout()).pid,
      alexPid = (await feed(SAM)).find((p) => p.handle === 'alex_k' && p.kind === 'w')?.pid as string;
    await kudos(ALEX, samPid);
    await comment(ALEX, samPid, 'Good work');
    await kudos(SAM, alexPid);
    await comment(SAM, alexPid, 'You too');
    await saveMonth(ALEX);
    await del(ALEX, true);
    expect(JSON.stringify(sqlite.prepare('SELECT * FROM posts').all())).not.toContain(ALEX);
    expect(JSON.stringify(sqlite.prepare('SELECT * FROM kudos').all())).not.toContain(ALEX);
    expect(JSON.stringify(sqlite.prepare('SELECT * FROM comments').all())).not.toContain(ALEX);
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM comments').get()).toEqual({ n: 0 });
    expect((await samsWorkout().catch(() => null)) ?? null).toBeNull();
  });
});

describe('posts worth kudos (combined review, 14 Dec): three numbers, the best set, the latest comment', () => {
  const rich = (): Card => {
    const c = full();
    c.workouts = {
      n: 3,
      last: { name: 'Lower A', d: c.week, mins: 52, sets: 18, bests: 2, best: { name: 'Hip thrust', w: 45, r: 8 } },
    };
    return c;
  };
  it('a workout post carries its sets, new bests and best set', async () => {
    await samShares();
    expect((await putCard(SAM, rich())).status).toBe(200);
    expect((await samsWorkout()).data).toEqual({
      name: 'Lower A',
      mins: 52,
      sets: 18,
      bests: 2,
      best: { name: 'Hip thrust', w: 45, r: 8 },
    });
  });
  it('the best set only with "Heaviest lifts" (tops) on, now: switched off, it goes from posts already made', async () => {
    await samShares({ ...ALL, tops: false });
    await putCard(SAM, rich());
    expect((await samsWorkout()).data).toEqual({ name: 'Lower A', mins: 52, sets: 18, bests: 2 });
    await share(SAM, ALL);
    await putCard(SAM, rich());
    expect((await samsWorkout()).data.best).toEqual({ name: 'Hip thrust', w: 45, r: 8 });
    await share(SAM, { ...ALL, tops: false });
    expect((await samsWorkout()).data.best).toBeUndefined();
    expect((await samsWorkout()).data.sets).toBe(18);
  });
  it('refuses a card with numbers out of range or anything extra on the workout', async () => {
    await samShares();
    for (const bad of [
      { sets: 0 },
      { sets: 501 },
      { sets: 2.5 },
      { bests: 0 },
      { bests: 11 },
      { best: { name: 'Squat', w: 0, r: 5 } },
      { best: { name: 'Squat', w: 80, r: 0 } },
      { best: { name: 'Squat', w: 80, r: 5, note: 'x' } },
      { best: { name: '@sam', w: 80, r: 5 } },
      { notes: 'x' },
    ]) {
      const c = full();
      c.workouts = { n: 3, last: { name: 'Lower A', d: c.week, ...bad } as never };
      expect((await putCard(SAM, c)).status, JSON.stringify(bad)).toBe(400);
    }
  });
  it('the feed shows each post’s latest comment that the viewer may see, by name only', async () => {
    await samShares();
    await follows(KIM, SAM, 'sam_p', 'kim_r');
    const pid = (await samsWorkout()).pid;
    expect((await samsWorkout()).latest).toBeUndefined();
    await comment(ALEX, pid, 'Good work');
    await comment(KIM, pid, 'Strong session');
    expect((await samsWorkout()).latest).toEqual({ name: 'Kim', text: 'Strong session' });
    // Alex blocks Kim: Alex sees their own comment as the latest; Sam still sees Kim's.
    await act(ALEX, 'block', 'kim_r');
    expect((await samsWorkout()).latest).toEqual({ name: 'Alex', text: 'Good work' });
    const s = (await feed(SAM)).find((p) => p.kind === 'w') as Post;
    expect(s.latest).toEqual({ name: 'Kim', text: 'Strong session' });
  });
});
