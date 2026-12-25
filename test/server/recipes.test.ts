// The recipe routes (src/worker/recipes.ts): whether an import is live, the search (diet and allergies always on, the
// size nearest the aim within the per-meal caps, the filters and the ranking, what was left out and why), and one
// recipe's page. All behind the sign-in, searches from this site only, small bodies only, and the logs never hold
// what was searched for. The recipes are the made-up export (test/recipes/export), written straight into the tables
// here: the import job has its own tests (test/server/recipe-import.test.ts).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkExport, type ExportEntry, MAX_RECIPES } from '../../src/shared/recipes/exportcheck.ts';
import { pickModerate, pickSize, rank } from '../../src/shared/recipes/rules.ts';
import { MEALS, type RecipeRow, type Sizes } from '../../src/shared/recipes/types.ts';
import { slimSizes } from '../../src/shared/recipes/slim.ts';
import { BASICS, shopsOf } from '../../src/shared/recipes/cookwith.ts';
import { _resetRecipeTablesForTest, RECIPE_COLUMNS, RECIPE_TABLES } from '../../src/worker/recipesdb.ts';
import { _resetLimitsForTest } from '../../src/worker/api.ts';
import { likeWord, PAGE_ROWS, rankSeed, SEARCH_MAX_BYTES, SEARCH_ROWS } from '../../src/worker/recipes.ts';
import { call, db, sqlite, setUpServerTests, token } from '../harness.ts';

setUpServerTests();

const DOC = {
  ...JSON.parse(readFileSync(join(import.meta.dirname, '..', 'recipes', 'export', 'made-up-export.json'), 'utf8')),
  cofid_sha256: 'ab'.repeat(32),
};
const checked = checkExport(DOC);
if (!checked.ok) throw new Error(checked.problems.join('\n'));
const ENTRIES: ExportEntry[] = checked.recipes;
const byCode = (code: string): ExportEntry => {
  const e = ENTRIES.find((x) => x.code === code);
  if (!e) throw new Error(code);
  return e;
};
const sizesOf = (code: string): Sizes => ({ ...byCode(code).sizes, evaluated: [] });
/** The made-up moderate-protein recipes (no protein floor): listed only with Moderate protein on (owner, 22 Dec). A
 *  pre-training recipe (a fuel band) is never one, whatever its floor: it is listed by its band (owner, 23 Dec). */
const isModerate = (e: ExportEntry): boolean => e.row.protein_floor_g === 0 && (e.row.fuel ?? null) === null;
const FUEL_SNACK = 't-fuel-01';
const HIGH = ENTRIES.filter((e) => !isModerate(e));
/** The high-protein dinners. */
const DINNERS = HIGH.filter((e) => e.row.meal === 'dinner');
const MODERATE = ENTRIES.filter(isModerate).map((e) => e.code);
/** The sizes Moderate protein ranks with: the protein floor at 0. */
const nofloorOf = (code: string): Sizes => ({ ...(byCode(code).sizes_nofloor ?? byCode(code).sizes), evaluated: [] });

/** Writes recipes under an import id, as the import does (one row each), with any search-row field changed. */
function seed(id: string, list: { e: ExportEntry; row?: Partial<RecipeRow>; noFloor?: false }[], live = false): void {
  sqlite
    .prepare("INSERT INTO recipe_imports (id, state, created, n) VALUES (?, 'ready', ?, ?)")
    .run(id, 1, list.length);
  const ins = sqlite.prepare(
    'INSERT INTO recipes (import_id, code, meal, diet, name, summary, body, sizes, sizes_nofloor) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  for (const { e, row, noFloor } of list) {
    // Its shop names from its body, as the import writes them (Cook with, 25 Dec); `shops: undefined` is a row from
    // before them.
    const r = { ...e.row, shops: shopsOf(e.body), ...row };
    const nf = noFloor === false || !e.sizes_nofloor ? null : JSON.stringify(e.sizes_nofloor);
    ins.run(id, r.code, r.meal, r.diet, r.name, JSON.stringify(r), JSON.stringify(e.body), JSON.stringify(e.sizes), nf);
  }
  if (live) sqlite.prepare('UPDATE recipe_live SET import_id = ? WHERE one = 1').run(id);
}
const all = (): { e: ExportEntry }[] => ENTRIES.map((e) => ({ e }));

/** The clock, pinned: Wednesday 23 Dec 2026, noon in London (the order of near-equal fits changes each week). */
const NOW = Date.UTC(2026, 11, 23, 12);
let alex = '';
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  alex = await token();
});
afterAll(() => {
  vi.useRealTimers();
});
beforeEach(() => {
  for (const t of ['recipes', 'recipe_imports']) sqlite.exec(`DELETE FROM ${t}`);
  sqlite.exec('UPDATE recipe_live SET import_id = NULL');
  _resetRecipeTablesForTest();
});

/** One search as sent. */
const post = (body: unknown, headers: Record<string, string> = {}) =>
  call('/api/recipes/search', {
    method: 'POST',
    jwt: alex,
    body: typeof body === 'string' ? body : JSON.stringify(body),
    headers,
  });
/** A search. The Worker takes one meal at a time (the app always asks for one): a body that names none here is asked
 *  for each of the four meals and the answers put together, meal by meal (rows one after another, the counts added
 *  up), so a test can look at every recipe. Any answer but 200 is given back as it is. */
async function search(body: unknown, headers: Record<string, string> = {}): Promise<{ status: number; text: string }> {
  const f = (body as { filters?: { meal?: unknown } } | null)?.filters;
  if (typeof body !== 'object' || body === null || Array.isArray(body) || f?.meal !== undefined)
    return post(body, headers);
  const all: Out = {
    live: false,
    import_id: null,
    rows: [],
    matched: 0,
    left_out: { diet: 0, allergens: 0, caps: 0, filters: 0 },
  };
  for (const meal of MEALS) {
    _resetLimitsForTest();
    const r = await post({ ...body, filters: { ...f, meal } }, headers);
    if (r.status !== 200) return r;
    const o = j(r);
    all.live = o.live;
    all.import_id = o.import_id;
    all.rows.push(...o.rows);
    all.matched += o.matched;
    for (const k of ['diet', 'allergens', 'caps', 'filters'] as const) all.left_out[k] += o.left_out[k];
  }
  return { status: 200, text: JSON.stringify(all) };
}
const BASIC = { diet: 'any', allergens: [] as string[] };
interface Out {
  live: boolean;
  import_id: string | null;
  rows: { code: string; pct: number; kcal: number | null; reason: string; name: string }[];
  matched: number;
  left_out: { diet: number; allergens: number; caps: number; filters: number };
}
const j = (r: { text: string }): Out => JSON.parse(r.text) as Out;
/** Ties among near-equal fits: the signed-in person's own order this week (alex@example.com), nothing opened. */
const FAIR = { seed: rankSeed('alex@example.com', NOW), seen: new Set<string>() };

describe('tables', () => {
  it('has the same create statements in schema.sql as the Worker makes on first use', () => {
    const flat = (s: string) => s.replace(/\s+/g, ' ').replace(/\( /g, '(').replace(/ \)/g, ')').trim();
    const schema = flat(readFileSync(join(import.meta.dirname, '..', '..', 'schema.sql'), 'utf8'));
    expect(RECIPE_TABLES.length).toBeGreaterThanOrEqual(4);
    for (const s of RECIPE_TABLES) expect(schema, s).toContain(flat(s));
  });
  it('makes its tables itself on a database without them (deploys never run schema.sql)', async () => {
    for (const t of ['recipes', 'recipe_imports', 'recipe_live']) sqlite.exec(`DROP TABLE ${t}`);
    _resetRecipeTablesForTest();
    const r = await call('/api/recipes/status', { jwt: alex });
    expect(r.status).toBe(200);
    expect(JSON.parse(r.text)).toEqual({ live: false, import_id: null });
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM recipe_live').get()).toEqual({ n: 1 });
  });
});

describe('status', () => {
  it('says nothing is live until an import is, then which one', async () => {
    expect(JSON.parse((await call('/api/recipes/status', { jwt: alex })).text)).toEqual({
      live: false,
      import_id: null,
    });
    seed('imp-a', all());
    expect(JSON.parse((await call('/api/recipes/status', { jwt: alex })).text).live).toBe(false);
    sqlite.prepare("UPDATE recipe_live SET import_id = 'imp-a'").run();
    // The made-up export is from tool 14: its recipes carry their "Also leave out" tags, and two have a fuel band.
    expect(JSON.parse((await call('/api/recipes/status', { jwt: alex })).text)).toEqual({
      live: true,
      import_id: 'imp-a',
      tags: true,
      fuel: true,
    });
  });
  it('needs a sign-in, like every other route', async () => {
    seed('imp-a', all(), true);
    expect((await call('/api/recipes/status')).status).toBe(403);
    expect((await call('/api/recipes/t-basic-01')).status).toBe(403);
    expect((await call('/api/recipes/search', { method: 'POST', body: JSON.stringify(BASIC) })).status).toBe(403);
  });
});

describe('search: what it accepts', () => {
  beforeEach(() => seed('imp-a', all(), true));
  it('needs diet and allergens', async () => {
    expect((await search(BASIC)).status).toBe(200);
    expect((await search({ allergens: [] })).status).toBe(400);
    expect((await search({ diet: 'any' })).status).toBe(400);
    expect((await search({ diet: 'carnivore', allergens: [] })).status).toBe(400);
    expect((await search({ diet: 'any', allergens: ['eggs', 'eggs'] })).status).toBe(400);
    expect((await search({ diet: 'any', allergens: ['made-up'] })).status).toBe(400);
    expect((await search({ diet: 'any', allergens: 'eggs' })).status).toBe(400);
  });
  it('needs a meal: the app always asks for one, and a search over every meal at once is refused', async () => {
    expect((await post({ ...BASIC, filters: { meal: 'dinner' } })).status).toBe(200);
    for (const bad of [
      BASIC,
      { ...BASIC, filters: {} },
      { ...BASIC, filters: { readyIn: 30 } },
      { ...BASIC, filters: { meal: null } },
    ])
      expect((await post(bad)).status, JSON.stringify(bad)).toBe(400);
  });
  it('refuses fields it does not know and values out of range', async () => {
    for (const bad of [
      { ...BASIC, extra: 1 },
      { ...BASIC, aim: { by: 'kcal', value: -5 } },
      { ...BASIC, aim: { by: 'kcal', value: 1e9 } },
      { ...BASIC, aim: { by: 'fat', value: 10 } },
      { ...BASIC, caps: { saltCg: 1.5, satFatDg: null } },
      { ...BASIC, caps: { saltCg: 100 } },
      { ...BASIC, moderateDg: 'lots' },
      { ...BASIC, moderate: 'yes' },
      { ...BASIC, moderate: 1 },
      { ...BASIC, filters: { meal: 'brunch' } },
      { ...BASIC, filters: { readyIn: 17 } },
      { ...BASIC, filters: { keeps: ['freezes', 'freezes'] } },
      { ...BASIC, filters: { nutrients: [{ key: 'iron', atMost: 3 }] } },
      { ...BASIC, filters: { colour: 'red' } },
      { ...BASIC, q: 'x'.repeat(61) },
      { ...BASIC, q: 'line\nbreak' },
      [BASIC],
      'not json at all',
      null,
    ])
      expect((await search(bad)).status, JSON.stringify(bad)).toBe(400);
  });
  it(`refuses a body over ${SEARCH_MAX_BYTES} bytes, with or without its length given`, async () => {
    const big = JSON.stringify({ ...BASIC, q: 'a', pad: 'x'.repeat(SEARCH_MAX_BYTES) });
    expect((await search(big)).status).toBe(413);
    const stream = new ReadableStream({
      start(c) {
        c.enqueue(new TextEncoder().encode(big));
        c.close();
      },
    });
    const r = await call('/api/recipes/search', { method: 'POST', jwt: alex, body: stream });
    expect(r.status).toBe(413);
  });
  it('takes searches from this site only, as JSON', async () => {
    expect((await search(BASIC, { Origin: 'https://evil.example' })).status).toBe(403);
    expect((await search(BASIC, { Origin: '', 'Sec-Fetch-Site': 'cross-site' })).status).toBe(403);
    expect((await search(BASIC, { 'Content-Type': 'text/plain' })).status).toBe(415);
  });
  it('answers only the methods it uses', async () => {
    for (const [m, p] of [
      ['GET', '/api/recipes/search'],
      ['PUT', '/api/recipes/search'],
      ['POST', '/api/recipes/status'],
      ['DELETE', '/api/recipes/t-basic-01'],
      ['GET', '/api/recipes'],
    ] as const)
      expect((await call(p, { method: m, jwt: alex, body: m === 'GET' ? undefined : '{}' })).status, `${m} ${p}`).toBe(
        404,
      );
  });
});

