// Made-up recipes in bulk, for the search load test (test/server/recipes-load.test.ts): copies of the made-up export's
// test bowls (test/recipes/export) under new codes and names, spread over the four meals, diets, times and "Also leave
// out" tags, cuisines, dish families (each one of its meal's), main proteins and a few pre-training bands. Each copy keeps its bowl's ingredients and sizes, so it still passes the import check (the sizes are worked
// out again from them). Never real recipe text.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CUISINE_KEYS, FAMILIES, FAMILY_KEYS, PROTEIN_KEYS } from '../../src/shared/recipes/browse.ts';

type Obj = Record<string, unknown>;
interface Entry {
  code: string;
  row: Obj;
  body: Obj;
  sizes: Obj;
  sizes_nofloor?: Obj;
}
export interface LoadDoc extends Obj {
  count: number;
  recipes: Entry[];
}

const FILE = join(import.meta.dirname, 'export', 'made-up-export.json');
/** Of every 20 recipes: 8 dinners, 5 lunches, 4 breakfasts, 3 snacks (dinners carry the growth). */
const MEAL_OF = ['dinner', 'lunch', 'breakfast', 'snack'] as const;
const MEAL_SHARE = [8, 5, 4, 3];
const DIETS = ['meat', 'fish', 'vegetarian', 'vegan'] as const;
const TAGS = [[], ['allium'], ['allium'], ['beef', 'allium'], ['pork', 'allium'], ['alcohol', 'allium']];
/** Each meal's families, the pre-training one apart. */
const FAMILIES_OF = (meal: string): string[] =>
  FAMILY_KEYS.filter((f) => f !== 'pre-training' && (FAMILIES[f].meals as readonly string[]).includes(meal));

const mealAt = (i: number): (typeof MEAL_OF)[number] => {
  let k = i % 20;
  for (let m = 0; m < MEAL_SHARE.length; m++) {
    if (k < (MEAL_SHARE[m] as number)) return MEAL_OF[m] as (typeof MEAL_OF)[number];
    k -= MEAL_SHARE[m] as number;
  }
  return 'dinner';
};

/** `n` made-up recipes (codes t-load-0000...), as an export file. High-protein bowls only, unless `moderate`. */
export function loadDoc(n: number, opts: { moderate?: boolean } = {}): LoadDoc {
  const base = JSON.parse(readFileSync(FILE, 'utf8')) as LoadDoc;
  const bowls = base.recipes.filter((e) => opts.moderate || e.row.protein_floor_g !== 0);
  const recipes: Entry[] = [];
  for (let i = 0; i < n; i++) {
    const e = structuredClone(bowls[i % bowls.length] as Entry);
    const code = `t-load-${String(i).padStart(4, '0')}`,
      meal = mealAt(i),
      diet = DIETS[i % DIETS.length] as string,
      tags = TAGS[i % TAGS.length] as string[],
      prep = 5 + ((i * 7) % 40),
      cook = (e.body.cook_mins as number) ?? 0;
    e.code = code;
    for (const o of [e.row, e.body]) {
      o.code = code;
      o.id = `test-load-${String(i).padStart(4, '0')}`;
      o.name = `Load bowl ${i}`;
      o.meal = meal;
      o.diet = diet;
      o.tags = [...tags];
      const fams = FAMILIES_OF(meal),
        // One snack in 9 is for before training; one other meal in 25 has the 3 to 4 hour band.
        pre = meal === 'snack' && i % 20 === 17 && Math.floor(i / 20) % 3 === 0;
      o.family = pre ? 'pre-training' : (fams[i % fams.length] as string);
      o.cuisine = CUISINE_KEYS[i % CUISINE_KEYS.length];
      o.fuel = pre ? 'snack-1-3h' : meal !== 'snack' && i % 25 === 0 ? 'meal-3-4h' : null;
    }
    // Its main protein, on the search row only (tool version 15): spread over the kitchen's keys, one in 7 none.
    e.row.main_protein = i % 7 === 6 ? null : PROTEIN_KEYS[i % PROTEIN_KEYS.length];
    e.body.prep_mins = prep;
    e.row.minutes = prep + cook;
    recipes.push(e);
  }
  return { ...base, cofid_sha256: 'ab'.repeat(32), tool_version: base.tool_version, count: n, recipes };
}
