// The owner's navigation (11 Dec): five tabs (Today, Exercise, Study, Diet, You), a slim top bar on every tab with the
// tab's name as its visible heading and one or two shortcuts, and You as a tab of its own (option C): a profile row,
// Progress | Logbook, the last 12 weeks, this week's tiles, 12-week trends and the rows the old You page had.
// Made-up data only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { GROUP_TITLES, groupOf, hashOf, hashTitle, parseHash, setUi, TAB_TITLES, ui } from '../../src/app/lib/ui.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { heat, trendRows } from '../../src/app/lib/youview.ts';
import { addD, fmtD } from '../../src/shared/model/dates.ts';
import type { Day } from '../../src/shared/model/types.ts';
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
const text = (h: string): string => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
/** The aria-labels of the top bar's buttons, in order. */
const shortcuts = (h: string): string[] => [...h.matchAll(/<button[^>]*aria-label="([^"]+)"/g)].map((m) => m[1] ?? '');

const TODAY = addD(MON, 30); // a Wednesday, the plan's fifth week
const youAt = { tab: 'you', settings: false, morePage: null, workout: false };

beforeAll(async () => {
  await load('components/TopBar.tsx', 'TopBar');
  await load('components/Tabs.tsx', 'Tabs');
  await load('views/You.tsx', 'YouTab');
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T10:00:00`));
  useDocs();
  setUi({ date: TODAY, settings: false, workout: false, morePage: null, tab: 'today', you: 'progress' });
});
afterEach(() => vi.useRealTimers());

describe('addresses: You is a tab', () => {
  it('names You as a tab (and, since layout D, Feed as Home’s second segment)', () => {
    expect(TAB_TITLES).toEqual({
      today: 'Today',
      feed: 'Feed',
      gym: 'Exercise',
      study: 'Study',
      food: 'Nutrition',
      you: 'You',
    });
  });
  it('opens #you as the tab, on Progress, and #you/history on History (14 Dec)', () => {
    expect(parseHash('#you')).toEqual({ ...youAt, you: 'progress' });
    expect(parseHash('#you/history')).toEqual({ ...youAt, you: 'activity' });
    expect(parseHash('#you/activity')).toEqual({ ...youAt, you: 'activity' });
    expect(hashOf({ tab: 'you', settings: false, morePage: null, you: 'progress' })).toBe('#you');
    expect(hashOf({ tab: 'you', settings: false, morePage: null, you: 'activity' })).toBe('#you/history');
    expect(hashTitle('#you')).toBe('You');
    expect(hashTitle('#you/history')).toBe('You');
  });
  it('opens every old address of You on the tab', () => {
    for (const h of ['#progress', '#more/you']) expect(parseHash(h), h).toEqual({ ...youAt, you: 'progress' });
    // The Logbook went (14 Dec): its old addresses open History, which took its place (readiness P13).
    for (const h of ['#progress/logbook', '#more/logbook', '#you/logbook'])
      expect(parseHash(h), h).toEqual({ ...youAt, you: 'activity' });
    // You's pages are still pages, at their own addresses.
    for (const p of ['week', 'trends', 'body']) {
      expect(parseHash(`#you/${p}`), p).toEqual({ settings: true, morePage: p });
      expect(parseHash(`#progress/${p}`), p).toEqual({ settings: true, morePage: p });
    }
    expect(hashTitle('#you/week')).toBe('Week review');
  });
});