describe('search: what it finds', () => {
  it('says nothing is live, and finds nothing, before the first import', async () => {
    seed('imp-a', all());
    const o = j(await search(BASIC));
    expect(o).toMatchObject({ live: false, import_id: null, rows: [], matched: 0 });
  });
  it('reads only the live import', async () => {
    seed('imp-a', all(), true);
    seed(
      'imp-b',
      ENTRIES.map((e) => ({ e, row: { name: `Other ${e.row.name}` } })),
    );
    const o = j(await search(BASIC));
    expect(o.import_id).toBe('imp-a');
    expect(o.rows.length).toBe(HIGH.length);
    expect(o.rows.every((r) => !r.name.startsWith('Other'))).toBe(true);
  });
  it('keeps diet and allergies always on, and counts what each left out', async () => {
    seed(
      'imp-a',
      [
        { e: byCode('t-basic-01') }, // meat, eggs and milk
        { e: byCode('t-count-01'), row: { diet: 'vegetarian' } },
        { e: byCode('t-narrow-01'), row: { diet: 'fish' } },
        { e: byCode('t-rule2-01') }, // vegan
        { e: byCode('t-usalt-01'), row: { diet: 'vegan' } }, // eggs
      ],
      true,
    );
    const v = j(await search({ diet: 'vegetarian', allergens: ['eggs'] }));
    expect(v.rows.map((r) => r.code).sort()).toEqual(['t-count-01', 't-rule2-01']);
    expect(v.left_out).toEqual({ diet: 2, allergens: 1, caps: 0, filters: 0 });
    expect(v.matched).toBe(2);
    const p = j(await search({ diet: 'pescatarian', allergens: [] }));
    expect(p.rows.map((r) => r.code).sort()).toEqual(['t-count-01', 't-narrow-01', 't-rule2-01', 't-usalt-01']);
    expect(p.left_out.diet).toBe(1);
  });
  it('reads only the summaries the diet allows and the meal asked for, with the same answer and counts', async () => {
    seed(
      'imp-a',
      [
        { e: byCode('t-basic-01') }, // meat, dinner
        { e: byCode('t-count-01'), row: { diet: 'vegetarian' } }, // dinner
        { e: byCode('t-narrow-01'), row: { diet: 'fish' } }, // lunch
        { e: byCode('t-rule2-01') }, // vegan snack
        { e: byCode('t-usalt-01'), row: { diet: 'vegan' } }, // lunch, eggs
      ],
      true,
    );
    // Which search rows (summaries) the Worker reads from the database.
    const read: string[] = [];
    const prepare = db.prepare.bind(db);
    const spy = vi.spyOn(db, 'prepare').mockImplementation((sql: string) => {
      const st = prepare(sql);
      return {
        bind: (...a: unknown[]) => {
          const b = st.bind(...a);
          return {
            ...b,
            all: async <T>() => {
              const r = await b.all<T>();
              for (const x of r.results as { summary?: unknown }[])
                if (typeof x.summary === 'string') read.push((JSON.parse(x.summary) as RecipeRow).code);
              return r;
            },
          };
        },
      };
    });
    try {
      const v = j(await search({ diet: 'vegetarian', allergens: ['eggs'] }));
      expect(v.rows.map((r) => r.code).sort()).toEqual(['t-count-01', 't-rule2-01']);
      expect(v.left_out).toEqual({ diet: 2, allergens: 1, caps: 0, filters: 0 });
      expect(read.sort()).toEqual(['t-count-01', 't-rule2-01', 't-usalt-01']);
      read.length = 0;
      const l = j(await search({ diet: 'vegetarian', allergens: [], filters: { meal: 'lunch' } }));
      expect(l.rows.map((r) => r.code)).toEqual(['t-usalt-01']);
      expect(l.left_out).toEqual({ diet: 1, allergens: 0, caps: 0, filters: 0 });
      expect(read).toEqual(['t-usalt-01']);
    } finally {
      spy.mockRestore();
    }
  });
  it('picks each recipe the size nearest the aim with the shared rules, and ranks nearest first', async () => {
    seed('imp-a', all(), true);
    const aim = { by: 'kcal', value: 400 } as const;
    // One meal's list, as the app asks: the dinners.
    const o = j(await search({ ...BASIC, aim, filters: { meal: 'dinner' } }));
    const caps = { saltCg: 200, satFatDg: null };
    const want = rank(
      HIGH.filter((e) => e.row.meal === 'dinner').map((e) => {
        const picked = pickSize(sizesOf(e.code), aim, caps);
        if (!picked) throw new Error(e.code);
        return { row: e.row, picked };
      }),
      aim,
      { lowerSatFat: false, lessSalt: false, moderateProtein: false },
      null,
      FAIR,
    );
    expect(o.rows.map((r) => [r.code, r.pct, r.kcal, r.reason])).toEqual(
      want.map((w) => [w.row.code, w.picked.size.pct, w.picked.size.kcal, w.picked.reason]),
    );
    // By hand: the pouch's 406 kcal size is within a tenth of 400, so it is in the first band, with whatever else is.
    const near = (r: { kcal: number | null }) => Math.abs((r.kcal ?? 0) - 400) * 10 < 400;
    const n = o.rows.filter(near).length;
    expect(o.rows.find((r) => r.code === 't-pouch-01')).toMatchObject({ pct: 85, kcal: 406 });
    expect(o.rows.slice(0, n).every(near)).toBe(true);
    expect(o.rows.slice(0, n).map((r) => r.code)).toContain('t-pouch-01');
  });
  it('leaves out sizes over the salt and saturated-fat caps, and recipes with no size left', async () => {
    seed('imp-a', all(), true);
    // 1.70 g salt: the salty bowl's two smaller sizes fit, the basic bowl only at 80 and 90, the unmeasured one not at all.
    const o = j(await search({ ...BASIC, aim: { by: 'kcal', value: 800 }, caps: { saltCg: 170, satFatDg: null } }));
    const at = (code: string) => o.rows.find((r) => r.code === code);
    expect(at('t-basic-01')).toMatchObject({ pct: 90, reason: 'up:salt-share' });
    expect(at('t-salty-01')?.pct).toBe(110);
    expect(at('t-usalt-01')).toBeUndefined();
    expect(o.left_out.caps).toBe(1);
    // Saturated fat 2.5 g: the count bowl's larger size (3.3 g) goes; the basic bowl's "at least 6.2 g" is over.
    const s = j(await search({ ...BASIC, aim: { by: 'kcal', value: 300 }, caps: { saltCg: 200, satFatDg: 25 } }));
    expect(s.rows.find((r) => r.code === 't-count-01')?.pct).toBe(100);
    expect(s.rows.find((r) => r.code === 't-basic-01')).toBeUndefined();
  });
  it('never offers a size over 2.00 g salt, whatever cap is sent', async () => {
    seed('imp-a', all(), true);
    const big = j(await search({ ...BASIC, caps: { saltCg: 200, satFatDg: null } }));
    expect(big.rows.length).toBe(HIGH.length);
    expect((await search({ ...BASIC, caps: { saltCg: 900, satFatDg: null } })).status).toBe(400);
  });
  it('applies the filters and counts what they left out', async () => {
    seed('imp-a', all(), true);
    const quick = j(await search({ ...BASIC, filters: { readyIn: 15 } }));
    expect(quick.rows.map((r) => r.code).sort()).toEqual([
      't-count-01',
      FUEL_SNACK,
      't-narrow-01',
      't-rule2-01',
      't-usalt-01',
      't-yield-01',
    ]);
    expect(quick.left_out.filters).toBe(5);
    const micro = j(await search({ ...BASIC, filters: { equipment: 'microwave-only' } }));
    expect(micro.rows).toEqual([]);
    expect(micro.left_out.filters).toBe(HIGH.length);
    const lunch = j(await search({ ...BASIC, filters: { meal: 'lunch' } }));
    expect(lunch.rows.map((r) => r.code).sort()).toEqual(['t-narrow-01', 't-usalt-01']);
    // Another meal's recipes are not "left out": they were never in this meal's list.
    expect(lunch.left_out).toEqual({ diet: 0, allergens: 0, caps: 0, filters: 0 });
    const protein = j(
      await search({
        ...BASIC,
        aim: { by: 'kcal', value: 300 },
        filters: { nutrients: [{ key: 'protein', atLeast: 30 }] },
      }),
    );
    expect(protein.rows.map((r) => r.code).sort()).toEqual([
      't-basic-01',
      't-count-01',
      't-packs-01',
      't-pouch-01',
      't-words-01',
      't-yield-01',
    ]);
  });
  it('says which filtered figure is not known for a recipe it keeps (the list shows "salt not known")', async () => {
    seed('imp-a', all(), true);
    const o = JSON.parse(
      (
        await search({
          ...BASIC,
          filters: {
            meal: 'lunch',
            nutrients: [
              { key: 'salt', atMost: 1.5 },
              { key: 'protein', atLeast: 20 },
            ],
          },
        })
      ).text,
    ) as { rows: { code: string; figure_unknown: boolean; unknown_of: string[] }[] };
    const usalt = o.rows.find((r) => r.code === 't-usalt-01');
    expect(usalt).toMatchObject({ figure_unknown: true, unknown_of: ['salt'] });
    expect(o.rows.find((r) => r.code === 't-narrow-01')).toMatchObject({ figure_unknown: false, unknown_of: [] });
  });
  it('No-cook takes a recipe needing only a blender (shakes count as no-cook)', async () => {
    seed('imp-a', [{ e: byCode('t-rule2-01'), row: { equipment: ['blender'] } }], true);
    expect(j(await search({ ...BASIC, filters: { equipment: 'no-cook' } })).rows.map((r) => r.code)).toEqual([
      't-rule2-01',
    ]);
  });
  it('with Moderate protein, only moderate snacks and ranks nearest the moderate share, by the sizes with no protein floor', async () => {
    seed('imp-a', all(), true);
    const o = j(await search({ ...BASIC, aim: { by: 'kcal', value: 500 }, moderateDg: 260 }));
    expect(o.rows.some((r) => r.code === 't-rule2-01')).toBe(false);
    expect(o.rows.some((r) => r.code === 't-modsnack-01')).toBe(true);
    const caps = { saltCg: 200, satFatDg: null };
    // The salty bowl goes down to 75% only without the floor: with a small share, that is the size picked.
    const small = j(await search({ ...BASIC, aim: { by: 'kcal', value: 500 }, moderateDg: 100 }));
    expect(small.rows.find((r) => r.code === 't-salty-01')?.pct).toBe(75);
    // Each meal's list in the order the shared rules give it.
    for (const meal of MEALS) {
      const one = j(await search({ ...BASIC, aim: { by: 'kcal', value: 500 }, moderateDg: 260, filters: { meal } }));
      const want = rank(
        ENTRIES.filter((e) => e.row.meal === meal && (meal !== 'snack' || isModerate(e) || e.code === FUEL_SNACK)).map(
          (e) => ({
            row: e.row,
            picked:
              (e.row.fuel
                ? pickSize(sizesOf(e.code), { by: 'kcal', value: 500 }, caps)
                : pickModerate(nofloorOf(e.code), 260, caps)) ?? (null as never),
          }),
        ),
        { by: 'kcal', value: 500 },
        { lowerSatFat: false, lessSalt: false, moderateProtein: true },
        260,
        FAIR,
      );
      expect(
        one.rows.map((r) => [r.code, r.pct]),
        meal,
      ).toEqual(want.map((w) => [w.row.code, w.picked.size.pct]));
    }
    expect(o.rows.length).toBe(
      ENTRIES.filter((e) => e.row.meal !== 'snack' || isModerate(e) || e.code === FUEL_SNACK).length,
    );
  });
  it('uses the sizes with the floor only without Moderate protein, and the floored sizes for an import without them', async () => {
    seed('imp-a', [{ e: byCode('t-salty-01') }], true);
    expect(j(await search({ ...BASIC, aim: { by: 'kcal', value: 100 } })).rows[0]?.pct).toBe(100);
    sqlite.exec('DELETE FROM recipes');
    seed('imp-b', [{ e: byCode('t-salty-01'), noFloor: false }], true);
    expect(j(await search({ ...BASIC, aim: { by: 'kcal', value: 100 }, moderateDg: 100 })).rows[0]?.pct).toBe(100);
  });
  it('without Moderate protein, a moderate recipe is never listed, found by name, or counted as left out', async () => {
    seed('imp-a', all(), true);
    expect(MODERATE).toEqual(['t-moddin-01', 't-modsnack-01']);
    const o = j(await search(BASIC));
    expect(o.rows.map((r) => r.code).sort()).toEqual(HIGH.map((e) => e.code).sort());
    expect(o.matched).toBe(HIGH.length);
    // By name: nothing, and nothing "left out" either.
    const named = j(await search({ ...BASIC, q: 'moderate' }));
    expect(named.rows).toEqual([]);
    expect(named.left_out).toEqual({ diet: 0, allergens: 0, caps: 0, filters: 0 });
    // The snacks: the high-protein one, and the pre-training one (listed either way).
    expect(
      j(await search({ ...BASIC, filters: { meal: 'snack' } }))
        .rows.map((r) => r.code)
        .sort(),
    ).toEqual([FUEL_SNACK, 't-rule2-01']);
    // Diet, allergies, caps and filters count high-protein recipes only (the moderate dinner is meat, the snack vegan).
    const vegan = j(await search({ diet: 'vegan', allergens: [] }));
    expect(vegan.left_out.diet).toBe(HIGH.filter((e) => e.row.diet !== 'vegan').length);
    const quick = j(await search({ ...BASIC, filters: { equipment: 'microwave-only' } }));
    expect(quick.left_out.filters).toBe(HIGH.length);
    const tight = j(await search({ ...BASIC, caps: { saltCg: 0, satFatDg: null } }));
    expect(tight.left_out.caps).toBe(HIGH.length);
  });
  it('with Moderate protein, moderate recipes join the high-protein ones, and Snack offers moderate snacks only', async () => {
    seed('imp-a', all(), true);
    const din = j(await search({ ...BASIC, moderateDg: 210, filters: { meal: 'dinner' } }));
    expect(din.rows.map((r) => r.code).sort()).toEqual(
      ENTRIES.filter((e) => e.row.meal === 'dinner')
        .map((e) => e.code)
        .sort(),
    );
    const snk = j(await search({ ...BASIC, moderateDg: 60, filters: { meal: 'snack' } }));
    expect(snk.rows.map((r) => r.code).sort()).toEqual([FUEL_SNACK, 't-modsnack-01']);
    // The high-protein snack was never in this list, so it isn't counted.
    expect(snk.left_out).toEqual({ diet: 0, allergens: 0, caps: 0, filters: 0 });
    expect(
      j(await search({ ...BASIC, moderateDg: 60, q: 'moderate' }))
        .rows.map((r) => r.code)
        .sort(),
    ).toEqual(MODERATE);
    // Moderate protein on with no share to rank by (no weight, no protein target): the same recipes, sized by the aim.
    const aim = { by: 'kcal', value: 190 } as const;
    const noShare = j(await search({ ...BASIC, moderate: true, aim, filters: { meal: 'snack' } }));
    expect(noShare.rows.map((r) => [r.code, r.pct]).sort()).toEqual(
      [FUEL_SNACK, 't-modsnack-01'].map((c) => [
        c,
        pickSize(sizesOf(c), aim, { saltCg: 200, satFatDg: null })?.size.pct,
      ]),
    );
    expect(
      j(await search({ ...BASIC, moderate: false, filters: { meal: 'snack' } }))
        .rows.map((r) => r.code)
        .sort(),
    ).toEqual([FUEL_SNACK, 't-rule2-01']);
  });
  it('lists a pre-training snack (a fuel band) with Moderate protein off or on, though it has no protein floor', async () => {
    seed('imp-a', all(), true);
    expect(byCode(FUEL_SNACK).row).toMatchObject({ meal: 'snack', protein_floor_g: 0, fuel: 'snack-1-3h' });
    const off = j(await search({ ...BASIC, filters: { meal: 'snack' } }));
    expect(off.rows.map((r) => r.code).sort()).toEqual([FUEL_SNACK, 't-rule2-01']);
    const on = j(await search({ ...BASIC, moderateDg: 60, filters: { meal: 'snack' } }));
    expect(on.rows.map((r) => r.code).sort()).toEqual([FUEL_SNACK, 't-modsnack-01']);
    // Found by name either way, and never counted as left out by the switch.
    expect(j(await search({ ...BASIC, q: 'before training' })).rows.map((r) => r.code)).toEqual([FUEL_SNACK]);
    expect(j(await search({ ...BASIC, moderate: true, q: 'before training' })).rows.map((r) => r.code)).toEqual([
      FUEL_SNACK,
    ]);
    // A fuel band with a floor (the dinner band) changes nothing for a dinner: listed either way, as before.
    expect(j(await search({ ...BASIC, filters: { meal: 'dinner' } })).rows.map((r) => r.code)).toContain('t-yield-01');
  });
  it("sizes a pre-training recipe by the meal's calories from its own sizes with Moderate protein on, never over_moderate", async () => {
    seed('imp-a', all(), true);
    type R = { code: string; pct: number; reason: string; over_moderate: boolean };
    const caps = { saltCg: 200, satFatDg: null };
    for (const [meal, code, kcal, share] of [
      ['snack', FUEL_SNACK, 400, 60],
      ['dinner', 't-yield-01', 700, 260],
    ] as const) {
      const o = JSON.parse(
        (await search({ ...BASIC, aim: { by: 'kcal', value: kcal }, moderateDg: share, filters: { meal } })).text,
      ) as { rows: R[] };
      const row = o.rows.find((r) => r.code === code);
      const want = pickSize(sizesOf(code), { by: 'kcal', value: kcal }, caps);
      expect(row, code).toMatchObject({ pct: want?.size.pct, reason: want?.reason, over_moderate: false });
      // As with the switch off.
      const off = j(await search({ ...BASIC, aim: { by: 'kcal', value: kcal }, filters: { meal } }));
      expect(off.rows.find((r) => r.code === code)?.pct).toBe(row?.pct);
    }
  });
  it('with calories off, a pre-training recipe is as written for one, not pushed to its largest size by protein', async () => {
    seed('imp-a', all(), true);
    const o = j(await search({ ...BASIC, aim: { by: 'protein', value: 40 }, filters: { meal: 'snack' } }));
    const fuel = o.rows.find((r) => r.code === FUEL_SNACK),
      auth = byCode(FUEL_SNACK).sizes;
    expect(fuel).toMatchObject({ pct: auth.stepper[auth.authored_index]?.pct, reason: 'sized' });
    // The high-protein snack beside it is still sized by protein.
    const other = o.rows.find((r) => r.code === 't-rule2-01');
    expect(other?.pct).toBe(
      pickSize(sizesOf('t-rule2-01'), { by: 'protein', value: 40 }, { saltCg: 200, satFatDg: null })?.size.pct,
    );
  });
  it('takes a recipe with no protein floor given (null) as high-protein: listed without Moderate protein', async () => {
    seed('imp-a', [{ e: byCode('t-rule2-01'), row: { protein_floor_g: null } }, { e: byCode('t-modsnack-01') }], true);
    expect(j(await search({ ...BASIC, filters: { meal: 'snack' } })).rows.map((r) => r.code)).toEqual(['t-rule2-01']);
    expect(j(await search({ ...BASIC, moderateDg: 60, filters: { meal: 'snack' } })).rows.map((r) => r.code)).toEqual([
      't-modsnack-01',
    ]);
  });
  it('takes a recipe whose search row has no protein floor at all (no key) as high-protein', async () => {
    seed('imp-a', [{ e: byCode('t-rule2-01') }, { e: byCode('t-modsnack-01') }], true);
    sqlite
      .prepare("UPDATE recipes SET summary = json_remove(summary, '$.protein_floor_g') WHERE code = ?")
      .run('t-rule2-01');
    const stored = sqlite.prepare('SELECT summary FROM recipes WHERE code = ?').get('t-rule2-01') as {
      summary: string;
    };
    expect(Object.hasOwn(JSON.parse(stored.summary), 'protein_floor_g')).toBe(false);
    expect(j(await search({ ...BASIC, filters: { meal: 'snack' } })).rows.map((r) => r.code)).toEqual(['t-rule2-01']);
    expect(j(await search({ ...BASIC, moderateDg: 60, filters: { meal: 'snack' } })).rows.map((r) => r.code)).toEqual([
      't-modsnack-01',
    ]);
  });
  it('skips a recipe whose search row is not JSON, and still lists the rest, with Moderate protein off or on', async () => {
    const bad = HIGH.find((e) => e.row.meal === 'dinner') as ExportEntry;
    seed('imp-a', all(), true);
    sqlite.prepare("UPDATE recipes SET summary = '{not json' WHERE code = ?").run(bad.code);
    const off = await search({ ...BASIC, filters: { meal: 'dinner' } });
    expect(off.status).toBe(200);
    expect(
      j(off)
        .rows.map((r) => r.code)
        .sort(),
    ).toEqual(
      HIGH.filter((e) => e.row.meal === 'dinner' && e.code !== bad.code)
        .map((e) => e.code)
        .sort(),
    );
    const on = await search({ ...BASIC, moderateDg: 210, filters: { meal: 'dinner' } });
    expect(on.status).toBe(200);
    expect(
      j(on)
        .rows.map((r) => r.code)
        .sort(),
    ).toEqual(
      ENTRIES.filter((e) => e.row.meal === 'dinner' && e.code !== bad.code)
        .map((e) => e.code)
        .sort(),
    );
    // The moderate snack (and the pre-training one) still found with the bad row in the same import.
    expect(
      j(await search({ ...BASIC, moderate: true, filters: { meal: 'snack' } }))
        .rows.map((r) => r.code)
        .sort(),
    ).toEqual([FUEL_SNACK, 't-modsnack-01']);
  });
  it(`returns at most ${SEARCH_ROWS} recipes, and how many matched`, async () => {
    const many = Array.from({ length: 64 }, (_, i) => {
      const e = DINNERS[i % DINNERS.length] as ExportEntry;
      return { e, row: { code: `t-many-${String(i).padStart(2, '0')}` } };
    });
    seed('imp-a', many, true);
    const o = j(await search({ ...BASIC, filters: { meal: 'dinner' } }));
    expect(o.rows.length).toBe(SEARCH_ROWS);
    expect(o.matched).toBe(64);
  });
  it("puts recipes opened on the phone (seen, in the body) after the rest of their band, in the person's own order", async () => {
    // Twenty copies of one recipe: one band, so only being opened and the person's order tell them apart.
    const many = Array.from({ length: 20 }, (_, i) => ({
      e: byCode('t-count-01'),
      row: { code: `t-same-${String(i).padStart(2, '0')}` },
    }));
    seed('imp-a', many, true);
    const codes = async (b: Record<string, unknown>) => j(await search(b)).rows.map((r) => r.code);
    const dinner = { ...BASIC, aim: { by: 'kcal', value: 400 }, filters: { meal: 'dinner' } };
    const plain = await codes(dinner);
    expect(plain).toHaveLength(20);
    expect(plain).not.toEqual([...plain].sort());
    expect(await codes(dinner)).toEqual(plain);
    const opened = plain.slice(0, 2);
    const after = await codes({ ...dinner, seen: opened });
    expect(after.slice(-2)).toEqual(opened);
    expect(after.slice(0, -2)).toEqual(plain.slice(2));
    // Another person's order differs.
    const sam = await call('/api/recipes/search', {
      method: 'POST',
      jwt: await token({ email: 'sam@example.com' }),
      body: JSON.stringify(dinner),
      headers: { 'X-Slancio-Account': 'sam@example.com' },
    });
    expect(j(sam).rows.map((r) => r.code)).not.toEqual(plain);
  });
  it("the person's own order holds all week (Back or a new search keeps it) and changes with London's week", async () => {
    const many = Array.from({ length: 20 }, (_, i) => ({
      e: byCode('t-count-01'),
      row: { code: `t-same-${String(i).padStart(2, '0')}` },
    }));
    seed('imp-a', many, true);
    const dinner = { ...BASIC, aim: { by: 'kcal', value: 400 }, filters: { meal: 'dinner' } };
    const at = async (t: number) => {
      vi.setSystemTime(t);
      try {
        // A sign-in from that moment (one from the pinned day would have run out).
        const r = await call('/api/recipes/search', {
          method: 'POST',
          jwt: await token(),
          body: JSON.stringify(dinner),
        });
        return j(r).rows.map((x) => x.code);
      } finally {
        vi.setSystemTime(NOW);
      }
    };
    const wed = await at(NOW);
    // Monday 21 Dec 00:00 to Sunday 27 Dec 23:59 in London (GMT in December): the same week, the same order.
    expect(await at(Date.UTC(2026, 11, 21, 0, 0))).toEqual(wed);
    expect(await at(Date.UTC(2026, 11, 27, 23, 59))).toEqual(wed);
    // The next Monday: a new order, the same recipes.
    const next = await at(Date.UTC(2026, 11, 28, 0, 0));
    expect(next).not.toEqual(wed);
    expect([...next].sort()).toEqual([...wed].sort());
  });
  it('says which order the list is in (the live import and the week), so a later page from another order is noticed', async () => {
    seed('imp-a', all(), true);
    const dinner = { ...BASIC, filters: { meal: 'dinner' } };
    const at = async (t: number, b: Record<string, unknown> = dinner) => {
      vi.setSystemTime(t);
      try {
        const r = await call('/api/recipes/search', { method: 'POST', jwt: await token(), body: JSON.stringify(b) });
        return JSON.parse(r.text) as { order?: string; matched: number };
      } finally {
        vi.setSystemTime(NOW);
      }
    };
    const wed = await at(NOW);
    expect(wed.order).toBe('imp-a 2026-12-21');
    // The same all week, for any page, filter or opened codes; never the person's address.
    expect((await at(Date.UTC(2026, 11, 27, 23, 59), { ...dinner, offset: 20, seen: ['t-count-01'] })).order).toBe(
      wed.order,
    );
    expect(wed.order).not.toContain('@');
    // Monday in London: another order.
    expect((await at(Date.UTC(2026, 11, 28, 0, 0))).order).toBe('imp-a 2026-12-28');
    // The same recipes imported again (a correction): the same count, another order.
    seed('imp-b', all(), true);
    const again = await at(NOW);
    expect(again.matched).toBe(wed.matched);
    expect(again.order).toBe('imp-b 2026-12-21');
  });
  it('takes the week in London: in summer it turns at midnight there, an hour before midnight UTC', () => {
    // Sunday 27 June 2027, 23:30 UTC is Monday 28 June, 00:30 in London (BST).
    expect(rankSeed('alex@example.com', Date.UTC(2027, 5, 27, 23, 30))).toBe('alex@example.com\n2027-06-28');
    expect(rankSeed('alex@example.com', Date.UTC(2027, 5, 27, 22, 30))).toBe('alex@example.com\n2027-06-21');
    expect(rankSeed('alex@example.com', NOW)).toBe('alex@example.com\n2026-12-21');
  });
  it('takes at most 50 opened codes, each a code, each once', async () => {
    seed('imp-a', all(), true);
    const codes50 = Array.from({ length: 50 }, (_, i) => `t-x-${i}`);
    expect((await search({ ...BASIC, seen: codes50 })).status).toBe(200);
    expect((await search({ ...BASIC, seen: [] })).status).toBe(200);
    for (const seen of [[...codes50, 't-x-50'], ['t-a', 't-a'], ['bad code!'], ['x'.repeat(17)], 't-a', [3], null])
      expect((await search({ ...BASIC, seen })).status, JSON.stringify(seen)).toBe(400);
  });
  it(`with an offset, a page of ${PAGE_ROWS} from it and how many matched; the pages add up to the whole list`, async () => {
    const many = Array.from({ length: 64 }, (_, i) => {
      const e = DINNERS[i % DINNERS.length] as ExportEntry;
      return { e, row: { code: `t-many-${String(i).padStart(2, '0')}` } };
    });
    seed('imp-a', many, true);
    const body = { ...BASIC, aim: { by: 'kcal', value: 500 }, filters: { meal: 'dinner' } };
    const pages: string[][] = [];
    for (const offset of [0, 20, 40, 60]) {
      const o = JSON.parse((await search({ ...body, offset })).text) as Out & { offset: number };
      expect(o.matched).toBe(64);
      expect(o.offset).toBe(offset);
      pages.push(o.rows.map((r) => r.code));
    }
    expect(pages.map((p) => p.length)).toEqual([20, 20, 20, 4]);
    const whole = pages.flat();
    expect(new Set(whole).size).toBe(64);
    // No offset: the first 50 as before, in the same order as the pages.
    const legacy = j(await search(body));
    expect(legacy.rows.map((r) => r.code)).toEqual(whole.slice(0, SEARCH_ROWS));
    expect(j(await search({ ...body, offset: 64 })).rows).toEqual([]);
    expect(j(await search({ ...body, offset: MAX_RECIPES })).rows).toEqual([]);
    for (const offset of [-1, 1.5, MAX_RECIPES + 1, '20', null])
      expect((await search({ ...body, offset })).status, String(offset)).toBe(400);
    // Its own limit (Another snack looks at the first 50 while the list pages by 20), never past SEARCH_ROWS.
    expect(j(await search({ ...body, offset: 0, limit: SEARCH_ROWS })).rows.map((r) => r.code)).toEqual(
      whole.slice(0, SEARCH_ROWS),
    );
    expect(j(await search({ ...body, offset: 60, limit: 3 })).rows.map((r) => r.code)).toEqual(whole.slice(60, 63));
    for (const limit of [0, -1, 1.5, SEARCH_ROWS + 1, '20', null])
      expect((await search({ ...body, offset: 0, limit })).status, String(limit)).toBe(400);
  });
  it('filters by cuisines, dish family and Before training, counted as filters, across meals', async () => {
    seed('imp-a', all(), true);
    const codes = async (filters: Record<string, unknown>) => {
      const o = j(await search({ ...BASIC, filters }));
      return { codes: o.rows.map((r) => r.code).sort(), out: o.left_out.filters };
    };
    expect(await codes({ meal: 'dinner', cuisines: ['italian', 'indian'] })).toEqual({
      codes: ['t-count-01', 't-salty-01'],
      out: 5,
    });
    expect((await codes({ meal: 'dinner', family: 'stir-fry' })).codes).toEqual(['t-words-01']);
    expect((await codes({ meal: 'dinner', fuel: true })).codes).toEqual(['t-yield-01']);
    expect((await codes({ meal: 'snack', fuel: true })).codes).toEqual([FUEL_SNACK]);
    expect((await codes({ fuel: true })).codes).toEqual([FUEL_SNACK, 't-yield-01']);
    // Off is the same as not given.
    expect((await codes({ meal: 'dinner', fuel: false })).codes).toEqual((await codes({ meal: 'dinner' })).codes);
    // An import from before tool 14 (no browsing fields): nothing matches a browsing filter.
    seed(
      'imp-b',
      ENTRIES.map((e) => {
        const { cuisine: _c, family: _f, fuel: _u, ...row } = e.row;
        return { e: { ...e, row: row as RecipeRow } };
      }),
      true,
    );
    expect((await codes({ fuel: true })).codes).toEqual([]);
    for (const bad of [
      { cuisines: ['martian'] },
      { cuisines: ['thai', 'thai'] },
      { cuisines: 'thai' },
      { family: 'casserole' },
      { family: ['pasta'] },
      { fuel: 'snack-1-3h' },
      { fuel: 1 },
    ])
      expect((await search({ ...BASIC, filters: bad })).status, JSON.stringify(bad)).toBe(400);
  });
  it("a pre-training recipe's row says its band and its carbohydrate for your portion; others say neither", async () => {
    seed('imp-a', all(), true);
    const o = JSON.parse(
      (await search({ ...BASIC, aim: { by: 'kcal', value: 200 }, filters: { meal: 'snack' } })).text,
    ) as {
      rows: { code: string; fuel?: string; carbs?: number | null; pct: number }[];
    };
    const fuel = o.rows.find((r) => r.code === FUEL_SNACK),
      other = o.rows.find((r) => r.code === 't-rule2-01');
    const picked = pickSize(sizesOf(FUEL_SNACK), { by: 'kcal', value: 200 }, { saltCg: 200, satFatDg: null });
    expect(fuel).toMatchObject({ fuel: 'snack-1-3h', carbs: picked?.size.nutrition.carbohydrate.value });
    expect(other).not.toHaveProperty('fuel');
    expect(other).not.toHaveProperty('carbs');
  });
  it('says which cuisines have a recipe within diet, allergies, the caps and the other filters (not the cuisines picked)', async () => {
    seed('imp-a', all(), true);
    const avail = async (b: Record<string, unknown>) =>
      ((JSON.parse((await search(b)).text) as { cuisines?: string[] }).cuisines ?? []).sort();
    const dinners = [
      ...new Set(HIGH.filter((e) => e.row.meal === 'dinner').map((e) => e.row.cuisine as string)),
    ].sort();
    expect(await avail({ ...BASIC, filters: { meal: 'dinner' } })).toEqual(dinners);
    // The cuisines picked don't change it; the other filters and the caps do, so a cuisine offered always has a
    // recipe ("Show 0" never follows a tap on one).
    expect(await avail({ ...BASIC, filters: { meal: 'dinner', cuisines: ['italian'] } })).toEqual(dinners);
    expect(await avail({ ...BASIC, filters: { meal: 'dinner', readyIn: 15, cuisines: ['thai'] } })).toEqual([
      'italian',
      'spanish',
    ]);
    expect(await avail({ ...BASIC, caps: { saltCg: 0, satFatDg: null }, filters: { meal: 'dinner' } })).toEqual([]);
    expect(
      await avail({ ...BASIC, filters: { meal: 'dinner', nutrients: [{ key: 'protein', atLeast: 400 }] } }),
    ).toEqual([]);
    for (const c of dinners) {
      const o = j(await search({ ...BASIC, filters: { meal: 'dinner', readyIn: 20, cuisines: [c] } }));
      const offered = await avail({ ...BASIC, filters: { meal: 'dinner', readyIn: 20 } });
      if (offered.includes(c)) expect(o.matched, c).toBeGreaterThan(0);
      else expect(o.matched, c).toBe(0);
    }
    // Moderate protein adds the moderate dinner's.
    expect(await avail({ ...BASIC, moderateDg: 260, filters: { meal: 'dinner' } })).toContain('modern');
    expect(dinners).not.toContain('modern');
    // Diet and allergies narrow it: every made-up dinner is meat, and the basic bowl has eggs.
    expect(await avail({ diet: 'vegan', allergens: [], filters: { meal: 'dinner' } })).toEqual([]);
    expect(await avail({ ...BASIC, allergens: ['eggs'], filters: { meal: 'dinner' } })).not.toContain('british');
    expect(await avail({ ...BASIC, filters: { meal: 'dinner', diet: 'vegetarian' } })).toEqual([]);
    // An import from before tool 14 has none, so the app offers no cuisine.
    seed(
      'imp-b',
      ENTRIES.map((e) => {
        const { cuisine: _c, family: _f, fuel: _u, ...row } = e.row;
        return { e: { ...e, row: row as RecipeRow } };
      }),
      true,
    );
    expect(await avail({ ...BASIC, filters: { meal: 'dinner' } })).toEqual([]);
  });
  it('says how many recipes each dish family has within diet, allergies, the caps and the other filters (not the family picked), biggest first', async () => {
    // Made-up copies: 3 curries (one with eggs, one a 12-minute one), 2 pastas, 1 stew, from the dinners as written.
    const copy = (code: string, from: string, family: string, row: Partial<RecipeRow> = {}) => ({
      e: byCode(from),
      row: { code, family, ...row } as Partial<RecipeRow>,
    });
    seed(
      'imp-a',
      [
        copy('t-fam-c1', 't-salty-01', 'curry'),
        copy('t-fam-c2', 't-salty-01', 'curry', { allergens: ['eggs'] }),
        copy('t-fam-c3', 't-count-01', 'curry', { cuisine: 'italian' }),
        copy('t-fam-p1', 't-count-01', 'pasta'),
        copy('t-fam-p2', 't-salty-01', 'pasta', { cuisine: 'italian' }),
        copy('t-fam-s1', 't-packs-01', 'stew'),
      ],
      true,
    );
    type Fam = { family: string; n: number }[];
    const fams = async (b: Record<string, unknown>) => {
      const o = JSON.parse((await search(b)).text) as { families?: Fam; matched: number };
      return { families: o.families, matched: o.matched };
    };
    const dinner = { ...BASIC, filters: { meal: 'dinner' } };
    // Biggest first, then by key; with no family picked they add up to what matched.
    expect(await fams(dinner)).toEqual({
      families: [
        { family: 'curry', n: 3 },
        { family: 'pasta', n: 2 },
        { family: 'stew', n: 1 },
      ],
      matched: 6,
    });
    // The family picked narrows the list, not the counts, so another family can still be picked.
    expect(await fams({ ...BASIC, filters: { meal: 'dinner', family: 'pasta' } })).toEqual({
      families: [
        { family: 'curry', n: 3 },
        { family: 'pasta', n: 2 },
        { family: 'stew', n: 1 },
      ],
      matched: 2,
    });
    // The cuisines offered stay within the family picked (a tap on one never leads to "Show 0").
    expect(
      (JSON.parse((await search({ ...BASIC, filters: { meal: 'dinner', family: 'pasta' } })).text) as { cuisines: [] })
        .cuisines,
    ).toEqual(['italian']);
    // Allergies, the cuisines picked and the other filters narrow them; a family with none left isn't there.
    expect((await fams({ ...BASIC, allergens: ['eggs'], filters: { meal: 'dinner' } })).families).toEqual([
      { family: 'curry', n: 2 },
      { family: 'pasta', n: 2 },
      { family: 'stew', n: 1 },
    ]);
    expect((await fams({ ...BASIC, filters: { meal: 'dinner', cuisines: ['italian'] } })).families).toEqual([
      { family: 'pasta', n: 2 },
      { family: 'curry', n: 1 },
    ]);
    expect((await fams({ ...BASIC, filters: { meal: 'dinner', readyIn: 15 } })).families).toEqual([
      { family: 'curry', n: 1 },
      { family: 'pasta', n: 1 },
    ]);
    expect(
      (await fams({ ...BASIC, caps: { saltCg: 0, satFatDg: null }, filters: { meal: 'dinner' } })).families,
    ).toEqual([]);
    // Another meal: its own families only.
    expect((await fams({ ...BASIC, filters: { meal: 'lunch' } })).families).toEqual([]);
    // What the family picked leaves out is counted with the filters, as before.
    const o = j(await search({ ...BASIC, filters: { meal: 'dinner', family: 'stew' } }));
    expect(o.left_out).toEqual({ diet: 0, allergens: 0, caps: 0, filters: 5 });
    // An import from before tool 14 has none, so the app shows no Dish row.
    seed(
      'imp-b',
      ENTRIES.map((e) => {
        const { cuisine: _c, family: _f, fuel: _u, ...row } = e.row;
        return { e: { ...e, row: row as RecipeRow } };
      }),
      true,
    );
    expect((await fams(dinner)).families).toEqual([]);
  });
  it('families: any of several dish families (the Recipes page’s Something different), not counted against the counts', async () => {
    const copy = (code: string, from: string, family: string) => ({
      e: byCode(from),
      row: { code, family } as Partial<RecipeRow>,
    });
    seed(
      'imp-a',
      [
        copy('t-fam-c1', 't-salty-01', 'curry'),
        copy('t-fam-c2', 't-count-01', 'curry'),
        copy('t-fam-c3', 't-salty-01', 'curry'),
        copy('t-fam-p1', 't-count-01', 'pasta'),
        copy('t-fam-s1', 't-packs-01', 'stew'),
      ],
      true,
    );
    const o = (await search({ ...BASIC, filters: { meal: 'dinner', families: ['pasta', 'stew'] } })).text;
    const out = JSON.parse(o) as Out & { families: { family: string; n: number }[] };
    expect(out.rows.map((r) => r.code).sort()).toEqual(['t-fam-p1', 't-fam-s1']);
    expect(out.matched).toBe(2);
    expect(out.left_out.filters).toBe(3);
    // The counts are every family's, as with one family picked.
    expect(out.families).toEqual([
      { family: 'curry', n: 3 },
      { family: 'pasta', n: 1 },
      { family: 'stew', n: 1 },
    ]);
    for (const bad of [[], ['martian'], ['pasta', 'pasta'], 'pasta', [1]])
      expect((await search({ ...BASIC, filters: { meal: 'dinner', families: bad } })).status, String(bad)).toBe(400);
  });
  it('proteins: any of the main proteins picked; an import without them (tool 14) is still served, with no protein counts', async () => {
    seed('imp-a', all(), true);
    type F = { rows: { code: string }[]; facets?: { proteins?: Record<string, number> } };
    const ask = async (filters: Record<string, unknown>) =>
      JSON.parse((await search({ ...BASIC, filters: { meal: 'dinner', ...filters } })).text) as F;
    expect((await ask({ proteins: ['pork'] })).rows.map((r) => r.code).sort()).toEqual(['t-packs-01', 't-yield-01']);
    expect((await ask({ proteins: ['pork', 'lamb'] })).rows.map((r) => r.code).sort()).toEqual([
      't-packs-01',
      't-salty-01',
      't-yield-01',
    ]);
    // Counted with every other group applied, not its own.
    const counts = { chicken: 3, beef: 1, pork: 2, lamb: 1 };
    expect((await ask({})).facets?.proteins).toEqual(counts);
    expect((await ask({ proteins: ['pork'] })).facets?.proteins).toEqual(counts);
    expect((await ask({ cuisines: ['indian'] })).facets?.proteins).toEqual({ chicken: 0, beef: 0, pork: 0, lamb: 1 });
    for (const bad of [['martian'], ['pork', 'pork'], 'pork', [3]])
      expect((await search({ ...BASIC, filters: { meal: 'dinner', proteins: bad } })).status, String(bad)).toBe(400);
    // A recipe with no main protein (null) is listed while no protein is picked, and never once one is.
    seed(
      'imp-n',
      ENTRIES.map((e) => ({ e, row: e.code === 't-basic-01' ? ({ main_protein: null } as Partial<RecipeRow>) : {} })),
      true,
    );
    expect((await ask({})).rows.map((r) => r.code)).toContain('t-basic-01');
    expect((await ask({ proteins: ['chicken'] })).rows.map((r) => r.code).sort()).toEqual(['t-pouch-01', 't-words-01']);
    // The live import from before tool 15: its rows have no main_protein. Served as before; no protein counts; a
    // protein picked matches nothing.
    seed(
      'imp-b',
      ENTRIES.map((e) => {
        const { main_protein: _p, ...row } = e.row as RecipeRow & { main_protein?: unknown };
        return { e: { ...e, row: row as RecipeRow } };
      }),
      true,
    );
    const old = await ask({});
    expect(old.rows).toHaveLength(7);
    expect(old.facets).toBeDefined();
    expect(old.facets && 'proteins' in old.facets).toBe(false);
    expect((await ask({ proteins: ['pork'] })).rows).toEqual([]);
  });
  it('leave out: in neither the name nor any ingredient’s name; must have is gone (Cook with took its place)', async () => {
    seed('imp-a', all(), true);
    const codes = async (filters: Record<string, unknown>) =>
      j(await search({ ...BASIC, filters: { meal: 'dinner', ...filters } }))
        .rows.map((r) => r.code)
        .sort();
    // "beans" is an ingredient of four dinners ("food G beans, drained" among them).
    expect(await codes({ avoid: ['beans'] })).toEqual(['t-count-01', 't-pouch-01', 't-words-01']);
    expect(await codes({ avoid: ['BEANS', 'mince'] })).toEqual(['t-count-01', 't-words-01']);
    // In the name too.
    expect(await codes({ avoid: ['counted'] })).not.toContain('t-count-01');
    // LIKE's wildcards are letters; a long word in many bytes is cut to fit, never refused by the database.
    expect(await codes({ avoid: ['%'] })).toHaveLength(7);
    expect((await search({ ...BASIC, filters: { meal: 'dinner', avoid: ['é'.repeat(30)] } })).status).toBe(200);
    for (const bad of [
      ['a', 'b', 'c', 'd', 'e', 'f'],
      ['x'.repeat(31)],
      [''],
      [' beans'],
      ['beans', 'Beans'],
      [3],
      'beans',
      ['a\u0001b'],
    ])
      expect((await search({ ...BASIC, filters: { meal: 'dinner', avoid: bad } })).status, `avoid ${bad}`).toBe(400);
    // Must have went with Cook with (25 Dec): it is refused, as any unknown filter is.
    expect((await search({ ...BASIC, filters: { meal: 'dinner', must: ['grain'] } })).status).toBe(400);
  });
  /** A Cook with search for dinner: its rows (each with what it uses and needs) and counts. */
  type Cook = {
    rows: { code: string; cook?: { uses: number; more: number } }[];
    matched: number;
    left_out: Out['left_out'];
    unopened_first: boolean;
    facets: { cuisines: Record<string, number>; proteins?: Record<string, number>; readyIn: Record<string, number> };
    quick: Record<string, number>;
  };
  const cook = async (filters: Record<string, unknown>, more: Record<string, unknown> = {}) =>
    JSON.parse(
      (await search({ ...BASIC, aim: { by: 'kcal', value: 700 }, ...more, filters: { meal: 'dinner', ...filters } }))
        .text,
    ) as Cook;
  it('cook with: any recipe using one of yours, most of yours first, then the fewest more to get, then best fit', async () => {
    seed('imp-a', all(), true);
    const fit = (await cook({})).rows.map((r) => r.code);
    // Without Cook with, no row says anything about it.
    expect((await cook({})).rows.every((r) => !('cook' in r))).toBe(true);
    const got = await cook({ cookWith: ['food M meat', 'food F grain'] });
    // Uses 2: words (2 more to get), packs (3), basic (8); then uses 1, 2 more each: yield and pouch, in best-fit order.
    expect(got.rows.map((r) => r.code)).toEqual([
      't-words-01',
      't-packs-01',
      't-basic-01',
      ...fit.filter((c) => c === 't-yield-01' || c === 't-pouch-01'),
    ]);
    expect(Object.fromEntries(got.rows.map((r) => [r.code, r.cook]))).toEqual({
      't-words-01': { uses: 2, more: 2 },
      't-packs-01': { uses: 2, more: 3 },
      't-basic-01': { uses: 2, more: 8 },
      't-yield-01': { uses: 1, more: 2 },
      't-pouch-01': { uses: 1, more: 2 },
    });
    // A recipe using none of them is left out, counted with the filters.
    expect(got.matched).toBe(5);
    expect(got.left_out.filters).toBe(2);
    // The names in any case; none of them at all: no Cook with.
    expect((await cook({ cookWith: ['FOOD M MEAT', 'Food F Grain'] })).rows).toEqual(got.rows);
    expect((await cook({ cookWith: [] })).rows.map((r) => r.code)).toEqual(fit);
    // The order isn't best fit, so the unopened line never shows.
    expect((await cook({ cookWith: ['food M meat'] }, { seen: [fit[0]] })).unopened_first).toBe(false);
  });
  it('cook with: a sort picked still decides the order (Quickest, Most protein), among the recipes using yours', async () => {
    seed('imp-a', all(), true);
    const want = ['food M meat', 'food F grain'];
    const quick = (await cook({ cookWith: want, sort: 'quick' })).rows;
    const plainQuick = (await cook({ sort: 'quick' })).rows.map((r) => r.code);
    expect(quick.map((r) => r.code)).toEqual(plainQuick.filter((c) => quick.some((r) => r.code === c)));
    expect(quick.every((r) => r.cook && r.cook.uses > 0)).toBe(true);
    const most = (await cook({ cookWith: want, sort: 'protein' })).rows.map((r) => r.code);
    const plainMost = (await cook({ sort: 'protein' })).rows.map((r) => r.code);
    expect(most).toEqual(plainMost.filter((c) => most.includes(c)));
    // Best fit picked outright is the Cook with order: it is the list's own while Cook with is on.
    expect((await cook({ cookWith: want, sort: 'fit' })).rows).toEqual((await cook({ cookWith: want })).rows);
  });
  it('cook with: equals keep best-fit order (the person’s own order of near-equal fits)', async () => {
    const copies = Array.from({ length: 8 }, (_, i) => ({ e: byCode('t-count-01'), row: { code: `t-same-${i}` } }));
    seed('imp-a', copies, true);
    const fit = (await cook({}, { aim: { by: 'kcal', value: 400 } })).rows.map((r) => r.code);
    expect(fit).not.toEqual([...fit].sort());
    const got = await cook({ cookWith: ['food M steak'] }, { aim: { by: 'kcal', value: 400 } });
    expect(got.rows.map((r) => r.code)).toEqual(fit);
    expect(got.rows.every((r) => r.cook?.uses === 1 && r.cook.more === 1)).toBe(true);
  });
  it(`cook with: the basics (${BASICS.join(', ')}) are never something more to get, nor offered to pick`, async () => {
    const shops: [string, string][] = [
      ['food M meat', 'meat'],
      ['salt', 'cupboard'],
      ['ground black pepper', 'cupboard'],
      ['rapeseed oil', 'cupboard'],
      ['olive oil', 'cupboard'],
      ['water', 'cupboard'],
      ['food H greens', 'veg'],
    ];
    seed('imp-a', [{ e: byCode('t-words-01'), row: { shops } }], true);
    expect((await cook({ cookWith: ['food M meat'] })).rows[0]?.cook).toEqual({ uses: 1, more: 1 });
    // Picking a basic is refused: it would match nearly every recipe (the ingredients list leaves them out too).
    for (const b of BASICS)
      expect((await search({ ...BASIC, filters: { meal: 'dinner', cookWith: [b] } })).status).toBe(400);
  });
  it('cook with: up to 10 shop names, each once whatever its case; one the live import doesn’t have matches nothing', async () => {
    seed('imp-a', all(), true);
    const status = async (cookWith: unknown) =>
      (await search({ ...BASIC, filters: { meal: 'dinner', cookWith } })).status;
    const known = [...new Set(ENTRIES.flatMap((e) => shopsOf(e.body).map(([s]) => s)))];
    expect(known.length).toBeGreaterThan(10);
    expect(await status(known.slice(0, 10))).toBe(200);
    for (const bad of [
      known.slice(0, 11),
      ['food M meat', 'Food M Meat'],
      ['food M meat '],
      [''],
      ['x'.repeat(121)],
      ['food M meat\u0001'],
      [3],
      'food M meat',
      null,
    ])
      expect(await status(bad), JSON.stringify(bad)).toBe(400);
    // A name the live import doesn't have (renamed, or only an older import's), or only part of one: it matches
    // nothing, and never fails the search (the app may hold a name from before an import).
    seed('imp-b', [{ e: byCode('t-words-01'), row: { shops: [['food Q older', 'veg']] } }]);
    for (const gone of [['food Q older'], ['food Z nothing'], ['food M']]) {
      const r = await cook({ cookWith: gone });
      expect(r.matched, JSON.stringify(gone)).toBe(0);
      expect(r.rows).toEqual([]);
    }
    // With a name it has, that one counts.
    const mixed = await cook({ cookWith: ['food Z nothing', 'food M steak'] });
    expect(mixed.rows.map((r) => [r.code, r.cook])).toEqual([['t-count-01', { uses: 1, more: 1 }]]);
    // A name the live import has in another meal only (limes: a lunch) just matches no dinner.
    expect((await cook({ cookWith: ['limes'] })).matched).toBe(0);
  });
  it('cook with: the counts on each option and the quick chips count only recipes using yours; the options stay at 0', async () => {
    seed('imp-a', all(), true);
    const want = ['food G beans'];
    const got = await cook({ cookWith: want });
    // "food G beans": basic, packs and yield.
    expect(got.rows.map((r) => r.code).sort()).toEqual(['t-basic-01', 't-packs-01', 't-yield-01']);
    const byCuisine: Record<string, number> = {},
      byProtein: Record<string, number> = {};
    for (const e of ENTRIES.filter((x) => got.rows.some((r) => r.code === x.code))) {
      if (e.row.cuisine) byCuisine[e.row.cuisine] = (byCuisine[e.row.cuisine] ?? 0) + 1;
      if (e.row.main_protein) byProtein[e.row.main_protein] = (byProtein[e.row.main_protein] ?? 0) + 1;
    }
    for (const [c, n] of Object.entries(got.facets.cuisines)) expect(n, c).toBe(byCuisine[c] ?? 0);
    for (const [p, n] of Object.entries(got.facets.proteins ?? {})) expect(n, p).toBe(byProtein[p] ?? 0);
    expect(got.facets.readyIn.any).toBe(3);
    expect(got.quick.ready30).toBe(
      ENTRIES.filter((e) => got.rows.some((r) => r.code === e.code) && !e.row.overnight && e.row.minutes <= 30).length,
    );
    // A name no dinner uses: every cuisine and protein the meal has is still there, at 0.
    const none = await cook({ cookWith: ['limes'] });
    expect(Object.keys(none.facets.cuisines).sort()).toEqual(Object.keys((await cook({})).facets.cuisines).sort());
    expect(Object.values(none.facets.cuisines).every((n) => n === 0)).toBe(true);
    expect(none.facets.proteins).toEqual({ chicken: 0, beef: 0, pork: 0, lamb: 0 });
    // It narrows with the other filters, and they with it: a cuisine's count is what picking it would give.
    const indian = Object.entries(got.facets.cuisines).find(([, n]) => n > 0)?.[0] as string;
    expect((await cook({ cookWith: want, cuisines: [indian] })).matched).toBe(got.facets.cuisines[indian]);
  });
  it('cook with: a recipe written before its shop names (an older import) uses none, and is listed as ever without Cook with', async () => {
    seed(
      'imp-a',
      ENTRIES.map((e) => ({ e, row: e.code === 't-words-01' ? ({ shops: undefined } as Partial<RecipeRow>) : {} })),
      true,
    );
    expect((await cook({})).rows.map((r) => r.code)).toContain('t-words-01');
    const got = await cook({ cookWith: ['food M meat'] });
    expect(got.rows.map((r) => r.code)).not.toContain('t-words-01');
    expect(got.rows.map((r) => r.code).sort()).toEqual(['t-basic-01', 't-packs-01', 't-yield-01']);
    // A search row that isn't JSON never fails a Cook with search either.
    sqlite.prepare("UPDATE recipes SET summary = 'not json' WHERE code = 't-yield-01'").run();
    expect((await cook({ cookWith: ['food M meat'] })).rows.map((r) => r.code).sort()).toEqual([
      't-basic-01',
      't-packs-01',
    ]);
  });
  it('sort: quickest (minutes, then fit) and most protein (the size picked, then fit); best fit as before', async () => {
    seed('imp-a', all(), true);
    const rows = async (sort?: string) =>
      j(
        await search({
          ...BASIC,
          aim: { by: 'kcal', value: 700 },
          filters: { meal: 'dinner', ...(sort ? { sort } : {}) },
        }),
      ).rows as (Out['rows'][number] & { minutes: number; protein: number })[];
    const quick = await rows('quick');
    expect(quick.map((r) => r.code).slice(0, 3)).toEqual(['t-count-01', 't-yield-01', 't-pouch-01']);
    expect(quick.at(-1)?.code).toBe('t-basic-01');
    expect(quick.map((r) => r.minutes)).toEqual([...quick.map((r) => r.minutes)].sort((a, b) => a - b));
    const most = await rows('protein');
    expect(most.map((r) => r.protein)).toEqual([...most.map((r) => r.protein)].sort((a, b) => b - a));
    expect((await rows('fit')).map((r) => r.code)).toEqual((await rows()).map((r) => r.code));
    expect((await search({ ...BASIC, filters: { meal: 'dinner', sort: 'cheapest' } })).status).toBe(400);
  });
  it('good for: Microwave only and No-cook (one or the other) each count what switching to it would give', async () => {
    const copy = (code: string, from: string, row: Partial<RecipeRow>) => ({ e: byCode(from), row: { code, ...row } });
    seed(
      'imp-a',
      [
        copy('t-eq-m1', 't-count-01', { equipment: ['microwave'] }),
        copy('t-eq-m2', 't-salty-01', { equipment: ['microwave', 'kettle'] }),
        copy('t-eq-n1', 't-packs-01', { equipment: ['blender'] }),
        copy('t-eq-h1', 't-words-01', { equipment: ['hob'], keeps: ['now', 'freezes'] }),
      ],
      true,
    );
    type G = { facets: { good: Record<string, number> }; matched: number };
    const ask = async (filters: Record<string, unknown>) =>
      JSON.parse((await search({ ...BASIC, filters: { meal: 'dinner', ...filters } })).text) as G;
    expect((await ask({})).facets.good).toMatchObject({ 'microwave-only': 2, 'no-cook': 1, freezes: 1 });
    // One picked: the other still says what switching would give, and the one picked its own list.
    const micro = await ask({ equipment: 'microwave-only' });
    expect(micro.matched).toBe(2);
    expect(micro.facets.good).toMatchObject({ 'microwave-only': 2, 'no-cook': 1, freezes: 0 });
    expect((await ask({ equipment: 'no-cook' })).facets.good).toMatchObject({ 'microwave-only': 2, 'no-cook': 1 });
    // Freezes picked narrows the equipment counts (they are the list's other filters).
    expect((await ask({ keeps: ['freezes'] })).facets.good).toMatchObject({
      'microwave-only': 0,
      'no-cook': 0,
      freezes: 1,
    });
  });
  it('leave out never hides the cuisines and proteins the meal has: they count 0', async () => {
    seed('imp-a', all(), true);
    type F = { facets: { cuisines: Record<string, number>; proteins?: Record<string, number> } };
    const facets = async (filters: Record<string, unknown>) =>
      (JSON.parse((await search({ ...BASIC, filters: { meal: 'dinner', ...filters } })).text) as F).facets;
    // A leave-out word every dinner has ("Test" is in every name).
    const none = await facets({ avoid: ['test'] });
    expect(none.cuisines).toEqual({
      american: 0,
      british: 0,
      chinese: 0,
      indian: 0,
      italian: 0,
      mexican: 0,
      spanish: 0,
    });
    expect(none.proteins).toEqual({ chicken: 0, beef: 0, pork: 0, lamb: 0 });
    // "beans" leaves out the Indian (and others): still there, at 0.
    const out = await facets({ avoid: ['beans'] });
    expect(out.cuisines.indian).toBe(0);
    expect(out.cuisines.italian).toBe(1);
    // The words still narrow what is listed, and count with the filters.
    const o = j(await search({ ...BASIC, filters: { meal: 'dinner', avoid: ['beans'] } }));
    expect(o.matched).toBe(3);
    expect(o.left_out.filters).toBe(4);
  });
  it('quickest puts overnight recipes last; most protein keeps best-fit order among equals; the unopened line only for best fit', async () => {
    const copies = Array.from({ length: 8 }, (_, i) => ({ e: byCode('t-count-01'), row: { code: `t-same-${i}` } }));
    seed(
      'imp-a',
      [
        ...copies,
        { e: byCode('t-salty-01'), row: { code: 't-night-1', minutes: 5, overnight: true } as Partial<RecipeRow> },
      ],
      true,
    );
    const ask = async (b: Record<string, unknown>) =>
      JSON.parse((await search({ ...BASIC, aim: { by: 'kcal', value: 400 }, ...b })).text) as {
        rows: { code: string }[];
        unopened_first?: boolean;
      };
    const quick = await ask({ filters: { meal: 'dinner', sort: 'quick' } });
    expect(quick.rows.at(-1)?.code).toBe('t-night-1');
    const fit = (await ask({ filters: { meal: 'dinner' } })).rows
      .map((r) => r.code)
      .filter((c) => c.startsWith('t-same'));
    // The person's own order of equals isn't the order they were written in, so a tie-break that dropped it shows.
    expect(fit).not.toEqual([...fit].sort());
    const most = (await ask({ filters: { meal: 'dinner', sort: 'protein' } })).rows
      .map((r) => r.code)
      .filter((c) => c.startsWith('t-same'));
    expect(most).toEqual(fit);
    // The same minutes: quickest keeps best-fit order too.
    expect(quick.rows.map((r) => r.code).filter((c) => c.startsWith('t-same'))).toEqual(fit);
    // The first of the copies opened: best fit says so; another order doesn't (it isn't the order it describes).
    const seen = [fit[0]];
    expect((await ask({ seen, filters: { meal: 'dinner' } })).unopened_first).toBe(true);
    expect((await ask({ seen, filters: { meal: 'dinner', sort: 'quick' } })).unopened_first).toBe(false);
    expect((await ask({ seen, filters: { meal: 'dinner', sort: 'protein' } })).unopened_first).toBe(false);
  });
  it('a recipe the nutrients leave out counts in no group: the cuisine counts are the nutrients’ list by cuisine', async () => {
    seed('imp-a', all(), true);
    const nutrients = [{ key: 'protein', atLeast: 40 }];
    const listed = j(await search({ ...BASIC, filters: { meal: 'dinner', nutrients } })).rows.map((r) => r.code);
    const want: Record<string, number> = {};
    for (const e of ENTRIES)
      if (e.row.meal === 'dinner' && e.row.protein_floor_g !== 0)
        want[e.row.cuisine as string] = listed.includes(e.code) ? 1 : 0;
    const got = JSON.parse(
      (await search({ ...BASIC, filters: { meal: 'dinner', nutrients, cuisines: ['indian'] } })).text,
    ) as { facets: { cuisines: Record<string, number> } };
    expect(got.facets.cuisines).toEqual(want);
    expect(Object.values(want).some((n) => n === 0)).toBe(true);
    // Every other group the same way: its counts are the nutrients' list, whatever the group's own pick.
    const dinners = ENTRIES.filter((e) => e.row.meal === 'dinner' && e.row.protein_floor_g !== 0),
      kept = dinners.filter((e) => listed.includes(e.code));
    type All = {
      facets: { readyIn: Record<string, number>; proteins: Record<string, number> };
      families: { family: string; n: number }[];
    };
    const ask = async (more: Record<string, unknown>) =>
      JSON.parse((await search({ ...BASIC, filters: { meal: 'dinner', nutrients, ...more } })).text) as All;
    const ready = (await ask({ readyIn: 15 })).facets.readyIn;
    expect(ready.any).toBe(kept.length);
    expect(ready['15']).toBe(kept.filter((e) => e.row.minutes <= 15).length);
    const byProtein: Record<string, number> = {};
    for (const e of dinners) byProtein[e.row.main_protein as string] = 0;
    for (const e of kept) byProtein[e.row.main_protein as string] = (byProtein[e.row.main_protein as string] ?? 0) + 1;
    expect((await ask({ proteins: ['lamb'] })).facets.proteins).toEqual(byProtein);
    const byFamily = new Map<string, number>();
    for (const e of kept) byFamily.set(e.row.family as string, (byFamily.get(e.row.family as string) ?? 0) + 1);
    expect(Object.fromEntries((await ask({ family: 'curry' })).families.map((x) => [x.family, x.n]))).toEqual(
      Object.fromEntries(byFamily),
    );
  });
  it('facets: how many each option would give, each group counted with every other group applied', async () => {
    seed('imp-a', all(), true);
    type Facets = {
      cuisines: Record<string, number>;
      readyIn: Record<string, number>;
      good: Record<string, number>;
    };
    const facets = async (filters: Record<string, unknown>) =>
      (JSON.parse((await search({ ...BASIC, filters: { meal: 'dinner', ...filters } })).text) as { facets: Facets })
        .facets;
    const cuisines = {
      american: 1,
      british: 1,
      chinese: 1,
      indian: 1,
      italian: 1,
      mexican: 1,
      spanish: 1,
    };
    const ready = { '15': 2, '20': 6, '30': 7, '45': 7, '60': 7, any: 7 };
    const none = { freezes: 0, 'packed-lunch': 0, fuel: 1, 'microwave-only': 0, 'no-cook': 0 };
    expect(await facets({})).toEqual({ cuisines, readyIn: ready, good: none, proteins: expect.any(Object) });
    // A cuisine picked: its own group's counts stay; the others count within it.
    const indian = await facets({ cuisines: ['indian'] });
    expect(indian.cuisines).toEqual(cuisines);
    expect(indian.readyIn).toEqual({ '15': 0, '20': 1, '30': 1, '45': 1, '60': 1, any: 1 });
    expect(indian.good).toEqual({ ...none, fuel: 0 });
    // Ready in 15: the cuisines the meal has stay, at 0 where none is that quick.
    const fifteen = await facets({ readyIn: 15 });
    expect(fifteen.readyIn).toEqual(ready);
    expect(fifteen.cuisines).toEqual({ ...cuisines, american: 0, british: 0, chinese: 0, indian: 0, mexican: 0 });
    // Good for: what adding each would give; Before training picked counts its own list.
    expect((await facets({ fuel: true })).good).toEqual(none);
    expect((await facets({ fuel: true })).cuisines).toEqual({
      ...cuisines,
      ...Object.fromEntries(Object.keys(cuisines).map((k) => [k, k === 'spanish' ? 1 : 0])),
    });
  });
  it('quick: how many recipes the list has that are ready in 30 minutes, freeze, and are for before training', async () => {
    const copy = (code: string, from: string, row: Partial<RecipeRow> = {}) => ({
      e: byCode(from),
      row: { code, ...row } as Partial<RecipeRow>,
    });
    seed(
      'imp-a',
      [
        copy('t-q-1', 't-salty-01'),
        copy('t-q-2', 't-salty-01', { minutes: 45 }),
        copy('t-q-3', 't-count-01', { minutes: 30, keeps: ['now', 'freezes'] }),
        copy('t-q-4', 't-salty-01', { overnight: true }),
        copy('t-q-5', 't-yield-01', { keeps: ['now', 'freezes'], family: 'curry' }),
      ],
      true,
    );
    type Quick = { quick?: { ready30: number; freezes: number; fuel: number } };
    const ask = async (b: Record<string, unknown>) => (JSON.parse((await search(b)).text) as Quick).quick;
    expect(await ask({ ...BASIC, filters: { meal: 'dinner' } })).toEqual({ ready30: 3, freezes: 2, fuel: 1 });
    // Within everything else asked: the family picked narrows them too.
    expect(await ask({ ...BASIC, filters: { meal: 'dinner', family: 'curry' } })).toEqual({
      ready30: 2,
      freezes: 1,
      fuel: 1,
    });
    expect(await ask({ ...BASIC, filters: { meal: 'lunch' } })).toEqual({ ready30: 0, freezes: 0, fuel: 0 });
  });
  it('says when the recipes opened on the phone (seen) moved any recipe of this list later, and only then', async () => {
    // Twenty copies of one recipe (one band), and a pasta and a curry far from them.
    const many = Array.from({ length: 20 }, (_, i) => ({
      e: byCode('t-count-01'),
      row: { code: `t-same-${String(i).padStart(2, '0')}` },
    }));
    seed('imp-a', [...many, { e: byCode('t-salty-01') }], true);
    const dinner = { ...BASIC, aim: { by: 'kcal', value: 400 }, filters: { meal: 'dinner' } };
    const ask = async (b: Record<string, unknown>) =>
      JSON.parse((await search(b)).text) as { unopened_first?: boolean; rows: { code: string }[] };
    const plain = (await ask(dinner)).rows.map((r) => r.code);
    expect((await ask(dinner)).unopened_first).toBe(false);
    const sames = plain.filter((c) => c.startsWith('t-same-'));
    // The first of the copies opened: it goes after the rest of its band, so the line is true.
    expect((await ask({ ...dinner, seen: [sames[0]] })).unopened_first).toBe(true);
    // The last of them opened, a recipe in a band of its own, a lunch or a code not in the import: nothing moves.
    expect((await ask({ ...dinner, seen: [sames[19], 't-salty-01', 't-narrow-01', 't-gone-01'] })).unopened_first).toBe(
      false,
    );
    // Only this list: a copy opened isn't in a curry list.
    expect(
      (await ask({ ...dinner, filters: { meal: 'dinner', family: 'curry' }, seen: [sames[0]] })).unopened_first,
    ).toBe(false);
  });
  it('searches names as plain text: % and _ are not wildcards, and quotes are just letters', async () => {
    seed(
      'imp-a',
      [
        { e: byCode('t-basic-01') },
        { e: byCode('t-count-01'), row: { name: '100% oats_bowl' } },
        { e: byCode('t-narrow-01'), row: { name: "Kim's 'quoted' bowl" } },
      ],
      true,
    );
    const names = async (q: string) => j(await search({ ...BASIC, q })).rows.map((r) => r.code);
    expect(await names('bowl')).toHaveLength(3);
    expect(await names('BOWL')).toHaveLength(3);
    expect(await names('%')).toEqual(['t-count-01']);
    expect(await names('_')).toEqual(['t-count-01']);
    expect(await names('0%')).toEqual(['t-count-01']);
    expect(await names('y_u')).toEqual([]);
    expect(await names('t%b')).toEqual([]);
    expect(await names("'quoted'")).toEqual(['t-narrow-01']);
    expect(await names('\\')).toEqual([]);
  });
  it('Diet in the filters narrows within diet and allergies, counted as a filter; anything but Vegetarian or Vegan is refused', async () => {
    seed(
      'imp-a',
      [
        { e: byCode('t-basic-01') },
        { e: byCode('t-count-01'), row: { diet: 'vegetarian' } },
        { e: byCode('t-packs-01'), row: { diet: 'vegan' } },
        { e: byCode('t-pouch-01'), row: { diet: 'fish' } },
      ],
      true,
    );
    const veg = j(await search({ ...BASIC, filters: { meal: 'dinner', diet: 'vegetarian' } }));
    expect(veg.rows.map((r) => r.code).sort()).toEqual(['t-count-01', 't-packs-01']);
    expect(veg.left_out).toEqual({ diet: 0, allergens: 0, caps: 0, filters: 2 });
    const vegan = j(await search({ ...BASIC, filters: { meal: 'dinner', diet: 'vegan' } }));
    expect(vegan.rows.map((r) => r.code)).toEqual(['t-packs-01']);
    // It never widens the diet in Settings.
    const strict = j(await search({ diet: 'vegan', allergens: [], filters: { meal: 'dinner', diet: 'vegetarian' } }));
    expect(strict.rows.map((r) => r.code)).toEqual(['t-packs-01']);
    for (const diet of ['any', 'meat', 'pescatarian', 'fish', 'VEGAN', 1, null])
      expect((await search({ ...BASIC, filters: { meal: 'dinner', diet } })).status).toBe(400);
  });
  it('matches ingredients as well as names, each word anywhere and in any order (UX review, 23 Dec)', async () => {
    seed('imp-a', all(), true);
    const names = async (q: string) =>
      j(await search({ ...BASIC, q, filters: { meal: 'dinner' } }))
        .rows.map((r) => r.code)
        .sort();
    // "food G beans" and "food A beans" are ingredients, in no dinner's name.
    expect(await names('beans')).toEqual(['t-basic-01', 't-packs-01', 't-salty-01', 't-yield-01']);
    expect(await names('BEANS drained')).toEqual(['t-yield-01']);
    // Words in any order, from the name, or one from the name and one from an ingredient.
    expect(await names('unit every')).toEqual(['t-basic-01']);
    expect(await names('every eggs')).toEqual(['t-basic-01']);
    expect(await names('  unit   every  ')).toEqual(['t-basic-01']);
    expect(await names('every nothing')).toEqual([]);
    // Ingredient words are plain text too.
    expect(await names('food%beans')).toEqual([]);
    expect(await names('G_beans')).toEqual([]);
  });
  it('an ingredient list it cannot read never fails the search: that recipe is matched by its name only', async () => {
    seed('imp-a', [{ e: byCode('t-basic-01') }, { e: byCode('t-packs-01') }], true);
    sqlite.prepare("UPDATE recipes SET body = 'not json' WHERE code = 't-packs-01'").run();
    const r = await search({ ...BASIC, q: 'beans', filters: { meal: 'dinner' } });
    expect(r.status).toBe(200);
    expect(j(r).rows.map((x) => x.code)).toEqual(['t-basic-01']);
    expect(j(await search({ ...BASIC, q: 'pack notes', filters: { meal: 'dinner' } })).rows.map((x) => x.code)).toEqual(
      ['t-packs-01'],
    );
  });
  it('keeps every LIKE pattern within D1’s 50 bytes, whatever the word (UX review, 23 Dec)', async () => {
    const bytes = (t: string): number => new TextEncoder().encode(t).length;
    for (const w of ['a'.repeat(60), '%'.repeat(40), '_\\'.repeat(20), 'é'.repeat(40), '🍲'.repeat(20), 'beans'])
      expect(bytes(likeWord(w)), w).toBeLessThanOrEqual(50);
    // Cut at a whole character, never inside an escape.
    expect(likeWord('%'.repeat(40))).toBe(`%${'\\%'.repeat(24)}%`);
    expect(likeWord('beans')).toBe('%beans%');
    seed('imp-a', all(), true);
    const r = await search({ ...BASIC, q: `beans ${'z'.repeat(59 - 6)}`, filters: { meal: 'dinner' } });
    expect(r.status).toBe(200);
  });
  it('binds every word, and takes at most 6 of them', async () => {
    seed('imp-a', all(), true);
    const r = await search({ ...BASIC, q: "zz yy xx ww vv uu' OR 1=1 --", filters: { meal: 'dinner' } });
    expect(r.status).toBe(200);
    expect(j(r).rows).toEqual([]);
    // Seven words where the seventh matches nothing: only the first six are looked for.
    expect(
      (await search({ ...BASIC, q: 'test bowl every unit food beans zzzz', filters: { meal: 'dinner' } })).status,
    ).toBe(200);
    expect(
      j(await search({ ...BASIC, q: 'test bowl every unit food beans zzzz', filters: { meal: 'dinner' } })).rows.map(
        (x) => x.code,
      ),
    ).toEqual(['t-basic-01']);
  });
});

