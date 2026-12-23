// Social, stage 3, in the app: a post's words by kind, Friends opening on Feed (People one tap away), the feed in
// groups (Today, Earlier this week, Earlier), kudos and comments on a post, the post page's kudos line, comments,
// menus only where a comment can be deleted, and the composer's limit. Made-up names only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  _setSocialForTest,
  type FeedPost,
  deletePost,
  giveKudos,
  loadFeed,
  loadFriend,
  loadPost,
  loadSocial,
  postWords,
  type SocialState,
  social,
} from '../../src/app/lib/social.ts';
import { parseHash, setUi, ui } from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { COMMENT_MAX } from '../../src/shared/social.ts';
import { MON, useDocs } from '../fixtures.ts';

type Screen = FunctionComponent;
const V: Record<string, Screen> = {};
let kudosNames: (k: { handle: string; name: string }[]) => string;
async function load(file: string, name: string): Promise<void> {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
  )) as Record<string, unknown>;
  V[name] = m[name] as Screen;
  if (m.kudosNames) kudosNames = m.kudosNames as typeof kudosNames;
}
const html = (name: string): string => renderToStaticMarkup(createElement(V[name] as Screen));
const text = (h: string): string =>
  h
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, '’')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');

const TODAY = addD(MON, 31); // a Thursday
const ME = { handle: 'alex_k', name: 'Alex' };
const BASE: SocialState = {
  loaded: true,
  me: ME,
  requests: [],
  following: [{ handle: 'sam_p', name: 'Sam' }],
  followers: [],
  blocked: [],
  counts: { requests: 0, following: 1, followers: 0 },
};
const post = (o: Partial<FeedPost>): FeedPost => ({
  pid: '0123456789abcdef',
  handle: 'sam_p',
  name: 'Sam',
  kind: 'w',
  d: TODAY,
  data: { name: 'Lower A', mins: 52 },
  kudos: 0,
  given: false,
  comments: 0,
  own: false,
  ...o,
});

