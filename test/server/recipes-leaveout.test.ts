// "Also leave out" (backlog batch 2, 23 Dec): pork, beef, alcohol in cooking, onion and garlic, ticked by the person
// on top of the diet and allergies. They need tags from the kitchen's export (`tags` on the search row and the page),
// which every export from the kitchen's tool version 14 carries: the status says when the live import has them, the
// search leaves out what a tick names, and a recipe with no tags (an import from before tool 14) is left out while any
// tick is on (fail closed). With no ticks nothing changes. The import check needs the tags on every tool 14 entry.
// Made-up recipes only.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { leaveOutAllows } from '../../src/shared/model/leaveout.ts';
import { checkExport, type ExportEntry } from '../../src/shared/recipes/exportcheck.ts';
import type { RecipeRow } from '../../src/shared/recipes/types.ts';
import { _resetRecipeTablesForTest } from '../../src/worker/recipesdb.ts';
import { call, setUpServerTests, sqlite, token } from '../harness.ts';

setUpServerTests();

const DOC = {
  ...JSON.parse(readFileSync(join(import.meta.dirname, '..', 'recipes', 'export', 'made-up-export.json'), 'utf8')),
  cofid_sha256: 'ab'.repeat(32),
};
const checked = checkExport(DOC);
if (!checked.ok) throw new Error(checked.problems.join('\n'));
const ENTRIES: ExportEntry[] = checked.recipes;
const DINNERS = ENTRIES.filter((e) => e.row.meal === 'dinner' && e.row.protein_floor_g !== 0);

type Tagged = { e: ExportEntry; tags?: string[] };
function seed(id: string, list: Tagged[]): void {
  sqlite
    .prepare("INSERT INTO recipe_imports (id, state, created, n) VALUES (?, 'ready', ?, ?)")
    .run(id, 1, list.length);
  const ins = sqlite.prepare(
    'INSERT INTO recipes (import_id, code, meal, diet, name, summary, body, sizes, sizes_nofloor) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  for (const { e, tags } of list) {
    // No tags given: as an import from before tool 14 wrote it, with none (and no browsing fields).
    const { tags: _row, ...tagged } = e.row,
      { tags: _body, ...page } = e.body as typeof e.body & { tags?: string[] };
    const { cuisine: _c, family: _f, fuel: _u, ...older } = tagged;
    const untagged = tags ? tagged : older;
    const r: RecipeRow & { tags?: string[] } = { ...untagged, ...(tags ? { tags } : {}) };
    const b = { ...page, ...(tags ? { tags } : {}) };
    ins.run(id, r.code, r.meal, r.diet, r.name, JSON.stringify(r), JSON.stringify(b), JSON.stringify(e.sizes), null);
  }
  sqlite.prepare('UPDATE recipe_live SET import_id = ? WHERE one = 1').run(id);
}

let alex = '';
beforeAll(async () => {
  alex = await token();
});
beforeEach(() => {
  for (const t of ['recipes', 'recipe_imports']) sqlite.exec(`DELETE FROM ${t}`);
  sqlite.exec('UPDATE recipe_live SET import_id = NULL');
  _resetRecipeTablesForTest();
});

const search = async (extra: Record<string, unknown> = {}) => {
  const r = await call('/api/recipes/search', {
    method: 'POST',
    jwt: alex,
    body: JSON.stringify({ diet: 'any', allergens: [], filters: { meal: 'dinner' }, ...extra }),
  });
  return { status: r.status, ...(r.status === 200 ? JSON.parse(r.text) : {}) } as {
    status: number;
    rows: { code: string }[];
    left_out: { allergens: number };
  };
};
const codes = (o: { rows: { code: string }[] }): string[] => o.rows.map((x) => x.code).sort();

describe('leaveOutAllows', () => {
  it('allows everything with no ticks, tags or not', () => {
    expect(leaveOutAllows(undefined, [])).toBe(true);
    expect(leaveOutAllows(['pork'], [])).toBe(true);
  });
  it('leaves out a recipe a tick names, and one with no tags while any tick is on', () => {
    expect(leaveOutAllows(['pork', 'allium'], ['allium'])).toBe(false);
    expect(leaveOutAllows(['beef'], ['pork'])).toBe(true);
    expect(leaveOutAllows([], ['pork'])).toBe(true);
    expect(leaveOutAllows(undefined, ['pork'])).toBe(false);
    expect(leaveOutAllows('pork', ['alcohol'])).toBe(false);
  });
});

describe('status', () => {
  it('says the tags are there only once the live import has them', async () => {
    seed(
      'imp-a',
      DINNERS.map((e) => ({ e })),
    );
    expect(JSON.parse((await call('/api/recipes/status', { jwt: alex })).text)).toEqual({
      live: true,
      import_id: 'imp-a',
    });
    seed(
      'imp-b',
      DINNERS.map((e, i) => ({ e: { ...e, row: { ...e.row, fuel: null } }, tags: i === 0 ? ['pork'] : [] })),
    );
    expect(JSON.parse((await call('/api/recipes/status', { jwt: alex })).text)).toEqual({
      live: true,
      import_id: 'imp-b',
      tags: true,
    });
  });
});

