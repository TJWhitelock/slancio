// The Recipes list's client (P4, 21 Dec): what the search asks the Worker for, worked out from the plan (the meal's aim
// from the calorie target, or protein with calories off; the salt and saturated-fat caps from the switches; the
// moderate protein share), the filters, and the words each row and state shows. Made-up people and recipes only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type cfg, cfg as cfg_ } from '../../src/app/lib/docs.ts';
import {
  clearedFor,
  cuisineOrder,
  defaultMeal,
  addWord,
  appliedChips,
  appliedLine,
  dietChoices,
  dietLine,
  dietMost,
  dishFilters,
  filterCount,
  ingredientWord,
  footLine,
  keepList,
  keepOther,
  keptOther,
  keptList,
  type ListFilters,
  listSwitches,
  type ListRow,
  listFilters,
  listFrom,
  listTitle,
  listView,
  sameView,
  nextPage,
  noFilters,
  noteRecent,
  parseAnswer,
  pageFilters,
  pageLine,
  pickTiles,
  READY_CHOICES,
  restoreList,
  rowParts,
  searchBody,
  searchRecipes,
  setListFilters,
  setListFrom,
  setPageMeal,
  startChips,
  addCook,
  type Ingredient,
  keptIngredients,
  loadIngredients,
  _resetIngredientsForTest,
  SUGGEST_MAX,
  suggestIngredients,
  cookTyped,
} from '../../src/app/lib/recipes.ts';
import { COOK_WITH_MAX } from '../../src/shared/recipes/cookwith.ts';
import { loadRecipeStatus } from '../../src/app/lib/recipestatus.ts';
import { largestNeedsMore } from '../../src/app/lib/largest.ts';
import { FILTER_WORDS, LIST_WORDS } from '../../src/shared/recipes/words.ts';
import { addD, today } from '../../src/shared/model/dates.ts';
import type { Cuisine } from '../../src/shared/recipes/browse.ts';
import { useDocs } from '../fixtures.ts';

const dinner = (more: Partial<ListFilters> = {}): ListFilters => ({ ...noFilters('dinner'), ...more });
/** A start chip's list with nothing else on. */
const start_ = (meal: 'breakfast' | 'lunch' | 'dinner' | 'snack', k: 'ready30' | 'freezes' | 'fuel'): ListFilters => ({
  ...noFilters(meal),
  ...(k === 'ready30' ? { readyIn: 30 as const } : k === 'freezes' ? { keeps: ['freezes' as const] } : { fuel: true }),
});
const her = (tweak: (c: ReturnType<typeof cfg>) => void = () => {}): void =>
  useDocs({}, (c) => {
    c.settings.track.kcal = true;
    c.settings.kcal = 2000;
    c.settings.protein = 120;
    c.settings.diet = 'vegetarian';
    c.settings.mealPrefs = { ...c.settings.mealPrefs, diet: 'vegetarian', allergens: ['peanuts', 'milk'] };
    tweak(c);
  });

afterEach(() => {
  vi.unstubAllGlobals();
});
/** An answer with every recipe of its page at its largest size (so only the list's narrowing decides). */
const parseAnswerOk = () => {
  const a = parseAnswer({
    rows: [
      { code: 't-x', name: 'A made-up bowl', meal: 'dinner', minutes: 10, kcal: 500, protein: 30, reason: 'up:max' },
    ],
  });
  if (!a) throw new Error('no answer');
  return a;
};

