// Phase L6 (logic): diet types, exclusion tags, the meal suggestions switch, protein guidance and the nutrients worth
// watching. Made-up plans and days only.
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cfg, putPlan, readDay } from '../../src/app/lib/docs.ts';
import { commit } from '../../src/app/lib/changes/dated.ts';
import { restoreFrom, profileText } from '../../src/app/lib/changes/files.ts';
import { saveMealPrefs } from '../../src/app/lib/changes/plan.ts';
import { dayCounts, weekStats } from '../../src/app/lib/plan.ts';
import { proteinWeek } from '../../src/app/lib/eat.ts';
import { foodTotals } from '../../src/app/lib/plan.ts';
import { shoppingList } from '../../src/app/lib/shopping.ts';
import {
  answersNow,
  dietNow,
  dietOn,
  nutrientsFor,
  proteinGuide,
  setDiet,
  setSuggestions,
  suggestionsOn,
} from '../../src/app/lib/diet.ts';
import {
  type Choices,
  chooseIdeas,
  ideaDiet,
  ideaFor,
  ideaPool,
  ideaWeek,
  type IdeaPrefs,
  loadIdeaPrefs,
  logAte,
  logIdea,
  mealRow,
  nextShuffle,
  pinFavourite,
  pinFlags,
  saveIdeaPrefs,
  shoppingIdeas,
} from '../../src/app/lib/mealweek.ts';
import { applyPatch } from '../../src/app/lib/planchange.ts';
import { buildPlan, defaultAnswers } from '../../src/app/lib/setup.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { defaultCfg, SLOTS } from '../../src/shared/model/defaults.ts';
import {
  cleanDiet,
  cleanMealTimes,
  type Diet,
  DIETS,
  EXCLUDES,
  FOOD_TAGS,
  type FoodTag,
  fitsDiet,
  ING_TAGS,
  legacyDiet,
  mealTags,
  nameTags,
  ownTags,
  whyNot,
} from '../../src/shared/model/diet.ts';
import { cleanHistory, versionOn, withHistory } from '../../src/shared/model/history.ts';
import { IDEA_LIBRARY, libMeal, MEAL_LIBRARY } from '../../src/shared/model/meals.ts';
import { mergePlan } from '../../src/shared/model/merge.ts';
import {
  NUTRIENTS,
  nutrientLines,
  PROTEIN_FOODS,
  PROTEIN_HIGH_LINE,
  PROTEIN_SNACKS,
  planKind,
  proteinFoods,
  proteinSuggestion,
} from '../../src/shared/model/nutrition.ts';
import { rotations } from '../../src/shared/model/rotations.ts';
import type { Cfg, Day, Slot } from '../../src/shared/model/types.ts';
import { cleanCfg, cleanDay } from '../../src/shared/model/validate.ts';
import { MON, useDocs } from '../fixtures.ts';

const TODAY = addD(MON, 16); // Wednesday of the plan's third week
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(`${TODAY}T10:00:00`));
});
afterEach(() => vi.useRealTimers());

/** An old plan as stored before diet types: no settings.diet, the answers as given. */
function oldPlan(answer: Diet = 'any'): Record<string, unknown> {
  const c = JSON.parse(JSON.stringify(defaultCfg())) as Cfg;
  delete (c.settings as Partial<Cfg['settings']>).diet;
  delete c.settings.mealTimes;
  c.settings.mealPrefs.diet = answer;
  return c as unknown as Record<string, unknown>;
}
/** Independent of the tags: words that name what each diet leaves out, as a second check on every name offered. */
const WORDS: Record<Diet, RegExp | null> = {
  any: null,
  pescatarian: /\b(chicken|beef|turkey|pork|bacon|ham|lamb|mince|sausages?|steak|gelatine)\b/i,
  vegetarian:
    /\b(chicken|beef|turkey|pork|bacon|ham|lamb|mince|sausages?|steak|gelatine|salmon|tuna|prawns?|fish|cod|mackerel|crab)\b/i,
  vegan:
    /\b(chicken|beef|turkey|pork|bacon|ham|lamb|mince|sausages?|steak|gelatine|salmon|tuna|prawns?|fish|cod|mackerel|crab|eggs?|omelette|cheese|cheddar|milk|yoghurt|skyr|butter|honey|whey|mayo(nnaise)?|cottage|cream)\b/i,
};
/** Allowed where the word is plainly the plant kind. */
const PLANT_OK =
  /\b(soya|oat|coconut|peanut|vegan) (milk|yoghurt|butter|drink)\b|\bsoya drink\b|\b(quorn|veggie|vegan) (mince|sausages?)\b/i;
const nameFits = (diet: Diet, n: string): boolean => {
  const re = WORDS[diet];
  return !re?.test(n.replace(PLANT_OK, ' '));
};

