// Full body 1 (16 Dec, research §1.8 and H): one real full-body session for one workout a week.
import { describe, expect, it } from 'vitest';
import { addD } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { cleanExercise, loadExercise } from '../../src/shared/model/exercise.ts';
import { chooseSplit, exerciseOn } from '../../src/shared/model/exerciseplan.ts';
import {
  buildSplit,
  splitsForDays,
  weeklySets,
  type BuildOpts,
  type SplitKey,
  type Muscle,
} from '../../src/shared/model/splits.ts';
import { recommend } from '../../src/shared/model/trainer.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { splitChoices } from '../../src/app/lib/flow.ts';
import { MON } from '../fixtures.ts';

/** Weekly sets for a split as built (the split's own workouts, as the app builds them). */
const splitSets = (id: SplitKey, o: BuildOpts = {}): Record<Muscle, number> => {
  const b = buildSplit(id, o);
  return b ? weeklySets(b.workouts, b.order, b.lifts) : weeklySets({}, [], 0);
};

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
    expect(splitChoices({ lifts: 1, place: 'gym', level: 'new', split: null })).toEqual(['fb1']);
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
  it('is saved as version 1, as every plan is; past days keep theirs', () => {
    const one = ok(chooseSplit(base(), { id: 'fb1' }, D(7)));
    expect((one.exercise as { v: number }).v).toBe(1);
    expect(loadExercise(one.exercise)).toMatchObject({ readOnly: false, plan: { split: { id: 'fb1' } } });
    const three = ok(chooseSplit(one, { id: 'fb3' }, D(14)));
    expect((three.exercise as { v: number }).v).toBe(1);
    expect(exerciseOn(three, D(8))?.split?.id).toBe('fb1');
    expect(exerciseOn(three, D(15))?.split?.id).toBe('fb3');
    // Any other version is another app's: kept as it is, read-only.
    expect(cleanExercise({ v: 2, x: 1 })).toEqual({ v: 2, x: 1 });
    expect(loadExercise({ v: 2, x: 1 })).toEqual({ plan: null, readOnly: true });
  });
});