/** The slim sizes the import writes beside the full ones (src/shared/recipes/slim.ts), for one import's recipes. */
function addSlim(id: string): void {
  const up = sqlite.prepare('UPDATE recipes SET slim = ?, slim_nofloor = ? WHERE import_id = ? AND code = ?');
  for (const e of ENTRIES)
    up.run(
      JSON.stringify(slimSizes(e.sizes)),
      e.sizes_nofloor ? JSON.stringify(slimSizes(e.sizes_nofloor)) : null,
      id,
      e.code,
    );
}
/** The SQL the Worker runs during `f`. */
async function sqlDuring(f: () => Promise<unknown>): Promise<string[]> {
  const seen: string[] = [];
  const prepare = db.prepare.bind(db);
  const spy = vi.spyOn(db, 'prepare').mockImplementation((sql: string) => {
    seen.push(sql);
    return prepare(sql);
  });
  try {
    await f();
  } finally {
    spy.mockRestore();
  }
  return seen;
}
const BODIES: Record<string, unknown>[] = [
  BASIC,
  { ...BASIC, aim: { by: 'kcal', value: 400 } },
  { ...BASIC, aim: { by: 'kcal', value: 800 }, caps: { saltCg: 170, satFatDg: null } },
  { ...BASIC, aim: { by: 'kcal', value: 300 }, caps: { saltCg: 200, satFatDg: 25 } },
  { ...BASIC, aim: { by: 'protein', value: 30 }, lowerSatFat: true },
  { ...BASIC, lowerSatFat: true },
  { ...BASIC, aim: { by: 'kcal', value: 500 }, moderateDg: 260 },
  { ...BASIC, aim: { by: 'kcal', value: 500 }, moderateDg: 100 },
  { ...BASIC, moderate: true, aim: { by: 'kcal', value: 190 }, filters: { meal: 'snack' } },
  {
    ...BASIC,
    aim: { by: 'kcal', value: 600 },
    filters: {
      meal: 'lunch',
      nutrients: [
        { key: 'salt', atMost: 1.5 },
        { key: 'protein', atLeast: 20 },
      ],
    },
  },
  { ...BASIC, aim: { by: 'kcal', value: 300 }, filters: { nutrients: [{ key: 'protein', atLeast: 30 }] } },
];

