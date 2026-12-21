// Delete all my data, on the server: the account name changes with each delete, and no phone, of any app version, can
// bring deleted data back by saving its old copy (that it is erased at once, with no restore: delete-now.test.ts).
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from '../../src/worker/index.ts';
import { accountTag } from '../../src/worker/gen.ts';
import type { Db } from '../../src/worker/api.ts';
import { call, db, env, HOST, setUpServerTests, sqlite, token } from '../harness.ts';

setUpServerTests();
const ALEX = 'alex@example.com',
  SAM = 'sam@example.com';
let alex = '',
  sam = '';
beforeAll(async () => {
  alex = await token();
  sam = await token({ email: SAM });
});
beforeEach(() => {
  for (const t of ['docs', 'gens', 'push']) sqlite.exec(`DELETE FROM ${t}`);
});
afterEach(() => {
  vi.useRealTimers();
});

type Docs = Record<string, { t: number; data: unknown }>;
const load = async (jwt = alex) => JSON.parse((await call('/api/docs', { jwt })).text) as { docs: Docs; user: string };
/** A save as this version of the app sends it: based on a server version, with its format, for the account it names. */
const save = (jwt: string, name: string, data: unknown, base = 0, who?: string, fmt: number | null = 8) =>
  call(`/api/docs/${name}`, {
    method: 'PUT',
    jwt,
    body: JSON.stringify(fmt === null ? { t: Date.now(), data, base } : { t: Date.now(), data, base, fmt }),
    ...(who ? { headers: { 'X-Slancio-Account': who } } : {}),
  });
const del = (jwt = alex, who?: string, q = '') =>
  call(`/api/docs${q}`, { method: 'DELETE', jwt, body: '', ...(who ? { headers: { 'X-Slancio-Account': who } } : {}) });
const rows = (table: 'docs', user = ALEX) =>
  sqlite.prepare(`SELECT name, data FROM ${table} WHERE user = ? ORDER BY name`).all(user) as {
    name: string;
    data: string;
  }[];
const MONTH = { '2026-11-20': { brisk: 30 }, '2026-11-21': { w: 70.2 } };
const BODY = { meas: [{ d: '2026-11-20', waist: 80, hips: 95 }], photos: [], bloods: [], checks: {} };
/** Alex's account with a month and a body log, saved as this version of the app saves them. */
async function seed(): Promise<void> {
  expect((await save(alex, 'm-2026-11', MONTH)).status).toBe(200);
  expect((await save(alex, 'body', BODY)).status).toBe(200);
}

describe('the account name handed to the app', () => {
  it('is the email itself until a delete, then the same email with some letters in capitals', () => {
    expect(accountTag(ALEX, 0)).toBe(ALEX);
    const seen = new Set<string>();
    for (let g = 1; g <= 40; g++) {
      const t = accountTag(ALEX, g);
      expect(t.toLowerCase()).toBe(ALEX);
      expect(t).not.toBe(ALEX);
      expect(t).not.toBe(accountTag(ALEX, g - 1));
      seen.add(t);
    }
    expect(seen.size).toBe(40);
    // The fewest letters an address can have (two, in its ending) still change every time. Made up here, not an
    // address anyone has: digits, and an ending that isn't one.
    const tiny = ['1', '2.xy'].join('@');
    for (let g = 1; g <= 6; g++) {
      expect(accountTag(tiny, g)).not.toBe(tiny);
      expect(accountTag(tiny, g)).not.toBe(accountTag(tiny, g + 1));
    }
  });
  it('the known limit (docs/sync.md): names repeat after 2^n − 1 deletes; no letters a–z, no change', () => {
    // Made up here, not addresses anyone has.
    const tiny = ['1', '2.xy'].join('@'),
      five = ['12345678', 'ab.xyz'].join('@'),
      none = ['1', '例え.テスト'].join('@');
    expect(accountTag(tiny, 1 + 3)).toBe(accountTag(tiny, 1));
    expect(accountTag(five, 1 + 31)).toBe(accountTag(five, 1));
    for (let g = 2; g <= 31; g++) expect(accountTag(five, g)).not.toBe(accountTag(five, 1));
    expect(accountTag(none, 1)).toBe(none);
    expect(accountTag(ALEX, 1 + 16_383)).toBe(accountTag(ALEX, 1)); // 14 letters a–z: 2^14 − 1
  });
});

