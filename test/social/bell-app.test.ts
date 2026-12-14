// Stage 4 in the app: the bell's words, how long ago, its button, and the Friends switches as sent. Made-up people.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { friendsOf } from '../../src/app/lib/notify.ts';
import { _setSocialForTest, type BellItem, type SocialState } from '../../src/app/lib/social.ts';

let Bell: FunctionComponent;
let NotificationsPage: FunctionComponent;
let ago: (at: number, now?: number) => string;
let bellWords: (x: BellItem) => { what: string; sub: string };
let TopBar: FunctionComponent;
beforeAll(async () => {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/components/Bell.tsx', import.meta.url))
  )) as { Bell: FunctionComponent; ago: typeof ago; bellWords: typeof bellWords };
  ({ Bell, ago, bellWords } = m);
  NotificationsPage = (
    (await import(/* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/Friends.tsx', import.meta.url)))) as {
      NotificationsPage: FunctionComponent;
    }
  ).NotificationsPage;
  TopBar = (
    (await import(
      /* @vite-ignore */ fileURLToPath(new URL('../../src/app/components/TopBar.tsx', import.meta.url))
    )) as { TopBar: FunctionComponent }
  ).TopBar;
});
const ME: SocialState = {
  loaded: true,
  me: { handle: 'alex_k', name: 'Alex' },
  requests: [],
  following: [],
  followers: [],
  blocked: [],
  counts: { requests: 0, following: 0, followers: 0 },
};
const text = (h: string): string =>
  h
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const NOW = Date.now();
const POST = { kind: 'w' as const, d: '2026-12-14', data: { name: 'Lower A', mins: 52 } };
const ITEMS: BellItem[] = [
  { kind: 'r', handle: 'jo_b', name: 'Jo', at: NOW - 4 * 3_600_000 },
  {
    kind: 'c',
    handle: 'kim_r',
    name: 'Kim',
    pid: 'a'.repeat(16),
    post: POST,
    text: 'Strong session!',
    at: NOW - 86_400_000 - 60_000,
  },
  { kind: 'k', handle: 'sam_p', name: 'Sam', pid: 'a'.repeat(16), post: POST, at: NOW - 3 * 86_400_000 },
];

describe('the bell', () => {
  it('says what each is, in the app’s words: a title and a line, as Strava does (the owner, 13 Dec)', () => {
    expect(bellWords({ kind: 'r', handle: 'jo_b', name: 'Jo', at: 0 })).toEqual({
      what: 'Jo wants to follow you',
      sub: '@jo_b',
    });
    expect(bellWords({ kind: 'k', handle: 'sam_p', name: 'Sam', pid: 'a'.repeat(16), post: POST, at: 0 })).toEqual({
      what: 'New kudos',
      sub: 'Sam gave you kudos on Finished Lower A',
    });
    expect(
      bellWords({
        kind: 'c',
        handle: 'kim_r',
        name: 'Kim',
        pid: 'a'.repeat(16),
        post: POST,
        text: 'Strong session!',
        at: 0,
      }),
    ).toEqual({ what: 'New comment', sub: 'Kim on Finished Lower A: “Strong session!”' });
  });
  it('says how long ago in words', () => {
    const now = Date.parse('2026-12-14T12:00:00Z');
    expect(ago(now - 20_000, now)).toBe('Just now');
    expect(ago(now - 60_000, now)).toBe('1 minute ago');
    expect(ago(now - 5 * 60_000, now)).toBe('5 minutes ago');
    expect(ago(now - 3_600_000, now)).toBe('1 hour ago');
    expect(ago(now - 4 * 3_600_000, now)).toBe('4 hours ago');
    expect(ago(now - 86_400_000, now)).toBe('1 day ago');
    expect(ago(now - 11 * 86_400_000, now)).toBe('11 days ago');
  });
  it('is a button to the Notifications page, with the dot and its words only when something is new', () => {
    _setSocialForTest({ ...ME, unseen: 0 });
    let h = renderToStaticMarkup(createElement(Bell));
    expect(h).toContain('aria-label="Notifications"');
    expect(h).not.toContain('aria-haspopup');
    expect(h).not.toContain('tbdot');
    _setSocialForTest({ ...ME, unseen: 2 });
    h = renderToStaticMarkup(createElement(Bell));
    expect(h).toContain('aria-label="Notifications, 2 new notifications"');
    expect(h).toContain('class="tbdot"');
  });
});

