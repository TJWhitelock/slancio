// The recipe page and Add to a day (P5, 21 Dec; its sheet is Log it since food rework PR 3, test/recipes/logit.test.ts)
// and the shopping list's recipes (P6): the choices (version 4, a recipe per meal, still read until PR 5), what adding
// replaces and says first, Undo, the recipe as the meal's idea (offline, from this phone's
// copy), logging its figures, the phone's store of recipes (capped and pruned), the size picked for your portion with
// the same rules as the list, the page's words, and the shopping list merging recipe ingredients into whole packs.
// Made-up people and recipes only (the made-up export).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cfg, readDay } from '../../src/app/lib/docs.ts';
import { addRecipeTo, mealIdeas, rowFor, shuffleIdea } from '../../src/app/lib/ideas.ts';
import {
  addRecipe,
  type Choices,
  type IdeaPrefs,
  loadChoices,
  loadIdeaPrefs,
  logIdea,
  mealRow,
  nextShuffle,
  recipeCodes,
  recipeConflict,
  resetChoices,
} from '../../src/app/lib/mealweek.ts';
import {
  allergenLines,
  figures,
  metaLine,
  pageSizes,
  parseRecipe,
  type RecipeData,
  rendered,
} from '../../src/app/lib/recipepage.ts';
import {
  _rereadRecipesForTest,
  ideaOfRecipe,
  keepRecipe,
  keptCodes,
  keptRecipe,
  pruneRecipes,
  RECIPES_MAX,
} from '../../src/app/lib/recipestore.ts';
import { buyText, listText, shoppingList } from '../../src/app/lib/shopping.ts';
import { IDEAS, RECIPES } from '../../src/app/lib/storage.ts';
import { addD, dow, today } from '../../src/shared/model/dates.ts';
import { pickModerate, pickSize, saltCapCg, satFatCapDg } from '../../src/shared/recipes/rules.ts';
import type { Sizes } from '../../src/shared/recipes/types.ts';
import { LINE_MODERATE, LINE_PORTIONS, RECIPE_WORDS } from '../../src/shared/recipes/words.ts';
import { useDocs } from '../fixtures.ts';

interface EntryJ {
  code: string;
  body: unknown;
  sizes: unknown;
  sizes_nofloor?: unknown;
}
const DOC = JSON.parse(readFileSync(join(import.meta.dirname, 'export', 'made-up-export.json'), 'utf8')) as {
  recipes: EntryJ[];
};
/** A made-up recipe as the Worker gives it (GET /api/recipes/<code>), read as the app reads it. */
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
const T = today();
const her = (tweak: (c: ReturnType<typeof cfg>) => void = () => {}, days = {}): void =>
  useDocs(days, (c) => {
    c.settings.track.food = 'mfp';
    c.settings.track.kcal = true;
    c.settings.kcal = 2000;
    c.settings.protein = 120;
    c.settings.diet = 'any';
    c.settings.mealPrefs = { ...c.settings.mealPrefs, diet: 'any' };
    tweak(c);
  });
const prefs = (o: Partial<IdeaPrefs> = {}): IdeaPrefs => ({ ...loadIdeaPrefs(cfg()).prefs, pins: [], ...o });
const empty = (): Choices => ({ v: 4, days: {} });
const REC = { code: 't-basic-01', pct: 90, portions: 2 as const };