describe('diet types and their exclusion tags (research §4.1)', () => {
  it('leave out what the brief says, gelatine counting as meat', () => {
    expect(DIETS).toEqual(['vegetarian', 'vegan', 'pescatarian', 'any']);
    expect(EXCLUDES.any).toEqual([]);
    expect([...EXCLUDES.pescatarian].sort()).toEqual(['gelatine', 'meat', 'poultry']);
    expect([...EXCLUDES.vegetarian].sort()).toEqual(['fish', 'gelatine', 'meat', 'poultry', 'shellfish']);
    expect([...EXCLUDES.vegan].sort()).toEqual([...FOOD_TAGS].sort());
    expect(fitsDiet('vegetarian', ['egg', 'dairy', 'honey'])).toBe(true);
    expect(fitsDiet('vegan', ['honey'])).toBe(false);
    expect(whyNot('pescatarian', ['dairy', 'poultry'])).toBe('Has poultry');
    expect(whyNot('any', ['meat'])).toBeNull();
    expect(cleanDiet('carnivore')).toBeNull();
    expect([legacyDiet('vegan'), legacyDiet('any'), legacyDiet('pescatarian'), legacyDiet(undefined)]).toEqual([
      'vegan',
      'vegetarian',
      'vegetarian',
      'vegetarian',
    ]);
  });
  it('tag every built-in idea from its ingredients, agreeing with what the meal is and its allergens', () => {
    for (const m of IDEA_LIBRARY) {
      for (const i of m.ing) expect(Object.hasOwn(ING_TAGS, i[0]), `${i[0]} has tags`).toBe(true);
      const t = mealTags(m),
        has = (...x: FoodTag[]) => x.some((y) => t.includes(y));
      if (m.diet === 'meat') expect(has('meat', 'poultry'), m.id).toBe(true);
      if (m.diet === 'fish') expect([has('fish', 'shellfish'), has('meat', 'poultry')], m.id).toEqual([true, false]);
      if (m.diet === 'veg') expect(has('meat', 'poultry', 'fish', 'shellfish', 'gelatine'), m.id).toBe(false);
      if (m.diet === 'vegan') expect(t, m.id).toEqual([]);
      if (t.includes('dairy')) expect(m.allergens, m.id).toContain('milk');
      if (t.includes('egg')) expect(m.allergens, m.id).toContain('eggs');
      if (t.includes('fish')) expect(m.allergens, m.id).toContain('fish');
      if (t.includes('shellfish')) expect(m.allergens.some((a) => a === 'crustaceans' || a === 'molluscs')).toBe(true);
      expect(nameFits(m.diet === 'vegan' ? 'vegan' : m.diet === 'veg' ? 'vegetarian' : 'any', m.n), m.n).toBe(true);
    }
    expect(mealTags(libMeal('lib-yoghurt-honey') as never)).toEqual(['dairy', 'honey']);
    expect(mealTags(libMeal('lib-tuna-pasta') as never)).toEqual(['fish', 'egg']);
    // Cautious where a common product often has something: granola honey, mayonnaise egg, whey milk.
    expect(mealTags(libMeal('lib-yog-granola') as never)).toEqual(['dairy', 'honey']);
    expect(mealTags(libMeal('lib-whey-fruit') as never)).toEqual(['dairy']);
  });
  it('read the person’s own meals cautiously: a likely match leaves a meal out', () => {
    const table: [string, FoodTag[]][] = [
      ['Chicken or tofu salad wrap', ['poultry']],
      ['Veggie sausages and mash', []],
      ['Meat-free mince chilli', []],
      ['Quorn mince', ['egg']],
      ['Vegan cheese toastie', []],
      ['Chicken and vegan mayo wrap', ['poultry']],
      ['Lentil and beef chilli', ['meat']],
      ['Lentil bolognese', []],
      ['Spaghetti bolognese', ['meat']],
      ['Peanut butter on toast', []],
      ['Oat milk porridge', []],
      ['Dairy-free yoghurt', []],
      ['Egg-free pasta', []],
      ['Greek yoghurt with honey', ['dairy', 'honey']],
      ['Butternut squash soup', []],
      ['Prawn cocktail', ['shellfish']],
      ['Strawberry jelly', ['gelatine']],
      ['Vegetarian jelly', []],
      ['Protein shake and a piece of fruit', ['dairy']],
      ['Tuna mayo jacket', ['fish', 'egg']],
    ];
    for (const [n, tags] of table) expect(nameTags(n), n).toEqual(tags);
    // Allergens ticked add tags; a meal confirmed to have none of them takes no dairy, egg or fish from its name.
    expect(ownTags({ n: 'Leftovers', allergens: ['fish', 'milk', 'crustaceans'] })).toEqual([
      'fish',
      'shellfish',
      'dairy',
    ]);
    expect(ownTags({ n: 'Cheese and chicken melt', none: true })).toEqual(['poultry']);
    expect(ownTags({ n: 'Cheese and chicken melt', none: true, allergens: ['milk'] })).toEqual(['poultry', 'dairy']);
  });
});