describe('status: Before training', () => {
  it('says the import has pre-training recipes only once one of the live recipes has a band', async () => {
    seed(
      'imp-a',
      ENTRIES.map((e) => ({ e: { ...e, row: { ...e.row, fuel: null } }, tags: e.row.tags })),
    );
    expect(JSON.parse((await call('/api/recipes/status', { jwt: alex })).text)).toEqual({
      live: true,
      import_id: 'imp-a',
      tags: true,
    });
    seed(
      'imp-b',
      ENTRIES.map((e) => ({ e, tags: e.row.tags })),
    );
    expect(JSON.parse((await call('/api/recipes/status', { jwt: alex })).text)).toEqual({
      live: true,
      import_id: 'imp-b',
      tags: true,
      fuel: true,
    });
  });
});

describe('search', () => {
  it('leaves out what a tick names, counted with allergies', async () => {
    const [a, b, ...rest] = DINNERS as [ExportEntry, ExportEntry, ...ExportEntry[]];
    seed('imp-a', [
      { e: a, tags: ['pork', 'allium'] },
      { e: b, tags: ['beef'] },
      ...rest.map((e) => ({ e, tags: [] })),
    ]);
    const none = await search();
    const out = await search({ leaveOut: ['allium'] });
    expect(out.status).toBe(200);
    expect(codes(out)).toEqual(codes(none).filter((c) => c !== a.code));
    expect(out.left_out.allergens).toBe(none.left_out.allergens + 1);
    expect(codes(await search({ leaveOut: ['pork', 'beef'] }))).not.toContain(b.code);
  });
  it('fails closed: a recipe with no tags is left out while any tick is on, and nothing changes with none', async () => {
    const [a, ...rest] = DINNERS as [ExportEntry, ...ExportEntry[]];
    seed('imp-a', [{ e: a }, ...rest.map((e) => ({ e, tags: [] }))]);
    expect(codes(await search())).toContain(a.code);
    expect(codes(await search({ leaveOut: [] }))).toContain(a.code);
    expect(codes(await search({ leaveOut: ['alcohol'] }))).not.toContain(a.code);
  });
  it('refuses anything but the four, each once', async () => {
    seed(
      'imp-a',
      DINNERS.map((e) => ({ e })),
    );
    expect((await search({ leaveOut: ['lamb'] })).status).toBe(400);
    expect((await search({ leaveOut: ['pork', 'pork'] })).status).toBe(400);
    expect((await search({ leaveOut: 'pork' })).status).toBe(400);
  });
});

describe('the import check', () => {
  /** The first recipe with tags on the row, and on the page (`bodyTags`; null: none there). */
  const withTags = (tags: unknown, bodyTags: unknown = tags) => ({
    ...DOC,
    recipes: DOC.recipes.map((e: { row: object; body: object }, i: number) =>
      i === 0
        ? { ...e, row: { ...e.row, tags }, body: { ...e.body, ...(bodyTags === null ? {} : { tags: bodyTags }) } }
        : e,
    ),
  });
  it('takes tags from the four on the row and the page, the same on both, and needs them on both', () => {
    expect(checkExport(DOC).ok).toBe(true);
    const ok = checkExport(withTags(['pork', 'allium']));
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.recipes[0]?.row.tags).toEqual(['pork', 'allium']);
    expect(checkExport(withTags([])).ok).toBe(true);
    expect(checkExport(withTags(['lamb'])).ok).toBe(false);
    expect(checkExport(withTags(['pork'], ['beef'])).ok).toBe(false);
    expect(checkExport(withTags(['pork'], null)).ok).toBe(false);
  });
  it('every entry of the made-up export (tool 15) carries its tags, and the live import offers the ticks', async () => {
    expect(DOC.tool_version).toBe('15');
    for (const e of DOC.recipes as { row: { tags?: unknown }; body: { tags?: unknown } }[]) {
      expect(Array.isArray(e.row.tags)).toBe(true);
      expect(e.body.tags).toEqual(e.row.tags);
    }
    seed(
      'imp-a',
      ENTRIES.map((e) => ({ e, tags: e.row.tags })),
    );
    expect(JSON.parse((await call('/api/recipes/status', { jwt: alex })).text).tags).toBe(true);
    // Onion and garlic ticked: only the made-up recipes tagged with neither.
    const out = await search({ leaveOut: ['allium'] });
    expect(codes(out)).toEqual(
      DINNERS.filter((e) => !e.row.tags?.includes('allium'))
        .map((e) => e.code)
        .sort(),
    );
  });
});
