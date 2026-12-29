// Food rework PR 3 (owner, 22 Dec 2026): the cookbook. The Nutrition tab's top bar has one book icon, "Recipes", in
// both modes once an import is live (the light bulb and the basket go); #diet/ideas and #diet/shopping open Recipes. A
// recipe page's button is "Log it": one of today's meals (as many as the eating times: 3 or 4), and it logs the size
// shown, one portion of it, to that meal today: with Track macros its figures, with "Tick it's done" its name. A meal
// logged already is said first (and checked again as it logs), and Undo puts it back. In Daily total mode (the default)
// it adds the figures to today's totals instead. Always today, at the moment it logs. A recipe added to a day before this release still reads from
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
import { parseRecipe, type RecipeData, recipeLogged, rememberRecipe } from '../../src/app/lib/recipepage.ts';
import { loadRecipeStatus, recipeStatus } from '../../src/app/lib/recipestatus.ts';
import { loggedFor, logItOn } from '../../src/app/lib/recipes.ts';
import { _rereadRecipesForTest, recipeLog } from '../../src/app/lib/recipestore.ts';
import { IDEAS, RECIPES } from '../../src/app/lib/storage.ts';
import {
  back,
  backTitle,
  closeToast,
  hashOf,
  parseHash,
  runUndo,
  saidMsg,
  setUi,
  toastMsg,
  ui,
} from '../../src/app/lib/ui.ts';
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
  WED = addD(MON, 2),
  THU = addD(MON, 3);
const R = recipe('t-basic-01');
const SIZE = R.sizes.stepper.find((s) => s.pct === 90);
const P = { code: 't-basic-01', meal: 'dinner', pct: 90 };
/** Protein as the page shows it: whole grams from 10 g. */
const shownG = (g: number): number => (g >= 10 ? Math.round(g) : Math.round(g * 10) / 10);
const PG = shownG(SIZE?.protein ?? 0);
/** Carbs and fat as the page shows them. */
const CG = shownG(SIZE?.nutrition.carbohydrate.value ?? 0),
  FG = shownG(SIZE?.nutrition.fat.value ?? 0);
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
  it('Recipes opens at its own address; the pages it replaced have none', () => {
    expect(parseHash('#diet/recipes')).toEqual({ tab: 'food', settings: true, morePage: 'recipes' });
    for (const h of ['#diet/ideas', '#diet/shopping']) expect(parseHash(h), h).toBeNull();
    for (const h of ['#more/mealplan', '#more/shopping', '#more/meals', '#more/mealprefs'])
      expect(parseHash(h)?.morePage, h).toBeNull();
  });
  it('the Recipes page’s list and search (25 Dec) have addresses of their own; opened from one, Back goes up to Recipes', () => {
    for (const [h, p] of [
      ['#diet/recipelist', 'recipelist'],
      ['#diet/recipesearch', 'recipesearch'],
    ] as const) {
      expect(parseHash(h), h).toEqual({ tab: 'food', settings: true, morePage: p });
      expect(hashOf({ tab: 'food', settings: true, morePage: p })).toBe(h);
      setUi({ tab: 'food', settings: true, morePage: p, workout: false, sheet: null });
      expect(backTitle()).toBe('Recipes');
    }
    // Logged before and Recent (28 Dec): a list of their own, for a meal.
    for (const [h, v] of [
      ['#diet/recipelist/dinner/logged', { meal: 'dinner', of: 'logged' }],
      ['#diet/recipelist/breakfast/recent', { meal: 'breakfast', of: 'recent' }],
    ] as const) {
      expect(parseHash(h), h).toEqual({ tab: 'food', settings: true, morePage: 'recipelist', recipeList: v });
      expect(hashOf({ tab: 'food', settings: true, morePage: 'recipelist', recipeList: v })).toBe(h);
    }
    // An old list's address (a dish, Something different's families, a start chip, All: 25 Dec) opens the Recipes page
    // with the same filters, under its own address.
    const link = (v: Partial<NonNullable<ReturnType<typeof parseHash>>['recipeLink']>) => ({
      meal: 'dinner' as const,
      families: [],
      start: null,
      ...v,
    });
    for (const [h, v] of [
      ['#diet/recipelist/lunch/curry', link({ meal: 'lunch', families: ['curry'] })],
      ['#diet/recipelist/dinner/other:soup+pie', link({ families: ['soup', 'pie'] })],
      ['#diet/recipelist/dinner/freezes', link({ start: 'freezes' })],
      ['#diet/recipelist/snack/all', link({ meal: 'snack' })],
    ] as const) {
      expect(parseHash(h), h).toEqual({ tab: 'food', settings: true, morePage: 'recipes', recipeLink: v });
      expect(hashOf({ tab: 'food', settings: true, morePage: 'recipes' })).toBe('#diet/recipes');
    }
    for (const h of [
      '#diet/recipelist/lunch/martian',
      '#diet/recipelist/supper/curry',
      '#diet/recipelist/dinner/other:',
      '#diet/recipelist/dinner/other:soup+soup',
      '#diet/recipelist/dinner/constructor',
    ])
      expect(parseHash(h), h).toBeNull();
    // Back is held for a moment after going up (a double tap), so once here.
    back();
    expect([ui.settings, ui.morePage]).toEqual([true, 'recipes']);
  });
});

