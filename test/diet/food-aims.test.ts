// "Just show my targets" (batch E, 29 Dec; review #25): the day's aims as text, with nothing to log. Tom doesn't track
// calories but wants to see what to aim for. Every place that reads how food is tracked is checked in that mode: the
// Nutrition card, Today's protein tile and rows, the + sheet, Log it, the ring, meal reminders, the weekly card,
// Progress, the recalculate offer, Settings › Nutrition's targets, and the stored setting with its dated history.
// Made-up people and figures only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { aimsOn } from '../../src/app/lib/aims.ts';
import * as plan from '../../src/app/lib/changes/plan.ts';
import {
  dayCounts,
  dayTargets,
  ledgerJudge,
  macrosOnDay,
  recordTimeline,
  trackingOn,
} from '../../src/app/lib/dated.ts';
import { allDocs, cfg, readDay } from '../../src/app/lib/docs.ts';
import { FOOD_PICKS, logsFood, pickOf, showsTargets, trackOf } from '../../src/app/lib/foodlog.ts';
import { foodWeek } from '../../src/app/lib/foodweek.ts';
import { macroBy } from '../../src/app/lib/macroby.ts';
import { logAte } from '../../src/app/lib/logfood.ts';
import { mealRows, mealsEaten } from '../../src/app/lib/notify.ts';
import { activeParts } from '../../src/app/lib/plan.ts';
import { recalcOffer } from '../../src/app/lib/recalc.ts';
import { logItOn } from '../../src/app/lib/recipes.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { compactHistory, ledgerOf } from '../../src/app/lib/history.ts';
import { cleanCfg, cleanSetup, cleanTrack } from '../../src/shared/model/validate.ts';
import type { Cfg, Day, FoodTrack } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

