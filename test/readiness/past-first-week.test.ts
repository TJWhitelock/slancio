// Readiness review fixes (23 Dec): the first-week rule (B1) and the no-Your-week rule apply from the release week
// (GYM_PLAN_FROM) on; a week before it is counted exactly as it was. Made-up data only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GYM_PLAN_FROM, weekPlan, weekStats } from '../../src/app/lib/dated.ts';
import { setNumSetting } from '../../src/app/lib/changes/plan.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { useDocs } from '../fixtures.ts';

const docs = useDocs,
  MON = '2026-12-07',
  WED = '2026-12-09';
const at = (d: string): void => {
  vi.setSystemTime(new Date(`${d}T12:00:00`));
};
beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }));
afterEach(() => vi.useRealTimers());

describe('a first week before the release week', () => {
  it('a plan started Mon 7 Dec, workouts set 0 to 3 on Wed 9 Dec, read on 23 Dec: that week keeps no Lifts target', () => {
    at(WED);
    docs({}, (c) => {
      c.settings.start = MON;
      c.settings.lifts = 0;
    });
    setNumSetting('lifts', '3');
    expect(cfg().settings.lifts).toBe(3);
    at('2026-12-23');
    expect(GYM_PLAN_FROM > MON).toBe(true);
    expect(weekPlan(MON).settings.lifts).toBe(0);
    expect(weekStats(MON).liftTarget).toBe(0);
    // The week after takes the 3, as it always did.
    expect(weekStats('2026-12-14').liftTarget).toBe(3);
  });
});

describe('the release week (GYM_PLAN_FROM)', () => {
  it('is a Monday, and a plan without Your week keeps the week before it exactly as counted', () => {
    expect(new Date(`${GYM_PLAN_FROM}T12:00:00`).getDay()).toBe(1);
    at('2026-12-23');
    docs({}, (c) => {
      c.settings.start = '2026-11-30';
      c.settings.lifts = 3;
      for (let d = 0; d < 7; d++) c.schedule[d] = (c.schedule[d] ?? []).filter((b) => b.kind !== 'gym');
    });
    const before = '2026-12-14';
    expect(before < GYM_PLAN_FROM).toBe(true);
    expect(weekStats(before).liftTarget).toBe(0);
    expect(weekStats(before).classTarget).toBe(0);
    expect(weekStats(GYM_PLAN_FROM).liftTarget).toBe(3);
  });
});