describe('the diet type is stored, checked and moved over (validate.ts)', () => {
  it('a plan from before diet types is Vegetarian, or Vegan where that was the answer; the answers follow it', () => {
    for (const [answer, diet] of [
      ['any', 'vegetarian'],
      ['pescatarian', 'vegetarian'],
      ['vegetarian', 'vegetarian'],
      ['vegan', 'vegan'],
    ] as const) {
      const c = cleanCfg(oldPlan(answer));
      expect([c.settings.diet, c.settings.mealPrefs.diet]).toEqual([diet, diet]);
      expect(dietNow(c)).toBe(diet);
      // Saved once, it loads the same.
      expect(cleanCfg(JSON.parse(JSON.stringify(c)))).toEqual(c);
    }
    const chosen = cleanCfg({ ...defaultCfg(), settings: { ...defaultCfg().settings, diet: 'pescatarian' } });
    expect([chosen.settings.diet, chosen.settings.mealPrefs.diet]).toEqual(['pescatarian', 'pescatarian']);
    expect(cleanCfg({ ...defaultCfg(), settings: { ...defaultCfg().settings, diet: 'keto' } }).settings.diet).toBe(
      'vegetarian',
    );
    // A plan held in memory that was never cleaned reads the way an old plan would.
    expect(dietNow(oldPlan('vegan') as unknown as Cfg)).toBe('vegan');
  });
  it('keeps the meal times part and a meal’s tick time, dropping junk', () => {
    const c = cleanCfg({
      ...defaultCfg(),
      settings: {
        ...defaultCfg().settings,
        mealTimes: { v: 1, remind: { lunch: '12:30', dinner: '25:00', junk: '10:00' }, rough: { breakfast: '7:00' } },
      },
    });
    expect(c.settings.mealTimes).toEqual({ v: 1, remind: { lunch: '12:30' }, rough: {} });
    // Always there once this version has saved the plan (none set: empty), so a save without it is an older app's.
    expect(cleanCfg(defaultCfg()).settings.mealTimes).toEqual({ v: 1, remind: {}, rough: {} });
    expect(cleanCfg(oldPlan()).settings.mealTimes).toEqual({ v: 1, remind: {}, rough: {} });
    expect(cleanMealTimes({ v: 2, x: 1 })).toEqual({ v: 2, x: 1 });
    expect(cleanMealTimes({ v: 2, x: 'y'.repeat(5000) })).toBeUndefined();
    expect(cleanMealTimes('nope')).toBeUndefined();
    const d = cleanDay({
      meals: {
        lunch: { id: 'own', n: 'Soup', kcal: 300, p: 12, done: true, at: '13:05' },
        dinner: { id: 'own', n: 'Curry', kcal: 600, p: 30, done: true, at: '7pm' },
      },
    });
    expect(d.meals?.lunch?.at).toBe('13:05');
    expect(d.meals?.dinner && 'at' in d.meals.dinner).toBe(false);
  });
  it('the dated history keeps a diet change and cleans a strange one', () => {
    expect(cleanHistory({ v: 1, changes: [{ on: MON, before: { settings: { diet: 'vegan' } } }] })).toEqual({
      v: 1,
      changes: [{ on: MON, before: { settings: { diet: 'vegan' } } }],
    });
    expect(cleanHistory({ v: 1, changes: [{ on: MON, before: { settings: { diet: 'keto' } } }] })).toEqual({
      v: 1,
      changes: [{ on: MON, before: { settings: { diet: 'vegetarian' } } }],
    });
  });
});

describe('a Vegetarian plan from before offers exactly what it did (existing users)', () => {
  it('the same library ideas as the old vegetarian-only rule, plus only the new vegetarian protein snacks', () => {
    useDocs();
    putPlan(cleanCfg(oldPlan('any')));
    const prefs = { ...loadIdeaPrefs(cfg()).prefs, pins: [] };
    for (const s of SLOTS)
      for (const w of [1, 6]) {
        const now = ideaPool(cfg(), prefs, s, w)
            .filter((i) => i.from === 'library')
            .map((i) => i.id),
          old = MEAL_LIBRARY.filter((m) => m.slot === s && (m.diet === 'veg' || m.diet === 'vegan')).map((m) => m.id),
          added = now.filter((id) => !old.includes(id));
        expect(old.every((id) => now.includes(id) || cfg().meals[s].some((o) => o.id === id))).toBe(true);
        for (const id of added) {
          expect(id.startsWith('lib-pf-'), id).toBe(true);
          expect(['veg', 'vegan']).toContain(libMeal(id)?.diet);
        }
      }
  });
});