describe('no phone brings deleted data back', () => {
  /** Alex's data as a phone last saw it before the delete: the account name and each document's server version. */
  async function phoneBeforeDelete() {
    await seed();
    const seen = await load();
    return { who: seen.user, month: seen.docs['m-2026-11']?.t ?? 0, body: seen.docs.body?.t ?? 0 };
  }
  for (const [app, fmt] of [
    ['this version / today’s release (format 8)', 8],
    ['the production app 0f26c2c (no format)', null],
  ] as const) {
    it(`${app}: a change to the old copy is refused as from another account, so the phone loads again`, async () => {
      const p = await phoneBeforeDelete();
      await del();
      const r = await save(alex, 'm-2026-11', { ...MONTH, '2026-11-22': { brisk: 1 } }, p.month, p.who, fmt);
      expect(r.status).toBe(403);
      expect(JSON.parse(r.text).error).toBe('wrong account');
      expect(rows('docs')).toEqual([]);
    });
    it(`${app}: a document made on the old copy and never sent is refused too`, async () => {
      const p = await phoneBeforeDelete();
      await del();
      expect((await save(alex, 'm-2026-10', { '2026-10-02': { brisk: 9 } }, 0, p.who, fmt)).status).toBe(403);
      expect(rows('docs')).toEqual([]);
    });
    it(`${app}: after a new set-up, the old copy can't be merged in on top of it`, async () => {
      const p = await phoneBeforeDelete();
      const { user } = JSON.parse((await del()).text) as { user: string };
      expect((await save(alex, 'm-2026-11', { '2026-11-25': { brisk: 2 } }, 0, user)).status).toBe(200);
      const fresh = rows('docs');
      // The old phone, told 409 with the new copy, would merge its old days in and send again on the new version.
      const now = (await load()).docs['m-2026-11']?.t ?? 0;
      for (const base of [p.month, now])
        expect((await save(alex, 'm-2026-11', { ...MONTH, '2026-11-25': { brisk: 2 } }, base, p.who, fmt)).status).toBe(
          403,
        );
      expect(rows('docs')).toEqual(fresh);
    });
    it(`${app}: once it has loaded the account again (the new account name), its saves are taken`, async () => {
      const p = await phoneBeforeDelete();
      await del();
      const seen = await load();
      expect(seen.user).not.toBe(p.who);
      expect((await save(alex, 'm-2026-12', { '2026-12-01': { brisk: 3 } }, 0, seen.user, fmt)).status).toBe(200);
    });
  }
  it('a delete from a phone that has not loaded since an earlier delete is refused: the new set-up stays', async () => {
    // Final review r1 B1. Alex's data, deleted on phone A.
    await seed();
    const { user } = JSON.parse((await del()).text) as { user: string };
    // Phone A sets up again (N).
    expect((await save(alex, 'm-2026-12', { '2026-12-05': { brisk: 7 } }, 0, user)).status).toBe(200);
    const n = rows('docs');
    // Phone B (any app version) loaded before the delete and has nothing unsent; its person taps "Delete all data"
    // with the account name from before. It is refused, so B loads again first.
    const stale = await del(alex, ALEX);
    expect(stale.status).toBe(403);
    expect(JSON.parse(stale.text).error).toBe('wrong account');
    // N is as it was.
    expect(rows('docs')).toEqual(n);
    expect((await load()).user).toBe(user);
  });
  it.each([
    ['a new document', 'm-2026-10', false],
    ['a change to one', 'm-2026-11', true],
  ])(
    'a save (%s) checked before a delete but landing after it is refused: the write itself checks',
    async (_, name, based) => {
      await seed();
      const p = await load();
      const before = rows('docs');
      // Delete in between the save's checks and its write.
      const racing: Db = {
        prepare(sql) {
          const st = db.prepare(sql);
          return {
            bind(...a: unknown[]) {
              const b = st.bind(...a);
              if (!/^\s*(INSERT INTO docs|UPDATE docs)/.test(sql)) return b;
              return {
                ...b,
                async run() {
                  sqlite.exec(
                    `INSERT INTO gens (user, gen) VALUES ('${ALEX}', 1) ON CONFLICT(user) DO UPDATE SET gen = gen + 1`,
                  );
                  return b.run();
                },
              };
            },
          };
        },
        batch: (s) => db.batch(s),
      };
      const h = new Headers({
        'cf-access-jwt-assertion': alex,
        'Content-Type': 'application/json',
        Origin: HOST,
        'X-Slancio-Account': p.user,
      });
      const base = based ? (p.docs[name]?.t ?? 0) : 0;
      const body = JSON.stringify({ t: Date.now(), data: { '2026-11-23': { brisk: 4 } }, base, fmt: 8 });
      const res = await worker.fetch(new Request(`${HOST}/api/docs/${name}`, { method: 'PUT', headers: h, body }), {
        ...env,
        DB: racing,
      });
      expect(res.status).toBe(403);
      expect(rows('docs')).toEqual(before);
    },
  );

  /** GET /api/docs from another phone, with `elsewhere` (a delete) landing just after its documents are
   *  read. What that phone is handed, as it would store it. */
  async function loadRacing(elsewhere: () => Promise<void>): Promise<{ docs: Docs; user: string }> {
    let fired = false;
    const racing: Db = {
      prepare(sql) {
        const st = db.prepare(sql);
        return {
          bind(...a: unknown[]) {
            const b = st.bind(...a);
            if (fired || !/^\s*SELECT name, t, data FROM docs/.test(sql)) return b;
            return {
              ...b,
              async all<T>() {
                const r = await b.all<T>();
                fired = true;
                await elsewhere();
                return r;
              },
            };
          },
        };
      },
      batch: (s) => db.batch(s),
    };
    const res = await worker.fetch(new Request(`${HOST}/api/docs`, { headers: { 'cf-access-jwt-assertion': alex } }), {
      ...env,
      DB: racing,
    });
    expect(fired).toBe(true);
    return (await res.json()) as { docs: Docs; user: string };
  }
  for (const [what, q] of [
    ['a delete', ''],
    ['an older app’s delete for good', '?forever=1'],
  ] as const)
    it(`a load racing ${what} never hands out the old copy under the new account name, so it can't come back`, async () => {
      await seed();
      const seen = await loadRacing(async () => {
        expect((await del(alex, undefined, q)).status).toBe(200);
      });
      expect(rows('docs')).toEqual([]);
      // Whatever the phone was handed, it is labelled as from before the delete.
      if (Object.keys(seen.docs).length) expect(seen.user).not.toBe(accountTag(ALEX, 1));
      // Its next change to that month (on the version it saw) is refused, and the deleted data stays deleted.
      const r = await save(
        alex,
        'm-2026-11',
        { ...MONTH, '2026-11-22': { brisk: 1 } },
        seen.docs['m-2026-11']?.t,
        seen.user,
      );
      expect(r.status).toBe(403);
      expect(rows('docs')).toEqual([]);
    });
});