describe('what the search asks for', () => {
  it('your dinner: 35% of the calorie target, salt within its share of 6 g, saturated fat within 10%', () => {
    her();
    expect(searchBody(dinner(), '')).toEqual({
      diet: 'vegetarian',
      allergens: ['milk', 'peanuts'],
      q: '',
      aim: { by: 'kcal', value: 700 },
      caps: { saltCg: 200, satFatDg: 77 },
      lowerSatFat: false,
      filters: { meal: 'dinner' },
    });
  });
  it('the switches: 7% of energy, 5 g of salt, and the moderate share (0.8 g per kg)', () => {
    her((c) => {
      c.settings.foodPrefs = { lowerSatFat: true, lessSalt: true, moderateProtein: true };
      c.settings.calc = { born: 1990, height: 170, weight: 75, day: 'sit', sessions: 0, aim: 'keep' };
    });
    const b = searchBody(dinner(), 'bowl');
    expect(b.caps).toEqual({ saltCg: 175, satFatDg: 54 });
    expect(b.lowerSatFat).toBe(true);
    expect(b.moderate).toBe(true);
    expect(b.moderateDg).toBe(210);
    expect(b.q).toBe('bowl');
  });
  it('Moderate protein: Snack stays (moderate snacks only, from the Worker), and the switch is sent with no share too', () => {
    her((c) => {
      c.settings.foodPrefs = { moderateProtein: true };
      c.settings.calc = { born: 1990, height: 170, weight: 75, day: 'sit', sessions: 0, aim: 'keep' };
    });
    const snack = searchBody(noFilters('snack'), '');
    expect(snack.filters.meal).toBe('snack');
    // 0.8 g per kg of 75 kg, the snack's 10%: 6.0 g.
    expect(snack.moderateDg).toBe(60);
    her((c) => {
      c.settings.foodPrefs = { moderateProtein: true };
      c.settings.protein = 0;
      delete c.settings.calc;
    });
    const none = searchBody(noFilters('snack'), '');
    expect(none).toMatchObject({ moderate: true, filters: { meal: 'snack' } });
    expect(none.moderateDg).toBeUndefined();
    // Switched off: neither.
    her();
    const off = searchBody(dinner(), '');
    expect(off.moderate).toBeUndefined();
    expect(off.moderateDg).toBeUndefined();
  });
  it('calories off: sized by protein, and no saturated-fat cap (lower first instead, nothing dropped)', () => {
    her((c) => {
      c.settings.track.kcal = false;
      c.settings.foodPrefs = { lowerSatFat: true };
    });
    const b = searchBody(dinner(), '');
    expect(b.aim).toEqual({ by: 'protein', value: 42 });
    expect(b.caps.satFatDg).toBeNull();
    expect(b.lowerSatFat).toBe(true);
  });
  it('eating 3 times a day: the 25:30:35 proportions over the day, and no snack', () => {
    her((c) => {
      c.settings.eats = 3;
    });
    expect(searchBody(dinner(), '').aim).toEqual({ by: 'kcal', value: 778 });
    expect(searchBody(noFilters('snack'), '').filters.meal).toBe('breakfast');
  });
  it('the filters, as the Worker takes them', () => {
    her();
    const f = dinner({
      readyIn: 30,
      nutrients: [
        { key: 'protein', atLeast: 30 },
        { key: 'salt', atMost: 1.5 },
      ],
      equipment: 'no-cook',
      keeps: ['freezes', 'packed-lunch'],
    });
    expect(searchBody(f, '').filters).toEqual({
      meal: 'dinner',
      readyIn: 30,
      nutrients: [
        { key: 'protein', atLeast: 30 },
        { key: 'salt', atMost: 1.5 },
      ],
      equipment: 'no-cook',
      keeps: ['freezes', 'packed-lunch'],
    });
    // The meal is not counted (UX review, 23 Dec).
    expect(filterCount(f)).toBe(6);
    expect(filterCount(dinner())).toBe(0);
  });
  it('Diet narrows within the diet in Settings only, and goes once it no longer narrows it', () => {
    her(); // vegetarian
    expect(dietChoices()).toEqual(['vegan']);
    expect(dietChoices('any')).toEqual(['vegetarian', 'vegan']);
    expect(dietChoices('pescatarian')).toEqual(['vegetarian', 'vegan']);
    expect(dietChoices('vegan')).toEqual([]);
    expect(searchBody(dinner({ diet: 'vegan' }), '').filters.diet).toBe('vegan');
    expect(searchBody(dinner({ diet: 'vegetarian' }), '').filters).toEqual({ meal: 'dinner' });
    expect(searchBody(dinner({ diet: 'vegetarian' }), '').diet).toBe('vegetarian');
    expect(filterCount(dinner({ diet: 'vegan' }))).toBe(1);
  });
  it('the switches in Filters start from Settings and change only the search; Clear all puts them back as Settings has them', () => {
    her((c) => {
      c.settings.foodPrefs = { lessSalt: true };
    });
    const before = JSON.stringify(cfg_());
    expect(listSwitches(dinner())).toEqual({ lowerSatFat: false, lessSalt: true, moderateProtein: false });
    // As Settings has them: nothing added here.
    expect(filterCount(dinner())).toBe(0);
    const mine = dinner({ sw: { lessSalt: false, lowerSatFat: true } });
    expect(listSwitches(mine)).toEqual({ lowerSatFat: true, lessSalt: false, moderateProtein: false });
    expect(searchBody(mine, '').lowerSatFat).toBe(true);
    expect(searchBody(mine, '').caps).toEqual(
      searchBody(dinner(), '', { lowerSatFat: true, lessSalt: false, moderateProtein: false }).caps,
    );
    // Each one that differs from Settings is one added here.
    expect(filterCount(mine)).toBe(2);
    // Clear all: back to Settings (the person's own choices), never all off.
    expect(listSwitches(clearedFor(mine))).toEqual({ lowerSatFat: false, lessSalt: true, moderateProtein: false });
    expect(filterCount(clearedFor(mine))).toBe(0);
    // The Recipes page's line says what applies: the list's switches.
    expect(pageLine(mine)).toBe('Vegetarian · no milk · no peanuts · lower saturated fat · sized for your dinner');
    expect(pageLine(dinner())).toBe('Vegetarian · no milk · no peanuts · less salt · sized for your dinner');
    expect(JSON.stringify(cfg_())).toBe(before);
  });
  it('Before training asks for recipes with a pre-training band only once the live import has one, and counts as a filter', async () => {
    her();
    const status = async (j: Record<string, unknown>) => {
      vi.stubGlobal('fetch', async () => Response.json(j));
      await loadRecipeStatus(true);
    };
    await status({ live: true, import_id: 'i', tags: true });
    expect(searchBody(dinner({ fuel: true }), '').filters).toEqual({ meal: 'dinner' });
    expect(filterCount(dinner({ fuel: true }))).toBe(0);
    await status({ live: true, import_id: 'i', tags: true, fuel: true });
    expect(searchBody(dinner({ fuel: true }), '').filters).toEqual({ meal: 'dinner', fuel: true });
    expect(searchBody(dinner(), '').filters).toEqual({ meal: 'dinner' });
    expect(filterCount(dinner({ fuel: true }))).toBe(1);
    expect(clearedFor(dinner({ fuel: true })).fuel).toBe(false);
    await status({ live: true, import_id: 'i' });
  });
  it('Cuisine: the big four first, then the rest by name; each cuisine picked is a filter and goes in the search', () => {
    her();
    expect(
      cuisineOrder(['thai', 'west-african', 'indian', 'american', 'italian', 'british', 'chinese', 'mexican']),
    ).toEqual(['italian', 'chinese', 'british', 'indian', 'american', 'mexican', 'thai', 'west-african']);
    expect(cuisineOrder(['greek', 'central-european'])).toEqual(['central-european', 'greek']);
    expect(searchBody(dinner({ cuisines: ['italian', 'thai'] }), '').filters).toEqual({
      meal: 'dinner',
      cuisines: ['italian', 'thai'],
    });
    expect(searchBody(dinner(), '').filters).toEqual({ meal: 'dinner' });
    expect(filterCount(dinner({ cuisines: ['italian', 'thai'] }))).toBe(2);
    expect(clearedFor(dinner({ cuisines: ['thai'] })).cuisines).toEqual([]);
    // The answer's cuisines: only ones the app knows, each once.
    expect(parseAnswer({ rows: [], cuisines: ['italian', 'martian', 'italian', 3, 'thai'] })?.cuisines).toEqual([
      'italian',
      'thai',
    ]);
    expect(parseAnswer({ rows: [] })?.cuisines).toEqual([]);
  });
  it('the meal to start on follows the time of day, among the meals offered', () => {
    expect(defaultMeal(8, ['breakfast', 'lunch', 'dinner', 'snack'])).toBe('breakfast');
    expect(defaultMeal(12, ['breakfast', 'lunch', 'dinner'])).toBe('lunch');
    expect(defaultMeal(19, ['breakfast', 'lunch', 'dinner'])).toBe('dinner');
  });
  it('at 5 and 6 a day, the snack between meals (eating times, 22 Dec)', () => {
    const all = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
    expect([8, 10, 12, 15, 18, 21].map((h) => defaultMeal(h, all, 5))).toEqual([
      'breakfast',
      'snack',
      'lunch',
      'snack',
      'dinner',
      'dinner',
    ]);
    expect(defaultMeal(21, all, 6)).toBe('snack');
    expect(defaultMeal(15, all, 4)).toBe('dinner');
    expect(defaultMeal(10, ['breakfast', 'lunch', 'dinner'], 5)).toBe('lunch');
  });
});

describe('the answer and its words', () => {
  const row = (r: Partial<ListRow> = {}): ListRow => ({
    code: 't-a',
    pct: 100,
    name: 'Test bowl',
    meal: 'dinner',
    minutes: 25,
    overnight: false,
    kcal: 610,
    protein: 38,
    figure_unknown: false,
    unknown_of: [],
    over_moderate: false,
    reason: 'sized',
    diet: null,
    fuel: null,
    carbs: null,
    cook: null,
    ...r,
  });
  it('anything it doesn’t expect is dropped', () => {
    expect(parseAnswer({ live: true, rows: 'x' })).toBeNull();
    const a = parseAnswer({
      live: true,
      import_id: 'i1',
      matched: 1,
      left_out: { diet: 3, allergens: 1, caps: 0, filters: 2 },
      rows: [{ ...row(), extra: 'kept out' }, { code: 1 }],
    });
    expect(a?.rows).toHaveLength(1);
    expect(a?.rows[0]).toEqual(row());
  });
  it('a pre-training row: its band and its carbohydrate for your portion, "35 g carbs" after protein', () => {
    const a = parseAnswer({
      rows: [
        { ...row(), fuel: 'snack-1-3h', carbs: 35.4 },
        { ...row(), fuel: 'nonsense', carbs: -1 },
      ],
    });
    expect(a?.rows.map((r) => [r.fuel, r.carbs])).toEqual([
      ['snack-1-3h', 35.4],
      [null, null],
    ]);
    const fuel = row({ fuel: 'snack-1-3h', carbs: 35.4, diet: 'vegan' });
    expect(rowParts(fuel, true).map((p) => p.t)).toEqual(['25 min', '610 kcal', '38 g protein', '35 g carbs']);
    expect(rowParts(row({ fuel: 'snack-1-3h', carbs: null }), false)).toEqual([
      { t: '25 min' },
      { t: '38 g protein' },
      { t: 'carbs not known', unknown: true },
    ]);
    // Any other row: no carbs.
    expect(rowParts(row({ carbs: 50 }), true).map((p) => p.t)).toEqual(['25 min', '610 kcal', '38 g protein']);
  });
  it('a row: "25 min · 610 kcal · 38 g protein"; calories off leaves out kcal; a figure not known says so', () => {
    expect(rowParts(row(), true).map((p) => p.t)).toEqual(['25 min', '610 kcal', '38 g protein']);
    expect(rowParts(row(), false).map((p) => p.t)).toEqual(['25 min', '38 g protein']);
    // Whole grams, as the recipe page shows them; no diet word (your diet already applies: the Recipes page, 25 Dec).
    expect(rowParts(row({ protein: 40.2, diet: 'vegan' }), true).map((p) => p.t)).toEqual([
      '25 min',
      '610 kcal',
      '40 g protein',
    ]);
    expect(rowParts(row({ protein: null }), true)).toEqual([
      { t: '25 min' },
      { t: '610 kcal' },
      { t: 'protein not known', unknown: true },
    ]);
    expect(rowParts(row({ figure_unknown: true, unknown_of: ['salt'] }), true).at(-1)).toEqual({
      t: 'salt not known',
      unknown: true,
    });
    expect(rowParts(row({ overnight: true, minutes: 5 }), true)[0]?.t).toBe('5 min plus overnight in the fridge');
  });
  it('diet left most out: more than half of what was looked at', () => {
    const a = (diet: number, allergens: number, matched: number, filters = 0) =>
      parseAnswer({ live: true, import_id: 'i', matched, left_out: { diet, allergens, caps: 0, filters }, rows: [] });
    expect(dietMost(a(38, 3, 3, 6))).toEqual({ out: 41, total: 50, left: 9 });
    expect(dietMost(a(2, 0, 10))).toBeNull();
    expect(dietLine('vegetarian', ['peanuts', 'milk'])).toBe('Vegetarian, no peanuts, no milk.');
    expect(dietLine('any', ['sesame'])).toBe('No sesame.');
    expect(dietLine('vegan', [])).toBe('Vegan.');
  });
});