describe('the diet type is dated: a change applies from today, past days keep theirs', () => {
  const past: Record<string, Day> = {
    [addD(TODAY, -2)]: {
      meals: { lunch: { id: 'own', n: 'Bean soup', kcal: 300, p: 15, done: true } },
      food: [{ n: 'Yoghurt', kcal: 120, p: 10 }],
      t: { a: { m: 0, k: 'routine', l: 'Wake up' } },
    },
    [addD(TODAY, -9)]: { meals: { dinner: { id: 'own', n: 'Curry', kcal: 600, p: 25, done: true } } },
  };
  const figures = () =>
    Array.from({ length: 20 }, (_, i) => addD(MON, i))
      .filter((d) => d < TODAY)
      .map((d) => JSON.stringify([d, dayCounts(d), foodTotals(d), proteinWeek(d), weekStats(d)]));
  it('setDiet: from today; yesterday keeps Vegetarian; Undo puts it back; past figures never move', () => {
    useDocs(past);
    const before = figures();
    const r = setDiet(cfg(), 'pescatarian', TODAY);
    if (!r.ok) throw new Error(r.problem);
    expect(r.cfg.settings.mealPrefs.diet).toBe('pescatarian');
    const undo = commit(r);
    expect([dietOn(cfg(), addD(TODAY, -1)), dietOn(cfg(), TODAY), dietOn(cfg(), addD(TODAY, 5))]).toEqual([
      'vegetarian',
      'pescatarian',
      'pescatarian',
    ]);
    expect(versionOn(cfg(), MON).settings.diet).toBe('vegetarian');
    expect(figures()).toEqual(before);
    // A second change the same day merges; then Undo puts back both.
    commit(setDiet(cfg(), 'any', TODAY) as never);
    expect(dietOn(cfg(), addD(TODAY, -1))).toBe('vegetarian');
    expect(undo()).toBe("It has changed since, so it wasn't put back");
    const back = setDiet(cfg(), 'vegetarian', TODAY);
    commit(back as never);
    expect(dietNow(cfg())).toBe('vegetarian');
    expect(figures()).toEqual(before);
    expect(setDiet(cfg(), 'keto' as Diet, TODAY)).toMatchObject({ ok: false, reason: 'bad-diet' });
  });
  it('Undo of a diet change restores the diet and the answers', () => {
    useDocs(past);
    const c0 = structuredClone(cfg()),
      r = setDiet(cfg(), 'vegan', TODAY);
    if (!r.ok) throw new Error(r.problem);
    const back = applyPatch(r.cfg, r.undo);
    expect(back.settings.diet).toBe(c0.settings.diet);
    expect(back.settings.mealPrefs).toEqual(c0.settings.mealPrefs);
    expect('history' in back).toBe(false);
  });
  it('the meal preferences’ "What you eat" and the old answers sheet change the diet type, dated', () => {
    useDocs(past);
    const before = figures();
    commit(saveIdeaPrefs(cfg(), { ...loadIdeaPrefs(cfg()).prefs, diet: 'vegan' }, TODAY));
    expect([dietOn(cfg(), addD(TODAY, -1)), dietNow(cfg()), cfg().settings.mealPrefs.diet]).toEqual([
      'vegetarian',
      'vegan',
      'vegan',
    ]);
    saveMealPrefs({ ...cfg().settings.mealPrefs, diet: 'any' });
    expect([dietOn(cfg(), addD(TODAY, -1)), dietNow(cfg()), answersNow(cfg()).diet]).toEqual([
      'vegetarian',
      'any',
      'any',
    ]);
    expect(figures()).toEqual(before);
  });
  it('a setup file carries the diet; loading one over a plan keeps the person’s own (L6 r1 #6)', () => {
    useDocs(past);
    commit(setDiet(cfg(), 'pescatarian', addD(TODAY, -3)) as never);
    commit(setSuggestions(cfg(), false, addD(TODAY, -3)));
    const text = profileText(TODAY),
      file = JSON.parse(text) as { docs: { cfg: { data: Cfg } } };
    expect(file.docs.cfg.data.settings.diet).toBe('pescatarian');
    expect(file.docs.cfg.data.settings.show.mealIdeas).toBe(false);
    // Someone else's plan: Anything, with milk as an allergen and a lunch reminder. This person's diet, allergens and
    // meal times stay (as their start and exam dates do); the file's other answers come with it.
    file.docs.cfg.data.settings.diet = 'any';
    file.docs.cfg.data.settings.mealPrefs = {
      ...file.docs.cfg.data.settings.mealPrefs,
      allergens: ['milk'],
      avoid: 'rice',
    };
    file.docs.cfg.data.settings.mealTimes = { v: 1, remind: { lunch: '12:00' }, rough: {} };
    cfg().settings.mealPrefs.allergens = ['eggs'];
    expect(restoreFrom(JSON.stringify(file), TODAY)).toEqual({ ok: true, kind: 'setup' });
    expect([dietOn(cfg(), addD(TODAY, -5)), dietOn(cfg(), addD(TODAY, -1)), dietNow(cfg())]).toEqual([
      'vegetarian',
      'pescatarian',
      'pescatarian',
    ]);
    expect(cfg().settings.mealPrefs).toMatchObject({ diet: 'pescatarian', allergens: ['eggs'], avoid: 'rice' });
    expect(cfg().settings.mealTimes).toEqual({ v: 1, remind: {}, rough: {} });
  });
  it('sync keeps the other device’s past and this phone’s diet from today', () => {
    const base = cleanCfg(defaultCfg());
    const theirs = withHistory(base, { ...base, settings: { ...base.settings, diet: 'vegan' } }, addD(TODAY, -4)),
      mine = cleanCfg({ ...base, settings: { ...base.settings, diet: 'pescatarian' } }),
      merged = mergePlan(mine, theirs, TODAY);
    expect([dietOn(merged, addD(TODAY, -6)), dietOn(merged, addD(TODAY, -2)), dietOn(merged, TODAY)]).toEqual([
      'vegetarian',
      'vegan',
      'pescatarian',
    ]);
  });
  it('set-up asks the diet and whether to show meal suggestions', () => {
    const a = buildPlan({ ...defaultAnswers(), diet: 'vegan', mealIdeas: false });
    expect([a.settings.diet, a.settings.mealPrefs.diet, a.settings.show.mealIdeas]).toEqual(['vegan', 'vegan', false]);
    const b = buildPlan(defaultAnswers());
    expect([b.settings.diet, b.settings.show.mealIdeas]).toEqual(['vegetarian', undefined]);
    expect(suggestionsOn(b, TODAY)).toBe(true);
  });
});

