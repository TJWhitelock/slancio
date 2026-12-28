// Security A-7 (28 Dec audit): the code from #166 is only safe on a wiped database. The Worker checks its own
// assumption: on a table from before #166 (a Friends profile with `until` or `findable`, or a reminder stamp with no
// `endonly`) it refuses to serve, with the same 503 as "not set up" and the reason "old schema" in the log. The check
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
  for (const s of sql) d.sqlite.exec(s);
  env.DB = d.db;
  _resetSchemaCheckForTest();
  return d;
}
const OLD_PROFILES = [
  'DROP TABLE profiles',
  'CREATE TABLE profiles (user TEXT PRIMARY KEY, handle TEXT NOT NULL UNIQUE, name TEXT NOT NULL, fold TEXT NOT NULL, created INTEGER NOT NULL, until INTEGER)',
];
const FINDABLE_PROFILES = [
  'DROP TABLE profiles',
  'CREATE TABLE profiles (user TEXT PRIMARY KEY, handle TEXT NOT NULL UNIQUE, name TEXT NOT NULL, fold TEXT NOT NULL, created INTEGER NOT NULL, findable INTEGER)',
];
const OLD_STAMP = [
  'DROP TABLE remind_stamp',
  'CREATE TABLE remind_stamp (user TEXT PRIMARY KEY, stamp INTEGER NOT NULL, t INTEGER)',
];

async function refused(path: string) {
  const spy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  const r = await call(path, { jwt });
  const lines = spy.mock.calls.map((c) => JSON.parse(String(c[0])) as Record<string, unknown>);
  spy.mockRestore();
  expect(r.status).toBe(503);
  expect(lines.some((l) => l.reason === 'old schema' && l.status === 503)).toBe(true);
}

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
  it('a reminder stamp table with no `endonly`', async () => {
    dbWith(...OLD_STAMP);
    await refused('/api/docs');
  });
  it('all three together', async () => {
    dbWith(...OLD_PROFILES, ...OLD_STAMP);
    await refused('/api/docs');
  });
  it('stays refused until the database is wiped, then serves without a restart', async () => {
    const d = dbWith(...OLD_PROFILES);
    await refused('/api/docs');
    await refused('/api/docs');
    d.sqlite.exec('DROP TABLE profiles');
    expect((await call('/api/docs', { jwt })).status).toBe(200);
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
