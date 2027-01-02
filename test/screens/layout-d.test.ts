// Layout D (the owner, 13 Dec): Home (Today | Feed), the areas, and You. Track has since split into Health and Study
// (test/screens/health-study.test.ts has the tabs, segments and titles). Each segment keeps its own top-bar shortcuts; Friends
// moved from You to Feed's top bar. Made-up data only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetArea, go, hashOf, healthTab, parseHash, setUi, ui } from '../../src/app/lib/ui.ts';
import { AREA_KEY, LS, lsClear, lsKeys } from '../../src/app/lib/storage.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { MON, useDocs } from '../fixtures.ts';
import { _setSocialForTest, type SocialState } from '../../src/app/lib/social.ts';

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
    .replace(/\s+/g, ' ')
    .trim();
/** The top bar's buttons, by their aria-labels, in order. */
const shortcuts = (h: string): string[] =>
  // The shortcuts after the title (Today's title is itself a button that picks a date, 28 Dec).
  [...h.matchAll(/<button(?![^>]*class="tbdate")[^>]*aria-label="([^"]+)"/g)].map((m) => m[1] ?? '');
/** The segments, by name, with * on the one chosen. */
const segs = (h: string): string[] =>
  [...h.matchAll(/<button[^>]*role="tab"[^>]*aria-selected="(true|false)"[^>]*>([\s\S]*?)<\/button>/g)].map(
    (m) => `${text(m[2] ?? '')}${m[1] === 'true' ? '*' : ''}`,
  );
const current = (h: string): string[] =>
  [...h.matchAll(/<button[^>]*aria-current="page"[^>]*>([\s\S]*?)<\/button>/g)].map((m) => text(m[1] ?? ''));

const TODAY = addD(MON, 30);
const onlyExercise = () =>
  useDocs({}, (c) => {
    c.settings.track = { ...c.settings.track, study: false, food: 'off' };
  });

