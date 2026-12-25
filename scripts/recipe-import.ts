// The recipe import: loads the kitchen repo's export file into one environment's database. Octopus Deploy's runbook
// "Import recipes" runs it through scripts/octopus-recipe-import.sh (docs/recipes-import.md); it travels inside the
// release package, so it is reviewed like any other code.
//
//   node --no-warnings scripts/recipe-import.ts --check <export.json>   check the file only (no database, no settings)
//   node --no-warnings scripts/recipe-import.ts <export.json>           check it, then import it and make it live
//   node --no-warnings scripts/recipe-import.ts --switch-back           make the previous import live again
//
// What it does, in order:
//  1. Checks the whole file (src/shared/recipes/exportcheck.ts): any problem refuses the whole file, and nothing at all
//     is written. So is a recipe whose statement would be over D1's 100 KB, or whose code is a route name.
//  2. Makes the tables if they aren't there, or adds the columns an older table lacks (the same statements as the
//     Worker, src/worker/recipesdb.ts), and removes what an earlier import that stopped partway left behind (never
//     live, so nobody can be reading it).
//  3. Writes every recipe under a new import id, 'loading', one statement per recipe. If any write fails, it removes
//     what it wrote and stops: the live recipes are unchanged.
//  4. Marks the import 'ready' only if every recipe is there, then makes it live with one UPDATE of the one-row
//     recipe_live pointer, which only takes a 'ready' import. The app reads through that pointer, so it sees all of
//     the old recipes until that moment and all of the new ones after it.
//  5. Keeps the new import and the one that was live before it, and removes any other.
// --switch-back makes the other kept import live, with the same one UPDATE.
//
// It talks to D1 through Cloudflare's HTTP API with a D1-only token, from these settings (given to this command alone
// by the runbook, never printed): CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID and SLANCIO_D1_ID. Every value is written
// into the SQL as a quoted literal (sqlText): the import's own data, checked first, never anything typed by a person.
import { closeSync, fstatSync, openSync, readFileSync, realpathSync } from 'node:fs';
import { checkExport, type ExportEntry } from '../src/shared/recipes/exportcheck.ts';
import { shopsOf } from '../src/shared/recipes/cookwith.ts';
import { slimSizes } from '../src/shared/recipes/slim.ts';
import { addRecipeColumns, RECIPE_TABLES } from '../src/worker/recipesdb.ts';

/** D1's largest SQL statement, in bytes. */
export const STATEMENT_MAX_BYTES = 100_000;
/** The largest export file read. */
export const FILE_MAX_BYTES = 64 * 1024 * 1024;
/** Codes no recipe may have: the Worker's own routes under /api/recipes/. */
export const RESERVED_CODES: readonly string[] = ['status', 'search', 'ingredients'];

/** Runs one SQL statement and gives back its rows. */
export type Exec = (sql: string) => Promise<Record<string, unknown>[]>;

export class ImportError extends Error {}

/** Half of a surrogate pair on its own: not a character, so it can't be stored as UTF-8. */
const BROKEN_RE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

/** A text as an SQLite string literal: single quotes, each quote inside doubled; every other character as it is
 *  (SQLite gives backslashes and the like no meaning inside one). A NUL or a broken character can't be stored as it
 *  is, so it is refused. */
export function sqlText(s: string): string {
  if (s.includes('\u0000')) throw new ImportError('a text has a NUL character');
  if (BROKEN_RE.test(s)) throw new ImportError('a text has a broken character');
  return `'${s.replaceAll("'", "''")}'`;
}
function sqlValue(v: string | number | null): string {
  if (v === null) return 'NULL';
  if (typeof v === 'number') {
    if (!Number.isSafeInteger(v)) throw new ImportError('a number is not a whole number');
    return String(v);
  }
  return sqlText(v);
}
const list = (vs: readonly string[]): string => vs.map(sqlText).join(', ');