describe('Log it: the sheet', () => {
  it('Track macros: today’s meals (4 a day), the page’s meal picked, its figures for one portion, then the button', () => {
    const h = html('LogRecipeSheet', P),
      r = radios(h);
    expect(r.names).toEqual(['Breakfast', 'Lunch', 'Snack', 'Dinner']);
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
  it('6 a day (eating times, 22 Dec): all six meals, in two columns, a snack recipe on the first open snack', () => {
    setEatingTimes(6);
    const h = html('LogRecipeSheet', { ...P, meal: 'snack' }),
      r = radios(h);
    expect(r.names).toEqual(['Breakfast', 'Morning snack', 'Lunch', 'Afternoon snack', 'Dinner', 'Evening snack']);
    expect(r.on).toBe('Morning snack');
    expect(h).toMatch(/<button[^>]*class="btn"[^>]*>Log as today’s morning snack<\/button>/);
    expect(h).toMatch(/style="[^"]*--cols:2|grid-template-columns:repeat\(2/);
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
    expect(A.logRecipe('lunch', idea)).toBe(true);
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
    // The tick shows it: read out, no message (toast plan, 22 Dec). It comes off as any logged meal does.
    expect([toastMsg, saidMsg]).toEqual(['', 'Logged: Test bowl, every unit']);
    setUi({ date: WED });
    A.unlogMeal('lunch');
    expect(readDay(WED).meals?.lunch).toBeUndefined();
  });
  it('Tick it’s done: the meal is done, with the recipe’s name and no figures', () => {
    tick();
    const idea = recipeLog(R, 90);
    if (!idea) throw new Error('no size');
    expect(A.logRecipe('dinner', idea)).toBe(true);
    expect(readDay(WED).meals?.dinner).toMatchObject({ n: 'Test bowl, every unit', done: true, nomac: true, kcal: 0 });
  });
  it('over a meal logged already: replaced, said in the toast; Undo puts it back', () => {
    macros(() => {}, {
      [WED]: { meals: { dinner: { id: 'own', n: 'Made-up omelette', kcal: 500, p: 30, done: true } } },
    });
    const idea = recipeLog(R, 90);
    if (!idea) throw new Error('no size');
    A.logRecipe('dinner', idea, 'Made-up omelette');
    expect(readDay(WED).meals?.dinner?.n).toBe('Test bowl, every unit');
    expect(toastMsg).toBe('Logged: Test bowl, every unit, in place of Made-up omelette');
    runUndo();
    expect(readDay(WED).meals?.dinner?.n).toBe('Made-up omelette');
  });
  it('a recipe added to a day before this release still reads, and logging writes nothing to what was kept', () => {
    // As this phone kept it then (recipestore.ts).
    localStorage.setItem(RECIPES, JSON.stringify({ v: 1, list: [{ r: R, at: 1 }] }));
    _rereadRecipesForTest();
    const kept = JSON.stringify({
      v: 4,
      days: { [WED]: { rec: { dinner: { code: 't-basic-01', pct: 90, portions: 2 } } } },
    });
    localStorage.setItem(IDEAS, kept);
    expect(addedRecipe(WED, 'dinner')?.rec).toEqual({ code: 't-basic-01', pct: 90, portions: 2 });
    const idea = recipeLog(R, 90);
    if (!idea) throw new Error('no size');
    A.logRecipe('lunch', idea);
    expect(localStorage.getItem(IDEAS)).toBe(kept);
    expect(addedRecipe(WED, 'dinner')?.n).toBe('Test bowl, every unit');
  });
});

describe('Log it: the meal it replaces is checked again when it logs', () => {
  const omelette = { [WED]: { meals: { dinner: { id: 'own', n: 'Made-up omelette', kcal: 500, p: 30, done: true } } } };
  it('a meal the sheet didn’t name is not replaced: the sheet is drawn again to say so', () => {
    macros(() => {}, omelette);
    const idea = recipeLog(R, 90);
    if (!idea) throw new Error('no size');
    expect(A.logRecipe('dinner', idea, null)).toBe(false);
    expect(readDay(WED).meals?.dinner?.n).toBe('Made-up omelette');
    expect(A.logRecipe('dinner', idea, 'Made-up omelette')).toBe(true);
    expect(readDay(WED).meals?.dinner?.n).toBe('Test bowl, every unit');
  });
  it('the sheet open past midnight: it logs to the new day, where there is nothing to replace', () => {
    macros(() => {}, omelette);
    const idea = recipeLog(R, 90);
    if (!idea) throw new Error('no size');
    vi.setSystemTime(new Date(`${THU}T00:05:00`));
    closeToast();
    expect(A.logRecipe('dinner', idea, 'Made-up omelette')).toBe(true);
    expect(readDay(THU).meals?.dinner?.n).toBe('Test bowl, every unit');
    expect(readDay(WED).meals?.dinner?.n).toBe('Made-up omelette');
    // Nothing replaced, so no "in place of" message with Undo: only read out.
    expect([toastMsg, saidMsg]).toEqual(['', 'Logged: Test bowl, every unit']);
  });
});

describe('Log it with Track macros in Daily total mode (the default): it adds to today’s totals', () => {
  /** Daily total: the setting's default (no `macroBy`). */
  const daily = (days: Record<string, Day> = {}): void =>
    macros((c) => {
      delete c.settings.macroBy;
    }, days);
  const idea = (): NonNullable<ReturnType<typeof recipeLog>> => {
    const i = recipeLog(R, 90);
    if (!i) throw new Error('no size');
    return i;
  };
  it('the sheet: no meal to pick and nothing it replaces; what it adds, as the page shows it, then the button', () => {
    daily({ [WED]: { meals: { dinner: { id: 'own', n: 'Made-up omelette', kcal: 500, p: 30, done: true } } } });
    const h = html('LogRecipeSheet', P),
      t = text(h);
    expect(radios(h).names).toEqual([]);
    expect(t).toContain(`Adds ${SIZE?.kcal} kcal · ${PG} g protein · carbs ${CG} g · fat ${FG} g`);
    expect(h).toMatch(/<button[^>]*class="btn"[^>]*>Add to today’s totals<\/button>/);
    expect(t).not.toContain('Log as');
    expect(t).not.toContain('Replaces');
  });
  it('no totals entered: they become the recipe’s figures, no meal is logged, and Undo takes them off', () => {
    daily();
    expect(A.logRecipe('dinner', idea())).toBe(true);
    expect(readDay(WED).mfp).toEqual({ kcal: SIZE?.kcal, p: PG, c: CG, f: FG, fi: null });
    expect(readDay(WED).meals).toBeUndefined();
    expect(toastMsg).toBe('Added to today’s totals.');
    runUndo();
    expect(readDay(WED).mfp).toBeUndefined();
  });
  it('totals entered: the figures are added to them, and Undo puts them back exactly', () => {
    const mfp = { kcal: 1000, p: 60, c: 100, f: 30, fi: 12 };
    daily({ [WED]: { mfp } });
    expect(A.logRecipe('lunch', idea())).toBe(true);
    expect(readDay(WED).mfp).toEqual({
      kcal: 1000 + (SIZE?.kcal ?? 0),
      p: 60 + PG,
      c: 100 + CG,
      f: 30 + FG,
      fi: 12,
    });
    expect(toastMsg).toBe('Added to today’s totals.');
    runUndo();
    expect(readDay(WED).mfp).toEqual(mfp);
  });
  it('no totals entered but food added: the totals start from what counts now, so nothing drops out', () => {
    daily({ [WED]: { food: [{ n: 'Made-up latte', kcal: 150, p: 8 }] } });
    A.logRecipe('dinner', idea());
    expect(readDay(WED).mfp).toMatchObject({ kcal: 150 + (SIZE?.kcal ?? 0), p: 8 + PG });
    runUndo();
    expect(readDay(WED).mfp).toBeUndefined();
    expect(readDay(WED).food).toEqual([{ n: 'Made-up latte', kcal: 150, p: 8 }]);
  });
  it('always today’s, at the moment it logs: never the day on screen, and past midnight the new day', () => {
    const tue = { kcal: 1800, p: 90, c: null, f: null, fi: null };
    daily({ [TUE]: { mfp: tue } });
    setUi({ date: TUE });
    A.logRecipe('dinner', idea());
    expect(readDay(TUE).mfp).toEqual(tue);
    expect(readDay(WED).mfp?.p).toBe(PG);
    vi.setSystemTime(new Date(`${THU}T00:05:00`));
    A.logRecipe('dinner', idea());
    expect(readDay(THU).mfp?.p).toBe(PG);
    expect(readDay(WED).mfp?.p).toBe(PG);
  });
  it('Per meal with today’s totals entered: they count, so it adds to them (never opening the day on screen’s)', () => {
    const mfp = { kcal: 1000, p: 60, c: null, f: null, fi: null };
    macros(() => {}, { [WED]: { mfp } });
    A.logRecipe('dinner', idea());
    expect(readDay(WED).mfp?.p).toBe(60 + PG);
    expect(readDay(WED).meals).toBeUndefined();
  });
});

describe('Log it with food not tracked', () => {
  it('the recipe page has no Log it (were it open as tracking is switched off), and logging writes nothing', () => {
    expect(logItOn()).toBe(true);
    macros((c) => {
      c.settings.track.food = 'off';
    });
    expect(logItOn()).toBe(false);
    const idea = recipeLog(R, 90);
    if (!idea) throw new Error('no size');
    expect(A.logRecipe('dinner', idea)).toBe(false);
    expect(readDay(WED)).toEqual({});
  });
});

describe('the book icon offline', () => {
  it('after a reload with no connection, recipes count as live if they were last time', async () => {
    await live(true);
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('Failed to fetch');
    });
    await loadRecipeStatus(true);
    expect(recipeStatus()).toBe(true);
    expect(shortcutsFor('food').map((x) => x.label)).toEqual(['Recipes']);
  });
  it('not when the server last said no, or never answered on this phone', async () => {
    await live(false);
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('Failed to fetch');
    });
    await loadRecipeStatus(true);
    expect(recipeStatus()).toBe(false);
    localStorage.clear();
    await live(true);
    localStorage.clear();
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('Failed to fetch');
    });
    await loadRecipeStatus(true);
    expect(recipeStatus()).toBe(false);
  });
});

