// Phase 21b: weeks of meals from preferences (diet, budget, time, foods to avoid, allergies) and the shopping list.
import { describe, expect, it } from 'vitest';
import { _setDocsForTest, cfg } from '../../src/app/lib/docs.ts';
import { loadIdeaPrefs } from '../../src/app/lib/mealweek.ts';
import { applyWeek, saveMealPrefs } from '../../src/app/lib/changes/plan.ts';
import { amountText, listText, shoppingList } from '../../src/app/lib/shopping.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { ALLERGEN_NAME, ALLERGENS, AISLE_NAME, libMeal, MEAL_LIBRARY } from '../../src/shared/model/meals.ts';
import {
  cleanPrefs,
  DEFAULT_PREFS,
  fits,
  type MealPrefs,
  misfits,
  PER_SLOT,
  rotations,
} from '../../src/shared/model/rotations.ts';
import { cleanBody, cleanCfg } from '../../src/shared/model/validate.ts';
import type { Day } from '../../src/shared/model/types.ts';

const MON = '2026-12-07';
const prefs = (o: Partial<MealPrefs> = {}): MealPrefs => ({ ...DEFAULT_PREFS, allergens: [], ...o });
function setup(days: Record<string, Day> = {}, set: (c: ReturnType<typeof defaultCfg>) => void = () => {}) {
  const c = defaultCfg();
  c.settings.start = MON;
  set(c);
  const months: Record<string, { t: number; data: Record<string, Day> }> = {};
  for (const [d, v] of Object.entries(days)) (months[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} }).data[d] = v;
  _setDocsForTest({ cfg: { t: 1, data: cleanCfg(c) }, body: { t: 1, data: cleanBody({}) }, ...months });
}

describe('the meal ideas', () => {
  const text = (id: string) => {
    const x = libMeal(id);
    return [x?.n, ...(x?.ing ?? []).map((i) => i[0])].join(' ').toLowerCase();
  };
  // Words in a name or ingredient that mean an allergen must be tagged. A second, independent check on the tags.
  const MEANS: [RegExp, (typeof ALLERGENS)[number]][] = [
    [/\beggs?\b(?!-free)/, 'eggs'],
    [/(?<!soya |coconut )milk|yoghurt|cheese|cheddar|parmesan|butter(?! ?bean)|skyr|whey|cream/, 'milk'],
    [/bread|pasta|wrap|bagel|oat|noodle|roll|crispbread|granola|soy sauce/, 'gluten'],
    [/tofu|soya|edamame|soy sauce|whey/, 'soya'],
    [/prawn|shrimp|crab|lobster/, 'crustaceans'],
    [/salmon|tuna|cod|haddock|mackerel|sardine/, 'fish'],
    [/peanut/, 'peanuts'],
    [/hummus|falafel|sesame|bagel|tahini/, 'sesame'],
    [/celery/, 'celery'],
    [/mayonnaise|curry powder|mustard/, 'mustard'],
    [/granola|almond|walnut|cashew|hazelnut/, 'nuts'],
  ];
  it('tags every allergen its ingredients point to', () => {
    for (const x of MEAL_LIBRARY)
      for (const [re, a] of MEANS) if (re.test(text(x.id))) expect(x.allergens, `${x.n}: ${a}`).toContain(a);
  });
  it('pins the allergens that UK products often carry, which a word check can’t catch', () => {
    for (const x of MEAL_LIBRARY) {
      const t = text(x.id);
      if (/\bbread\b|\brolls?\b|bagel|wrap/.test(t))
        expect(x.allergens, `${x.n}: bread and wraps often have soya flour`).toContain('soya');
      if (/curry powder/.test(t))
        expect(x.allergens, `${x.n}: curry powder`).toEqual(expect.arrayContaining(['mustard', 'celery']));
      if (/hummus|prawn/.test(t)) expect(x.allergens, `${x.n}: sulphites`).toContain('sulphites');
      if (/salsa/.test(t)) expect(x.allergens, `${x.n}: salsa`).toContain('celery');
    }
  });
  it('keeps diets honest: vegan meals have no animal products, vegetarian ones no meat, fish or animal rennet', () => {
    for (const x of MEAL_LIBRARY) {
      if (x.diet === 'vegan')
        expect(
          x.allergens.filter((a) => ['milk', 'eggs', 'fish', 'crustaceans', 'molluscs'].includes(a)),
          x.n,
        ).toEqual([]);
      if (x.diet === 'vegan' || x.diet === 'veg')
        expect(text(x.id), x.n).not.toMatch(
          /chicken|beef|turkey|pork|\bham\b|bacon|salmon|tuna|prawn|fish|parmesan|parmigiano/,
        );
      // Cheese in vegetarian meals is vegetarian cheese; bread in vegan meals is vegan bread; no honey in vegan meals.
      if (x.diet === 'veg')
        for (const [n] of x.ing) if (/cheddar|hard cheese/i.test(n)) expect(n, x.n).toMatch(/^Vegetarian/);
      if (x.diet === 'vegan') {
        for (const [n] of x.ing) if (/bread|roll/i.test(n)) expect(n, x.n).toMatch(/^Vegan/);
        expect(text(x.id), x.n).not.toMatch(/honey/);
      }
    }
  });
  it('has unique ids and sensible numbers', () => {
    expect(new Set(MEAL_LIBRARY.map((x) => x.id)).size).toBe(MEAL_LIBRARY.length);
    for (const x of MEAL_LIBRARY) {
      expect(x.p, x.n).toBeGreaterThan(0);
      expect(x.kcal, x.n).toBeGreaterThan(x.p * 4); // protein alone can't be more than the calories
      expect(x.ing.length, x.n).toBeGreaterThan(0);
    }
  });
});