beforeAll(async () => {
  await load('views/Friends.tsx', 'FriendsPage');
  await load('views/Friends.tsx', 'FeedTab');
  await load('views/Friends.tsx', 'PostPage');
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T10:00:00`));
  useDocs();
  ui.open = {};
  setUi({ date: TODAY, settings: true, workout: false, morePage: 'friends', tab: 'today', friend: null });
});
afterEach(() => vi.useRealTimers());

describe('a post’s words', () => {
  it('a workout, the study target, an exam and a plan', () => {
    expect(postWords(post({}))).toEqual({ title: 'Finished Lower A', sub: '52 min' });
    expect(postWords(post({ data: {} }))).toEqual({ title: 'Finished a workout', sub: '' });
    expect(postWords(post({ kind: 't', data: { hit: ['Part A', 'Part B'] } }))).toEqual({
      title: 'Hit this week’s study target',
      sub: 'Part A, Part B',
    });
    expect(postWords(post({ kind: 'x', data: { exam: 'Practice Exam', plan: 'Spring plan' } }))).toEqual({
      title: 'Finished Practice Exam',
      sub: 'Spring plan',
    });
    expect(postWords(post({ kind: 'x', data: { plan: 'Spring plan', end: true } }))).toEqual({
      title: 'Finished Spring plan',
      sub: 'Plan finished',
    });
  });
  it('the kudos line: up to two names, then others, and you last', () => {
    _setSocialForTest(BASE);
    const p = (h: string, n: string) => ({ handle: h, name: n });
    expect(kudosNames([p('sam_p', 'Sam')])).toBe('Sam');
    expect(kudosNames([p('alex_k', 'Alex')])).toBe('you');
    expect(kudosNames([p('sam_p', 'Sam'), p('alex_k', 'Alex')])).toBe('Sam and you');
    expect(kudosNames([p('sam_p', 'Sam'), p('kim_r', 'Kim'), p('jo_b', 'Jo'), p('alex_k', 'Alex')])).toBe(
      'Sam, Kim, 1 other and you',
    );
    expect(kudosNames([p('sam_p', 'Sam'), p('kim_r', 'Kim'), p('jo_b', 'Jo'), p('lee_m', 'Lee')])).toBe(
      'Sam, Kim and 2 others',
    );
  });
});

describe('Friends: Feed | People', () => {
  it('Home’s Feed: one line when there is nothing yet (readiness R8), and no lists (layout D, 13 Dec)', () => {
    _setSocialForTest({ ...BASE, feed: [] });
    const h = html('FeedTab'),
      t = text(h);
    expect(h).toContain('<p class="empty">No posts yet.</p>');
    expect(t).not.toContain('Workouts, study targets and exams');
    expect(h).not.toContain('aria-label="Posts"');
    expect(t).not.toContain('Following');
  });
  it('Friends: the people only, in Following | Followers tabs; no posts (the feed is on Home now)', () => {
    _setSocialForTest({ ...BASE, feed: [] });
    const h = html('FriendsPage'),
      t = text(h);
    expect(h).toMatch(/role="tablist" aria-label="Friends"/);
    expect(h).not.toMatch(/role="tab"[^>]*>(Feed|People)</);
    expect(t).toContain('Following');
    expect(t).not.toContain('Workouts, study targets and exams');
  });
  it('Home’s Feed has requests waiting at the top, to answer there (14 Dec), and on Friends', () => {
    _setSocialForTest({
      ...BASE,
      requests: [{ handle: 'jo_b', name: 'Jo' }],
      counts: { ...BASE.counts, requests: 1 },
      feed: [post({})],
    });
    const h = html('FeedTab');
    expect(h).toContain('Approve Jo');
    expect(h.indexOf('Approve Jo')).toBeLessThan(h.indexOf('Lower A'));
    // On Friends, on the Followers tab (17 Dec).
    setUi({ friendsView: 'followers' });
    expect(html('FriendsPage')).toContain('Approve Jo');
    setUi({ friendsView: 'following' });
  });
  it('the feed as one list, newest first, with labelled Kudos and Comment on each post (no day headings, 14 Dec)', () => {
    _setSocialForTest({
      ...BASE,
      feed: [
        post({ pid: 'a'.repeat(16), kudos: 2, given: true, comments: 1 }),
        post({
          pid: 'b'.repeat(16),
          handle: 'alex_k',
          name: 'Alex',
          own: true,
          d: addD(TODAY, -2),
          kind: 't',
          data: { hit: ['Part A'] },
        }),
        post({ pid: 'c'.repeat(16), d: addD(TODAY, -9) }),
      ],
      feedMore: true,
    });
    const h = html('FeedTab'),
      t = text(h);
    expect(t).not.toContain('Earlier this week');
    expect(h.indexOf('aria-label="Sam: Finished Lower A"')).toBeLessThan(h.indexOf('aria-label="You: Hit'));
    expect(t).toContain('Kudos · 2');
    expect(t).toContain('Comment · 1');
    expect(h).toContain('aria-label="Sam: Finished Lower A"');
    expect(h).toContain('aria-label="You: Hit this week’s study target"');
    expect(h).toMatch(/aria-pressed="true"[^>]*aria-label="Kudos, 2"|aria-label="Kudos, 2"[^>]*aria-pressed="true"/);
    expect(h).toContain('aria-label="Comment, 1"');
    expect(t).toContain('Show earlier');
  });
});

describe('the post page', () => {
  it('has its own address, with the post’s id', () => {
    expect(parseHash(`#friends/post/${'a'.repeat(16)}`)).toMatchObject({
      morePage: 'friendpost',
      friend: 'a'.repeat(16),
    });
  });
  it('the kudos line, the comments, a menu only on comments you can delete, and the composer’s limit', () => {
    const pid = 'a'.repeat(16);
    setUi({ morePage: 'friendpost', friend: pid });
    _setSocialForTest({
      ...BASE,
      postFor: pid,
      post: {
        post: post({ pid, kudos: 1, comments: 2 }),
        kudos: [{ handle: 'kim_r', name: 'Kim' }],
        comments: [
          {
            cid: '1'.repeat(24),
            handle: 'kim_r',
            name: 'Kim',
            text: 'Strong session!',
            created: 1,
            mine: false,
            canDelete: false,
          },
          {
            cid: '2'.repeat(24),
            handle: 'alex_k',
            name: 'Alex',
            text: 'Nice one',
            created: 2,
            mine: true,
            canDelete: true,
          },
        ],
      },
    });
    const h = html('PostPage'),
      t = text(h);
    expect(t).toContain('Kudos from Kim');
    expect(t).toContain('Kim Strong session!');
    expect(t).toContain('You Nice one');
    expect(h).toContain('aria-label="Options for your comment"');
    expect(h).not.toContain('Options for Kim’s comment');
    expect(h).toContain(`maxLength="${COMMENT_MAX * 2}"`);
  });
  it('a post that can’t be seen says so', () => {
    const pid = 'b'.repeat(16);
    setUi({ morePage: 'friendpost', friend: pid });
    _setSocialForTest({ ...BASE, postFor: pid, post: null });
    expect(text(html('PostPage'))).toContain('This post can’t be seen');
  });
});