beforeEach(() => {
  vi.stubGlobal('localStorage', fakeStorage());
  _rereadRecipesForTest();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the choices, version 4: a recipe per meal', () => {
  it('reads a recipe per meal, drops one it cannot read, reads version 3 as it was, and leaves version 5 alone', () => {
    const raw = {
      v: 4,
      days: {
        [T]: {
          rec: {
            dinner: REC,
            lunch: { code: 't-x', pct: 100, portions: 3 },
            snack: { code: '__proto__', pct: 100, portions: 1 },
            breakfast: { code: 'a'.repeat(17), pct: 100, portions: 1 },
            tea: REC,
          },
        },
      },
    };
    expect(loadChoices(raw, T)).toEqual({ v: 4, days: { [T]: { rec: { dinner: REC } } } });
    expect(loadChoices({ v: 3, days: { [T]: { id: { lunch: 'l1' }, rec: { dinner: REC } } } }, T)).toEqual({
      v: 4,
      days: { [T]: { id: { lunch: 'l1' } } },
    });
    expect(loadChoices({ v: 5, days: {} }, T)).toBeNull();
  });

  it('adds a recipe from today to six days on only: days gone by and later days never change', () => {
    her();
    const p = prefs();
    expect(addRecipe(cfg(), p, empty(), T, addD(T, -1), 'dinner', REC)).toEqual(empty());
    expect(addRecipe(cfg(), p, empty(), T, addD(T, 7), 'dinner', REC)).toEqual(empty());
    expect(addRecipe(cfg(), p, empty(), T, addD(T, 6), 'dinner', REC).days[addD(T, 6)]?.rec?.dinner).toEqual(REC);
    // Anything that isn't a recipe choice is refused.
    expect(addRecipe(cfg(), p, empty(), T, T, 'dinner', { ...REC, portions: 3 as never })).toEqual(empty());
  });

  it('over eating out (chosen, or pinned), for that day only; a shuffle moves on from it; new preferences keep it', () => {
    her();
    const out: Choices = { v: 4, days: { [T]: { out: ['dinner'] } } };
    expect(addRecipe(cfg(), prefs(), out, T, T, 'dinner', REC).days[T]).toEqual({ rec: { dinner: REC } });
    const pinOut = prefs({ pins: [{ slot: 'dinner', id: 'out', days: [dow(T)] }] });
    expect(addRecipe(cfg(), pinOut, empty(), T, T, 'dinner', REC).days[T]).toEqual({
      in: ['dinner'],
      rec: { dinner: REC },
    });
    const st = addRecipe(cfg(), prefs(), empty(), T, T, 'dinner', REC);
    expect(nextShuffle(cfg(), prefs(), readDay, st, T, T, 'dinner').days[T]?.rec).toBeUndefined();
    expect(resetChoices(st, T).days[T]?.rec).toEqual({ dinner: REC });
    expect([...recipeCodes(st)]).toEqual(['t-basic-01']);
  });
});