describe('the top bar', () => {
  it("is one row with the tab's name as the page's visible heading, and no initial button or context line", () => {
    for (const tab of ['today', 'feed', 'gym', 'study', 'food', 'you'] as const) {
      setUi({ tab });
      const h = html('TopBar');
      // Layout D: the bottom tab's name (Home, Health, Study or You); Today says its day (combined review, 14 Dec).
      const title = tab === 'today' ? fmtD(ui.date) : GROUP_TITLES[groupOf(tab)];
      expect(h, tab).toContain(`<h1 tabindex="-1">${title}</h1>`);
      expect(h, tab).not.toContain('class="sr"');
      expect(h, tab).not.toContain('class="me"');
      expect(h, tab).not.toContain('ctx');
    }
  });
  it("has each tab's shortcuts", () => {
    const want = {
      // 13 Dec: each shortcut is the one way in; Friends moved from Today to You, then (layout D) to Feed.
      today: ['This day', 'Plan week'],
      // The bell only once Friends has loaded with a handle (stage 4): none here.
      feed: ['Friends'],
      gym: ['Past workouts', 'Cardio plan'],
      study: ['Log time', 'Plans and exams'],
      // Recipes (the book icon) only once a recipe import is live: none here (test/recipes/logit.test.ts).
      food: [],
      you: ['Settings'],
    } as const;
    for (const [tab, labels] of Object.entries(want)) {
      setUi({ tab: tab as keyof typeof want });
      // The bell last, on Home only (Today and Feed, 17 Dec).
      const home = tab === 'today' || tab === 'feed';
      expect(shortcuts(html('TopBar')), tab).toEqual(home ? [...labels, 'Notifications'] : [...labels]);
    }
  });
  it('leaves out Plan week without the Planner (Today then has only This day); meal suggestions off changes nothing on Nutrition', () => {
    useDocs({}, (c) => {
      c.settings.setup = { todo: [], planner: false, nudge: true };
      c.settings.show = { ...c.settings.show, mealIdeas: false };
    });
    setUi({ tab: 'today' });
    expect(shortcuts(html('TopBar'))).toEqual(['This day', 'Notifications']);
    setUi({ tab: 'food' });
    expect(shortcuts(html('TopBar'))).toEqual([]);
  });
});

describe('the tab bar', () => {
  it('has Home, Health, Study and You (13 Dec), You last with the initial as its icon, filled when it is the open tab', () => {
    useDocs({}, (c) => {
      c.settings.name = 'Robin';
    });
    setUi({ tab: 'today' });
    let h = html('Tabs');
    expect([...h.matchAll(/<button[^>]*>.*?<\/button>/g)].map((m) => text(m[0]).trim().slice(-8))).toEqual([
      'Home',
      'Health',
      'Study',
      'R You',
    ]);
    expect(h).toMatch(/<span class="avt" aria-hidden="true">R<\/span>You<\/button>/);
    setUi({ tab: 'you' });
    h = html('Tabs');
    expect(h).toMatch(/aria-current="page"[^>]*><span class="avt" aria-hidden="true">R<\/span>You/);
  });
  it('hides an area that is off, and always shows You', () => {
    useDocs({}, (c) => {
      c.settings.track = { ...c.settings.track, study: false, train: false };
    });
    const h = html('Tabs');
    expect(text(h)).not.toContain('Study');
    expect(text(h)).not.toContain('Exercise');
    expect(text(h)).toContain('You');
  });
});

