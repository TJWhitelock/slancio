// Security A-1: the "Your health" answers (erased 22 Dec) go from every account's stored plan in one sweep, not only
// when each person next opens the app. The sweep runs once for the whole database (a marker row says it has run), is a
// bound statement, leaves each row's version and everything else in it as it was, and skips a row it can't read.
// Made-up people only.
import { beforeAll, describe, expect, it } from 'vitest';
import worker from '../../src/worker/index.ts';
import type { Db } from '../../src/worker/api.ts';
import { _resetGenTableForTest } from '../../src/worker/gen.ts';
import { _resetOneOffsForTest } from '../../src/worker/oneoff.ts';
import { call, env, setUpServerTests, sqlite, token } from '../harness.ts';

setUpServerTests();
let sam = '';
beforeAll(async () => {
  sam = await token({ email: 'sam@example.com' });
});
const HEALTH = { v: 1, baby: 'pregnant', limit: true, due: '2027-03', eat: 'now', at: 1 };
const plan = (name: string, health: boolean) => ({
  v: 1,
  settings: { name, start: '2026-11-16', kcal: 2100.5, ...(health ? { health: HEALTH } : {}) },
  extra: [1, 'two', { three: 3 }],
});
const put = (user: string, name: string, t: number, data: string) =>
  sqlite.prepare('INSERT OR REPLACE INTO docs (user, name, t, data) VALUES (?, ?, ?, ?)').run(user, name, t, data);
const row = (user: string, name = 'cfg') =>
  sqlite.prepare('SELECT t, data FROM docs WHERE user = ? AND name = ?').get(user, name) as { t: number; data: string };
const fresh = () => {
  _resetGenTableForTest();
  _resetOneOffsForTest();
};

describe('the one-off sweep of stored health answers', () => {
  it('erases them from every account on the first request, without either person signing in', async () => {
    fresh();
    put('kim@example.com', 'cfg', 7, JSON.stringify(plan('Kim', true)));
    put('jo@example.com', 'cfg', 9, JSON.stringify(plan('Jo', true)));
    put('alex@example.com', 'cfg', 3, JSON.stringify(plan('Alex', false)));
    put('lee@example.com', 'cfg', 4, '{not json "health"'); // damaged: left as it is, and the sweep doesn't fail
    const other = JSON.stringify({ settings: { health: 'a month row, not the plan' } });
    put('kim@example.com', 'm-2026-12', 5, other);
    const alexBefore = row('alex@example.com');

    // Somebody else entirely opens the app.
    expect((await call('/api/docs', { jwt: sam })).status).toBe(200);

    for (const [user, t, name] of [
      ['kim@example.com', 7, 'Kim'],
      ['jo@example.com', 9, 'Jo'],
    ] as const) {
      const r = row(user);
      expect(r.t, user).toBe(t);
      expect(r.data, user).not.toContain('health');
      expect(r.data, user).not.toContain('pregnant');
      expect(JSON.parse(r.data), user).toEqual(plan(name, false));
    }
    expect(row('alex@example.com')).toEqual(alexBefore);
    expect(row('lee@example.com').data).toBe('{not json "health"');
    expect(row('kim@example.com', 'm-2026-12').data).toBe(other);
  });

  it('runs once: with the marker held, it never sweeps again (each plan read still drops them)', async () => {
    fresh();
    put('kim@example.com', 'cfg', 11, JSON.stringify(plan('Kim', true)));
    expect((await call('/api/docs', { jwt: sam })).status).toBe(200);
    expect(row('kim@example.com').data).toContain('pregnant');
  });

  it('the 15-minute run sweeps too, if no request has yet, and the statement is bound', async () => {
    fresh();
    sqlite.exec('DELETE FROM oneoff');
    put('kim@example.com', 'cfg', 12, JSON.stringify(plan('Kim', true)));
    const seen: string[] = [];
    const real = env.DB as Db;
    const spy: Db = {
      prepare: (sql) => {
        seen.push(sql);
        return real.prepare(sql);
      },
      batch: (s) => real.batch(s),
    };
    const waits: Promise<unknown>[] = [];
    await worker.scheduled(undefined, { ...env, DB: spy }, { waitUntil: (p) => void waits.push(p) });
    await Promise.all(waits);
    expect(row('kim@example.com')).toEqual({ t: 12, data: JSON.stringify(plan('Kim', false)) });
    const sweep = seen.find((s) => /json_remove/i.test(s)) ?? '';
    expect(sweep).toMatch(/UPDATE docs/);
    expect(sweep).not.toMatch(/health|'cfg'/);
    expect(sqlite.prepare("SELECT COUNT(*) AS n FROM oneoff WHERE job = 'erase-health-22dec'").get()).toEqual({ n: 1 });
  });
});
