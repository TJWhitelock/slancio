// Phase L4: eating and classes follow training's dates (owner's decision, 9 Dec): when training has a dated goal, the
// diet and the classes have that goal's dates too. Classes follow by default; eating when chosen. Switching applies
// from today, so days gone by keep what they had, and it survives storing and syncing.
import { describe, expect, it } from 'vitest';
import { addD } from '../../src/shared/model/dates.ts';
import {
  type GoalChange,
  type Goals,
  cleanGoals,
  defaultGoals,
  followLabel,
  followedGoal,
  follows,
  mergeGoals,
  setDated,
  setFollow,
  setOngoing,
} from '../../src/shared/model/goals.ts';

const MON = '2026-11-16';
const D = (n: number): string => addD(MON, n);
const ok = (r: GoalChange): Goals => {
  if (!r.ok) throw new Error(r.problem);
  return r.goals;
};
/** Training dated for 12 weeks from MON, set on MON. */
const dated = (): Goals => ok(setDated(defaultGoals(), 'training', { start: MON, end: D(83) }, MON));

describe('following training’s dates', () => {
  it('classes follow by default; eating only when chosen', () => {
    const g = dated();
    expect(follows(g, 'classes', D(9))).toBe(true);
    expect(follows(g, 'eating', D(9))).toBe(false);
    expect(followedGoal(g, 'classes', D(9))).toMatchObject({ start: MON, end: D(83) });
    expect(followedGoal(g, 'eating', D(9))).toBeNull();
    expect(followLabel(g, 'classes', D(9))).toBe('Week 2 of 12');
  });
  it('eating follows from the day it is switched on; the days before stay ongoing', () => {
    const g = ok(setFollow(dated(), 'eating', true, D(9)));
    expect(followLabel(g, 'eating', D(9))).toBe('Week 2 of 12');
    expect(followLabel(g, 'eating', D(8))).toBeNull();
  });
  it('switching off keeps the days it followed', () => {
    const on = ok(setFollow(dated(), 'eating', true, D(2))),
      off = ok(setFollow(on, 'eating', false, D(20)));
    expect(followLabel(off, 'eating', D(10))).toBe('Week 2 of 12');
    expect(followLabel(off, 'eating', D(20))).toBeNull();
    const classesOff = ok(setFollow(dated(), 'classes', false, D(20)));
    expect(followLabel(classesOff, 'classes', D(19))).toBe('Week 3 of 12');
    expect(followLabel(classesOff, 'classes', D(20))).toBeNull();
  });
  it('training ongoing: nothing to follow; a later dated goal is followed from the day it is set', () => {
    const g = ok(setFollow(defaultGoals(), 'eating', true, MON));
    expect(followedGoal(g, 'eating', D(5))).toBeNull();
    const later = ok(setDated(g, 'training', { start: D(14), end: D(41) }, D(10)));
    expect(followedGoal(later, 'eating', D(9))).toBeNull();
    expect(followedGoal(later, 'eating', D(10))).toMatchObject({ start: D(14), end: D(41) });
    // Training made ongoing again later: the days it was dated keep following it.
    const stopped = ok(setOngoing(later, 'training', D(20)));
    expect(followedGoal(stopped, 'eating', D(15))).toMatchObject({ start: D(14) });
    expect(followedGoal(stopped, 'eating', D(20))).toBeNull();
  });
  it('switching twice on one day leaves one run, and switching back to the default leaves none', () => {
    const a = ok(setFollow(ok(setFollow(dated(), 'eating', true, D(9))), 'eating', false, D(9)));
    expect(a.follow).toBeUndefined();
    const b = ok(setFollow(dated(), 'classes', true, D(9)));
    expect(b.follow).toBeUndefined();
  });
  it('gives an undo, and never changes what it was given', () => {
    const g = dated(),
      before = structuredClone(g),
      r = setFollow(g, 'eating', true, D(9));
    expect(g).toEqual(before);
    expect(r).toMatchObject({ ok: true, undo: before });
    expect(setFollow(g, 'eating', true, D(9), false)).toMatchObject({ undo: null });
  });
});

describe('storing and syncing', () => {
  it('is kept when stored, and junk runs are dropped', () => {
    const g = ok(setFollow(ok(setFollow(dated(), 'eating', true, D(2))), 'classes', false, D(5)));
    expect(cleanGoals(JSON.parse(JSON.stringify(g)))).toEqual(g);
    const junk = cleanGoals({
      ...defaultGoals(),
      follow: {
        eating: [
          [D(5), 1],
          [D(3), 0],
          ['soon', 1],
          [D(9), 2],
          [D(9), 0],
        ],
        classes: 'x',
        other: [[D(1), 1]],
      },
    }) as Goals;
    expect(junk.follow).toEqual({
      eating: [
        [D(5), 1],
        [D(9), 0],
      ],
    });
  });
  it('the other device’s runs are kept for the days gone by; this phone’s choice applies from today', () => {
    const theirs = ok(setFollow(dated(), 'eating', true, D(2))),
      mine = dated(),
      out = mergeGoals(mine, theirs, D(9));
    expect(follows(out, 'eating', D(5))).toBe(true);
    expect(follows(out, 'eating', D(9))).toBe(false);
    const both = mergeGoals(ok(setFollow(dated(), 'eating', true, D(3))), theirs, D(9));
    expect(both.follow).toEqual({ eating: [[D(2), 1]] });
  });
});