describe('which meals fit', () => {
  it('follows the diet, budget, time and foods to avoid', () => {
    const salmon = libMeal('lib-salmon-potatoes');
    if (!salmon) throw new Error('missing');
    expect(fits(salmon, prefs())).toBe(true);
    expect(fits(salmon, prefs({ diet: 'pescatarian' }))).toBe(true);
    expect(fits(salmon, prefs({ diet: 'vegetarian' }))).toBe(false);
    expect(fits(salmon, prefs({ budget: 'normal' }))).toBe(false);
    expect(fits(salmon, prefs({ time: 'quick' }))).toBe(false);
    expect(fits(salmon, prefs({ avoid: 'Broccoli' }))).toBe(false);
    expect(fits(salmon, prefs({ avoid: 'mushrooms, ok' }))).toBe(true); // "ok" is too short to count
  });
  it('treats group words as whole groups, matches word starts and plurals, and ignores "egg-free"', () => {
    const f = (id: string, avoid: string) => {
      const x = libMeal(id);
      if (!x) throw new Error(id);
      return fits(x, prefs({ avoid }));
    };
    expect(f('lib-salmon-potatoes', 'fish')).toBe(false);
    expect(f('lib-prawn-pasta', 'seafood')).toBe(false);
    expect(f('lib-yog-granola', 'dairy')).toBe(false);
    expect(f('lib-yog-granola', 'nuts')).toBe(false);
    expect(f('lib-pb-porridge', 'nuts')).toBe(false);
    expect(f('lib-lentil-bolognese', 'tomatoes')).toBe(false); // passata
    expect(f('lib-chicken-bowl', 'meat')).toBe(false);
    expect(f('lib-tofu-noodles', 'egg')).toBe(true); // egg-free noodles
    expect(f('lib-eggs-toast', 'eggs')).toBe(false);
    expect(f('lib-chicken-bowl', 'chick')).toBe(false); // word start
    expect(f('lib-beef-chilli', 'ham')).toBe(true); // no false match inside another word
  });
  it('leaves out at least what each Allergies button does when the allergen is typed instead', () => {
    for (const a of ALLERGENS) {
      const typed = [ALLERGEN_NAME[a], ALLERGEN_NAME[a].toLowerCase(), a];
      for (const x of MEAL_LIBRARY)
        if (x.allergens.includes(a))
          for (const t of typed) expect(fits(x, prefs({ avoid: t })), `"${t}" should leave out ${x.n}`).toBe(false);
    }
  });
  it('understands phrases, word ends, spellings and accents', () => {
    const f = (id: string, avoid: string) => {
      const x = libMeal(id);
      if (!x) throw new Error(id);
      return fits(x, prefs({ avoid }));
    };
    expect(f('lib-salmon-potatoes', 'oily fish')).toBe(false);
    expect(f('lib-beef-chilli', 'red meat')).toBe(false);
    expect(f('lib-skyr-smoothie', "cow's milk")).toBe(false);
    expect(f('lib-skyr-smoothie', 'lactose')).toBe(false);
    expect(f('lib-tuna-pasta', 'corn')).toBe(false); // sweetcorn
    expect(f('lib-cottage-crisp', 'bread')).toBe(false); // crispbread
    expect(f('lib-yog-granola', 'berry')).toBe(false); // berries
    expect(f('lib-turkey-ragu', 'ragu')).toBe(false); // ragù
    expect(f('lib-chicken-wrap', 'yogurt')).toBe(false); // yoghurt
  });
  it('finds meals in the plan that the answers now rule out', () => {
    expect(
      misfits(['lib-eggs-toast', 'b1', 'lib-pea-shake', 'lib-eggs-toast'], prefs({ allergens: ['eggs'] })).map(
        (x) => x.id,
      ),
    ).toEqual(['lib-eggs-toast']);
  });
  it('never suggests a meal with an allergen that was picked, whatever else is chosen', () => {
    for (const a of ALLERGENS) {
      const { list } = rotations(prefs({ allergens: [a] }), 100);
      for (const r of list)
        for (const meals of Object.values(r.meals))
          for (const x of meals) expect(x.allergens, `${a} in ${x.n}`).not.toContain(a);
    }
  });
});

