// Phase L1 (Option A): four area tabs (Today, Exercise, Study, Diet), the You page behind the avatar, Progress spread
// over the areas and You, and Plan week opened from Today. The old addresses still open the same things.
// The owner's navigation (11 Dec) changed some of this deliberately: You is a fifth tab (#you), the Logbook its second
// view (#you/logbook), and each tab has a visible title in a top bar with shortcuts, in place of the one line and the
// initial button (test/screens/nav-you.test.ts has the rest).
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hashOf, hashTitle, PAGES, parseHash, setUi, TAB_TITLES } from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { MON, useDocs } from '../fixtures.ts';
import { goalsState } from '../../src/app/lib/coaching.ts';
import { todayLabel } from '../../src/app/lib/goals.ts';
import { today } from '../../src/shared/model/dates.ts';

const tabAt = { settings: false, morePage: null, workout: false };

describe('L1: the tabs are Today, Exercise, Study and Diet', () => {
  it('names the tabs, with Train now Exercise and Eat now Diet, no Progress tab, and Feed (layout D, 13 Dec)', () => {
    expect(TAB_TITLES).toEqual({
      today: 'Today',
      feed: 'Feed',
      gym: 'Exercise',
      study: 'Study',
      food: 'Nutrition',
      you: 'You',
    });
  });
  it('writes the new addresses, and opens them', () => {
    expect(hashOf({ tab: 'gym', settings: false, morePage: null })).toBe('#exercise');
    expect(hashOf({ tab: 'food', settings: false, morePage: null })).toBe('#diet');
    expect(parseHash('#exercise')).toEqual({ tab: 'gym', ...tabAt });
    expect(parseHash('#diet')).toEqual({ tab: 'food', ...tabAt });
    expect(hashTitle('#exercise')).toBe('Exercise');
    expect(hashTitle('#diet')).toBe('Nutrition');
  });
  it('still opens the old addresses of each tab (saved links, the last tab open)', () => {
    for (const h of ['#gym', '#train']) expect(parseHash(h), h).toEqual({ tab: 'gym', ...tabAt });
    for (const h of ['#food', '#eat']) expect(parseHash(h), h).toEqual({ tab: 'food', ...tabAt });
    // Rewritten to the new address.
    for (const [old, now] of [
      ['#gym', '#exercise'],
      ['#train', '#exercise'],
      ['#food', '#diet'],
      ['#eat', '#diet'],
    ] as const)
      expect(hashOf({ tab: 'today', settings: false, morePage: null, ...parseHash(old) }), old).toBe(now);
  });
  it("opens a tab's pages at the new address and the old one", () => {
    expect(hashOf({ tab: 'gym', settings: true, morePage: 'programme' })).toBe('#exercise/programme');
    expect(hashOf({ tab: 'food', settings: true, morePage: 'recipes' })).toBe('#diet/recipes');
    for (const h of ['#exercise/programme', '#gym/programme', '#train/programme'])
      expect(parseHash(h), h).toEqual({ tab: 'gym', settings: true, morePage: 'programme' });
    // Meal ideas' addresses open Recipes (the cookbook, 22 Dec).
    for (const h of ['#diet/ideas', '#food/ideas', '#eat/ideas'])
      expect(parseHash(h), h).toEqual({ tab: 'food', settings: true, morePage: 'recipes' });
    expect(hashTitle('#exercise/programme')).toBe('Your programme');
  });
});

describe('L1: You, behind the avatar, takes what Progress had', () => {
  it('has You and its pages: Week review, Trends and Body log (You and its Logbook a tab since 11 Dec)', () => {
    expect(PAGES.you).toBeUndefined();
    expect(PAGES.logbook).toBeUndefined();
    expect(PAGES.week).toBe('Week review');
    expect(PAGES.trends).toBe('Trends');
    expect(parseHash('#you')).toEqual({ tab: 'you', settings: false, morePage: null, workout: false, you: 'progress' });
    expect(hashOf({ tab: 'you', settings: false, morePage: null })).toBe('#you');
    for (const p of ['week', 'trends', 'body']) {
      expect(parseHash(`#you/${p}`), p).toEqual({ settings: true, morePage: p });
      expect(hashOf({ tab: 'gym', settings: true, morePage: p }), p).toBe(`#you/${p}`);
    }
    expect(hashTitle('#you')).toBe('You');
    expect(hashTitle('#you/week')).toBe('Week review');
  });
  it('opens the old Progress addresses on You and its pages', () => {
    expect(parseHash('#progress')).toMatchObject({ tab: 'you', settings: false, you: 'progress' });
    expect(parseHash('#progress/week')).toEqual({ settings: true, morePage: 'week' });
    expect(parseHash('#progress/trends')).toEqual({ settings: true, morePage: 'trends' });
    expect(parseHash('#progress/body')).toEqual({ settings: true, morePage: 'body' });
    // The Logbook went (14 Dec): its old address opens History, which took its place (readiness P13).
    expect(parseHash('#progress/logbook')).toMatchObject({ tab: 'you', settings: false, you: 'activity' });
    expect(parseHash('#body')).toEqual({ settings: true, morePage: 'body' });
    expect(hashOf({ tab: 'today', settings: false, morePage: null, ...parseHash('#progress/week') })).toBe('#you/week');
  });
  it('opens Plan week from Today, at its own address', () => {
    expect(PAGES.planweek).toBe('Plan week');
    expect(parseHash('#today/plan')).toEqual({ tab: 'today', settings: true, morePage: 'planweek' });
    expect(hashOf({ tab: 'gym', settings: true, morePage: 'planweek' })).toBe('#today/plan');
    expect(hashTitle('#today/plan')).toBe('Plan week');
  });
  it('ignores addresses that name nothing', () => {
    for (const h of ['#you/nothing', '#you/constructor', '#you/__proto__', '#exercise/ideas', '#progress/nothing'])
      expect(parseHash(h), h).toBeNull();
  });
});