describe('You (option C)', () => {
  it('has the profile row, Progress | History as real tabs, and no social counts before a handle', () => {
    useDocs({}, (c) => {
      c.settings.name = 'Robin';
    });
    setUi({ tab: 'you' });
    const h = html('YouTab');
    expect(h).toContain('>Robin<');
    expect(h).toMatch(/role="tablist" aria-label="You"/);
    // Each tab: its icon (read as nothing), then its name (12 Dec, Strava-style).
    expect(h).toMatch(/role="tab" [^>]*aria-selected="true"[^>]*><svg[^>]*aria-hidden="true"[\s\S]*?<\/svg>Progress</);
    expect(h).toMatch(/role="tab" [^>]*aria-selected="false"[^>]*><svg[\s\S]*?<\/svg>History</);
    expect(h).not.toContain('Logbook');
    expect(h).toMatch(/role="tabpanel"/);
    for (const x of ['following', 'follower', 'Following', 'Followers']) expect(h, x).not.toContain(x);
  });
  it('has the last 12 weeks, this week, the trends and the rows on Progress', () => {
    setUi({ tab: 'you' });
    const h = html('YouTab');
    expect(h).toContain('Last 12 weeks');
    // 84 days, plus the key's four squares (Less to More, 15 Dec).
    expect(h.match(/class="hd[^"]*"/g)).toHaveLength(84 + 4);
    for (const x of ['Workouts', 'Study']) expect(text(h), x).toContain(x);
    // Protein only with Track macros (18 Dec): the default plan ticks meals.
    expect(text(h)).not.toContain('Protein');
    // Goals left You's rows on 14 Dec (each area's own page says how long it runs).
    for (const x of ['Week review', 'Trends', 'Body']) expect(h, x).toContain(`>${x}<`);
  });
  it('shows History on History', () => {
    setUi({ tab: 'you', you: 'activity' });
    const h = html('YouTab');
    expect(h).toMatch(/aria-selected="true"[^>]*><svg[\s\S]*?<\/svg>History</);
    expect(h).not.toContain('Last 12 weeks');
    expect(h).not.toContain('class="navbar"');
  });
  it('leaves out the tile of an area that is off', () => {
    useDocs({}, (c) => {
      c.settings.track = { ...c.settings.track, study: false };
    });
    setUi({ tab: 'you' });
    const h = html('YouTab');
    expect(text(h)).toContain('Workouts');
    expect(h).not.toMatch(/<dt>Study<\/dt>/);
  });
});

describe('the last 12 weeks', () => {
  // The heat map You draws (heat().days; the old twelveWeeks wrapper went in the dead-code clean-up, 15 Dec).
  it('is 84 days, oldest first, a week to a column, with days before the plan and days to come empty', () => {
    const cells = heat(TODAY).days;
    expect(cells).toHaveLength(84);
    expect(cells[0]?.d).toBe(addD(MON, 7 * 4 - 77));
    expect(cells[83]?.d).toBe(addD(MON, 34));
    for (const c of cells) if (c.d < MON || c.d > TODAY) expect(c.level, c.d).toBeNull();
    for (const c of cells) if (c.d >= MON && c.d <= TODAY) expect(c.level, c.d).not.toBeNull();
  });
  it('on a brand-new plan, says there is nothing to count yet, never "0 of 0 days" (final review r1 N5)', () => {
    useDocs({}, (c) => {
      c.settings.start = TODAY;
    });
    setUi({ tab: 'you' });
    const label = () => html('YouTab').match(/class="heat" role="img" aria-label="([^"]+)"/)?.[1];
    expect(label()).toBe('Days done over the last 12 weeks: nothing to count yet');
    // Nobody is counted against before they have logged anything, as in Week review's row below it.
    useDocs();
    expect(label()).toBe('Days done over the last 12 weeks: nothing to count yet');
    // Then the days mostly done are counted.
    useDocs({ [addD(MON, 28)]: { t: { s: { m: 60, k: 'study', l: 'Study' } } } });
    expect(label()).toMatch(/^Days done over the last 12 weeks: \d+ of [1-9]\d* days mostly done$/);
  });
  it('is darker the more of the day is done', () => {
    // Monday's plan has the gym, study and a routine; ticking more of it fills the square more.
    const days: Record<string, Day> = {
      [addD(MON, 7)]: {},
      [addD(MON, 14)]: { t: { a: { m: 0, k: 'routine', l: 'Wake up' } } },
      [addD(MON, 21)]: {
        t: { a: { m: 0, k: 'routine', l: 'Wake up' }, s: { m: 60, k: 'study', l: 'Study' } },
        gym: { choice: 'lowerA', done: true },
      } as Day,
      [addD(MON, 28)]: { off: 'Sick day' },
    };
    // Only the schedule counts here: no meals, habits or weigh-ins.
    useDocs(days, (c) => {
      c.settings.track = { ...c.settings.track, food: 'off', habits: false, weight: false };
    });
    const at = (d: string) => heat(TODAY).days.find((c) => c.d === d)?.level;
    expect(at(addD(MON, 7))).toBe(0);
    expect(at(addD(MON, 14))).toBeGreaterThan(0);
    expect(at(addD(MON, 21))).toBeGreaterThan(at(addD(MON, 14)) ?? 0);
    // A day off counts as complete, as on the week strip.
    expect(at(addD(MON, 28))).toBe(3);
  });
});

describe('the trends', () => {
  it('has a row only where there is data', () => {
    expect(trendRows(TODAY).map((r) => r.k)).toEqual([]);
    useDocs({
      [addD(MON, 2)]: { w: 70 } as Day,
      [addD(MON, 9)]: { w: 69.4 } as Day,
      [addD(MON, 7)]: { t: { s: { m: 90, k: 'study', l: 'Study' } } },
    });
    expect(trendRows(TODAY).map((r) => r.k)).toEqual(['study', 'weight']);
  });
  it('keeps the trend of an area switched off (the owner’s rule)', () => {
    useDocs({ [addD(MON, 7)]: { t: { s: { m: 90, k: 'study', l: 'Study' } } } }, (c) => {
      c.settings.track = { ...c.settings.track, study: false };
    });
    expect(trendRows(TODAY).map((r) => r.k)).toEqual(['study']);
    expect(cfg().settings.track.study).toBe(false);
  });
});

it('keeps You open on the segment last chosen', () => {
  setUi({ tab: 'you', you: 'activity' });
  expect(ui.you).toBe('activity');
});
