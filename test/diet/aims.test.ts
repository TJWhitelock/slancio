// Food rework PR 1 (owner, 22 Dec 2026): aims per meal. Each meal's aim is the day's targets split 25 : 30 : 35 : 10
// (3 a day: 25 : 30 : 35, no snack), kcal and protein only. The Nutrition tab's meal rows show the aim in place of an
// idea (no shuffle), with one foot line; Daily total gets a small table; "Tick it's done" shows the meal and its tick
// only. The meal sheet is the aim, Recent and "Type what you had". Nothing stored changes. Made-up data only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { aimLine, aimsFoot, aimsOn } from '../../src/app/lib/aims.ts';
import { setEatingTimes } from '../../src/app/lib/foodprefs.ts';
import { _rereadRecipesForTest } from '../../src/app/lib/recipestore.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';
import { mealAims } from '../../src/shared/recipes/rules.ts';
import { useDocs, MON } from '../fixtures.ts';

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
/** The meal rows' visible text, one string per row. */
const rows = (h: string): string[] =>
  [...h.matchAll(/<li class="row meal[^"]*">(.*?)<\/li>/g)].map((m) => text(m[1] ?? '').trim());
/** The aims table's rows: [meal, ...figures]. */
const table = (h: string): string[][] => {
  const t = h.split('<table class="aims"')[1]?.split('</table>')[0] ?? '';
  return [...t.matchAll(/<tr>(.*?)<\/tr>/g)].map((r) =>
    [...(r[1] ?? '').matchAll(/<t[hd][^>]*>(.*?)<\/t[hd]>/g)].map((c) => text(c[1] ?? '').trim()),
  );
};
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

const WED = addD(MON, 2),
  TUE = addD(MON, 1);
/** 2,000 kcal and 100 g protein (the starter plan), Track macros meal by meal unless tweaked. */
const plan = (tweak: (c: Cfg) => void = () => {}, days: Record<string, Day> = {}): void =>
  useDocs(days, (c) => {
    c.settings.track.food = 'mfp';
    c.settings.track.kcal = true;
    c.settings.macroBy = 'meal';
    c.settings.kcal = 2000;
    c.settings.protein = 100;
    tweak(c);
  });

beforeAll(async () => {
  await load('views/Food.tsx', 'Food');
  await load('components/sheets/food.tsx', 'MealSheet');
  await load('components/sheets/food.tsx', 'AteSheet');
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${WED}T12:00:00`));
  vi.stubGlobal('localStorage', fakeStorage());
  _rereadRecipesForTest();
  plan();
  setUi({ date: WED, tab: 'food', settings: false, morePage: null, workout: false, sheet: null });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('mealAims: the day’s targets split by meal', () => {
  it('4 a day: 25 : 30 : 35 : 10 of kcal and protein, whole numbers', () => {
    const day = { kcal: 2000, proteinG: 120 };
    expect(mealAims('breakfast', 4, day)).toEqual({ kcal: 500, protein: 30 });
    expect(mealAims('lunch', 4, day)).toEqual({ kcal: 600, protein: 36 });
    expect(mealAims('dinner', 4, day)).toEqual({ kcal: 700, protein: 42 });
    expect(mealAims('snack', 4, day)).toEqual({ kcal: 200, protein: 12 });
  });
  it('3 a day: the same proportions out of 90, half up, and no snack', () => {
    const day = { kcal: 2000, proteinG: 100 };
    expect(mealAims('breakfast', 3, day)).toEqual({ kcal: 556, protein: 28 }); // 555.6, 27.8
    expect(mealAims('lunch', 3, day)).toEqual({ kcal: 667, protein: 33 }); // 666.7, 33.3
    expect(mealAims('dinner', 3, day)).toEqual({ kcal: 778, protein: 39 }); // 777.8, 38.9
    expect(mealAims('snack', 3, day)).toBeNull();
  });
  it('half up: 1,402 kcal gives 351 at breakfast (350.5)', () => {
    expect(mealAims('breakfast', 4, { kcal: 1402, proteinG: 90 })).toEqual({ kcal: 351, protein: 23 }); // 22.5
  });
  it('calories off: protein only; no protein target: kcal only; neither: no aim', () => {
    expect(mealAims('lunch', 4, { kcal: null, proteinG: 120 })).toEqual({ kcal: null, protein: 36 });
    expect(mealAims('lunch', 4, { kcal: 2000, proteinG: 0 })).toEqual({ kcal: 600, protein: null });
    expect(mealAims('lunch', 4, { kcal: 0, proteinG: 0 })).toBeNull();
    expect(mealAims('lunch', 4, {})).toBeNull();
  });
});

describe('aimsOn and its words', () => {
  it('reads the day’s targets and eating times; "Aim 600 kcal · 30 g protein"', () => {
    const a = aimsOn(WED, 'lunch');
    expect(a).toEqual({ kcal: 600, protein: 30 });
    expect(a && aimLine(a)).toBe('Aim 600 kcal · 30 g protein');
    expect(aimsFoot()).toBe('Aims: your day’s targets split 25 : 30 : 35 : 10.');
  });
  it('calories not tracked: protein only', () => {
    plan((c) => {
      c.settings.track.kcal = false;
    });
    const a = aimsOn(WED, 'dinner');
    expect(a && aimLine(a)).toBe('Aim 35 g protein');
  });
  it('a calorie target under the floor is not in use: protein only', () => {
    plan((c) => {
      c.settings.kcal = 600;
    });
    expect(aimsOn(WED, 'lunch')).toEqual({ kcal: null, protein: 30 });
  });
  it('3 a day: no snack aim, and the foot line says 25 : 30 : 35', () => {
    setEatingTimes(3);
    expect(aimsOn(WED, 'snack')).toBeNull();
    expect(aimsOn(WED, 'breakfast')).toEqual({ kcal: 556, protein: 28 });
    expect(aimsFoot()).toBe('Aims: your day’s targets split 25 : 30 : 35.');
  });
  it('"Tick it’s done": no aims (no macros in that mode)', () => {
    plan((c) => {
      c.settings.track.food = 'meals';
    });
    expect(aimsOn(WED, 'lunch')).toBeNull();
  });
});
