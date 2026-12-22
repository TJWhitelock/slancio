// Food rework PR 3 (owner, 22 Dec 2026): the cookbook. The Nutrition tab's top bar has one book icon, "Recipes", in
// both modes once an import is live (the light bulb and the basket go); #diet/ideas and #diet/shopping open Recipes. A
// recipe page's button is "Log it": one of today's meals (as many as the eating times: 3 or 4), and it logs the size
// shown, one portion of it, to that meal today: with Track macros its figures, with "Tick it's done" its name. A meal
// logged already is said first, and Undo puts it back. A recipe added to a day before this release still reads from
// what the phone kept, and logging writes nothing there. Made-up people and recipes only (the made-up export).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { readDay } from '../../src/app/lib/docs.ts';
import { setEatingTimes } from '../../src/app/lib/foodprefs.ts';
import { addedRecipe } from '../../src/app/lib/ideas.ts';
import { parseRecipe, type RecipeData, rememberRecipe } from '../../src/app/lib/recipepage.ts';
import { loadRecipeStatus } from '../../src/app/lib/recipestatus.ts';
import { _rereadRecipesForTest, keepRecipe, recipeLog } from '../../src/app/lib/recipestore.ts';
import { IDEAS } from '../../src/app/lib/storage.ts';
import { parseHash, runUndo, setUi, toastMsg, ui } from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';
import { RECIPE_WORDS } from '../../src/shared/recipes/words.ts';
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
    .replace(/\s+/g, ' ')
    .trim();
