// Social, stage 1, in the app: the addresses of Friends, Find people and a profile (read safely from the address), the
// way back from each, You's Friends button and the You tab's dot, the handle rules shared with the server, and the pages as
// drawn. Made-up people only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { back, backTitle, hashOf, hashTitle, PAGES, parseHash, setUi, ui } from '../../src/app/lib/ui.ts';
import { _setSocialForTest, friendsDot, newWords, type SocialState } from '../../src/app/lib/social.ts';
import { handleProblem, isHandle, searchQuery, socialName, typedHandle } from '../../src/shared/social.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { MON, useDocs } from '../fixtures.ts';

type Screen = FunctionComponent;
const V: Record<string, Screen> = {};
async function load(file: string, name: string): Promise<void> {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
  )) as Record<string, Screen>;
  V[name] = m[name] as Screen;
}
const html = (name: string): string => renderToStaticMarkup(createElement(V[name] as Screen));
const text = (h: string): string =>
  h
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, '’')
    .replace(/\s+/g, ' ');
const labels = (h: string): string[] => [...h.matchAll(/<button[^>]*aria-label="([^"]+)"/g)].map((m) => m[1] ?? '');

const TODAY = addD(MON, 30);
const NONE: SocialState = {
  loaded: true,
  me: null,
  requests: [],
  following: [],
  followers: [],
  blocked: [],
  counts: { requests: 0, following: 0, followers: 0 },
};
const ME = { handle: 'alex_k', name: 'Alex' };
const LINKED: SocialState = {
  ...NONE,
  me: ME,
  requests: [{ handle: 'jo_b', name: 'Jo' }],
  following: [{ handle: 'sam_p', name: 'Sam' }],
  followers: [{ handle: 'kim_r', name: 'Kim' }],
  counts: { requests: 1, following: 1, followers: 1 },
  // Stage 4: one thing new since the bell was last opened (the request).
  unseen: 1,
};

beforeAll(async () => {
  await load('components/TopBar.tsx', 'TopBar');
  await load('components/Tabs.tsx', 'Tabs');
  await load('views/Friends.tsx', 'FriendsPage');
  await load('views/Friends.tsx', 'FriendPage');
  await load('views/settings/privacy.tsx', 'Privacy');
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T10:00:00`));
  useDocs();
  _setSocialForTest(NONE);
  setUi({ date: TODAY, settings: false, workout: false, morePage: null, tab: 'today', friend: null });
});
afterEach(() => vi.useRealTimers());

describe('addresses', () => {
  // Over You since 13 Dec (Friends' button moved there from Today).
  const page = (morePage: string, friend: string | null = null) => ({
    tab: 'feed',
    settings: true,
    morePage,
    friend,
  });
  it('opens #friends and #friends/p/<handle> over Feed (layout D, 13 Dec); #friends/find opens Friends (14 Dec)', () => {
    // Following | Followers (17 Dec): #friends is Following, #friends/followers Followers.
    expect(parseHash('#friends')).toEqual({ ...page('friends'), friendsView: 'following' });
    expect(parseHash('#friends/followers')).toEqual({ ...page('friends'), friendsView: 'followers' });
    // Find people went (decision 6A, 14 Dec): its search is on Following.
    expect(parseHash('#friends/find')).toEqual({ ...page('friends'), friendsView: 'following' });
    expect(parseHash('#friends/p/sam_p')).toEqual(page('friend', 'sam_p'));
    expect(PAGES.friends).toBe('Friends');
    expect(PAGES.findpeople).toBeUndefined();
    expect(hashTitle('#friends')).toBe('Following');
    expect(hashTitle('#friends/followers')).toBe('Followers');
    expect(hashTitle('#friends/find')).toBe('Following');
  });
  it('writes each back as its address', () => {
    expect(hashOf({ tab: 'feed', settings: true, morePage: 'friends' })).toBe('#friends');
    expect(hashOf({ tab: 'feed', settings: true, morePage: 'friends', friendsView: 'followers' })).toBe(
      '#friends/followers',
    );
    expect(hashOf({ tab: 'feed', settings: true, morePage: 'friend', friend: 'sam_p' })).toBe('#friends/p/sam_p');
    // An old-style address of the page gets its own.
    expect(parseHash('#more/friends')).toEqual({ ...page('friends'), friendsView: 'following' });
  });
  it('takes only a real handle from the address, and names nothing otherwise', () => {
    for (const h of [
      '#friends/p/Sam_P',
      '#friends/p/__proto__',
      '#friends/p/constructor/x',
      '#friends/p/admin',
      '#friends/p/sa',
      '#friends/p/',
      '#friends/p/sam%5Fp',
      '#friends/p/sam_p?x=1',
      `#friends/p/${'a'.repeat(21)}`,
      '#friends/x',
      '#friends/',
      '#friends/find/x',
    ])
      expect(parseHash(h), h).toBeNull();
    // A profile needs its handle, which only its own address carries: #more/friend is the Settings hub, as an unknown
    // page is.
    expect(parseHash('#more/friend')).toEqual({ settings: true, morePage: null });
  });
  it('a handle from the address is never used as a key: the profile page names it only as a value', () => {
    const r = parseHash('#friends/p/constructor');
    expect(r?.friend).toBe('constructor');
    expect(Object.keys(r ?? {})).toEqual(['tab', 'settings', 'morePage', 'friend']);
  });
});

