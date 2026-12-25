// The recipe import job (scripts/recipe-import.ts): it checks the whole export first and writes nothing if anything is
// wrong; it writes the recipes under a new import id that isn't live, one statement per recipe, then makes it live
// with one UPDATE; it keeps the last two imports; --switch-back goes back one; a failure at any point leaves the live
// recipes as they were. Run here against the same in-memory database the Worker reads (test/d1.ts), so each step is
// checked from the app's side too. The recipes are the made-up export (test/recipes/export).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  d1Http,
  type Exec,
  FILE_MAX_BYTES,
  importRecipes,
  main,
  recipeStatement,
  STATEMENT_MAX_BYTES,
  sqlText,
  switchBack,
} from '../../scripts/recipe-import.ts';
import { checkExport, type ExportEntry, MAX_RECIPES } from '../../src/shared/recipes/exportcheck.ts';
import { slimSizes } from '../../src/shared/recipes/slim.ts';
import { _resetRecipeTablesForTest, RECIPE_TABLES } from '../../src/worker/recipesdb.ts';
import { loadDoc } from '../recipes/loadgen.ts';
import { call, setUpServerTests, sqlite, token } from '../harness.ts';

setUpServerTests();

type Doc = Record<string, unknown> & {
  recipes: { code: string; row: Record<string, unknown>; body: Record<string, unknown> }[];
};
const FILE = join(import.meta.dirname, '..', 'recipes', 'export', 'made-up-export.json');
const fresh = (): Doc => ({ ...JSON.parse(readFileSync(FILE, 'utf8')), cofid_sha256: 'ab'.repeat(32) });
const N = fresh().recipes.length;
/** How many a search lists with Moderate protein off: every recipe but the moderate ones (no protein floor and no
 *  pre-training band). */
const LISTED = fresh().recipes.filter((e) => e.row.protein_floor_g !== 0 || e.row.fuel !== null);
/** The dinners among them: a search is for one meal. */
const LISTED_DINNERS = LISTED.filter((e) => e.row.meal === 'dinner').length;

/** Runs literal SQL on the test database, as the D1 HTTP API does on the real one. Records each statement. */
const ran: string[] = [];
const exec: Exec = async (sql) => {
  ran.push(sql);
  return sqlite.prepare(sql).all() as Record<string, unknown>[];
};
const live = () =>
  (sqlite.prepare('SELECT import_id FROM recipe_live WHERE one = 1').get() as { import_id: string | null }).import_id;
const imports = () =>
  (sqlite.prepare('SELECT id, state FROM recipe_imports ORDER BY created, id').all() as { id: string }[]).map(
    (r) => r.id,
  );
const countRows = (id?: string) =>
  (
    (id
      ? sqlite.prepare('SELECT COUNT(*) AS n FROM recipes WHERE import_id = ?').get(id)
      : sqlite.prepare('SELECT COUNT(*) AS n FROM recipes').get()) as { n: number }
  ).n;

let alex = '';
beforeAll(async () => {
  alex = await token();
});
beforeEach(() => {
  for (const t of ['recipes', 'recipe_imports']) sqlite.exec(`DELETE FROM ${t}`);
  sqlite.exec('UPDATE recipe_live SET import_id = NULL');
  _resetRecipeTablesForTest();
  ran.length = 0;
});
let t = Date.UTC(2026, 11, 21, 9);
const next = () => new Date((t += 60_000));
const ok = async (doc: unknown = fresh()) => {
  const r = await importRecipes(exec, doc, { now: next() });
  if (!r.ok) throw new Error(r.problems.join('\n'));
  return r;
};
// The made-up export is from tool 14, so its recipes carry their "Also leave out" tags, and two are for before training:
// the status says both.
const appStatus = async () => JSON.parse((await call('/api/recipes/status', { jwt: alex })).text);