describe('the Dish row and Show 20 more (24 Dec)', () => {
  const row = (code: string): ListRow =>
    parseAnswer({
      rows: [{ code, name: `A made-up bowl ${code}`, meal: 'dinner', minutes: 10, kcal: 500, protein: 30 }],
    })?.rows[0] as ListRow;
  const answer = (
    n: number,
    matched: number,
    unopenedFirst = false,
    from = 0,
    order: string | null = 'imp-a 2026-12-21',
  ) => ({
    rows: Array.from({ length: n }, (_, i) => row(`c${from + i}`)),
    matched,
    left_out: { diet: 0, allergens: 0, caps: 0, filters: 0 },
    cuisines: [] as Cuisine[],
    families: [],
    unopenedFirst,
    order,
    quick: { ready30: 0, freezes: 0, fuel: 0 },
    facets: { cuisines: {}, readyIn: {}, proteins: null, good: {} },
  });
  it('a dish family picked goes in the search; it is not one of the Filters, and none is picked to start with', () => {
    her();
    expect(noFilters('dinner').family).toBeNull();
    expect(clearedFor(dinner()).family).toBeNull();
    expect(searchBody(dinner({ family: 'curry' }), '').filters).toEqual({ meal: 'dinner', family: 'curry' });
    expect(searchBody(dinner(), '').filters).toEqual({ meal: 'dinner' });
    expect(filterCount(dinner({ family: 'curry' }))).toBe(0);
  });
  it('the answer’s families: known ones only, each once, with a count, biggest first then by name; none from an older import', () => {
    const a = parseAnswer({
      rows: [],
      families: [
        { family: 'pasta', n: 2 },
        { family: 'curry', n: 5 },
        { family: 'martian', n: 3 },
        { family: 'curry', n: 1 },
        { family: 'soup', n: 0 },
        { family: 'stew', n: 2.5 },
        'stir-fry',
        { family: 'eggs', n: 2 },
      ],
      unopened_first: true,
    });
    expect(a?.families).toEqual([
      { family: 'curry', n: 5 },
      { family: 'eggs', n: 2 },
      { family: 'pasta', n: 2 },
    ]);
    expect(a?.unopenedFirst).toBe(true);
    expect(parseAnswer({ rows: [] })?.families).toEqual([]);
    expect(parseAnswer({ rows: [], families: 'curry', unopened_first: 'yes' })).toMatchObject({
      families: [],
      unopenedFirst: false,
    });
  });
  it('the foot: "20 of 318 · Close matches you haven’t opened come first", the count while there are more, the rest only when true', () => {
    expect(footLine(answer(20, 318, true))).toBe('20 of 318 · Close matches you haven’t opened come first');
    expect(footLine(answer(20, 318))).toBe('20 of 318');
    // All shown: the heading already says how many.
    expect(footLine(answer(318, 318))).toBeNull();
    expect(footLine(answer(318, 318, true))).toBe('Close matches you haven’t opened come first');
    expect(footLine(answer(7, 7, true))).toBe('Close matches you haven’t opened come first');
    expect(footLine(answer(7, 7))).toBeNull();
  });
  it('Show more: the next page added to the list, kept with the opened codes the list was asked with', () => {
    const first = { k: 'ok' as const, a: answer(20, 30, true), live: true, seen: ['t-x-01'] };
    const next = nextPage(first, answer(10, 30, false, 20));
    expect(next?.a.rows.map((r) => r.code)).toEqual(Array.from({ length: 30 }, (_, i) => `c${i}`));
    expect(next?.seen).toEqual(['t-x-01']);
    expect(next?.a.matched).toBe(30);
    // What the first page said about the order stays.
    expect(next?.a.unopenedFirst).toBe(true);
    expect(first.a.rows).toHaveLength(20);
  });
  it('a page from another order (a new import, a new week, a recipe already shown, another count) is not added: the list starts again', () => {
    const first = { k: 'ok' as const, a: answer(20, 30), live: true, seen: [] };
    // The same count, re-imported: another import id.
    expect(nextPage(first, answer(10, 30, false, 20, 'imp-b 2026-12-21'))).toBeNull();
    // Monday in London: another week.
    expect(nextPage(first, answer(10, 30, false, 20, 'imp-a 2026-12-28'))).toBeNull();
    // An older Worker sends no order: a recipe already shown, or another count, gives it away.
    const old = { ...first, a: answer(20, 30, false, 0, null) };
    expect(nextPage(old, answer(10, 30, false, 18, null))).toBeNull();
    expect(nextPage(old, answer(10, 31, false, 20, null))).toBeNull();
    expect(nextPage(old, answer(10, 30, false, 20, null))?.a.rows).toHaveLength(30);
  });
  it('the answer’s order: a short string, or none', () => {
    expect(parseAnswer({ rows: [], order: 'imp-a 2026-12-21' })?.order).toBe('imp-a 2026-12-21');
    expect(parseAnswer({ rows: [] })?.order).toBeNull();
    expect(parseAnswer({ rows: [], order: 3 })?.order).toBeNull();
    expect(parseAnswer({ rows: [], order: 'x'.repeat(200) })?.order).toBeNull();
  });
});

describe('the list kept for Back', () => {
  it('is the last list found, for the same question only, for 15 minutes; a problem is never kept', () => {
    const ok = {
      k: 'ok' as const,
      a: {
        rows: [],
        matched: 0,
        left_out: { diet: 0, allergens: 0, caps: 0, filters: 0 },
        cuisines: [],
        families: [],
        unopenedFirst: false,
        order: null,
        quick: { ready30: 0, freezes: 0, fuel: 0 },
        facets: { cuisines: {}, readyIn: {}, proteins: null, good: {} },
      },
      live: true,
      seen: [],
    };
    keepList('a', ok, 1000);
    expect(keptList('a', 1000)).toBe(ok);
    expect(keptList('b', 1000)).toBeNull();
    expect(keptList('a', 1000 + 15 * 60_000 - 1)).toBe(ok);
    expect(keptList('a', 1000 + 15 * 60_000)).toBeNull();
    keepList('a', { k: 'offline' }, 2000);
    expect(keptList('a', 2000)).toBe(ok);
  });
  it('keeps the last few lists (the Recipes page, a list and a search, 25 Dec), each by its own question', () => {
    const ok = (n: number) => ({
      k: 'ok' as const,
      a: {
        rows: [],
        matched: n,
        left_out: { diet: 0, allergens: 0, caps: 0, filters: 0 },
        cuisines: [],
        families: [],
        unopenedFirst: false,
        order: null,
        quick: { ready30: 0, freezes: 0, fuel: 0 },
        facets: { cuisines: {}, readyIn: {}, proteins: null, good: {} },
      },
      live: true,
      seen: [],
    });
    const pick = ok(1),
      list = ok(2),
      found = ok(3);
    keepList('pick', pick, 1000);
    keepList('list', list, 1000);
    keepList('found', found, 1000);
    expect(keptList('pick', 1000)).toBe(pick);
    expect(keptList('list', 1000)).toBe(list);
    expect(keptList('found', 1000)).toBe(found);
    // The same question again replaces its own list only.
    const again = ok(4);
    keepList('list', again, 1000);
    expect(keptList('list', 1000)).toBe(again);
    expect(keptList('pick', 1000)).toBe(pick);
    // Four at most: the oldest goes.
    for (const k of ['w', 'x', 'y']) keepList(k, ok(5), 1000);
    expect(keptList('pick', 1000)).toBeNull();
    expect(keptList('y', 1000)?.k).toBe('ok');
  });
  it('the Recipes page’s own lists are kept apart: any number of other lists never push them out', () => {
    const ok = (n: number) => ({
      k: 'ok' as const,
      a: { ...(parseAnswer({ rows: [] }) as NonNullable<ReturnType<typeof parseAnswer>>), matched: n },
      live: true,
      seen: [],
    });
    const page = ok(64);
    keepList('page-dinner', page, 1000, true);
    for (let i = 0; i < 20; i++) keepList(`chip-${i}`, ok(i), 1000);
    expect(keptList('page-dinner', 1000)).toBe(page);
    expect(keptList('chip-19', 1000)?.k).toBe('ok');
    // The same question kept by a list again stays the page's.
    keepList('page-dinner', ok(65), 1000);
    for (let i = 20; i < 40; i++) keepList(`chip-${i}`, ok(i), 1000);
    const kept = keptList('page-dinner', 1000);
    expect(kept?.k === 'ok' ? kept.a.matched : null).toBe(65);
  });
  it('the search’s other meals: kept only when every meal answered, for 15 minutes', () => {
    keepOther('w', [], false, 1000);
    expect(keptOther('w', 1000)).toBeNull();
    keepOther('w', [], true, 1000);
    expect(keptOther('w', 1000)).toEqual([]);
    expect(keptOther('v', 1000)).toBeNull();
    expect(keptOther('w', 1000 + 15 * 60_000)).toBeNull();
  });
});