describe('the way back', () => {
  // Going up is ignored for a moment after the last time (a double tap), so each test starts a little later.
  let at = 0;
  beforeEach(() => {
    at += 10_000;
    vi.setSystemTime(new Date(`${TODAY}T10:00:00`).getTime() + at);
  });
  it('from Friends opened from a link goes to Feed (layout D)', () => {
    // Starting from another tab, so it really goes to Feed.
    setUi({ tab: 'study', settings: true, morePage: 'friends' });
    expect(backTitle()).toBe('Feed');
    back();
    expect([ui.settings, ui.morePage, ui.tab]).toEqual([false, null, 'feed']);
  });
  it('from Notifications opened from a link goes to Feed (its button is on its top bar, 13 Dec)', () => {
    for (const morePage of ['notifications']) {
      setUi({ tab: 'you', settings: true, morePage });
      expect(backTitle(), morePage).toBe('Feed');
      back();
      expect([ui.settings, ui.morePage, ui.tab], morePage).toEqual([false, null, 'feed']);
      vi.setSystemTime(Date.now() + 1000);
    }
  });
  it('from a profile opened from a link goes to Friends, on the tab it was last on (17 Dec)', () => {
    setUi({ tab: 'you', settings: true, morePage: 'friend', friend: 'sam_p', friendsView: 'following' });
    expect(backTitle()).toBe('Following');
    setUi({ friendsView: 'followers' });
    expect(backTitle()).toBe('Followers');
    back();
    expect([ui.settings, ui.morePage, ui.friend, ui.friendsView]).toEqual([true, 'friends', null, 'followers']);
    setUi({ friendsView: 'following' });
  });
});

describe('Friends’ button (on Feed since layout D, 13 Dec)', () => {
  it('is Feed’s top bar’s, with or without the Planner', () => {
    setUi({ tab: 'feed' });
    // Before a handle: Friends, then the bell (last, on Home only, 17 Dec).
    expect(labels(html('TopBar'))).toEqual(['Friends', 'Notifications']);
    _setSocialForTest({ ...LINKED, unseen: 0 });
    // With one: search, which opens Friends with its box ready (decision 6A, 14 Dec), and the bell.
    expect(labels(html('TopBar'))).toEqual(['Search people', 'Notifications']);
    useDocs({}, (c) => {
      c.settings.setup = { todo: [], planner: false, nudge: true };
    });
    expect(labels(html('TopBar'))).toEqual(['Search people', 'Notifications']);
  });
  it('is only on Feed', () => {
    for (const tab of ['today', 'gym', 'study', 'food', 'you'] as const) {
      setUi({ tab });
      expect(labels(html('TopBar')), tab).not.toContain('Friends');
    }
  });
  it('has no dot of its own: the bell has it (stage 4), and the Home tab, which says so', () => {
    setUi({ tab: 'feed' });
    expect(html('TopBar')).not.toContain('tbdot');
    expect(html('Tabs')).not.toContain('tabdot');
    _setSocialForTest(LINKED);
    const h = html('TopBar');
    expect(labels(h)).toEqual(['Search people', 'Notifications, 1 new notification']);
    expect(h).toMatch(/data-opener="tb-bell"[^>]*>.*<span class="tbdot" aria-hidden="true"><\/span>/s);
    expect(h).not.toMatch(/data-opener="tb-friends"[^>]*>(?:(?!<\/button>).)*tbdot/s);
    // On the tab bar too, from any tab: a dot on Home's icon, and the tab says so.
    setUi({ tab: 'study' });
    const t = html('Tabs');
    expect(t).toContain('class="tabdot"');
    expect(t).toContain('aria-label="Home, 1 new notification"');
    _setSocialForTest({ ...LINKED, unseen: 3 });
    setUi({ tab: 'feed' });
    expect(labels(html('TopBar'))[1]).toBe('Notifications, 3 new notifications');
    expect(html('Tabs')).toContain('aria-label="Home, 3 new notifications"');
  });
});

