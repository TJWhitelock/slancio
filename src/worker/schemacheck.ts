// The Worker's own check that the database was wiped for #166 (27 Dec), which removed all code for older data. The
// Worker makes its tables with CREATE TABLE IF NOT EXISTS, which leaves an existing table as it was, so on a database
// that was not wiped an old table would stay, and with it data people were told had gone (security A-7, 28 Dec).
// This refuses to serve on such a table (index.ts; not Delete all my data, which only erases). Since batch J (Tom, 28
// Dec) a shares table that still has the protein share's column counts too: its NOT NULL would refuse every save of What
// I share. One statement drops it (docs/data-model.md, "After a wipe"). A table not made yet is fine: the Worker makes it in today's form.
// Cost: one query, once per Worker instance. The answer is kept once it passes; a failing one is asked again on the
// next request, so a database wiped while the instance runs is served without a restart. A check that can't be made
// (a D1 error) serves as usual, is logged by its error type only and is asked again: only a confirmed old table is
// refused, so a D1 outage never swaps the phone's working app for an error page (review, 28 Dec).
// The same check, by hand, after any wipe: docs/data-model.md, "After a wipe".
import type { Db } from './api.ts';

let passed = false;

/** False only when a table is confirmed to be in a form from before #166. */
export async function schemaCurrent(db: Db): Promise<boolean> {
  if (passed) return true;
  let r: { old: number; stamp: number; endonly: number } | null;
  try {
    r = await readSchema(db);
  } catch (e) {
    console.log(JSON.stringify({ at: 'slancio', job: 'schema check', error: e instanceof Error ? e.name : 'unknown' }));
    return true;
  }
  // No answer at all is no confirmation either: served, and asked again.
  if (!r) return true;
  passed = r.old === 0 && (r.stamp === 0 || r.endonly === 1);
  return passed;
}

const readSchema = (db: Db) =>
  db
    .prepare(
      `SELECT
        (SELECT COUNT(*) FROM pragma_table_info('profiles') WHERE name IN ('until', 'findable'))
          + (SELECT COUNT(*) FROM pragma_table_info('shares') WHERE name = 'protein') AS old,
        (SELECT COUNT(*) FROM pragma_table_info('remind_stamp')) AS stamp,
        (SELECT COUNT(*) FROM pragma_table_info('remind_stamp') WHERE name = 'endonly') AS endonly`,
    )
    .bind()
    .first<{ old: number; stamp: number; endonly: number }>();

export function _resetSchemaCheckForTest(): void {
  passed = false;
}
