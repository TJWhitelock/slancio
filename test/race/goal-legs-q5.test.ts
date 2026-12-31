// Q5 for your own week and a goal plan's week (G5 follow-up): an any-day key session (hard or long) never goes on a
// legs day while another day its rules allow exists (research §2.8.6: a leg session and a hard run or ride should not
// share a day). Where a legs day is the only one, it is an easy session, said in a short note; one with no day left
// that week is said too, never dropped quietly. The goal's own runs stay on the goal's days (their legs cards are
// goalLegsCards'). Made-up data only.
import { describe, expect, it } from 'vitest';
import * as F from '../../src/app/lib/flow.ts';
import {
  type CardioPlan,
  type CardioSession,
  defaultCardio,
  isKey,
  type LegsDay,
  weekPlan,
} from '../../src/shared/model/cardio.ts';
import { addD } from '../../src/shared/model/dates.ts';
import type { Goal } from '../../src/shared/model/goalplan.ts';
import { MON } from '../fixtures.ts';
import { both, freshEach } from '../setupd/helpers.ts';

freshEach();

const own = (fixed: CardioSession[], o: Partial<CardioPlan> = {}): CardioPlan => ({
  ...defaultCardio(MON),
  own: true,
  fixed,
  perWeek: fixed.length,
  ...o,
});
const TEMPO_RIDE: CardioSession = { id: 'c2', day: 2, act: 'cycle', type: 'tempo', mins: 40, any: true };
// Full body on Monday, Wednesday and Friday: with the legs switches on, every other day is next to legs.
const LEGS: LegsDay[] = [{ day: 1 }, { day: 3 }, { day: 5 }];
const onLegs = (w: ReturnType<typeof weekPlan>) =>
  w.sessions.filter((s) => isKey(s) && LEGS.some((l) => l.day === s.day));

describe('your own week: an any-day key session and legs', () => {
  it('only legs days left: an easy ride, said, never the tempo on a legs day', () => {
    const w = weekPlan({ plan: own([TEMPO_RIDE]), date: MON, legs: LEGS }),
      ride = w.sessions.find((s) => s.id === 'c2');
    expect(ride?.type).toBe('easy');
    expect(onLegs(w)).toEqual([]);
    // Easy on Tuesday, its usual day; the tempo would have shared Wednesday's legs.
    expect(w.legsEasy).toEqual([{ day: 2, act: 'cycle', was: 'tempo', legs: 3 }]);
  });
  it('a day its rules allow: the tempo stays, nothing said', () => {
    const w = weekPlan({ plan: own([TEMPO_RIDE]), date: MON, legs: [{ day: 3 }] });
    expect(w.sessions.find((s) => s.id === 'c2')?.type).toBe('tempo');
    expect(w.sessions.find((s) => s.id === 'c2')?.day).not.toBe(3);
    expect(w.legsEasy).toBeUndefined();
  });
  it('a long one too: an easy session, said as “not a long one”', () => {
    const p = own([{ id: 'c3', day: 6, act: 'run', type: 'long', mins: 70, any: true }]),
      w = weekPlan({ plan: p, date: MON, legs: [{ day: 0 }, { day: 2 }, { day: 4 }, { day: 6 }] });
    expect(w.sessions.find((s) => s.id === 'c3')?.type).toBe('easy');
    expect(w.legsEasy?.[0]).toMatchObject({ act: 'run', was: 'long' });
  });
  it('every day taken: the session is left out and said, not dropped quietly', () => {
    // Six set days and Sunday closed (the week before a change).
    const set = [1, 2, 3, 4, 5, 6].map(
      (day): CardioSession => ({ id: `s${day}x`, day, act: 'swim', type: 'easy', mins: 30 }),
    );
    const w = weekPlan({ plan: own([...set, { ...TEMPO_RIDE, id: 'c9' }]), date: MON, closed: [0] });
    expect(w.sessions.some((s) => s.id === 'c9')).toBe(false);
    expect(w.unplaced).toEqual([{ id: 'c9', act: 'cycle', type: 'tempo' }]);
  });
});

describe('a goal plan’s week: your other sessions round the runs and legs', () => {
  const HALF: Goal = { dist: 'half', date: addD(MON, 7 * 14 + 6), days: [2, 4, 6], longDay: 6, from: 60, start: MON };
  it('a hard ride with only legs days left is an easy one, said; the goal’s runs keep their days', () => {
    const p = own([TEMPO_RIDE], { goal: HALF }),
      w = weekPlan({ plan: p, date: MON, legs: LEGS }),
      ride = w.sessions.find((s) => s.id === 'c2');
    expect(ride).toBeDefined();
    expect(ride?.type).toBe('easy');
    expect(w.legsEasy).toEqual([expect.objectContaining({ act: 'cycle', was: 'tempo' })]);
    expect(w.sessions.filter((s) => s.act === 'run').map((s) => s.day)).toEqual([2, 4, 6]);
    expect(onLegs(w).filter((s) => s.act !== 'run')).toEqual([]);
  });
});

describe('Your week says it', () => {
  it('“Easy ride, not tempo: legs on Monday.” for a set session made easy', () => {
    const d = both({
        liftAvail: [1, 3, 5],
        cardioAvail: [],
        cardio: 'yes',
        cardioActs: [],
        cardioPerAct: {},
        cardioPer: null,
        cardioSet: 'yes',
        cardioList: [TEMPO_RIDE],
      }),
      w = F.previewWeek(d, '2026-12-28');
    expect(w.notes.find((n) => n.startsWith('Easy ride'))).toMatch(
      /^Easy ride, not tempo: legs on (Monday|Wednesday|Friday)\.$/,
    );
  });
});
