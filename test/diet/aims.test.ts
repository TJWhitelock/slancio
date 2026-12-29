// Food rework PR 1 (owner, 22 Dec 2026): aims per meal. Each meal's aim is the day's targets split 25 : 30 : 35 : 10
// (3 a day: 25 : 30 : 35, no snack), kcal and protein only. The Nutrition tab's meal rows show the aim in place of an
// idea (no shuffle), with one foot line; Daily total gets a small table; "Tick it's done" shows the meal and its tick
// only. The meal sheet is the aim, Recent and "Type what you had". Nothing stored changes. Made-up data only.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { aimLine, aimsFoot, aimsOn } from '../../src/app/lib/aims.ts';
import { allDocs } from '../../src/app/lib/docs.ts';
import { setEatingTimes } from '../../src/app/lib/foodprefs.ts';
import { ideaPrefs } from '../../src/app/lib/ideas.ts';
import { parseRecipe } from '../../src/app/lib/recipepage.ts';
import { _rereadRecipesForTest } from '../../src/app/lib/recipestore.ts';
import { IDEAS, RECIPES } from '../../src/app/lib/storage.ts';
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
  return [...t.matchAll(/<tr[^>]*>(.*?)<\/tr>/g)].map((r) =>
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
  TUE = addD(MON, 1),
  THU = addD(MON, 3);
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
    expect(aimsFoot(WED)).toBe('Aims: your day’s targets split 25 : 30 : 35 : 10.');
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
    expect(aimsFoot(WED)).toBe('Aims: your day’s targets split 25 : 30 : 35.');
  });
  it('"Tick it’s done": no aims (no macros in that mode)', () => {
    plan((c) => {
      c.settings.track.food = 'meals';
    });
    expect(aimsOn(WED, 'lunch')).toBeNull();
  });
});

describe('the Nutrition tab’s meals', () => {
  it('per meal: each unlogged meal says its aim, with no idea and no shuffle, and one foot line', () => {
    const h = html('Food');
    expect(rows(h)).toEqual([
      'Breakfast Aim 500 kcal · 25 g protein',
      'Lunch Aim 600 kcal · 30 g protein',
      'Snack Aim 200 kcal · 10 g protein',
      'Dinner Aim 700 kcal · 35 g protein',
    ]);
    expect(h).not.toContain('Another idea for');
    expect(h).not.toContain('class="iconbtn shuf"');
    expect(text(h)).toContain('Aims: your day’s targets split 25 : 30 : 35 : 10.');
    // No ideas chosen: nothing written to the phone's ideas.
    expect(localStorage.getItem(IDEAS)).toBeNull();
  });
  it('a logged meal shows what was had, as before; the others keep their aims', () => {
    expect(A.logAte('breakfast', { n: 'Porridge with berries', kcal: 480, p: 32 })).toBe(true);
    const r = rows(html('Food'));
    expect(r[0]).toBe('Porridge with berries Breakfast · 480 kcal · 32 g protein');
    expect(r[1]).toBe('Lunch Aim 600 kcal · 30 g protein');
  });
  it('every meal logged: no foot line (no aim on screen)', () => {
    for (const s of ['breakfast', 'lunch', 'dinner', 'snack'] as const) A.logAte(s, { n: 'Soup', kcal: 300, p: 20 });
    expect(text(html('Food'))).not.toContain('Aims:');
  });
  it('3 a day: no snack row (eating times, Q8)', () => {
    setEatingTimes(3);
    const h = html('Food');
    expect(rows(h)).toEqual([
      'Breakfast Aim 556 kcal · 28 g protein',
      'Lunch Aim 667 kcal · 33 g protein',
      'Dinner Aim 778 kcal · 39 g protein',
    ]);
    expect(text(h)).toContain('Aims: your day’s targets split 25 : 30 : 35.');
  });
  it('a day gone by: "not logged", never an aim or an idea', () => {
    setUi({ date: TUE });
    const h = html('Food', { day: true });
    expect(rows(h)).toEqual([
      'Breakfast · not logged',
      'Lunch · not logged',
      'Snack · not logged',
      'Dinner · not logged',
    ]);
    expect(text(h)).not.toContain('Aim');
  });
  it('daily total: the hero’s Enter today’s totals (no second row: readiness P5), then a small Aim per meal table', () => {
    plan((c) => {
      delete c.settings.macroBy;
    });
    const h = html('Food');
    expect(text(h)).toContain('Enter today’s totals');
    expect(text(h)).not.toContain('Today’s totals');
    expect(text(h)).toContain('Aim per meal');
    expect(table(h)).toEqual([
      ['', 'kcal', 'Protein'],
      ['Breakfast', '500', '25 g'],
      ['Lunch', '600', '30 g'],
      ['Snack', '200', '10 g'],
      ['Dinner', '700', '35 g'],
    ]);
    expect(rows(h)).toEqual([]);
  });
  it('a day gone by: the day’s wording, and its entered carbs and fat (readiness review)', () => {
    plan(
      (c) => {
        delete c.settings.macroBy;
      },
      { [TUE]: { mfp: { kcal: 1900, p: 95, c: 210, f: 60 } } as Day },
    );
    setUi({ date: TUE });
    const h = text(html('Food'));
    expect(h).toContain('Change the day’s totals');
    expect(h).not.toContain('today’s totals');
    expect(h).toContain('Carbs 210 g');
    expect(h).toContain('Fat 60 g');
  });
  it('daily total with calories off: protein only; 3 a day: no snack row', () => {
    plan((c) => {
      delete c.settings.macroBy;
      c.settings.track.kcal = false;
    });
    setEatingTimes(3);
    expect(table(html('Food'))).toEqual([
      ['', 'Protein'],
      ['Breakfast', '28 g'],
      ['Lunch', '33 g'],
      ['Dinner', '39 g'],
    ]);
  });
  it('"Tick it’s done": the meal and its tick only, no idea, no aim, no foot line', () => {
    plan((c) => {
      c.settings.track.food = 'meals';
    });
    const h = html('Food');
    expect(rows(h)).toEqual([
      'Breakfast · not logged yet',
      'Lunch · not logged yet',
      'Snack · not logged yet',
      'Dinner · not logged yet',
    ]);
    expect(text(h)).not.toContain('Aim');
    expect(h).not.toContain('Another idea for');
    expect(localStorage.getItem(IDEAS)).toBeNull();
  });
});

