// Review of A-7 (28 Dec): D1 allows 50 queries per Worker invocation on the free plan (a batch's statements counted
// one by one here, to be safe). The schema check adds one, once per instance. A cold instance (no table made yet in
// its life) is the worst case, so each route is called on a fresh copy of the Worker's modules, and its statements
// counted. Deleting everything was at the limit with the check, so the check is left out of that one route: it only
// erases, which is safe on any schema. Since 31 Dec a group of tables already there costs one statement (tables.ts). Made-up people only.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Db, Stmt } from '../../src/worker/api.ts';
import { fakeD1 } from '../d1.ts';
import { accountTag } from '../../src/worker/gen.ts';
import { call, db, env, HOST, setUpServerTests, sqlite, token } from '../harness.ts';

setUpServerTests();
const LIMIT = 50;
let jwt = '';
beforeAll(async () => {
  jwt = await token({ email: 'jo@example.com' });
  // A plan and a profile to delete, made through the usual (warm) Worker.
  await call('/api/docs/m-2026-11', {
    method: 'PUT',
    jwt,
    body: JSON.stringify({ data: { '2026-11-20': { brisk: 30 } }, base: 0 }),
  });
  await call('/api/social/me', { method: 'PUT', jwt, body: JSON.stringify({ handle: 'jo_b', name: 'Jo' }) });
  // A shopping list with items (31 Dec), for its routes and for Delete all my data to erase.
  const made = await call('/api/lists', { method: 'POST', jwt, body: JSON.stringify({ name: 'Weekly shop' }) });
  list = JSON.parse(made.text).id;
  await call(`/api/lists/${list}/ops`, {
    method: 'POST',
    jwt,
    body: JSON.stringify({ batch: 'batchbatchbatch0', ops: [{ k: 'add', id: 'itemitemitemitem', text: 'Eggs' }] }),
  });
});
let list = '';
/** A full batch: 25 changes. */
const ops25 = () =>
  JSON.stringify({
    batch: `b${Math.random().toString(36).slice(2).padEnd(16, 'x')}`.slice(0, 20),
    ops: Array.from({ length: 25 }, (_, i) => ({ k: 'add', id: `cold${String(i).padStart(12, '0')}`, text: 'Bread' })),
  });

/** The test database, counting every statement run (each statement in a batch counts as one). */
function counting(base: Db = db): { d: Db; sql: string[] } {
  const sql: string[] = [];
  const d: Db = {
    prepare(s) {
      const p = base.prepare(s);
      return {
        bind(...a: unknown[]): Stmt {
          const st = p.bind(...a);
          const counted = <T>(f: () => T): T => {
            sql.push(s);
            return f();
          };
          return {
            all: () => counted(() => st.all()),
            first: () => counted(() => st.first()),
            run: () => counted(() => st.run()),
            // For batch: the harness's own statement, so the fake D1 can run it.
            ...{ __inner: st },
          } as Stmt;
        },
      };
    },
    batch(list) {
      for (const _ of list) sql.push('(in a batch)');
      return base.batch(list.map((s) => (s as unknown as { __inner: Stmt }).__inner));
    },
  };
  return { d, sql };
}

/** One request to a fresh copy of the Worker (as a new instance would be), counting its statements. */
async function cold(path: string, method = 'GET', body?: string, base: Db = db, account = 'jo@example.com') {
  vi.resetModules();
  const worker = (await import('../../src/worker/index.ts')).default;
  const { d, sql } = counting(base);
  const h = new Headers({ 'cf-access-jwt-assertion': jwt });
  if (body !== undefined) {
    h.set('Content-Type', 'application/json');
    h.set('Origin', HOST);
    h.set('X-Slancio-Account', account);
  }
  const res = await worker.fetch(
    new Request(HOST + path, { method, headers: h, body: body ?? null, duplex: 'half' } as RequestInit),
    { ...env, DB: d },
  );
  return { status: res.status, sql };
}

describe('every route stays inside D1’s 50 statements on a cold instance', () => {
  for (const [path, method, body] of [
    ['/api/docs', 'GET'],
    ['/api/docs/m-2026-12', 'PUT', JSON.stringify({ data: { '2026-12-01': { brisk: 20 } }, base: 0 })],
    ['/api/social', 'GET'],
    ['/api/social/me', 'PUT', JSON.stringify({ handle: 'jo_c', name: 'Jo' })],
    ['/api/social/feed', 'GET'],
    ['/api/push/key', 'GET'],
    ['/api/recipes/status', 'GET'],
    ['/', 'GET'],
    // Shopping lists (31 Dec): the overview, one list, a full batch of changes, the shop names.
    ['/api/lists', 'GET'],
    ['LIST', 'GET'],
    ['LIST/ops', 'POST', 'OPS'],
    ['/api/lists/names', 'GET'],
  ] as [string, string, string?][])
    it(`${method} ${path}`, async () => {
      const r = await cold(path.replace('LIST', `/api/lists/${list}`), method, body === 'OPS' ? ops25() : body);
      expect(r.status, path).toBeLessThan(path.startsWith('LIST') ? 300 : 500);
      expect(r.sql.filter((s) => s.includes('pragma_table_info'))).toHaveLength(1);
      expect(r.sql.length, path).toBeLessThan(LIMIT);
    });
  // Last, so the routes above still have the list to read.
  it('deleting everything has room to spare, and skips the schema check', async () => {
    const r = await cold('/api/docs', 'DELETE', '');
    expect(r.status).toBe(200);
    expect(r.sql.some((s) => s.includes('pragma_table_info'))).toBe(false);
    // Room to spare (31 Dec: it was 49 before the tables were checked in one statement, without lists).
    expect(r.sql.length).toBeLessThan(LIMIT - 15);
    // And it erased the shopping list.
    expect((await call('/api/lists', { jwt })).text).toContain('"lists":[]');
  });
  // Review (31 Dec): with Social's tables there and the lists' not made yet (the first delete after this release), and
  // on a database with no tables at all, it still fits: a table not there holds nothing to erase.
  it('deleting everything fits with the lists’ tables not made yet', async () => {
    sqlite.exec('DROP TABLE list_items; DROP TABLE list_members; DROP TABLE lists; DROP TABLE list_gone');
    // The account's name after the delete above (gen.ts).
    const gen = (sqlite.prepare("SELECT gen FROM gens WHERE user = 'jo@example.com'").get() as { gen: number }).gen;
    const r = await cold('/api/docs', 'DELETE', '', db, accountTag('jo@example.com', gen));
    expect(r.status).toBe(200);
    expect(r.sql.length).toBeLessThan(LIMIT);
  });
  // (The documents' table is made when a Slancio is set up, from schema.sql.)
  it('deleting everything fits on a database with no tables yet but the documents’', async () => {
    const fresh = fakeD1();
    const names = (
      fresh.sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]
    )
      .map((t) => t.name)
      .filter((n) => !n.startsWith('sqlite_') && n !== 'docs');
    for (const n of names) fresh.sqlite.exec(`DROP TABLE ${n}`);
    const r = await cold('/api/docs', 'DELETE', '', fresh.db);
    expect(r.status).toBe(200);
    expect(r.sql.length).toBeLessThan(LIMIT);
  });
});