describe('search: the slim sizes (1,000 recipes)', () => {
  it('answers every search the same from the slim sizes as from the full sizes, and reads no full sizes', async () => {
    seed('imp-a', all(), true);
    const before: string[] = [];
    for (const b of BODIES) before.push((await search(b)).text);
    addSlim('imp-a');
    for (const [i, b] of BODIES.entries()) {
      let text = '';
      const ran = await sqlDuring(async () => {
        text = (await search(b)).text;
      });
      expect(JSON.parse(text), JSON.stringify(b)).toEqual(JSON.parse(before[i] as string));
      expect(
        ran.filter((q) => /\bsizes\b|sizes_nofloor/.test(q)),
        JSON.stringify(b),
      ).toEqual([]);
    }
  });
  it('reads the full sizes only for a recipe written before the slim sizes (an older import), with the same answer', async () => {
    seed('imp-a', all(), true);
    const want = (await search(BODIES[1])).text;
    addSlim('imp-a');
    sqlite.prepare("UPDATE recipes SET slim = NULL, slim_nofloor = NULL WHERE code = 't-salty-01'").run();
    let text = '';
    const ran = await sqlDuring(async () => {
      text = (await search(BODIES[1])).text;
    });
    expect(JSON.parse(text)).toEqual(JSON.parse(want));
    const sizeReads = ran.filter((q) => /\bsizes\b/.test(q));
    expect(sizeReads).toHaveLength(1);
  });
  it('a slim form it cannot read never fails the search: that recipe is read from its full sizes', async () => {
    seed('imp-a', all(), true);
    const want = (await search(BODIES[1])).text;
    addSlim('imp-a');
    sqlite.prepare("UPDATE recipes SET slim = '{not json' WHERE code = 't-basic-01'").run();
    sqlite.prepare("UPDATE recipes SET slim = '{\"c\":1}' WHERE code = 't-count-01'").run();
    const r = await search(BODIES[1]);
    expect(r.status).toBe(200);
    expect(JSON.parse(r.text)).toEqual(JSON.parse(want));
  });
  it('adds the slim columns to a recipes table made before them, on first use, keeping what it holds', async () => {
    seed('imp-a', all(), true);
    sqlite.exec(`CREATE TABLE recipes_old AS SELECT import_id, code, meal, diet, name, summary, body, sizes, sizes_nofloor FROM recipes;
      DROP TABLE recipes; ALTER TABLE recipes_old RENAME TO recipes;`);
    const cols = () => (sqlite.prepare('PRAGMA table_info(recipes)').all() as { name: string }[]).map((c) => c.name);
    expect(cols()).not.toContain('slim');
    _resetRecipeTablesForTest();
    const o = j(await search(BASIC));
    expect(o.rows.length).toBe(HIGH.length);
    expect(cols()).toEqual(expect.arrayContaining([...RECIPE_COLUMNS]));
    // A second instance finding them there already changes nothing.
    _resetRecipeTablesForTest();
    expect((await search(BASIC)).status).toBe(200);
    sqlite.exec('DROP TABLE recipes');
    for (const q of RECIPE_TABLES) sqlite.exec(q);
    _resetRecipeTablesForTest();
  });
});

