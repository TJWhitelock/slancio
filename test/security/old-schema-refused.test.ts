// Security A-7 (28 Dec audit): the code from #166 is only safe on a wiped database. The Worker checks its own
// assumption: on a table from before #166 (a Friends profile with `until` or `findable`) it refuses to serve, with the same 503 as "not set up" and the reason "old schema" in the log. The check
// runs once per Worker instance and is kept once it passes, so it costs one query, not one per request.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { _resetSchemaCheckForTest } from '../../src/worker/schemacheck.ts';
import { fakeD1 } from '../d1.ts';
import { call, env, setUpServerTests, token } from '../harness.ts';

setUpServerTests();
const real = env.DB;
let jwt = '';
beforeAll(async () => {
  jwt = await token();
});
afterEach(() => {
  env.DB = real;
  _resetSchemaCheckForTest();
});

/** A database with the current schema, then whatever statements make it older. */
function dbWith(...sql: string[]) {
  const d = fakeD1();
  fakeD1Prepare.set(d, d.db.prepare.bind(d.db));
  for (const s of sql) d.sqlite.exec(s);
  env.DB = d.db;
  _resetSchemaCheckForTest();
  return d;
}
/** The fake database's own prepare, back again. */
const fakeDbPrepare = (d: ReturnType<typeof fakeD1>) => fakeD1Prepare.get(d) ?? d.db.prepare;
const fakeD1Prepare = new WeakMap<ReturnType<typeof fakeD1>, ReturnType<typeof fakeD1>['db']['prepare']>();
const OLD_PROFILES = [
  'DROP TABLE profiles',
  'CREATE TABLE profiles (user TEXT PRIMARY KEY, handle TEXT NOT NULL UNIQUE, name TEXT NOT NULL, fold TEXT NOT NULL, created INTEGER NOT NULL, until INTEGER)',
];
const FINDABLE_PROFILES = [
  'DROP TABLE profiles',
  'CREATE TABLE profiles (user TEXT PRIMARY KEY, handle TEXT NOT NULL UNIQUE, name TEXT NOT NULL, fold TEXT NOT NULL, created INTEGER NOT NULL, findable INTEGER)',
];
// Plan by went in #195 (31 Dec): the reminder stamp table no longer has `endonly`. One made before still has it until
// it is dropped by hand after the deploy; new code never reads it, so it is served either way.
const STAMP_NOW = [
  'DROP TABLE remind_stamp',
  'CREATE TABLE remind_stamp (user TEXT PRIMARY KEY, stamp INTEGER NOT NULL, t INTEGER)',
];
const STAMP_ENDONLY = [
  'DROP TABLE remind_stamp',
  'CREATE TABLE remind_stamp (user TEXT PRIMARY KEY, stamp INTEGER NOT NULL, t INTEGER, endonly INTEGER)',
];

// Batch J review S1 (28 Dec): the protein share went, and its column is dropped by hand after the deploy. A shares
// table that still has it is not the kind of risk A-7 guards against (new code never reads it), so it never takes the
// whole app down: only What I share saves fail until the column is dropped.
const PROTEIN_SHARES = [
  'DROP TABLE shares',
  'CREATE TABLE shares (user TEXT PRIMARY KEY, workouts INTEGER NOT NULL, tops INTEGER NOT NULL, target INTEGER NOT NULL, names INTEGER NOT NULL, protein INTEGER NOT NULL, updated INTEGER NOT NULL)',
];

async function refused(path: string) {
  const spy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  const r = await call(path, { jwt });
  const lines = spy.mock.calls.map((c) => JSON.parse(String(c[0])) as Record<string, unknown>);
  spy.mockRestore();
  expect(r.status).toBe(503);
  expect(lines.some((l) => l.reason === 'old schema' && l.status === 503)).toBe(true);
}

describe('the reminder stamp table, with or without the old end-of-day column (31 Dec)', () => {
  it('as the Worker makes it now (no `endonly`): served', async () => {
    dbWith(...STAMP_NOW);
    expect((await call('/api/docs', { jwt })).status).toBe(200);
  });
  it('still holding `endonly` from before: served', async () => {
    dbWith(...STAMP_ENDONLY);
    expect((await call('/api/docs', { jwt })).status).toBe(200);
  });
});

