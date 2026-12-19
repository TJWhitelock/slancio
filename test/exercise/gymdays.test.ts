// Set-up rework C5 (19 Dec): one place for gym days. The split's weekdays are the gym days; the planner's gym blocks
// follow them (a dropped day's block moves to the added day, keeping its id, time and length), dated through the
// history, so the days before keep what they had.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { addD, clone } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { chooseSplit, exerciseOf, exerciseOn } from '../../src/shared/model/exerciseplan.ts';
import { defaultGoals } from '../../src/shared/model/goals.ts';
import { applyGymDays, firstSession, inSessionOrder, lengthChoice, shortWord } from '../../src/shared/model/gymdays.ts';
import { versionOn } from '../../src/shared/model/history.ts';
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
  c.goals = defaultGoals();
  return c;
};
const gymDaysOf = (c: Cfg): number[] =>
  [0, 1, 2, 3, 4, 5, 6].filter((d) => (c.schedule[d] ?? []).some((b) => b.kind === 'gym'));
const gymBlock = (c: Cfg, d: number) => (c.schedule[d] ?? []).find((b) => b.kind === 'gym');

describe('applyGymDays', () => {
  it('sets the split’s weekdays in session order and keeps the workouts (and so any swaps)', () => {
    const c0 = ok(chooseSplit(base(), { id: 'ppl3' }, D(0)));
    // A swap the person made: kept, as only the days change.
    c0.workouts.push = { ...(c0.workouts.push as Cfg['workouts'][string]), name: 'Push (mine)' };
    const c = ok(applyGymDays(c0, [3, 5, 1], D(2)));
    expect(exerciseOf(c).plan?.split?.weekdays).toEqual([3, 5, 1]);
    expect(c.workouts).toEqual(c0.workouts);
    expect(c.order).toEqual(c0.order);
    expect(exerciseOf(c).plan?.split?.from).toBe(exerciseOf(c0).plan?.split?.from);
  });
  it('moves a dropped day’s gym block to the added day, keeping its id, time and length', () => {
    const c0 = ok(chooseSplit(base(), { id: 'ppl3' }, D(0)));
    // The starter plan has gym blocks Mon, Wed, Fri and Sat; the split is Mon, Wed, Fri.
    const fri = clone(gymBlock(c0, 5));
    const c = ok(applyGymDays(c0, [1, 3, 4], D(0)));
    expect(gymBlock(c, 5)).toBeUndefined();
    expect(gymBlock(c, 4)).toEqual(fri);
    expect(gymDaysOf(c)).toEqual([1, 3, 4]);
  });
  it('gives a day with no block to move the usual gym time and length, and drops gym blocks on other days', () => {
    const c0 = ok(chooseSplit(base(), { id: 'fb2' }, D(0)));
    const c = ok(applyGymDays(c0, [2, 4], D(0)));
    expect(gymDaysOf(c)).toEqual([2, 4]);
    for (const d of [2, 4]) {
      const b = gymBlock(c, d);
      expect(b?.s).toBe('18:00');
      expect(b?.e).toBe('19:00');
    }
    // In time order: after waking and work, before study and bed.
    expect((c.schedule[2] ?? []).map((b) => b.label)).toEqual(['Wake up', 'Work', 'Gym session', 'Study', 'Go to bed']);
  });
  it('leaves the schedule alone when it has no gym blocks (Your week not set up)', () => {
    const b0 = base();
    for (const d of [0, 1, 2, 3, 4, 5, 6]) b0.schedule[d] = (b0.schedule[d] ?? []).filter((b) => b.kind !== 'gym');
    const c0 = ok(chooseSplit(b0, { id: 'ppl3' }, D(0)));
    const c = ok(applyGymDays(c0, [2, 4, 6], D(0)));
    expect(c.schedule).toEqual(c0.schedule);
    expect(exerciseOf(c).plan?.split?.weekdays).toEqual([2, 4, 6]);
  });
  it('is dated: the days before keep their days and blocks', () => {
    const c0 = ok(chooseSplit(base(), { id: 'ppl3' }, D(0)));
    const c = ok(applyGymDays(c0, [2, 4, 6], D(7)));
    expect(exerciseOn(c, D(1))?.split?.weekdays).toEqual([1, 3, 5]);
    expect(exerciseOn(c, D(8))?.split?.weekdays).toEqual([2, 4, 6]);
    expect(gymDaysOf(versionOn(c, D(1)) as Cfg)).toEqual(gymDaysOf(c0));
  });
  it('refuses the wrong number of days, repeats, and a plan with no split', () => {
    const c0 = ok(chooseSplit(base(), { id: 'ppl3' }, D(0)));
    expect(applyGymDays(c0, [1, 3], D(0))).toEqual({ ok: false, problem: 'Pick 3 different days.' });
    expect(applyGymDays(c0, [1, 1, 3], D(0)).ok).toBe(false);
    expect(applyGymDays(c0, [1, 3, 9], D(0)).ok).toBe(false);
    expect(applyGymDays(base(), [1, 3, 5], D(0))).toEqual({ ok: false, problem: 'Choose a split first.' });
  });
  it('changes nothing (the same plan back) when the days are as they are', () => {
    const c0 = ok(chooseSplit(base(), { id: 'fb2' }, D(0)));
    const synced = ok(applyGymDays(c0, [1, 4], D(0)));
    expect(ok(applyGymDays(synced, [1, 4], D(3)))).toBe(synced);
  });
  it('never touches anything but gym blocks (random days)', () => {
    const c0 = ok(chooseSplit(base(), { id: 'ul4' }, D(0)));
    fc.assert(
      fc.property(fc.shuffledSubarray([0, 1, 2, 3, 4, 5, 6], { minLength: 4, maxLength: 4 }), (picked) => {
        // Review of C5–C7: only an order the floating rotation keeps (a turn of the days, Monday first).
        const days = inSessionOrder(picked, picked);
        if (days.join() !== picked.join()) expect(applyGymDays(c0, picked, D(0)).ok).toBe(false);
        const c = ok(applyGymDays(c0, days, D(0)));
        expect(gymDaysOf(c)).toEqual([...days].sort());
        for (const d of [0, 1, 2, 3, 4, 5, 6])
          expect((c.schedule[d] ?? []).filter((b) => b.kind !== 'gym')).toEqual(
            (c0.schedule[d] ?? []).filter((b) => b.kind !== 'gym'),
          );
        expect(exerciseOf(c).plan?.split?.weekdays).toEqual(days);
      }),
    );
  });
});