/** The one statement that writes a recipe: its search row (with its shop names from the body, for Cook with), page and
 *  sizes (and the sizes with no protein floor, when the export has them) as JSON, the same sizes cut down to what the
 *  search reads (slim.ts), and the columns searched on. */
export function recipeStatement(id: string, e: ExportEntry): string {
  const r = e.row;
  const values = [
    id,
    e.code,
    r.meal,
    r.diet,
    r.name,
    // The search row as checked, with the recipe's shop names worked out from its body (Cook with, 25 Dec).
    JSON.stringify({ ...r, shops: shopsOf(e.body) }),
    JSON.stringify(e.body),
    JSON.stringify(e.sizes),
    e.sizes_nofloor ? JSON.stringify(e.sizes_nofloor) : null,
    JSON.stringify(slimSizes(e.sizes)),
    e.sizes_nofloor ? JSON.stringify(slimSizes(e.sizes_nofloor)) : null,
  ];
  const sql = `INSERT INTO recipes (import_id, code, meal, diet, name, summary, body, sizes, sizes_nofloor, slim, slim_nofloor) VALUES (${values.map(sqlValue).join(', ')})`;
  const bytes = Buffer.byteLength(sql);
  if (bytes > STATEMENT_MAX_BYTES)
    throw new ImportError(`${e.code}: its statement is ${bytes} bytes, over D1's 100 KB (${STATEMENT_MAX_BYTES})`);
  return sql;
}

/** A new import id: when it was made (UTC) and four random hex digits, e.g. i20261221-093000-1a2b. */
export function newImportId(now = new Date()): string {
  const t = now.toISOString().replace(/[-:]/g, '');
  const rand = [...crypto.getRandomValues(new Uint8Array(2))].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `i${t.slice(0, 8)}-${t.slice(9, 15)}-${rand}`;
}

/** Makes `id` live, only if it is a complete ('ready') import. One statement: the switch is all at once. */
const makeLive = (id: string): string =>
  `UPDATE recipe_live SET import_id = ${sqlText(id)} WHERE one = 1 AND EXISTS (SELECT 1 FROM recipe_imports WHERE id = ${sqlText(id)} AND state = 'ready')`;

async function liveId(exec: Exec): Promise<string | null> {
  const r = (await exec('SELECT import_id FROM recipe_live WHERE one = 1'))[0];
  return typeof r?.import_id === 'string' ? r.import_id : null;
}
async function ensureTables(exec: Exec): Promise<void> {
  for (const sql of RECIPE_TABLES) await exec(sql);
  await addRecipeColumns(exec);
}
/** Removes an import that never went live, and its recipes. */
async function drop(exec: Exec, id: string): Promise<void> {
  await exec(`DELETE FROM recipes WHERE import_id = ${sqlText(id)}`);
  await exec(`DELETE FROM recipe_imports WHERE id = ${sqlText(id)} AND state = 'loading'`);
}
const why = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export type Checked = { ok: true; id: string; statements: string[] } | { ok: false; problems: string[] };

/** Step 1: the whole file checked, and every statement made, before anything is written. */
export function prepare(doc: unknown, id: string): Checked {
  const check = checkExport(doc);
  if (!check.ok) return check;
  const reserved = check.recipes.filter((e) => RESERVED_CODES.includes(e.code)).map((e) => e.code);
  if (reserved.length) return { ok: false, problems: [`codes that are route names: ${reserved.join(', ')}`] };
  try {
    return { ok: true, id, statements: check.recipes.map((e) => recipeStatement(id, e)) };
  } catch (e) {
    return { ok: false, problems: [why(e)] };
  }
}

export type Imported =
  | { ok: true; id: string; n: number; previous: string | null; removed: string[] }
  | { ok: false; problems: string[] };

const UNCHANGED = 'The live recipes are unchanged.';

