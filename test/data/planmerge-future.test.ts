// Review of K, should-fix 5: a part of the exercise plan added later, that no group names, is a group of its own, so
// it is never lost in a merge. The cleaning is made to keep a made-up part ("future") for the test.
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../src/shared/model/exercise.ts', async (orig) => {
  const real = await orig<typeof import('../../src/shared/model/exercise.ts')>();
  return {
    ...real,
    cleanExercise: (raw: unknown) => {
      const c = real.cleanExercise(raw);
      const f = (raw as { future?: unknown } | null)?.future;
      return c && f !== undefined ? { ...c, future: f } : c;
    },
  };
});

describe('a part of the exercise plan no group names', () => {
  it('changed on either phone, with another change on the other: kept', async () => {
    const { defaultCfg } = await import('../../src/shared/model/defaults.ts');
    const { mergePlan3, changedGroups } = await import('../../src/shared/model/planmerge.ts');
    const base = { ...defaultCfg(), exercise: { v: 1, future: 1 } },
      mine = { ...base, settings: { ...base.settings, goal: 'here' } },
      theirs = { ...base, exercise: { v: 1, future: 2 } };
    const r = mergePlan3(base, mine, theirs, '2026-12-29');
    expect((r.cfg.exercise as { future?: number }).future).toBe(2);
    expect(r.cfg.settings.goal).toBe('here');
    expect(changedGroups(base, theirs)).toEqual(['other settings']);
    // Changed here, with another change there.
    const r2 = mergePlan3(base, theirs, mine, '2026-12-29');
    expect((r2.cfg.exercise as { future?: number }).future).toBe(2);
  });
});
