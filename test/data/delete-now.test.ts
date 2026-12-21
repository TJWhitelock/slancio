// Delete all my data erases at once (owner, 21 Dec): nothing is kept to restore, there is no restore route, any copy
// kept by an earlier delete is erased by the 15-minute run, and no phone can bring deleted data back by saving its old
// copy. Made-up people only.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from '../../src/worker/index.ts';
import { call, env, setUpServerTests, sqlite, token } from '../harness.ts';

setUpServerTests();
const ALEX = 'alex@example.com',
  SAM = 'sam@example.com';
let alex = '',
  sam = '';
beforeAll(async () => {
  alex = await token();
  sam = await token({ email: SAM });
});
const hasTable = (t: string): boolean =>
  !!sqlite.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t);
beforeEach(() => {
  for (const t of ['docs', 'gens', 'push', 'profiles', 'follows']) sqlite.exec(`DELETE FROM ${t}`);
});
afterEach(() => vi.useRealTimers());

type Docs = Record<string, { t: number; data: unknown }>;
const load = async (jwt = alex) =>
  JSON.parse((await call('/api/docs', { jwt })).text) as { docs: Docs; user: string; restore?: unknown };
const save = (jwt: string, name: string, data: unknown, base = 0, who?: string) =>
  call(`/api/docs/${name}`, {
    method: 'PUT',
    jwt,
    body: JSON.stringify({ t: Date.now(), data, base, fmt: 8 }),
    ...(who ? { headers: { 'X-Slancio-Account': who } } : {}),
  });
const del = (jwt = alex, who?: string, q = '') =>
  call(`/api/docs${q}`, { method: 'DELETE', jwt, body: '', ...(who ? { headers: { 'X-Slancio-Account': who } } : {}) });
const docRows = (user = ALEX) => sqlite.prepare('SELECT name FROM docs WHERE user = ?').all(user);
const MONTH = { '2026-11-20': { brisk: 30 } };
/** The 15-minute run, as Cloudflare calls it. */
const run = async () => {
  const jobs: Promise<unknown>[] = [];
  await worker.scheduled({}, env, { waitUntil: (p) => void jobs.push(p) });
  await Promise.all(jobs);
};

describe('deleting everything', () => {
  it('erases the documents at once, keeps no copy, and offers nothing to restore', async () => {
    expect((await save(alex, 'm-2026-11', MONTH)).status).toBe(200);
    expect((await save(alex, 'body', { meas: [], photos: [], bloods: [], checks: {} })).status).toBe(200);
    const r = await del();
    expect(r.status).toBe(200);
    const j = JSON.parse(r.text) as Record<string, unknown>;
    expect(j).toMatchObject({ ok: true, deleted: 2 });
    expect('restore' in j).toBe(false);
    expect(String(j.user).toLowerCase()).toBe(ALEX);
    expect(j.user).not.toBe(ALEX);
    expect(docRows()).toEqual([]);
    if (hasTable('kept')) expect(sqlite.prepare('SELECT COUNT(*) AS n FROM kept').get()).toEqual({ n: 0 });
    const after = await load();
    expect(after.docs).toEqual({});
    expect(after.user).toBe(j.user);
    expect(after.restore).toBeUndefined();
  });
  it('an older app’s "Delete for good now" (?forever=1) does the same', async () => {
    expect((await save(alex, 'm-2026-11', MONTH)).status).toBe(200);
    expect((await del(alex, undefined, '?forever=1')).status).toBe(200);
    expect(docRows()).toEqual([]);
    expect((await load()).restore).toBeUndefined();
  });
  it('removes the Friends profile at once', async () => {
    expect(
      (
        await call('/api/social/me', {
          method: 'PUT',
          jwt: alex,
          body: JSON.stringify({ handle: 'dn_alex', name: 'Alex' }),
          headers: { 'X-Slancio-Account': ALEX },
        })
      ).status,
    ).toBe(200);
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM profiles WHERE user = ?').get(ALEX)).toEqual({ n: 1 });
    expect((await del()).status).toBe(200);
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM profiles WHERE user = ?').get(ALEX)).toEqual({ n: 0 });
  });
  it('a phone with a copy from before the delete has its saves refused, so it loads the empty account', async () => {
    expect((await save(alex, 'm-2026-11', MONTH)).status).toBe(200);
    const before = await load();
    await del();
    const r = await save(alex, 'm-2026-11', MONTH, before.docs['m-2026-11']?.t ?? 0, before.user);
    expect(r.status).toBe(403);
    expect(JSON.parse(r.text).error).toBe('wrong account');
    expect((await save(alex, 'm-2026-10', MONTH, 0, before.user)).status).toBe(403);
    expect(docRows()).toEqual([]);
    // Loaded again, it has the new name and its saves are taken.
    const now = await load();
    expect(now.docs).toEqual({});
    expect((await save(alex, 'm-2026-12', MONTH, 0, now.user)).status).toBe(200);
  });
  it("never touches another person's data", async () => {
    expect((await save(sam, 'm-2026-11', MONTH)).status).toBe(200);
    expect((await save(alex, 'm-2026-11', MONTH)).status).toBe(200);
    expect((await del()).status).toBe(200);
    expect(docRows(SAM)).toHaveLength(1);
  });
});

describe('no restore', () => {
  it('the restore and erase addresses are gone', async () => {
    for (const [method, path] of [
      ['POST', '/api/kept/restore'],
      ['DELETE', '/api/kept'],
      ['GET', '/api/kept'],
    ] as const)
      expect(
        (
          await call(path, {
            method,
            jwt: alex,
            body: method === 'GET' ? undefined : '',
            headers: { 'X-Slancio-Account': ALEX },
          })
        ).status,
      ).toBe(404);
  });
  it('the 15-minute run erases any copy kept by an earlier delete, and any Friends profile it hid', async () => {
    sqlite.exec(
      'CREATE TABLE IF NOT EXISTS kept (user TEXT NOT NULL, name TEXT NOT NULL, t INTEGER NOT NULL, data TEXT NOT NULL, until INTEGER NOT NULL, PRIMARY KEY (user, name))',
    );
    const later = Date.now() + 5 * 86_400_000;
    sqlite
      .prepare('INSERT INTO kept (user, name, t, data, until) VALUES (?, ?, 1, ?, ?)')
      .run(ALEX, 'body', '{}', later);
    sqlite
      .prepare(
        "INSERT INTO profiles (user, handle, name, fold, findable, created, until) VALUES (?, 'dn_old', 'Old', 'old', 1, 1, ?)",
      )
      .run(ALEX, later);
    sqlite
      .prepare(
        "INSERT INTO profiles (user, handle, name, fold, findable, created) VALUES (?, 'dn_sam', 'Sam', 'sam', 1, 1)",
      )
      .run(SAM);
    await run();
    expect(hasTable('kept')).toBe(false);
    expect(sqlite.prepare('SELECT user FROM profiles').all()).toEqual([{ user: SAM }]);
    // Nothing to bring back, from any address.
    expect((await load()).restore).toBeUndefined();
  });
});