const setDocs = useDocs;
type Screen = FunctionComponent<Record<string, unknown>>;
const S: Record<string, Screen> = {};
async function load(file: string, name: string): Promise<void> {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
  )) as Record<string, Screen>;
  S[name] = m[name] as Screen;
}
const html = (name: string, props: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(createElement(S[name] as Screen, props));
const text = (h: string): string =>
  h
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;| /g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
const TODAY = addD(MON, 9); // a Wednesday in the plan's second week

/** Tom's made-up plan: 125 g protein and 3,250 kcal, food tracked as `food`. */
function plan0(food: FoodTrack, tweak: (c: Cfg) => void = () => {}, days: Record<string, Day> = {}): void {
  setDocs(days, (c) => {
    c.settings.track = { ...c.settings.track, food, kcal: true, weight: true };
    c.settings.protein = 125;
    c.settings.kcal = 3250;
    tweak(c);
  });
  setUi({ date: TODAY, tab: 'food', settings: false, morePage: null, sheet: null });
}
const food = (): string => text(html('Food'));
const todayText = (): string => {
  setUi({ tab: 'today' });
  return text(html('Today'));
};

let addPaths: (d: string) => { l: string }[];
beforeAll(async () => {
  addPaths = (
    (await import(
      /* @vite-ignore */ fileURLToPath(new URL('../../src/app/components/sheets/day.tsx', import.meta.url))
    )) as { addPaths: typeof addPaths }
  ).addPaths;
  await load('views/Food.tsx', 'Food');
  await load('views/Today.tsx', 'Today');
  await load('views/settings/areas.tsx', 'NutritionSettings');
  await load('views/Progress.tsx', 'Trends');
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T12:00:00`));
});
afterEach(() => vi.useRealTimers());

describe('the setting', () => {
  it('is kept as stored, and on a phone, a backup or the dated history it reads back the same', () => {
    expect(cleanTrack({ food: 'aims' }).food).toBe('aims');
    const c = cleanCfg({ settings: { track: { food: 'aims' } } });
    expect(c.settings.track.food).toBe('aims');
    // Diet switched off from it keeps how food was tracked, so on again it comes back as it was.
    expect(cleanSetup({ food: 'aims' }).food).toBe('aims');
  });
  it('the four answers map onto the stored setting and back', () => {
    expect(FOOD_PICKS.map((x) => x.v)).toEqual(['aims', 'meals', 'day', 'meal']);
    for (const p of FOOD_PICKS) {
      const t = trackOf(p.v);
      expect(pickOf(t.food, t.byMeal)).toBe(p.v);
    }
    expect(trackOf('day')).toEqual({ food: 'mfp', byMeal: false });
    expect(trackOf('meal')).toEqual({ food: 'mfp', byMeal: true });
    expect(pickOf('off', false)).toBeNull();
    expect(logsFood({ food: 'aims' })).toBe(false);
    expect(showsTargets({ food: 'aims' })).toBe(true);
    expect(showsTargets({ food: 'meals' })).toBe(false);
  });
  it('one change sets how food is tracked and, for macros, by the day or meal by meal, from today', () => {
    plan0('aims');
    const past = addD(TODAY, -2);
    plan.setFood('meal');
    expect(cfg().settings.track.food).toBe('mfp');
    expect(macroBy(TODAY)).toBe('meal');
    plan.setFood('day');
    expect(cfg().settings.macroBy).toBeUndefined();
    expect(macroBy(TODAY)).toBe('day');
    plan.setFood('aims');
    expect(cfg().settings.track.food).toBe('aims');
    // A day gone by keeps how it was tracked.
    expect(trackingOn(past).food).toBe('aims');
    plan.setFood('meals');
    expect(trackingOn(past).food).toBe('aims');
    expect(trackingOn(TODAY).food).toBe('meals');
  });
  it('Diet off and on again comes back as Just show my targets', () => {
    plan0('aims');
    A.setArea('diet', false);
    expect(cfg().settings.track.food).toBe('off');
    vi.setSystemTime(new Date(`${addD(TODAY, 2)}T12:00:00`));
    A.setArea('diet', true);
    expect(cfg().settings.track.food).toBe('aims');
    // With the changes compacted away, the frozen days' areas say it.
    const ledger = {
      from: MON,
      until: addD(MON, 7),
      days: {},
      targets: { [MON]: [125, 3250, 0, 0, 0, 1 | 256, 0, 1, 0, 4, 0] },
    };
    expect(plan.lastFood({ ...cfg(), history: { v: 1, changes: [], ledger: { ...ledger, weeks: {} } } } as Cfg)).toBe(
      'aims',
    );
  });
  it('a day with it reads so before and after it is frozen, and after save and load', () => {
    plan0('meals', (c) => {
      c.settings.start = MON;
    });
    vi.setSystemTime(new Date(`${addD(MON, 2)}T12:00:00`));
    plan.setFood('aims');
    vi.setSystemTime(new Date(`${addD(MON, 5)}T12:00:00`));
    plan.setFood('meals');
    const d = addD(MON, 3),
      was = trackingOn(d);
    expect(was.food).toBe('aims');
    const today = addD(MON, 60);
    vi.setSystemTime(new Date(`${today}T12:00:00`));
    setUi({ date: today });
    allDocs().cfg = { t: 1, data: compactHistory(cfg(), ledgerJudge(today), { from: MON, today, target: 0 }) };
    expect((ledgerOf(cfg())?.until ?? '') > d).toBe(true);
    expect(trackingOn(d)).toEqual(was);
    // Saved and loaded again, as a phone would.
    allDocs().cfg = { t: 1, data: cleanCfg(JSON.parse(JSON.stringify(cfg()))) };
    expect(trackingOn(d)).toEqual(was);
    expect(dayTargets(d).track.food).toBe('aims');
  });
});

describe('nothing asks to log food', () => {
  beforeEach(() => plan0('aims'));
  it('the day has no meals to tick and no totals to enter, and the ring has no Nutrition part', () => {
    expect(dayCounts(TODAY).meals).toEqual({ done: 0, total: 0 });
    expect(recordTimeline(TODAY).some((x) => x.k === 'meal' || x.k === 'mfp')).toBe(false);
    expect(activeParts(trackingOn(TODAY))).not.toContain('eat');
    expect(macrosOnDay(TODAY)).toBe(false);
  });
  it('the + sheet has no Food row', () => {
    expect(addPaths(TODAY).map((x) => x.l)).not.toContain('Food');
    expect(addPaths(TODAY).map((x) => x.l)).toContain('Weigh-in');
  });
  it('a recipe has no Log it, and logging is refused', () => {
    expect(logItOn()).toBe(false);
    const r = logAte(cfg(), readDay, TODAY, { n: 'Bean chilli', kcal: 500, p: 30 });
    expect(r.ok).toBe(false);
  });
  it('no meal reminders are sent or offered', () => {
    expect(mealsEaten()).toEqual([]);
    expect(mealRows()).toEqual([]);
    plan0('meals');
    expect(mealsEaten().length).toBeGreaterThan(0);
  });
  it('no weekly food card, and nothing for Progress to count', () => {
    vi.setSystemTime(new Date(`${addD(MON, 14)}T12:00:00`));
    expect(foodWeek(addD(MON, 14))).toBeNull();
  });
});

describe('the Nutrition card', () => {
  it('shows the aims as text: no "0 of", no bar and no button', () => {
    plan0('aims');
    const h = html('Food'),
      t = text(h);
    expect(t).toContain('Your aims today');
    expect(t).toContain('Aim for about 125 g protein · 3,250 kcal');
    expect(t).not.toMatch(/\b0 of\b/);
    expect(h).not.toContain('herobar');
    expect(t).not.toContain('Add food');
    expect(t).not.toContain('totals');
    expect(t).not.toContain('Meals today');
    // The aim for each meal stays, as a guide.
    expect(t).toContain('Aim per meal');
    expect(aimsOn(TODAY, 'lunch')).not.toBeNull();
  });
  it('no calories when calories are hidden', () => {
    plan0('aims', (c) => {
      c.settings.track.kcal = false;
    });
    const t = food();
    expect(t).toContain('Aim for about 125 g protein');
    expect(t).not.toMatch(/kcal/);
  });
  it('with no targets yet, says so and offers to work them out', () => {
    plan0('aims', (c) => {
      c.settings.protein = 0;
      c.settings.kcal = 0;
    });
    const t = food();
    expect(t).toContain('No daily targets yet');
    expect(t).toContain('Work out my targets');
    expect(t).not.toContain('Aim for about');
  });
});

describe('Today', () => {
  it('the protein tile reads "Protein aim 125 g": no "0 /" and no bar', () => {
    plan0('aims');
    const h = html('Today');
    const tile = h.split('class="s-eat')[1]?.split('</div>')[0] ?? '';
    expect(text(`<x class="${tile}`)).toMatch(/Protein aim 125 g/);
    expect(tile).not.toContain('<i');
    expect(text(tile)).not.toContain('/');
  });
  it('no tile without a protein target', () => {
    plan0('aims', (c) => {
      c.settings.protein = 0;
    });
    expect(todayText()).not.toContain('Protein aim');
  });
  it('a day gone by has no Nutrition row to open', () => {
    plan0('aims', (c) => {
      c.settings.start = MON;
    });
    setUi({ date: addD(TODAY, -1), tab: 'today' });
    expect(text(html('Today'))).not.toMatch(/Nutrition\s+\d+ of \d+ meals|No meals planned/);
  });
});

