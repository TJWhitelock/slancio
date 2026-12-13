// A stand-in for Cloudflare D1, backed by SQLite in memory, for tests and the local preview.
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import type { Db, Stmt } from '../src/worker/api.ts';

export function fakeD1(): { db: Db; sqlite: DatabaseSync } {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  // For batch: how to run each statement it is given, at once.
  const runs = new WeakMap<Stmt, () => void>();
  const db: Db = {
    prepare(sql) {
      const st = sqlite.prepare(sql);
      return {
        bind(...a: unknown[]) {
          const args = a as SQLInputValue[];
          const s: Stmt = {
            async all<T>() {
              return { results: st.all(...args) as T[] };
            },
            async first<T>() {
              return (st.get(...args) as T | undefined) ?? null;
            },
            async run() {
              // As D1 answers: how many rows the statement changed.
              const r = st.run(...args);
              return { success: true, meta: { changes: Number(r.changes) } };
            },
          };
          runs.set(s, () => void st.run(...args));
          return s;
        },
      };
    },
    // Like D1's: one transaction, so all of the statements happen or none.
    async batch(list) {
      sqlite.exec('BEGIN');
      try {
        for (const s of list) {
          const run = runs.get(s);
          if (!run) throw new Error('batch: not a statement from this database');
          run();
        }
        sqlite.exec('COMMIT');
      } catch (e) {
        sqlite.exec('ROLLBACK');
        throw e;
      }
      return list.map(() => ({ success: true }));
    },
  };
  return { db, sqlite };
}
