// Tick meals with a tick (fine comb 30 Dec, M2): with "Tick meals", today's meal sheet has a plain "Had it" that ticks
// the meal in one tap, and naming what you had is optional. A meal ticked with no name counts wherever meals count
// (the day's ring, the week). Days gone by and the other ways of logging food are as they were. Made-up data only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { foodCsv } from '../../src/app/lib/csv.ts';
import { cfg, readDay } from '../../src/app/lib/docs.ts';
import { dayCounts, timeline, weekOnPlan } from '../../src/app/lib/dated.ts';
import { logAte, recentMeals } from '../../src/app/lib/logfood.ts';
import { ringParts } from '../../src/app/lib/plan.ts';
import { saidMsg, setUi, ui } from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';
import { cleanDay } from '../../src/shared/model/validate.ts';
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
    .replace(/\s+/g, ' ')
    .trim();

const WED = addD(MON, 2),
  TUE = addD(MON, 1);
const ticks = (c: Cfg): void => {
  c.settings.track.food = 'meals';
};
const byMeal = (c: Cfg): void => {
  c.settings.track.food = 'mfp';
  c.settings.macroBy = 'meal';
};
function plan(tweak: (c: Cfg) => void = ticks, days: Record<string, Day> = {}): void {
  setDocs(days, tweak);
  setUi({ date: WED, tab: 'food', settings: false, morePage: null, workout: false, sheet: null });
}
const sheet = (slot = 'breakfast'): string => text(html('MealSheet', { slot }));

