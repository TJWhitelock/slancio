// Stage 4 in the app: the bell's words, how long ago, its button, and the Friends switches as sent. Made-up people.
import { _setSentForTest, sentTab, sentWhen } from '../../src/app/lib/notify.ts';
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { friendsOf } from '../../src/app/lib/notify.ts';
import { _setSocialForTest, type BellItem, type SocialState } from '../../src/app/lib/social.ts';

let Bell: FunctionComponent;
let NotificationsPage: FunctionComponent;
let ago: (at: number, now?: number) => string;
let kudosWords: (who: { name: string }[]) => string;
let TopBar: FunctionComponent;
beforeAll(async () => {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/components/Bell.tsx', import.meta.url))
  )) as { Bell: FunctionComponent; ago: typeof ago; kudosWords: typeof kudosWords };
  ({ Bell, ago, kudosWords } = m);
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
  // People first (Tom, 28 Dec): a post's kudos grouped, first names.
  it('says who gave kudos in one line, grouped: "Sam and 2 others gave you kudos"', () => {
    expect(kudosWords([{ name: 'Sam Kerr' }])).toBe('Sam gave you kudos');
    expect(kudosWords([{ name: 'Sam Kerr' }, { name: 'Jo' }])).toBe('Sam and Jo gave you kudos');
    expect(kudosWords([{ name: 'Sam' }, { name: 'Jo' }, { name: 'Pat' }])).toBe('Sam and 2 others gave you kudos');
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
  it('search (which opens Friends, 14 Dec) once you have a handle; the bell always', async () => {
    const { setUi } = await import('../../src/app/lib/ui.ts');
    setUi({ tab: 'feed', settings: false, morePage: null });
    _setSocialForTest({ ...ME, unseen: 0 });
    const labels = (h: string) => [...h.matchAll(/<button[^>]*aria-label="([^"]+)"/g)].map((m) => m[1]);
    expect(labels(renderToStaticMarkup(createElement(TopBar)))).toEqual(['Search people', 'Notifications']);
    _setSocialForTest({ ...ME, me: null });
    // Without a handle: Friends, then the bell (last, on Home only, 17 Dec); no search.
    expect(labels(renderToStaticMarkup(createElement(TopBar)))).toEqual(['Friends', 'Notifications']);
  });
});