describe('talking to the account (review r1)', () => {
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  afterEach(() => vi.unstubAllGlobals());
  it('a post opened, then another: a late answer for the first is not used', async () => {
    _setSocialForTest(BASE);
    const a = 'a'.repeat(16),
      b = 'b'.repeat(16);
    let release: () => void = () => {};
    const slow = new Promise<void>((r) => {
      release = r;
    });
    vi.stubGlobal('fetch', async (path: string) => {
      if (path.endsWith(a)) await slow;
      const pid = path.slice(-16);
      return json(200, { post: { ...post({ pid }) }, kudos: [], comments: [] });
    });
    const first = loadPost(a);
    await loadPost(b);
    release();
    await first;
    expect(social.postFor).toBe(b);
    expect(social.post?.post.pid).toBe(b);
  });
  it('only “not found” says a post can’t be seen; anything else offers to try again', async () => {
    _setSocialForTest(BASE);
    const pid = 'c'.repeat(16);
    vi.stubGlobal('fetch', async () => json(500, { error: 'server' }));
    await loadPost(pid);
    expect(social.post).toBeUndefined();
    expect(social.postFailed).toBe(pid);
    setUi({ morePage: 'friendpost', friend: pid });
    expect(text(html('PostPage'))).toContain('Try again');
    vi.stubGlobal('fetch', async () => json(404, { error: 'not found' }));
    await loadPost(pid);
    expect(social.post).toBeNull();
    expect(social.postFailed).toBeUndefined();
  });
  it('kudos refused: only that change is undone; a second tap while sending is ignored', async () => {
    const x = 'd'.repeat(16),
      y = 'e'.repeat(16);
    _setSocialForTest({ ...BASE, feed: [post({ pid: x }), post({ pid: y })] });
    let calls = 0,
      release: () => void = () => {};
    const slow = new Promise<void>((r) => {
      release = r;
    });
    vi.stubGlobal('fetch', async () => {
      calls++;
      await slow;
      return json(500, { error: 'server' });
    });
    const tap = giveKudos(x, true);
    expect(await giveKudos(x, true)).toBe(true);
    // Meanwhile something else changes the feed (another post's kudos, from the account).
    _setSocialForTest({ ...social, feed: social.feed?.map((p) => (p.pid === y ? { ...p, kudos: 5 } : p)) ?? [] });
    release();
    expect(await tap).not.toBe(true);
    expect(calls).toBe(1);
    expect(social.feed?.find((p) => p.pid === x)).toMatchObject({ given: false, kudos: 0 });
    expect(social.feed?.find((p) => p.pid === y)?.kudos).toBe(5);
  });
  it('a refresh after kudos never undoes a newer tap still on its way (13 Dec)', async () => {
    const x = 'd'.repeat(16);
    _setSocialForTest({ ...BASE, feed: [post({ pid: x })] });
    let releaseGet: () => void = () => {},
      releasePost2: () => void = () => {};
    const getWait = new Promise<void>((r) => {
        releaseGet = r;
      }),
      post2Wait = new Promise<void>((r) => {
        releasePost2 = r;
      });
    let posts = 0;
    vi.stubGlobal('fetch', async (path: string) => {
      if (path === '/api/social/kudos') {
        posts++;
        if (posts === 2) await post2Wait;
        return json(200, { ok: true });
      }
      // The refresh after the first tap: kudos given (as it was then).
      await getWait;
      return json(200, { post: post({ pid: x, kudos: 1, given: true }), kudos: [], comments: [] });
    });
    const first = giveKudos(x, true);
    await vi.waitFor(() => expect(posts).toBe(1));
    await new Promise((r) => setTimeout(r, 0));
    // Taken back while the refresh is still on its way.
    const second = giveKudos(x, false);
    expect(social.feed?.[0]).toMatchObject({ given: false, kudos: 0 });
    releaseGet();
    await first;
    expect(social.feed?.[0]).toMatchObject({ given: false, kudos: 0 });
    releasePost2();
    await second;
  });
  it('an answer that arrives after another person signed in on this phone is not used (13 Dec)', async () => {
    const sync = await import('../../src/app/lib/sync.ts');
    _setSocialForTest({ ...BASE, loaded: false, me: null });
    let release: () => void = () => {};
    const wait = new Promise<void>((r) => {
      release = r;
    });
    vi.stubGlobal('fetch', async () => {
      await wait;
      return json(200, {
        me: { handle: 'alex_k', name: 'Alex', findable: true },
        requests: [],
        following: [],
        followers: [],
        blocked: [],
        counts: { requests: 0, following: 0, followers: 0 },
      });
    });
    const load = loadSocial();
    sync._forgetPhoneCopyForTest();
    release();
    await load;
    expect(social.me).toBeNull();
  });
  it('after another person signs in, loading asks afresh rather than joining the last person’s load (review r1)', async () => {
    const sync = await import('../../src/app/lib/sync.ts');
    _setSocialForTest({ ...BASE, loaded: false, me: null });
    let release: () => void = () => {};
    const wait = new Promise<void>((r) => {
      release = r;
    });
    let asks = 0;
    const lists = { requests: [], following: [], followers: [], blocked: [] };
    vi.stubGlobal('fetch', async () => {
      asks++;
      if (asks === 1) await wait;
      return json(200, {
        me: { handle: asks === 1 ? 'alex_k' : 'kim_r', name: asks === 1 ? 'Alex' : 'Kim', findable: true },
        ...lists,
        counts: { requests: 0, following: 0, followers: 0 },
      });
    });
    const first = loadSocial();
    sync._forgetPhoneCopyForTest();
    const second = loadSocial();
    expect(second).not.toBe(first);
    await second;
    expect(social.me?.handle).toBe('kim_r');
    // The first person's answer, arriving late, changes nothing; and the second load is not cleared by the first.
    release();
    await first;
    expect(social.me?.handle).toBe('kim_r');
    expect(asks).toBe(2);
  });
  it('a profile asked for by the last person on this phone, answering late, doesn’t say "can’t be found" (review r2)', async () => {
    const sync = await import('../../src/app/lib/sync.ts');
    let release: () => void = () => {};
    const wait = new Promise<void>((r) => {
      release = r;
    });
    vi.stubGlobal('fetch', async () => {
      await wait;
      return json(200, { profile: { handle: 'sam_p', name: 'Sam', state: 'none' } });
    });
    const asked = loadFriend('sam_p');
    sync._forgetPhoneCopyForTest();
    release();
    await asked;
    expect(social.seenFor).toBeUndefined();
    expect(social.seen).toBeUndefined();
  });
  it('a post opened while a kudos tap on it is on its way still shows, with the tap kept (review r2)', async () => {
    const x = 'e'.repeat(16);
    _setSocialForTest({ ...BASE, feed: [post({ pid: x })] });
    let releaseTap: () => void = () => {};
    const tapWait = new Promise<void>((r) => {
      releaseTap = r;
    });
    let given = false;
    vi.stubGlobal('fetch', async (path: string) => {
      if (path === '/api/social/kudos') {
        await tapWait;
        given = true;
        return json(200, { ok: true });
      }
      // Before the tap reaches the account: no kudos yet.
      return json(200, {
        post: post({ pid: x, given, kudos: given ? 1 : 0 }),
        kudos: given ? [ME] : [],
        comments: [],
      });
    });
    const tap = giveKudos(x, true);
    expect(social.feed?.[0]).toMatchObject({ given: true, kudos: 1 });
    await loadPost(x);
    // The page shows (not "Loading…" for good), with the tap as made.
    expect(social.postFor).toBe(x);
    expect(social.post?.post).toMatchObject({ given: true, kudos: 1 });
    releaseTap();
    await tap;
    // The refresh after the tap: the account's answer, now with the kudos.
    expect(social.post?.post).toMatchObject({ given: true, kudos: 1 });
    expect(social.post?.kudos.map((k) => k.handle)).toEqual(['alex_k']);
  });
  it('Show earlier: if the last post shown has just gone, it carries on from the one before (13 Dec)', async () => {
    const gone = 'f'.repeat(16),
      before = 'e'.repeat(16),
      older = 'c'.repeat(16);
    _setSocialForTest({
      ...BASE,
      feed: [post({ pid: 'a'.repeat(16) }), post({ pid: before }), post({ pid: gone })],
      feedMore: true,
    });
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (path: string) => {
      asked.push(path);
      return path.endsWith(gone)
        ? json(200, { posts: [], anchor: false })
        : json(200, { posts: [post({ pid: older })] });
    });
    expect(await loadFeed(true)).toBe(true);
    expect(asked).toEqual([`/api/social/feed?before=${gone}`, `/api/social/feed?before=${before}`]);
    // The post that went is taken off the list too.
    expect(social.feed?.map((p) => p.pid)).toEqual(['a'.repeat(16), before, older]);
  });
  it('Show earlier: if every post it could start from has gone, it loads the newest again (review r1)', async () => {
    const one = 'a'.repeat(16),
      two = 'b'.repeat(16),
      fresh = 'd'.repeat(16);
    _setSocialForTest({ ...BASE, feed: [post({ pid: one }), post({ pid: two })], feedMore: true });
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (path: string) => {
      asked.push(path);
      return path.includes('before=')
        ? json(200, { posts: [], anchor: false })
        : json(200, { posts: [post({ pid: fresh })] });
    });
    expect(await loadFeed(true)).toBe(true);
    expect(asked).toEqual([`/api/social/feed?before=${two}`, `/api/social/feed?before=${one}`, '/api/social/feed']);
    expect(social.feed?.map((p) => p.pid)).toEqual([fresh]);
  });
  it('Show earlier: a page asked for before the feed was loaded afresh is dropped (it would leave a gap) (review r2)', async () => {
    const [p1, p2, p3, p9] = ['1', '2', '3', '9'].map((c) => c.repeat(16)) as [string, string, string, string];
    _setSocialForTest({ ...BASE, feed: [post({ pid: p1 }), post({ pid: p2 }), post({ pid: p3 })], feedMore: true });
    let release: () => void = () => {};
    const wait = new Promise<void>((r) => {
      release = r;
    });
    vi.stubGlobal('fetch', async (path: string) => {
      if (path === '/api/social/feed') return json(200, { posts: [post({ pid: p1 }), post({ pid: p2 })] });
      await wait;
      return json(200, { posts: [post({ pid: p9 })] });
    });
    const more = loadFeed(true);
    await loadFeed(false);
    release();
    expect(await more).toBe(true);
    expect(social.feed?.map((p) => p.pid)).toEqual([p1, p2]);
  });
  it('Show earlier: a failure part-way says so and leaves the list as it was (review r1)', async () => {
    const one = 'a'.repeat(16),
      two = 'b'.repeat(16);
    _setSocialForTest({ ...BASE, feed: [post({ pid: one }), post({ pid: two })], feedMore: true });
    vi.stubGlobal('fetch', async (path: string) =>
      path.endsWith(two) ? json(200, { posts: [], anchor: false }) : json(500, {}),
    );
    expect(await loadFeed(true)).toBe(false);
    expect(social.feed?.map((p) => p.pid)).toEqual([one, two]);
  });
  it('Show earlier keeps a change made while it loads (a post deleted meanwhile stays gone) (review r1)', async () => {
    const last = 'f'.repeat(16),
      deleted = 'b'.repeat(16),
      older = 'c'.repeat(16);
    _setSocialForTest({ ...BASE, feed: [post({ pid: deleted, own: true }), post({ pid: last })], feedMore: true });
    let release: () => void = () => {};
    const wait = new Promise<void>((r) => {
      release = r;
    });
    vi.stubGlobal('fetch', async (path: string) => {
      if (path === '/api/social/unpost') return json(200, { ok: true });
      await wait;
      return json(200, { posts: [post({ pid: older })] });
    });
    const more = loadFeed(true);
    expect(await deletePost(deleted)).toBe(true);
    release();
    expect(await more).toBe(true);
    expect(social.feed?.map((p) => p.pid)).toEqual([last, older]);
  });
  it('Show earlier asks for the posts after the last one shown, by its id', async () => {
    const last = 'f'.repeat(16);
    _setSocialForTest({ ...BASE, feed: [post({ pid: 'a'.repeat(16) }), post({ pid: last })], feedMore: true });
    let asked = '';
    vi.stubGlobal('fetch', async (path: string) => {
      asked = path;
      return json(200, { posts: [] });
    });
    expect(await loadFeed(true)).toBe(true);
    expect(asked).toBe(`/api/social/feed?before=${last}`);
    expect(social.feedMore).toBe(false);
  });
});