describe('the dot', () => {
  it('shows only with a profile, not paused, and something new since the bell was opened (stage 4)', () => {
    expect(friendsDot(NONE)).toBe(false);
    expect(friendsDot({ ...NONE, loaded: false })).toBe(false);
    expect(friendsDot({ ...LINKED, unseen: 0 })).toBe(false);
    // A request still waiting but already seen in the bell: no dot.
    expect(friendsDot({ ...LINKED, unseen: 0, counts: { ...LINKED.counts, requests: 1 } })).toBe(false);
    expect(friendsDot({ ...LINKED, me: null, paused: { until: 1 } })).toBe(false);
    expect(friendsDot(LINKED)).toBe(true);
    expect(newWords(LINKED)).toBe('1 new notification');
    expect(newWords({ ...LINKED, unseen: 4 })).toBe('4 new notifications');
  });
});

describe('handle rules (shared with the server)', () => {
  it('3 to 20 lowercase letters, numbers and _, starting with a letter, not reserved', () => {
    for (const ok of ['abc', 'a_1', 'alex_k', 'z'.repeat(20), 'constructor']) expect(isHandle(ok), ok).toBe(true);
    for (const bad of ['ab', 'a'.repeat(21), '1ab', '_ab', 'Abc', 'ab-c', 'ab c', 'äbc', '', 'abc\n'])
      expect(isHandle(bad), bad).toBe(false);
    for (const r of ['slancio', 'admin', 'support', 'help', 'settings', 'me', 'you', 'friends'])
      expect(isHandle(r), r).toBe(false);
    expect(isHandle(42)).toBe(false);
  });
  it('says what is wrong in plain words', () => {
    expect(handleProblem('ab')).toBe('Use at least three characters');
    expect(handleProblem('a'.repeat(21))).toBe('Use 20 characters at most');
    expect(handleProblem('1abc')).toBe('Start with a letter');
    expect(handleProblem('ab-c')).toBe('Use only lowercase letters, numbers and _');
    expect(handleProblem('admin')).toBe('That username is reserved');
    expect(handleProblem('alex_k')).toBeNull();
  });
  it('reads what is typed as a handle could be', () => {
    expect(typedHandle('  @Alex K ')).toBe('alexk');
    expect(typedHandle('@@sam_P')).toBe('sam_p');
  });
  it('a display name is cleaned as a Slancio name is, and never holds an @', () => {
    expect(socialName('  Alex  ')).toBe('Alex');
    expect(socialName('alexorg@example.com')).toBeNull();
    expect(socialName('')).toBeNull();
    expect(socialName(7)).toBeNull();
  });
  it('a search needs two characters at least, without its @', () => {
    expect(searchQuery('a')).toBeNull();
    expect(searchQuery('@a')).toBeNull();
    expect(searchQuery(' @Al ')).toBe('al');
    expect(searchQuery('x'.repeat(41))).toBeNull();
  });
});

