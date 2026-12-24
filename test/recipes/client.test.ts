// The Recipes list's client (P4, 21 Dec): what the search asks the Worker for, worked out from the plan (the meal's aim
// from the calorie target, or protein with calories off; the salt and saturated-fat caps from the switches; the
// moderate protein share), the filters, and the words each row and state shows. Made-up people and recipes only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type cfg, cfg as cfg_ } from '../../src/app/lib/docs.ts';
import {
  clearedFilters,
  cuisineOrder,
  defaultMeal,
  dietChoices,
  dishChoices,
  dietLine,
  dietMost,
  filterCount,
  footLine,
  keepList,
  keptCuisines,
  keptList,
  type ListFilters,
  listSwitches,
  type ListRow,
  nextPage,
  noFilters,
  noteRecent,
  parseAnswer,
  pruneCuisines,
  pruneFamily,
  rowParts,
  searchBody,
  searchRecipes,
  withMeal,
} from '../../src/app/lib/recipes.ts';
import { loadRecipeStatus } from '../../src/app/lib/recipestatus.ts';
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
  it('the switches in Filters are this list’s own: they start from Settings, change only the search, and Clear turns them off', () => {
    her((c) => {
      c.settings.foodPrefs = { lessSalt: true };
    });
    const before = JSON.stringify(cfg_());
    expect(listSwitches(dinner())).toEqual({ lowerSatFat: false, lessSalt: true, moderateProtein: false });
    expect(filterCount(dinner())).toBe(1);
    const mine = dinner({ sw: { lessSalt: false, lowerSatFat: true } });
    expect(listSwitches(mine)).toEqual({ lowerSatFat: true, lessSalt: false, moderateProtein: false });
    expect(searchBody(mine, '').lowerSatFat).toBe(true);
    expect(searchBody(mine, '').caps).toEqual(
      searchBody(dinner(), '', { lowerSatFat: true, lessSalt: false, moderateProtein: false }).caps,
    );
    expect(listSwitches(clearedFilters('dinner'))).toEqual({
      lowerSatFat: false,
      lessSalt: false,
      moderateProtein: false,
    });
    expect(filterCount(clearedFilters('dinner'))).toBe(0);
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
    expect(clearedFilters('dinner').fuel).toBe(false);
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
    expect(clearedFilters('dinner').cuisines).toEqual([]);
    // The answer's cuisines: only ones the app knows, each once.
    expect(parseAnswer({ rows: [], cuisines: ['italian', 'martian', 'italian', 3, 'thai'] })?.cuisines).toEqual([
      'italian',
      'thai',
    ]);
    expect(parseAnswer({ rows: [] })?.cuisines).toEqual([]);
  });
  it('a new meal quietly drops the cuisines picked that it has none of; an answer offering none drops nothing', () => {
    const f = dinner({ cuisines: ['italian', 'thai'] });
    expect(pruneCuisines(f, ['italian', 'british'])?.cuisines).toEqual(['italian']);
    expect(pruneCuisines(f, ['british'])?.cuisines).toEqual([]);
    expect(pruneCuisines(f, ['italian', 'thai', 'british'])).toBeNull();
    expect(pruneCuisines(f, [])).toBeNull();
    expect(pruneCuisines(dinner(), ['italian'])).toBeNull();
  });
  it('the Filters sheet starts from the cuisines of the list it was opened from, never another list’s', () => {
    const answer = (cuisines: Cuisine[]) => ({
      k: 'ok' as const,
      a: {
        rows: [],
        matched: 0,
        left_out: { diet: 0, allergens: 0, caps: 0, filters: 0 },
        cuisines,
        families: [],
        unopenedFirst: false,
        order: null,
      },
      live: true,
      seen: [],
    });
    keepList('dinner-list', answer(['italian', 'british']), 1000);
    expect(keptCuisines('dinner-list', 1000)).toEqual(['italian', 'british']);
    expect(keptCuisines('lunch-list', 1000)).toEqual([]);
    expect(keptCuisines('dinner-list', 1000 + 16 * 60_000)).toEqual([]);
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
    expect(rowParts(fuel, true).map((p) => p.t)).toEqual(['25 min', '610 kcal', '38 g protein', '35 g carbs', 'Vegan']);
    expect(rowParts(row({ fuel: 'snack-1-3h', carbs: null }), false)).toEqual([
      { t: '25 min' },
      { t: '38 g protein' },
      { t: 'carbs not known', unknown: true },
    ]);
    // Any other row: no carbs.
    expect(rowParts(row({ carbs: 50 }), true).map((p) => p.t)).toEqual(['25 min', '610 kcal', '38 g protein']);
  });
  it('a row: "25 min · 610 kcal · 38 g protein · Vegan"; calories off leaves out kcal; a figure not known says so', () => {
    expect(rowParts(row(), true).map((p) => p.t)).toEqual(['25 min', '610 kcal', '38 g protein']);
    expect(rowParts(row(), false).map((p) => p.t)).toEqual(['25 min', '38 g protein']);
    // Whole grams, as the recipe page shows them; the diet last.
    expect(rowParts(row({ protein: 40.2, diet: 'vegan' }), true).map((p) => p.t)).toEqual([
      '25 min',
      '610 kcal',
      '40 g protein',
      'Vegan',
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
  });
  it('a dish family picked goes in the search; it is not one of the Filters, and none is picked to start with', () => {
    her();
    expect(noFilters('dinner').family).toBeNull();
    expect(clearedFilters('dinner').family).toBeNull();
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
  it('another meal: a family it is never on goes at once; after its answer, one it has none of goes, quietly', () => {
    const curry = dinner({ family: 'curry' });
    expect(withMeal(curry, 'lunch')).toEqual({ ...curry, meal: 'lunch' });
    expect(withMeal(curry, 'breakfast')).toEqual({ ...curry, meal: 'breakfast', family: null });
    expect(withMeal(dinner(), 'snack').family).toBeNull();
    expect(pruneFamily(curry, [{ family: 'pasta', n: 1 }])?.family).toBeNull();
    expect(pruneFamily(curry, [{ family: 'curry', n: 1 }])).toBeNull();
    // An answer with no families (an older import, or nothing left under the other filters) drops nothing.
    expect(pruneFamily(curry, [])).toBeNull();
    expect(pruneFamily(dinner(), [{ family: 'pasta', n: 1 }])).toBeNull();
  });
  it('the Dish row’s choices: All with the total, each family with its count; one picked that the list no longer has stays', () => {
    const fams = [
      { family: 'curry' as const, n: 5 },
      { family: 'pasta' as const, n: 3 },
    ];
    expect(dishChoices(dinner(), fams)).toEqual([
      { v: 'all', l: 'All', sub: '8' },
      { v: 'curry', l: 'Curry and dal', sub: '5' },
      { v: 'pasta', l: 'Pasta', sub: '3' },
    ]);
    expect(dishChoices(dinner({ family: 'soup' }), fams).at(-1)).toEqual({ v: 'soup', l: 'Soup', sub: '0' });
    // Nothing left under the other filters: All without a count (not "All 0"); the dish picked stays, to take off.
    expect(dishChoices(dinner({ family: 'curry' }), [])).toEqual([
      { v: 'all', l: 'All' },
      { v: 'curry', l: 'Curry and dal', sub: '0' },
    ]);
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