describe('deleting your own post (13 Dec)', () => {
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  afterEach(() => vi.unstubAllGlobals());
  it('a “···” only on your own posts, in the feed and on the post page', () => {
    _setSocialForTest({
      ...BASE,
      feed: [post({ pid: 'a'.repeat(16) }), post({ pid: 'b'.repeat(16), handle: 'alex_k', name: 'Alex', own: true })],
    });
    const h = html('FeedTab');
    expect(h.match(/aria-label="Options for your post, [^"]+"/g)).toEqual([
      'aria-label="Options for your post, Finished Lower A"',
    ]);
    const pid = 'b'.repeat(16);
    setUi({ morePage: 'friendpost', friend: pid });
    _setSocialForTest({
      ...BASE,
      postFor: pid,
      post: { post: post({ pid, handle: 'alex_k', name: 'Alex', own: true }), kudos: [], comments: [] },
    });
    expect(html('PostPage')).toContain('aria-label="Options for your post, Finished Lower A"');
  });
  it('deleted: gone from the feed at once, and the page asks afresh; refused: nothing changes', async () => {
    const pid = 'c'.repeat(16);
    _setSocialForTest({
      ...BASE,
      feed: [post({ pid, own: true }), post({ pid: 'd'.repeat(16) })],
      postFor: pid,
      post: { post: post({ pid, own: true }), kudos: [], comments: [] },
    });
    let sent: unknown = null;
    vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
      sent = { path, body: JSON.parse(String(init.body)) };
      return json(404, { error: 'not found' });
    });
    expect(await deletePost(pid)).toBe('This post can’t be seen any more');
    expect(social.feed).toHaveLength(2);
    expect(sent).toEqual({ path: '/api/social/unpost', body: { pid } });
    vi.stubGlobal('fetch', async () => json(200, { ok: true }));
    expect(await deletePost(pid)).toBe(true);
    expect(social.feed?.map((p) => p.pid)).toEqual(['d'.repeat(16)]);
    // The page is left by the sheet; opened again, it asks afresh (and gets "can't be seen").
    expect(social.postFor).toBeUndefined();
  });
});