describe('weeks of meals', () => {
  it('offers up to three different weeks, each meal of the day filled and checked against the target', () => {
    // The built-in ideas are vegetarian (Phase I): their best week reaches about 93 g a day.
    const { list, empty } = rotations(prefs(), 90);
    expect(empty).toEqual([]);
    expect(list.map((r) => r.id)).toEqual(['protein', 'easy', 'variety']);
    for (const r of list) {
      for (const [sl, n] of Object.entries(PER_SLOT)) expect(r.meals[sl as keyof typeof PER_SLOT].length).toBe(n);
      expect(r.perDay).toHaveLength(7);
      expect(r.meets).toBe(Math.min(...r.perDay) >= 90);
      // Each weekday's meals add up to that day's protein.
      [1, 2, 3, 4, 5, 6, 0].forEach((wd, i) => {
        const sum = Object.values(r.picks[wd] ?? {}).reduce((a, id) => a + (libMeal(id)?.p ?? 0), 0);
        expect(sum).toBe(r.perDay[i]);
      });
    }
    expect(list[0]?.meets).toBe(true);
  });
  it('keeps three different weeks at a higher target, and the quick week stays quick and cheap', () => {
    const { list } = rotations(prefs(), 130);
    expect(list.length).toBeGreaterThanOrEqual(2);
    const at110 = rotations(prefs(), 110).list;
    const easy = at110.find((r) => r.id === 'easy');
    const top = at110.find((r) => r.id === 'protein');
    const all = (r: typeof easy) => Object.values(r?.meals ?? {}).flat();
    expect(Math.max(...all(easy).map((x) => x.cost))).toBeLessThanOrEqual(2);
    expect(Math.max(...all(easy).map((x) => x.mins))).toBeLessThanOrEqual(30);
    expect(
      all(easy)
        .map((x) => x.id)
        .sort(),
    ).not.toEqual(
      all(top)
        .map((x) => x.id)
        .sort(),
    );
  });
  it('lifts a week towards the target, and says honestly when it can’t get there', () => {
    const top = rotations(prefs(), 90).list.find((r) => r.id === 'protein');
    expect(top?.meets).toBe(true);
    // Phase L6: the weeks follow the diet type (the owner's decision, 9 Dec; before, never a meat or fish meal,
    // whatever the answer). Vegetarian: none; Pescatarian: fish but no meat; Anything: meat and fish come back.
    for (const r of rotations(prefs({ diet: 'vegetarian' }), 100).list)
      for (const m of Object.values(r.meals).flat()) expect(['veg', 'vegan'], m.id).toContain(m.diet);
    for (const r of rotations(prefs({ diet: 'pescatarian' }), 100).list)
      for (const m of Object.values(r.meals).flat()) expect(m.diet, m.id).not.toBe('meat');
    const any = rotations(prefs({ diet: 'any' }), 100).list.flatMap((r) => Object.values(r.meals).flat());
    expect(any.some((m) => m.diet === 'meat' || m.diet === 'fish')).toBe(true);
    const high = rotations(prefs({ diet: 'vegan', budget: 'tight' }), 200).list;
    expect(high.length).toBeGreaterThan(0);
    for (const r of high) expect(r.meets).toBe(false);
  });
  it('says which meals of the day nothing fits, and offers nothing when nothing fits at all', () => {
    const r = rotations(prefs({ diet: 'vegan', allergens: ['soya', 'gluten', 'sesame', 'mustard'] }), 80);
    expect(r.empty).toContain('breakfast');
    const none = rotations(prefs({ avoid: 'a, e, i, o, u'.replace(/, /g, 'aaa, ') }), 80);
    expect(none.list.length).toBeGreaterThan(0); // too-short words are ignored
    const nothing = rotations(prefs({ diet: 'vegan', time: 'quick', budget: 'tight', allergens: [...ALLERGENS] }), 80);
    expect(nothing.list).toEqual([]);
  });
  it('cleans saved answers', () => {
    expect(
      cleanPrefs({
        diet: 'carnivore',
        budget: 'tight',
        time: 'x',
        avoid: 'nuts<script>\u0007',
        allergens: ['milk', 'bogus', 'milk'],
      }),
    ).toEqual({
      diet: 'any',
      budget: 'tight',
      time: 'any',
      avoid: 'nuts script  ',
      allergens: ['milk'],
    });
    expect(cleanPrefs(null)).toEqual(DEFAULT_PREFS);
    // Phase L6: the answers' diet follows the plan's diet type. A plan from before diet types (no diet type) keeps a
    // Vegan answer as its diet type; any other answer is Vegetarian, as its ideas were.
    const { diet: _, ...old } = defaultCfg().settings;
    for (const [answer, type] of [
      ['vegan', 'vegan'],
      ['any', 'vegetarian'],
      ['pescatarian', 'vegetarian'],
    ] as const) {
      const c = cleanCfg({ ...defaultCfg(), settings: { ...old, mealPrefs: { diet: answer } } }).settings;
      expect([c.diet, c.mealPrefs.diet]).toEqual([type, type]);
    }
    expect(
      cleanCfg({ ...defaultCfg(), settings: { ...defaultCfg().settings, diet: 'any', mealPrefs: { diet: 'vegan' } } })
        .settings.mealPrefs.diet,
    ).toBe('any');
  });
});

