// The recipe scaler and renderer (src/shared/recipes) give exactly the kitchen repo's answers. The golden fixtures in
// test/recipes/fixtures/ are made up (foods "Food A"..., recipes "Test bowl..."), written by the private kitchen repo's
// Python reference scaler (`python3 tools/scale.py --fixtures`) and copied here byte for byte.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { amountsOf, render, renderText } from '../../src/shared/recipes/render.ts';
import { choose, nutritionFor, Parsed, SALT_MAX_CG, sizes } from '../../src/shared/recipes/scale.ts';
import type { Food, RawUnit, RecipeV2, Size, Sizes } from '../../src/shared/recipes/types.ts';
import { rhu, Unit, UnitError } from '../../src/shared/recipes/units.ts';

const FIX = join(import.meta.dirname, 'fixtures');
const read = (p: string) => readFileSync(join(FIX, p), 'utf8');

// The fixtures as copied from the kitchen repo's tools/fixtures/ (main at 951df60, tool version 13, 21 Dec 2026; with
// test-bowl-pieces and its case from kitchen-batch-4 at fcaa960, 23 Dec 2026, the rest lines of pieces and meat with
// a yield note), pinned by sha256 in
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
    expect(Object.keys(PINNED)).toHaveLength(28);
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
    const st = sz.stepper,
      auth = st[sz.authored_index] as Size,
      first = st[0] as Size,
      last = st[st.length - 1] as Size;
    expect({
      authored: render(p, amountsOf(auth), 100, 1),
      smallest: render(p, amountsOf(first), first.pct, 1),
      largest: render(p, amountsOf(last), last.pct, 1),
      portions_2: render(p, amountsOf(auth), 100, 2),
      portions_4: render(p, amountsOf(auth), 100, 4),
    }).toStrictEqual(expected.render);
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

describe('the words added up to tool version 13 (the kitchen repo, 20-21 Dec 2026)', () => {
  const spoon = { kind: 'spoon', spoon: 'tsp', n: 1, g_per_tsp: 5 };
  it('reads over 4 tsp as tablespoons plus teaspoons, up to 4 tsp in teaspoons', () => {
    const u = new Unit(spoon);
    expect([16, 17, 40, 41, 48].map((a) => u.measure(a))).toEqual([
      '4 tsp',
      '1 tbsp plus 1 1/4 tsp',
      '3 tbsp plus 1 tsp',
      '3 tbsp plus 1 1/4 tsp',
      '4 tbsp',
    ]);
  });

  it('gives a litre or more to one decimal, "about" when rounded, and 1000 g or more in kg', () => {
    const ml = new Unit({ kind: 'ml', ml: 300, g_per_100ml: 100 });
    expect([999, 1000, 1200, 2760, 1050].map((a) => ml.measure(a))).toEqual([
      '999 ml',
      '1 litre',
      '1.2 litres',
      'about 2.8 litres',
      'about 1.1 litres',
    ]);
    const g = new Unit({ kind: 'grams', g: 500 });
    expect([99900, 100000, 104000, 150000].map((a) => g.measure(a))).toEqual(['999 g', '1 kg', '1.04 kg', '1.5 kg']);
  });

  it('counts packs in a pack note, gives whole packs as "1 x", and hides the note above a drained amount', () => {
    const tofu = new Unit({ kind: 'grams', g: 150, note: 'from a 280 g block' });
    expect(tofu.measure(30000)).toBe('300 g (from 2 x 280 g blocks)');
    expect(tofu.measure(28000)).toBe('1 x 280 g block');
    expect(tofu.measure(28000, false)).toBe('280 g');
    expect(tofu.measure(56000)).toBe('2 x 280 g blocks');
    const fish = new Unit({ kind: 'grams', g: 100, note: 'drained, from a 160 g tin' });
    expect([fish.measure(10000), fish.measure(12000)]).toEqual([
      '100 g (drained, from a 160 g tin)',
      '120 g (drained)',
    ]);
  });

  it('reads a spooned tin amount over 4 tbsp by weight or volume, or as whole tins', () => {
    const tom = new Unit({ kind: 'spoon', spoon: 'tbsp', n: 3, g_per_tbsp: 25, note: 'from a 400 g tin' });
    // 4 tbsp stays in spoons; 8 tbsp is 200 g; 16 tbsp is the whole 400 g tin.
    expect(tom.measure(48)).toBe('4 tbsp (from a 400 g tin)');
    expect(tom.measure(96)).toBe('200 g (from a 400 g tin)');
    expect(tom.measure(192)).toBe('1 x 400 g tin');
    expect(tom.measure(192, false)).toBe('a 400 g tin');
    const coco = new Unit({ kind: 'spoon', spoon: 'tbsp', n: 3, g_per_tbsp: 15, note: 'from a 400 ml tin' });
    expect(coco.measure(54)).toBe('about 70 ml (from a 400 ml tin)');
  });

  it('gives a handful in halves, and refuses a quarter handful', () => {
    const h = new Unit({ kind: 'piece', share: '1/2', piece_g: 30, word: 'handful', plural: 'handfuls' });
    expect(h.grid).toBe(6);
    expect(h.scale(h.base, 140, 100)).toBe(6);
    expect(h.scale(h.base, 150, 100)).toBe(12);
    expect(() => new Unit({ kind: 'piece', share: '1/4', piece_g: 30, word: 'handful', plural: 'handfuls' })).toThrow(
      'a handful is given in halves',
    );
  });

  it('rounds water and other amounts below 1 tbsp to whole teaspoons, at least 1', () => {
    const water = new Unit({ kind: 'spoon', spoon: 'tsp', n: 2 }, true);
    expect([water.scale(water.base, 75, 100), water.scale(water.base, 140, 100), water.scale(4, 10, 100)]).toEqual([
      8, 12, 4,
    ]);
    const salt = new Unit({ kind: 'spoon', spoon: 'tsp', n: 2, g_per_tsp: 5 });
    expect(salt.scale(salt.base, 140, 100)).toBe(11);
  });

  it('says "a 250 g pouch" for one whole pack in a step and "1 x 250 g pouch" in the list', () => {
    const pouch = new Unit({ kind: 'pack', share: '1', pack_g: 250, label: '250 g pouch' });
    expect([pouch.measure(12), pouch.measure(12, false)]).toEqual(['1 x 250 g pouch', 'a 250 g pouch']);
  });
});