describe('Feed’s top bar (the owner, 13 Dec)', () => {
  it('search, the bell and Friends, in that order, once you have a handle; only Friends before', async () => {
    const { setUi } = await import('../../src/app/lib/ui.ts');
    setUi({ tab: 'feed', settings: false, morePage: null });
    _setSocialForTest({ ...ME, unseen: 0 });
    const labels = (h: string) => [...h.matchAll(/<button[^>]*aria-label="([^"]+)"/g)].map((m) => m[1]);
    expect(labels(renderToStaticMarkup(createElement(TopBar)))).toEqual(['Find people', 'Notifications', 'Friends']);
    _setSocialForTest({ ...ME, me: null });
    expect(labels(renderToStaticMarkup(createElement(TopBar)))).toEqual(['Friends']);
  });
});

describe('the Notifications page', () => {
  it('has its own address over Feed, and Back goes to Feed', async () => {
    const { parseHash, hashOf, hashTitle } = await import('../../src/app/lib/ui.ts');
    expect(parseHash('#friends/notifications')).toMatchObject({
      tab: 'feed',
      settings: true,
      morePage: 'notifications',
    });
    expect(hashOf({ tab: 'feed', settings: true, morePage: 'notifications' })).toBe('#friends/notifications');
    expect(hashTitle('#friends/notifications')).toBe('Notifications');
  });
  it('lists each with a face, a bold title, its line and when; a request has Approve and Decline', () => {
    _setSocialForTest({ ...ME, activity: { items: ITEMS, seen: 0 } });
    const h = renderToStaticMarkup(createElement(NotificationsPage));
    expect(h).toContain('<h1');
    expect(text(h)).toContain('Notifications');
    for (const t of [
      'Jo wants to follow you',
      '@jo_b',
      '4 hours ago',
      'New comment',
      'Kim on Finished Lower A: “Strong session!”',
      '1 day ago',
      'New kudos',
      'Sam gave you kudos on Finished Lower A',
      '3 days ago',
    ])
      expect(text(h), t).toContain(t);
    expect(h).toContain('aria-label="Approve Jo"');
    expect(h).toContain('aria-label="Decline Jo"');
    expect(h).not.toContain('role="dialog"');
  });
  it('without a handle, offers one; paused, says so (not "Can’t reach your account"; review r1)', () => {
    _setSocialForTest({ ...ME, me: null });
    expect(text(renderToStaticMarkup(createElement(NotificationsPage)))).toContain('Choose your @handle');
    _setSocialForTest({ ...ME, paused: { until: NOW + 86_400_000 } });
    const h = text(renderToStaticMarkup(createElement(NotificationsPage)));
    expect(h).not.toContain('Can’t reach your account');
    expect(h).toContain('paused');
  });
  it('says when there is nothing, and while it loads', () => {
    _setSocialForTest({ ...ME, activity: { items: [], seen: 0 } });
    expect(text(renderToStaticMarkup(createElement(NotificationsPage)))).toContain('Nothing new yet.');
    _setSocialForTest({ ...ME });
    expect(renderToStaticMarkup(createElement(NotificationsPage))).toContain('aria-busy="true"');
  });
});

describe('the Friends switches as sent', () => {
  it('keep only r, k and c, once each, in that order', () => {
    expect(friendsOf('ckr')).toBe('rkc');
    expect(friendsOf('kxk')).toBe('k');
    expect(friendsOf('')).toBe('');
    expect(friendsOf(5)).toBe('');
  });
});
