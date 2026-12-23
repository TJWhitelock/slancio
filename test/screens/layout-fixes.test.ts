// L1 review round 1 (r1a: the phone and the copy; r1b: data and navigation). Each fix has a test here; the browser
// checks (the arrows' width on small phones, the day pages opened from Today, Back) are in the e2e specs.
// Made-up data only.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { cfg, readDay } from '../../src/app/lib/docs.ts';
import {
  backTitle,
  DAY_PAGES,
  hashOf,
  hashTitle,
  openDay,
  openWeekPage,
  PAGES,
  parseHash,
  setUi,
  toastMsg,
  ui,
} from '../../src/app/lib/ui.ts';
import { addD, wkStart } from '../../src/shared/model/dates.ts';
import type { Day } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

/* ----- the screens (rendered to HTML; the test type-check has no JSX, so they are loaded by path) ----- */
type Screen = FunctionComponent<Record<string, unknown>>;
const V: Record<string, Screen> = {};
async function load(file: string, name: string): Promise<void> {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
  )) as Record<string, Screen>;
  V[name] = m[name] as Screen;
}
const html = (name: string, props: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(createElement(V[name] as Screen, props));
const css = readFileSync(fileURLToPath(new URL('../../src/app/styles.css', import.meta.url)), 'utf8');

const WED = addD(MON, 9); // a Wednesday, the plan's second week
const MON2 = addD(MON, 7); // that week's Monday
const TUE2 = addD(MON, 8);

beforeAll(async () => {
  await load('views/train/Home.tsx', 'ExerciseDayPage');
  await load('views/train/Home.tsx', 'Train');
  await load('views/Food.tsx', 'DietDayPage');
  await load('views/Food.tsx', 'Food');
  await load('views/Today.tsx', 'Today');
  await load('views/Week.tsx', 'WeekReviewPage');
  await load('views/PlanWeek.tsx', 'PlanWeekPage');
  await load('views/You.tsx', 'YouTab');
  await load('views/Study.tsx', 'Study');
  await load('views/Progress.tsx', 'Trends');
  await load('views/Progress.tsx', 'LiftsSection');
  await load('views/Progress.tsx', 'MacroSection');
  await load('views/today/Hero.tsx', 'Hero');
  await load('components/TopBar.tsx', 'TopBar');
  await load('components/sheets/day.tsx', 'BlockMenuSheet');
  await load('components/sheets/day.tsx', 'ExtraSheet');
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${WED}T10:00:00`));
  useDocs();
  setUi({ date: WED, tab: 'today', settings: false, morePage: null, workout: false, sheet: null });
});
afterEach(() => vi.useRealTimers());

describe('r1b #1: a day other than today opens on a page of its own in Exercise and Diet', () => {
  it('has an address with the day in it, under the new and the old names of the tab, and Back goes to Today', () => {
    expect(PAGES.exday).toBe('Exercise');
    expect(PAGES.dietday).toBe('Nutrition');
    expect(DAY_PAGES).toEqual({ exday: 'gym', dietday: 'food' });
    for (const h of ['#exercise/day/2026-11-18', '#gym/day/2026-11-18', '#train/day/2026-11-18'])
      expect(parseHash(h), h).toEqual({ tab: 'today', settings: true, morePage: 'exday', date: '2026-11-18' });
    for (const h of ['#diet/day/2026-11-18', '#food/day/2026-11-18', '#eat/day/2026-11-18'])
      expect(parseHash(h), h).toEqual({ tab: 'today', settings: true, morePage: 'dietday', date: '2026-11-18' });
    expect(hashOf({ tab: 'today', settings: true, morePage: 'exday', date: '2026-11-18' })).toBe(
      '#exercise/day/2026-11-18',
    );
    expect(hashOf({ ...ui, ...parseHash('#eat/day/2026-11-18') })).toBe('#diet/day/2026-11-18');
    expect(hashTitle('#diet/day/2026-11-18')).toBe('Nutrition');
    // Not a day, another tab's day, or a page without its day: nothing (or the hub, for an old Settings address).
    for (const h of ['#exercise/day/2026-02-30', '#exercise/day/x', '#study/day/2026-11-18', '#today/day/2026-11-18'])
      expect(parseHash(h), h).toBeNull();
    // A day page's address with no day opens its tab, today (combined review, 14 Dec).
    expect(parseHash('#more/exday')).toMatchObject({ tab: 'gym', settings: false, morePage: null });
    setUi({ settings: true, morePage: 'exday' });
    expect(backTitle()).toBe('Today');
  });
  it('opens a day gone by on its page, and today on the tab', () => {
    openDay('food', MON2);
    expect(ui).toMatchObject({ settings: true, morePage: 'dietday', date: MON2, tab: 'today' });
    openDay('gym', TUE2);
    expect(ui).toMatchObject({ settings: true, morePage: 'exday', date: TUE2 });
    openDay('gym', WED);
    expect(ui).toMatchObject({ settings: false, tab: 'gym', date: WED });
  });
  it("opens Monday's class from Today's row on Monday's page, with Class done and Didn't go", () => {
    useDocs({ [MON2]: { gym: { choice: 'pilates' } } });
    A.resumeWorkout(MON2);
    expect(ui).toMatchObject({ settings: true, morePage: 'exday', date: MON2 });
    const h = html('ExerciseDayPage');
    expect(h).toContain('aria-label="Class done"');
    expect(h).toContain('>Didn&#x27;t go<');
    expect(h).toContain('aria-label="Back to Today"');
    expect(h).toMatch(/<h1[^>]*>Exercise · Mon 23 Nov<\/h1>/);
  });
  it('shows a finished workout of a day gone by, and finishing one there lands on its page', () => {
    const sets = { 0: [{ w: 40, r: 8 }] };
    useDocs({ [MON2]: { gym: { choice: 'upper', sets } } });
    setUi({ date: MON2, workout: true, tab: 'gym' });
    A.toggleGymDone();
    expect(readDay(MON2).gym?.done).toBe(true);
    expect(ui).toMatchObject({ workout: false, settings: true, morePage: 'exday', date: MON2 });
    const h = html('ExerciseDayPage');
    expect(h).toContain('Workout done');
    expect(h).toContain('Not finished? Carry on');
    // The finisher is offered as it is, with no health claim (final walkthrough, 23 Dec).
    expect(h).toContain('Optional finisher: 10 minutes');
    expect(h).not.toMatch(/heart/i);
    // Cleared in workout mode on a day gone by: its page again, not today's Exercise.
    useDocs({ [MON2]: { gym: { choice: 'upper', sets } } });
    setUi({ date: MON2, workout: true, settings: false, morePage: null, tab: 'gym' });
    A.train('');
    expect(ui).toMatchObject({ workout: false, settings: true, morePage: 'exday', date: MON2 });
  });
  it("lists a day gone by's foods with Remove on its Diet page, without today's parts", () => {
    useDocs({ [MON2]: { food: [{ n: 'Testbar', kcal: 200, p: 20 }] } }, (c) => {
      c.copy.foodTips = ['A made-up tip.', 'Another made-up tip.'];
      c.settings.track.food = 'mfp';
    });
    setUi({ date: MON2, settings: true, morePage: 'dietday' });
    const h = html('DietDayPage');
    expect(h).toContain('aria-label="Remove Testbar"');
    expect(h).toContain('Protein · Mon 23 Nov');
    for (const gone of ['id="mac-h"', 'Shopping list', 'Tip for today', 'All tips'])
      expect(h, gone).not.toContain(gone);
    // The tab itself has them (the tips; the food by week is today's only).
    setUi({ date: WED, settings: false, morePage: null, tab: 'food' });
    expect(html('Food')).toContain('Tip for today');
  });
  it("shows the goal's week and phase on that day (r1b #6)", () => {
    useDocs({}, (c) => {
      c.goals = {
        v: 1,
        training: { kind: 'dated', start: MON, end: addD(MON, 12 * 7 - 1), set: MON },
        study: { kind: 'ongoing' },
        eating: { kind: 'ongoing' },
      } as never;
    });
    // The day's own week, not today's (week 2).
    setUi({ date: addD(MON, 2) });
    expect(html('ExerciseDayPage')).toMatch(/class="m0 hsub num dayctx">Week 1 of 12/);
  });
  it('has rows on Today for another day that open its pages; none on today', () => {
    setUi({ date: MON2 });
    const h = html('Today');
    expect(h).toContain('data-opener="day-gym-2026-11-23"');
    expect(h).toContain('data-opener="day-food-2026-11-23"');
    setUi({ date: WED });
    expect(html('Today')).not.toContain('data-opener="day-gym-');
  });
});

describe('r1b #5: a workout chosen ahead (by an older version) can be cleared before its day', () => {
  it('offers "Clear the chosen workout" in its row menu, which clears it with Undo', () => {
    const FRI = addD(WED, 2);
    // A workout day on Fridays, with a workout chosen ahead.
    useDocs({ [FRI]: { gym: { choice: 'upper' } } }, (c) => {
      c.schedule[5] = [{ id: 'gf', s: '18:00', e: '19:00', label: 'Gym session', kind: 'gym' }];
    });
    setUi({ date: FRI });
    const menu = html('BlockMenuSheet', { id: 'gf' });
    expect(menu).toContain('Clear the chosen workout');
    expect(menu).not.toContain('No workout this day');
    A.train('');
    expect(readDay(FRI).gym?.choice ?? '').toBe('');
    expect(toastMsg).toBe('Workout cleared');
  });
});

describe('r1a #1, r1b #3: Plan week and Week review have their own week', () => {
  it('never move the day on Today, and Week review opens on this week', () => {
    // Today is on last week.
    setUi({ date: addD(WED, -7) });
    openWeekPage('week');
    expect(ui.week).toBe(wkStart(WED));
    expect(ui.date).toBe(addD(WED, -7));
    expect(html('WeekReviewPage')).toContain('Week of Mon 23 Nov');
    // Plan week for next week (the Sunday review's "Plan next week").
    openWeekPage('planweek', addD(WED, 7));
    expect(ui.week).toBe(addD(MON2, 7));
    expect(ui.date).toBe(addD(WED, -7));
    expect(html('PlanWeekPage')).toContain('Week of Mon 30 Nov');
  });
});

describe('r1a #3: the study hero has one main button', () => {
  it('starts the timer, with "Mark as done" behind "···"', () => {
    // Monday 19:45: the study block (19:30 to 21:00) is on now.
    vi.setSystemTime(new Date(`${MON2}T19:45:00`));
    setUi({ date: MON2 });
    const rec: Day = {},
      subj = {
        x: { kind: 'base', id: 's', label: 'Study', s: '19:30', e: '21:00', blockKind: 'study' },
        state: 'now',
        rest: [],
      };
    const h = html('Hero', { d: MON2, rec, hhmm: '19:45', subj });
    expect(h).toContain('>Start timer</button>');
    expect(h).toContain('aria-label="Skip or change"');
    expect(h).not.toContain('Mark as done');
    expect(html('BlockMenuSheet', { id: 's' })).toContain('Mark as done');
  });
});

describe('r1a #4, #2: the now line and the week arrows', () => {
  it('writes the time on the now line at the overline size, with its 11px floor', () => {
    expect(css).toMatch(/\.nowline \.nl b\{[^}]*font-size:var\(--t-over\)/);
  });
  it('keeps the week arrows at 44px, the days giving way', () => {
    expect(css).toMatch(/\.dayrow\{[^}]*grid-template-columns:var\(--tap\) minmax\(0,1fr\) var\(--tap\)/);
    expect(css).not.toMatch(/\.dayrow\{[^}]*minmax\(24px/);
  });
});

describe('r1a #5, r1b #2: the lifts and the food by week have their ranges, and stay on Trends when their tab goes', () => {
  it('offers a month, three months and all, three months to start with', () => {
    expect(ui.areaRange).toBe('3m');
    setUi({ date: WED, tab: 'gym' });
    const h = html('LiftsSection');
    expect(h).toContain('aria-label="Time range"');
    for (const l of ['Month', '3 months', 'All']) expect(h, l).toContain(`>${l}<`);
    expect(h).toContain('Lifts you log in the last 3 months show here.');
    setUi({ areaRange: '1m' });
    expect(html('LiftsSection')).toContain('Lifts you log in the last month show here.');
    // Macros only with Track macros (18 Dec).
    cfg().settings.track.food = 'mfp';
    expect(html('MacroSection')).toContain('Food you log in the last month shows here.');
    setUi({ areaRange: '3m' });
  });
  it('charts the range chosen', () => {
    // A lift logged six weeks ago: in three months and all, not in the last month.
    useDocs({ [addD(WED, -42)]: { gym: { choice: 'lowerA', done: true, sets: { hipthrust: [{ w: 40, r: 8 }] } } } });
    setUi({ date: WED, tab: 'gym', areaRange: '3m' });
    expect(html('LiftsSection')).toContain('>Hip thrust<');
    setUi({ areaRange: 'all' });
    expect(html('LiftsSection')).toContain('>Hip thrust<');
    setUi({ areaRange: '1m' });
    expect(html('LiftsSection')).not.toContain('>Hip thrust<');
    setUi({ areaRange: '3m' });
  });
  it('draws them on Trends with training and food off, while they have data', () => {
    const sets = { hipthrust: [{ w: 40, r: 8 }] };
    useDocs(
      { [MON2]: { gym: { choice: 'lowerA', done: true, sets }, food: [{ n: 'Testbar', kcal: 200, p: 20 }] } },
      (c) => {
        c.settings.track.train = false;
        c.settings.track.food = 'off';
      },
    );
    const h = html('Trends');
    expect(h).toContain('id="lifts-h"');
    expect(h).toContain('id="mac-h"');
    // With protein there, as Diet's own week isn't.
    expect(h).toContain('>Protein<');
  });
});

// The owner's navigation (11 Dec), deliberately: the top line went (the top bar has the tab's name and shortcuts).
// The week's figures it had are You's "this week" tiles; Exercise's "Last workout" is on its History page only.
describe('r1a #6, then the owner’s navigation: no top line; the week’s figures are on You', () => {
  it('has no line in any top bar', () => {
    useDocs({ [MON2]: { gym: { choice: 'upper', done: true, sets: { 0: [{ w: 40, r: 8 }] } } } });
    for (const tab of ['today', 'gym', 'study', 'food'] as const) {
      setUi({ tab });
      const h = html('TopBar');
      expect(h, tab).not.toMatch(/this week|Last workout|good week|protein/);
    }
  });
  it('has the week’s protein days, workouts and study on You', () => {
    cfg().settings.track.food = 'mfp';
    const h = html('YouTab');
    expect(h).toMatch(/<dt>Protein<\/dt><dd class="num"><b>\d+ of 7<\/b> <small>days on target<\/small>/);
    expect(h).toMatch(/<dt>Workouts<\/dt><dd class="num"><b>\d+ of \d+<\/b> <small>this week<\/small>/);
    expect(h).toMatch(/<dt>Study<\/dt><dd class="num"><b>[^<]+<\/b> <small>(of [^<]+|this week)<\/small>/);
  });
  it('Study: still no "This week" tile on the tab', () => {
    setUi({ tab: 'study' });
    expect(html('Study')).not.toContain('<dt>This week</dt>');
  });
});

describe('r1a #7, r1b #4: You', () => {
  it("gives the protein tile a target, and says there's nothing to count before anything is logged", () => {
    cfg().settings.track.food = 'mfp';
    const h = html('YouTab');
    expect(h).toContain('days on target');
    expect(h).toContain('Nothing to count yet');
    expect(h).not.toMatch(/\d+ of \d+ days</);
  });
});

describe('r1a #8: the food choices on Diet', () => {
  it('moved to Trends with the food by week (14 Dec), where they still fit one row', () => {
    setUi({ tab: 'food' });
    expect(html('Food')).not.toContain('class="macbox"');
    expect(css).toMatch(/@container \(max-width:18em\)\{\s*\/\*[^*]*\*\/\s*\.macbox \.seg\.sm/);
  });
});

describe('r1a #9: day one', () => {
  it('shows two of the getting-started steps and "2 more", and its ring counts the steps', () => {
    setUi({ date: WED });
    const h = html('Hero', { d: WED, rec: {}, hhmm: '10:00', subj: null });
    expect(h).toContain('Start here');
    const list = h.slice(h.indexOf('<ul class="starter"'), h.indexOf('</ul>', h.indexOf('<ul class="starter"')));
    expect(list.match(/<li /g)).toHaveLength(2);
    expect(h).toMatch(/>\d+ more</);
    expect(h).toMatch(/aria-label="0 of \d steps done"/);
    expect(h).not.toContain('class="ringbtn"');
  });
});

describe('r1a #10, #15, #17: the rest', () => {
  it("doesn't show the old plan's note on Exercise while Today shows it", () => {
    useDocs({}, (c) => {
      c.goals = {
        v: 1,
        training: { kind: 'ongoing' },
        study: { kind: 'ongoing' },
        eating: { kind: 'ongoing' },
        migrated: MON,
        legacy: { start: MON, weeks: 12 },
        oldPlan: { start: MON, weeks: 12 },
      } as never;
    });
    setUi({ tab: 'gym' });
    expect(html('Train')).not.toContain('Keep my end date');
    useDocs({}, (c) => {
      c.goals = {
        v: 1,
        training: { kind: 'ongoing' },
        study: { kind: 'ongoing' },
        eating: { kind: 'ongoing' },
        migrated: MON,
        legacy: { start: MON, weeks: 12 },
        oldPlan: { start: MON, weeks: 12, shown: MON2 },
      } as never;
    });
    expect(html('Train')).toContain('Keep my end date');
  });
  it('says "About 60 min", with no full stop', () => {
    setUi({ tab: 'gym' });
    const h = html('Train');
    expect(h).toMatch(/About \d+ min</);
    expect(h).not.toMatch(/About \d+ minutes/);
  });
});
