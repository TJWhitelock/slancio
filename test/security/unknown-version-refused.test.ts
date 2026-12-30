// Security A-9 (28 Dec audit): eight parts of the plan were stored exactly as sent when they carried a version this
// code doesn't know (a "newer" one), so a hand-made save could keep up to 256 KB that no rule had looked at. The app
// and the Worker ship together, so the server is never older than the app: the Worker now refuses such a save with a
// clear 400 and stores nothing. The same goes for the two copies the dated history keeps (work hours, and the whole
// exercise plan as it was). The meal-idea preferences went on 29 Dec: anything sent there is dropped, never stored.
// Made-up people only.
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import { call, setUpServerTests, sqlite, token } from '../harness.ts';

setUpServerTests();
let jo = '';
beforeAll(async () => {
  jo = await token({ email: 'jo@example.com' });
});
beforeEach(() => {
  sqlite.exec('DELETE FROM docs');
});

const JUNK = 'x'.repeat(3000);
const newer = () => ({ v: 99, junk: JUNK });
type Plan = Record<string, unknown> & { settings: Record<string, unknown> };
const plan = (): Plan => {
  const c = cleanCfg(defaultCfg()) as unknown as Plan;
  c.settings.start = '2026-11-16';
  return c;
};
const save = (c: unknown) =>
  call('/api/docs/cfg', { method: 'PUT', jwt: jo, body: JSON.stringify({ data: c, base: 0 }) });
const stored = () =>
  (
    sqlite.prepare("SELECT data FROM docs WHERE user = 'jo@example.com' AND name = 'cfg'").get() as
      | { data: string }
      | undefined
  )?.data ?? '';

const PARTS: [string, (c: Plan) => void][] = [
  ['the exercise plan', (c) => void (c.exercise = newer())],
  ['the goals', (c) => void (c.goals = newer())],
  ['the coach’s store', (c) => void (c.coach = newer())],
  ['the physio list', (c) => void (c.physio = newer())],
  ['the history', (c) => void (c.history = newer())],
  ['the work hours', (c) => void (c.settings.work = newer())],
  [
    'the work hours in the history',
    (c) => void (c.history = { v: 1, changes: [{ on: '2026-11-20', before: { settings: { work: newer() } } }] }),
  ],
  [
    'the whole exercise plan in the history',
    (c) => void (c.history = { v: 1, changes: [{ on: '2026-11-20', before: { exercise: { whole: newer() } } }] }),
  ],
];

describe('a plan part with a version this server doesn’t know is refused', () => {
  for (const [what, set] of PARTS)
    it(what, async () => {
      const c = plan();
      set(c);
      const r = await save(c);
      expect(r.status).toBe(400);
      expect(JSON.parse(r.text)).toEqual({ error: 'unknown version' });
      expect(stored()).not.toContain(JUNK);
      expect(stored()).toBe('');
    });
  it('the old meal-idea preferences are dropped, never stored', async () => {
    const c = plan();
    (c.settings.mealPrefs as Record<string, unknown>).ideas = newer();
    expect((await save(c)).status).toBe(200);
    expect(stored()).not.toContain(JUNK);
    expect(stored()).not.toContain('"ideas"');
  });
  it('an ordinary plan is still saved', async () => {
    const r = await save(plan());
    expect(r.status).toBe(200);
    expect(stored()).not.toBe('');
  });
  it('version 1 of each part is still saved', async () => {
    const c = plan();
    c.history = { v: 1, changes: [{ on: '2026-11-20', before: { settings: { exam: '2026-12-01' } } }] };
    c.physio = { v: 1, items: [] };
    c.coach = { v: 1, dismissed: {}, next: {}, lighter: [] };
    expect((await save(c)).status).toBe(200);
  });
});