describe('import', () => {
  it('writes the recipes under a new import, one statement each, then makes it live with one UPDATE', async () => {
    const r = await ok();
    expect(r.n).toBe(N);
    expect(r.id).toMatch(/^i\d{8}-\d{6}-[a-f0-9]{4}$/);
    expect(live()).toBe(r.id);
    expect(countRows(r.id)).toBe(N);
    const inserts = ran.filter((s) => s.startsWith('INSERT INTO recipes '));
    expect(inserts).toHaveLength(N);
    for (const s of inserts) expect(Buffer.byteLength(s)).toBeLessThan(STATEMENT_MAX_BYTES);
    const touchesLive = ran.filter((s) => /\brecipe_live\b/.test(s) && /^\s*(UPDATE|INSERT|DELETE)/i.test(s));
    expect(touchesLive.filter((s) => s.startsWith('UPDATE'))).toHaveLength(1);
    // The UPDATE comes after every recipe is written.
    const flip = ran.findIndex((s) => s.startsWith('UPDATE recipe_live'));
    expect(flip).toBeGreaterThan(ran.lastIndexOf(inserts.at(-1) as string));
    expect(await appStatus()).toEqual({ live: true, import_id: r.id, tags: true, fuel: true });
  });

  it('stores sizes_nofloor with each recipe when the export has it, and NULL when it does not', async () => {
    const r = await ok();
    const one = sqlite
      .prepare('SELECT sizes, sizes_nofloor FROM recipes WHERE import_id = ? AND code = ?')
      .get(r.id, 't-salty-01') as { sizes: string; sizes_nofloor: string | null };
    expect(JSON.parse(one.sizes_nofloor ?? 'null').floor_g).toBe(0);
    expect(JSON.parse(one.sizes_nofloor ?? 'null').stepper[0].pct).toBe(75);
    expect(JSON.parse(one.sizes).stepper[0].pct).toBe(100);
    const bare = fresh() as { recipes: Record<string, unknown>[] };
    for (const e of bare.recipes) delete e.sizes_nofloor;
    const r2 = await ok(bare);
    const two = sqlite
      .prepare('SELECT sizes_nofloor FROM recipes WHERE import_id = ? AND code = ?')
      .get(r2.id, 't-salty-01') as { sizes_nofloor: string | null };
    expect(two.sizes_nofloor).toBeNull();
  });

  it('switches all at once: until the UPDATE the app sees only the old import, after it only the new', async () => {
    const first = await ok();
    const seen: string[] = [];
    const watching: Exec = async (sql) => {
      if (sql.startsWith('UPDATE recipe_live') || sql.startsWith('INSERT INTO recipes ')) {
        const o = JSON.parse(
          (
            await call('/api/recipes/search', {
              method: 'POST',
              jwt: alex,
              body: JSON.stringify({ diet: 'any', allergens: [], filters: { meal: 'dinner' } }),
            })
          ).text,
        );
        seen.push(`${o.import_id}:${o.rows.length}`);
      }
      return exec(sql);
    };
    const r = await importRecipes(watching, fresh(), { now: next() });
    if (!r.ok) throw new Error('refused');
    expect(new Set(seen)).toEqual(new Set([`${first.id}:${LISTED_DINNERS}`]));
    expect(await appStatus()).toEqual({ live: true, import_id: r.id, tags: true, fuel: true });
  });

  it('keeps the last two imports and removes older ones, with their recipes', async () => {
    const a = await ok(),
      b = await ok(),
      c = await ok();
    expect(imports()).toEqual([b.id, c.id]);
    expect(countRows(a.id)).toBe(0);
    expect(countRows()).toBe(2 * N);
    expect(c.previous).toBe(b.id);
    expect(c.removed).toEqual([a.id]);
  });

  it('switches back to the previous import, and refuses when there is none', async () => {
    const solo = await ok();
    const none = await switchBack(exec);
    expect(none.ok).toBe(false);
    expect(live()).toBe(solo.id);
    const b = await ok();
    const back = await switchBack(exec);
    expect(back).toMatchObject({ ok: true, from: b.id, to: solo.id });
    expect(live()).toBe(solo.id);
    expect(await appStatus()).toEqual({ live: true, import_id: solo.id, tags: true, fuel: true });
    // Both are still kept: switching back again goes forward to the newer one.
    expect(imports()).toEqual([solo.id, b.id]);
    // The next import keeps itself and the one that was live (the earlier), and drops the one switched away from.
    const c = await ok();
    expect(imports().sort()).toEqual([solo.id, c.id].sort());
  });

  it('refuses a bad file without writing anything, so the live import is untouched', async () => {
    const good = await ok();
    ran.length = 0;
    const bad = fresh();
    (bad.recipes[0] as { row: Record<string, unknown> }).row.extra = 1;
    const r = await importRecipes(exec, bad, { now: next() });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.problems.join('\n')).toContain('unexpected field');
    expect(ran).toEqual([]);
    expect(live()).toBe(good.id);
    expect(imports()).toEqual([good.id]);
    expect(await importRecipes(exec, 'not an export', { now: next() })).toMatchObject({ ok: false });
    expect(ran).toEqual([]);
  });

  it('refuses recipe codes that are route names', async () => {
    const d = fresh();
    const e = d.recipes[0];
    if (!e) throw new Error('no recipe');
    e.code = 'status';
    e.row.code = 'status';
    e.body.code = 'status';
    const r = await importRecipes(exec, d, { now: next() });
    expect(r.ok).toBe(false);
    expect(ran).toEqual([]);
  });

  it('leaves the live import untouched when writing stops partway, and removes what it wrote', async () => {
    const good = await ok();
    let n = 0;
    const failing: Exec = async (sql) => {
      if (sql.startsWith('INSERT INTO recipes ') && ++n === 3) throw new Error('D1 is down');
      return exec(sql);
    };
    const r = await importRecipes(failing, fresh(), { now: next() });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.problems.join('\n')).toMatch(/live recipes are unchanged/);
    expect(live()).toBe(good.id);
    expect(imports()).toEqual([good.id]);
    expect(countRows()).toBe(N);
    expect(await appStatus()).toEqual({ live: true, import_id: good.id, tags: true, fuel: true });
  });

  it("removes a stopped import's leftovers on the next run", async () => {
    const good = await ok();
    sqlite.exec("INSERT INTO recipe_imports (id, state, created, n) VALUES ('i-stopped', 'loading', 1, 7)");
    sqlite.exec(
      "INSERT INTO recipes (import_id, code, meal, diet, name, summary, body, sizes, sizes_nofloor) VALUES ('i-stopped', 'x', 'lunch', 'meat', 'x', '{}', '{}', '{}', NULL)",
    );
    const c = await ok();
    expect(imports()).toEqual([good.id, c.id]);
    expect(countRows('i-stopped')).toBe(0);
  });

  it('never makes an import live that is not complete', async () => {
    const good = await ok();
    // A recipe goes missing between the writes and the check that all are there: the import stays 'loading'.
    let dropped = false;
    const losing: Exec = async (sql) => {
      if (!dropped && sql.startsWith('UPDATE recipe_imports')) {
        dropped = true;
        sqlite.exec(`DELETE FROM recipes WHERE code = 't-salty-01' AND import_id <> '${good.id}'`);
      }
      return exec(sql);
    };
    const r = await importRecipes(losing, fresh(), { now: next() });
    expect(r.ok).toBe(false);
    expect(live()).toBe(good.id);
    expect(imports()).toEqual([good.id]);
  });
});