describe('posts worth kudos (combined review, 14 Dec)', () => {
  it('a workout post shows its sets, time and new bests, the best set, and the latest comment', () => {
    _setSocialForTest({
      ...BASE,
      feed: [
        post({
          data: { name: 'Lower A', mins: 52, sets: 18, bests: 2, best: { name: 'Hip thrust', w: 45, r: 8 } },
          comments: 1,
          latest: { name: 'Kim', text: 'Strong session' },
        }),
      ],
    });
    const h = html('FeedTab'),
      t = text(h);
    for (const x of [
      '18',
      'sets',
      '52',
      'min',
      '2',
      'new bests',
      'Best:',
      'Hip thrust 45 kg × 8',
      'Kim',
      'Strong session',
    ])
      expect(t, x).toContain(x);
    // The length is one of the numbers, not also the line under the title.
    expect(t.match(/52/g)).toHaveLength(1);
  });
  it('a class, or a post from an older app: the length under the title, no numbers row, no best', () => {
    _setSocialForTest({ ...BASE, feed: [post({ data: { name: 'Lower A', mins: 52 } })] });
    const h = html('FeedTab');
    expect(h).not.toContain('postfigs');
    expect(h).not.toContain('Best:');
    expect(text(h)).toContain('52 min');
  });
});

