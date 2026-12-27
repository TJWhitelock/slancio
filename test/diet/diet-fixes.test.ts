// L6-logic review round 1 (notes/reviews/L6-logic-r1.md): the name reading, explicit "Has meat" ticks, past days'
// ideas, calories not known, an older app's save and the nits. Made-up plans and days only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cfg, readDay } from '../../src/app/lib/docs.ts';
import { commit } from '../../src/app/lib/changes/dated.ts';
import { foodTotals } from '../../src/app/lib/plan.ts';
import { setDiet } from '../../src/app/lib/diet.ts';
import { mealClash, mealWindows } from '../../src/app/lib/mealtimes.ts';
import { ideaFor, ideaPool, loadIdeaPrefs, logAte, logIdea, mealRow } from '../../src/app/lib/mealweek.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { defaultCfg, SLOTS } from '../../src/shared/model/defaults.ts';
import { type Diet, fitsDiet, type FoodTag, nameTags, ownTags } from '../../src/shared/model/diet.ts';
import { libMeal } from '../../src/shared/model/meals.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { cleanCfg, cleanDay } from '../../src/shared/model/validate.ts';
import { MON, useDocs } from '../fixtures.ts';

const TODAY = addD(MON, 16);
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(`${TODAY}T13:10:00`));
});
afterEach(() => vi.useRealTimers());

/** A plan with own lunch options of these names, on a diet. */
function withOwn(diet: Diet, names: string[], more: Partial<Cfg['meals']['lunch'][number]> = {}): Cfg {
  const c = defaultCfg();
  c.settings.start = MON;
  c.settings.diet = diet;
  c.settings.mealPrefs.diet = diet;
  c.meals.lunch = names.map((n, i) => ({ id: `o${i}`, n, kcal: 400, p: 20, ...more }));
  return cleanCfg(c);
}
const offered = (c: Cfg) =>
  ideaPool(c, { ...loadIdeaPrefs(c).prefs, pins: [] }, 'lunch', 2)
    .filter((i) => i.from === 'own')
    .map((i) => i.n);

describe('#1 only substitute words make a food the plant kind', () => {
  const reviewer = [
    'Honey soy chicken',
    'Black bean beef',
    'Vegetable beef soup',
    'Mushroom chicken',
    'Lentil chicken curry',
    'Halloumi chicken wrap',
    'Soy salmon',
    'Tofu, chicken and rice',
    'Tofu / chicken bowl',
    'Tofu & chicken noodles',
  ];
  it('the reviewer’s names are never offered to a Vegetarian; the beef ones never to a Pescatarian', () => {
    expect(offered(withOwn('vegetarian', reviewer))).toEqual([]);
    const pesc = offered(withOwn('pescatarian', reviewer));
    expect(pesc).not.toContain('Black bean beef');
    expect(pesc).not.toContain('Honey soy chicken');
    expect(pesc).toContain('Soy salmon');
  });
  it('true substitutes still make it the plant kind, and plant foods do for dishes only', () => {
    const plant = [
      'Tofu chicken',
      'Veggie sausages and mash',
      'Vegan sausage roll',
      'Quorn mince chilli',
      'Meat-free mince bolognese',
      'No meat chilli',
      'Seitan steak',
      'Jackfruit pulled pork',
      'Plant-based burger',
      'Bean burger',
      'Lentil bolognese',
      'Vegetable lasagne',
      'Mushroom risotto',
    ];
    const t = Object.fromEntries(plant.map((n) => [n, nameTags(n)]));
    for (const n of plant)
      expect(
        t[n]?.some((x) => x === 'meat' || x === 'poultry' || x === 'fish'),
        n,
      ).toBe(false);
    expect(offered(withOwn('vegetarian', plant)).sort()).toEqual([...plant].sort());
  });
});

describe('#2 wider word lists, accents, and the person’s own "Has meat" ticks', () => {
  const table: [string, FoodTag[]][] = [
    ['Shellfish platter', ['fish', 'shellfish']],
    ['Monkfish curry', ['fish']],
    ['Swordfish steak', ['fish']],
    ['Catfish tacos', ['fish']],
    ['Scampi and chips', ['shellfish']],
    ['Salmon sushi', ['fish']],
    ['Paella', ['poultry', 'shellfish']],
    ['Vegetable paella', []],
    ['Pad thai', ['fish', 'egg']],
    ['Caesar salad', ['fish', 'egg', 'dairy']],
    ['Hot dog', ['meat']],
    ['Doner kebab', ['meat']],
    ['Lamb kofta', ['meat']],
    ['Keema peas', ['meat']],
    ['BBQ ribs', ['meat']],
    ['Pâté on toast', ['meat']],
    ['Haribo', ['gelatine']],
    ['Crème fraîche pasta', ['dairy']],
    ['Margherita pizza', ['dairy']],
    ['Pesto pasta', ['dairy']],
    ['Garlic naan', ['dairy']],
    ['Vegetable korma', ['dairy']],
    ['Pancakes', ['egg', 'dairy']],
    ['Chocolate cake', ['egg', 'dairy']],
    ['Rice cakes', []],
    ['Butter beans on toast', []],
    ['Vegan pizza', []],
  ];
  it.each(table)('%s', (n, tags) => {
    expect(nameTags(n)).toEqual(tags);
  });
  it('the person’s ticks are the answer for their own meal, even "none of these"; validated and kept', () => {
    expect(ownTags({ n: 'Mystery stew', has: ['meat'] })).toEqual(['meat']);
    expect(ownTags({ n: 'Chicken pie', has: [] })).toEqual([]);
    expect(ownTags({ n: 'Leftovers', has: ['fish'], allergens: ['milk'] })).toEqual(['fish', 'dairy']);
    const c = withOwn('vegetarian', ['Mystery stew']);
    expect(offered(c)).toEqual(['Mystery stew']);
    const ticked = cleanCfg({
      ...c,
      meals: {
        ...c.meals,
        lunch: [
          { ...c.meals.lunch[0], has: ['meat', 'bogus'] },
          { id: 'x', n: 'Fish pie', has: [] },
        ],
      },
    });
    expect(ticked.meals.lunch.map((o) => o.has)).toEqual([['meat'], []]);
    expect(offered(ticked)).toEqual(['Fish pie']);
    // Logged and kept with ticks.
    useDocs({}, (x) => {
      x.settings.diet = 'vegetarian';
    });
    const r = logAte(cfg(), readDay, TODAY, { n: 'Nan’s stew', p: 20, slot: 'lunch', keep: true, has: ['meat'] });
    expect(r.ok && r.cfg.meals.lunch.at(-1)).toMatchObject({ n: 'Nan’s stew', has: ['meat'] });
  });
});