/* ----- filtering ----- */
const OWN_NAMES = [
  'Chicken and leek pie',
  'Leek and potato pie',
  'Salmon and rice',
  'Prawn noodles',
  'Cheese omelette',
  'Veggie sausages and mash',
  'Beans on toast',
  'Greek yoghurt with honey',
  'Tofu stir-fry',
  'Strawberry jelly',
  'Tuna mayo jacket',
  'Quorn mince chilli',
  'Lentil bolognese',
];
const libIds = IDEA_LIBRARY.map((m) => m.id);
/** A plan with the diet given, some of the person's own options, pins of anything (as an older version might have
 *  stored them), and allergens and foods to avoid. */
function planFor(diet: Diet, own: string[], pins: { slot: Slot; id: string; days: number[] }[], more: object): Cfg {
  const c = defaultCfg();
  c.settings.start = MON;
  c.settings.diet = diet;
  c.settings.mealPrefs = { ...c.settings.mealPrefs, ...more, diet };
  own.forEach((n, i) => {
    const slot = SLOTS[i % 4] as Slot;
    c.meals[slot].push({ id: `own${i}`, n, kcal: 400, p: 20 });
  });
  (c.settings.mealPrefs as { ideas?: unknown }).ideas = {
    v: 1,
    quickWeekdays: false,
    protein: false,
    breakfast: 'any',
    pins,
  };
  return cleanCfg(c);
}
function ideaFits(c: Cfg, diet: Diet, id: string, n: string, slot: Slot): void {
  const lib = libMeal(id),
    own = c.meals[slot].find((o) => o.id === id),
    tags = lib ? mealTags(lib) : own ? ownTags(own) : [];
  expect(fitsDiet(diet, tags), `${diet}: ${n} (${tags.join(', ')})`).toBe(true);
  expect(nameFits(diet, n), `${diet}: ${n} by name`).toBe(true);
}

describe('never an idea the diet leaves out (property)', () => {
  it('over random diets, own meals, pins, stored choices, shuffles, dates and preferences', () => {
    const allIds = [...libIds, 'b1', 'b2', 'b3', 'l1', 'l2', 'l3', 'd1', 'd2', 'd3', 's1', 's2', 'out'];
    fc.assert(
      fc.property(
        fc.constantFrom(...DIETS),
        fc.constantFrom<Diet>(...DIETS),
        fc.subarray(OWN_NAMES),
        fc.array(
          fc.record({
            slot: fc.constantFrom<Slot>('breakfast', 'lunch', 'dinner', 'snack'),
            id: fc.oneof(fc.constantFrom(...allIds), fc.constantFrom('own0', 'own1', 'own2', 'own3', 'own4')),
            days: fc.subarray([0, 1, 2, 3, 4, 5, 6], { minLength: 1 }),
          }),
          { maxLength: 6 },
        ),
        fc.record({
          allergens: fc.subarray(['milk', 'eggs', 'gluten', 'fish'] as const),
          avoid: fc.constantFrom('', 'rice', 'beans'),
          budget: fc.constantFrom('tight', 'any'),
        }),
        fc.integer({ min: 0, max: 20 }),
        fc.integer({ min: 0, max: 9 }),
        (diet, given, own, pins, more, off, sh) => {
          const c = planFor(diet, own, pins, more),
            d = addD(MON, off),
            // Preferences as loaded, or as an older copy might hand them (a looser diet must never loosen the ideas).
            prefs: IdeaPrefs = { ...loadIdeaPrefs(c).prefs, diet: given },
            check = (id: string, n: string, slot: Slot) => ideaFits(c, diet, id, n, slot);
          expect(ideaDiet(c, prefs)).toBe(
            DIETS.indexOf(given) >= 0 && EXCLUDES[given].length > EXCLUDES[diet].length ? given : diet,
          );
          const forced: Choices = { v: 3, days: {} };
          for (const p of pins) ((forced.days[d] ??= {}).id ??= {})[p.slot] = p.id;
          let st = chooseIdeas(c, prefs, () => undefined, forced, d);
          for (let i = 0; i < sh % 3; i++) st = nextShuffle(c, prefs, () => undefined, st, d, addD(d, i), 'lunch');
          for (const s of SLOTS) {
            for (const i of ideaPool(c, prefs, s, 2)) check(i.id, i.n, s);
            const a = ideaFor(c, prefs, d, s, sh);
            if (a && !a.out) check(a.id, a.n, s);
            for (let k = 0; k < 7; k++) {
              const r = mealRow(c, prefs, () => undefined, addD(d, k), s, st);
              if (r.idea && !r.idea.out) check(r.idea.id, r.idea.n, s);
              const r2 = mealRow(c, prefs, () => undefined, addD(d, k), s, forced);
              if (r2.idea && !r2.idea.out) check(r2.idea.id, r2.idea.n, s);
            }
          }
          for (const row of ideaWeek(c, prefs, d, () => undefined, st).rows)
            for (const s of SLOTS) {
              const i = row.cells[s].idea;
              if (i && !i.out) check(i.id, i.n, s);
            }
          for (const x of shoppingIdeas(c, prefs, d, addD(d, 6), () => undefined, st)) {
            check(x.idea.id, x.idea.n, x.slot);
            for (const ing of libMeal(x.idea.id)?.ing ?? [])
              expect(fitsDiet(diet, ING_TAGS[ing[0]] ?? []), `${diet}: ${ing[0]}`).toBe(true);
          }
          // Ready-made weeks, from the answers as the plan keeps them.
          for (const r of rotations(c.settings.mealPrefs, c.settings.protein).list) {
            expect(fitsDiet(diet, r.tags), `${diet}: week ${r.id}`).toBe(true);
            for (const m of Object.values(r.meals).flat()) expect(nameFits(diet, m.n), m.n).toBe(true);
          }
        },
      ),
      { numRuns: 250 },
    );
  }, 60_000);
  it.each(DIETS)('the shopping list’s items carry tags, and none the diet leaves out (%s)', (diet) => {
    useDocs({}, (c) => {
      c.settings.diet = diet;
      c.settings.mealPrefs.diet = diet;
      c.meals.dinner = [];
      c.meals.lunch = [];
    });
    const l = shoppingList(TODAY),
      items = l.aisles.flatMap((a) => a.items);
    expect(items.length).toBeGreaterThan(0);
    for (const x of items) {
      expect(x.tags, x.name).toEqual(ING_TAGS[x.name]);
      expect(fitsDiet(diet, x.tags), `${diet}: ${x.name}`).toBe(true);
    }
    if (diet === 'vegan') expect(items.some((x) => x.tags.length)).toBe(false);
    if (diet === 'any') expect(items.some((x) => x.tags.includes('meat') || x.tags.includes('poultry'))).toBe(true);
  });
  it('Pescatarian and Anything bring the library’s fish and meat back (re-enabled), Vegan only plants', () => {
    const pool = (diet: Diet, s: Slot) => {
      const c = planFor(diet, [], [], {});
      return ideaPool(c, { ...loadIdeaPrefs(c).prefs, pins: [] }, s, 1)
        .filter((i) => i.from === 'library')
        .map((i) => libMeal(i.id)?.diet);
    };
    expect(pool('pescatarian', 'dinner')).toContain('fish');
    expect(pool('pescatarian', 'dinner')).not.toContain('meat');
    expect(pool('any', 'dinner')).toContain('meat');
    expect(pool('vegetarian', 'dinner').some((x) => x === 'meat' || x === 'fish')).toBe(false);
    expect(new Set(pool('vegan', 'dinner'))).toEqual(new Set(['vegan']));
    // The starter's "Chicken or tofu salad wrap" is an idea for Anything only.
    for (const diet of DIETS) {
      const c = planFor(diet, [], [], {});
      expect(
        ideaPool(c, { ...loadIdeaPrefs(c).prefs, pins: [] }, 'lunch', 1).some((i) => i.id === 'l1'),
        diet,
      ).toBe(diet === 'any');
    }
  });
});

