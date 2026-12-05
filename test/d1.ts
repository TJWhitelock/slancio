// A stand-in for Cloudflare D1, backed by SQLite in memory, for tests and the local preview.
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import type { Db } from '../src/worker/api.ts';

export function fakeD1(): { db: Db; sqlite: DatabaseSync } {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  const db: Db = {
    prepare(sql) {
      const st = sqlite.prepare(sql);
      return {
        bind(...a: unknown[]) {
          const args = a as SQLInputValue[];
          return {
            async all<T>() {
              return { results: st.all(...args) as T[] };
            },
            async first<T>() {
              return (st.get(...args) as T | undefined) ?? null;
            },
            async run() {
              st.run(...args);
              return { success: true };
            },
          };
        },
      };
    },
  };
  return { db, sqlite };
}
