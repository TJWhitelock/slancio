// Readiness (23 Dec): a gym plan without Your week has no gym blocks on its schedule; from the week of GYM_PLAN_FROM
// its workouts a week come from the plan, and weeks before keep the figures they were counted with. Made-up data only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GYM_PLAN_FROM, weekStats } from '../../src/app/lib/dated.ts';
import { addD } from '../../src/shared/model/dates.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';
import { useDocs } from '../fixtures.ts';

const docs = useDocs,
  WED = '2026-12-23',
  PAST = '2026-12-14';
const noBlocks = (lifts: number) => (c: Cfg) => {
  c.settings.start = '2026-11-30';
  c.settings.lifts = lifts;
  for (let d = 0; d < 7; d++) c.schedule[d] = (c.schedule[d] ?? []).filter((b) => b.kind !== 'gym');
};
const done: Day = { gym: { choice: 'lowerA', done: true, sets: {} } } as Day;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${WED}T12:00:00`));
});
afterEach(() => vi.useRealTimers());

describe('workouts a week without Your week', () => {
  it('this week takes the plan’s workouts a week', () => {
    docs({}, noBlocks(3));
    expect(GYM_PLAN_FROM).toBe('2026-12-21');
    expect(weekStats(WED).liftTarget).toBe(3);
  });
  it('a day off still leaves room: never more than the days open', () => {
    docs({ [addD(GYM_PLAN_FROM, 0)]: { off: 'Holiday' } }, noBlocks(7));
    expect(weekStats(WED).liftTarget).toBe(6);
  });
  it('a week before is counted exactly as it was', () => {
    docs({ [PAST]: done, [addD(PAST, 2)]: done }, noBlocks(3));
    const w = weekStats(PAST);
    expect(w.liftTarget).toBe(0);
    expect(w.lifts).toBe(2);
    expect(w.classTarget).toBe(0);
  });
  it('with Your week’s gym blocks, still capped by them', () => {
    docs({}, (c) => {
      c.settings.lifts = 3;
      for (let d = 0; d < 7; d++) if (d !== 1) c.schedule[d] = (c.schedule[d] ?? []).filter((b) => b.kind !== 'gym');
    });
    // One gym block, on Mondays.
    expect(weekStats(WED).liftTarget).toBe(1);
  });
});