describe('a database from before #166 is refused', () => {
  it('a Friends profile table with `until`', async () => {
    dbWith(...OLD_PROFILES);
    await refused('/api/docs');
    await refused('/');
  });
  it('a Friends profile table with `findable`', async () => {
    dbWith(...FINDABLE_PROFILES);
    await refused('/api/social/me');
  });
  it('a shares table that still has `protein` is served, not refused (no whole-app 503)', async () => {
    dbWith(...PROTEIN_SHARES);
    expect((await call('/api/docs', { jwt })).status).toBe(200);
    expect((await call('/', { jwt })).status).toBe(200);
  });
  it('stays refused until the database is wiped, then serves without a restart', async () => {
    const d = dbWith(...OLD_PROFILES);
    await refused('/api/docs');
    await refused('/api/docs');
    d.sqlite.exec('DROP TABLE profiles');
    expect((await call('/api/docs', { jwt })).status).toBe(200);
  });
});

describe('a database that can’t answer the check is served, not refused (review, 28 Dec)', () => {
  // A D1 outage must not swap the phone's working app for an error page: the service worker falls back to its saved
  // page only when the network fails, not on an error answer.
  const throwing = () => {
    const d = dbWith();
    const prepare = d.db.prepare.bind(d.db);
    let checks = 0;
    d.db.prepare = (sql: string) => {
      if (!sql.includes('pragma_table_info')) return prepare(sql);
      checks++;
      return {
        bind: () => ({
          all: () => Promise.reject(new TypeError('D1 failed')),
          first: () => Promise.reject(new TypeError('D1 failed')),
          run: () => Promise.reject(new TypeError('D1 failed')),
        }),
      };
    };
    return { d, checks: () => checks };
  };
  it('the app, its service worker and the data still load, and the error type is logged', async () => {
    const t = throwing();
    const spy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const page = await call('/', { jwt });
    const sw = await call('/sw.js', { jwt });
    const docs = await call('/api/docs', { jwt });
    const lines = spy.mock.calls.map((c) => String(c[0]));
    spy.mockRestore();
    expect([page.status, sw.status, docs.status]).toEqual([200, 200, 200]);
    expect(lines.some((l) => l.includes('"error":"TypeError"') && l.includes('schema'))).toBe(true);
    expect(lines.join(' ')).not.toMatch(/alex|example\.com/);
    // Not kept as a pass: each request asks again.
    expect(t.checks()).toBe(3);
  });
  it('asks again once D1 answers, and refuses then if the schema is old', async () => {
    const t = throwing();
    const spy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    expect((await call('/api/docs', { jwt })).status).toBe(200);
    spy.mockRestore();
    t.d.db.prepare = fakeDbPrepare(t.d);
    t.d.sqlite.exec(OLD_PROFILES.join(';'));
    await refused('/api/docs');
  });
});

describe('the current schema is served', () => {
  it('with every table made', async () => {
    dbWith();
    expect((await call('/api/docs', { jwt })).status).toBe(200);
    expect((await call('/', { jwt })).status).toBe(200);
  });
  it('on a fresh database, before the Worker has made the Friends and reminder tables', async () => {
    dbWith('DROP TABLE profiles', 'DROP TABLE remind_stamp');
    expect((await call('/api/docs', { jwt })).status).toBe(200);
  });
  it('checks once per instance, then keeps the answer', async () => {
    const d = dbWith();
    const prepare = d.db.prepare.bind(d.db);
    let checks = 0;
    d.db.prepare = (sql: string) => {
      if (sql.includes('pragma_table_info')) checks++;
      return prepare(sql);
    };
    for (let i = 0; i < 5; i++) expect((await call('/api/docs', { jwt })).status).toBe(200);
    expect(checks).toBe(1);
  });
  it('a request with no sign-in reads nothing from the database', async () => {
    const d = dbWith(...OLD_PROFILES);
    const prepare = d.db.prepare.bind(d.db);
    let reads = 0;
    d.db.prepare = (sql: string) => {
      reads++;
      return prepare(sql);
    };
    const spy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    expect((await call('/api/docs', {})).status).toBe(403);
    spy.mockRestore();
    expect(reads).toBe(0);
  });
});
