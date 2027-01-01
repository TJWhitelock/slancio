// Making a group of tables on first use, in one statement when they are already there (31 Dec). A cold Worker instance
// used to run every CREATE … IF NOT EXISTS of a group on its first request, about 30 statements for Social and the
// reminders, which left Delete all my data at 49 of D1's 50 a request. Now it asks once whether every table, index and
// trigger of the group is there, and makes them only if one is missing (a new database, or a release adding one).
import type { Db } from './api.ts';

/** The name each statement makes ("CREATE TABLE IF NOT EXISTS name"), or null for any other statement. */
const made = (sql: string): string | null =>
  /^\s*CREATE\s+(?:TABLE|INDEX|TRIGGER)\s+IF\s+NOT\s+EXISTS\s+(\w+)/i.exec(sql)?.[1] ?? null;

/** The tables (not indexes or triggers) a group's statements make. */
export const tablesOf = (statements: readonly string[]): string[] =>
  statements.flatMap((sql) => /^\s*CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+(\w+)/i.exec(sql)?.[1] ?? []);

/** Which of these tables are there, in one statement. */
export async function tablesThere(db: Db, names: readonly string[]): Promise<Set<string>> {
  const { results } = await db
    .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name IN (${names.map(() => '?').join(', ')})`)
    .bind(...names)
    .all<{ name: string }>();
  return new Set(results.map((r) => r.name));
}

/** Whether a step may run: every known table its SQL names (as a whole word, so `posts` never matches `posts_gone`) is
 *  there. Delete all my data uses it so a table not made yet is left alone (it holds nothing to erase). */
export const stepRuns = (sql: string, known: readonly string[], there: ReadonlySet<string>): boolean =>
  known.every((t) => there.has(t) || !new RegExp(`\\b${t}\\b`).test(sql));

/** Runs the group's statements unless everything they make is already there. A group with a statement that makes
 *  nothing by name always runs them all. */
export async function makeTables(db: Db, statements: readonly string[]): Promise<void> {
  const names = statements.map(made);
  if (names.every((n): n is string => n !== null)) {
    const r = await db
      .prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE name IN (${names.map(() => '?').join(', ')})`)
      .bind(...names)
      .first<{ n: number }>();
    if (r?.n === names.length) return;
  }
  for (const sql of statements) await db.prepare(sql).bind().run();
}