/** Imports a parsed export file and makes it live (steps 1-5 above). */
export async function importRecipes(exec: Exec, doc: unknown, opts: { now?: Date } = {}): Promise<Imported> {
  const now = opts.now ?? new Date();
  const p = prepare(doc, newImportId(now));
  if (!p.ok) return p;
  const { id, statements } = p,
    n = statements.length;

  await ensureTables(exec);
  // Leftovers of an import that stopped partway: never live, so nobody is reading them.
  await exec("DELETE FROM recipes WHERE import_id IN (SELECT id FROM recipe_imports WHERE state = 'loading')");
  await exec("DELETE FROM recipe_imports WHERE state = 'loading'");
  await exec(
    `INSERT INTO recipe_imports (id, state, created, n) VALUES (${sqlText(id)}, 'loading', ${sqlValue(now.getTime())}, ${n})`,
  );
  try {
    for (const sql of statements) await exec(sql);
  } catch (e) {
    await drop(exec, id).catch(() => undefined);
    return { ok: false, problems: [`Writing the recipes stopped: ${why(e)}. ${UNCHANGED}`] };
  }
  await exec(
    `UPDATE recipe_imports SET state = 'ready' WHERE id = ${sqlText(id)} AND state = 'loading' AND (SELECT COUNT(*) FROM recipes WHERE import_id = ${sqlText(id)}) = ${n}`,
  );
  const previous = await liveId(exec);
  await exec(makeLive(id));
  if ((await liveId(exec)) !== id) {
    await drop(exec, id).catch(() => undefined);
    return {
      ok: false,
      problems: [`Not every recipe was there after writing, so the import was not made live. ${UNCHANGED}`],
    };
  }
  const keep = previous ? [id, previous] : [id];
  const removed = (await exec(`SELECT id FROM recipe_imports WHERE id NOT IN (${list(keep)}) ORDER BY created, id`))
    .map((r) => r.id)
    .filter((x): x is string => typeof x === 'string');
  await exec(`DELETE FROM recipes WHERE import_id NOT IN (${list(keep)})`);
  await exec(`DELETE FROM recipe_imports WHERE id NOT IN (${list(keep)})`);
  return { ok: true, id, n, previous, removed };
}

export type Switched = { ok: true; from: string | null; to: string } | { ok: false; problems: string[] };

/** Makes the other kept import live again. */
export async function switchBack(exec: Exec): Promise<Switched> {
  await ensureTables(exec);
  const from = await liveId(exec);
  const other = (
    await exec(
      `SELECT id FROM recipe_imports WHERE state = 'ready'${from ? ` AND id <> ${sqlText(from)}` : ''} ORDER BY created DESC, id DESC LIMIT 1`,
    )
  )[0]?.id;
  if (typeof other !== 'string')
    return { ok: false, problems: [`No earlier import is kept to go back to. ${UNCHANGED}`] };
  await exec(makeLive(other));
  if ((await liveId(exec)) !== other) return { ok: false, problems: [`The switch did not happen. ${UNCHANGED}`] };
  return { ok: true, from, to: other };
}

const ACCOUNT_RE = /^[a-f0-9]{32}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Runs statements on one D1 database through Cloudflare's HTTP API (POST .../d1/database/<id>/query). */
export function d1Http(cfg: { token: string; account: string; database: string }, f: typeof fetch = fetch): Exec {
  if (!ACCOUNT_RE.test(cfg.account)) throw new ImportError('CLOUDFLARE_ACCOUNT_ID is not a Cloudflare account id');
  if (!UUID_RE.test(cfg.database)) throw new ImportError('SLANCIO_D1_ID is not a D1 database id');
  if (!/^[\x21-\x7e]{20,200}$/.test(cfg.token)) throw new ImportError('CLOUDFLARE_API_TOKEN is not a token');
  const url = `https://api.cloudflare.com/client/v4/accounts/${cfg.account}/d1/database/${cfg.database}/query`;
  const hide = (s: string): string => s.replaceAll(cfg.token, '[token]');
  return async (sql) => {
    const res = await f(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ sql }),
    });
    let j: { success?: boolean; errors?: { code?: unknown; message?: unknown }[]; result?: { results?: unknown }[] };
    try {
      j = (await res.json()) as typeof j;
    } catch {
      j = {};
    }
    if (!res.ok || j.success !== true) {
      const errs = (Array.isArray(j.errors) ? j.errors : [])
        .slice(0, 3)
        .map((e) => `${String(e.code)} ${String(e.message).slice(0, 300)}`)
        .join('; ');
      throw new ImportError(hide(`D1 refused a statement (HTTP ${res.status}${errs ? `: ${errs}` : ''})`));
    }
    const rows = j.result?.[0]?.results;
    return Array.isArray(rows) ? (rows as Record<string, unknown>[]) : [];
  };
}

