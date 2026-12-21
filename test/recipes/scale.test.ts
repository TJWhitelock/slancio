// The recipe scaler and renderer (src/shared/recipes) give exactly the kitchen repo's answers. The golden fixtures in
// test/recipes/fixtures/ are made up (foods "Food A"..., recipes "Test bowl..."), written by the private kitchen repo's
// Python reference scaler (`python3 tools/scale.py --fixtures`) and copied here byte for byte.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { amountsOf, previews, render, renderText } from '../../src/shared/recipes/render.ts';
import { choose, nutritionFor, Parsed, SALT_MAX_CG, sizes } from '../../src/shared/recipes/scale.ts';
import type { Food, RawUnit, RecipeV2, Size, Sizes } from '../../src/shared/recipes/types.ts';
import { rhu, Unit, UnitError } from '../../src/shared/recipes/units.ts';

const FIX = join(import.meta.dirname, 'fixtures');
const read = (p: string) => readFileSync(join(FIX, p), 'utf8');

// The fixtures as copied from the kitchen repo's tools/fixtures/ (commit 564c714, 20 Dec 2026), pinned by sha256 in
// scripts/recipe-fixtures.sha256 (kept out of test/ so the privacy test's key scan stays strict). When the Python scaler
// changes there, copy the folder again and rewrite that file in the same commit, so the two never drift:
//   cd test/recipes/fixtures && find . -type f | sed 's|^./||' | sort | xargs sha256sum > ../../../scripts/recipe-fixtures.sha256
// In a checkout beside the kitchen repo, `cd <kitchen repo>/tools/fixtures && sha256sum -c <that file>` shows drift.
const PINNED: Record<string, string> = Object.fromEntries(
  readFileSync(join(import.meta.dirname, '..', '..', 'scripts', 'recipe-fixtures.sha256'), 'utf8')
    .trim()
    .split('\n')
    .map((line) => {
      const m = /^([a-f0-9]{64}) {2}(\S+)$/.exec(line);
      if (!m) throw new Error(`bad line in recipe-fixtures.sha256: ${line}`);
      return [m[2], m[1]];
    }),
);

interface Case {
  recipe: string;
  floor_g: number;
  aims?: { aim: number; by?: 'kcal' | 'protein' }[];
  tokens?: { text: string; pct: number; portions?: number }[];
  refused?: { text: string; pct: number; portions?: number }[];
}
type FixtureIngredient = RecipeV2['ingredients'][number] & { cofid: string; cofid_name: string };
type FixtureRecipe = Omit<RecipeV2, 'ingredients'> & { ingredients: FixtureIngredient[] };

const foods: Food[] = JSON.parse(read('foods.json'));
const cases: Case[] = JSON.parse(read('cases.json'));
const foodOf = (code: string, name: string): Food => {
  const f = foods.find((x) => x.code === code && x.name === name);
  if (!f) throw new Error(`no made-up food ${code} ${name}`);
  return f;
};
const recipeOf = (name: string): FixtureRecipe => JSON.parse(read(`recipes/${name}.json`));
const foodsFor = (r: FixtureRecipe): Food[] => r.ingredients.map((i) => foodOf(i.cofid, i.cofid_name));

describe('the golden fixtures', () => {
  it('are the pinned copies of the kitchen repo fixtures, byte for byte', () => {
    const files = [
      'cases.json',
      'foods.json',
      ...['expected', 'recipes'].flatMap((d) => readdirSync(join(FIX, d)).map((n) => `${d}/${n}`)),
    ];
    expect(Object.keys(PINNED)).toHaveLength(20);
    expect(files.sort()).toEqual(Object.keys(PINNED).sort());
    for (const f of files)
      expect(
        createHash('sha256')
          .update(readFileSync(join(FIX, f)))
          .digest('hex'),
        f,
      ).toBe(PINNED[f]);
  });

  it('hold only made-up foods and recipes', () => {
    for (const f of foods) expect(f.code).toMatch(/^F-[A-Z]$/);
    for (const c of cases) expect(c.recipe).toMatch(/^test-bowl-/);
  });
});