describe('the other places that show targets', () => {
  it('Settings › Nutrition shows the targets to change', () => {
    plan0('aims');
    expect(text(html('NutritionSettings'))).toContain('Targets');
  });
  it('recalculate with today’s weight is offered, as with macros', () => {
    plan0(
      'aims',
      (c) => {
        c.settings.sex = 'female';
        c.settings.born = '1990-05';
        c.settings.calc = { born: 1990, height: 168, weight: 74, day: 'sit', sessions: 1, aim: 'keep' };
      },
      { [addD(TODAY, -1)]: { w: 70 } as Day },
    );
    expect(recalcOffer(TODAY)).not.toBeNull();
  });
});

// A day gone by is logged as it was tracked that day (batch E review, should-fix 2), as its screens draw it: ticking
// meals yesterday, Just show my targets today, yesterday's Lunch can still be saved; today's can't.
describe('a day gone by keeps how it was tracked', () => {
  it('its meals can be saved after switching to Just show my targets', () => {
    plan0('meals', (c) => {
      c.settings.start = MON;
    });
    const y = addD(TODAY, -1);
    plan.setFood('aims');
    expect(trackingOn(y).food).toBe('meals');
    setUi({ date: y });
    expect(A.logAte('lunch', { n: 'Soup' })).toBe(true);
    expect(readDay(y).meals?.lunch).toMatchObject({ n: 'Soup', done: true });
    setUi({ date: TODAY });
    expect(A.logAte('lunch', { n: 'Soup' })).toBe(false);
    expect(readDay(TODAY).meals?.lunch).toBeUndefined();
  });
  it('the store judges by the day’s own way when told it', () => {
    plan0('aims');
    const y = addD(TODAY, -1);
    expect(logAte(cfg(), readDay, y, { n: 'Soup', slot: 'lunch' }).ok).toBe(false);
    expect(logAte(cfg(), readDay, y, { n: 'Soup', slot: 'lunch' }, { food: 'meals' }).ok).toBe(true);
  });
});

// Progress keeps the food a range logged (batch E review, nit 1): macros logged, then Just show my targets today,
// Trends still shows protein days and the food by week.
describe('Progress after switching to Just show my targets', () => {
  it('still shows the protein and calories logged in the range', () => {
    const logged = { mfp: { kcal: 3000, p: 120, c: null, f: null, fi: null } };
    plan0(
      'mfp',
      (c) => {
        c.settings.start = MON;
      },
      { [addD(TODAY, -2)]: logged, [addD(TODAY, -3)]: logged },
    );
    plan.setFood('aims');
    setUi({ settings: true, morePage: 'trends' });
    const h = html('Trends');
    expect(text(h)).toContain('Protein days');
    expect(h).toContain('id="mac-h"');
  });
  it('and with nothing logged, nothing about food', () => {
    plan0('aims', (c) => {
      c.settings.start = MON;
    });
    setUi({ settings: true, morePage: 'trends' });
    expect(text(html('Trends'))).not.toContain('Protein days');
  });
});