describe('quoting', () => {
  const odd = [
    "Kim's bowl",
    "''",
    "a''b'",
    '"double"',
    'back\\slash',
    "'); DROP TABLE recipes; --",
    'café crème brûlée',
    'łódź, Ærø, ß',
    '鍋 and 🍲 and 👩🏽‍🍳',
    'line\u2028separator',
    '',
  ];
  it('writes any text back exactly as it was', () => {
    for (const s of odd) expect(sqlite.prepare(`SELECT ${sqlText(s)} AS v`).get(), s).toEqual({ v: s });
  });
  it('refuses text that cannot be stored as it is', () => {
    expect(() => sqlText('a\u0000b')).toThrow();
    expect(() => sqlText('broken \ud83c')).toThrow();
  });
  it('imports names with quotes and any letters, and the app reads them back unchanged', async () => {
    const d = fresh();
    const name = "Kim's “quoted” bowl, 'café' 🍲 鍋";
    const e = d.recipes.find((x) => x.code === 't-count-01');
    if (!e) throw new Error('t-count-01');
    e.row.name = name;
    e.body.name = name;
    await ok(d);
    const page = JSON.parse((await call('/api/recipes/t-count-01', { jwt: alex })).text);
    expect(page.body.name).toBe(name);
    const found = JSON.parse(
      (
        await call('/api/recipes/search', {
          method: 'POST',
          jwt: alex,
          body: JSON.stringify({ diet: 'any', allergens: [], q: "kim's “quoted”", filters: { meal: 'dinner' } }),
        })
      ).text,
    );
    expect(found.rows.map((r: { name: string }) => r.name)).toEqual([name]);
  });
  it("writes each recipe's slim sizes beside its full sizes, in the same one statement", async () => {
    const r = await ok();
    const c = checkExport(fresh());
    if (!c.ok) throw new Error('bad fixture');
    const got = sqlite.prepare('SELECT code, slim, slim_nofloor FROM recipes WHERE import_id = ?').all(r.id) as {
      code: string;
      slim: string;
      slim_nofloor: string | null;
    }[];
    expect(got).toHaveLength(N);
    for (const e of c.recipes) {
      const row = got.find((x) => x.code === e.code);
      expect(JSON.parse(row?.slim ?? 'null')).toEqual(JSON.parse(JSON.stringify(slimSizes(e.sizes))));
      expect(row?.slim_nofloor ? JSON.parse(row.slim_nofloor) : null).toEqual(
        e.sizes_nofloor ? JSON.parse(JSON.stringify(slimSizes(e.sizes_nofloor))) : null,
      );
    }
    expect(ran.filter((q) => q.startsWith('INSERT INTO recipes ')).length).toBe(N);
  });
  it('adds the slim columns to a recipes table made before them, and the import goes live', async () => {
    await ok();
    sqlite.exec(`CREATE TABLE recipes_old AS SELECT import_id, code, meal, diet, name, summary, body, sizes, sizes_nofloor FROM recipes;
      DROP TABLE recipes; ALTER TABLE recipes_old RENAME TO recipes;`);
    try {
      const r = await ok();
      expect(live()).toBe(r.id);
      const cols = (sqlite.prepare('PRAGMA table_info(recipes)').all() as { name: string }[]).map((x) => x.name);
      expect(cols).toEqual(expect.arrayContaining(['slim', 'slim_nofloor']));
      // Run again with the columns there: nothing to add.
      expect((await ok()).ok).toBe(true);
    } finally {
      sqlite.exec('DROP TABLE recipes');
      for (const q of RECIPE_TABLES) sqlite.exec(q);
    }
  });
  it("writes each recipe's shop names with their aisles into its search row (Cook with), each once, in the body's order", async () => {
    const r = await ok();
    const got = sqlite.prepare('SELECT code, summary FROM recipes WHERE import_id = ?').all(r.id) as {
      code: string;
      summary: string;
    }[];
    expect(got).toHaveLength(N);
    for (const e of fresh().recipes) {
      const { shops, ...rest } = JSON.parse(got.find((x) => x.code === e.code)?.summary ?? '{}');
      // The search row as the export has it, and the shop names worked out from the body beside it.
      expect(rest).toEqual(e.row);
      const ings = e.body.ingredients as { shop: string; aisle: string }[];
      expect(shops.map((s: [string, string]) => s[0])).toEqual([...new Set(ings.map((i) => i.shop))]);
      for (const [shop, aisle] of shops) expect(ings.find((i) => i.shop === shop)?.aisle).toBe(aisle);
    }
    // Written out for one, word for word: "food I milk" is in the dairy aisle in this recipe.
    const basic = JSON.parse(got.find((x) => x.code === 't-basic-01')?.summary ?? '{}');
    expect(basic.shops).toEqual([
      ['food F grain', 'cupboard'],
      ['food M meat', 'meat'],
      ['food E eggs', 'dairy'],
      ['food H pepper', 'veg'],
      ['food G beans', 'cupboard'],
      ['food B oil', 'cupboard'],
      ['food I milk', 'dairy'],
      ['food C spice', 'cupboard'],
      ['food K herb', 'veg'],
      ['food J salt', 'cupboard'],
    ]);
  });
  it('refuses "ingredients" as a recipe code: it is a route name (GET /api/recipes/ingredients)', async () => {
    const d = fresh();
    const e = d.recipes[0];
    if (!e) throw new Error('no recipe');
    e.code = 'ingredients';
    e.row.code = 'ingredients';
    e.body.code = 'ingredients';
    const r = await importRecipes(exec, d, { now: next() });
    expect(r).toMatchObject({ ok: false, problems: ['codes that are route names: ingredients'] });
    expect(ran).toEqual([]);
  });
  it('refuses a recipe whose statement would be over 100 KB', () => {
    const c = checkExport(fresh());
    if (!c.ok) throw new Error('bad fixture');
    const e = c.recipes[0] as ExportEntry;
    expect(Buffer.byteLength(recipeStatement('i1', e))).toBeLessThan(STATEMENT_MAX_BYTES);
    const huge = { ...e, body: { ...e.body, storage: 'é'.repeat(STATEMENT_MAX_BYTES / 2) } };
    expect(() => recipeStatement('i1', huge)).toThrow(/100 KB/);
  });
});