describe('#3 a past day’s ideas follow that day’s diet', () => {
  it('after Vegetarian → Anything today, yesterday never offers meat; today can', () => {
    useDocs();
    commit(setDiet(cfg(), 'any', TODAY) as never);
    const prefs = loadIdeaPrefs(cfg()).prefs,
      yest = addD(TODAY, -1);
    for (const s of SLOTS) {
      for (const i of ideaPool(cfg(), prefs, s, 2, yest)) {
        const lib = libMeal(i.id);
        if (lib) expect(['veg', 'vegan'], i.id).toContain(lib.diet);
      }
      for (let n = 0; n < 12; n++) {
        const i = ideaFor(cfg(), prefs, yest, s, n),
          lib = i ? libMeal(i.id) : undefined;
        if (lib) expect(['veg', 'vegan'], `${s} ${n} ${i?.id}`).toContain(lib.diet);
      }
      const row = mealRow(cfg(), prefs, readDay, yest, s).idea,
        lib = row ? libMeal(row.id) : undefined;
      if (lib) expect(['veg', 'vegan']).toContain(lib.diet);
    }
    expect(ideaPool(cfg(), prefs, 'snack', 2, TODAY).some((i) => i.id === 'lib-pf-chicken')).toBe(true);
    expect(ideaPool(cfg(), prefs, 'snack', 2, yest).some((i) => i.id === 'lib-pf-chicken')).toBe(false);
  });
});

describe('#4 a protein snack whose calories aren’t known says so', () => {
  it('is logged with nokcal, and the day’s totals say calories are short', () => {
    useDocs({}, (x) => {
      x.settings.diet = 'any';
    });
    // Tuna since the small fixes (11 Dec): the other protein snacks have real calories now.
    const idea = ideaPool(cfg(), loadIdeaPrefs(cfg()).prefs, 'snack', 1).find((i) => i.id === 'lib-pf-tuna');
    if (!idea) throw new Error('no idea');
    const r = logIdea(cfg(), readDay, TODAY, 'snack', idea);
    if (!r.ok) throw new Error(r.problem);
    expect(r.days[TODAY]?.meals?.snack).toMatchObject({ p: 19, kcal: 0, nokcal: true });
    commit(r);
    expect(foodTotals(TODAY)).toMatchObject({ p: 19, est: true, nokcal: true });
    expect(cleanDay(readDay(TODAY)).meals?.snack?.nokcal).toBe(true);
    // A meal with its calories doesn't say so.
    const other = ideaPool(cfg(), loadIdeaPrefs(cfg()).prefs, 'lunch', 1)[0];
    if (!other) throw new Error('no idea');
    commit(logIdea(cfg(), readDay, TODAY, 'lunch', other) as never);
    expect(readDay(TODAY).meals?.lunch?.nokcal).toBeUndefined();
    expect(foodTotals(addD(TODAY, -1)).nokcal).toBeUndefined();
  });
});

describe('nits', () => {
  it('#7 "Contains none of these" never removes fish or meat found in the name', () => {
    expect(ownTags({ n: 'Tuna salad', none: true })).toEqual(['fish']);
    expect(ownTags({ n: 'Prawn and chicken stir-fry', none: true })).toEqual(['poultry', 'shellfish']);
    expect(ownTags({ n: 'Cheese omelette', none: true })).toEqual([]);
    expect(offered(withOwn('vegetarian', ['Tuna salad'], { none: true }))).toEqual([]);
  });
  it('#8 butter beans are not dairy', () => {
    expect(fitsDiet('vegan', nameTags('Butter bean stew'))).toBe(true);
    expect(nameTags('Buttered toast')).toEqual(['dairy']);
  });
  it('#9 changing what a logged meal was keeps when it was had', () => {
    useDocs();
    commit(logAte(cfg(), readDay, TODAY, { n: 'Soup', p: 12, slot: 'lunch' }, { at: '12:40' }) as never);
    const r = logAte(cfg(), readDay, TODAY, { n: 'Soup and bread', p: 15, slot: 'lunch' }, { at: '13:10' });
    expect(r.ok && r.days[TODAY]?.meals?.lunch).toMatchObject({ n: 'Soup and bread', at: '12:40' });
  });
  it('#10 an early session before breakfast doesn’t clash; one straight after it does', () => {
    const w = mealWindows([{ id: 'a', s: '06:00', e: '', label: 'Wake up', kind: 'note' }]);
    expect(w.breakfast).toEqual({ s: '06:00', e: '07:30' });
    expect(mealClash('06:15', '07:00', w, 60)).toBeNull();
    expect(mealClash('07:45', '08:30', w, 60)).toBe('breakfast');
    expect(mealClash('09:00', '10:00', w, 60)).toBeNull();
    expect(mealClash('12:30', '13:00', w)).toBe('lunch');
  });
});