describe('the Recipes page: pick first, then the list; search behind the magnifier (25 Dec)', () => {
  it('tiles: All with how many, then each dish family with 3 or more, biggest first; the rest in Something different', () => {
    const fams = [
      { family: 'curry' as const, n: 14 },
      { family: 'pasta' as const, n: 12 },
      { family: 'stew' as const, n: 3 },
      { family: 'soup' as const, n: 2 },
      { family: 'pie' as const, n: 1 },
    ];
    expect(pickTiles(fams, 33)).toEqual({
      all: 33,
      tiles: [
        { family: 'curry', n: 14 },
        { family: 'pasta', n: 12 },
        { family: 'stew', n: 3 },
      ],
      other: { families: ['soup', 'pie'], n: 3 },
    });
    // Nothing to fold: no Something different.
    expect(pickTiles(fams.slice(0, 3), 29).other).toBeNull();
    // Every family small: All alone (Something different would be the same list).
    expect(pickTiles(fams.slice(3), 3)).toEqual({ all: 3, tiles: [], other: null });
    // An import with no families: All alone.
    expect(pickTiles([], 7)).toEqual({ all: 7, tiles: [], other: null });
  });
  it('a tile’s list: its family, or the families folded, in the search; never one of the Filters', () => {
    her();
    expect(noFilters('dinner').families).toEqual([]);
    expect(searchBody(dinner({ families: ['soup', 'pie'] }), '').filters).toEqual({
      meal: 'dinner',
      families: ['soup', 'pie'],
    });
    expect(filterCount(dinner({ families: ['soup', 'pie'] }))).toBe(0);
  });
  it('Or start from: 30 min or less, Freezes and Before training, only those with a recipe; each opens its list', async () => {
    her();
    const status = async (j: Record<string, unknown>) => {
      vi.stubGlobal('fetch', async () => Response.json(j));
      await loadRecipeStatus(true);
    };
    await status({ live: true, import_id: 'i', fuel: true });
    expect(startChips({ ready30: 9, freezes: 0, fuel: 2 }).map((c) => [c.key, c.text])).toEqual([
      ['ready30', '30 min or less'],
      ['fuel', 'Before training'],
    ]);
    setListFrom(noFilters('lunch'), null);
    expect(dishFilters('lunch', {}, 'ready30')).toEqual({ ...noFilters('lunch'), readyIn: 30 });
    expect(dishFilters('lunch', {}, 'freezes')).toEqual({ ...noFilters('lunch'), keeps: ['freezes'] });
    expect(dishFilters('lunch', {}, 'fuel')).toEqual({ ...noFilters('lunch'), fuel: true });
    // A stricter time already on stays: 30 min or less never widens 15.
    setListFrom({ ...noFilters('lunch'), readyIn: 15 }, null);
    expect(dishFilters('lunch', {}, 'ready30').readyIn).toBe(15);
    // No pre-training recipe live: no Before training, whatever the count.
    await status({ live: true, import_id: 'i' });
    expect(startChips({ ready30: 0, freezes: 4, fuel: 2 }).map((c) => c.key)).toEqual(['freezes']);
    // The answer's counts: whole numbers, else 0.
    expect(parseAnswer({ rows: [], quick: { ready30: 3, freezes: -1, fuel: 'x' } })?.quick).toEqual({
      ready30: 3,
      freezes: 0,
      fuel: 0,
    });
    expect(parseAnswer({ rows: [] })?.quick).toEqual({ ready30: 0, freezes: 0, fuel: 0 });
  });
  it('the list’s title: the dish, Something different, the start chip while it is on, else All dinners', () => {
    expect(listTitle(dinner())).toBe('All dinners');
    expect(listTitle(noFilters('lunch'))).toBe('All lunches');
    expect(listTitle(noFilters('breakfast'))).toBe('All breakfasts');
    expect(listTitle(noFilters('snack'))).toBe('All snacks');
    expect(listTitle(dinner({ family: 'curry' }))).toBe('Curry and dal');
    expect(listTitle(dinner({ families: ['soup'] }))).toBe('Something different');
    expect(listTitle(start_('dinner', 'freezes'), 'freezes')).toBe('Freezes');
    // The start chip taken off on the list: no longer its name.
    expect(listTitle({ ...start_('dinner', 'freezes'), keeps: [] }, 'freezes')).toBe('All dinners');
    expect(listTitle(start_('dinner', 'ready30'), 'ready30')).toBe('30 min or less');
  });
  it('Filters › Clear keeps the list’s dish: its family, or Something different’s families, and the meal', () => {
    const f = dinner({ families: ['soup', 'pie'], readyIn: 30, cuisines: ['thai'] });
    expect(clearedFor(f)).toEqual({ ...noFilters('dinner'), families: ['soup', 'pie'] });
    expect(clearedFor(dinner({ family: 'curry', fuel: true }))).toEqual({
      ...noFilters('dinner'),
      family: 'curry',
    });
  });
  it('a list’s meal and dish, for its address: a tile’s, Something different’s or a start chip’s, and back again', () => {
    expect(listView(noFilters('lunch'), null)).toEqual({ meal: 'lunch', family: null, families: [], start: null });
    expect(listView({ ...noFilters('lunch'), family: 'curry', readyIn: 30 }, null)).toEqual({
      meal: 'lunch',
      family: 'curry',
      families: [],
      start: null,
    });
    const start = listView(start_('dinner', 'freezes'), 'freezes');
    expect(start).toEqual({ meal: 'dinner', family: null, families: [], start: 'freezes' });
    // The same list whatever filters are on now (the start chip taken off stays its list).
    expect(sameView(listView({ ...start_('dinner', 'freezes'), keeps: [] }, 'freezes'), start)).toBe(true);
    expect(sameView(listView(noFilters('dinner'), null), start)).toBe(false);
    expect(
      sameView(
        { meal: 'dinner', family: null, families: ['soup'], start: null },
        { meal: 'dinner', family: null, families: ['pie'], start: null },
      ),
    ).toBe(false);
  });
  it('a list’s address is put back once per address: quick chips tapped after it stay, whatever meals are offered', () => {
    her();
    const curry = { meal: 'dinner' as const, family: 'curry' as const, families: [], start: null };
    setListFrom(noFilters('lunch'), null);
    // A reload on the curry list's address: put back.
    restoreList(curry);
    expect(listFilters()).toEqual({ ...noFilters('dinner'), family: 'curry' });
    // A quick chip on it, then the next draw with the same address: the chip stays.
    setListFilters({ ...listFilters(), readyIn: 30 });
    restoreList(curry);
    expect(listFilters().readyIn).toBe(30);
    // A list opened in the app names its own address: nothing to put back.
    setListFrom(start_('lunch', 'freezes'), 'freezes');
    setListFilters({ ...listFilters(), keeps: [] });
    restoreList({ meal: 'lunch', family: null, families: [], start: 'freezes' });
    expect(listFilters().keeps).toEqual([]);
    expect(listFrom()).toBe('freezes');
    // Another address (Forward to another list): that one.
    restoreList(curry);
    expect(listFilters()).toEqual({ ...noFilters('dinner'), family: 'curry' }); // Another meal picked on the Recipes page, then Forward to the curry list's address: put back again.
    // Filters stay with it (Filters, 25 Dec: they carry over between meals, dishes and the search).
    setListFilters({ ...listFilters(), readyIn: 30 });
    setPageMeal('lunch');
    expect(listFilters()).toEqual({ ...noFilters('lunch'), readyIn: 30 });
    restoreList(curry);
    expect(listFilters()).toEqual({ ...noFilters('dinner'), family: 'curry', readyIn: 30 });
  });
  it('Forward to a dish’s list after the Recipes page changed the filters: that dish, with the filters as they are now', () => {
    her();
    const curry = { meal: 'dinner' as const, family: 'curry' as const, families: [], start: null };
    setListFrom(noFilters('dinner'), null);
    setListFrom(dishFilters('dinner', { family: 'curry' }, null), null);
    // Back on the page: a filter added there (its chips and sheet work on the page's filters: no dish).
    setListFilters({ ...pageFilters(), cuisines: ['indian'] });
    restoreList(curry);
    expect(listFilters()).toEqual({ ...noFilters('dinner'), family: 'curry', cuisines: ['indian'] });
    // A change on the list itself keeps its address as the one put back.
    setListFilters({ ...listFilters(), readyIn: 20 });
    restoreList(curry);
    expect(listFilters().readyIn).toBe(20);
  });
  it('a list’s address for a meal not offered now (snack, eating 3 times a day): put back once, then left alone', () => {
    her((c) => {
      c.settings.eats = 3;
    });
    const snack = { meal: 'snack' as const, family: null, families: [], start: null };
    setListFrom(noFilters('dinner'), null);
    restoreList(snack);
    // The first meal offered stands in for it (listFilters), and a chip tapped stays.
    expect(listFilters().meal).toBe('breakfast');
    setListFilters({ ...listFilters(), readyIn: 30 });
    restoreList(snack);
    restoreList(snack);
    expect(listFilters().readyIn).toBe(30);
    // A start chip's list there: its chip taken off stays off (the meal standing in is not another list).
    const quick = { meal: 'snack' as const, family: null, families: [], start: 'ready30' as const };
    restoreList(quick);
    expect(listFilters().readyIn).toBe(30);
    setListFilters({ ...listFilters(), readyIn: null });
    restoreList(quick);
    expect(listFilters().readyIn).toBeNull();
    setListFilters(clearedFor(listFilters()));
    restoreList(quick);
    expect(listFilters().readyIn).toBeNull();
  });
  it('what already applies, from your settings: "Vegetarian · no peanuts · no milk · sized for your dinner"', () => {
    expect(appliedLine('vegetarian', ['peanuts', 'milk'], [], {}, 'dinner', false)).toBe(
      'Vegetarian · no peanuts · no milk · sized for your dinner',
    );
    expect(appliedLine('any', ['nuts'], ['pork'], { lessSalt: true }, 'lunch', false)).toBe(
      'No tree nuts · no pork · less salt · sized for your lunch',
    );
    expect(appliedLine('any', [], [], {}, 'snack', false)).toBe('Sized for your snack');
    // No aim (calories and protein off): as written.
    expect(appliedLine('vegan', [], [], {}, 'dinner', true)).toBe('Vegan · one portion, as written');
  });
});