describe('checks on deleting', () => {
  it('need a sign-in, this site, the account header, and the latest account name', async () => {
    await seed();
    expect((await call('/api/docs', { method: 'DELETE', body: '' })).status).toBe(403);
    expect(
      (await call('/api/docs', { method: 'DELETE', jwt: alex, body: '', headers: { Origin: 'https://evil.example' } }))
        .status,
    ).toBe(403);
    expect(
      (await call('/api/docs', { method: 'DELETE', jwt: alex, body: '', headers: { 'X-Slancio-Account': '' } })).status,
    ).toBe(400);
    expect(rows('docs')).toHaveLength(2);
    expect((await del()).status).toBe(200);
    // The name from before the delete (a phone that hasn't loaded since) is refused, so it loads first.
    for (const r of [await del(alex, ALEX), await del(alex, ALEX, '?forever=1')]) {
      expect(r.status).toBe(403);
      expect(JSON.parse(r.text).error).toBe('wrong account');
    }
    // Sam can't delete for Alex by naming her account.
    expect((await del(sam, (await load()).user)).status).toBe(403);
  });
  it('refuses any other query', async () => {
    await seed();
    for (const q of ['?forever=0', '?forever=1&x=1', '?keep=1', '?forever'])
      expect((await del(alex, undefined, q)).status).toBe(400);
    expect(rows('docs')).toHaveLength(2);
  });
  it('logs no email addresses or data', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await seed();
    await del();
    await del(alex, ALEX);
    const lines = log.mock.calls.map((c) => String(c[0]));
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) {
      expect(l).not.toMatch(/@|brisk|waist/i);
      expect(l).toMatch(/"route":"\/api\/docs"/);
    }
    log.mockRestore();
  });
  it('the generations table is made on first use, as on a database made before it', async () => {
    sqlite.exec('DROP TABLE gens');
    try {
      const { _resetGenTableForTest } = await import('../../src/worker/gen.ts');
      _resetGenTableForTest();
      await seed();
      expect((await load()).user).toBe(ALEX);
      expect((await del()).status).toBe(200);
      expect((await load()).user).not.toBe(ALEX);
    } finally {
      sqlite.exec('CREATE TABLE IF NOT EXISTS gens (user TEXT PRIMARY KEY, gen INTEGER NOT NULL)');
    }
  });
});