describe('the meal sheet', () => {
  it('the aim, Recent and Type what you had; no idea, no Eating out, no options to edit', () => {
    plan(() => {}, { [TUE]: { meals: { lunch: { done: true, n: 'Tuna jacket potato', kcal: 520, p: 34 } } } as Day });
    const t = text(html('MealSheet', { slot: 'lunch' }));
    expect(t).toContain('Aim 600 kcal · 30 g protein');
    expect(t).toContain('Recent');
    expect(t).toContain('Tuna jacket potato');
    expect(t).toContain('520 kcal · 34 g protein');
    expect(t).toContain('Type what you had');
    expect(t).not.toContain('I had the idea');
    expect(t).not.toContain('Eating out');
    expect(t).not.toContain('options…');
    expect(localStorage.getItem(IDEAS)).toBeNull();
  });
  it('"Tick it’s done": no aim', () => {
    plan((c) => {
      c.settings.track.food = 'meals';
    });
    const t = text(html('MealSheet', { slot: 'lunch' }));
    expect(t).not.toContain('Aim');
    expect(t).toContain('Type what you had');
  });
  it('a logged meal: what was had, as before, with no aim', () => {
    A.logAte('lunch', { n: 'Bean chilli', kcal: 500, p: 25 });
    const t = text(html('MealSheet', { slot: 'lunch' }));
    expect(t).toContain('Logged: Bean chilli');
    expect(t).not.toContain('Aim');
  });
  it('a recipe added before this release still opens from its meal (See the recipe)', () => {
    const DOC = JSON.parse(
      readFileSync(join(import.meta.dirname, '..', 'recipes', 'export', 'made-up-export.json'), 'utf8'),
    ) as { recipes: { code: string; body: unknown; sizes: unknown; sizes_nofloor?: unknown }[] };
    const e = DOC.recipes.find((x) => x.code === 't-basic-01');
    const r = parseRecipe({
      import_id: 'imp-a',
      code: 't-basic-01',
      body: e?.body,
      sizes: e?.sizes,
      sizes_nofloor: e?.sizes_nofloor ?? null,
    });
    if (!r) throw new Error('recipe');
    plan((c) => {
      c.settings.diet = 'any';
      c.settings.mealPrefs = { ...c.settings.mealPrefs, diet: 'any' };
    });
    // As this phone kept it then: the recipe's page (recipestore.ts) and the choice (ideas.ts).
    localStorage.setItem(RECIPES, JSON.stringify({ v: 1, list: [{ r, at: 1 }] }));
    _rereadRecipesForTest();
    localStorage.setItem(
      IDEAS,
      JSON.stringify({ v: 4, days: { [WED]: { rec: { dinner: { code: 't-basic-01', pct: 100, portions: 1 } } } } }),
    );
    const t = text(html('MealSheet', { slot: 'dinner' }));
    expect(t).toContain('See the recipe');
    expect(t).not.toContain('I had the idea');
  });
  it('"What you had" has no "Keep it as one of my options" (it only fed ideas)', () => {
    const before = JSON.stringify(allDocs().cfg?.data.meals);
    const t = text(html('AteSheet', { slot: 'lunch' }));
    expect(t).toContain('What you ate');
    expect(t).not.toContain('Keep it as one of my');
    expect(t).not.toContain('Allergens in it');
    expect(JSON.stringify(allDocs().cfg?.data.meals)).toBe(before);
  });
});

