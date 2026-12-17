// Full body 1 (16 Dec, research §1.8 and H): one real full-body session for one workout a week, saved as exercise-plan
// version 2 so an older app keeps it read-only rather than dropping a split it doesn't know (Fable's review).
import { describe, expect, it } from 'vitest';
import { addD } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { cleanExercise, loadExercise, planVersion } from '../../src/shared/model/exercise.ts';
import { chooseSplit, exerciseOn } from '../../src/shared/model/exerciseplan.ts';
import { buildSplit, splitsForDays, splitSets } from '../../src/shared/model/splits.ts';
import { recommend } from '../../src/shared/model/trainer.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { splitChoices } from '../../src/app/lib/flow.ts';
import { MON } from '../fixtures.ts';

const D = (n: number): string => addD(MON, n);
const ok = (r: { ok: true; cfg: Cfg } | { ok: false; problem: string }): Cfg => {
  if (!r.ok) throw new Error(r.problem);
  return r.cfg;
};
const base = (): Cfg => {
  const c = defaultCfg();
  c.settings.start = MON;
  return c;
};

describe('Full body 1', () => {
  it('is what one workout a week gets, everywhere: set-up, the trainer and the split for the days', () => {
    expect(splitsForDays(1)).toEqual(['fb1']);
    expect(recommend({ days: 1, length: 45, level: 'some', aim: 'general', place: 'gym', avoid: [] }).pick).toBe('fb1');
    expect(splitChoices({ lifts: 1, place: 'gym', level: 'new', split: null, steps: null, stepGoal: null })).toEqual([
      'fb1',
    ]);
  });
  it('is one real session: a squat, a hinge, a press, a pull and a row; 15–18 sets, fewer for new lifters', () => {
    const b = buildSplit('fb1'),
      w = b?.workouts[b.order[0] ?? ''];
    const ids = (w?.items ?? []).map((e) => e.id);
    for (const id of ['squat', 'rdl', 'bench', 'latpull', 'seatedrow']) expect(ids).toContain(id);
    const sets = (w?.items ?? []).reduce((n, e) => n + e.sets, 0);
    expect(sets).toBeGreaterThanOrEqual(15);
    expect(sets).toBeLessThanOrEqual(20);
    expect(b?.lifts).toBe(1);
    const fresh = splitSets('fb1', { level: 'new' });
    expect(Math.max(...Object.values(fresh))).toBeLessThanOrEqual(10);
  });
  it('is saved as version 2, and back to version 1 for a split an older app knows; past days keep theirs', () => {
    const one = ok(chooseSplit(base(), { id: 'fb1' }, D(7)));
    expect((one.exercise as { v: number }).v).toBe(2);
    expect(loadExercise(one.exercise)).toMatchObject({ readOnly: false, plan: { split: { id: 'fb1' } } });
    const three = ok(chooseSplit(one, { id: 'fb3' }, D(14)));
    expect((three.exercise as { v: number }).v).toBe(1);
    expect(exerciseOn(three, D(8))?.split?.id).toBe('fb1');
    expect(exerciseOn(three, D(15))?.split?.id).toBe('fb3');
    expect(planVersion({})).toBe(1);
    // Version 3 is still another app's: kept as it is.
    expect(cleanExercise({ v: 3, x: 1 })).toEqual({ v: 3, x: 1 });
  });
});