/** The meal radios' names, in order, and the one picked. */
const radios = (h: string): { names: string[]; on: string | undefined } => {
  const all = [...h.matchAll(/role="radio" aria-checked="(true|false)"[^>]*>(.*?)<\/button>/g)];
  return { names: all.map((m) => text(m[2] ?? '')), on: all.find((m) => m[1] === 'true')?.[2] };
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
const DOC = JSON.parse(readFileSync(join(import.meta.dirname, 'export', 'made-up-export.json'), 'utf8')) as {
  recipes: { code: string; body: unknown; sizes: unknown; sizes_nofloor?: unknown }[];
};
function recipe(code: string): RecipeData {
  const e = DOC.recipes.find((x) => x.code === code);
  const r = parseRecipe({
    import_id: 'imp-a',
    code,
    body: e?.body,
    sizes: e?.sizes,
    sizes_nofloor: e?.sizes_nofloor ?? null,
  });
  if (!r) throw new Error(code);
  return r;
}

const TUE = addD(MON, 1),
  WED = addD(MON, 2);
const R = recipe('t-basic-01');
const SIZE = R.sizes.stepper.find((s) => s.pct === 90);
const P = { code: 't-basic-01', meal: 'dinner', pct: 90 };
/** Protein as the page shows it: whole grams from 10 g. */
const PG = ((p) => (p >= 10 ? Math.round(p) : Math.round(p * 10) / 10))(SIZE?.protein ?? 0);
/** Track macros meal by meal, 2,000 kcal and 120 g protein, any diet, unless tweaked. */
const macros = (tweak: (c: Cfg) => void = () => {}, days: Record<string, Day> = {}): void =>
  useDocs(days, (c) => {
    c.settings.track.food = 'mfp';
    c.settings.track.kcal = true;
    c.settings.macroBy = 'meal';
    c.settings.kcal = 2000;
    c.settings.protein = 120;
    c.settings.diet = 'any';
    c.settings.mealPrefs = { ...c.settings.mealPrefs, diet: 'any' };
    tweak(c);
  });
const tick = (days: Record<string, Day> = {}): void =>
  macros((c) => {
    c.settings.track.food = 'meals';
  }, days);
const live = async (on: boolean): Promise<void> => {
  vi.stubGlobal('fetch', async () => Response.json({ live: on, import_id: 'i1' }));
  await loadRecipeStatus(true);
};

let shortcutsFor: (tab: 'food') => { label: string; opener: string; go: () => void }[] = () => [];
beforeAll(async () => {
  await load('components/sheets/logrecipe.tsx', 'LogRecipeSheet');
  const tb = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/components/TopBar.tsx', import.meta.url))
  )) as { shortcutsFor: typeof shortcutsFor };
  shortcutsFor = tb.shortcutsFor;
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${WED}T12:30:00`));
  vi.stubGlobal('localStorage', fakeStorage());
  _rereadRecipesForTest();
  macros();
  rememberRecipe(R);
  setUi({ date: WED, tab: 'food', settings: true, morePage: 'recipe', workout: false, sheet: null });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the Nutrition tab’s top bar: the book icon, "Recipes"', () => {
  it('in both modes once an import is live, opening the Recipes list; no light bulb, no basket', async () => {
    await live(false);
    expect(shortcutsFor('food')).toEqual([]);
    await live(true);
    expect(shortcutsFor('food').map((x) => [x.label, x.opener])).toEqual([['Recipes', 'tb-recipes']]);
    tick();
    expect(shortcutsFor('food').map((x) => x.label)).toEqual(['Recipes']);
    shortcutsFor('food')[0]?.go();
    expect([ui.settings, ui.morePage]).toEqual([true, 'recipes']);
  });
  it('none with food not tracked', async () => {
    await live(true);
    macros((c) => {
      c.settings.track.food = 'off';
    });
    expect(shortcutsFor('food')).toEqual([]);
  });
  it('Meal ideas’ and the shopping list’s addresses open Recipes; Meals keeps its page (Today’s check opens it)', () => {
    for (const h of ['#diet/ideas', '#food/ideas', '#eat/ideas', '#diet/shopping', '#more/mealplan', '#more/shopping'])
      expect(parseHash(h), h).toEqual({ tab: 'food', settings: true, morePage: 'recipes' });
    for (const h of ['#more/meals', '#more/mealprefs']) expect(parseHash(h)?.morePage, h).toBe(h.slice(6));
  });
});

describe('Log it: the sheet', () => {
  it('Track macros: today’s meals (4 a day), the page’s meal picked, its figures for one portion, then the button', () => {
    const h = html('LogRecipeSheet', P),
      r = radios(h);
    expect(r.names).toEqual(['Breakfast', 'Lunch', 'Dinner', 'Snack']);
    expect(r.on).toBe('Dinner');
    expect(h).toMatch(/<h2[^>]*id="sheet-title"[^>]*>Log it</);
    expect(text(h)).toContain(`Today’s dinner: ${SIZE?.kcal} kcal · ${PG} g protein`);
    expect(h).toMatch(/<button[^>]*class="btn"[^>]*>Log as today’s dinner<\/button>/);
    // No day to pick: it is today's.
    expect(h).not.toContain('aria-label="Day"');
    expect(text(h)).not.toContain('Replaces');
  });
  it('3 a day: no Snack; a meal not offered starts on the first', () => {
    setEatingTimes(3);
    const r = radios(html('LogRecipeSheet', { ...P, meal: 'snack' }));
    expect(r.names).toEqual(['Breakfast', 'Lunch', 'Dinner']);
    expect(r.on).toBe('Breakfast');
  });
  it('calories not tracked: protein only', () => {
    macros((c) => {
      c.settings.track.kcal = false;
    });
    expect(text(html('LogRecipeSheet', P))).toContain(`Today’s dinner: ${PG} g protein`);
  });
  it('Tick it’s done: no figures, the button only', () => {
    tick();
    const t = text(html('LogRecipeSheet', P));
    expect(t).not.toMatch(/kcal|protein/);
    expect(t).toContain('Log as today’s dinner');
  });
  it('a meal logged already today is said first', () => {
    macros(() => {}, {
      [WED]: { meals: { dinner: { id: 'own', n: 'Made-up omelette', kcal: 500, p: 30, done: true } } },
    });
    expect(text(html('LogRecipeSheet', P))).toContain('Replaces Made-up omelette.');
  });
  it('a recipe no longer on the page or the phone says so', () => {
    expect(text(html('LogRecipeSheet', { ...P, code: 'gone-01' }))).toContain(RECIPE_WORDS.error);
  });
});

describe('Log it: what it logs', () => {
  it('Track macros: the name and one portion’s figures of the size shown, to today’s meal, with Undo', () => {
    // Today's page is open on another day's screen: it still logs today.
    setUi({ date: TUE });
    const idea = recipeLog(R, 90);
    if (!idea) throw new Error('no size');
    expect(A.logRecipe('lunch', idea, true)).toBe(true);
    const m = readDay(WED).meals?.lunch;
    expect(m).toMatchObject({
      n: 'Test bowl, every unit',
      kcal: SIZE?.kcal,
      p: SIZE?.protein,
      done: true,
      at: '12:30',
    });
    expect(m?.c).toBe(Math.round((SIZE?.nutrition.carbohydrate.value ?? 0) * 10) / 10);
    expect(m?.f).toBe(Math.round((SIZE?.nutrition.fat.value ?? 0) * 10) / 10);
    // Fibre is only "at least" for this bowl: not logged as a figure it isn't.
    expect(m?.fi).toBeUndefined();
    expect(readDay(TUE).meals?.lunch).toBeUndefined();
    expect(toastMsg).toBe('Logged: Test bowl, every unit');
    runUndo();
    expect(readDay(WED).meals?.lunch).toBeUndefined();
  });
  it('Tick it’s done: the meal is done, with the recipe’s name and no figures', () => {
    tick();
    const idea = recipeLog(R, 90);
    if (!idea) throw new Error('no size');
    expect(A.logRecipe('dinner', idea, false)).toBe(true);
    expect(readDay(WED).meals?.dinner).toMatchObject({ n: 'Test bowl, every unit', done: true, nomac: true, kcal: 0 });
  });
  it('over a meal logged already: replaced, said in the toast; Undo puts it back', () => {
    macros(() => {}, {
      [WED]: { meals: { dinner: { id: 'own', n: 'Made-up omelette', kcal: 500, p: 30, done: true } } },
    });
    const idea = recipeLog(R, 90);
    if (!idea) throw new Error('no size');
    A.logRecipe('dinner', idea, true);
    expect(readDay(WED).meals?.dinner?.n).toBe('Test bowl, every unit');
    expect(toastMsg).toBe('Logged: Test bowl, every unit, in place of Made-up omelette');
    runUndo();
    expect(readDay(WED).meals?.dinner?.n).toBe('Made-up omelette');
  });
  it('a recipe added to a day before this release still reads, and logging writes nothing to what was kept', () => {
    keepRecipe(R, new Set(['t-basic-01']));
    const kept = JSON.stringify({
      v: 4,
      days: { [WED]: { rec: { dinner: { code: 't-basic-01', pct: 90, portions: 2 } } } },
    });
    localStorage.setItem(IDEAS, kept);
    expect(addedRecipe(WED, 'dinner')?.rec).toEqual({ code: 't-basic-01', pct: 90, portions: 2 });
    const idea = recipeLog(R, 90);
    if (!idea) throw new Error('no size');
    A.logRecipe('lunch', idea, true);
    expect(localStorage.getItem(IDEAS)).toBe(kept);
    expect(addedRecipe(WED, 'dinner')?.n).toBe('Test bowl, every unit');
  });
});