describe('the recipe as the meal’s idea, from this phone’s copy', () => {
  it('shows its name and one portion’s figures of the size added, and logs those, carbs, fat and fibre too', () => {
    her();
    const r = recipe('t-basic-01');
    keepRecipe(r, new Set(['t-basic-01']));
    const st = addRecipe(cfg(), prefs(), empty(), T, T, 'dinner', REC);
    const row = mealRow(cfg(), prefs(), readDay, T, 'dinner', st);
    const size = r.sizes.stepper.find((s) => s.pct === 90);
    expect(row.idea).toMatchObject({
      n: 'Test bowl, every unit',
      from: 'recipe',
      kcal: size?.kcal,
      p: size?.protein,
      rec: REC,
    });
    const logged = logIdea(cfg(), readDay, T, 'dinner', row.idea as never);
    if (!logged.ok) throw new Error(logged.problem);
    const m = logged.days[T]?.meals?.dinner;
    const n = size?.nutrition;
    expect(m).toMatchObject({ n: 'Test bowl, every unit', kcal: size?.kcal, p: size?.protein, done: true });
    expect(m?.c).toBe(Math.round((n?.carbohydrate.value ?? 0) * 10) / 10);
    expect(m?.f).toBe(Math.round((n?.fat.value ?? 0) * 10) / 10);
    // Fibre is only "at least" for this bowl: not logged as a figure it isn't.
    expect(n?.fibre.value).toBeNull();
    expect(m?.fi).toBeUndefined();
  });

  it('is left out when the diet or allergies now leave it out, or this phone no longer has it', () => {
    her((c) => {
      c.settings.diet = 'vegetarian';
      c.settings.mealPrefs = { ...c.settings.mealPrefs, diet: 'vegetarian' };
    });
    keepRecipe(recipe('t-basic-01'), new Set(['t-basic-01']));
    const st = addRecipe(cfg(), prefs(), empty(), T, T, 'dinner', REC);
    expect(mealRow(cfg(), prefs(), readDay, T, 'dinner', st).idea?.from).not.toBe('recipe');
    her((c) => {
      c.settings.mealPrefs = { ...c.settings.mealPrefs, allergens: ['eggs'] };
    });
    expect(mealRow(cfg(), prefs({ allergens: ['eggs'] }), readDay, T, 'dinner', st).idea?.from).not.toBe('recipe');
    her();
    const other = addRecipe(cfg(), prefs(), empty(), T, T, 'dinner', { ...REC, code: 't-count-01' });
    expect(mealRow(cfg(), prefs(), readDay, T, 'dinner', other).idea?.from).not.toBe('recipe');
  });

  it('what adding replaces, said first: a meal logged already, another recipe, eating out, a pinned favourite', () => {
    her(() => {}, { [T]: { meals: { dinner: { id: 'own', n: 'Made-up omelette', kcal: 500, p: 30, done: true } } } });
    keepRecipe(recipe('t-basic-01'), new Set(['t-basic-01']));
    const p = prefs();
    expect(recipeConflict(cfg(), p, readDay, empty(), T, 'dinner')).toEqual({ k: 'logged', n: 'Made-up omelette' });
    const st = addRecipe(cfg(), p, empty(), T, addD(T, 1), 'lunch', REC);
    expect(recipeConflict(cfg(), p, readDay, st, addD(T, 1), 'lunch')).toEqual({
      k: 'recipe',
      n: 'Test bowl, every unit',
    });
    const out: Choices = { v: 4, days: { [addD(T, 2)]: { out: ['lunch'] } } };
    expect(recipeConflict(cfg(), p, readDay, out, addD(T, 2), 'lunch')).toEqual({ k: 'out' });
    const lib = mealRow(cfg(), p, readDay, addD(T, 3), 'lunch', null).idea;
    const pinned = prefs({ pins: [{ slot: 'lunch', id: lib?.id ?? '', days: [dow(addD(T, 3))] }] });
    expect(recipeConflict(cfg(), pinned, readDay, null, addD(T, 3), 'lunch')).toEqual({ k: 'pin', n: lib?.n });
    expect(recipeConflict(cfg(), p, readDay, null, addD(T, 4), 'lunch')).toBeNull();
  });

  it('adding keeps the page on the phone and the choice; Undo puts the choices back as they were', () => {
    her();
    const before = mealIdeas().st;
    const undo = addRecipeTo(T, 'dinner', REC, recipe('t-basic-01'));
    expect(undo).not.toBeNull();
    expect(JSON.parse(localStorage.getItem(IDEAS) ?? '{}').days[T].rec.dinner).toEqual(REC);
    expect(rowFor(T, 'dinner').idea?.n).toBe('Test bowl, every unit');
    // Offline: read again from storage alone.
    _rereadRecipesForTest();
    expect(keptRecipe('t-basic-01')?.body.name).toBe('Test bowl, every unit');
    expect(rowFor(T, 'dinner').idea?.from).toBe('recipe');
    undo?.();
    expect(mealIdeas().st).toEqual(before);
    shuffleIdea(T, 'dinner');
    expect(rowFor(T, 'dinner').idea?.from).not.toBe('recipe');
  });
});

describe('the phone’s store of recipes', () => {
  it(`keeps at most ${RECIPES_MAX}: the ones the choices use first, then the latest added`, () => {
    const base = recipe('t-count-01');
    const used = new Set(['t-use-a', 't-use-b']);
    for (let i = 0; i < RECIPES_MAX + 8; i++) {
      const code = i === 0 ? 't-use-a' : i === 1 ? 't-use-b' : `t-n-${String(i).padStart(2, '0')}`;
      keepRecipe({ ...base, code }, used, 1000 + i);
    }
    const codes = keptCodes();
    expect(codes).toHaveLength(RECIPES_MAX);
    expect(codes.slice(0, 2).sort()).toEqual(['t-use-a', 't-use-b']);
    expect(codes).toContain('t-n-37');
    expect(codes).not.toContain('t-n-02');
    pruneRecipes(new Set(['t-n-37']));
    expect(keptCodes()[0]).toBe('t-n-37');
    _rereadRecipesForTest();
    expect(keptCodes()).toHaveLength(RECIPES_MAX);
  });
  it('when storage is full, drops what the choices no longer use first; junk in storage reads as nothing', () => {
    let full = false;
    const s = fakeStorage(),
      set = s.setItem;
    s.setItem = (k: string, v: string) => {
      if (full && k === RECIPES && JSON.parse(v).list.length > 1) throw new Error('QuotaExceededError');
      set(k, v);
    };
    vi.stubGlobal('localStorage', s);
    keepRecipe(recipe('t-basic-01'), new Set(), 1);
    keepRecipe(recipe('t-count-01'), new Set(), 2);
    full = true;
    keepRecipe(recipe('t-pouch-01'), new Set(['t-pouch-01']), 3);
    expect(keptCodes()).toEqual(['t-pouch-01']);
    full = false;
    s.setItem(RECIPES, '{"v":1,"list":[{"r":{"code":"x"},"at":1},"junk"]}');
    _rereadRecipesForTest();
    expect(keptCodes()).toEqual([]);
  });
  it('an idea reads a size kept, even one only the sizes with no protein floor have', () => {
    keepRecipe(recipe('t-salty-01'), new Set());
    expect(ideaOfRecipe({ code: 't-salty-01', pct: 75, portions: 1 })?.kcal).toBe(
      recipe('t-salty-01').nofloor?.stepper[0]?.kcal,
    );
  });
});