describe('a meal set to "Eating out" before this release', () => {
  // Saved for lunch on Wednesday and Thursday (the phone's choices), and dinner pinned as eating out every day (the
  // plan): the rework has no "Eating in", so nothing about eating out may stand in the way of an aim or a log.
  const OUT_PIN = { slot: 'dinner', id: 'out', days: [0, 1, 2, 3, 4, 5, 6] } as const;
  const CHOICES = JSON.stringify({ v: 4, days: { [WED]: { out: ['lunch'] }, [THU]: { out: ['lunch'] } } });
  beforeEach(() => {
    plan(() => {}, { [TUE]: { meals: { lunch: { done: true, n: 'Tuna jacket potato', kcal: 520, p: 34 } } } as Day });
    A.saveIdeaPrefs({ ...ideaPrefs(), pins: [{ ...OUT_PIN, days: [...OUT_PIN.days] }] });
    localStorage.setItem(IDEAS, CHOICES);
  });
  it('today and a later day: lunch and dinner say their aims, never "Eating out"', () => {
    expect(rows(html('Food'))).toEqual([
      'Breakfast Aim 500 kcal · 25 g protein',
      'Lunch Aim 600 kcal · 30 g protein',
      'Snack Aim 200 kcal · 10 g protein',
      'Dinner Aim 700 kcal · 35 g protein',
    ]);
    setUi({ date: THU });
    const h = html('Food', { day: true });
    expect(rows(h)).toEqual([
      'Breakfast Aim 500 kcal · 25 g protein',
      'Lunch Aim 600 kcal · 30 g protein',
      'Snack Aim 200 kcal · 10 g protein',
      'Dinner Aim 700 kcal · 35 g protein',
    ]);
    expect(text(h)).not.toContain('Eating out');
  });
  it('daily total: the aims table has every meal, eating out or not', () => {
    plan(
      (c) => {
        delete c.settings.macroBy;
      },
      { [TUE]: { meals: { lunch: { done: true, n: 'Tuna jacket potato', kcal: 520, p: 34 } } } as Day },
    );
    A.saveIdeaPrefs({ ...ideaPrefs(), pins: [{ ...OUT_PIN, days: [...OUT_PIN.days] }] });
    localStorage.setItem(IDEAS, CHOICES);
    expect(table(html('Food')).map((r) => r[0])).toEqual(['', 'Breakfast', 'Lunch', 'Snack', 'Dinner']);
  });
  it('today’s sheet: the aim, Recent and Type what you had, and both log; the stored eating out is kept', () => {
    for (const [slot, aim] of [
      ['lunch', 'Aim 600 kcal · 30 g protein'],
      ['dinner', 'Aim 700 kcal · 35 g protein'],
    ] as const) {
      const t = text(html('MealSheet', { slot }));
      expect(t).toContain(aim);
      expect(t).toContain('Recent');
      expect(t).toContain('Tuna jacket potato');
      expect(t).toContain('Type what you had');
      expect(t).not.toMatch(/Eating (out|in)/);
    }
    expect(A.logRecent('lunch', { n: 'Tuna jacket potato', kcal: 520, p: 34 })).toBe(true);
    expect(A.logAte('dinner', { n: 'Bean chilli', kcal: 650, p: 30 })).toBe(true);
    const r = rows(html('Food'));
    expect(r[1]).toBe('Tuna jacket potato Lunch · 520 kcal · 34 g protein');
    expect(r[3]).toBe('Bean chilli Dinner · 650 kcal · 30 g protein');
    // Nothing stored about eating out is taken away: the pin and the saved choices stay as they were.
    expect(ideaPrefs().pins).toEqual([OUT_PIN]);
    const kept = JSON.parse(localStorage.getItem(IDEAS) ?? '{}') as { days: Record<string, { out?: string[] }> };
    expect(kept.days[WED]?.out).toEqual(['lunch']);
    expect(kept.days[THU]?.out).toEqual(['lunch']);
  });
  it('a later day’s sheet: the aim, with nothing about eating out', () => {
    setUi({ date: THU });
    for (const slot of ['lunch', 'dinner'] as const) {
      const t = text(html('MealSheet', { slot }));
      expect(t).toContain(slot === 'lunch' ? 'Aim 600 kcal · 30 g protein' : 'Aim 700 kcal · 35 g protein');
      expect(t).not.toMatch(/Eating (out|in)/);
    }
  });
  it('a day gone by is as it was: what was logged, else "not logged"', () => {
    setUi({ date: TUE });
    expect(rows(html('Food', { day: true }))).toEqual([
      'Breakfast · not logged',
      'Tuna jacket potato Lunch · 520 kcal · 34 g protein',
      'Snack · not logged',
      'Dinner · not logged',
    ]);
  });
});