describe('the pages', () => {
  it('Friends: Following | Followers tabs; search and the people you follow, or requests and your followers', () => {
    _setSocialForTest(LINKED);
    // Following (17 Dec, as Strava): the search box, then the people you follow with their count. No profile header
    // (You has it) and no gear (Friends settings are a row on Settings).
    setUi({ tab: 'today', settings: true, morePage: 'friends', friendsView: 'following' });
    let h = html('FriendsPage'),
      t = text(h);
    expect(h).toMatch(/role="tab" aria-selected="true"[^>]*>Following</);
    expect(h).toMatch(/role="tab" aria-selected="false"[^>]*>Followers</);
    expect(h).toContain('aria-label="Search by name or username"');
    expect(t).toContain('People you follow 1');
    expect(t).not.toContain('Requests');
    expect(t).not.toContain('@alex_k');
    expect(t).not.toContain('People find you');
    expect(labels(h)).toEqual(expect.arrayContaining(['More for Sam']));
    expect(labels(h)).not.toContain('Friends settings');
    expect(labels(h)).not.toContain('More for Kim');
    // Followers: requests first, then the people following you with their count; no search.
    setUi({ friendsView: 'followers' });
    h = html('FriendsPage');
    t = text(h);
    expect(h).toMatch(/role="tab" aria-selected="true"[^>]*>Followers</);
    expect(t).toContain('Requests');
    expect(t).toContain('People following you 1');
    expect(h).not.toContain('aria-label="Search by name or username"');
    expect(labels(h)).toEqual(expect.arrayContaining(['Decline Jo', 'Approve Jo', 'More for Kim']));
    expect(labels(h)).not.toContain('More for Sam');
  });
  it('Friends with no handle yet asks for one (Your profile, 23 Dec)', () => {
    setUi({ tab: 'today', settings: true, morePage: 'friends' });
    expect(text(html('FriendsPage'))).toContain('Your profile');
  });
  it('Friends while a delete is kept says it is paused until the date', () => {
    _setSocialForTest({ ...NONE, paused: { until: new Date(`${addD(TODAY, 7)}T10:00:00`).getTime() } });
    setUi({ tab: 'today', settings: true, morePage: 'friends' });
    expect(text(html('FriendsPage'))).toMatch(/paused/);
  });
  it('Friends’ search: the box, no note under it (Find people’s page went, 14 Dec)', () => {
    _setSocialForTest(LINKED);
    setUi({ tab: 'today', settings: true, morePage: 'friends', friendsView: 'following' });
    expect(text(html('FriendsPage'))).not.toContain('Results show');
    expect(html('FriendsPage')).toMatch(/<input[^>]*type="search"[^>]*aria-label="Search by name or username"/);
  });
  it('a profile before approval: the initial, name, @handle, Request to follow and one line on approval', () => {
    _setSocialForTest({ ...LINKED, seen: { handle: 'sam_p', name: 'Sam', state: 'none' }, seenFor: 'sam_p' });
    setUi({ tab: 'today', settings: true, morePage: 'friend', friend: 'sam_p' });
    const h = html('FriendPage'),
      t = text(h);
    expect(t).toContain('Sam');
    expect(t).toContain('@sam_p');
    expect(t).toContain('Request to follow');
    expect(t).toContain('Once Sam approves you, you’ll see what they share.');
    expect(t).not.toContain('Approved followers only');
    expect(t).not.toContain('This week');
    expect(h).toMatch(/class="av big"[^>]*>S</);
  });
});

describe('the privacy page', () => {
  it('says what Friends keeps, who can see it, and that deleting removes it', () => {
    const t = text(html('Privacy'));
    expect(t).toContain('Friends, if you use it');
    for (const bit of [
      'Your first and last name from your plan, the username you choose',
      'your profile picture if you add one',
      'who you follow or have asked to follow, who follows you, and anyone you’ve blocked',
      'can find you by your name or username and see only your name, username, initial and picture',
      // Stage 3: posts, kudos and comments, and what you can delete.
      'kept for 8 weeks, with the kudos and comments your followers give them',
      'You can delete any of your posts, any comment on them while they’re shared, and your own comments anywhere.',
      'the database keeps a fingerprint of which post it was for 8 weeks (not what it said)',
      'Nobody is shown your email address',
      // Owner, 21 Dec: a delete erases at once; and the 30-day hold on a handle let go (review S5).
      'Deleting erases it at once, with your week’s card, your username, name, follows and blocks and what you share.',
      // Review r2: no claim about the hold beyond what it is.
      'When you change your username, the database keeps the username you gave up, for 30 days, so nobody else can take it straight away.',
      'and the username you gave up, for 30 days, so nobody else can take it straight away.',
      // Blocks stick (owner's decision on review B1).
      'If you block someone, the block stays even if they delete their account. If someone blocked you, that block stays after you delete.',
      'your email in any block someone else placed on you, so it still applies if you come back',
    ])
      expect(t).toContain(bit);
    // The hold's owner code is an unsalted hash: nothing calls it anonymous or one-way (review r2).
    expect(t).not.toMatch(/one-way|anonymous/i);
    // There is no switch for search since 13 Dec, so the page mentions none.
    expect(t).not.toMatch(/turn off being found|whether people can find you/);
  });
});
