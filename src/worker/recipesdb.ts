// The recipe tables, shared by the Worker (recipes.ts) and the import job (scripts/recipe-import.ts), so both always
// make the same ones. The same statements are in schema.sql.
//
//  * recipe_imports: one row per import, 'loading' while its recipes are written, 'ready' once all of them are there.
//  * recipe_live: a single row naming the live import (NULL until the first). The import makes a new import live with
//    one UPDATE of it, so the app sees either all of the old recipes or all of the new, never a mix.
//  * recipes: one row per recipe per import: the search row (summary), the recipe page (body) and its sizes, as JSON
//    checked by the import (src/shared/recipes/exportcheck.ts), with the columns the search narrows on. sizes_nofloor
//    (NULL when the export has none) is the sizes with the protein floor at 0, which Moderate protein ranks with.
//    slim and slim_nofloor (23 Dec) are the same sizes cut down to what the search reads (src/shared/recipes/slim.ts),
//    so a search over 1,000 recipes stays within the Worker's CPU time.
// The import keeps the last two imports, so --switch-back can go back one.
//
// This file imports nothing but types: the release package runs it on the deploy machine with Node alone.
import type { Db } from './api.ts';

export const RECIPE_TABLES: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS recipe_imports (
    id      TEXT PRIMARY KEY,
    state   TEXT NOT NULL CHECK (state IN ('loading', 'ready')),
    created INTEGER NOT NULL,
    n       INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS recipe_live (
    one       INTEGER PRIMARY KEY CHECK (one = 1),
    import_id TEXT
  )`,
  'INSERT OR IGNORE INTO recipe_live (one, import_id) VALUES (1, NULL)',
  `CREATE TABLE IF NOT EXISTS recipes (
    import_id TEXT NOT NULL,
    code      TEXT NOT NULL,
    meal      TEXT NOT NULL,
    diet      TEXT NOT NULL,
    name      TEXT NOT NULL,
    summary   TEXT NOT NULL,
    body      TEXT NOT NULL,
    sizes     TEXT NOT NULL,
    sizes_nofloor TEXT,
    slim      TEXT,
    slim_nofloor TEXT,
    PRIMARY KEY (import_id, code)
  )`,
  'CREATE INDEX IF NOT EXISTS recipes_meal ON recipes (import_id, meal)',
];

/** Deploys don't run schema.sql, so the Worker makes the tables on first use (once per instance), as it does the
 *  others (gen.ts, push.ts, socialdb.ts). */
let ready = false;
export async function ensureRecipeTables(db: Db): Promise<void> {
  if (ready) return;
  for (const sql of RECIPE_TABLES) await db.prepare(sql).bind().run();
  ready = true;
}
export const _resetRecipeTablesForTest = (): void => {
  ready = false;
};
