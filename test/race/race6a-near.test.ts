// Race plans 6a, C (owner, 21 Dec, Recommended; mockup 3): lifting near the race by distance. Leg lifts at half the
// sets in the last three weeks, left out after the last leg session's day (3, 6 or 9 days out), back the day after the
// race; the plan card says the last leg session's day; Next up says leg lifts are left out; a leg exercise added near
// the race asks Add after the race · Add now, and "after the race" waits until then. Dated: read with the goal as the
// day had it. Made-up data only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { blocksFor, weekStats } from '../../src/app/lib/dated.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import * as A from '../../src/app/lib/actions.ts';
import { raceAsk, raceToAsk } from '../../src/app/lib/exercise.ts';
import { setUi, ui } from '../../src/app/lib/ui.ts';
import { raceAddChoose } from '../../src/app/lib/raceadd.ts';
import { exFor, isLegLift, legsLeftOut } from '../../src/app/lib/plan.ts';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import { addD, today, wkStart } from '../../src/shared/model/dates.ts';
import { chooseSplit, saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { type Goal, LEGS_OUT, lastLegsDay, racePhase, waitsForRace } from '../../src/shared/model/goalplan.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { useDocs as setDocs } from '../fixtures.ts';

const ok = (r: { ok: true; cfg: Cfg } | { ok: false; problem: string }): Cfg => {
  if (!r.ok) throw new Error(r.problem);
  return r.cfg;
};
afterEach(() => {
  vi.useRealTimers();
});

describe('the phases by distance', () => {
  // A marathon on Sunday 24 May 2026.
  const g: Goal = { dist: 'marathon', date: '2026-05-24', days: [2, 4, 6], longDay: 6, from: 120, start: '2026-01-19' };
  it('3, 6 or 9 days out', () => {
    expect(LEGS_OUT).toMatchObject({ '5k': 3, '10k': 3, half: 6, marathon: 9 });
    // Race plans 6b: rides by the event's length, pool swims as the shortest.
    expect(LEGS_OUT).toMatchObject({ ride50: 3, ride100: 6, ride160: 9, swim1500: 3, swim3800: 3 });
  });
  it('eased in the last three weeks, no legs after the last leg day, a hold for two weeks after', () => {
    expect(racePhase(g, '2026-05-03')).toBeNull();
    expect(racePhase(g, '2026-05-04')).toBe('eased');
    expect(racePhase(g, '2026-05-15')).toBe('eased');
    expect(racePhase(g, '2026-05-16')).toBe('noLegs');
    expect(racePhase(g, '2026-05-22')).toBe('noLegs');
    // The day before the race: no lifting at all.
    expect(racePhase(g, '2026-05-23')).toBe('noLift');
    expect(racePhase(g, '2026-05-24')).toBe('noLegs');
    expect(racePhase(g, '2026-05-25')).toBe('afterHold');
    expect(racePhase(g, '2026-06-07')).toBe('afterHold');
    expect(racePhase(g, '2026-06-08')).toBeNull();
    expect(racePhase({ ...g, date: undefined }, '2026-05-20')).toBeNull();
  });
  it('the last leg session: Thursday 14 May with legs on Thursdays (mockup 3)', () => {
    expect(lastLegsDay(g, [4])).toBe('2026-05-14');
    expect(lastLegsDay({ ...g, dist: '5k' }, [4])).toBe('2026-05-21');
    expect(lastLegsDay(g, [])).toBeNull();
  });
  it('an exercise added after the race waits until race day has passed', () => {
    const w = { ...g, later: ['w1:squat'] };
    expect(waitsForRace(w, '2026-05-24', 'w1', 'squat')).toBe(true);
    expect(waitsForRace(w, '2026-05-25', 'w1', 'squat')).toBe(false);
    expect(waitsForRace(w, '2026-05-20', 'w2', 'squat')).toBe(false);
  });
});

/** A person on Push, pull, legs with a marathon `days` from today (today is a Wednesday). */
function near(days: number, later: string[] = [], gym: number[] = [1, 3, 4]): string {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-05-13T10:00:00'));
  const t = today();
  let legs = '';
  setDocs({}, (c) => {
    // The plan started with the split (first-week fix, 31 Dec: no session shows before the plan's start).
    c.settings.start = addD(t, -60);
    // The planner's gym blocks on `gym` (the split's days by default).
    for (const d of [0, 1, 2, 3, 4, 5, 6]) {
      c.schedule[d] = (c.schedule[d] ?? []).filter((b) => b.kind !== 'gym');
      if (gym.includes(d))
        c.schedule[d] = [...(c.schedule[d] ?? []), { id: `g${d}`, s: '18:00', e: '19:00', label: 'Gym', kind: 'gym' }];
    }
    let x = ok(chooseSplit(c, { id: 'ppl3', weekdays: [1, 3, 4], level: 'some' }, addD(t, -60)));
    const g: Goal = {
      dist: 'marathon',
      date: addD(t, days),
      days: [2, 5, 6],
      longDay: 6,
      from: 120,
      start: wkStart(addD(t, -60)),
      ...(later.length ? { later } : {}),
    };
    x = ok(saveCardio(x, { ...defaultCardio(t), own: true, goal: g }, addD(t, -60)));
    Object.assign(c, x);
    legs = Object.keys(x.workouts).find((k) => x.workouts[k]?.items.some((e) => isLegLift(e.id))) ?? '';
  });
  return legs;
}

describe('leg lifts near the race', () => {
  it('half the sets in the eased weeks', () => {
    const legs = near(15),
      all = cfg().workouts[legs]?.items ?? [],
      got = exFor(legs, today());
    expect(got.length).toBe(all.length);
    expect(legsLeftOut(legs, today())).toBe(false);
  });
  it('left out after the last leg day, with the line on Next up', () => {
    const legs = near(5),
      got = exFor(legs, today());
    expect(got.some((e) => isLegLift(e.id))).toBe(false);
    expect(legsLeftOut(legs, today())).toBe(true);
  });
  it('a leg exercise added after the race is left out until then', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-05-13T10:00:00'));
    const legs0 = near(30),
      first = cfg().workouts[legs0]?.items.find((e) => isLegLift(e.id))?.id ?? '';
    const legs = near(30, [`${legs0}:${first}`]);
    expect(exFor(legs, today()).some((e) => e.id === first)).toBe(false);
  });
});