describe('Filters: removable chips, one sheet to add them, a live count (25 Dec)', () => {
  it('main proteins, leave out words, Cook with and the sort go in the search; Cook with is one filter however many', () => {
    her();
    expect(noFilters('dinner')).toMatchObject({ proteins: [], cookWith: [], avoid: [], sort: 'fit' });
    expect('must' in noFilters('dinner')).toBe(false);
    const f = dinner({
      proteins: ['chicken', 'lentils'],
      cookWith: ['chickpeas', 'baby spinach'],
      avoid: ['mushroom', 'olives'],
      sort: 'quick',
    });
    expect(searchBody(f, '').filters).toEqual({
      meal: 'dinner',
      proteins: ['chicken', 'lentils'],
      avoid: ['mushroom', 'olives'],
      cookWith: ['chickpeas', 'baby spinach'],
      sort: 'quick',
    });
    // Best fit is the order as ranked: not sent, not a filter.
    expect(searchBody(dinner({ sort: 'fit' }), '').filters).toEqual({ meal: 'dinner' });
    expect(filterCount(f)).toBe(5);
    expect(filterCount(dinner({ sort: 'protein' }))).toBe(0);
    // Clear all: every one of them off, the dish kept.
    expect(clearedFor({ ...f, family: 'curry' })).toEqual({ ...noFilters('dinner'), family: 'curry' });
  });
  it('Ready in: 15, 20, 30, 45 or 60 minutes or less, as the Worker takes them', () => {
    expect(READY_CHOICES).toEqual([15, 20, 30, 45, 60]);
  });
  it('an ingredient word: trimmed, lower case, 30 characters at most; five each, each once', () => {
    expect(ingredientWord('  Sweet   Potato ')).toBe('sweet potato');
    expect(ingredientWord('')).toBeNull();
    expect(ingredientWord('   ')).toBeNull();
    expect(ingredientWord('x'.repeat(31))).toBeNull();
    expect(ingredientWord('x'.repeat(30))).toBe('x'.repeat(30));
    expect(ingredientWord('a\u0001b')).toBeNull();
    expect(addWord(['onion'], 'Onion')).toEqual(['onion']);
    expect(addWord(['onion'], 'mushroom')).toEqual(['onion', 'mushroom']);
    expect(addWord(['a', 'b', 'c', 'd', 'e'], 'f')).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(addWord([], '  ')).toEqual([]);
  });
  it('the answer’s counts per option: known keys and whole numbers only; none from an older Worker', () => {
    const a = parseAnswer({
      rows: [],
      facets: {
        cuisines: { indian: 9, thai: 0, martian: 3, italian: -1 },
        readyIn: { '15': 2, '20': 5, '30': 8, '60': 11, any: 12, '25': 4 },
        proteins: { lentils: 4, chicken: 'x' },
        good: { freezes: 5, 'no-cook': 0, budget: 3 },
      },
    });
    expect(a?.facets).toEqual({
      cuisines: { indian: 9, thai: 0 },
      readyIn: { '15': 2, '20': 5, '30': 8, '60': 11, any: 12 },
      proteins: { lentils: 4 },
      good: { freezes: 5, 'no-cook': 0 },
    });
    expect(parseAnswer({ rows: [] })?.facets).toEqual({ cuisines: {}, readyIn: {}, proteins: null, good: {} });
    expect(parseAnswer({ rows: [], facets: { cuisines: {} } })?.facets.proteins).toBeNull();
  });
  it('the chips over the list: each filter on, with the words it shows; × takes off that one only', () => {
    her();
    const f = dinner({
      cuisines: ['indian', 'thai'],
      readyIn: 30,
      proteins: ['lentils'],
      keeps: ['freezes', 'packed-lunch'],
      equipment: 'no-cook',
      diet: 'vegan',
      cookWith: ['chickpeas', 'baby spinach', 'basmati rice'],
      avoid: ['mushroom'],
      nutrients: [{ key: 'protein', atLeast: 30 }],
    });
    const all = appliedChips(f, false);
    expect(all.map((c) => c.text)).toEqual([
      'Cook with: chickpeas, baby spinach +1',
      'Indian',
      'Thai',
      '30 min or less',
      'Lentils and split peas',
      'Freezes',
      'Packed lunch',
      'No-cook',
      'Vegan',
      'Protein at least 30 g',
      'No mushroom',
    ]);
    // One chip for Cook with, whatever how many: its × takes them all off.
    expect(all[0]?.off).toEqual({ ...f, cookWith: [] });
    expect(appliedChips(dinner({ cookWith: ['chickpeas'] }), true).map((c) => c.text)).toEqual([
      'Cook with: chickpeas',
    ]);
    expect(appliedChips(dinner({ cookWith: ['chickpeas', 'eggs'] }), true).map((c) => c.text)).toEqual([
      'Cook with: chickpeas, eggs',
    ]);
    expect(all.find((c) => c.text === 'No mushroom')?.avoid).toBe(true);
    expect(all.find((c) => c.text === 'Thai')?.off).toEqual({ ...f, cuisines: ['indian'] });
    expect(all.find((c) => c.text === 'No mushroom')?.off).toEqual({ ...f, avoid: [] });
    expect(all.find((c) => c.text === '30 min or less')?.off).toEqual({ ...f, readyIn: null });
    // On the list, the quick chips show 30 min or less, Freezes and Before training themselves.
    expect(appliedChips(f, true).map((c) => c.text)).not.toContain('30 min or less');
    expect(appliedChips(f, true).map((c) => c.text)).not.toContain('Freezes');
    expect(appliedChips(dinner({ readyIn: 15 }), true).map((c) => c.text)).toEqual(['15 min or less']);
    expect(appliedChips(dinner(), false)).toEqual([]);
    // A switch is a chip only when the list turned it on; one Settings has on is the person's own (the page line says it).
    her((c) => {
      c.settings.foodPrefs = { lessSalt: true };
    });
    expect(appliedChips(dinner(), false)).toEqual([]);
    expect(appliedChips(dinner({ sw: { lowerSatFat: true } }), false).map((c) => c.text)).toEqual([
      'Lower saturated fat',
    ]);
    expect(appliedChips(dinner({ sw: { lowerSatFat: true } }), false)[0]?.off).toEqual(dinner({ sw: {} }));
    // One Settings has on, turned off for the list: said, and its × turns it back on.
    const off = appliedChips(dinner({ sw: { lessSalt: false } }), false);
    expect(off.map((c) => c.text)).toEqual(['Less salt off']);
    expect(off[0]?.off).toEqual(dinner({ sw: {} }));
  });
  it('filters carry over: to a dish’s list, a start chip’s, another meal, and the Recipes page and search ask with them', () => {
    her();
    setListFrom(dinner({ cuisines: ['indian'], avoid: ['olives'], family: 'curry' }), null);
    // Another dish: the dish changes, the filters stay.
    expect(dishFilters('dinner', { family: 'pasta' }, null)).toEqual(
      dinner({ cuisines: ['indian'], avoid: ['olives'], family: 'pasta' }),
    );
    expect(dishFilters('dinner', { families: ['soup', 'pie'] }, null)).toEqual(
      dinner({ cuisines: ['indian'], avoid: ['olives'], families: ['soup', 'pie'] }),
    );
    // A start chip adds its own.
    expect(dishFilters('dinner', {}, 'freezes')).toEqual(
      dinner({ cuisines: ['indian'], avoid: ['olives'], keeps: ['freezes'] }),
    );
    // Another meal on the Recipes page: no dish, the filters kept.
    setPageMeal('lunch');
    expect(listFilters()).toEqual({ ...noFilters('lunch'), cuisines: ['indian'], avoid: ['olives'] });
    // The Recipes page asks with them, without the dish.
    expect(pageFilters()).toEqual({ ...noFilters('lunch'), cuisines: ['indian'], avoid: ['olives'] });
    setListFrom(dinner({ readyIn: 20, family: 'curry' }), null);
    expect(pageFilters()).toEqual(dinner({ readyIn: 20 }));
    expect(pageFilters('snack')).toEqual({ ...noFilters('snack'), readyIn: 20 });
  });
  it('the line over the list and the sheet’s button: the order, and the meal’s word for one or more', () => {
    expect(LIST_WORDS.bestFit(14, 'dinner')).toBe('14 dinners · best fit first');
    expect(LIST_WORDS.bestFit(14, 'dinner', 'quick')).toBe('14 dinners · quickest first');
    expect(LIST_WORDS.bestFit(1, 'lunch', 'protein')).toBe('1 lunch · most protein first');
    expect(LIST_WORDS.bestFit(5, 'dinner', 'mine')).toBe('5 dinners · most of yours first');
    expect(LIST_WORDS.showN(8, 'dinner')).toBe('Show 8 dinners');
    expect(LIST_WORDS.showN(1, 'breakfast')).toBe('Show 1 breakfast');
    expect(LIST_WORDS.showN(0, 'snack')).toBe('Show 0 snacks');
    // Before a count comes (or when it can't): the meal's word only.
    expect(LIST_WORDS.showAll('dinner')).toBe('Show dinners');
    expect(LIST_WORDS.showAll('lunch')).toBe('Show lunches');
  });
  it('Another snack learns nothing from a list narrowed by a protein, a word or another order', () => {
    her();
    for (const f of [
      dinner({ proteins: ['beef'] }),
      dinner({ cookWith: ['basmati rice'] }),
      dinner({ avoid: ['olives'] }),
      dinner({ sort: 'quick' }),
    ])
      expect(largestNeedsMore(searchBody(f, ''), { ...parseAnswerOk(), matched: 45 })).toBe(false);
    // The plain list does.
    expect(largestNeedsMore(searchBody(dinner(), ''), { ...parseAnswerOk(), matched: 45 })).toBe(true);
  });
});