describe('the feed as the account sends it (review r1 #1, 14 Dec)', () => {
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  afterEach(() => vi.unstubAllGlobals());
  it('keeps the numbers, the best set and the latest comment, and drops anything out of range', async () => {
    _setSocialForTest(BASE);
    const good = {
        ...post({ pid: 'a'.repeat(16) }),
        data: { name: 'Lower A', mins: 52, sets: 18, bests: 2, best: { name: 'Hip thrust', w: 45, r: 8 } },
        latest: { name: 'Kim', text: 'Strong session' },
      },
      bad = {
        ...post({ pid: 'b'.repeat(16) }),
        data: { name: 'Lower A', sets: 0, bests: 99, best: { name: 'x'.repeat(41), w: 45, r: 8 }, extra: 1 },
        latest: { name: 'Kim', text: 'x'.repeat(281) },
      };
    vi.stubGlobal('fetch', async () => json(200, { posts: [good, bad] }));
    expect(await loadFeed()).toBe(true);
    const [g, b] = social.feed ?? [];
    expect(g?.data).toEqual(good.data);
    expect(g?.latest).toEqual({ name: 'Kim', text: 'Strong session' });
    expect(b?.data).toEqual({ name: 'Lower A' });
    expect(b?.latest).toBeUndefined();
  });
});
