// The Worker's own check that the database was wiped for #166 (27 Dec), which removed all code for older data. The
// Worker makes its tables with CREATE TABLE IF NOT EXISTS, which leaves an existing table as it was, so on a database
// that was not wiped an old table would stay, and with it data people were told had gone (security A-7, 28 Dec).
// This refuses to serve on such a table. A table not made yet is fine: the Worker makes it in today's form.
// Cost: one query, once per Worker instance. The answer is kept once it passes; a failing one is asked again on the
// next request, so a database wiped while the instance runs is served without a restart.
// The same check, by hand, after any wipe: docs/data-model.md, "After a wipe".
import type { Db } from './api.ts';

let passed = false;

/** True when no table is in a form from before #166. */
export async function schemaCurrent(db: Db): Promise<boolean> {
  if (passed) return true;
  const r = await db
    .prepare(
      `SELECT
        (SELECT COUNT(*) FROM pragma_table_info('profiles') WHERE name IN ('until', 'findable')) AS old,
        (SELECT COUNT(*) FROM pragma_table_info('remind_stamp')) AS stamp,
        (SELECT COUNT(*) FROM pragma_table_info('remind_stamp') WHERE name = 'endonly') AS endonly`,
    )
    .bind()
    .first<{ old: number; stamp: number; endonly: number }>();
  passed = !!r && r.old === 0 && (r.stamp === 0 || r.endonly === 1);
  return passed;
}

export function _resetSchemaCheckForTest(): void {
  passed = false;
}