describe('pins that no longer fit are kept and flagged, never deleted', () => {
  it('a fish pin on a Pescatarian plan: kept and flagged when Vegetarian, shown again when Pescatarian', () => {
    useDocs({}, (c) => {
      c.settings.diet = 'pescatarian';
      c.settings.mealPrefs.diet = 'pescatarian';
    });
    const salmon = 'lib-salmon-potatoes',
      pinned = pinFavourite(loadIdeaPrefs(cfg()).prefs, { slot: 'dinner', id: salmon, days: [3] }, cfg());
    const mine = (pins: { id: string }[]) => pins.filter((x) => x.id !== 'out');
    expect(mine(pinned.pins)).toEqual([{ slot: 'dinner', id: salmon, days: [3] }]);
    commit(saveIdeaPrefs(cfg(), pinned, TODAY));
    expect(mealRow(cfg(), loadIdeaPrefs(cfg()).prefs, readDay, TODAY, 'dinner').idea?.id).toBe(salmon);
    commit(setDiet(cfg(), 'vegetarian', TODAY) as never);
    const p = loadIdeaPrefs(cfg()).prefs;
    expect(mine(p.pins)).toEqual([{ slot: 'dinner', id: salmon, days: [3] }]);
    expect(pinFlags(cfg(), p)).toEqual([
      {
        pin: { slot: 'dinner', id: salmon, days: [3] },
        name: 'Salmon, new potatoes and broccoli',
        kind: 'diet',
        why: 'Has fish',
      },
    ]);
    const row = mealRow(cfg(), p, readDay, TODAY, 'dinner');
    expect(row.idea?.id).not.toBe(salmon);
    expect(row.idea?.from).not.toBe('pin');
    // Saving other preferences keeps it; a new pin the diet leaves out is refused.
    commit(saveIdeaPrefs(cfg(), { ...p, quickWeekdays: true }, TODAY));
    expect(mine(loadIdeaPrefs(cfg()).prefs.pins)).toHaveLength(1);
    expect(pinFavourite(p, { slot: 'lunch', id: 'lib-tuna-pasta', days: [1] }, cfg())).toEqual(p);
    commit(setDiet(cfg(), 'pescatarian', TODAY) as never);
    expect(pinFlags(cfg(), loadIdeaPrefs(cfg()).prefs)).toEqual([]);
    expect(mealRow(cfg(), loadIdeaPrefs(cfg()).prefs, readDay, TODAY, 'dinner').idea?.id).toBe(salmon);
  });
  it('flags allergens and meals that have gone too', () => {
    useDocs();
    const prefs: IdeaPrefs = {
      ...loadIdeaPrefs(cfg()).prefs,
      allergens: ['eggs'],
      pins: [
        { slot: 'breakfast', id: 'lib-eggs-toast', days: [1] },
        { slot: 'lunch', id: 'gone', days: [1] },
        { slot: 'dinner', id: 'out', days: [1] },
        { slot: 'snack', id: 'lib-edamame', days: [1] },
      ],
    };
    expect(pinFlags(cfg(), prefs).map((x) => [x.pin.id, x.kind, x.why])).toEqual([
      ['lib-eggs-toast', 'allergen', 'Has eggs'],
      ['gone', 'gone', 'No longer in your meals'],
    ]);
  });
});