describe('the Notifications page', () => {
  // The bell's reminders sent (phase 2): read, and empty, unless a test says otherwise.
  beforeEach(() => _setSentForTest([]));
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
  it('people first: Requests, then On your posts (kudos grouped per post), then Sent to this phone folded', () => {
    const more: BellItem[] = [
      ...ITEMS,
      { kind: 'k', handle: 'pat_l', name: 'Pat Lee', pid: 'a'.repeat(16), post: POST, at: NOW - 2 * 86_400_000 },
      { kind: 'k', handle: 'lee_m', name: 'Lee', pid: 'a'.repeat(16), post: POST, at: NOW - 2.5 * 86_400_000 },
    ];
    _setSocialForTest({ ...ME, activity: { items: more, seen: 0 } });
    _setSentForTest([
      { k: 'w', a: '18:00', at: NOW - 3_600_000, title: 'Workout at 18:00' },
      { k: 'd', a: null, at: NOW - 7_200_000, title: 'Dinner' },
    ]);
    const h = renderToStaticMarkup(createElement(NotificationsPage)),
      t = text(h);
    expect(h).toContain('<h1');
    expect(t.indexOf('Requests')).toBeLessThan(t.indexOf('On your posts'));
    expect(t.indexOf('On your posts')).toBeLessThan(t.indexOf('Sent to this phone'));
    for (const s of [
      'Jo wants to follow you',
      '@jo_b',
      'Kim: “Strong session!”',
      'Finished Lower A · 1 day ago',
      'Pat and 2 others gave you kudos',
      'Finished Lower A · 2 days ago',
      '2 reminders in the last 2 days',
    ])
      expect(t, s).toContain(s);
    // One row for the post's three kudos; no "New kudos" or "New comment" titles any more.
    expect(t.match(/gave you kudos/g)).toHaveLength(1);
    expect(t).not.toMatch(/New kudos|New comment/);
    // Folded: the reminders show once it is opened.
    expect(h).toMatch(/aria-expanded="false"[^>]*aria-controls="nt-sent"/);
    expect(t).not.toContain('Workout at 18:00');
    expect(h).toContain('aria-label="Approve Jo"');
    expect(h).toContain('aria-label="Decline Jo"');
    // The gear opens Notification settings.
    expect(h).toContain('aria-label="Notification settings"');
    expect(h).not.toContain('role="dialog"');
  });
  // 16 Dec: the bell is on every tab and holds reminders too, so without a handle it just shows those.
  it('without a handle, asks for nothing', () => {
    _setSocialForTest({ ...ME, me: null });
    const none = text(renderToStaticMarkup(createElement(NotificationsPage)));
    expect(none).not.toContain('Choose your username');
    expect(none).toContain('No notifications.');
  });
  it('says when there is nothing, and while it loads', () => {
    vi.useFakeTimers({ now: new Date('2026-11-18T12:00:00Z'), toFake: ['Date'] });
    _setSocialForTest({ ...ME, activity: { items: [], seen: 0 } });
    _setSentForTest([]);
    // Honest (Tom, 28 Dec): "No notifications.", and with nothing sent on this phone, one way to Notification settings.
    const empty = text(renderToStaticMarkup(createElement(NotificationsPage)));
    expect(empty).toContain('No notifications.');
    expect(empty).not.toContain('Nothing new yet');
    expect(empty.match(/Notification settings/g)).toHaveLength(1);
    _setSocialForTest({ ...ME });
    expect(renderToStaticMarkup(createElement(NotificationsPage))).toContain('aria-busy="true"');
    // Reminders sent not read yet: still loading, never "Nothing new yet" first (review).
    _setSocialForTest({ ...ME, activity: { items: [], seen: 0 } });
    _setSentForTest(undefined);
    const h = renderToStaticMarkup(createElement(NotificationsPage));
    expect(h).toContain('aria-busy="true"');
    expect(h).not.toContain('No notifications.');
    vi.useRealTimers();
  });
});

// Review nit (28 Dec): reminders sent that couldn't be read never read as "No notifications.".
describe('reminders sent that could not be read', () => {
  it('says so, and never "No notifications."', () => {
    _setSocialForTest({ ...ME, activity: { items: [], seen: 0 } });
    _setSentForTest(null);
    const t = text(renderToStaticMarkup(createElement(NotificationsPage)));
    expect(t).toContain('Reminders sent couldn’t be loaded.');
    expect(t).not.toContain('No notifications.');
    _setSentForTest([]);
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

describe('when a reminder was sent (the bell, phase 2)', () => {
  const now = new Date(2026, 11, 16, 9, 0);
  it('says "Today", "Yesterday", or the day before that, with the time', () => {
    expect(sentWhen(new Date(2026, 11, 16, 7, 30).getTime(), now)).toBe('Today 07:30');
    expect(sentWhen(new Date(2026, 11, 16, 0, 0).getTime(), now)).toBe('Today 00:00');
    expect(sentWhen(new Date(2026, 11, 15, 23, 59).getTime(), now)).toBe('Yesterday 23:59');
    expect(sentWhen(new Date(2026, 11, 14, 18, 5).getTime(), now)).toBe('Mon 14 Dec 18:05');
  });
  it('each opens where it belongs: a workout Exercise, study Study, a meal Nutrition, the rest Today', () => {
    expect(['w', 'y', 'b', 'ma', 'l', 's', 'd', 'me', 'm', 'mg', 'e', 'h'].map(sentTab)).toEqual([
      'gym',
      'study',
      'food',
      'food',
      'food',
      'food',
      'food',
      'food',
      'today',
      'today',
      'today',
      'today',
    ]);
  });
});