describe('the D1 connection', () => {
  const ACCOUNT = 'ab'.repeat(16),
    DB = '66666666-7777-8888-9999-000000000000',
    TOKEN = 'made-up-token-for-the-test';
  it('sends each statement to the D1 query API for that one database, with the token', async () => {
    const seen: { url: string; init: RequestInit }[] = [];
    const f = (async (url: string, init: RequestInit) => {
      seen.push({ url, init });
      return Response.json({ success: true, errors: [], result: [{ success: true, results: [{ n: 1 }] }] });
    }) as unknown as typeof fetch;
    const run = d1Http({ token: TOKEN, account: ACCOUNT, database: DB }, f);
    expect(await run('SELECT 1 AS n')).toEqual([{ n: 1 }]);
    expect(seen[0]?.url).toBe(`https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/d1/database/${DB}/query`);
    expect(seen[0]?.init.method).toBe('POST');
    expect(new Headers(seen[0]?.init.headers).get('authorization')).toBe(`Bearer ${TOKEN}`);
    expect(JSON.parse(String(seen[0]?.init.body))).toEqual({ sql: 'SELECT 1 AS n' });
  });
  it('stops on any refusal, and never puts the token in the error', async () => {
    const f = (async () =>
      Response.json(
        { success: false, errors: [{ code: 7500, message: `near "x": syntax error ${TOKEN}` }], result: [] },
        { status: 400 },
      )) as unknown as typeof fetch;
    const run = d1Http({ token: TOKEN, account: ACCOUNT, database: DB }, f);
    const err = await run('x').catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toContain('7500');
    expect((err as Error).message).not.toContain(TOKEN);
  });
  it('refuses settings that are not an account id, a database id and a token', () => {
    expect(() => d1Http({ token: TOKEN, account: 'nope', database: DB })).toThrow();
    expect(() => d1Http({ token: TOKEN, account: ACCOUNT, database: 'nope' })).toThrow();
    expect(() => d1Http({ token: '', account: ACCOUNT, database: DB })).toThrow();
  });
});

