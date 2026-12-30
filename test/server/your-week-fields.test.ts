// Your week (27 Dec): the new stored fields survive the Worker's cleaner (validate.ts cleanDoc runs there too, and a
// field it doesn't know is dropped on the next sync): the days you could train, each workout's length, and the day of
// the longer cardio session (or none). Bad values are dropped. Made-up people only.
import { beforeAll, describe, expect, it } from 'vitest';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { chooseSplit, exerciseOf, saveCardio } from '../../src/shared/model/exerciseplan.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import { call, setUpServerTests, sqlite, token } from '../harness.ts';

setUpServerTests();
let jo = '';
beforeAll(async () => {
  jo = await token({ email: 'jo@example.com' });
});
const MON = '2026-11-16';
const ok = (r: { ok: true; cfg: Cfg } | { ok: false; problem: string }): Cfg => {
  if (!r.ok) throw new Error(r.problem);
  return r.cfg;
};
function plan(): Cfg {
  const c = defaultCfg();
  c.settings.start = MON;
  const s = ok(chooseSplit(c, { id: 'fb3', length: 30 }, MON));
  const p = ok(saveCardio(s, { ...defaultCardio(MON), perWeek: 2, longDay: 0 }, MON));
  (p.settings as { trainDays?: unknown }).trainDays = [1, 3, 5, 0, 6];
  return p;
}
const stored = (): Cfg =>
  JSON.parse((sqlite.prepare("SELECT data FROM docs WHERE name = 'cfg'").get() as { data: string }).data) as Cfg;
async function put(data: unknown): Promise<number> {
  const got = await call('/api/docs', { jwt: jo }),
    base = (JSON.parse(got.text) as { docs: { cfg?: { t: number } } }).docs.cfg?.t;
  return (await call('/api/docs/cfg', { method: 'PUT', jwt: jo, body: JSON.stringify({ data, base: base ?? 0 }) }))
    .status;
}

describe('Your week: the Worker keeps the new fields', () => {
  it('the days you could train, the workouts’ length and the long day round-trip through the server', async () => {
    expect(await put(cleanCfg(plan()))).toBe(200);
    const c = stored();
    expect(c.settings.trainDays).toEqual([0, 1, 3, 5, 6]);
    expect(exerciseOf(c).plan?.split?.length).toBe(30);
    expect(exerciseOf(c).plan?.cardio?.longDay).toBe(0);
  });
  it('None for the long day round-trips too', async () => {
    const p = ok(saveCardio(plan(), { ...defaultCardio(MON), noLong: true }, MON));
    expect(await put(cleanCfg(p))).toBe(200);
    expect(exerciseOf(stored()).plan?.cardio?.noLong).toBe(true);
  });
  it('bad days you could train are dropped, on the phone and on the server', async () => {
    for (const bad of [[7], [1, 1, 2], ['1'], 'Mon', [1.5], null]) {
      const p = plan();
      (p.settings as { trainDays?: unknown }).trainDays = bad;
      const clean = cleanCfg(p).settings.trainDays;
      // A repeated day is kept once; anything else not a weekday makes the list go.
      if (Array.isArray(bad) && bad.every((x) => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= 6))
        expect(clean).toEqual([1, 2]);
      else expect(clean).toBeUndefined();
      expect(await put(p)).toBe(200);
      const got = stored().settings.trainDays;
      expect(got).toEqual(clean);
    }
  });
});