describe('session order and the first week', () => {
  it('keeps the cyclic order of the days already there, Monday-first otherwise', () => {
    expect(inSessionOrder([1, 3, 4], [3, 5, 1])).toEqual([3, 4, 1]);
    expect(inSessionOrder([4, 1, 5], [5, 1, 3])).toEqual([5, 1, 4]);
    expect(inSessionOrder([0, 2, 6], [1, 3, 5])).toEqual([2, 6, 0]);
    expect(inSessionOrder([3, 1, 5], [])).toEqual([1, 3, 5]);
  });
  it('starts the first week on the session whose day is today or the next to come', () => {
    // Push Wed, Pull Fri, Legs Mon: on a Monday, Legs (session 2); on a Tuesday, Push; on a Saturday, Legs.
    expect(firstSession([3, 5, 1], 3, 1)).toBe(2);
    expect(firstSession([3, 5, 1], 3, 2)).toBe(0);
    expect(firstSession([3, 5, 1], 3, 6)).toBe(2);
    // Full body 3: two sessions over three days; Friday's is A again.
    expect(firstSession([1, 3, 5], 2, 5)).toBe(0);
    expect(firstSession([1, 3, 5], 2, 3)).toBe(1);
    expect(firstSession([], 2, 3)).toBe(0);
  });
  it('names each workout in a short word', () => {
    expect(
      ['Push A', 'Pull', 'Legs B', 'Full body A', 'Full body', 'Upper A', 'Lower', 'Day 1'].map(shortWord),
    ).toEqual(['Push', 'Pull', 'Legs', 'Full', 'Full', 'Upper', 'Lower', 'Day']);
  });
  it('rounds the average session up to 45, 60, 75 or 90 minutes', () => {
    expect(lengthChoice([30, 40])).toBe(45);
    expect(lengthChoice([50, 55, 60])).toBe(60);
    expect(lengthChoice([61])).toBe(75);
    expect(lengthChoice([80, 120])).toBe(90);
    expect(lengthChoice([])).toBeNull();
  });
});
