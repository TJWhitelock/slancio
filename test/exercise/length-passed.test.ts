// "Each workout lasts about" reaches every build that reads the split's workouts (Your week, D7; the review's nit):
// the legs days of a saved plan (legsOfPlan) and of set-up's draft (fillExercise) are worked out from the workouts as
// built for that length. Made-up data only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const seen: { length?: number }[] = [];
vi.mock('../../src/shared/model/splits.ts', async (orig) => {
  const m = await orig<typeof import('../../src/shared/model/splits.ts')>();
  return {
    ...m,
    buildSplit: (k: Parameters<typeof m.buildSplit>[0], o: Parameters<typeof m.buildSplit>[1]) => {
      seen.push({ ...(o?.length ? { length: o.length } : {}) });
      return m.buildSplit(k, o);
    },
  };
});

const { legsOfPlan } = await import('../../src/shared/model/exerciseplan.ts');
const F = await import('../../src/app/lib/flow.ts');
const { useDocs } = await import('../fixtures.ts');

beforeEach(() => {
  seen.length = 0;
  vi.stubGlobal('localStorage', {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {},
    clear: () => {},
    key: () => null,
    length: 0,
  });
  useDocs();
  F._resetFlowForTest();
});
afterEach(() => vi.unstubAllGlobals());

describe('the length reaches the legs days', () => {
  it('legsOfPlan builds the split for its length', () => {
    legsOfPlan({
      v: 1,
      split: {
        id: 'fb3',
        aim: 'general',
        level: 'some',
        place: 'gym',
        weekdays: [1, 3, 5],
        from: '2026-12-28',
        cadence: '4+1',
        length: 30,
      },
    } as never);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((x) => x.length === 30)).toBe(true);
  });
  it('set-up’s draft places legs from the workouts built for the length asked', () => {
    seen.length = 0;
    F.fillExercise({
      ...F.exDraft(),
      gym: true,
      place: 'gym',
      level: 'some',
      aim: 'general',
      liftMins: 30,
      lifts: 3,
      liftAvail: [0, 1, 2, 3, 4, 5, 6],
      cardioAvail: [0, 1, 2, 3, 4, 5, 6],
    });
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.filter((x) => x.length !== 30)).toEqual([]);
  });
});