describe('using a week', () => {
  it('replaces the options, pins each weekday’s meal, keeps a meal of the day nothing fits, and keeps eating out', () => {
    setup(undefined, (c) => {
      c.picks[0] = { ...c.picks[0], dinner: 'out' };
    });
    const breakfasts = cfg().meals.breakfast.map((x) => x.id);
    saveMealPrefs(prefs({ diet: 'vegan', allergens: ['soya', 'gluten'] }));
    const r = rotations(cfg().settings.mealPrefs, cfg().settings.protein).list[0];
    expect(r?.meals.breakfast).toEqual([]);
    const picksBefore = structuredClone(cfg().picks);
    expect(applyWeek('protein')).toEqual({ ok: true });
    expect(cfg().meals.dinner.map((x) => x.id)).toEqual(r?.meals.dinner.map((x) => x.id));
    // Each weekday's meal is pinned (Phase I: pins, not the old planned meals, which are left alone).
    const pins = loadIdeaPrefs(cfg()).prefs.pins,
      pinOn = (sl: string, wd: number) => pins.find((p) => p.slot === sl && p.days.includes(wd))?.id;
    expect(pinOn('dinner', 1)).toBe(r?.picks[1]?.dinner);
    expect(cfg().picks).toEqual(picksBefore);
    // Sunday dinner was eating out (migrated to a pin), and stays so.
    expect(pinOn('dinner', 0)).toBe('out');
    // Nothing vegan without soya or gluten fits breakfast, so breakfast stays as it was.
    expect(cfg().meals.breakfast.map((x) => x.id)).toEqual(breakfasts);
    expect(pinOn('breakfast', 1)).toBeUndefined();
    // The answers are kept beside the pins.
    expect(cfg().settings.mealPrefs.diet).toBe('vegan');
    // The chosen week survives the server's checks.
    expect(cleanCfg(cfg()).meals).toEqual(cfg().meals);
  });
  it('refuses a week that isn’t on offer', () => {
    setup();
    saveMealPrefs(prefs({ diet: 'vegan', time: 'quick', budget: 'tight', allergens: [...ALLERGENS] }));
    expect(applyWeek('protein').ok).toBe(false);
  });
});

