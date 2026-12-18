// "Extra glute work" was removed on 18 Dec (owner: "if we have to ask an ad hoc question, the proper routines have
// failed"; the Glute focus programmes stay). A plan or answers saved with it read without it, the version follows the
// split alone, and a plan's stored workouts keep their sets (plans keep their own copies; nothing changes silently).
import { describe, expect, it } from 'vitest';
import { addD } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { cleanExercise } from '../../src/shared/model/exercise.ts';
import { chooseSplit } from '../../src/shared/model/exerciseplan.ts';
import { mergePlan } from '../../src/shared/model/merge.ts';
import { fromSplit } from '../../src/shared/model/ownsplit.ts';
import { cleanAnswers } from '../../src/shared/model/trainer.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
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

describe('Extra glute work removed (18 Dec)', () => {
  it('a stored plan with it reads without it, as version 1 for a split every app knows', () => {
    const split = { id: 'fb3', aim: 'general', level: 'some', place: 'gym', weekdays: [1, 3, 5], from: MON };
    const read = cleanExercise({ v: 2, split: { ...split, glutes: true } }) as { v: number; split: object };
    expect(read.v).toBe(1);
    expect('glutes' in read.split).toBe(false);
    // A split added later is still version 2.
    expect(cleanExercise({ v: 2, split: { ...split, id: 'fb1', weekdays: [3], glutes: true } })).toMatchObject({
      v: 2,
    });
  });
  it('answers saved with it read without it', () => {
    expect('glutes' in cleanAnswers({ days: 3, glutes: true })).toBe(false);
  });
  it('a plan saved with it keeps its workouts as they are until the person changes the split', () => {
    const c = ok(chooseSplit(base(), { id: 'fb3' }, D(7)));
    const extra = structuredClone(c);
    const w = Object.values(extra.workouts)[0];
    if (!w) throw new Error('no workout');
    w.items.push({ ...(w.items[0] as (typeof w.items)[number]), id: 'hipthrust', n: 'Hip thrust' });
    (extra.exercise as { split: Record<string, unknown> }).split.glutes = true;
    const read = cleanExercise(extra.exercise) as { split: object };
    expect('glutes' in read.split).toBe(false);
    expect(Object.values(extra.workouts).some((x) => x.items.some((e) => e.id === 'hipthrust'))).toBe(true);
  });
});

describe('splits review r1 (16 Dec)', () => {
  it('a version-2 plan on the other device is merged like any other, never taking over this phone’s', () => {
    const mine = ok(chooseSplit(base(), { id: 'ulfb3' }, D(7))),
      theirs = ok(chooseSplit(base(), { id: 'fb1' }, D(7)));
    expect(mine.exercise).toMatchObject({ v: 2 });
    expect(theirs.exercise).toMatchObject({ v: 2 });
    // This phone's plan stands from today, whichever side holds version 2.
    expect(mergePlan(mine, theirs, D(9)).exercise).toMatchObject({ v: 2, split: { id: 'ulfb3' } });
    const old = ok(chooseSplit(base(), { id: 'ppl3' }, D(7)));
    expect(mergePlan(old, theirs, D(9)).exercise).toMatchObject({ v: 1, split: { id: 'ppl3' } });
    // A version this app can't read still comes over untouched.
    const newer = base();
    (newer as { exercise?: unknown }).exercise = { v: 3, x: 1 };
    expect(mergePlan(mine, newer, D(9)).exercise).toEqual({ v: 3, x: 1 });
  });
  it('Your own built from a split added later is version 2, so an older app can’t turn its base into Full body 3', () => {
    for (const b of ['fb1', 'ulfb3'] as const) {
      const c = ok(chooseSplit(base(), { id: 'own', own: fromSplit(b) }, D(7)));
      expect(c.exercise, b).toMatchObject({ v: 2, own: { base: b } });
      expect(cleanExercise(c.exercise), b).toMatchObject({ v: 2, own: { base: b } });
    }
    const fb3 = ok(chooseSplit(base(), { id: 'own', own: fromSplit('fb3') }, D(7)));
    expect(fb3.exercise).toMatchObject({ v: 1 });
  });
});
