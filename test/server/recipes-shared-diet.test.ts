// The search and Cook with's ingredients judge diet and allergies with the same shared rule (rules.ts dietAllows), so
// a rule added there reaches both. Here that rule gains two made-up extras (with celery among the allergies, no meat
// recipe; for a vegetarian, no vegan recipe), and both follow them: the search lists none of those recipes, and the
// ingredients mark what only they use as left out (for the allergies, or the diet). A copy of the rule in either would
// miss them. The made-up export (test/recipes/export).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { shopsOf } from '../../src/shared/recipes/cookwith.ts';
import { checkExport } from '../../src/shared/recipes/exportcheck.ts';
import { _resetLimitsForTest } from '../../src/worker/api.ts';
import { _resetRecipeTablesForTest } from '../../src/worker/recipesdb.ts';
import { call, setUpServerTests, sqlite, token } from '../harness.ts';

vi.mock('../../src/shared/recipes/rules.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/shared/recipes/rules.ts')>();
  return {
    ...real,
    // Two made-up extras: celery among the allergies leaves out every meat recipe; a vegetarian, every vegan one.
    dietAllows: (...a: Parameters<typeof real.dietAllows>): boolean =>
      real.dietAllows(...a) &&
      !(a[2].includes('celery') && a[0].diet === 'meat') &&
      !(a[1] === 'vegetarian' && a[0].diet === 'vegan'),
  };
});

setUpServerTests();

const checked = checkExport({
  ...JSON.parse(readFileSync(join(import.meta.dirname, '..', 'recipes', 'export', 'made-up-export.json'), 'utf8')),
  cofid_sha256: 'ab'.repeat(32),
});
if (!checked.ok) throw new Error(checked.problems.join('\n'));
const ENTRIES = checked.recipes;

let alex = '';
beforeAll(async () => {
  alex = await token();
});
beforeEach(() => {
  for (const t of ['recipes', 'recipe_imports']) sqlite.exec(`DELETE FROM ${t}`);
  _resetRecipeTablesForTest();
  sqlite
    .prepare("INSERT INTO recipe_imports (id, state, created, n) VALUES ('imp-a', 'ready', 1, ?)")
    .run(ENTRIES.length);
  const ins = sqlite.prepare(
    'INSERT INTO recipes (import_id, code, meal, diet, name, summary, body, sizes, sizes_nofloor) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  for (const e of ENTRIES)
    ins.run(
      'imp-a',
      e.code,
      e.row.meal,
      e.row.diet,
      e.row.name,
      JSON.stringify({ ...e.row, shops: shopsOf(e.body) }),
      JSON.stringify(e.body),
      JSON.stringify(e.sizes),
      e.sizes_nofloor ? JSON.stringify(e.sizes_nofloor) : null,
    );
  sqlite.prepare("UPDATE recipe_live SET import_id = 'imp-a' WHERE one = 1").run();
});

const post = async (path: string, body: unknown) => {
  _resetLimitsForTest();
  const r = await call(path, { method: 'POST', jwt: alex, body: JSON.stringify(body) });
  expect(r.status).toBe(200);
  return JSON.parse(r.text);
};

describe('one diet rule for the search and the ingredients', () => {
  it('a rule added to dietAllows reaches both', async () => {
    const plain = { diet: 'any', allergens: [] as string[] },
      celery = { diet: 'any', allergens: ['celery'] };
    // As ever without celery.
    expect((await post('/api/recipes/search', { ...plain, filters: { meal: 'dinner' } })).matched).toBeGreaterThan(0);
    const all = await post('/api/recipes/ingredients', plain);
    expect(all.ingredients.find((x: { shop: string }) => x.shop === 'food M meat').out).toBeUndefined();
    // With it: no meat recipe listed, and what only meat recipes use left out for the allergies.
    expect((await post('/api/recipes/search', { ...celery, filters: { meal: 'dinner' } })).matched).toBe(0);
    const ing = await post('/api/recipes/ingredients', celery);
    const out = Object.fromEntries(ing.ingredients.map((x: { shop: string; out?: string }) => [x.shop, x.out ?? '']));
    expect(out['food M meat']).toBe('allergies');
    // The vegan recipes' own: still offered.
    expect(out['food A beans']).toBe('');
  });
  it('a diet rule added to dietAllows reaches both', async () => {
    const veg = { diet: 'vegetarian', allergens: [] as string[] };
    expect((await post('/api/recipes/search', { ...veg, filters: { meal: 'snack' } })).matched).toBe(0);
    const ing = await post('/api/recipes/ingredients', veg);
    expect(ing.ingredients.find((x: { shop: string }) => x.shop === 'food A beans').out).toBe('diet');
    // Vegan: as ever.
    const vegan = await post('/api/recipes/ingredients', { diet: 'vegan', allergens: [] });
    expect(vegan.ingredients.find((x: { shop: string }) => x.shop === 'food A beans').out).toBeUndefined();
  });
});