describe('the ingredients Cook with offers (POST /api/recipes/ingredients)', () => {
  type Ing = { import_id: string | null; ingredients: { shop: string; aisle: string; out?: string }[] };
  /** Asked as the app asks: the diet, allergies and "Also leave out" ticks in the body, never in the address. */
  const ingredients = async (body: unknown = BASIC) => {
    _resetLimitsForTest();
    const r = await call('/api/recipes/ingredients', { method: 'POST', jwt: alex, body: JSON.stringify(body) });
    return { status: r.status, body: JSON.parse(r.text) as Ing };
  };
  /** What each product is marked: '' when it is offered. */
  const marks = async (body: unknown) =>
    Object.fromEntries((await ingredients(body)).body.ingredients.map((x) => [x.shop, x.out ?? '']));
  it('gives the live import’s shop names, each once with an aisle, sorted whatever their case, the basics left out, in one query', async () => {
    seed('imp-b', [{ e: byCode('t-words-01'), row: { shops: [['food Q older', 'veg']] } }]);
    seed(
      'imp-a',
      ENTRIES.map((e) => ({
        e,
        row:
          e.code === 't-count-01'
            ? {
                shops: [
                  ['food M steak', 'meat'],
                  ['salt', 'cupboard'],
                  ['Olive oil', 'cupboard'],
                  ['Food Z capital', 'veg'],
                ] as [string, string][],
              }
            : {},
      })),
      true,
    );
    let got: Awaited<ReturnType<typeof ingredients>> | null = null;
    const ran = await sqlDuring(async () => {
      got = await ingredients();
    });
    if (!got) throw new Error('no answer');
    const { status, body } = got as Awaited<ReturnType<typeof ingredients>>;
    expect(status).toBe(200);
    expect(body.import_id).toBe('imp-a');
    const names = body.ingredients.map((x) => x.shop);
    const want = [
      ...new Set([
        ...ENTRIES.filter((e) => e.code !== 't-count-01').flatMap((e) => shopsOf(e.body).map(([s]) => s)),
        'food M steak',
        'Food Z capital',
      ]),
    ].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
    expect(names).toEqual(want);
    expect(names).not.toContain('salt');
    expect(names).not.toContain('Olive oil');
    expect(names).not.toContain('food Q older');
    // "food I milk" is in the dairy aisle in one recipe and the cupboard in another: one entry, one aisle.
    expect(body.ingredients.filter((x) => x.shop === 'food I milk')).toHaveLength(1);
    expect(body.ingredients.find((x) => x.shop === 'food M meat')?.aisle).toBe('meat');
    // Anything, no allergies: every one offered.
    expect(body.ingredients.every((x) => !('out' in x))).toBe(true);
    expect(ran.filter((q) => /^\s*SELECT/i.test(q))).toHaveLength(1);
  });
  it('marks what the diet leaves out: a product no recipe of the diet uses (a vegan sees the beans, not the meat)', async () => {
    seed('imp-a', all(), true);
    const vegan = await marks({ diet: 'vegan', allergens: [] });
    // The made-up vegan recipes use food A beans and food C spice; everything else only meat recipes.
    expect(
      Object.entries(vegan)
        .filter(([, m]) => m === '')
        .map(([k]) => k),
    ).toEqual(['food A beans', 'food C spice']);
    expect(vegan['food M meat']).toBe('diet');
    expect(vegan['food E eggs']).toBe('diet');
    expect(Object.values(vegan).every((m) => m === '' || m === 'diet')).toBe(true);
    // Vegetarian and pescatarian: the same here (no such recipes but the vegan ones).
    expect(await marks({ diet: 'vegetarian', allergens: [] })).toEqual(vegan);
  });
  it('marks what allergies leave out: a product only recipes with that allergen use; the diet said first', async () => {
    seed('imp-a', all(), true);
    // food E eggs: in two recipes, both with eggs. food I milk: in two, both with milk. food F grain: also in recipes
    // with neither, so offered.
    const eggs = await marks({ diet: 'any', allergens: ['eggs'] });
    expect(eggs['food E eggs']).toBe('allergies');
    expect(eggs['food I milk']).toBe('');
    expect(eggs['food F grain']).toBe('');
    const both = await marks({ diet: 'any', allergens: ['eggs', 'milk'] });
    expect(both['food I milk']).toBe('allergies');
    // Vegan with an egg allergy: eggs are no vegan recipe's, so it is the diet that leaves them out.
    expect((await marks({ diet: 'vegan', allergens: ['eggs'] }))['food E eggs']).toBe('diet');
    // In a recipe the diet allows but the allergies don't, and in one the diet doesn't: the allergies.
    seed(
      'imp-b',
      [
        {
          e: byCode('t-rule2-01'),
          row: { code: 't-v-1', allergens: ['peanuts'], shops: [['food P nut', 'cupboard']] },
        },
        { e: byCode('t-count-01'), row: { code: 't-m-1', shops: [['food P nut', 'cupboard']] } },
      ],
      true,
    );
    expect((await marks({ diet: 'vegan', allergens: ['peanuts'] }))['food P nut']).toBe('allergies');
    expect((await marks({ diet: 'vegan', allergens: [] }))['food P nut']).toBe('');
  });
  it('marks what the "Also leave out" ticks leave out, as the search does (a recipe with no tags too)', async () => {
    seed('imp-a', all(), true);
    // food J salt is only in the pork recipe.
    const pork = await marks({ diet: 'any', allergens: [], leaveOut: ['pork'] });
    expect(pork['food J salt']).toBe('leaveOut');
    expect(pork['food F grain']).toBe('');
    expect((await marks({ diet: 'any', allergens: [] }))['food J salt']).toBe('');
    seed('imp-b', [{ e: byCode('t-count-01'), row: { tags: undefined } as Partial<RecipeRow> }], true);
    expect(await marks({ diet: 'any', allergens: [], leaveOut: ['alcohol'] })).toEqual({
      'food H greens': 'leaveOut',
      'food M steak': 'leaveOut',
    });
  });
  it('takes only a diet, allergens and ticks it knows, in a small JSON body from this site', async () => {
    seed('imp-a', all(), true);
    for (const bad of [
      {},
      { diet: 'martian', allergens: [] },
      { diet: 'any', allergens: ['gravel'] },
      { diet: 'any', allergens: ['eggs', 'eggs'] },
      { diet: 'any', allergens: [], leaveOut: ['tea'] },
      { diet: 'any', allergens: [], q: 'x' },
      'x',
    ])
      expect((await ingredients(bad)).status, JSON.stringify(bad)).toBe(400);
    _resetLimitsForTest();
    expect(
      (
        await call('/api/recipes/ingredients', {
          method: 'POST',
          jwt: alex,
          body: JSON.stringify(BASIC),
          headers: { Origin: 'https://elsewhere.example.com' },
        })
      ).status,
    ).toBe(403);
    _resetLimitsForTest();
    expect(
      (
        await call('/api/recipes/ingredients', {
          method: 'POST',
          jwt: alex,
          body: JSON.stringify({ ...BASIC, pad: 'x'.repeat(2000) }),
        })
      ).status,
    ).toBe(413);
  });
  it('gives none before the first import, and none from rows written before their shop names', async () => {
    expect((await ingredients()).body).toEqual({ import_id: null, ingredients: [] });
    seed(
      'imp-a',
      ENTRIES.map((e) => ({ e, row: { shops: undefined } as Partial<RecipeRow> })),
      true,
    );
    expect((await ingredients()).body).toEqual({ import_id: 'imp-a', ingredients: [] });
  });
  it('is behind the sign-in, and a POST only (the diet and allergies never in an address)', async () => {
    seed('imp-a', all(), true);
    expect((await call('/api/recipes/ingredients', { method: 'POST', body: JSON.stringify(BASIC) })).status).not.toBe(
      200,
    );
    _resetLimitsForTest();
    expect((await call('/api/recipes/ingredients', { jwt: alex })).status).toBe(404);
  });
  it('a Cook with search asks the database no more often than any other search', async () => {
    seed('imp-a', all(), true);
    addSlim('imp-a');
    // The tables are made on first use: once before counting.
    await search({ ...BASIC, filters: { meal: 'dinner' } });
    const plain = await sqlDuring(() => search({ ...BASIC, filters: { meal: 'dinner' } }));
    const withCook = await sqlDuring(() =>
      search({ ...BASIC, filters: { meal: 'dinner', cookWith: ['food M meat', 'food F grain'] } }),
    );
    expect(withCook.length).toBe(plain.length);
    // Nor does it read a recipe's page (its body): the shop names are in its search row.
    expect(withCook.some((q) => /\bbody\b/.test(q))).toBe(false);
    // Nor does it unpack any other recipe's shop names in the database: only the rows the search reads anyway.
    expect(withCook.some((q) => /json_each|shops/.test(q))).toBe(false);
  });
});