describe('the "Meal suggestions" switch', () => {
  it('is on by default; off from today: no ideas, nothing stored, no shopping, logging still works; dated', () => {
    useDocs();
    expect(suggestionsOn(cfg(), TODAY)).toBe(true);
    const prefs = loadIdeaPrefs(cfg()).prefs;
    expect(mealRow(cfg(), prefs, readDay, TODAY, 'lunch').idea).not.toBeNull();
    const undo = commit(setSuggestions(cfg(), false, TODAY));
    expect([
      suggestionsOn(cfg(), addD(TODAY, -1)),
      suggestionsOn(cfg(), TODAY),
      suggestionsOn(cfg(), addD(TODAY, 3)),
    ]).toEqual([true, false, false]);
    for (const s of SLOTS)
      expect(mealRow(cfg(), prefs, readDay, TODAY, s)).toEqual({ logged: null, idea: null, quiet: true });
    expect(chooseIdeas(cfg(), prefs, readDay, { v: 3, days: {} }, TODAY)).toEqual({ v: 3, days: {} });
    expect(shoppingIdeas(cfg(), prefs, TODAY, addD(TODAY, 6), readDay)).toEqual([]);
    expect(shoppingList(TODAY).meals).toBe(0);
    expect(ideaWeek(cfg(), prefs, TODAY, readDay).shown).toBe(false);
    const r = logAte(cfg(), readDay, TODAY, { n: 'Soup', p: 12, slot: 'lunch' });
    expect(r.ok).toBe(true);
    commit(r as never);
    expect(mealRow(cfg(), prefs, readDay, TODAY, 'lunch').logged?.n).toBe('Soup');
    // Switching it off again is no change; Undo brings suggestions back.
    expect(setSuggestions(cfg(), false, TODAY).touches.cfg).toBe(false);
    expect(undo()).toBeUndefined();
    expect(suggestionsOn(cfg(), TODAY)).toBe(true);
    expect(cfg().settings.show.mealIdeas).toBeUndefined();
  });
});

describe('protein-rich foods from the research table', () => {
  it('are the brief’s USDA values, and pack-label foods carry no number', () => {
    const by = (id: string) => PROTEIN_FOODS.find((x) => x.id === id);
    expect(by('chicken')).toMatchObject({ per100: 31.0, portion: '120 g', perPortion: 37, fdc: 171477 });
    expect(by('salmon')).toMatchObject({ per100: 22.1, portion: '140 g', perPortion: 31, fdc: 175168 });
    expect(by('tofu')).toMatchObject({ per100: 17.3, perPortion: 17, fdc: 172475, tags: [] });
    expect(by('quinoa')).toMatchObject({ per100: 4.4, portion: '185 g', perPortion: 8, fdc: 168917 });
    expect(PROTEIN_FOODS).toHaveLength(29);
    for (const id of ['quorn', 'seitan', 'skyr', 'baked-beans', 'powder'])
      expect(by(id)).toMatchObject({ per100: null, perPortion: null, fdc: null });
    // Each figure per portion is the per-100 g figure for the portion, to the gram.
    for (const x of PROTEIN_FOODS) {
      if (x.per100 == null) continue;
      const g = Number(/(\d+) (?:g|ml)\)?$/.exec(x.portion)?.[1]);
      expect(Math.abs((x.per100 * g) / 100 - (x.perPortion ?? 0)), x.id).toBeLessThan(1);
    }
    expect(proteinFoods('vegan').map((x) => x.id)).not.toContain('eggs');
    expect(proteinFoods('pescatarian').map((x) => x.id)).toContain('cod');
    expect(proteinFoods('pescatarian').map((x) => x.id)).not.toContain('beef');
    expect(proteinFoods('vegan', ['soya']).map((x) => x.id)).not.toContain('tofu');
  });
  // Changed with the small fixes (11 Dec): most now have real calories (small-fixes.test.ts); tuna and skyr still don't.
  it('the snack ideas made from them use the table’s figures; one without calories logs protein only', () => {
    for (const s of PROTEIN_SNACKS) {
      expect(s.slot).toBe('snack');
      expect(s.noKcal).toBe(s.id === 'lib-pf-tuna' || s.id === 'lib-pf-skyr' ? true : undefined);
      if (!s.label)
        expect(
          PROTEIN_FOODS.some((f) => f.perPortion === s.p),
          s.id,
        ).toBe(true);
    }
    useDocs({}, (c) => {
      c.settings.diet = 'any';
    });
    const prefs = loadIdeaPrefs(cfg()).prefs,
      pool = ideaPool(cfg(), prefs, 'snack', 1),
      chicken = pool.find((i) => i.id === 'lib-pf-chicken'),
      tuna = pool.find((i) => i.id === 'lib-pf-tuna'),
      skyr = pool.find((i) => i.id === 'lib-pf-skyr');
    expect(chicken).toMatchObject({ p: 37, kcal: 185, tags: ['poultry'] });
    expect(chicken?.noKcal).toBeUndefined();
    expect(tuna).toMatchObject({ p: 19, noKcal: true, tags: ['fish'] });
    expect(skyr).toMatchObject({ label: true });
    const a = logIdea(cfg(), readDay, TODAY, 'snack', tuna as never);
    if (!a.ok) throw new Error(a.problem);
    expect(a.days[TODAY]?.meals?.snack).toMatchObject({ n: 'Tuna in water (100 g, drained)', p: 19, kcal: 0 });
    expect(a.days[TODAY]?.meals?.snack?.nomac).toBeUndefined();
    const c = logIdea(cfg(), readDay, TODAY, 'snack', chicken as never);
    if (!c.ok) throw new Error(c.problem);
    expect(c.days[TODAY]?.meals?.snack).toMatchObject({ n: 'Cold roast chicken breast (120 g)', p: 37, kcal: 185 });
    expect(c.days[TODAY]?.meals?.snack?.nokcal).toBeUndefined();
    const b = logIdea(cfg(), readDay, TODAY, 'snack', skyr as never);
    if (!b.ok) throw new Error(b.problem);
    expect(b.days[TODAY]?.meals?.snack).toMatchObject({ n: 'A pot of skyr', p: 0, kcal: 0, nomac: true });
    // Ready-made weeks leave them out.
    for (const r of rotations(answersNow(cfg()), 120).list)
      for (const m of Object.values(r.meals).flat()) expect(m.id.startsWith('lib-pf-')).toBe(false);
  });
});

