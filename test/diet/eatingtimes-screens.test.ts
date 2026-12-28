// Eating times on screen (owner, 22 Dec 2026): the Nutrition tab's meal rows at 5 and 6 a day with their aims, the
// snacks named by the time of day, the Log it sheet's meals, and "another snack" under Meals a day (Q5): one line and a
// button when a meal's aim is bigger than its largest recipe size, driven by what the Recipes list saw. Made-up data.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import {
  LARGEST_ROWS,
  largestBy,
  largestNeedsMore,
  largestSeen,
  noteLargest,
  offerWords,
  snackOffer,
} from '../../src/app/lib/largest.ts';
import { aimFor, type ListRow, type SearchAnswer, searchBody, noFilters } from '../../src/app/lib/recipes.ts';
import { loadRecipeStatus } from '../../src/app/lib/recipestatus.ts';
import { LARGEST } from '../../src/app/lib/storage.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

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
const rows = (h: string): string[] =>
  [...h.matchAll(/<li class="row meal[^"]*">(.*?)<\/li>/g)].map((m) => text(m[1] ?? '').trim());
function fakeStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  };
}
const WED = addD(MON, 2);
/** 2,000 kcal and 120 g protein, Track macros meal by meal. */
const plan = (tweak: (c: Cfg) => void = () => {}): void =>
  useDocs({}, (c) => {
    c.settings.track.food = 'mfp';
    c.settings.track.kcal = true;
    c.settings.macroBy = 'meal';
    c.settings.kcal = 2000;
    c.settings.protein = 120;
    tweak(c);
  });
const live = async (on: boolean): Promise<void> => {
  vi.stubGlobal('fetch', async () => Response.json({ live: on, import_id: 'i1' }));
  await loadRecipeStatus(true);
};
const row = (r: Partial<ListRow>): ListRow => ({
  code: 't-a',
  pct: 200,
  name: 'Test bowl',
  meal: 'dinner',
  minutes: 25,
  overnight: false,
  kcal: 620,
  protein: 38,
  figure_unknown: false,
  unknown_of: [],
  over_moderate: false,
  reason: 'up:max',
  diet: null,
  fuel: null,
  carbs: null,
  family: null,
  ...r,
});
const answer = (rs: ListRow[]): SearchAnswer => ({
  rows: rs,
  matched: rs.length,
  left_out: { diet: 0, allergens: 0, caps: 0, filters: 0 },
  cuisines: [],
  families: [],
  unopenedFirst: false,
  order: null,
  quick: { ready30: 0, freezes: 0, fuel: 0 },
  facets: { families: {}, cuisines: {}, readyIn: {}, proteins: null, good: {} },
});

