// Phase L1 (Option A): four area tabs (Today, Exercise, Study, Diet), the You page behind the avatar, Progress spread
// over the areas and You, and Plan week opened from Today. The old addresses still open the same things.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hashOf, hashTitle, PAGES, parseHash, setUi, TAB_TITLES } from '../src/app/lib/ui.ts';
import { addD } from '../src/shared/model/dates.ts';
import { MON, useDocs } from './fixtures.ts';

const tabAt = { settings: false, morePage: null, workout: false };

describe('L1: the tabs are Today, Exercise, Study and Diet', () => {
  it('names the tabs, with Train now Exercise and Eat now Diet, and no Progress tab', () => {
    expect(TAB_TITLES).toEqual({ today: 'Today', gym: 'Exercise', study: 'Study', food: 'Diet' });
  });
  it('writes the new addresses, and opens them', () => {
    expect(hashOf({ tab: 'gym', settings: false, morePage: null })).toBe('#exercise');
    expect(hashOf({ tab: 'food', settings: false, morePage: null })).toBe('#diet');
    expect(parseHash('#exercise')).toEqual({ tab: 'gym', ...tabAt });
    expect(parseHash('#diet')).toEqual({ tab: 'food', ...tabAt });
    expect(hashTitle('#exercise')).toBe('Exercise');
    expect(hashTitle('#diet')).toBe('Diet');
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
    expect(hashOf({ tab: 'food', settings: true, morePage: 'mealplan' })).toBe('#diet/ideas');
    expect(hashOf({ tab: 'food', settings: true, morePage: 'shopping' })).toBe('#diet/shopping');
    for (const h of ['#exercise/programme', '#gym/programme', '#train/programme'])
      expect(parseHash(h), h).toEqual({ tab: 'gym', settings: true, morePage: 'programme' });
    for (const h of ['#diet/ideas', '#food/ideas', '#eat/ideas'])
      expect(parseHash(h), h).toEqual({ tab: 'food', settings: true, morePage: 'mealplan' });
    expect(hashTitle('#exercise/programme')).toBe('Pick a programme');
  });
});

describe('L1: You, behind the avatar, takes what Progress had', () => {
  it('has the You page and its pages: Week review, Trends, Body log and Logbook', () => {
    expect(PAGES.you).toBe('You');
    expect(PAGES.week).toBe('Week review');
    expect(PAGES.trends).toBe('Trends');
    expect(parseHash('#you')).toEqual({ settings: true, morePage: 'you' });
    expect(hashOf({ tab: 'today', settings: true, morePage: 'you' })).toBe('#you');
    for (const p of ['week', 'trends', 'body', 'logbook']) {
      expect(parseHash(`#you/${p}`), p).toEqual({ settings: true, morePage: p });
      expect(hashOf({ tab: 'gym', settings: true, morePage: p }), p).toBe(`#you/${p}`);
    }
    expect(hashTitle('#you')).toBe('You');
    expect(hashTitle('#you/week')).toBe('Week review');
  });
  it('opens the old Progress addresses on You and its pages', () => {
    expect(parseHash('#progress')).toEqual({ settings: true, morePage: 'you' });
    expect(parseHash('#progress/week')).toEqual({ settings: true, morePage: 'week' });
    expect(parseHash('#progress/trends')).toEqual({ settings: true, morePage: 'trends' });
    expect(parseHash('#progress/body')).toEqual({ settings: true, morePage: 'body' });
    expect(parseHash('#progress/logbook')).toEqual({ settings: true, morePage: 'logbook' });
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
  const m = (await import(/* @vite-ignore */ fileURLToPath(new URL(`../src/app/${file}`, import.meta.url)))) as Record<
    string,
    Screen
  >;
  V[name] = m[name] as Screen;
}
const html = (name: string): string => renderToStaticMarkup(createElement(V[name] as Screen));
const WED = addD(MON, 9); // a Wednesday, the plan's second week

describe('L1: the screens', () => {
  beforeAll(async () => {
    await load('components/TopBar.tsx', 'PageHead');
    await load('views/You.tsx', 'YouPage');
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

  it('has no visible title on a tab: a heading for screen readers, one line, the initial for You; no overline', () => {
    for (const [tab, name, line] of [
      ['today', 'Today', /good week/],
      // L1 r1a #6: with an ongoing goal and nothing logged, Exercise has no line (it never repeats the card or the
      // Programme row); Diet's is the week's protein days (the hero has today's protein).
      ['gym', 'Exercise', /<p class="ctx num">(Week \d+ of \d+[^<]*)?<\/p>/],
      ['study', 'Study', /this week</],
      ['food', 'Diet', /protein days this week</],
    ] as const) {
      setUi({ tab });
      const h = html('PageHead');
      expect(h, tab).toContain(`<h1 class="sr">${name}</h1>`);
      expect(h, tab).toMatch(line);
      expect(h, tab).toContain('aria-label="You"');
      expect(h, tab).not.toContain('class="over');
      expect(h, tab).not.toMatch(/day streak/);
    }
  });
  it('says the dated goal’s week and phase at the top of Exercise, and only there', () => {
    useDocs({}, (c) => {
      c.goals = {
        v: 1,
        training: { kind: 'dated', start: MON, end: addD(MON, 12 * 7 - 1), set: MON },
        study: { kind: 'ongoing' },
        eating: { kind: 'ongoing' },
      } as never;
    });
    setUi({ tab: 'gym' });
    expect(html('PageHead')).toMatch(/>Week 2 of 12( · [^<]+)?</);
    setUi({ tab: 'today' });
    expect(html('PageHead')).not.toMatch(/Week \d+ of/);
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
  it('has You: the account, this week, Week review, Trends, Body, Rewards and Settings', () => {
    const h = html('YouPage');
    expect(h).toContain('<h1 class="sr" tabindex="-1">You</h1>');
    expect(h).toContain('>Done</button>');
    for (const x of ['This week', 'Week review', 'Trends', 'Body', 'Body log', 'Rewards', 'Logbook', 'Settings'])
      expect(h, x).toContain(`>${x}<`);
  });
  it('moved "Plan the week as" from the week view to Plan week, and the food by week to Diet (today only)', () => {
    expect(html('PlanWeekPage')).toContain('Plan the week as');
    expect(html('WeekReviewPage')).not.toContain('Plan the week as');
    expect(html('WeekReviewPage')).toContain('Week review');
    expect(html('Food')).toContain('id="mac-h"');
    setUi({ date: addD(WED, -1) });
    expect(html('Food')).not.toContain('id="mac-h"');
  });
});
