// Your name, Sex and Born are set once (owner, 16 Dec; review of readiness R2): once the account holds one, no save
// changes it, a save from this app included; one never set can be set by a save, once. Made-up people only.
import { beforeAll, describe, expect, it } from 'vitest';
import { FMT } from '../../src/shared/model/carry.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import { call, setUpServerTests, sqlite, token } from '../harness.ts';

setUpServerTests();
let kim = '',
  jo = '';
beforeAll(async () => {
  kim = await token({ email: 'kim@example.com' });
  jo = await token({ email: 'jo@example.com' });
});
type Plan = Record<string, unknown> & { settings: Record<string, unknown> };
const plan = (s: Record<string, unknown> = {}): Plan => {
  const c = cleanCfg(defaultCfg()) as unknown as Plan;
  c.settings.start = '2026-11-16';
  Object.assign(c.settings, s);
  return c;
};
const stored = (user: string): Record<string, unknown> =>
  (
    JSON.parse(
      (sqlite.prepare("SELECT data FROM docs WHERE user = ? AND name = 'cfg'").get(user) as { data: string }).data,
    ) as Plan
  ).settings;
const put = async (jwt: string, data: Plan): Promise<number> => {
  const got = await call('/api/docs', { jwt });
  const base = (JSON.parse(got.text) as { docs: { cfg?: { t: number } } }).docs.cfg?.t;
  return (
    await call('/api/docs/cfg', {
      method: 'PUT',
      jwt,
      body: JSON.stringify({ t: Date.now(), data, fmt: FMT, ...(base ? { base } : {}) }),
    })
  ).status;
};

describe('the Worker keeps Your name, Sex and Born once set', () => {
  it('a save can’t change them once the account holds them; the rest of the save is taken', async () => {
    expect(await put(kim, plan({ name: 'Robin', lastName: 'Kerr', sex: 'female', born: '1996-03', kcal: 2000 }))).toBe(
      200,
    );
    expect(await put(kim, plan({ name: 'Sam', lastName: 'Hale', sex: 'male', born: '1990-01', kcal: 2100 }))).toBe(200);
    const s = stored('kim@example.com');
    expect([s.name, s.lastName, s.sex, s.born, s.kcal]).toEqual(['Robin', 'Kerr', 'female', '1996-03', 2100]);
    // Left out by a save: still kept.
    expect(await put(kim, plan({ kcal: 2200 }))).toBe(200);
    const t = stored('kim@example.com');
    expect([t.name, t.sex, t.born, t.kcal]).toEqual(['Robin', 'female', '1996-03', 2200]);
  });
  it('one never set can be set by a save, once', async () => {
    expect(await put(jo, plan({ kcal: 2000 }))).toBe(200);
    expect(stored('jo@example.com').sex).toBeUndefined();
    expect(await put(jo, plan({ name: 'Jo', sex: 'male', born: '1990-01' }))).toBe(200);
    expect(await put(jo, plan({ name: 'Joanne', sex: 'female', born: '1991-02' }))).toBe(200);
    const s = stored('jo@example.com');
    expect([s.name, s.sex, s.born]).toEqual(['Jo', 'male', '1990-01']);
  });
});