describe.each(cases)('$recipe', (c) => {
  const recipe = recipeOf(c.recipe);
  const expected = JSON.parse(read(`expected/${c.recipe}.json`));
  const p = new Parsed(recipe);
  const sz: Sizes = sizes(p, nutritionFor(foodsFor(recipe)), c.floor_g);

  it('gives the same sizes, nutrition, stepper and limits as the Python scaler', () => {
    expect(p.errors).toEqual([]);
    expect(sz).toStrictEqual(expected.sizes);
  });

  it('renders the same ingredient lists and steps (as written, smallest, largest, Portions 2 and 4)', () => {
    expect(previews(p, sz)).toStrictEqual(expected.render);
    expect(sz.stepper.map((s) => render(p, amountsOf(s), s.pct, 1).steps)).toStrictEqual(expected.render_every_size);
  });

  it('chooses the same size for each aim, for the same reason', () => {
    const got = (c.aims ?? []).map((a) => {
      const [i, reason] = choose(sz, a.aim, a.by ?? 'kcal');
      const s = sz.stepper[i];
      return { by: a.by ?? 'kcal', aim: a.aim, pct: s?.pct, kcal: s?.kcal, reason };
    });
    expect(got).toStrictEqual(expected.choices);
  });

  it('fills step tokens the same way and refuses the same ones', () => {
    const at = (pct: number) => {
      const s = sz.stepper.find((x) => x.pct === pct);
      if (!s) throw new Error(`no size at ${pct}`);
      return amountsOf(s);
    };
    const tokens = (c.tokens ?? []).map((t) => ({
      text: t.text,
      pct: t.pct,
      portions: t.portions ?? 1,
      rendered: renderText(t.text, p, at(t.pct), t.pct, t.portions ?? 1),
    }));
    expect(tokens).toStrictEqual(expected.tokens);
    for (const t of c.refused ?? [])
      expect(() => renderText(t.text, p, at(t.pct), t.pct, t.portions ?? 1), t.text).toThrow(UnitError);
    expect((c.refused ?? []).length).toBe((expected.refused_tokens ?? []).length);
  });
});

// --- property tests: random made-up recipes ------------------------------------------------------------------------

const unitArb: fc.Arbitrary<RawUnit> = fc.oneof(
  fc.integer({ min: 1, max: 400 }).map((g) => ({ kind: 'grams', g })),
  fc
    .tuple(fc.integer({ min: 1, max: 4 }), fc.integer({ min: 20, max: 80 }))
    .map(([n, each]) => ({ kind: 'count', n, each_g: each, word: 'egg', plural: 'eggs' })),
  fc
    .tuple(fc.constantFrom('1/4', '1/3', '1/2', '2/3', '3/4', '1', '1 1/2'), fc.integer({ min: 20, max: 300 }))
    .map(([share, piece_g]) => ({ kind: 'piece', share, piece_g, word: 'pepper', plural: 'peppers' })),
  fc
    .tuple(fc.constantFrom('1/4', '1/3', '1/2', '1'), fc.integer({ min: 100, max: 400 }))
    .map(([share, pack_g]) => ({ kind: 'pack', share, pack_g, label: '400 g tin' })),
  fc
    .tuple(fc.constantFrom('tsp', 'tbsp'), fc.constantFrom(0.25, 0.5, 1, 1.5, 2, 3), fc.integer({ min: 1, max: 20 }))
    .map(([spoon, n, g]) => ({ kind: 'spoon', spoon, n, [spoon === 'tsp' ? 'g_per_tsp' : 'g_per_tbsp']: g })),
  fc.integer({ min: 10, max: 300 }).map((ml) => ({ kind: 'ml', ml, g_per_100ml: 103 })),
  fc.constant({ kind: 'pinch', g: 0.5 }),
  fc.integer({ min: 1, max: 30 }).map((g) => ({ kind: 'free', text: 'a handful', g })),
);
const recipeArb = fc
  .tuple(
    fc.array(fc.tuple(unitArb, fc.integer({ min: 0, max: foods.length - 1 })), { minLength: 1, maxLength: 6 }),
    fc.constantFrom(75, 80, 90, 100),
    fc.constantFrom(100, 110, 125, 150),
    fc.constantFrom(null, 5, 15, 25, 30),
  )
  .map(([ings, lo, hi, floor]) => ({
    recipe: {
      scale: { min: lo / 100, max: hi / 100 },
      ingredients: ings.map(([unit], i) => ({ key: `i${i}`, name: `food ${i}`, unit })),
    } satisfies RecipeV2,
    foods: ings.map(([, f]) => foods[f] as Food),
    floor,
  }));