describe('protein guidance only proposes', () => {
  it('1.6 g/kg for gym plans, 1.4 for cardio only, range 1.2 to 2.0, about 0.3 g/kg a meal', () => {
    expect(proteinSuggestion(70, 'gym', 100)).toEqual({
      perDay: 110,
      perKg: 1.6,
      lo: 85,
      hi: 140,
      perMeal: 20,
      current: 100,
      currentPerKg: 1.4,
      differs: true,
      high: false,
    });
    expect(proteinSuggestion(70, 'cardio')).toMatchObject({ perDay: 100, perKg: 1.4, current: null, differs: true });
    expect(proteinSuggestion(70, 'gym', 112)?.differs).toBe(false);
    expect(proteinSuggestion(70, 'gym', 160)?.high).toBe(true);
    expect(proteinSuggestion(70, 'gym', 140)?.high).toBe(false);
    expect(proteinSuggestion(70, 'none')).toBeNull();
    expect(proteinSuggestion(20, 'gym')).toBeNull();
    expect(proteinSuggestion(Number.NaN, 'gym')).toBeNull();
    expect([planKind(true, 3), planKind(true, 0, 2), planKind(true, 0), planKind(false, 3)]).toEqual([
      'gym',
      'cardio',
      'none',
      'none',
    ]);
    // No referral line (owner, 17 Dec).
    expect(PROTEIN_HIGH_LINE).not.toMatch(/GP|dietitian|pharmacist/);
  });
  it('never changes the target by itself', () => {
    useDocs();
    const before = JSON.stringify(cfg()),
      g = proteinGuide(cfg(), 80);
    expect(g).toMatchObject({ perDay: 130, current: 100, differs: true });
    expect(JSON.stringify(cfg())).toBe(before);
    fc.assert(
      fc.property(fc.double({ min: 0, max: 400, noNaN: true }), fc.constantFrom('gym', 'cardio', 'none'), (w, k) => {
        const c = defaultCfg(),
          copy = JSON.stringify(c);
        const r = proteinSuggestion(w, k as 'gym', c.settings.protein);
        expect(JSON.stringify(c)).toBe(copy);
        if (r) expect(r.perDay).toBeLessThanOrEqual(r.hi);
        if (r) expect(r.perDay).toBeGreaterThanOrEqual(r.lo);
      }),
    );
  });
});

describe('nutrients worth watching: short lines per diet (research §4.3)', () => {
  it('names what the brief lists for each diet, briefly and without lessons', () => {
    const keys = (d: Diet) => NUTRIENTS[d].map((x) => x.k);
    expect(keys('any')).toEqual(['vitd', 'omega3']);
    expect(keys('pescatarian')).toEqual(['vitd', 'omega3']);
    expect(keys('vegetarian')).toEqual(['vitd', 'b12', 'iron', 'omega3', 'zinc']);
    expect(keys('vegan')).toEqual(['vitd', 'b12', 'iron', 'calcium', 'omega3', 'iodine', 'zinc']);
    expect(NUTRIENTS.vegan[0]?.line).toMatch(/non-animal/);
    expect(nutrientLines('vegetarian')[1]).toBe('B12: Milk, cheese, eggs and fortified foods.');
    for (const d of DIETS)
      for (const l of nutrientLines(d)) {
        expect(l.length, l).toBeLessThanOrEqual(100);
        expect(l).not.toMatch(/\b(clean|guilt|cheat|detox|burn|bad food|junk|toxins?|superfood)\b/i);
      }
    expect(nutrientsFor('any').fishLine).toMatch(/oily fish/);
    expect(nutrientsFor('vegetarian').fishLine).toBeNull();
  });
});