describe('one recipe', () => {
  it('gives the body, the sizes and the import id from the live import', async () => {
    seed('imp-a', all(), true);
    const r = await call('/api/recipes/t-salty-01', { jwt: alex });
    expect(r.status).toBe(200);
    const o = JSON.parse(r.text);
    expect(o.import_id).toBe('imp-a');
    expect(o.code).toBe('t-salty-01');
    expect(o.body).toEqual(JSON.parse(JSON.stringify(byCode('t-salty-01').body)));
    expect(o.sizes).toEqual(JSON.parse(JSON.stringify(byCode('t-salty-01').sizes)));
    expect(o.sizes_nofloor).toEqual(JSON.parse(JSON.stringify(byCode('t-salty-01').sizes_nofloor)));
    seed('imp-b', [{ e: byCode('t-basic-01'), noFloor: false }], true);
    expect(JSON.parse((await call('/api/recipes/t-basic-01', { jwt: alex })).text).sizes_nofloor).toBeNull();
    expect(r.headers.get('cache-control')).toBe('no-store');
  });
  it('opens a moderate recipe by its code (one logged before still opens), though no list shows it without the switch', async () => {
    seed('imp-a', all(), true);
    const r = await call('/api/recipes/t-moddin-01', { jwt: alex });
    expect(r.status).toBe(200);
    const o = JSON.parse(r.text);
    expect(o.sizes.floor_g).toBe(0);
    expect(o.sizes_nofloor).toEqual(o.sizes);
  });
  it('finds nothing that is not live, unknown, or not a code', async () => {
    seed('imp-b', all());
    expect((await call('/api/recipes/t-salty-01', { jwt: alex })).status).toBe(404);
    seed('imp-a', [{ e: byCode('t-basic-01') }], true);
    expect((await call('/api/recipes/t-salty-01', { jwt: alex })).status).toBe(404);
    for (const p of ['x'.repeat(17), 'a%25', "a'b", 'a.b', '__proto__'])
      expect((await call(`/api/recipes/${p}`, { jwt: alex })).status, p).toBe(404);
  });
});