describe('scaler properties (random made-up recipes)', () => {
  it('always keeps the authored size, exactly as written', () => {
    fc.assert(
      fc.property(recipeArb, ({ recipe, foods: fs, floor }) => {
        const sz = sizes(recipe, nutritionFor(fs), floor);
        const auth = sz.stepper[sz.authored_index];
        expect(auth?.authored).toBe(true);
        expect(auth?.pct).toBe(100);
        expect(sz.stepper.filter((s) => s.authored)).toHaveLength(1);
        expect(auth?.amounts.map((a) => a.amount)).toEqual(recipe.ingredients.map((i) => new Unit(i.unit).base));
      }),
      { seed: 20261221, numRuns: 300 },
    );
  });

  it('never offers a size over 2.00 g salt, outside 3/4 to 1 1/2, or under the floor when smaller', () => {
    fc.assert(
      fc.property(recipeArb, ({ recipe, foods: fs, floor }) => {
        const sz = sizes(recipe, nutritionFor(fs), floor);
        const auth = sz.stepper[sz.authored_index];
        const ak = auth?.kcal ?? 0;
        for (const s of sz.stepper) {
          if (s.authored) continue;
          expect(s.salt_most_cg).toBeLessThanOrEqual(SALT_MAX_CG);
          expect(s.pct).toBeGreaterThanOrEqual(75);
          expect(s.pct).toBeLessThanOrEqual(150);
          if (ak > 0 && s.kcal !== null) {
            expect(s.kcal * 100).toBeGreaterThanOrEqual(75 * ak);
            expect(s.kcal * 100).toBeLessThanOrEqual(150 * ak);
          }
          if (s.pct < 100 && floor !== null) expect(s.protein ?? 0).toBeGreaterThanOrEqual(floor);
        }
        // Sizes go up in order, each at least 5% apart in kcal.
        sz.stepper.slice(1).forEach((b, i) => {
          const a = sz.stepper[i] as Size;
          expect(b.pct).toBeGreaterThan(a.pct);
          expect((b.kcal ?? 0) * 100).toBeGreaterThanOrEqual((a.kcal ?? 0) * 105);
        });
        const [i] = choose(sz, 500);
        expect(i).toBeGreaterThanOrEqual(0);
        expect(i).toBeLessThan(sz.stepper.length);
      }),
      { seed: 20261222, numRuns: 300 },
    );
  });

  it('rounds whole numbers half up', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 10_000_000 }), fc.integer({ min: 1, max: 100_000 }), (a, b) => {
        const r = rhu(a, b);
        // r is the whole number nearest a/b, and an exact half goes up: r - 1/2 <= a/b < r + 1/2.
        expect(2 * a).toBeGreaterThanOrEqual((2 * r - 1) * b);
        expect(2 * a).toBeLessThan((2 * r + 1) * b);
      }),
      { seed: 20261223 },
    );
    expect([rhu(1, 2), rhu(3, 2), rhu(5, 2), rhu(5, 10), rhu(15, 10), rhu(14, 10)]).toEqual([1, 2, 3, 1, 2, 1]);
    expect(() => rhu(-1, 2)).toThrow();
    expect(() => rhu(1, 0)).toThrow();
  });

  it('rounds every scaled amount onto its unit grid', () => {
    fc.assert(
      fc.property(unitArb, fc.integer({ min: 75, max: 150 }), (raw, pct) => {
        const u = new Unit(raw);
        const a = u.scale(u.base, pct, 100);
        expect(Number.isInteger(a)).toBe(true);
        expect(a).toBeGreaterThan(0);
        if (u.kind === 'grams') expect(a % 100).toBe(0);
        if (u.kind === 'ml') expect(a % 5).toBe(0);
        if (u.kind === 'piece' || u.kind === 'pack') expect(a % u.grid).toBe(0);
        if (u.kind === 'spoon' && a >= 12) expect(a % 6).toBe(0);
        if (u.kind === 'pinch' || u.kind === 'free') expect(a).toBe(u.base);
      }),
      { seed: 20261224 },
    );
  });
});

describe('units refuse what the kitchen repo refuses', () => {
  it.each([
    [{ kind: 'grams', g: 1.005 }, 'finer than 0.01 g'],
    [{ kind: 'grams', g: 10, extra: 1 }, 'unexpected field'],
    [{ kind: 'count', n: 0, each_g: 50, word: 'egg', plural: 'eggs' }, 'whole number'],
    [{ kind: 'count', n: 2, each_g: 50, g: 100, word: 'egg', plural: 'eggs' }, 'exactly one'],
    [{ kind: 'piece', share: '1/5', piece_g: 100, word: 'x', plural: 'xs' }, 'quarters or thirds'],
    [{ kind: 'spoon', spoon: 'tsp', n: 0.1, g_per_tsp: 5 }, 'quarter teaspoons'],
    [{ kind: 'spoon', spoon: 'cup', n: 1, g_per_tsp: 5 }, 'tsp'],
    [{ kind: 'ml', ml: 2.5, g_per_100ml: 100 }, 'whole number'],
    [{ kind: 'free', g: 3 }, 'text'],
    [{ kind: 'cup', g: 3 }, 'kind'],
  ])('%j', (raw, why) => {
    expect(() => new Unit(raw)).toThrow(why);
  });
});