describe('the command', () => {
  const dir = mkdtempSync(join(tmpdir(), 'recipe-import-'));
  const good = join(dir, 'export.json');
  writeFileSync(good, JSON.stringify(fresh()));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const out: string[] = [];
  const io = { log: (s: string) => void out.push(s), error: (s: string) => void out.push(s) };
  beforeEach(() => {
    out.length = 0;
  });

  it('checks a file with --check, with no database and no settings', async () => {
    expect(await main(['--check', good], {}, io)).toBe(0);
    expect(out.join('\n')).toContain(`${N} recipes`);
    const bad = join(dir, 'bad.json');
    writeFileSync(bad, '{"export_format": 1}');
    expect(await main(['--check', bad], {}, io)).toBe(1);
    writeFileSync(bad, '{not json');
    expect(await main(['--check', bad], {}, io)).toBe(1);
  });
  it('takes 1,000 recipes in one file well within the size limit, written compact as the kitchen writes it', async () => {
    const doc = loadDoc(1000),
      text = JSON.stringify(doc),
      bytes = Buffer.byteLength(text);
    expect(FILE_MAX_BYTES).toBe(64 * 1024 * 1024);
    expect(bytes).toBeLessThan(FILE_MAX_BYTES);
    // Room for the most recipes an import takes at the kitchen's measured size: 3,947,511 bytes for its 161 recipes
    // written compact with every tool 14 field (about 24.5 KB each), so the file limit never binds before the count.
    expect(Math.ceil((3_947_511 / 161) * MAX_RECIPES)).toBeLessThan(FILE_MAX_BYTES);
    const file = join(dir, 'thousand.json');
    writeFileSync(file, text);
    expect(await main(['--check', file], {}, io)).toBe(0);
    expect(out.join('\n')).toContain('Checked: 1000 recipes');
  }, 60_000);
  it('refuses a file over the size limit, and a file that is not there, before reading it as JSON', async () => {
    const big = join(dir, 'big.json');
    writeFileSync(big, '');
    truncateSync(big, FILE_MAX_BYTES + 1); // sparse: no real 64 MB written
    expect(await main(['--check', big], {}, io)).toBe(1);
    expect(out.join('\n')).toContain(`over ${FILE_MAX_BYTES} bytes`);
    out.length = 0;
    expect(await main(['--check', join(dir, 'none.json')], {}, io)).toBe(1);
  });
  it('names the settings it is missing, never their values', async () => {
    const code = await main([good], { CLOUDFLARE_ACCOUNT_ID: 'ab'.repeat(16) }, io);
    expect(code).toBe(1);
    const text = out.join('\n');
    expect(text).toContain('CLOUDFLARE_API_TOKEN');
    expect(text).toContain('SLANCIO_D1_ID');
    expect(text).not.toContain('ab'.repeat(16));
  });
  it('explains itself when asked the wrong way', async () => {
    expect(await main([], {}, io)).toBe(2);
    expect(await main(['--check'], {}, io)).toBe(2);
    expect(await main(['--switch-back', good], {}, io)).toBe(2);
    expect(out.join('\n')).toContain('--switch-back');
  });
  it('runs with Node alone, as the deploy machine runs it', () => {
    const text = execFileSync(process.execPath, ['--no-warnings', 'scripts/recipe-import.ts', '--check', good], {
      env: { PATH: process.env.PATH ?? '' },
      stdio: 'pipe',
    }).toString();
    expect(text).toContain(`${N} recipes`);
  });
});
