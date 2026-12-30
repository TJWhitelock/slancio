// The import check (src/shared/recipes/exportcheck.ts) passes a good export and refuses the whole file for any
// problem. test/recipes/export/made-up-export.json is shaped exactly like the kitchen repo's export: it was written by
// that repo's tools/export.py (build_entry) from its made-up fixture recipes ("Test bowl...", foods "Food A"...), with
// stand-in briefs and review records. Each entry's sizes_nofloor (the sizes with the protein floor at 0, added to the
// export on 21 Dec) was worked out by that repo's Python scaler at the same tool version as the hash-pinned fixtures
// (check.sizes_without_floor). Rewritten at tool version 13 from the made-up fixtures as now copied (ten of them: the
// fixed-dish and free-only bowls stay out), so the pack, litre, handful and yield words go through the import check.
// Moved to tool version 14 (23 Dec) by hand: the version and made-up "Also leave out" tags on each row and page, the
// only change tool 14 makes to an entry's shape (its scaler and words are unchanged). Its cofid_sha256 is left out (a
// long hex run would trip the privacy test's key scan); the test adds a made-up one. Moved to tool version 15 (25 Dec)
// by hand: the version and a made-up `main_protein` on each search row (a key or null; not on the page).
import { readFileSync } from 'node:fs';
import { PROTEIN_KEYS, PROTEINS } from '../../src/shared/recipes/browse.ts';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BANNED_FOODS,
  checkExport,
  MAX_RECIPES,
  sameJson,
  TOOL_VERSION,
} from '../../src/shared/recipes/exportcheck.ts';

interface SizeJ {
  pct: number;
  kcal: number;
  salt_most_cg: number;
  amounts: { key: string; amount: number }[];
  nutrition: Record<string, { value: number | null }>;
}
interface IngJ {
  key: string;
  name: string;
  shop: string;
  unit: Record<string, unknown>;
  food: { per_100g: Record<string, string | null> };
}
interface EntryJ {
  code: string;
  row: Record<string, unknown> & { code: string; allergens: string[] };
  body: Record<string, unknown> & {
    code: string;
    name: string;
    steps: string[];
    storage: string;
    rest: Record<string, string>;
    ingredients: IngJ[];
    measures: { measure: string }[];
    nutrition_per_serving: Record<string, { value: number | null }>;
    allergens: { contains: string[]; labels: string[] };
  };
  sizes: { floor_g: number | null; stepper: SizeJ[] };
  /** The sizes with the protein floor at 0, for Moderate protein (optional in the export). */
  sizes_nofloor?: { floor_g: number | null; stepper: SizeJ[] };
}
interface DocJ extends Record<string, unknown> {
  count: number;
  recipes: EntryJ[];
}

const BASE: DocJ = {
  ...JSON.parse(readFileSync(join(import.meta.dirname, 'export', 'made-up-export.json'), 'utf8')),
  cofid_sha256: 'ab'.repeat(32),
};
/** The item at i (from the end when negative), which the test needs to be there. */
const nth = <T>(a: (T | undefined)[], i: number): T => {
  const x = a.at(i);
  if (x === undefined) throw new Error(`nothing at ${i}`);
  return x;
};
const entry = (d: DocJ, code = 't-basic-01'): EntryJ => {
  const e = d.recipes.find((r) => r.code === code);
  if (!e) throw new Error(code);
  return e;
};
/** The check's answer for a changed copy of the made-up export. */
function refusedFor(change: (d: DocJ) => void): string[] {
  const d: DocJ = structuredClone(BASE);
  change(d);
  const res = checkExport(d);
  return res.ok ? [] : res.problems;
}
const setCode = (d: DocJ, code: string) => {
  const e = entry(d);
  e.code = code;
  e.row.code = code;
  e.body.code = code;
};