/* ----- the screens (rendered to HTML; the test type-check has no JSX, so they are loaded by path) ----- */
type Screen = FunctionComponent;
const V: Record<string, Screen> = {};
async function load(file: string, name: string): Promise<void> {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
  )) as Record<string, Screen>;
  V[name] = m[name] as Screen;
}
const html = (name: string): string => renderToStaticMarkup(createElement(V[name] as Screen));
const WED = addD(MON, 9); // a Wednesday, the plan's second week

describe('L1: the screens', () => {
  beforeAll(async () => {
    await load('components/TopBar.tsx', 'TopBar');
    await load('views/You.tsx', 'YouTab');
    await load('views/train/Home.tsx', 'Train');
    await load('components/StudyTimer.tsx', 'StudyTimer');
    await load('views/PlanWeek.tsx', 'PlanWeekPage');
    await load('views/Week.tsx', 'WeekReviewPage');
    await load('views/Food.tsx', 'Food');
  });
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${WED}T10:00:00`));
    useDocs();
    setUi({ date: WED, settings: false, workout: false });
  });
  afterEach(() => vi.useRealTimers());

  // The owner's navigation (11 Dec), deliberately reversed: each tab's name is its visible title, in the top bar; the
  // one line and the initial button went.
  it('has a visible title on each tab, and no line, initial button or overline at the top', () => {
    // The bottom tab's name (Home, Health or Study, 13 Dec); the segment is said under it.
    // Today says its day instead (combined review, 14 Dec).
    for (const [tab, name] of [
      ['feed', 'Home'],
      ['gym', 'Health'],
      ['study', 'Study'],
      ['food', 'Health'],
    ] as const) {
      setUi({ tab });
      const h = html('TopBar');
      expect(h, tab).toContain(`<h1 tabindex="-1">${name}</h1>`);
      expect(h, tab).not.toContain('class="sr"');
      expect(h, tab).not.toContain('ctx');
      expect(h, tab).not.toContain('aria-label="You"');
      expect(h, tab).not.toContain('class="over');
      expect(h, tab).not.toMatch(/day streak/);
    }
  });
  // The owner's navigation (11 Dec): the dated goal's week left the top of Exercise with the line; it is the value of
  // You's Goals row (as of Settings' Goals row), and the phase is on Exercise's card.
  it('says the dated goal’s week on You’s Goals row, and no longer at the top of Exercise', () => {
    useDocs({}, (c) => {
      c.goals = {
        v: 1,
        training: { kind: 'dated', start: MON, end: addD(MON, 12 * 7 - 1), set: MON },
        study: { kind: 'ongoing' },
        eating: { kind: 'ongoing' },
      } as never;
    });
    setUi({ tab: 'gym' });
    expect(html('TopBar')).not.toMatch(/Week \d+ of/);
    // How long training runs is on Your programme since 14 Dec (no Goals page): its line there gives the week.
    expect(todayLabel(goalsState().goals, today())).toBe('Week 2 of 12');
  });
  it('gives the Exercise hero one main button and "···" for the rest', () => {
    setUi({ tab: 'gym' });
    const h = html('Train'),
      hero = h.slice(h.indexOf('traincard'), h.indexOf('</section>', h.indexOf('traincard')));
    expect(hero).toContain('>Start workout</button>');
    expect(hero).toContain('aria-label="More for this workout"');
    for (const gone of ['Choose another', 'Not training today', 'Change your week']) expect(hero).not.toContain(gone);
    // Its lifts moved here from Progress.
    expect(h).toContain('id="lifts-h"');
  });
  // Phase L5 (design), deliberately changed: the chip is the study plan; the subject moved to the "···" beside Start.
  it('gives the study timer one button and its "···", with the plan as a chip', () => {
    const h = html('StudyTimer');
    expect(h.match(/class="btn"/g)).toHaveLength(1);
    expect(h).toContain('>Start timer</button>');
    expect(h).toContain('aria-label="More for the study timer"');
    expect(h).toContain('class="chip pickchip"');
    expect(h).toMatch(/aria-label="Plan: [^"]+"/);
    expect(h).not.toContain('Add a subject');
  });
  // The owner's navigation (11 Dec), deliberately: You is a tab (no Done; its title is the top bar's), Settings is the
  // top bar's gear, and the Logbook (with the Advent calendar) is its second view.
  it('has You: the account, this week, Week review, Trends, Body, and History as a view (no Logbook, 14 Dec)', () => {
    setUi({ tab: 'you', you: 'progress' });
    const h = html('YouTab');
    expect(h).not.toContain('>Done</button>');
    expect(h).toMatch(/aria-label="This week"/);
    for (const x of ['Week review', 'Trends', 'Body']) expect(h, x).toContain(`>${x}<`);
    expect(h).toMatch(/<\/svg>History</);
    expect(h).not.toContain('Logbook');
  });
  it('moved "Plan the week as" from the week view to Plan week, and the food by week to Trends (14 Dec)', () => {
    expect(html('PlanWeekPage')).toContain('Plan the week as');
    expect(html('WeekReviewPage')).not.toContain('Plan the week as');
    expect(html('WeekReviewPage')).toContain('Week review');
    expect(html('Food')).not.toContain('id="mac-h"');
  });
});