beforeAll(async () => {
  await load('views/Food.tsx', 'Food');
  await load('views/settings/areas.tsx', 'NutritionSettings');
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${WED}T12:00:00`));
  vi.stubGlobal('localStorage', fakeStorage());
  plan();
  setUi({ date: WED, tab: 'food', settings: false, morePage: null, workout: false, sheet: null });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the Nutrition tab’s meals at 5 and 6 a day', () => {
  it('5: a morning snack, each row its share', () => {
    plan((c) => {
      c.settings.eats = 5;
    });
    expect(rows(html('Food'))).toEqual([
      'Breakfast Aim 400 kcal · 24 g protein',
      'Morning snack Aim 250 kcal · 15 g protein',
      'Lunch Aim 500 kcal · 30 g protein',
      'Afternoon snack Aim 250 kcal · 15 g protein',
      'Dinner Aim 600 kcal · 36 g protein',
    ]);
    expect(text(html('Food'))).toContain('Aims: your day’s targets split 20 : 25 : 30 : 12.5 : 12.5.');
  });
  it('6: three snacks of a third of 25% each; Daily total’s table too', () => {
    plan((c) => {
      c.settings.eats = 6;
    });
    expect(rows(html('Food')).map((r) => r.split(' Aim')[0])).toEqual([
      'Breakfast',
      'Morning snack',
      'Lunch',
      'Afternoon snack',
      'Dinner',
      'Evening snack',
    ]);
    expect(rows(html('Food'))[5]).toBe('Evening snack Aim 167 kcal · 10 g protein');
    plan((c) => {
      c.settings.eats = 6;
      delete c.settings.macroBy;
    });
    const t = text(html('Food'));
    expect(t).toContain('Morning snack 167 10 g');
    expect(t).toContain('Evening snack 167 10 g');
  });
  it('Tick it’s done at 3: three rows, no Snack', () => {
    plan((c) => {
      c.settings.track.food = 'meals';
      c.settings.eats = 3;
    });
    expect(rows(html('Food'))).toEqual([
      'Breakfast · not logged yet',
      'Lunch · not logged yet',
      'Dinner · not logged yet',
    ]);
  });
});

describe('another snack (Q5)', () => {
  it('the Recipes list remembers a meal whose recipes are all at their largest size, and forgets it once one fits', () => {
    const body = searchBody(noFilters('dinner'), '');
    expect(body.aim).toEqual({ by: 'kcal', value: 700 });
    noteLargest(
      body,
      answer([row({ kcal: 620 }), row({ code: 't-b', kcal: 580 }), row({ reason: 'fixed', kcal: 900 })]),
    );
    expect(largestSeen()).toEqual({ dinner: { by: 'kcal', v: 620 } });
    // A narrower search says nothing about the meal.
    noteLargest(searchBody(noFilters('dinner'), 'bowl'), answer([row({ reason: 'sized' })]));
    expect(largestSeen()).toEqual({ dinner: { by: 'kcal', v: 620 } });
    noteLargest(body, answer([row({ reason: 'sized', kcal: 700 })]));
    expect(largestSeen()).toEqual({});
  });
  it('forgotten when what sizes the recipes changes: diet, allergens, a recipe switch, the eating times', () => {
    const remember = (): void => {
      noteLargest(searchBody(noFilters('dinner'), ''), answer([row({ kcal: 620 })]));
      expect(largestSeen()).toEqual({ dinner: { by: 'kcal', v: 620 } });
    };
    remember();
    A.setDietType('vegan');
    expect(largestSeen(), 'diet').toEqual({});
    remember();
    plan((c) => {
      c.settings.diet = 'vegan';
      c.settings.mealPrefs = { ...c.settings.mealPrefs, diet: 'vegan', allergens: ['milk'] };
    });
    expect(largestSeen(), 'allergens').toEqual({});
    remember();
    A.setFoodSwitch('lessSalt', true);
    expect(largestSeen(), 'switch').toEqual({});
    remember();
    A.setEatingTimes(3);
    expect(largestSeen(), 'times').toEqual({});
  });
  it('an answer asked for before the diet or allergens changed is not noted (Another snack’s own look at 50)', () => {
    const body = searchBody(noFilters('dinner'), ''),
      by = largestBy();
    A.setDietType('vegan');
    noteLargest(body, answer([row({ kcal: 620 })]), by);
    expect(largestSeen()).toEqual({});
    noteLargest(body, answer([row({ kcal: 620 })]), largestBy());
    expect(largestSeen()).toEqual({ dinner: { by: 'kcal', v: 620 } });
  });
  it('a list narrowed by its own diet or switches (UX review, 23 Dec) says nothing about the meal', () => {
    noteLargest(searchBody({ ...noFilters('dinner'), diet: 'vegan' }, ''), answer([row({ kcal: 620 })]));
    noteLargest(searchBody(noFilters('dinner', { lessSalt: true }), ''), answer([row({ kcal: 620 })]));
    noteLargest(searchBody(noFilters('dinner', { lowerSatFat: true }), ''), answer([row({ kcal: 620 })]));
    // Kind narrows it too (28 Dec), and so do Saved, Logged before and Recent (only some recipes).
    noteLargest(searchBody({ ...noFilters('dinner'), families: ['soup', 'pie'] }, ''), answer([row({ kcal: 620 })]));
    noteLargest(searchBody({ ...noFilters('dinner'), saved: true }, ''), answer([row({ kcal: 620 })]));
    noteLargest(searchBody(noFilters('dinner'), '', undefined, ['t-a']), answer([row({ kcal: 620 })]));
    expect(largestSeen()).toEqual({});
    // The same switches as Settings › Nutrition: it does.
    noteLargest(searchBody(noFilters('dinner', { lessSalt: false }), ''), answer([row({ kcal: 620 })]));
    expect(largestSeen()).toEqual({ dinner: { by: 'kcal', v: 620 } });
  });
  it('a pre-training recipe (sized by its own rule) neither sets nor clears the figure', () => {
    const body = searchBody(noFilters('dinner'), '');
    noteLargest(body, answer([row({ kcal: 900, fuel: 'meal-3-4h', carbs: 120 })]));
    expect(largestSeen()).toEqual({});
    noteLargest(body, answer([row({ kcal: 620 }), row({ code: 't-f', reason: 'sized', fuel: 'meal-3-4h' })]));
    expect(largestSeen()).toEqual({ dinner: { by: 'kcal', v: 620 } });
  });
  it('a recipe held back by salt or saturated fat neither sets nor clears the figure', () => {
    const body = searchBody(noFilters('dinner'), '');
    noteLargest(body, answer([row({ kcal: 620 }), row({ code: 't-b', reason: 'up:salt-share', kcal: 540 })]));
    expect(largestSeen()).toEqual({ dinner: { by: 'kcal', v: 620 } });
    noteLargest(body, answer([row({ reason: 'up:salt', kcal: 560 }), row({ reason: 'up:satfat-share', kcal: 500 })]));
    expect(largestSeen()).toEqual({ dinner: { by: 'kcal', v: 620 } });
  });
  it('a first page of 20 (paging, 24 Dec): more of the list is asked for only when the page can’t settle it', () => {
    const body = searchBody(noFilters('dinner'), ''),
      page = (rs: ListRow[], matched: number): SearchAnswer => ({ ...answer(rs), matched });
    expect(LARGEST_ROWS).toBe(50);
    // Every recipe on the page at its largest, with more to show: the next 30 could have one that fits.
    expect(largestNeedsMore(body, page([row({}), row({ code: 't-b' })], 45))).toBe(true);
    // Only recipes that say nothing (held back by salt, pre-training) on the page: likewise.
    expect(largestNeedsMore(body, page([row({ reason: 'up:salt' })], 45))).toBe(true);
    // One that fits settles it; so does a page that is the whole list.
    expect(largestNeedsMore(body, page([row({}), row({ code: 't-b', reason: 'sized' })], 45))).toBe(false);
    expect(largestNeedsMore(body, page([row({}), row({ code: 't-b' })], 2))).toBe(false);
    // Already 50 shown: no more than before paging.
    const fifty = Array.from({ length: 50 }, (_, i) => row({ code: `t-${i}` }));
    expect(largestNeedsMore(body, page(fifty, 80))).toBe(false);
    // A narrower list says nothing about the meal, so nothing more is asked for.
    expect(largestNeedsMore(searchBody(noFilters('dinner'), 'bowl'), page([row({})], 45))).toBe(false);
    expect(largestNeedsMore(searchBody({ ...noFilters('dinner'), families: ['curry'] }, ''), page([row({})], 45))).toBe(
      false,
    );
  });
  it('which step helps: the next number up for a main meal at 3 or 4, 6 for a snack at 5, nothing else', () => {
    const seen = { dinner: { by: 'kcal' as const, v: 620 } };
    expect(snackOffer(4, aimFor, seen)).toEqual({
      meal: 'dinner',
      aim: 700,
      largest: 620,
      by: 'kcal',
      next: 5,
      after: 600,
    });
    expect(snackOffer(3, aimFor, seen)?.next).toBe(4);
    expect(snackOffer(5, aimFor, seen)).toBeNull();
    expect(snackOffer(4, aimFor, { dinner: { by: 'kcal', v: 720 } })).toBeNull();
    expect(snackOffer(5, aimFor, { snack: { by: 'kcal', v: 200 } })).toMatchObject({
      meal: 'snack',
      next: 6,
      after: 167,
    });
    expect(snackOffer(4, aimFor, { snack: { by: 'kcal', v: 150 } })).toBeNull();
    const o = snackOffer(4, aimFor, seen);
    expect(o && offerWords(o)).toEqual({
      lead: 'Dinner: 700 kcal.',
      rest: 'The largest dinner recipe is 620 kcal. At 5 times a day, dinner is 600 kcal.',
      button: 'Eat 5 times a day',
    });
  });
  it('Settings › Nutrition: one line and a button under Meals a day, only with recipes live; the button eats 5 a day', async () => {
    noteLargest(searchBody(noFilters('dinner'), ''), answer([row({ kcal: 620 })]));
    expect(JSON.parse(localStorage.getItem(LARGEST) ?? '{}')).toMatchObject({ dinner: { by: 'kcal', v: 620 } });
    await live(false);
    expect(text(html('NutritionSettings'))).not.toContain('largest dinner recipe');
    await live(true);
    const t = text(html('NutritionSettings'));
    expect(t).toContain(
      'Dinner: 700 kcal. The largest dinner recipe is 620 kcal. At 5 times a day, dinner is 600 kcal. Eat 5 times a day',
    );
    expect(t.indexOf('Meals a day')).toBeLessThan(t.indexOf('largest dinner recipe'));
    A.setEatingTimes(5);
    expect(cfg().settings.eats).toBe(5);
    expect(text(html('NutritionSettings'))).not.toContain('largest dinner recipe');
  });
});
