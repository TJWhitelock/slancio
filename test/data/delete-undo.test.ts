// Delete with a 7-day undo, on the server: deleting keeps the data for 7 days (hidden from the app), Restore puts it
// back (keeping what it replaces the same way), "Delete for good now" erases it, the 15-minute run erases it after
// 7 days, and no phone, of any app version, can bring deleted data back by saving its old copy.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from '../../src/worker/index.ts';
import { accountTag } from '../../src/worker/gen.ts';
import type { Db } from '../../src/worker/api.ts';
import { call, db, env, HOST, setUpServerTests, sqlite, token } from '../harness.ts';

setUpServerTests();
const DAY = 86_400_000,
  KEEP = 7 * DAY;
const ALEX = 'alex@example.com',
  SAM = 'sam@example.com';
let alex = '',
  sam = '';
beforeAll(async () => {
  alex = await token();
  sam = await token({ email: SAM });
});
beforeEach(() => {
  for (const t of ['docs', 'kept', 'gens', 'push']) sqlite.exec(`DELETE FROM ${t}`);
});
afterEach(() => {
  vi.useRealTimers();
});

type Docs = Record<string, { t: number; data: unknown }>;
const load = async (jwt = alex) =>
  JSON.parse((await call('/api/docs', { jwt })).text) as { docs: Docs; user: string; restore?: { until: number } };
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
const restore = (jwt: string, who: string) =>
  call('/api/kept/restore', { method: 'POST', jwt, body: '', headers: { 'X-Slancio-Account': who } });
const erase = (jwt: string, who: string) =>
  call('/api/kept', { method: 'DELETE', jwt, body: '', headers: { 'X-Slancio-Account': who } });