describe('a good export', () => {
  it('passes, with every size worked out again by the TypeScript scaler', () => {
    const res = checkExport(BASE);
    expect(res.ok ? [] : res.problems).toEqual([]);
    expect(res.ok && res.recipes.map((r) => r.code)).toEqual([
      't-basic-01',
      't-count-01',
      't-narrow-01',
      't-packs-01',
      't-pouch-01',
      't-rule2-01',
      't-salty-01',
      't-usalt-01',
      't-words-01',
      't-yield-01',
      't-moddin-01',
      't-modsnack-01',
      't-fuel-01',
    ]);
  });

  it("carries each recipe's cuisine, dish family and pre-training band (null when none) on the row and the page", () => {
    const res = checkExport(BASE);
    if (!res.ok) throw new Error(res.problems.join('\n'));
    for (const r of res.recipes) {
      expect(r.row.cuisine).toBeTypeOf('string');
      expect(r.row.family).toBeTypeOf('string');
      expect(Object.hasOwn(r.row, 'fuel')).toBe(true);
      for (const k of ['cuisine', 'family', 'fuel'] as const) expect(r.body[k]).toEqual(r.row[k]);
    }
    expect(res.recipes.filter((r) => r.row.fuel !== null).map((r) => [r.code, r.row.meal, r.row.fuel])).toEqual([
      ['t-yield-01', 'dinner', 'meal-3-4h'],
      ['t-fuel-01', 'snack', 'snack-1-3h'],
    ]);
  });

  it("takes every one of the kitchen's 24 main protein keys, Vegetarian sausages straight after Quorn", () => {
    expect(PROTEIN_KEYS).toHaveLength(24);
    expect(PROTEIN_KEYS.slice(PROTEIN_KEYS.indexOf('quorn'), PROTEIN_KEYS.indexOf('quorn') + 2)).toEqual([
      'quorn',
      'veg-sausages',
    ]);
    expect(PROTEINS['veg-sausages']).toBe('Vegetarian sausages');
    for (const k of PROTEIN_KEYS)
      expect(
        refusedFor((d) => void (entry(d).row.main_protein = k)),
        k,
      ).toEqual([]);
  });
  it("carries each recipe's main protein on the search row only: one of the kitchen's keys, or null", () => {
    const res = checkExport(BASE);
    if (!res.ok) throw new Error(res.problems.join('\n'));
    for (const r of res.recipes) {
      expect(Object.hasOwn(r.row, 'main_protein')).toBe(true);
      expect(Object.hasOwn(r.body, 'main_protein')).toBe(false);
    }
    expect(res.recipes.filter((r) => r.row.meal === 'dinner').map((r) => [r.code, r.row.main_protein])).toEqual([
      ['t-basic-01', 'chicken'],
      ['t-count-01', 'beef'],
      ['t-packs-01', 'pork'],
      ['t-pouch-01', 'chicken'],
      ['t-salty-01', 'lamb'],
      ['t-words-01', 'chicken'],
      ['t-yield-01', 'pork'],
      ['t-moddin-01', 'beef'],
    ]);
    expect(res.recipes.filter((r) => r.row.main_protein === null).map((r) => r.code)).toEqual([
      't-modsnack-01',
      't-fuel-01',
    ]);
  });

  it('takes a moderate-protein recipe: no protein floor (0), so its sizes are its sizes with no floor', () => {
    const res = checkExport(BASE);
    if (!res.ok) throw new Error(res.problems.join('\n'));
    // A pre-training recipe is listed by its band, whatever its floor (t-fuel-01 has none too).
    const mod = res.recipes.filter((r) => r.row.protein_floor_g === 0 && r.row.fuel === null);
    expect(mod.map((r) => [r.code, r.row.meal])).toEqual([
      ['t-moddin-01', 'dinner'],
      ['t-modsnack-01', 'snack'],
    ]);
    for (const r of mod) {
      expect(r.sizes.floor_g).toBe(0);
      expect(r.sizes_nofloor).toEqual(r.sizes);
    }
    // Every other made-up recipe keeps a floor.
    expect(res.recipes.filter((r) => r.row.protein_floor_g !== 0).every((r) => (r.sizes.floor_g ?? 0) > 0)).toBe(true);
  });

  it('is at the tool version the TypeScript side implements, with its pack, litre and handful words', () => {
    expect(BASE.tool_version).toBe(TOOL_VERSION);
    expect(TOOL_VERSION).toBe('15');
    const measures = (code: string) => entry(BASE, code).body.measures.map((m) => m.measure);
    expect(measures('t-packs-01')).toContain('100 g (from a 400 g tin)');
    expect(measures('t-words-01')).toContain('2 handfuls');
    expect(measures('t-yield-01')).toContain('120 g (drained; a 400 g tin gives about 240 g)');
  });

  it('has sizes_nofloor (the sizes with the protein floor at 0) on every entry, some going below the floor', () => {
    for (const e of BASE.recipes) expect(e.sizes_nofloor?.floor_g).toBe(0);
    const lower = BASE.recipes.filter(
      (e) => (e.sizes_nofloor?.stepper[0]?.pct ?? 999) < (e.sizes.stepper[0]?.pct ?? 0),
    );
    expect(lower.map((e) => e.code)).toEqual(['t-narrow-01', 't-rule2-01', 't-salty-01', 't-usalt-01', 't-yield-01']);
  });

  it('still passes without sizes_nofloor (it is optional), and keeps it on each entry when given', () => {
    const d: DocJ = structuredClone(BASE);
    for (const e of d.recipes) delete e.sizes_nofloor;
    const res = checkExport(d);
    expect(res.ok ? [] : res.problems).toEqual([]);
    const full = checkExport(BASE);
    expect(full.ok && full.recipes.find((r) => r.code === 't-salty-01')?.sizes_nofloor?.stepper[0]?.pct).toBe(75);
  });

  it("takes the kitchen's ['none'] equipment (a no-cook recipe) and hands it on as an empty list", () => {
    const d: DocJ = structuredClone(BASE);
    entry(d).row.equipment = ['none'];
    entry(d).body.equipment = ['none'];
    const res = checkExport(d);
    expect(res.ok ? [] : res.problems).toEqual([]);
    const got = res.ok ? res.recipes.find((r) => r.code === 't-basic-01') : undefined;
    expect([got?.row.equipment, got?.body.equipment]).toEqual([[], []]);
    expect(entry(d).row.equipment).toEqual(['none']);
  });

  it("takes a food value with a float's 17 digits, as the kitchen writes some worked-out CoFID figures", () => {
    const at = (v: string) =>
      refusedFor((d) => void (nth(entry(d).body.ingredients, 0).food.per_100g.fibre = v)).join('\n');
    // The value changes the nutrition, so the sizes differ; the cell itself is fine.
    expect(at('0.39999999999999997')).not.toContain('must be a number as text');
    expect(at('0.399999999999999970000000')).toContain('must be a number as text');
  });

  it('is made up: test foods and test bowls only', () => {
    for (const e of BASE.recipes) {
      expect(e.body.name).toMatch(/^Test bowl/);
      for (const i of e.body.ingredients) expect((i.food as unknown as { code: string }).code).toMatch(/^F-[A-Z]$/);
    }
  });

  it('compares JSON values whatever the key order, and 46.0 is 46', () => {
    expect(sameJson({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 })).toBe(true);
    expect(sameJson(JSON.parse('{"x": 46.0}'), { x: 46 })).toBe(true);
    expect(sameJson({ a: 1 }, { a: 1, b: 2 })).toBe(false);
    expect(sameJson([1, 2], [2, 1])).toBe(false);
    expect(sameJson(null, {})).toBe(false);
  });
});

