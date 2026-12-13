// Layout D (the owner, 13 Dec): three tabs, always the same: Home (Today | Feed), Track (Exercise | Study | Diet, only
// the areas switched on, with no segment bar for one) and You. Each segment keeps its own top-bar shortcuts; Friends
// moved from You to Feed's top bar. Made-up data only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetArea, go, hashOf, parseHash, setUi, trackTab, ui } from '../../src/app/lib/ui.ts';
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
const shortcuts = (h: string): string[] => [...h.matchAll(/<button[^>]*aria-label="([^"]+)"/g)].map((m) => m[1] ?? '');
/** The tab bar's buttons, by what they say. */
const tabs = (h: string): string[] =>
  [...h.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)].map((m) => text(m[1] ?? ''));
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
  // Track's last area doesn't leak from one test to the next.
  forgetArea();
});

describe('the tab bar: Home, Track and You, always', () => {
  it('has the three tabs with every area on', () => {
    expect(tabs(html('Tabs'))).toEqual(['Home', 'Track', 'You']);
  });
  it('has the same three with only Exercise on', () => {
    onlyExercise();
    expect(tabs(html('Tabs'))).toEqual(['Home', 'Track', 'You']);
  });
  it('marks Home on Today and on Feed, Track on each area, and You on You', () => {
    for (const [tab, on] of [
      ['today', 'Home'],
      ['feed', 'Home'],
      ['gym', 'Track'],
      ['study', 'Track'],
      ['food', 'Track'],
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
  it('Track: the areas switched on, in the old tab order', () => {
    setUi({ tab: 'study' });
    expect(segs(html('Segments'))).toEqual(['Exercise', 'Study*', 'Diet']);
    expect(html('Segments')).toContain('role="tablist" aria-label="Track"');
    useDocs({}, (c) => {
      c.settings.track = { ...c.settings.track, study: false };
    });
    setUi({ tab: 'food' });
    expect(segs(html('Segments'))).toEqual(['Exercise', 'Diet*']);
  });
  it('Track with one area on: no segment bar at all', () => {
    onlyExercise();
    setUi({ tab: 'gym' });
    expect(html('Segments')).toBe('');
  });
  it('You has none of its own here (its Progress | Activity | Logbook are on the page)', () => {
    setUi({ tab: 'you' });
    expect(html('Segments')).toBe('');
  });
});

describe('the top bar: the tab’s name, and the segment’s shortcuts', () => {
  it('names the tab, not the segment', () => {
    for (const [tab, title] of [
      ['today', 'Home'],
      ['feed', 'Home'],
      ['gym', 'Track'],
      ['study', 'Track'],
      ['food', 'Track'],
      ['you', 'You'],
    ] as const) {
      setUi({ tab });
      expect(html('TopBar'), tab).toMatch(new RegExp(`<h1[^>]*>${title}</h1>`));
    }
  });
  it('keeps every shortcut, with Friends now on Feed', () => {
    const want = {
      today: ['Plan week'],
      // The bell only once Friends has loaded with a handle (stage 4): none here.
      feed: ['Friends'],
      gym: ['Workout history', 'Cardio plan'],
      study: ['Log time', 'Plans and exams'],
      food: ['Shopping list', 'Meal ideas'],
      you: ['Settings'],
    } as const;
    for (const [tab, labels] of Object.entries(want)) {
      setUi({ tab: tab as keyof typeof want });
      expect(shortcuts(html('TopBar')), tab).toEqual(labels);
    }
  });
});

describe('addresses and where Track opens', () => {
  it('#feed is Home on Feed; #home and #today are Home on Today', () => {
    expect(parseHash('#feed')).toMatchObject({ tab: 'feed', settings: false });
    expect(hashOf({ tab: 'feed', settings: false, morePage: null })).toBe('#feed');
    expect(parseHash('#home')).toMatchObject({ tab: 'today', settings: false });
    expect(parseHash('#today')).toMatchObject({ tab: 'today', settings: false });
  });
  it('Friends belongs to Feed now: Back from it goes there', () => {
    expect(parseHash('#friends')).toMatchObject({ tab: 'feed', settings: true, morePage: 'friends' });
  });
  it('Track opens on the area used last, or the first one on', () => {
    go('study');
    go('today');
    expect(trackTab()).toBe('study');
    go('food');
    expect(trackTab()).toBe('food');
    // Diet switched off since: the first area that is on.
    useDocs({}, (c) => {
      c.settings.track = { ...c.settings.track, food: 'off' };
    });
    expect(trackTab()).toBe('gym');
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
  it('Track stays with no area on (three tabs always)', () => {
    useDocs({}, (c) => {
      c.settings.track = { ...c.settings.track, train: false, study: false, food: 'off' };
    });
    expect(tabs(html('Tabs'))).toEqual(['Home', 'Track', 'You']);
    expect(trackTab()).toBeNull();
  });
  it('keeps Track’s area outside the synced documents (not under their prefix)', () => {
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
    expect(text(html('FeedTab'))).toContain('Choose your @handle');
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
  it('signing out clears Track’s area with the rest of this phone’s copy', () => {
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