describe('logs', () => {
  it('show only /api/recipes, never what was searched for or which recipe was opened', async () => {
    seed('imp-a', all(), true);
    const SECRET = 'zebrapudding';
    const spy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    await search({ ...BASIC, q: SECRET });
    await search({ ...BASIC, q: SECRET }, { Origin: 'https://evil.example' });
    await search({ diet: SECRET, allergens: [] });
    await search({ ...BASIC, q: SECRET, [SECRET]: 1 });
    await search(JSON.stringify({ ...BASIC, q: SECRET, pad: 'x'.repeat(SEARCH_MAX_BYTES) }));
    await search(`{"q":"${SECRET}"`);
    await call(`/api/recipes/${SECRET}`, { jwt: alex });
    await call(`/api/recipes/${SECRET}?q=${SECRET}`, { jwt: alex, method: 'PUT', body: '{}' });
    // A failure inside the search: the error's name only.
    sqlite.exec('ALTER TABLE recipes RENAME TO recipes_away');
    await search({ ...BASIC, q: SECRET });
    sqlite.exec('ALTER TABLE recipes_away RENAME TO recipes');
    const lines = spy.mock.calls.map((c) => String(c[0]));
    spy.mockRestore();
    expect(lines.length).toBeGreaterThanOrEqual(7);
    for (const l of lines) {
      expect(l).not.toContain(SECRET);
      expect(JSON.parse(l).route).toBe('/api/recipes');
    }
  });
});