describe('another tool version', () => {
  it('is refused for its version alone: the fields are checked as tool version 15 writes them (beta: no older exports)', () => {
    for (const v of ['7', '14', '16']) {
      const d = structuredClone(BASE);
      d.tool_version = v;
      const r = checkExport(d);
      expect(r.ok ? [] : r.problems).toEqual([
        `file.tool_version: is ${v}, but this app reads exports from tool version 15 only (its scaler and words match that version of the kitchen's tools exactly)`,
      ]);
    }
  });
});

describe('the whole file is refused for', () => {
  const cases: [string, (d: DocJ) => void, string][] = [
    ['an unexpected top-level field', (d) => void (d.extra = 1), 'unexpected field(s) extra'],
    ['a missing row field', (d) => void delete entry(d).row.kcal, 'missing field(s) kcal'],
    ['an unexpected row field', (d) => void (entry(d).row.secret = 'x'), 'unexpected field(s) secret'],
    ['an unexpected body field', (d) => void (entry(d).body.html = 'x'), 'unexpected field(s) html'],
    [
      'an unexpected ingredient field',
      (d) => void ((entry(d).body.ingredients[0] as unknown as Record<string, unknown>).x = 1),
      'unexpected field(s) x',
    ],
    [
      'an unexpected unit field',
      (d) => void (nth(entry(d).body.ingredients, 0).unit.colour = 'red'),
      'unexpected field(s) colour',
    ],
    ['a wrong export format', (d) => void (d.export_format = 2), 'export_format'],
    ['a wrong recipe format', (d) => void (d.recipe_format = 1), 'recipe_format'],
    [
      'the tool version before',
      (d) => void (d.tool_version = '14'),
      'file.tool_version: is 14, but this app reads exports from tool version 15 only',
    ],
    [
      'the scaler at tool version 7',
      (d) => void (d.tool_version = '7'),
      'file.tool_version: is 7, but this app reads exports from tool version 15 only',
    ],
    [
      'a newer tool version',
      (d) => void (d.tool_version = '16'),
      'file.tool_version: is 16, but this app reads exports from tool version 15 only',
    ],
    [
      'a tool version that is not text',
      (d) => void (d.tool_version = 15),
      'file.tool_version: must be a version number',
    ],
    [
      'a search row without its tags (every entry has them)',
      (d) => void delete entry(d).row.tags,
      'recipes[0].row: missing field(s) tags',
    ],
    ['a page without its tags', (d) => void delete entry(d).body.tags, 'recipes[0].body: missing field(s) tags'],
    [
      "tags out of the kitchen's order (pork, beef, alcohol, allium)",
      (d) => {
        entry(d).row.tags = ['allium', 'pork'];
        entry(d).body.tags = ['allium', 'pork'];
      },
      'recipes[0].row.tags: must be in the order pork, beef, alcohol, allium',
    ],
    ['a search row without its cuisine', (d) => void delete entry(d).row.cuisine, 'row: missing field(s) cuisine'],
    [
      'a search row without its main protein (null when none, never left out)',
      (d) => void delete entry(d).row.main_protein,
      'row: missing field(s) main_protein',
    ],
    [
      'a main protein not on the list',
      (d) => void (entry(d).row.main_protein = 'martian'),
      'row.main_protein: must be one of',
    ],
    [
      'a main protein on the page',
      (d) => void (entry(d).body.main_protein = 'chicken'),
      'body: unexpected field(s) main_protein',
    ],
    ['a page without its family', (d) => void delete entry(d).body.family, 'body: missing field(s) family'],
    [
      'no fuel key at all (null when none, never left out)',
      (d) => void delete entry(d).row.fuel,
      'row: missing field(s) fuel',
    ],
    ['a cuisine not on the list', (d) => void (entry(d).row.cuisine = 'martian'), 'row.cuisine: must be one of'],
    ['a null cuisine', (d) => void (entry(d).body.cuisine = null), 'body.cuisine: must be one of'],
    ['a family not on the list', (d) => void (entry(d).row.family = 'casserole'), 'row.family: must be one of'],
    ['a fuel band not on the list', (d) => void (entry(d).row.fuel = 'snack-2h'), 'row.fuel: must be one of'],
    [
      'a family for another meal (a breakfast family on a dinner)',
      (d) => {
        entry(d).row.family = 'porridge';
        entry(d).body.family = 'porridge';
      },
      'family porridge is not a dinner family',
    ],
    [
      'a snack band on a dinner',
      (d) => {
        entry(d).row.fuel = 'snack-1-3h';
        entry(d).body.fuel = 'snack-1-3h';
      },
      'fuel snack-1-3h is not for a dinner',
    ],
    [
      'the meal band on a snack',
      (d) => {
        const e = entry(d, 't-fuel-01');
        e.row.fuel = 'meal-3-4h';
        e.body.fuel = 'meal-3-4h';
      },
      'fuel meal-3-4h is not for a snack',
    ],
    [
      'a pre-training snack with no band',
      (d) => {
        const e = entry(d, 't-fuel-01');
        e.row.fuel = null;
        e.body.fuel = null;
      },
      'a pre-training snack needs a fuel band',
    ],
    [
      'a snack band on a snack of another family',
      (d) => {
        const e = entry(d, 't-modsnack-01');
        e.row.fuel = 'bite-30';
        e.body.fuel = 'bite-30';
      },
      'a snack band needs family pre-training',
    ],
    [
      'a cuisine that differs between row and page',
      (d) => void (entry(d).body.cuisine = 'thai'),
      'row.cuisine: must match the body',
    ],
    [
      'a family that differs between row and page',
      (d) => void (entry(d).body.family = 'pie'),
      'row.family: must match the body',
    ],
    [
      'a fuel that differs between row and page',
      (d) => void (entry(d).body.fuel = 'meal-3-4h'),
      'row.fuel: must match the body',
    ],
    ['tags that are not a list', (d) => void (entry(d).row.tags = 'allium'), 'recipes[0].row.tags: must be a list'],
    ['a tag outside the four', (d) => void (entry(d).body.tags = ['lamb']), 'recipes[0].body.tags: must be a list'],
    ['a bad CoFID file hash', (d) => void (d.cofid_sha256 = 'not a hash'), 'cofid_sha256'],
    ['a wrong count', (d) => void (d.count = 8), 'count'],
    ['no recipes', (d) => void (d.recipes = []), 'must be 1 to'],
    ['a code over 16 characters', (d) => setCode(d, 't-basic-01-abcdefg'), '16 characters or fewer'],
    ['a code outside the id rule', (d) => setCode(d, 't basic!'), '16 characters or fewer'],
    ['a code the id rule refuses', (d) => setCode(d, '__proto__'), '16 characters or fewer'],
    ['a code that differs between row and body', (d) => void (entry(d).body.code = 't-other-01'), 'must be the same'],
    [
      'a code used twice',
      (d) => {
        d.recipes.push(structuredClone(entry(d)));
        d.count += 1;
      },
      'used twice',
    ],
    ['"<" in a step', (d) => void (entry(d).body.steps[0] = 'Add <script>x</script>.'), 'has "<" or ">"'],
    ['">" in a name', (d) => void (entry(d).body.name = 'Test bowl > all'), 'has "<" or ">"'],
    ['"<" in a field name', (d) => void (entry(d).body.rest['<b>'] = 'x'), 'has "<" or ">"'],
    ['a control character', (d) => void (entry(d).body.storage = 'Eat\u0007 straight away.'), 'control character'],
    ['text over the limit', (d) => void (entry(d).body.steps[1] = 'x'.repeat(1001)), 'over 1000 characters'],
    [
      'a name over 80 characters',
      (d) => {
        entry(d).row.name = 'Test bowl '.repeat(9);
        entry(d).body.name = 'Test bowl '.repeat(9);
      },
      'name: must be text of 1 to 80',
    ],
    [
      'an allergen outside the 14',
      (d) => {
        entry(d).row.allergens.push('shellfish');
        entry(d).body.allergens.contains.push('shellfish');
        entry(d).body.allergens.labels.push('Shellfish');
      },
      'allergens: must be a list',
    ],
    ['an allergen listed twice', (d) => void entry(d).row.allergens.push('eggs'), 'allergens: must be a list'],
    ['allergens that differ between row and body', (d) => void entry(d).row.allergens.pop(), 'must match the body'],
    ['a meal outside the four', (d) => void (entry(d).row.meal = 'brunch'), 'meal: must be one of'],
    ['equipment outside the list', (d) => void (entry(d).row.equipment = ['air fryer']), 'equipment'],
    [
      "'none' with other equipment",
      (d) => {
        entry(d).row.equipment = ['none', 'hob'];
        entry(d).body.equipment = ['none', 'hob'];
      },
      'row.equipment: must be a list',
    ],
    ['a number given as text', (d) => void (entry(d).row.kcal = '743'), 'kcal: must be a whole number'],
    ['a salt figure over 2.00 g', (d) => void (entry(d).row.salt = 2.01), 'over 2.00 g'],
    [
      'a size over 2.00 g salt',
      (d) => void (nth(entry(d, 't-salty-01').sizes.stepper, -1).salt_most_cg = 201),
      'over 2.00 g salt',
    ],
    [
      'a size whose kcal differs',
      (d) => void (nth(entry(d).sizes.stepper, 1).kcal += 1),
      'differ from the TypeScript scaler',
    ],
    [
      'a size whose amount differs',
      (d) => void (nth(nth(entry(d).sizes.stepper, 0).amounts, 0).amount += 100),
      'differ from the TypeScript scaler',
    ],
    ['a size left out', (d) => void entry(d).sizes.stepper.pop(), 'differ from the TypeScript scaler'],
    ['a different protein floor', (d) => void (entry(d).sizes.floor_g = 20), 'must be the sizes floor'],
    [
      "a food's value changed",
      (d) => void (nth(entry(d).body.ingredients, 0).food.per_100g.sodium_mg = '11'),
      'differ from the TypeScript scaler',
    ],
    [
      'a food value that is not a number',
      (d) => void (nth(entry(d).body.ingredients, 0).food.per_100g.kcal = 'lots'),
      'must be a number as text',
    ],
    [
      'nutrition that differs',
      (d) => void (nth([entry(d).body.nutrition_per_serving.protein], 0).value = 53.7),
      'nutrition_per_serving',
    ],
    ['a measure that differs', (d) => void (nth(entry(d).body.measures, 0).measure = '151 g'), 'measures'],
    ['a rest line for no ingredient', (d) => void (entry(d).body.rest.nothing = 'Keep it.'), 'is not an ingredient'],
    [
      'a step token that names nothing',
      (d) => void (entry(d).body.steps[0] = 'Add {ing:nothing}.'),
      'cannot be scaled',
    ],
    [
      'a sizes_nofloor size whose kcal differs',
      (d) => void (nth(entry(d, 't-salty-01').sizes_nofloor?.stepper ?? [], 0).kcal += 1),
      'sizes_nofloor: differ from the TypeScript scaler',
    ],
    [
      'a sizes_nofloor size left out',
      (d) => void entry(d, 't-salty-01').sizes_nofloor?.stepper.shift(),
      'sizes_nofloor: differ from the TypeScript scaler',
    ],
    [
      'a sizes_nofloor with a protein floor',
      (d) => {
        const nf = entry(d, 't-salty-01').sizes_nofloor;
        if (nf) nf.floor_g = 30;
      },
      'sizes_nofloor.floor_g: must be 0',
    ],
    [
      'a sizes_nofloor size over 2.00 g salt',
      (d) => void (nth(entry(d, 't-salty-01').sizes_nofloor?.stepper ?? [], -1).salt_most_cg = 201),
      'over 2.00 g salt',
    ],
    [
      'an unexpected sizes_nofloor field',
      (d) => void ((entry(d).sizes_nofloor as unknown as Record<string, unknown>).evaluated = []),
      'sizes_nofloor: unexpected field(s) evaluated',
    ],
    [
      'a sizes_nofloor that is not an object',
      (d) => void ((entry(d) as unknown as Record<string, unknown>).sizes_nofloor = 'x'),
      'sizes_nofloor: must be an object',
    ],
    ['a wrong portions line', (d) => void (entry(d).body.portions_line = null), 'portions_line'],
    ['a recipe for two', (d) => void (entry(d).body.serves = 2), 'serves'],
  ];
  it.each(cases)('%s', (_what, change, why) => {
    const problems = refusedFor(change);
    expect(problems.length, 'refused').toBeGreaterThan(0);
    expect(problems.join('\n')).toContain(why);
  });

  it(`takes up to ${MAX_RECIPES} recipes (the kitchen plans 750, deciding 1,000 at a gate), and refuses one more`, () => {
    expect(MAX_RECIPES).toBe(1200);
    const many = (n: number) => (d: DocJ) => {
      d.recipes = Array.from({ length: n }, () => entry(d));
      d.count = n;
    };
    // The count itself: refused over the most before any recipe is looked at.
    expect(refusedFor(many(MAX_RECIPES + 1))).toEqual([`file.recipes: must be 1 to ${MAX_RECIPES} recipes`]);
    // At the most, only the repeated codes are refused, not the count.
    const at = refusedFor(many(MAX_RECIPES)).join('\n');
    expect(at).toContain('is used twice');
    expect(at).not.toContain('must be 1 to');
  }, 60_000);

  it.each([
    ['grapefruit', 'food B grapefruit'],
    ['cranberry juice', 'food I cranberry juice'],
    ['kelp', 'dried kelp flakes'],
    ['sea moss', 'sea moss gel'],
    ['liquorice', 'liquorice root'],
    ['liquorice', 'black licorice'],
    ['potassium salt substitute', 'LoSalt'],
    ['potassium salt substitute', 'Lo Salt'],
    ['potassium salt substitute', 'potassium chloride'],
    ['potassium salt substitute', 'a salt substitute'],
  ])('a banned food (%s): "%s" in a name, a shop name or a step', (food, text) => {
    for (const put of [
      (d: DocJ) => void (nth(entry(d).body.ingredients, 1).name = text),
      (d: DocJ) => void (nth(entry(d).body.ingredients, 1).shop = text),
      (d: DocJ) => void (entry(d).body.steps[2] = `Add ${text}.`),
    ])
      expect(refusedFor(put).join('\n')).toContain(`names a banned food (${food})`);
  });

  it('banned foods do not catch ordinary words', () => {
    for (const t of ['salt', 'lean salmon', 'cranberries', 'Food K, fresh herb', 'skelp', 'sea salt'])
      expect(
        BANNED_FOODS.filter(([, re]) => re.test(t)).map(([f]) => f),
        t,
      ).toEqual([]);
  });

  it('anything that is not an export at all', () => {
    for (const v of [null, 1, 'x', [], {}]) expect(checkExport(v).ok).toBe(false);
  });
});
