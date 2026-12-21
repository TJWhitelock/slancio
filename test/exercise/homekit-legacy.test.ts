// A home plan built before the kit was asked (home-kit plan, owner's answer 9): read as dumbbells and a bench, and built
// exactly as it always was. The snapshot was written by the code before the home kit, so any change shows here.
import { describe, expect, it } from 'vitest';
import { buildSplit, SPLIT_KEYS } from '../../src/shared/model/splits.ts';

describe('a home plan from before the kit', () => {
  it('builds every split, aim and level exactly as before', () => {
    const out: Record<string, unknown> = {};
    for (const k of SPLIT_KEYS)
      for (const aim of ['strength', 'muscle', 'general', 'run'] as const)
        for (const level of ['new', 'back', 'some', 'experienced'] as const) {
          const b = buildSplit(k, { aim, level, place: 'home' });
          out[`${k}/${aim}/${level}`] = b?.order.map((key) => {
            const w = b.workouts[key];
            return [w?.mins, ...(w?.items ?? []).map((e) => `${e.id} ${e.sets}x${e.lo}-${e.hi} r${e.rest}`)];
          });
        }
    expect(out).toMatchSnapshot();
  });
});