const rows = (table: 'docs' | 'kept', user = ALEX) =>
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
  it('is the email itself until a delete or restore, then the same email with some letters in capitals', () => {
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
  it('the known limit (docs/sync.md): names repeat after 2^n − 1 deletes and restores; no letters a–z, no change', () => {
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

describe('deleting keeps the data for 7 days', () => {
  it('hides it from the app, tells the app its new account name and until when it can be restored', async () => {
    await seed();
    const before = rows('docs');
    const r = await del();
    expect(r.status).toBe(200);
    const j = JSON.parse(r.text) as { ok: boolean; deleted: number; user: string; restore: { until: number } };
    expect(j.ok).toBe(true);
    expect(j.deleted).toBe(2);
    expect(j.user).not.toBe(ALEX);
    expect(j.user.toLowerCase()).toBe(ALEX);
    expect(Math.abs(j.restore.until - (Date.now() + KEEP))).toBeLessThan(5000);
    const after = await load();
    expect(after.docs).toEqual({});
    expect(after.user).toBe(j.user);
    expect(after.restore).toEqual({ until: j.restore.until });
    expect(rows('docs')).toEqual([]);
    expect(rows('kept')).toEqual(before);
  });
  it('the production app’s delete (its plain account name, no format) is kept for 7 days too', async () => {
    await seed();
    expect((await del(alex, ALEX)).status).toBe(200);
    expect(rows('kept')).toHaveLength(2);
  });
  it('Restore puts the data back exactly, and nothing is left to restore', async () => {
    await seed();
    const before = rows('docs');
    const { user } = JSON.parse((await del()).text) as { user: string };
    const r = await restore(alex, user);
    expect(r.status).toBe(200);
    const j = JSON.parse(r.text) as { user: string; restore?: unknown };
    expect(j.user.toLowerCase()).toBe(ALEX);
    expect(j.user).not.toBe(user);
    expect(j.restore).toBeUndefined();
    expect(rows('docs')).toEqual(before);
    expect(rows('kept')).toEqual([]);
    const after = await load();
    expect(after.docs['m-2026-11']?.data).toEqual(MONTH);
    expect(after.docs.body?.data).toEqual(BODY);
    expect(after.restore).toBeUndefined();
  });
  it('Restore after a new set-up keeps what it replaced for 7 days, so Restore can be undone the same way', async () => {
    await seed();
    const old = rows('docs');
    let { user } = JSON.parse((await del()).text) as { user: string };
    // Set up again after the delete: a new month on the new account name.
    expect((await save(alex, 'm-2026-12', { '2026-12-01': { brisk: 5 } }, 0, user)).status).toBe(200);
    const fresh = rows('docs');
    let r = await restore(alex, user);
    expect(r.status).toBe(200);
    let j = JSON.parse(r.text) as { user: string; restore?: { until: number } };
    expect(rows('docs')).toEqual(old);
    expect(rows('kept')).toEqual(fresh);
    expect(Math.abs((j.restore?.until ?? 0) - (Date.now() + KEEP))).toBeLessThan(5000);
    expect((await load()).restore?.until).toBe(j.restore?.until);
    // Undo the restore: the new set-up comes back, and the old data is kept again.
    user = j.user;
    r = await restore(alex, user);
    j = JSON.parse(r.text) as { user: string; restore?: { until: number } };
    expect(rows('docs')).toEqual(fresh);
    expect(rows('kept')).toEqual(old);
  });
  it('deleting again after a new set-up keeps the newer data, and the older kept copy is erased', async () => {
    await seed();
    const { user } = JSON.parse((await del()).text) as { user: string };
    await save(alex, 'm-2026-12', { '2026-12-01': { brisk: 5 } }, 0, user);
    const fresh = rows('docs');
    expect((await del(alex, user)).status).toBe(200);
    expect(rows('kept')).toEqual(fresh);
  });
  it('deleting again with nothing set up since leaves the kept copy and its date as they were', async () => {
    await seed();
    const j = JSON.parse((await del()).text) as { user: string; restore: { until: number } };
    const kept = rows('kept');
    const again = JSON.parse((await del(alex, j.user)).text) as { restore: { until: number } };
    expect(rows('kept')).toEqual(kept);
    expect(again.restore.until).toBe(j.restore.until);
  });
  it('removes the reminders, as before', async () => {
    await seed();
    sqlite
      .prepare(
        "INSERT INTO push (endpoint, user, p256dh, auth, tz, t) VALUES ('https://push.example/a', ?, 'p', 'a', 'Europe/London', 1)",
      )
      .run(ALEX);
    await del();
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM push').get()).toEqual({ n: 0 });
  });
});

describe('Delete for good now', () => {
  it('from the delete sheet: erases the data and any kept copy at once, with nothing to restore', async () => {
    await seed();
    const { user } = JSON.parse((await del()).text) as { user: string };
    await save(alex, 'm-2026-12', { '2026-12-01': { brisk: 5 } }, 0, user);
    const r = await del(alex, user, '?forever=1');
    expect(r.status).toBe(200);
    const j = JSON.parse(r.text) as { user: string; restore?: unknown };
    expect(j.restore).toBeUndefined();
    expect(j.user.toLowerCase()).toBe(ALEX);
    expect(rows('docs')).toEqual([]);
    expect(rows('kept')).toEqual([]);
    expect((await load()).restore).toBeUndefined();
  });
  it('from the restore card: erases the kept copy only', async () => {
    await seed();
    const { user } = JSON.parse((await del()).text) as { user: string };
    await save(alex, 'm-2026-12', { '2026-12-01': { brisk: 5 } }, 0, user);
    const fresh = rows('docs');
    expect((await erase(alex, user)).status).toBe(200);
    expect(rows('kept')).toEqual([]);
    expect(rows('docs')).toEqual(fresh);
    expect((await load()).user).toBe(user); // nothing on the account changed, so phones carry on as they are
    expect((await restore(alex, user)).status).toBe(404);
  });
  it('from the card, racing a Restore from another phone: refused, and the newer set-up is not erased', async () => {
    // Final review r1 N1. Old data kept after a delete, then a new set-up on the new account name.
    await seed();
    const { user } = JSON.parse((await del()).text) as { user: string };
    expect((await save(alex, 'm-2026-12', { '2026-12-05': { brisk: 7 } }, 0, user)).status).toBe(200);
    const old = rows('kept'),
      fresh = rows('docs');
    // Phone 1 taps "Delete for good now" on the card (meant: erase the old copy). Its account name is checked; then,
    // just before its erase runs, phone 2's Restore lands (the old data back, the newer set-up kept in its place).
    let fired = false;
    const racing: Db = {
      prepare(sql) {
        const st = db.prepare(sql);
        return {
          bind(...a: unknown[]) {
            const b = st.bind(...a);
            if (fired || !/^\s*DELETE FROM kept WHERE user = \?/.test(sql)) return b;
            return {
              ...b,
              async run() {
                fired = true;
                expect((await restore(alex, user)).status).toBe(200);
                return b.run();
              },
            };
          },
        };
      },
      batch: (s) => db.batch(s),
    };
    const h = new Headers({ 'cf-access-jwt-assertion': alex, Origin: HOST, 'X-Slancio-Account': user });
    const res = await worker.fetch(new Request(`${HOST}/api/kept`, { method: 'DELETE', headers: h }), {
      ...env,
      DB: racing,
    });
    expect(fired).toBe(true);
    // Refused (the phone loads again); the restore stands, and the newer set-up can still be restored.
    expect(res.status).toBe(403);
    expect(rows('docs')).toEqual(old);
    expect(rows('kept')).toEqual(fresh);
  });
});

describe('after 7 days', () => {
  /** The 15-minute run, as Cloudflare calls it. */
  const run = async () => {
    const jobs: Promise<unknown>[] = [];
    await worker.scheduled({}, env, { waitUntil: (p) => void jobs.push(p) });
    await Promise.all(jobs);
  };
  /** Moves the clock, with a fresh sign-in for that time. */
  const at = async (ms: number, email = ALEX) => {
    vi.setSystemTime(ms);
    return token({ email });
  };
  it('the 15-minute run erases the kept copy, and the app is no longer offered it even before then', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const t0 = Date.parse('2026-12-09T10:00:00Z');
    let me = await at(t0);
    expect((await save(me, 'm-2026-11', MONTH)).status).toBe(200);
    expect((await save(me, 'body', BODY)).status).toBe(200);
    const { user } = JSON.parse((await del(me)).text) as { user: string };
    me = await at(t0 + KEEP - 60_000);
    await run();
    expect(rows('kept')).toHaveLength(2);
    expect((await load(me)).restore).toBeTruthy();
    me = await at(t0 + KEEP + 1000);
    expect((await load(me)).restore).toBeUndefined();
    expect((await restore(me, user)).status).toBe(404);
    expect(rows('docs')).toEqual([]);
    await run();
    expect(rows('kept')).toEqual([]);
  });
  it('exactly 7 days: kept and offered until the moment they are up, erased and gone from then', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const t0 = Date.parse('2026-12-09T10:00:00Z');
    let me = await at(t0);
    expect((await save(me, 'm-2026-11', MONTH)).status).toBe(200);
    expect((await del(me)).status).toBe(200);
    me = await at(t0 + KEEP - 1);
    await run();
    expect(rows('kept')).toHaveLength(1);
    expect((await load(me)).restore).toEqual({ until: t0 + KEEP });
    me = await at(t0 + KEEP);
    expect((await load(me)).restore).toBeUndefined();
    await run();
    expect(rows('kept')).toEqual([]);
  });
  it('the run erases only what is due, for everyone', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const t0 = Date.parse('2026-12-09T10:00:00Z');
    const me = await at(t0);
    expect((await save(me, 'm-2026-11', MONTH)).status).toBe(200);
    await del(me);
    const him = await at(t0 + 3 * DAY, SAM);
    expect((await save(him, 'm-2026-11', MONTH)).status).toBe(200);
    await del(him);
    await at(t0 + KEEP + 1000);
    await run();
    expect(rows('kept')).toEqual([]);
    expect(rows('kept', SAM)).toHaveLength(1);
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
  it('a delete from a phone that has not loaded since an earlier delete is refused: what is kept stays kept', async () => {
    // Final review r1 B1. Alex's data (K1), deleted on phone A: kept for 7 days.
    await seed();
    const k1 = rows('docs');
    const { user } = JSON.parse((await del()).text) as { user: string };
    expect(rows('kept')).toEqual(k1);
    // Phone A sets up again (N).
    expect((await save(alex, 'm-2026-12', { '2026-12-05': { brisk: 7 } }, 0, user)).status).toBe(200);
    const n = rows('docs');
    // Phone B (any app version) loaded before the delete and has nothing unsent; its person taps "Delete all data"
    // (the 7-day kind) with the account name from before. It is refused, so B loads again first.
    const stale = await del(alex, ALEX);
    expect(stale.status).toBe(403);
    expect(JSON.parse(stale.text).error).toBe('wrong account');
    // K1 can still be restored, and N is as it was.
    expect(rows('kept')).toEqual(k1);
    expect(rows('docs')).toEqual(n);
    expect((await load()).user).toBe(user);
  });
  it('a phone from before a restore is refused the same way, so the restored data stays as it was', async () => {
    await seed();
    const { user } = JSON.parse((await del()).text) as { user: string };
    await save(alex, 'm-2026-12', { '2026-12-01': { brisk: 5 } }, 0, user);
    const setUp = await load(); // a second phone, on the new set-up
    expect((await restore(alex, user)).status).toBe(200);
    const restored = rows('docs');
    const r = await save(alex, 'm-2026-12', { '2026-12-01': { brisk: 6 } }, setUp.docs['m-2026-12']?.t, setUp.user);
    expect(r.status).toBe(403);
    expect(rows('docs')).toEqual(restored);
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

  /** GET /api/docs from another phone, with `elsewhere` (a delete or restore) landing just after its documents are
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
    ['a delete for good', '?forever=1'],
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
  it('a load racing a restore never hands out the replaced copy under the new name, so the restore stays', async () => {
    await seed();
    const { user } = JSON.parse((await del()).text) as { user: string };
    expect((await save(alex, 'm-2026-11', { '2026-11-25': { brisk: 2 } }, 0, user)).status).toBe(200);
    let restored: { name: string; data: string }[] = [];
    const seen = await loadRacing(async () => {
      expect((await restore(alex, user)).status).toBe(200);
      restored = rows('docs');
    });
    // The phone's change to the set-up it saw, sent with what it was handed, is refused: the restored data stays.
    const r = await save(alex, 'm-2026-11', { '2026-11-25': { brisk: 3 } }, seen.docs['m-2026-11']?.t, seen.user);
    expect(r.status).toBe(403);
    expect(rows('docs')).toEqual(restored);
  });
});

describe('only your own data', () => {
  it("deleting, restoring and erasing never touch another person's data", async () => {
    await seed();
    await save(sam, 'm-2026-11', { '2026-11-20': { brisk: 99 } });
    const samBefore = rows('docs', SAM);
    const { user } = JSON.parse((await del()).text) as { user: string };
    expect(rows('docs', SAM)).toEqual(samBefore);
    // Sam has nothing kept: his restore finds nothing, and Alex's kept copy stays hers.
    expect((await restore(sam, SAM)).status).toBe(404);
    expect((await erase(sam, SAM)).status).toBe(200);
    expect(rows('kept')).toHaveLength(2);
    expect((await load(sam)).restore).toBeUndefined();
    // Sam can't act for Alex by naming her account.
    expect((await restore(sam, user)).status).toBe(403);
    expect((await erase(sam, user)).status).toBe(403);
    expect((await del(sam, user)).status).toBe(403);
    expect(rows('kept')).toHaveLength(2);
    expect(rows('docs', SAM)).toEqual(samBefore);
    await restore(alex, user);
    expect(rows('docs', SAM)).toEqual(samBefore);
  });
});

describe('checks on the new routes', () => {
  it('need a sign-in, this site, the account header, and the latest account name', async () => {
    await seed();
    const { user } = JSON.parse((await del()).text) as { user: string };
    expect((await call('/api/kept/restore', { method: 'POST', body: '' })).status).toBe(403);
    expect(
      (
        await call('/api/kept/restore', {
          method: 'POST',
          jwt: alex,
          body: '',
          headers: { Origin: 'https://evil.example', 'X-Slancio-Account': user },
        })
      ).status,
    ).toBe(403);
    expect(
      (await call('/api/kept/restore', { method: 'POST', jwt: alex, body: '', headers: { 'X-Slancio-Account': '' } }))
        .status,
    ).toBe(400);
    // The name from before the delete (a phone that hasn't loaded since) is refused, so it loads first.
    for (const r of [await restore(alex, ALEX), await erase(alex, ALEX), await del(alex, ALEX, '?forever=1')]) {
      expect(r.status).toBe(403);
      expect(JSON.parse(r.text).error).toBe('wrong account');
    }
    expect(rows('kept')).toHaveLength(2);
  });
  it('refuses anything else on these addresses', async () => {
    for (const [method, path] of [
      ['GET', '/api/kept'],
      ['GET', '/api/kept/restore'],
      ['PUT', '/api/kept'],
      ['POST', '/api/kept'],
      ['DELETE', '/api/kept/restore'],
      ['POST', '/api/kept/restore/x'],
    ] as const)
      expect((await call(path, { method, jwt: alex, body: method === 'GET' ? undefined : '' })).status).toBe(404);
    for (const q of ['?forever=0', '?forever=1&x=1', '?keep=1', '?forever'])
      expect((await del(alex, undefined, q)).status).toBe(400);
    expect(rows('kept')).toEqual([]);
  });
  it('log no email addresses or data', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await seed();
    const { user } = JSON.parse((await del()).text) as { user: string };
    await restore(alex, user);
    await del(alex, JSON.parse((await call('/api/docs', { jwt: alex })).text).user, '?forever=1');
    await restore(alex, ALEX);
    const lines = log.mock.calls.map((c) => String(c[0]));
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) {
      expect(l).not.toMatch(/@|brisk|waist/i);
      expect(l).toMatch(/"route":"\/api\/(docs|kept)"/);
    }
    log.mockRestore();
  });
  it('the new tables are made on first use, as on a database made before this version', async () => {
    sqlite.exec('DROP TABLE kept; DROP TABLE gens');
    try {
      const { _resetKeptTablesForTest } = await import('../../src/worker/gen.ts');
      _resetKeptTablesForTest();
      await seed();
      expect((await load()).user).toBe(ALEX);
      expect((await del()).status).toBe(200);
      expect(rows('kept')).toHaveLength(2);
    } finally {
      sqlite.exec(
        'CREATE TABLE IF NOT EXISTS kept (user TEXT NOT NULL, name TEXT NOT NULL, t INTEGER NOT NULL, data TEXT NOT NULL, until INTEGER NOT NULL, PRIMARY KEY (user, name)); CREATE TABLE IF NOT EXISTS gens (user TEXT PRIMARY KEY, gen INTEGER NOT NULL)',
      );
    }
  });
});