describe('the day before the race: no gym session', () => {
  it('its gym block is left off (upper body too), the days round it keep theirs, and the week counts one fewer', () => {
    // Race on Thursday 14 May: Wednesday is the day before.
    near(1);
    const gymOn = (d: string) => blocksFor(d).base.some((b) => b.kind === 'gym');
    expect(gymOn(today())).toBe(false);
    expect(gymOn(addD(today(), -2))).toBe(true);
    expect(gymOn(addD(today(), 1))).toBe(true);
    expect(weekStats(today()).liftTarget).toBe(2);
    // Read with the goal as the day had it: the same Wednesday with the race further off keeps its session.
    near(10);
    expect(gymOn(today())).toBe(true);
  });
  it('the one-session floor never puts a session on that day', () => {
    near(1, [], [3]);
    expect(blocksFor(today()).base.some((b) => b.kind === 'gym')).toBe(false);
    expect(weekStats(today()).liftTarget).toBe(0);
  });
});

describe('adding a leg exercise near the race', () => {
  it('Settings › Workouts asks as the own-split editor does, through the same rule and sheet', () => {
    const legs = near(15);
    setUi({ editingWorkout: legs });
    const i = A.addExercise(),
      id = cfg().workouts[legs]?.items[i]?.id ?? '',
      edit = { n: 'Back squat', sets: 3, lo: 8, hi: 12, w: null, step: 2.5, blk: '', cue: '' };
    // The same rule: a library leg lift, or one named as one; an edit that keeps a leg lift asks nothing.
    expect(raceAsk({ id: 'squat' })).toBe(addD(today(), 15));
    expect(raceAsk({ id, n: 'Back squat' }, { id, n: 'New exercise' })).toBe(addD(today(), 15));
    expect(raceAsk({ id, n: 'Back squat' }, { id, n: 'back squat' })).toBeNull();
    expect(raceAsk({ id, n: 'Lat pulldown' }, { id, n: 'New exercise' })).toBeNull();
    A.saveExerciseOrAsk(i, edit);
    expect(ui.sheet).toEqual({ k: 'raceAdd', workout: legs, i, edit });
    // Add after the race: saved as typed, and left out until the day after the race.
    expect(raceAddChoose({ k: 'raceAdd', workout: legs, i, edit }, true)).toBe(true);
    expect(cfg().workouts[legs]?.items[i]?.n).toBe('Back squat');
    expect(exFor(legs, today()).some((e) => e.id === id)).toBe(false);
    // Away from a race, Save saves.
    near(40);
    setUi({ editingWorkout: legs, sheet: null });
    const j = A.addExercise();
    A.saveExerciseOrAsk(j, edit);
    expect(ui.sheet).toBeNull();
    expect(cfg().workouts[legs]?.items[j]?.n).toBe('Back squat');
  });
  it('asks only in the last three weeks', () => {
    near(15);
    expect(raceToAsk()).toBe(addD(today(), 15));
    near(40);
    expect(raceToAsk()).toBeNull();
  });
});