const USAGE = [
  'Usage:',
  '  node --no-warnings scripts/recipe-import.ts --check <export.json>   check the file only',
  '  node --no-warnings scripts/recipe-import.ts <export.json>           check, import and make it live',
  '  node --no-warnings scripts/recipe-import.ts --switch-back           make the previous import live again',
].join('\n');
const SETTINGS = ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID', 'SLANCIO_D1_ID'] as const;

interface Io {
  log(s: string): void;
  error(s: string): void;
}

function readExport(path: string): unknown {
  // One open file: its size is checked and its text read from the same descriptor, so it can't change in between.
  const fd = openSync(path, 'r');
  try {
    if (fstatSync(fd).size > FILE_MAX_BYTES) throw new ImportError(`the file is over ${FILE_MAX_BYTES} bytes`);
    const text = readFileSync(fd, 'utf8');
    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new ImportError('the file is not JSON');
    }
  } finally {
    closeSync(fd);
  }
}

/** The command. Exit codes: 0 done, 1 refused or failed (live recipes unchanged), 2 asked the wrong way. */
export async function main(
  args: readonly string[],
  env: Record<string, string | undefined>,
  io: Io = console,
  f: typeof fetch = fetch,
): Promise<number> {
  const refuse = (problems: string[]): number => {
    io.error(`Refused. ${UNCHANGED}`);
    for (const p of problems.slice(0, 50)) io.error(`  ${p}`);
    if (problems.length > 50) io.error(`  ...and ${problems.length - 50} more`);
    return 1;
  };
  const check = args[0] === '--check',
    back = args[0] === '--switch-back';
  if ((check && args.length !== 2) || (back && args.length !== 1) || (!check && !back && args.length !== 1)) {
    io.error(USAGE);
    return 2;
  }
  const file = check ? (args[1] as string) : back ? null : (args[0] as string);
  if (file?.startsWith('-')) {
    io.error(USAGE);
    return 2;
  }
  try {
    let doc: unknown = null;
    if (file !== null) {
      doc = readExport(file);
      const p = prepare(doc, newImportId());
      if (!p.ok) return refuse(p.problems);
      io.log(`Checked: ${p.statements.length} recipes, every size worked out again and matching.`);
      if (check) return 0;
    }
    const missing = SETTINGS.filter((k) => !env[k]);
    if (missing.length) return refuse([`missing settings: ${missing.join(', ')}`]);
    const exec = d1Http(
      {
        token: env.CLOUDFLARE_API_TOKEN as string,
        account: env.CLOUDFLARE_ACCOUNT_ID as string,
        database: env.SLANCIO_D1_ID as string,
      },
      f,
    );
    if (back) {
      const r = await switchBack(exec);
      if (!r.ok) return refuse(r.problems);
      io.log(`Switched back: ${r.to} is live (was ${r.from ?? 'none'}).`);
      return 0;
    }
    const r = await importRecipes(exec, doc);
    if (!r.ok) return refuse(r.problems);
    io.log(`Imported ${r.n} recipes as ${r.id}, now live (was ${r.previous ?? 'none'}).`);
    if (r.removed.length) io.log(`Removed older imports: ${r.removed.join(', ')}.`);
    return 0;
  } catch (e) {
    return refuse([why(e)]);
  }
}

// Run as a command (not when the tests import it).
if (process.argv[1] && realpathSync(process.argv[1]) === import.meta.filename) {
  process.exitCode = await main(process.argv.slice(2), process.env);
}