describe('the recipe page', () => {
  it('picks your portion’s size with the list’s rules, and steps only through sizes within your caps', () => {
    her();
    for (const e of DOC.recipes) {
      const r = recipe(e.code),
        meal = r.body.meal,
        ps = pageSizes(r, meal);
      const caps = { saltCg: saltCapCg(meal, 4, false), satFatDg: satFatCapDg(meal, 4, 2000, false) };
      const full: Sizes = { ...r.sizes, evaluated: [] };
      const want = pickSize(full, ps.aim, caps);
      expect(ps.list[ps.at]?.pct, e.code).toBe(want?.size.pct ?? r.sizes.stepper[r.sizes.authored_index]?.pct);
      if (want) for (const s of ps.list) expect(s.salt_most_cg, e.code).toBeLessThanOrEqual(caps.saltCg ?? 200);
    }
  });
  it('says why this size: sized, closest with what stops it, an end of the sizes; nothing in between', () => {
    her();
    const ps = pageSizes(recipe('t-basic-01'), 'dinner');
    expect(ps.line(ps.at)?.t).toMatch(/^Sized for your dinner|^Closest to your dinner \(700 kcal\)/);
    if (ps.list.length > 2) {
      expect(ps.line(ps.list.length - 1)?.t ?? '').toMatch(/^Largest size|^Closest|^Sized/);
      expect(ps.line(0)?.t ?? '').toMatch(/^Smallest size|^Kept at|^Closest|^Sized/);
    }
  });
  it('with Moderate protein, the sizes with no protein floor, nearest the moderate share', () => {
    her((c) => {
      c.settings.foodPrefs = { moderateProtein: true };
      c.settings.calc = { born: 1990, height: 170, weight: 40, day: 'sit', sessions: 0, aim: 'keep' };
    });
    const r = recipe('t-salty-01'),
      ps = pageSizes(r, 'dinner');
    // 0.8 g per kg of 40 kg, dinner's 35%: 11.2 g.
    const want = pickModerate({ ...(r.nofloor as Sizes), evaluated: [] }, 112, { saltCg: 200, satFatDg: 77 });
    expect(ps.list[0]?.pct).toBe(75);
    expect(ps.list[ps.at]?.pct).toBe(want?.size.pct);
  });
  it('with Moderate protein, a snack too is sized by its moderate share, from the smallest size', () => {
    her((c) => {
      c.settings.foodPrefs = { moderateProtein: true };
      c.settings.calc = { born: 1990, height: 170, weight: 75, day: 'sit', sessions: 0, aim: 'keep' };
    });
    const r = recipe('t-modsnack-01'),
      ps = pageSizes(r, 'snack');
    // 0.8 g per kg of 75 kg, the snack's 10%: 6.0 g; the made-up snack's smallest size is 12 g.
    expect(ps.aim).toEqual({ by: 'protein', value: 6 });
    expect(ps.floorG).toBe(0);
    expect(ps.at).toBe(0);
    expect(ps.list[0]?.pct).toBe(r.sizes.stepper[0]?.pct);
    expect(ps.line(0)?.t).toBe(LINE_MODERATE);
  });
  it('a pre-training recipe ignores Moderate protein: sized by the meal’s calories from its own sizes, no moderate line', () => {
    her((c) => {
      c.settings.foodPrefs = { moderateProtein: true };
      c.settings.calc = { born: 1990, height: 170, weight: 75, day: 'sit', sessions: 0, aim: 'keep' };
    });
    const r = recipe('t-fuel-01'),
      ps = pageSizes(r, 'snack');
    // The snack's share of 2,000 kcal at 4 a day: 200 kcal, from the sizes with the floor, as with the switch off.
    expect(ps.aim).toEqual({ by: 'kcal', value: 200 });
    const caps = (m: 'snack' | 'dinner') => ({
      saltCg: saltCapCg(m, 4, false),
      satFatDg: satFatCapDg(m, 4, 2000, false),
    });
    const want = pickSize({ ...r.sizes, evaluated: [] }, { by: 'kcal', value: 200 }, caps('snack'));
    expect(ps.list[ps.at]?.pct).toBe(want?.size.pct);
    for (let i = 0; i < ps.list.length; i++) expect(ps.line(i)?.t ?? '').not.toBe(LINE_MODERATE);
    // The dinner with the 3 to 4 hour band too.
    const y = recipe('t-yield-01'),
      py = pageSizes(y, 'dinner');
    expect(py.aim).toEqual({ by: 'kcal', value: 700 });
    expect(py.list[py.at]?.pct).toBe(
      pickSize({ ...y.sizes, evaluated: [] }, { by: 'kcal', value: 700 }, caps('dinner'))?.size.pct,
    );
  });
  it('a pre-training recipe with calories off: as written for one, never pushed to its largest size by protein', () => {
    her((c) => {
      c.settings.track.kcal = false;
    });
    const r = recipe('t-fuel-01'),
      ps = pageSizes(r, 'snack');
    expect(ps.aim).toEqual({ by: 'none' });
    expect(ps.list[ps.at]?.pct).toBe(r.sizes.stepper[r.sizes.authored_index]?.pct);
    expect(ps.line(ps.at)?.t).toBe('As written for one.');
    // Any other recipe still takes the protein aim with calories off.
    expect(pageSizes(recipe('t-rule2-01'), 'snack').aim.by).toBe('protein');
  });
  it('every size over your share (Less salt tightened): the smallest, one line, never over 2 g salt, no Add', () => {
    her((c) => {
      c.settings.foodPrefs = { lessSalt: true };
    });
    const r = recipe('t-usalt-01');
    // Lunch's share of 5 g is 1.5 g; every size of this one is over it.
    expect(pickSize({ ...r.sizes, evaluated: [] }, { by: 'none' }, { saltCg: 150, satFatDg: null })).toBeNull();
    // A size over the hard 2.00 g limit is never stepped to (the import refuses one; this is a made-up copy).
    const last = r.sizes.stepper[r.sizes.stepper.length - 1];
    if (!last) throw new Error('no size');
    const salty: RecipeData = {
      ...r,
      sizes: { ...r.sizes, stepper: [...r.sizes.stepper, { ...last, pct: last.pct + 20, salt_most_cg: 230 }] },
    };
    const ps = pageSizes(salty, 'lunch');
    expect(ps.over).toBe(true);
    expect(ps.at).toBe(0);
    expect(ps.list.map((s) => s.pct)).toEqual(r.sizes.stepper.map((s) => s.pct));
    for (const s of ps.list) expect(s.salt_most_cg).toBeLessThanOrEqual(200);
    expect(ps.line(0)).toEqual({ t: 'Takes salt over your share for this meal.', sized: false });
    // Within the caps, nothing changes.
    expect(pageSizes(recipe('t-basic-01'), 'dinner').over).toBe(false);
  });
  it('the line under the title, the figures for one portion, the allergens and “Check labels”', () => {
    her();
    const r = recipe('t-basic-01');
    expect(metaLine(r.body)).toBe('25 min · Meat · Hob');
    const auth = r.sizes.stepper[r.sizes.authored_index];
    if (!auth) throw new Error('no size');
    const f = figures(auth, true);
    expect(f.map((x) => x.key)).toEqual(['kcal', 'protein', 'carbohydrate', 'fat', 'fibre', 'salt']);
    expect(f.find((x) => x.key === 'fibre')).toMatchObject({ label: 'fibre, at least' });
    expect(f.find((x) => x.key === 'salt')?.value).toBe('1.7 g');
    expect(figures(auth, false).map((x) => x.key)).not.toContain('kcal');
    expect(allergenLines(r.body, [])).toEqual({ contains: 'eggs, milk.', check: r.body.allergens.check_labels });
    expect(allergenLines(r.body, ['gluten']).check).toBe(
      'No gluten-containing ingredients as written. Check every label.',
    );
    expect(LINE_PORTIONS).toBe('Times and pan sizes are for one portion.');
    // Portions 2 and 4 cook more of the same size; the figures stay for one.
    const one = rendered(r, auth, 1),
      four = rendered(r, auth, 4);
    expect(four.ingredients.find((i) => i.key === 'beans')?.grams).toBeCloseTo(
      (one.ingredients.find((i) => i.key === 'beans')?.grams ?? 0) * 4,
      1,
    );
  });
  it('Log it’s words (food rework PR 3): where it goes and what it replaces', () => {
    expect(RECIPE_WORDS.logIt).toBe('Log it');
    expect(RECIPE_WORDS.logAs('today’s dinner')).toBe('Log as today’s dinner');
    expect(RECIPE_WORDS.replaces('Cheese omelette')).toBe('Replaces Cheese omelette.');
  });
});