describe('Cook with: what you have now, from the kitchen’s shop names (25 Dec)', () => {
  const LIST: Ingredient[] = [
    { shop: 'baby spinach', aisle: 'veg' },
    { shop: 'basmati rice', aisle: 'cupboard' },
    { shop: 'brown basmati rice', aisle: 'cupboard' },
    { shop: 'pouch rice', aisle: 'cupboard' },
    { shop: 'rice noodles', aisle: 'cupboard' },
    { shop: 'tinned chickpeas', aisle: 'cupboard' },
    { shop: 'Dijon mustard', aisle: 'cupboard' },
    { shop: 'spring onions (salad onions)', aisle: 'veg' },
    { shop: 'liquorice', aisle: 'cupboard' },
  ];
  it('typing offers the names with it in them: starting with it first, then a word starting with it, then the rest', () => {
    expect(suggestIngredients(LIST, 'rice', []).map((x) => x.shop)).toEqual([
      'rice noodles',
      'basmati rice',
      'brown basmati rice',
      'pouch rice',
      'liquorice',
    ]);
    expect(suggestIngredients(LIST, '  SPIN ', []).map((x) => x.shop)).toEqual(['baby spinach']);
    expect(suggestIngredients(LIST, 'dijon', []).map((x) => x.shop)).toEqual(['Dijon mustard']);
    expect(suggestIngredients(LIST, 'salad', []).map((x) => x.shop)).toEqual(['spring onions (salad onions)']);
    // A word inside brackets starts a word too: ahead of the same letters inside a word.
    expect(
      suggestIngredients([{ shop: 'presalad mix', aisle: 'veg' }, ...LIST], 'salad', []).map((x) => x.shop),
    ).toEqual(['spring onions (salad onions)', 'presalad mix']);
    // Every word typed, in any order: the phrase first, then each word at the start of one of theirs.
    expect(suggestIngredients(LIST, 'basmati  rice', []).map((x) => x.shop)).toEqual([
      'basmati rice',
      'brown basmati rice',
    ]);
    expect(suggestIngredients(LIST, 'rice basmati', []).map((x) => x.shop)).toEqual([
      'basmati rice',
      'brown basmati rice',
    ]);
    // Picked already (any case): not offered again. Nothing typed, or nothing with it: nothing offered.
    expect(suggestIngredients(LIST, 'rice', ['Basmati Rice', 'pouch rice']).map((x) => x.shop)).toEqual([
      'rice noodles',
      'brown basmati rice',
      'liquorice',
    ]);
    expect(suggestIngredients(LIST, '', [])).toEqual([]);
    expect(suggestIngredients(LIST, 'quinoa', [])).toEqual([]);
    // Characters that mean something in a pattern are just letters.
    expect(suggestIngredients(LIST, '(', []).map((x) => x.shop)).toEqual(['spring onions (salad onions)']);
    expect(suggestIngredients(LIST, '.*', [])).toEqual([]);
  });
  /** Names as a kitchen might have them (plain grocery words): for the spellings, the basics and more than 8. */
  const SHOP: Ingredient[] = [
    'chilli powder',
    'extra-lean beef mince (5% fat or less)',
    'fresh beansprouts',
    'fresh red chillies',
    'frozen broad beans',
    'green beans',
    'green peppers',
    'red peppers',
    'mini sweet peppers',
    'Greek-style plain yogurt',
    'half-fat crème fraîche',
    'houmous',
    'lamb mince',
    'raw king prawns, no added salt',
    'reduced-sugar baked beans',
    'sesame oil',
    'tinned black-eyed beans',
    'tinned butter beans',
    'tinned cannellini beans',
    'tinned chickpeas',
    'tinned haricot beans',
    'tinned red kidney beans',
    'tinned sardines in olive oil',
    'tomato puree',
    'turkey breast mince',
    'watercress',
    'eggs',
  ].map((shop) => ({ shop, aisle: 'cupboard' }));
  const offer = (typed: string, picked: string[] = []) => suggestIngredients(SHOP, typed, picked).map((x) => x.shop);
  it.each([
    ['yoghurt', ['Greek-style plain yogurt']],
    ['hummus', ['houmous']],
    ['chick peas', ['tinned chickpeas']],
    ['creme fraiche', ['half-fat crème fraîche']],
    ['CRÈME FRAÎCHE', ['half-fat crème fraîche']],
    ['chili', ['chilli powder', 'fresh red chillies']],
    ['minced beef', ['extra-lean beef mince (5% fat or less)']],
    ['minced lamb', ['lamb mince']],
    ['turkey mince', ['turkey breast mince']],
    ['tomato paste', ['tomato puree']],
    ['shrimp', ['raw king prawns, no added salt']],
    ['garbanzo', ['tinned chickpeas']],
    ['capsicum', ['green peppers', 'red peppers', 'mini sweet peppers']],
    ['red bell pepper', ['red peppers']],
  ])('another spelling finds the kitchen’s name: %s', (typed, want) => {
    expect(offer(typed)).toEqual(want);
  });
  it('more than 8: the first 8 and how many more; the tinned beans found by "tinned beans"', () => {
    const beans = cookTyped(SHOP, 'beans', []);
    expect(beans.shown).toHaveLength(SUGGEST_MAX);
    expect(SUGGEST_MAX).toBe(8);
    expect(beans.more).toBe(1);
    expect(cookTyped(SHOP, 'tinned beans', []).shown.map((x) => x.shop)).toEqual([
      'tinned black-eyed beans',
      'tinned butter beans',
      'tinned cannellini beans',
      'tinned haricot beans',
      'tinned red kidney beans',
    ]);
    expect(cookTyped(SHOP, 'tinned beans', []).more).toBe(0);
  });
  it('a basic typed: said to be counted as in, and Enter picks nothing, whatever has its words', () => {
    const olive = cookTyped(SHOP, 'olive oil', []);
    expect(olive.basics).toEqual(['olive oil']);
    expect(olive.shown.map((x) => x.shop)).toEqual(['tinned sardines in olive oil']);
    expect(olive.enter).toBeNull();
    expect(olive.nothing).toBeNull();
    expect(cookTyped(SHOP, 'oil', []).basics).toEqual(['rapeseed oil', 'olive oil']);
    expect(cookTyped(SHOP, 'oil', []).enter).toBeNull();
    expect(cookTyped(SHOP, 'salt', []).enter).toBeNull();
    expect(cookTyped(SHOP, 'water', []).enter).toBeNull();
    expect(cookTyped(SHOP, 'pepper', []).basics).toEqual(['ground black pepper']);
    expect(cookTyped(SHOP, 'pepper', []).nothing).toBeNull();
  });
  it('Enter picks only a name typed in full (after folding and other spellings), or the one name left', () => {
    expect(cookTyped(SHOP, 'eggs', []).enter).toBe('eggs');
    expect(cookTyped(SHOP, 'EGGS ', []).enter).toBe('eggs');
    expect(cookTyped(SHOP, 'hummus', []).enter).toBe('houmous');
    expect(cookTyped(SHOP, 'lamb mince', []).enter).toBe('lamb mince');
    // The one name left, wherever the words are in it.
    expect(cookTyped(SHOP, 'tinned chick', []).enter).toBe('tinned chickpeas');
    expect(cookTyped(SHOP, 'chickpeas', []).enter).toBe('tinned chickpeas');
    // More than one, none typed in full: nothing (the suggestions stay for a tap). Real names: "rice" would add rice
    // flour, "corn" cornflakes, "chili" chilli powder.
    const real: Ingredient[] = [
      'rice flour',
      'risotto rice',
      'cornflakes',
      'cornflour',
      'tinned sweetcorn',
      'chilli powder',
      'chilli sauce',
      'fresh red chillies',
    ].map((shop) => ({ shop, aisle: 'cupboard' }));
    for (const t of ['rice', 'corn', 'chili', 'chilli']) expect(cookTyped(real, t, []).enter, t).toBeNull();
    expect(cookTyped(real, 'chilli sauce', []).enter).toBe('chilli sauce');
    expect(cookTyped(real, 'chili sauce', []).enter).toBe('chilli sauce');
    expect(cookTyped(SHOP, 'quinoa', []).enter).toBeNull();
    // A name typed in full that is also in a longer one: the one typed.
    expect(
      cookTyped(
        [
          { shop: 'tinned butter beans in water', aisle: 'cupboard' },
          { shop: 'tinned butter beans', aisle: 'cupboard' },
        ],
        'tinned butter beans',
        [],
      ).enter,
    ).toBe('tinned butter beans');
  });
  it('nothing offered: "Already picked" for one already picked, else no such ingredient', () => {
    expect(cookTyped(SHOP, 'houmous', ['houmous']).nothing).toBe('picked');
    expect(cookTyped(SHOP, 'hummus', ['houmous']).nothing).toBe('picked');
    expect(cookTyped(SHOP, 'egg', ['eggs']).nothing).toBe('picked');
    expect(cookTyped(SHOP, 'quinoa', ['eggs']).nothing).toBe('none');
    expect(cookTyped(SHOP, '', []).nothing).toBeNull();
    expect(cookTyped(SHOP, 'eggs', []).nothing).toBeNull();
  });
  it('picked: each once whatever its case, at most 10', () => {
    expect(addCook(['chickpeas'], 'Chickpeas')).toEqual(['chickpeas']);
    expect(addCook(['chickpeas'], 'eggs')).toEqual(['chickpeas', 'eggs']);
    const ten = Array.from({ length: COOK_WITH_MAX }, (_, i) => `food ${i}`);
    expect(addCook(ten, 'one more')).toEqual(ten);
    expect(COOK_WITH_MAX).toBe(10);
  });
  it('the shop names are asked for once this visit for the diet, allergies and ticks now (again after a failure or a change), in a POST body', async () => {
    her((c) => {
      c.settings.foodLeaveOut = ['pork'];
    });
    _resetIngredientsForTest();
    let n = 0,
      mode: 'down' | 'ok' = 'down';
    const seen: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      n++;
      seen.push({ url, init });
      if (mode === 'down') throw new TypeError('offline');
      return Response.json({
        import_id: 'i1',
        ingredients: [
          { shop: 'basmati rice', aisle: 'cupboard' },
          { shop: 'salt', aisle: 'cupboard' },
          { shop: 'Olive oil', aisle: 'cupboard' },
          { shop: '', aisle: 'veg' },
          { shop: 'x'.repeat(121), aisle: 'veg' },
          { shop: 3, aisle: 'veg' },
          { shop: 'eggs' },
          { shop: 'chicken thighs', aisle: 'meat', out: 'diet' },
          { shop: 'peanut butter', aisle: 'cupboard', out: 'allergies' },
          { shop: 'pork mince', aisle: 'meat', out: 'leaveOut' },
          { shop: 'tofu', aisle: 'chilled', out: 'martian' },
        ],
      });
    });
    expect(await loadIngredients()).toBeNull();
    expect(keptIngredients()).toBeNull();
    mode = 'ok';
    const [a, b] = await Promise.all([loadIngredients(), loadIngredients()]);
    expect(a).toEqual([
      { shop: 'basmati rice', aisle: 'cupboard' },
      { shop: 'eggs', aisle: '' },
      { shop: 'chicken thighs', aisle: 'meat', out: 'diet' },
      { shop: 'peanut butter', aisle: 'cupboard', out: 'allergies' },
      { shop: 'pork mince', aisle: 'meat', out: 'leaveOut' },
      { shop: 'tofu', aisle: 'chilled' },
    ]);
    expect(b).toBe(a);
    expect(await loadIngredients()).toBe(a);
    expect(keptIngredients()).toBe(a);
    // Once offline, once for both at the same time, and never again.
    expect(n).toBe(2);
    expect(seen[1]?.url).toBe('/api/recipes/ingredients');
    expect(seen[1]?.init.method).toBe('POST');
    expect(JSON.parse(String(seen[1]?.init.body))).toEqual({
      diet: 'vegetarian',
      allergens: ['milk', 'peanuts'],
      leaveOut: ['pork'],
    });
    expect(new Headers(seen[1]?.init.headers).has('X-Slancio-Account')).toBe(true);
    // Another diet: asked again for it (the last answer isn't for it).
    her((c) => {
      c.settings.diet = 'vegan';
      c.settings.mealPrefs = { ...c.settings.mealPrefs, diet: 'vegan', allergens: [] };
    });
    expect(keptIngredients()).toBeNull();
    await loadIngredients();
    expect(n).toBe(3);
    expect(JSON.parse(String(seen[2]?.init.body))).toEqual({ diet: 'vegan', allergens: [] });
    _resetIngredientsForTest();
  });
  it('what the diet, allergies or ticks leave out is never offered; typed for only those, it says why', () => {
    const L: Ingredient[] = [
      { shop: 'tinned chickpeas', aisle: 'cupboard' },
      { shop: 'chicken thighs', aisle: 'meat', out: 'diet' },
      { shop: 'chicken breasts', aisle: 'meat', out: 'diet' },
      { shop: 'peanut butter', aisle: 'cupboard', out: 'allergies' },
      { shop: 'pork mince', aisle: 'meat', out: 'leaveOut' },
      { shop: 'pork and beans', aisle: 'cupboard', out: 'diet' },
    ];
    expect(cookTyped(L, 'chick', []).shown.map((x) => x.shop)).toEqual(['tinned chickpeas']);
    expect(cookTyped(L, 'chick', []).nothing).toBeNull();
    expect(cookTyped(L, 'chicken', []).shown).toEqual([]);
    expect(cookTyped(L, 'chicken', []).nothing).toBe('diet');
    expect(cookTyped(L, 'chicken', []).enter).toBeNull();
    expect(cookTyped(L, 'peanut', []).nothing).toBe('allergies');
    // The diet and the ticks both: the allergies and the ticks are said before the diet (it is them that matter).
    expect(cookTyped(L, 'pork', []).nothing).toBe('leaveOut');
    expect(cookTyped(L, 'quinoa', []).nothing).toBe('none');
    // Not counted in "N more".
    expect(cookTyped(L, 'c', []).more).toBe(0);
    expect(FILTER_WORDS.notInDiet).toBe('Not in your diet');
    expect(FILTER_WORDS.forAllergies).toBe('Left out for your allergies');
    expect(FILTER_WORDS.forLeaveOut).toBe('Left out in Settings › Nutrition');
  });
  it('a row says how many of yours it uses and how many more to get; with Cook with off, nothing', () => {
    const a = parseAnswer({
      rows: [
        { code: 'a', name: 'A', meal: 'dinner', minutes: 10, cook: { uses: 2, more: 4 } },
        { code: 'b', name: 'B', meal: 'dinner', minutes: 10, cook: { uses: 1, more: 0 } },
        { code: 'c', name: 'C', meal: 'dinner', minutes: 10 },
        { code: 'd', name: 'D', meal: 'dinner', minutes: 10, cook: { uses: 'x', more: 1 } },
      ],
    });
    expect(a?.rows.map((r) => r.cook)).toEqual([{ uses: 2, more: 4 }, { uses: 1, more: 0 }, null, null]);
    expect(LIST_WORDS.uses(2, 4)).toBe('Uses 2 of yours · 4 more to get');
    expect(LIST_WORDS.uses(1, 1)).toBe('Uses 1 of yours · 1 more to get');
    expect(LIST_WORDS.uses(3, 0)).toBe('Uses 3 of yours · nothing more to get');
  });
});