describe('the shopping list', () => {
  it('is what the meal ideas still to have need: the next seven days, without days off, eating out or meat', () => {
    setup(
      {
        '2026-12-09': { off: 'Holiday' },
        '2026-12-08': { meals: { lunch: { id: 'own', n: 'Soup', kcal: 300, p: 12, done: true, own: true } } },
      },
      (c) => {
        c.meals.breakfast = [{ id: 'lib-eggs-toast', n: 'Two eggs on wholemeal toast', kcal: 360, p: 20 }];
        c.meals.lunch = [{ id: 'mine', n: 'Leftovers', kcal: 400, p: 25 }];
        // Dinner and snacks come from the ideas library alone.
        c.meals.dinner = [];
        c.meals.snack = [];
        (c.settings.mealPrefs as { ideas?: unknown }).ideas = {
          v: 1,
          quickWeekdays: false,
          protein: false,
          breakfast: 'any',
          pins: [
            { slot: 'breakfast', id: 'lib-eggs-toast', days: [0, 1, 2, 3, 4, 5, 6] },
            { slot: 'lunch', id: 'mine', days: [0, 1, 2, 3, 4, 5, 6] },
            // Beef chilli can't be pinned (the built-in ideas are vegetarian); Thursday's dinner is eating out.
            { slot: 'dinner', id: 'lib-beef-chilli', days: [1, 2, 3, 5, 6, 0] },
            { slot: 'dinner', id: 'out', days: [4] },
          ],
        };
      },
    );
    const l = shoppingList(MON);
    expect([l.from, l.to]).toEqual([MON, '2026-12-13']);
    // 6 days (Wednesday off): 6 breakfasts, 5 lunches (Tuesday's was logged), 5 dinners (Thursday out), 6 snacks.
    expect(l.meals).toBe(22);
    const item = (n: string) => l.aisles.flatMap((a) => a.items).find((x) => x.name === n);
    expect(item('Eggs')?.amount ?? 0).toBeGreaterThanOrEqual(12);
    expect(item('Lean beef mince (5% fat)')).toBeUndefined();
    expect(l.aisles.map((a) => a.aisle)).not.toContain('meat');
    expect(l.own).toEqual([{ name: 'Leftovers', times: 5 }]);
    expect(listText(l, (a) => AISLE_NAME[a])).toContain('Your own meals\n- Leftovers (×5)');
    // From a later day, the seven days from it (Saturday to Friday): 7 breakfasts, 7 lunches, 6 dinners (Thursday out)
    // and 7 snacks.
    const sat = shoppingList('2026-12-12');
    expect([sat.from, sat.to, sat.meals]).toEqual(['2026-12-12', '2026-12-18', 27]);
  });
  it('writes amounts plainly', () => {
    expect(amountText({ amount: 420, unit: 'g' })).toBe('420 g');
    expect(amountText({ amount: 1250, unit: 'g' })).toBe('1.3 kg');
    expect(amountText({ amount: 1500, unit: 'ml' })).toBe('1.5 litres');
    expect(amountText({ amount: 1000, unit: 'ml' })).toBe('1 litre');
    expect(amountText({ amount: 7, unit: '' })).toBe('7');
    expect(amountText({ amount: 0.5, unit: '' })).toBe('½');
    expect(amountText({ amount: 2.5, unit: '' })).toBe('2½');
    expect(amountText({ amount: 2.9, unit: '' })).toBe('3');
  });
});