// The list reads the meals with the phone's own preferences (mealIdeas), so the recipes are added with those too, as
// Add to a day does: the starter plan's Sunday dinner is a pinned Eating out, which a recipe added with no pins in its
// preferences does not take over (22 Dec: this failed every Saturday and Sunday, when today or tomorrow is a Sunday).
const own = (): IdeaPrefs => mealIdeas().prefs;
describe('the shopping list with recipes (P6)', () => {
  it('adds each ingredient at the size and portions added, merged by shop name and aisle, packs rounded up', () => {
    her();
    const r = recipe('t-basic-01');
    keepRecipe(r, new Set(['t-basic-01']));
    let st = addRecipe(cfg(), own(), empty(), T, T, 'dinner', { code: 't-basic-01', pct: 100, portions: 1 });
    st = addRecipe(cfg(), own(), st, T, addD(T, 1), 'dinner', { code: 't-basic-01', pct: 100, portions: 2 });
    localStorage.setItem(IDEAS, JSON.stringify(st));
    const l = shoppingList(T);
    const items = l.aisles.flatMap((a) => a.items.map((x) => ({ ...x, aisle: a.aisle })));
    const beans = items.find((x) => x.name === 'food G beans');
    const unit = (r.body.ingredients.find((i) => i.key === 'beans')?.unit ?? {}) as { share?: string; label?: string };
    expect(unit.label).toBe('400 g tin');
    // Three portions of a share each: rounded up to whole tins, with what is left over said.
    expect(beans?.aisle).toBe('cupboard');
    expect(buyText(beans as never)).toMatch(/^\d+ x 400 g tins?$/);
    const eggs = items.find((x) => x.name === 'food E eggs');
    expect(buyText(eggs as never)).toMatch(/^\d+ [a-z ]*eggs?$/);
    const grain = items.find((x) => x.name === 'food F grain');
    const g100 = r.sizes.stepper[r.sizes.authored_index]?.amounts.find((a) => a.key === 'grain')?.grams ?? 0;
    expect(grain?.amount).toBeCloseTo(g100 * 3, 1);
    expect(grain?.unit).toBe('g');
    expect(l.own.map((x) => x.name)).not.toContain('Test bowl, every unit');
    expect(listText(l, (a) => a)).toContain('- food G beans: ');
  });
  it('the left-over line names the share of the last pack', () => {
    her();
    const r = recipe('t-basic-01');
    keepRecipe(r, new Set(['t-basic-01']));
    const st = addRecipe(cfg(), own(), empty(), T, T, 'dinner', { code: 't-basic-01', pct: 100, portions: 1 });
    localStorage.setItem(IDEAS, JSON.stringify(st));
    const beans = shoppingList(T)
      .aisles.flatMap((a) => a.items)
      .find((x) => x.name === 'food G beans');
    expect(beans?.buy).toBe('1 x 400 g tin');
    expect(beans?.rest ?? '').toMatch(
      /^Left over: (half a|(a quarter|three-quarters|a third|two-thirds) of a) 400 g tin$/,
    );
  });
});