describe('asking the Worker', () => {
  it('the search is a POST with a JSON body (the text never in the address); offline says so', async () => {
    her();
    const seen: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      seen.push({ url, init });
      return Response.json({ live: true, import_id: 'i', matched: 0, left_out: {}, rows: [] });
    });
    const r = await searchRecipes(searchBody(dinner(), 'secret words'));
    expect(r.k).toBe('ok');
    expect(seen[0]?.url).toBe('/api/recipes/search');
    expect(seen[0]?.url).not.toContain('secret');
    expect(seen[0]?.init.method).toBe('POST');
    expect(JSON.parse(String(seen[0]?.init.body)).q).toBe('secret words');
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('offline');
    });
    expect((await searchRecipes(searchBody(dinner(), ''))).k).toBe('offline');
    vi.stubGlobal('fetch', async () => Response.json({ error: 'too many requests' }, { status: 429 }));
    expect((await searchRecipes(searchBody(dinner(), ''))).k).toBe('error');
  });
  it('sends the recipes opened on this phone (codes only, in the body), and none when there are none', async () => {
    her();
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
    const bodies: Record<string, unknown>[] = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      expect(url).toBe('/api/recipes/search');
      bodies.push(JSON.parse(String(init.body)));
      return Response.json({ live: true, import_id: 'i', matched: 0, left_out: {}, rows: [] });
    });
    const body = searchBody(dinner(), '');
    expect(body).not.toHaveProperty('seen');
    await searchRecipes(body);
    expect(bodies[0]).not.toHaveProperty('seen');
    noteRecent('t-basic-01');
    noteRecent('t-count-01');
    const r = await searchRecipes(body);
    expect(bodies[1]?.seen).toEqual(['t-count-01', 't-basic-01']);
    expect(r.k === 'ok' && r.seen).toEqual(['t-count-01', 't-basic-01']);
    // A later page of the same list: from its offset, with the codes the list was first asked with (one opened since
    // doesn't move the order under it).
    noteRecent('t-words-01');
    await searchRecipes(body, undefined, { offset: 20, seen: ['t-count-01', 't-basic-01'] });
    expect(bodies[2]).toMatchObject({ offset: 20, seen: ['t-count-01', 't-basic-01'] });
    await searchRecipes(body, undefined, { offset: 0 });
    expect(bodies[3]).toMatchObject({ offset: 0, seen: ['t-words-01', 't-count-01', 't-basic-01'] });
    // Another snack's own look at the list: its own limit, with the codes the list was asked with.
    await searchRecipes(body, undefined, { offset: 0, limit: 50, seen: ['t-count-01'] });
    expect(bodies[4]).toMatchObject({ offset: 0, limit: 50, seen: ['t-count-01'] });
    expect(bodies[3]).not.toHaveProperty('limit');
  });
  it('past days are never asked about: only today’s targets go in', () => {
    her();
    expect(JSON.stringify(searchBody(dinner(), ''))).not.toContain(addD(today(), -1));
  });
});