beforeAll(async () => {
  await load('components/TopBar.tsx', 'TopBar');
  await load('components/Tabs.tsx', 'Tabs');
  await load('components/Segments.tsx', 'Segments');
  await load('views/You.tsx', 'YouTab');
  await load('views/Friends.tsx', 'FeedTab');
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T10:00:00`));
  useDocs();
  setUi({ date: TODAY, settings: false, workout: false, morePage: null, tab: 'today', you: 'progress' });
});
afterEach(() => {
  vi.useRealTimers();
  // Health's last area doesn't leak from one test to the next.
  forgetArea();
});

describe('the tab bar', () => {
  it('marks Home on Today and on Feed, and You on You', () => {
    for (const [tab, on] of [
      // Home's Today says the day instead (combined review, 14 Dec): tested in today-e.
      ['feed', 'Home'],
      ['you', 'You'],
    ] as const) {
      setUi({ tab });
      expect(current(html('Tabs')), tab).toEqual([on]);
    }
  });
});

describe('the segments under the top bar', () => {
  it('Home: Today | Feed, as tabs', () => {
    expect(segs(html('Segments'))).toEqual(['Today*', 'Feed']);
    setUi({ tab: 'feed' });
    expect(segs(html('Segments'))).toEqual(['Today', 'Feed*']);
    expect(html('Segments')).toContain('role="tablist" aria-label="Home"');
  });
  it('Health with one area on: no segment bar at all', () => {
    onlyExercise();
    setUi({ tab: 'gym' });
    expect(html('Segments')).toBe('');
  });
  it('You has none of its own here (its Progress | History are on the page)', () => {
    setUi({ tab: 'you' });
    expect(html('Segments')).toBe('');
  });
});

describe('the top bar: the tab’s name, and the segment’s shortcuts', () => {
  it('names the tab, not the segment', () => {
    for (const [tab, title] of [
      // Home's Today says the day instead (combined review, 14 Dec): tested in today-e.
      ['feed', 'Home'],
      ['gym', 'Health'],
      ['study', 'Study'],
      ['food', 'Health'],
      ['you', 'You'],
    ] as const) {
      setUi({ tab });
      expect(html('TopBar'), tab).toMatch(new RegExp(`<h1[^>]*>${title}</h1>`));
    }
  });
  it('keeps every shortcut, with Friends now on Feed', () => {
    const want = {
      today: ['This day', 'Plan week'],
      // Search only once Friends has loaded with a handle (stage 4): none here.
      feed: ['Friends'],
      gym: ['Past workouts', 'Cardio plan'],
      study: ['Log time', 'Subjects and exams'],
      // The shopping lists' basket (31 Dec); Recipes (the book icon) only once a recipe import is live: not here
      // (test/recipes/logit.test.ts).
      food: ['Shopping lists'],
      you: ['Settings'],
    } as const;
    for (const [tab, labels] of Object.entries(want)) {
      setUi({ tab: tab as keyof typeof want });
      // The bell last, on Home only (Today and Feed, 17 Dec).
      const home = tab === 'today' || tab === 'feed';
      expect(shortcuts(html('TopBar')), tab).toEqual(home ? [...labels, 'Notifications'] : [...labels]);
    }
  });
});

describe('addresses and where Health opens', () => {
  it('#feed is Home on Feed; #today is Home on Today', () => {
    expect(parseHash('#feed')).toMatchObject({ tab: 'feed', settings: false });
    expect(hashOf({ tab: 'feed', settings: false, morePage: null })).toBe('#feed');
    expect(parseHash('#today')).toMatchObject({ tab: 'today', settings: false });
  });
  it('Friends belongs to Feed now: Back from it goes there', () => {
    expect(parseHash('#friends')).toMatchObject({ tab: 'feed', settings: true, morePage: 'friends' });
  });
  it('Health opens on the area used last, or the other one on', () => {
    go('food');
    go('study');
    go('today');
    expect(healthTab()).toBe('food');
    go('gym');
    expect(healthTab()).toBe('gym');
    go('food');
    // Nutrition switched off since: Exercise.
    useDocs({}, (c) => {
      c.settings.track = { ...c.settings.track, food: 'off' };
    });
    expect(healthTab()).toBe('gym');
    expect(ui.tab).toBe('food');
  });
});

describe('your profile picture (the owner, 13 Dec)', () => {
  const ME: SocialState = {
    loaded: true,
    me: { handle: 'alex_k', name: 'Alex', pic: 3 },
    requests: [],
    following: [],
    followers: [],
    blocked: [],
    counts: { requests: 0, following: 0, followers: 0 },
  };
  afterEach(() => _setSocialForTest({ ...ME, loaded: false, me: null }));
  it('is the You tab’s badge once you have one; the initial before', () => {
    useDocs({}, (c) => {
      c.settings.name = 'Alex';
    });
    _setSocialForTest({ ...ME, me: { handle: 'alex_k', name: 'Alex' } });
    expect(html('Tabs')).not.toContain('<img');
    _setSocialForTest(ME);
    expect(html('Tabs')).toMatch(/class="avt"[^>]*>A<img[^>]*src="\/api\/social\/pic\/alex_k\?v=3"/);
  });
  it('opens from the photo at the top of You, which says what it does', () => {
    _setSocialForTest(ME);
    setUi({ tab: 'you' });
    const h = html('YouTab');
    expect(h).toMatch(/<button[^>]*aria-label="Change profile picture"[^>]*aria-haspopup="dialog"/);
    expect(h).toContain('class="camb"');
  });
  it('with no handle yet, the initial at the top of You is not a button', () => {
    _setSocialForTest({ ...ME, me: null });
    setUi({ tab: 'you' });
    expect(html('YouTab')).not.toContain('Change profile picture');
  });
});

describe('review r1', () => {
  it('keeps Health’s area outside the synced documents (not under their prefix)', () => {
    expect(AREA_KEY.startsWith(LS)).toBe(false);
  });
  it('Feed before a handle: offers one, and opens no sheet on Home', () => {
    _setSocialForTest({
      loaded: true,
      me: null,
      requests: [],
      following: [],
      followers: [],
      blocked: [],
      counts: { requests: 0, following: 0, followers: 0 },
    });
    setUi({ tab: 'feed', sheet: null });
    // What it is first (combined review, 14 Dec): what is shared, what never is, who sees it; then the button.
    const t = text(html('FeedTab'));
    for (const x of ['A small, private feed', 'Never your weight', 'Only people you approve', 'Set up your profile'])
      expect(t, x).toContain(x);
    expect(ui.sheet).toBeNull();
  });
  it('Feed with no answer from the account: says so, with Try again (not Loading… for ever)', () => {
    _setSocialForTest({
      loaded: false,
      failed: true,
      me: null,
      requests: [],
      following: [],
      followers: [],
      blocked: [],
      counts: { requests: 0, following: 0, followers: 0 },
    });
    const t = text(html('FeedTab'));
    expect(t).toContain('Can’t reach your account');
    expect(t).toContain('Try again');
    expect(t).not.toContain('Loading');
  });
});

describe('review r2', () => {
  it('signing out clears Health’s area with the rest of this phone’s copy', () => {
    const m = new Map<string, string>([
      [AREA_KEY, 'study'],
      ['other-site-key', 'x'],
    ]);
    vi.stubGlobal('localStorage', {
      get length() {
        return m.size;
      },
      key: (i: number) => [...m.keys()][i] ?? null,
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => m.set(k, v),
      removeItem: (k: string) => m.delete(k),
    });
    try {
      expect(lsKeys()).toContain(AREA_KEY);
      lsClear();
      expect(m.has(AREA_KEY)).toBe(false);
      expect(m.has('other-site-key')).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('Try again after no answer goes back to Loading… at once', async () => {
    const { retrySocial, social } = await import('../../src/app/lib/social.ts');
    _setSocialForTest({
      loaded: false,
      failed: true,
      me: null,
      requests: [],
      following: [],
      followers: [],
      blocked: [],
      counts: { requests: 0, following: 0, followers: 0 },
    });
    vi.stubGlobal('fetch', () => new Promise(() => {}));
    try {
      void retrySocial();
      const s = (await import('../../src/app/lib/social.ts')).social;
      expect(s.failed).toBeUndefined();
      expect(text(html('FeedTab'))).toContain('Loading');
      expect(social).toBeDefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('one dot on Feed (stage 4)', () => {
  it('the Feed segment has it from Today; on Feed itself only the bell does', () => {
    _setSocialForTest({
      loaded: true,
      me: { handle: 'alex_k', name: 'Alex' },
      requests: [],
      following: [],
      followers: [],
      blocked: [],
      counts: { requests: 0, following: 0, followers: 0 },
      unseen: 1,
    });
    setUi({ tab: 'today' });
    expect(html('Segments')).toContain('segdot');
    expect(html('Segments')).toContain('aria-label="Feed, 1 new notification"');
    setUi({ tab: 'feed' });
    expect(html('Segments')).not.toContain('segdot');
    expect(html('TopBar')).toMatch(/data-opener="tb-bell"[^>]*>.*tbdot/s);
  });
});
