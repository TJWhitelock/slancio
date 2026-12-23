// The "Your health" answers are erased (owner, 22 Dec): the Worker never stores them again, whoever saves (an older app
// that still has them included), and drops any copy it holds the next time the plan is read. Nothing else in the
// plan changes. Made-up people only.
import { beforeAll, describe, expect, it } from 'vitest';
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
const HEALTH = { v: 1, baby: 'pregnant', limit: true, due: '2027-03', eat: 'now', at: 1 };
const plan = (): Record<string, unknown> => {
  const c = cleanCfg(defaultCfg()) as unknown as Record<string, unknown> & { settings: Record<string, unknown> };
  c.settings.start = '2026-11-16';
  c.settings.kcal = 2100;
  return c;
};
const withHealth = () => {
  const c = plan() as { settings: Record<string, unknown> };
  c.settings.health = HEALTH;
  return c;
};
const row = (user: string) =>
  sqlite.prepare("SELECT t, data FROM docs WHERE user = ? AND name = 'cfg'").get(user) as { t: number; data: string };

describe('the Worker erases the stored health answers', () => {
  it('a stored copy loses them when the plan is read, at the same version; nothing else changes', async () => {
    const stored = withHealth();
    sqlite
      .prepare("INSERT INTO docs (user, name, t, data) VALUES (?, 'cfg', 7, ?)")
      .run('kim@example.com', JSON.stringify(stored));
    const r = await call('/api/docs', { jwt: kim });
    expect(r.status).toBe(200);
    const sent = (JSON.parse(r.text) as { docs: { cfg: { t: number; data: Record<string, unknown> } } }).docs.cfg;
    expect(r.text).not.toContain('pregnant');
    expect(sent.t).toBe(7);
    const kept = row('kim@example.com');
    expect(kept.t).toBe(7);
    expect(kept.data).not.toContain('health');
    const want = JSON.parse(JSON.stringify(stored)) as { settings: Record<string, unknown> };
    delete want.settings.health;
    expect(JSON.parse(kept.data)).toEqual(want);
    expect(sent.data).toEqual(want);
  });
  it('never stored from a save, an older app’s (that still has them) or this one’s', async () => {
    for (const [i, fmt] of [22, 23, 30, undefined].entries()) {
      const r = await call('/api/docs/cfg', {
        method: 'PUT',
        jwt: jo,
        body: JSON.stringify({ t: Date.now() + i, data: withHealth(), ...(fmt ? { fmt } : {}) }),
      });
      expect([200, 409], String(fmt)).toContain(r.status);
      expect(row('jo@example.com').data, String(fmt)).not.toContain('health');
    }
  });
});
