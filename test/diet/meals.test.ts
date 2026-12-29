// Phase 21b: the meal ideas library and which ideas fit the preferences (diet, budget, time, foods to avoid, allergies).
import { describe, expect, it } from 'vitest';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { ALLERGEN_NAME, ALLERGENS, libMeal, MEAL_LIBRARY } from '../../src/shared/model/meals.ts';
import { cleanPrefs, DEFAULT_PREFS, fits, type MealPrefs } from '../../src/shared/model/rotations.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
const prefs = (o: Partial<MealPrefs> = {}): MealPrefs => ({ ...DEFAULT_PREFS, allergens: [], ...o });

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
});

describe('the saved answers', () => {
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
    // Phase L6: the answers' diet follows the plan's diet type.
    expect(
      cleanCfg({ ...defaultCfg(), settings: { ...defaultCfg().settings, diet: 'any', mealPrefs: { diet: 'vegan' } } })
        .settings.mealPrefs.diet,
    ).toBe('any');
  });
});