describe('Log it: Logged before (28 Dec)', () => {
  const idea = (): NonNullable<ReturnType<typeof recipeLog>> => {
    const i = recipeLog(R, 90);
    if (!i) throw new Error('no size');
    return i;
  };
  it('meal by meal: first in Logged before with today; the bar’s Undo takes it off again', () => {
    expect(A.logRecipe('dinner', idea(), null, R.code, R.body.meal)).toBe(true);
    expect(loggedFor(R.body.meal)).toEqual([{ c: R.code, m: R.body.meal, d: WED }]);
    const done = recipeLogged(R.code, WED);
    if (!done) throw new Error('not logged');
    A.unlogRecipe(done.undo);
    expect(loggedFor(R.body.meal)).toEqual([]);
    expect(readDay(WED).meals?.dinner).toBeUndefined();
  });
  it('Daily total: the same; logged again on a later day it moves to that day, and Undo brings back the earlier one', () => {
    macros((c) => {
      delete c.settings.macroBy;
    });
    expect(A.logRecipe('dinner', idea(), null, R.code, R.body.meal)).toBe(true);
    vi.setSystemTime(new Date(`${THU}T12:30:00`));
    expect(A.logRecipe('dinner', idea(), null, R.code, R.body.meal)).toBe(true);
    expect(loggedFor(R.body.meal).map((x) => x.d)).toEqual([THU]);
    const done = recipeLogged(R.code, THU);
    if (!done) throw new Error('not logged');
    A.unlogRecipe(done.undo);
    expect(loggedFor(R.body.meal).map((x) => x.d)).toEqual([WED]);
  });
  it('nothing logged (a meal it would replace, not named): nothing in Logged before; no code, nothing noted', () => {
    macros(() => {}, {
      [WED]: { meals: { dinner: { id: 'own', n: 'Made-up omelette', kcal: 500, p: 30, done: true } } },
    });
    expect(A.logRecipe('dinner', idea(), null, R.code, R.body.meal)).toBe(false);
    expect(loggedFor(R.body.meal)).toEqual([]);
    expect(A.logRecipe('lunch', idea())).toBe(true);
    expect(loggedFor(R.body.meal)).toEqual([]);
  });
});