type RowFn = (p: Record<string, unknown>) => { props: { onOpen?: () => void } } | null;
let Row: RowFn;
beforeAll(async () => {
  await load('components/sheets/food.tsx', 'MealSheet');
  await load('views/Food.tsx', 'Food');
  Row = (
    (await import(
      /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/today/Timeline.tsx', import.meta.url))
    )) as { Row: RowFn }
  ).Row;
});
/** Today's row for the day's breakfast (Today as a day plan), tapped: where it goes. */
function tapBreakfast(d: string): void {
  setUi({ date: d, tab: 'today', settings: false, morePage: null, workout: false, sheet: null });
  const x = timeline(d).find((i) => i.k === 'meal' && i.slot === 'breakfast');
  if (!x) throw new Error('no breakfast row');
  const el = Row({ x, d, rec: readDay(d), plan: true });
  el?.props.onOpen?.();
}
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${WED}T08:30:00`));
  plan();
});
afterEach(() => vi.useRealTimers());

describe('the meal sheet with Tick meals', () => {
  it('today: Had it comes first, before typing what you had', () => {
    const t = sheet();
    expect(t).toContain('Had it');
    expect(t.indexOf('Had it')).toBeLessThan(t.indexOf('Type what you had'));
  });
  it('Had it ticks the meal in one tap, with no name, at the time it was tapped', () => {
    expect(A.hadIt('breakfast')).toBe(true);
    expect(readDay(WED).meals?.breakfast).toMatchObject({ n: '', done: true, nomac: true, at: '08:30' });
    // Read out only: the tick on screen says it (toast plan, 22 Dec).
    expect(saidMsg).toBe('Logged: Breakfast');
  });
  it('ticked with no name: the sheet says Had it, offers to say what it was, and Not had after all', () => {
    A.hadIt('breakfast');
    const t = sheet();
    expect(t).not.toContain('Logged:');
    expect(t).toContain('Had it');
    expect(t).toContain('Say what you had');
    expect(t).toContain('Not had after all');
  });
  it('naming what you had is optional: Save with no name ticks the meal', () => {
    expect(A.logAte('lunch', { n: '  ' })).toBe(true);
    expect(readDay(WED).meals?.lunch).toMatchObject({ n: '', done: true });
  });
  it('a name given is kept, as before', () => {
    expect(A.logAte('lunch', { n: 'Bean chilli' })).toBe(true);
    expect(readDay(WED).meals?.lunch?.n).toBe('Bean chilli');
  });
  it('the Nutrition tab shows the meal ticked under its own name, not twice', () => {
    A.hadIt('breakfast');
    const row = html('Food').match(/<li class="row meal done">.*?<\/li>/)?.[0] ?? '';
    expect(row).toContain('<span class="what">Breakfast</span>');
    expect(text(row)).toBe('Breakfast');
  });
});

describe('a meal ticked with no name counts where meals count', () => {
  it('the day’s meals and the ring’s Eat part', () => {
    const before = dayCounts(WED).meals.done;
    A.hadIt('breakfast');
    expect(dayCounts(WED).meals.done).toBe(before + 1);
    expect(ringParts(dayCounts(WED)).eat.done).toBe(before + 1);
  });
  it('the week', () => {
    const f = (): number => weekOnPlan(WED).days.find((x) => x.d === WED)?.f ?? 0,
      before = f();
    A.hadIt('breakfast');
    expect(f()).toBeGreaterThan(before);
  });
  it('kept as it is when stored and read back: no made-up name', () => {
    A.hadIt('breakfast');
    expect(cleanDay(readDay(WED)).meals?.breakfast?.n).toBe('');
  });
  it('not offered again as a recent meal', () => {
    A.hadIt('breakfast');
    expect(recentMeals(readDay, addD(WED, 1))).toEqual([]);
  });
});

describe('Today’s meal row', () => {
  it('Tick meals, today: opens the meal’s sheet on Today', () => {
    tapBreakfast(WED);
    expect(ui.sheet).toEqual({ k: 'meal', slot: 'breakfast' });
    expect(ui.tab).toBe('today');
  });
  it('Tick meals, yesterday: opens the day’s Diet page, not the sheet', () => {
    tapBreakfast(TUE);
    expect(ui.sheet).toBeNull();
    expect([ui.settings, ui.morePage, ui.date]).toEqual([true, 'dietday', TUE]);
  });
  it('meal by meal, today: opens Diet, not the sheet', () => {
    plan(byMeal);
    tapBreakfast(WED);
    expect(ui.sheet).toBeNull();
    expect(ui.tab).toBe('food');
  });
});

describe('the food file', () => {
  it('a meal ticked with no name has a blank food cell', () => {
    A.hadIt('breakfast');
    // Its food blank, its numbers blank (not zero), calories included.
    expect(foodCsv().split('\r\n').slice(1)).toEqual([`${WED},Breakfast,,,,,,`, '']);
  });
});

describe('as they were', () => {
  it('a day gone by: no Had it, and a name is still needed', () => {
    setUi({ date: TUE });
    expect(sheet()).not.toContain('Had it');
    expect(A.logAte('lunch', { n: '' })).toBe(false);
    expect(readDay(TUE).meals?.lunch).toBeUndefined();
  });
  it('a day to come: no Had it', () => {
    setUi({ date: addD(WED, 1) });
    expect(sheet()).not.toContain('Had it');
  });
  it('meal by meal: no Had it, and a name is still needed', () => {
    plan(byMeal);
    expect(sheet()).not.toContain('Had it');
    expect(A.logAte('lunch', { n: '' })).toBe(false);
  });
  it('the pure log: a blank name is allowed only when asked, and only with Tick meals', () => {
    expect(logAte(cfg(), readDay, WED, { n: '', slot: 'lunch' })).toMatchObject({ reason: 'no-name' });
    expect(logAte(cfg(), readDay, WED, { n: '', slot: 'lunch' }, { optionalName: true })).toMatchObject({ ok: true });
    plan(byMeal);
    expect(logAte(cfg(), readDay, WED, { n: '', slot: 'lunch' }, { optionalName: true })).toMatchObject({
      reason: 'no-name',
    });
  });
});

describe('combined with days before the plan’s start (O7)', () => {
  it('a today before the start: no Had it on the sheet, and Had it refused', () => {
    plan((c) => {
      ticks(c);
      c.settings.start = addD(WED, 5);
    });
    expect(sheet()).not.toContain('Had it');
    expect(A.hadIt('breakfast')).toBe(false);
    expect(readDay(WED).meals?.breakfast?.done).toBeFalsy();
  });
});
