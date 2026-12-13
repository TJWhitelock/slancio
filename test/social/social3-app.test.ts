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
  loadPost,
  postWords,
  type SocialState,
  social,
} from '../../src/app/lib/social.ts';
import { parseHash, setUi, toggleOpen, ui } from '../../src/app/lib/ui.ts';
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
  it('opens on Feed: tabs with Feed selected, and the note when there is nothing yet', () => {
    _setSocialForTest({ ...BASE, feed: [] });
    const h = html('FriendsPage'),
      t = text(h);
    expect(h).toMatch(/role="tablist"/);
    expect(h).toMatch(/role="tab"[^>]*aria-selected="true"[^>]*>Feed|aria-selected="true"[^>]*role="tab"[^>]*>Feed/);
    expect(t).toContain('Workouts, study targets and exams from you and the people you follow show here');
    expect(t).not.toContain('Following');
  });
  it('People: the lists, as before', () => {
    _setSocialForTest({ ...BASE, feed: [] });
    toggleOpen('fr-people', false);
    const t = text(html('FriendsPage'));
    expect(t).toContain('Following');
    expect(t).not.toContain('Workouts, study targets and exams');
  });
  it('the feed in groups, newest first, with kudos and comments on each post', () => {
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
    const h = html('FriendsPage'),
      t = text(h);
    expect(t.indexOf('Today')).toBeLessThan(t.indexOf('Earlier this week'));
    expect(t.indexOf('Earlier this week')).toBeLessThan(t.lastIndexOf('Earlier '));
    expect(h).toContain('aria-label="Sam: Finished Lower A"');
    expect(h).toContain('aria-label="You: Hit this week’s study target"');
    expect(h).toMatch(/aria-pressed="true"[^>]*aria-label="Kudos, 2"|aria-label="Kudos, 2"[^>]*aria-pressed="true"/);
    expect(h).toContain('aria-label="Comments, 1"');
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
    const h = html('FriendsPage');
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
