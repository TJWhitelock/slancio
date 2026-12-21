// Race plans 6a, C (owner, 21 Dec, Recommended; mockup 3): lifting near the race by distance. Leg lifts at half the
// sets in the last three weeks, left out after the last leg session's day (3, 6 or 9 days out), back the day after the
// race; the plan card says the last leg session's day; Next up says leg lifts are left out; a leg exercise added near
// the race asks Add after the race · Add now, and "after the race" waits until then. Dated: read with the goal as the
// day had it. Made-up data only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cfg } from '../../src/app/lib/docs.ts';
import { raceToAsk } from '../../src/app/lib/exercise.ts';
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
    expect(LEGS_OUT).toEqual({ '5k': 3, '10k': 3, half: 6, marathon: 9 });
  });
  it('eased in the last three weeks, no legs after the last leg day, a hold for two weeks after', () => {
    expect(racePhase(g, '2026-05-03')).toBeNull();
    expect(racePhase(g, '2026-05-04')).toBe('eased');
    expect(racePhase(g, '2026-05-15')).toBe('eased');
    expect(racePhase(g, '2026-05-16')).toBe('noLegs');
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
function near(days: number, later: string[] = []): string {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-05-13T10:00:00'));
  const t = today();
  let legs = '';
  setDocs({}, (c) => {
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

describe('adding a leg exercise near the race', () => {
  it('asks only in the last three weeks', () => {
    near(15);
    expect(raceToAsk()).toBe(addD(today(), 15));
    near(40);
    expect(raceToAsk()).toBeNull();
  });
});
