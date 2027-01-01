// Deploys never run schema.sql: the Worker makes its tables itself on first use. Both must describe the same tables,
// column for column, so a database the Worker made and one made from schema.sql are the same. Made-up data only.
import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import type { Db } from '../../src/worker/api.ts';
import { _resetGenTableForTest, ensureGenTable } from '../../src/worker/gen.ts';
import { _resetPushTableForTest, ensurePushTable } from '../../src/worker/push.ts';
import { _resetRecipeTablesForTest, ensureRecipeTables } from '../../src/worker/recipesdb.ts';
import { _resetSocialTablesForTest, ensureSocialTables } from '../../src/worker/socialdb.ts';
import { _resetListTablesForTest, ensureListTables } from '../../src/worker/listsdb.ts';

const resetAll = (): void => {
  _resetGenTableForTest();
  _resetPushTableForTest();
  _resetRecipeTablesForTest();
  _resetSocialTablesForTest();
  _resetListTablesForTest();
};
afterEach(resetAll);

/** A D1 stand-in over an empty database. */
function emptyDb(): { db: Db; sqlite: DatabaseSync } {
  const sqlite = new DatabaseSync(':memory:');
  const db: Db = {
    prepare(sql) {
      const st = sqlite.prepare(sql);
      return {
        bind(...a: unknown[]) {
          const args = a as SQLInputValue[];
          return {
            all: async <T>() => ({ results: st.all(...args) as T[] }),
            first: async <T>() => (st.get(...args) as T | undefined) ?? null,
            run: async () => st.run(...args),
          };
        },
      };
    },
    batch: async () => [],
  };
  return { db, sqlite };
}
/** Every table and index (but the documents' own table, which only schema.sql makes), with its columns. */
function shape(sqlite: DatabaseSync): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const rows = sqlite
    .prepare("SELECT type, name, tbl_name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND name <> 'docs'")
    .all() as { type: string; name: string; tbl_name: string }[];
  for (const r of rows)
    out[`${r.type} ${r.name}`] =
      r.type === 'table'
        ? sqlite.prepare(`PRAGMA table_info(${r.name})`).all()
        : r.type === 'index'
          ? sqlite.prepare(`PRAGMA index_info(${r.name})`).all()
          : r.tbl_name;
  return out;
}

describe('the tables', () => {
  it('the Worker makes exactly the tables schema.sql has, every column the same', async () => {
    const fromSchema = new DatabaseSync(':memory:');
    fromSchema.exec(readFileSync(new URL('../../schema.sql', import.meta.url), 'utf8'));
    const { db, sqlite } = emptyDb();
    resetAll();
    await ensureGenTable(db);
    await ensurePushTable(db);
    await ensureSocialTables(db);
    await ensureListTables(db);
    await ensureRecipeTables(db);
    expect(shape(sqlite)).toEqual(shape(fromSchema));
    // The documents' table is schema.sql's alone.
    expect(fromSchema.prepare("SELECT name FROM sqlite_master WHERE name = 'docs'").get()).toEqual({ name: 'docs' });
  });
  it('a group already there costs one statement; one missing is made again (31 Dec)', async () => {
    const { db, sqlite } = emptyDb();
    let n = 0;
    const counted: Db = {
      prepare: (q) => {
        n++;
        return db.prepare(q);
      },
      batch: db.batch,
    };
    await ensureSocialTables(counted);
    expect(n).toBeGreaterThan(20);
    resetAll();
    n = 0;
    await ensureSocialTables(counted);
    expect(n).toBe(1);
    // A release adding a table (or a database missing one): the group is made again, the rest left as they are.
    await ensureListTables(counted);
    sqlite.exec('DROP TABLE list_items');
    resetAll();
    await ensureListTables(counted);
    expect(sqlite.prepare("SELECT name FROM sqlite_master WHERE name = 'list_items'").get()).toEqual({
      name: 'list_items',
    });
    resetAll();
    n = 0;
    await ensurePushTable(counted);
    await ensurePushTable(counted);
    expect(n).toBeGreaterThan(1);
    resetAll();
    n = 0;
    await ensurePushTable(counted);
    expect(n).toBe(1);
  });
});
