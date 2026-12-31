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
  filterCount,
  inOrder,
  kindCount,
  kindOrder,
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
  listHeading,
  linkFilters,
  loggedFor,
  nextPage,
  noFilters,
  noteRecent,
  noteLogged,
  parseAnswer,
  pageLine,
  READY_CHOICES,
  recentFor,
  rowParts,
  savedFor,
  savedNow,
  searchBody,
  searchRecipes,
  setListFilters,
  setPageMeal,
  setSaved,
  takeLink,
} from '../../src/app/lib/recipes.ts';
import { loadRecipeStatus } from '../../src/app/lib/recipestatus.ts';
import { largestNeedsMore } from '../../src/app/lib/largest.ts';
import { LIST_WORDS } from '../../src/shared/recipes/words.ts';
import { addD, today } from '../../src/shared/model/dates.ts';
import type { Cuisine } from '../../src/shared/recipes/browse.ts';
import { useDocs } from '../fixtures.ts';

const dinner = (more: Partial<ListFilters> = {}): ListFilters => ({ ...noFilters('dinner'), ...more });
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
    expect(pageLine(mine)).toBe('Vegetarian · no milk · no peanuts · lower saturated fat');
    expect(pageLine(dinner())).toBe('Vegetarian · no milk · no peanuts · less salt');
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
    family: null,
    freezes: false,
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
    // Its dish family (the kind line, 28 Dec): a known one only.
    const k = parseAnswer({
      rows: [
        { ...row(), family: 'curry' },
        { ...row({ code: 't-b' }), family: 'martian' },
      ],
    });
    expect(k?.rows.map((r) => r.family)).toEqual(['curry', null]);
    // Freezes, from the row's keeps.
    const fz = parseAnswer({
      rows: [
        { ...row(), keeps: ['now', 'freezes'] },
        { ...row({ code: 't-b' }), keeps: 'freezes' },
      ],
    });
    expect(fz?.rows.map((r) => r.freezes)).toEqual([true, false]);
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
  // Fine comb 30 Dec, L5: a recipe the built-in caps leave out was counted as left, so "66 are left before filters"
  // stood over a list of 65. What is left is the list and what the filters took; the caps' are in neither, and the
  // diet and allergies' count stays theirs alone (review: never blame them for the caps). Fine comb 31 Dec, L5: the
  // capped recipe was still in "of 141", so 141 less 75 left 66, not 65; it is in none of the three numbers now.
  it('what the caps leave out is not left, nor blamed on diet and allergies: what is left is the list', () => {
    const r = parseAnswer({
      live: true,
      import_id: 'i',
      matched: 65,
      left_out: { diet: 75, allergens: 0, caps: 1, filters: 0 },
      rows: [],
    });
    expect(dietMost(r)).toEqual({ out: 75, total: 140, left: 65 });
    expect(dietMost(r)?.left).toBe(r?.matched);
    // With filters on, what is left before them is the list and what the filters took.
    const f = parseAnswer({ matched: 40, left_out: { diet: 75, allergens: 0, caps: 1, filters: 25 }, rows: [] });
    expect(dietMost(f)).toEqual({ out: 75, total: 140, left: 65 });
    // The sentence adds up: what is left out and what is left make the whole, with or without caps and filters.
    for (const [caps, filters, matched] of [
      [0, 0, 65],
      [1, 0, 65],
      [7, 25, 40],
    ]) {
      const m = dietMost(parseAnswer({ matched, left_out: { diet: 60, allergens: 15, caps, filters }, rows: [] }));
      expect(m && m.total - m.out).toBe(m?.left);
    }
    // The caps alone never say that your diet and allergies left most out.
    expect(
      dietMost(parseAnswer({ matched: 10, left_out: { diet: 0, allergens: 0, caps: 90, filters: 0 }, rows: [] })),
    ).toBeNull();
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
    facets: { families: {}, cuisines: {}, readyIn: {}, proteins: null, good: {} },
  });
  it('Kind (28 Dec): any of the kinds picked goes in the search; each is a filter; none picked to start with, and Clear all takes them off', () => {
    her();
    expect(noFilters('dinner').families).toEqual([]);
    expect(searchBody(dinner({ families: ['curry', 'pasta'] }), '').filters).toEqual({
      meal: 'dinner',
      families: ['curry', 'pasta'],
    });
    expect(searchBody(dinner(), '').filters).toEqual({ meal: 'dinner' });
    expect(filterCount(dinner({ families: ['curry', 'pasta'] }))).toBe(2);
    expect(clearedFor(dinner({ families: ['curry'] })).families).toEqual([]);
    // Each a chip with ×, first in the row; × takes off that one only.
    const chips = appliedChips(dinner({ families: ['curry', 'pasta'], cuisines: ['thai'] }), true);
    expect(chips.map((c) => c.text)).toEqual(['Curry and dal', 'Pasta', 'Thai']);
    expect(chips[0]?.off.families).toEqual(['pasta']);
  });
  it('Kind’s sheet: the kinds biggest first as the answer has them, then any picked with none now; Show N adds the picked counts, or all with none', () => {
    const facets = { families: { curry: 11, pasta: 9, soup: 3 } };
    expect(kindOrder(facets, [])).toEqual(['curry', 'pasta', 'soup']);
    expect(kindOrder(facets, ['pie', 'pasta'])).toEqual(['curry', 'pasta', 'soup', 'pie']);
    expect(kindOrder(null, ['pie'])).toEqual(['pie']);
    expect(kindCount(facets, [])).toBe(23);
    expect(kindCount(facets, ['curry', 'soup'])).toBe(14);
    expect(kindCount(facets, ['pie'])).toBe(0);
    // The answer's families are Kind's counts.
    const a = parseAnswer({
      rows: [],
      families: [
        { family: 'curry', n: 4 },
        { family: 'pasta', n: 2 },
      ],
    });
    expect(a?.facets.families).toEqual({ curry: 4, pasta: 2 });
    expect(Object.keys(a?.facets.families ?? {})).toEqual(['curry', 'pasta']);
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
        facets: { families: {}, cuisines: {}, readyIn: {}, proteins: null, good: {} },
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
        facets: { families: {}, cuisines: {}, readyIn: {}, proteins: null, good: {} },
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

describe('the Recipes page as the list (batch H, 28 Dec)', () => {
  it('the heading: "59 breakfasts · sized for yours", "· as written" with no aim, the order unless best fit; one or more', () => {
    expect(listHeading(59, 'breakfast', false)).toBe('59 breakfasts · sized for yours');
    expect(listHeading(1, 'dinner', false)).toBe('1 dinner · sized for yours');
    expect(listHeading(12, 'lunch', true)).toBe('12 lunches · as written');
    expect(listHeading(3, 'snack', false, 'quick')).toBe('3 snacks · sized for yours · quickest first');
    expect(listHeading(3, 'dinner', true, 'protein')).toBe('3 dinners · as written · most protein first');
    expect(LIST_WORDS.countOf(1, 'lunch')).toBe('1 lunch');
  });
  it('what applies from your settings, without the sizing (the heading has it); nothing to say, no line', () => {
    expect(appliedLine('vegetarian', ['peanuts', 'milk'], [], {})).toBe('Vegetarian · no peanuts · no milk');
    expect(appliedLine('any', ['nuts'], ['pork'], { lessSalt: true })).toBe('No tree nuts · no pork · less salt');
    expect(appliedLine('any', [], [], {})).toBeNull();
    expect(appliedLine('any', [], [], { lessSalt: false })).toBeNull();
  });
  it('another meal: the filters stay, Kind goes (each meal has its own); Clear all keeps the meal only', () => {
    her();
    setListFilters({ ...noFilters('dinner'), readyIn: 30, families: ['curry'], saved: true });
    setPageMeal('lunch');
    expect(listFilters()).toEqual({ ...noFilters('lunch'), readyIn: 30, saved: true });
    expect(clearedFor(listFilters())).toEqual(noFilters('lunch'));
  });
  it('an old list’s address: that meal, its kinds, its start chip’s filter, nothing else', () => {
    her();
    setListFilters({ ...noFilters('lunch'), cuisines: ['thai'] });
    takeLink({ meal: 'dinner', families: ['curry'], start: null });
    expect(listFilters()).toEqual({ ...noFilters('dinner'), families: ['curry'] });
    expect(linkFilters({ meal: 'lunch', families: ['soup', 'pie'], start: null }).families).toEqual(['soup', 'pie']);
    expect(linkFilters({ meal: 'lunch', families: [], start: 'ready30' })).toEqual({
      ...noFilters('lunch'),
      readyIn: 30,
    });
    expect(linkFilters({ meal: 'lunch', families: [], start: 'freezes' }).keeps).toEqual(['freezes']);
    expect(linkFilters({ meal: 'lunch', families: [], start: 'fuel' }).fuel).toBe(true);
    expect(linkFilters({ meal: 'snack', families: [], start: null })).toEqual(noFilters('snack'));
    // A meal not offered now (eating 3 times a day): the first meal stands in, with no kinds.
    her((c) => {
      c.settings.eats = 3;
    });
    takeLink({ meal: 'snack', families: ['dip'], start: 'ready30' });
    expect(listFilters()).toMatchObject({ meal: 'breakfast', families: [], readyIn: 30 });
  });
});

describe('Saved, Logged before and Recent (28 Dec)', () => {
  it('Saved: the meal’s saved codes go in the search; it is a filter and a chip; none saved asks for none', () => {
    her();
    expect(noFilters('dinner').saved).toBe(false);
    expect(searchBody(dinner({ saved: true }), '').filters).toEqual({ meal: 'dinner', codes: [] });
    setSaved('t-a', 'dinner', true);
    setSaved('t-b', 'lunch', true);
    setSaved('t-c', 'dinner', true);
    expect(savedNow('t-a')).toBe(true);
    expect(savedFor('dinner')).toEqual(['t-c', 't-a']);
    expect(searchBody(dinner({ saved: true }), '').filters.codes).toEqual(['t-c', 't-a']);
    expect(searchBody(dinner(), '').filters.codes).toBeUndefined();
    expect(filterCount(dinner({ saved: true }))).toBe(1);
    // On the page it is one of the quick chips; elsewhere (the search) a chip with ×.
    expect(appliedChips(dinner({ saved: true }), true)).toEqual([]);
    expect(appliedChips(dinner({ saved: true }), false).map((c) => [c.text, c.off.saved])).toEqual([['Saved', false]]);
    // Taken off: gone from the list. Saved in the plan, so it goes with the account.
    setSaved('t-a', 'dinner', false);
    expect(savedFor('dinner')).toEqual(['t-c']);
    expect(cfg_().recipes?.saved.map((x) => x.c)).toEqual(['t-c', 't-b']);
  });
  it('Logged before: the meal’s, the latest first, with the day; Undo puts the entry back', () => {
    her();
    noteLogged('t-a', 'dinner', '2026-12-20');
    noteLogged('t-b', 'lunch', '2026-12-21');
    const undo = noteLogged('t-a', 'dinner', '2026-12-28');
    expect(loggedFor('dinner')).toEqual([{ c: 't-a', m: 'dinner', d: '2026-12-28' }]);
    undo();
    expect(loggedFor('dinner')).toEqual([{ c: 't-a', m: 'dinner', d: '2026-12-20' }]);
    expect(loggedFor('lunch').map((x) => x.c)).toEqual(['t-b']);
  });
  it('their lists ask for just those codes, and show the rows in that order (the latest first)', () => {
    her();
    expect(searchBody(dinner({ readyIn: 30 }), '', undefined, ['t-b', 't-a']).filters).toEqual({
      meal: 'dinner',
      readyIn: 30,
      codes: ['t-b', 't-a'],
    });
    const r = (code: string) => ({ code }) as ListRow;
    expect(inOrder([r('t-a'), r('t-x'), r('t-c'), r('t-b')], ['t-b', 't-a', 't-c']).map((x) => x.code)).toEqual([
      't-b',
      't-a',
      't-c',
      't-x',
    ]);
    // Recent: none opened yet.
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
    expect(recentFor('dinner')).toEqual([]);
  });
});

describe('Filters: removable chips, one sheet to add them, a live count (25 Dec)', () => {
  it('main proteins, must have and leave out words and the sort go in the search; each word or protein is a filter', () => {
    her();
    expect(noFilters('dinner')).toMatchObject({ proteins: [], must: [], avoid: [], sort: 'fit' });
    const f = dinner({
      proteins: ['chicken', 'lentils'],
      must: ['rice'],
      avoid: ['mushroom', 'olives'],
      sort: 'quick',
    });
    expect(searchBody(f, '').filters).toEqual({
      meal: 'dinner',
      proteins: ['chicken', 'lentils'],
      must: ['rice'],
      avoid: ['mushroom', 'olives'],
      sort: 'quick',
    });
    // Best fit is the order as ranked: not sent, not a filter.
    expect(searchBody(dinner({ sort: 'fit' }), '').filters).toEqual({ meal: 'dinner' });
    expect(filterCount(f)).toBe(5);
    expect(filterCount(dinner({ sort: 'protein' }))).toBe(0);
    // Clear all: every one of them off, the meal kept.
    expect(clearedFor(f)).toEqual(noFilters('dinner'));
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
      families: {},
      cuisines: { indian: 9, thai: 0 },
      readyIn: { '15': 2, '20': 5, '30': 8, '60': 11, any: 12 },
      proteins: { lentils: 4 },
      good: { freezes: 5, 'no-cook': 0 },
    });
    expect(parseAnswer({ rows: [] })?.facets).toEqual({
      families: {},
      cuisines: {},
      readyIn: {},
      proteins: null,
      good: {},
    });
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
      must: ['rice'],
      avoid: ['mushroom'],
      nutrients: [{ key: 'protein', atLeast: 30 }],
    });
    const all = appliedChips(f, false);
    expect(all.map((c) => c.text)).toEqual([
      'Indian',
      'Thai',
      '30 min or less',
      'Lentils and split peas',
      'Freezes',
      'Packed lunch',
      'No-cook',
      'Vegan',
      'Protein at least 30 g',
      'Rice',
      'No mushroom',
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
  it('filters carry over: another meal keeps them (not Kind), and the page and its search ask with them', () => {
    her();
    setListFilters(dinner({ cuisines: ['indian'], avoid: ['olives'], families: ['curry'] }));
    setPageMeal('lunch');
    expect(listFilters()).toEqual({ ...noFilters('lunch'), cuisines: ['indian'], avoid: ['olives'] });
    expect(searchBody(listFilters(), 'rice').filters).toEqual({
      meal: 'lunch',
      cuisines: ['indian'],
      avoid: ['olives'],
    });
  });
  it('the sheet’s button: the meal’s word for one or more', () => {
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
      dinner({ must: ['rice'] }),
      dinner({ avoid: ['olives'] }),
      dinner({ sort: 'quick' }),
    ])
      expect(largestNeedsMore(searchBody(f, ''), { ...parseAnswerOk(), matched: 45 })).toBe(false);
    // The plain list does.
    expect(largestNeedsMore(searchBody(dinner(), ''), { ...parseAnswerOk(), matched: 45 })).toBe(true);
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
    noteRecent('t-basic-01', 'dinner');
    noteRecent('t-count-01', 'lunch');
    const r = await searchRecipes(body);
    expect(bodies[1]?.seen).toEqual(['t-count-01', 't-basic-01']);
    expect(r.k === 'ok' && r.seen).toEqual(['t-count-01', 't-basic-01']);
    // A later page of the same list: from its offset, with the codes the list was first asked with (one opened since
    // doesn't move the order under it).
    noteRecent('t-words-01', 'dinner');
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
