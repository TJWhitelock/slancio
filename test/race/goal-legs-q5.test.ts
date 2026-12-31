// Your own week and a goal plan's other sessions (G5 follow-up, coordinator's re-check): Q5 is for planned sessions
// only. An any-day key session is the person's own: it is never made easy, and on a legs day it keeps its legs line
// ("keep 3 hours from legs"). One with no day left in a whole week (every day taken) is said, never dropped quietly.
// Made-up data only.
import { describe, expect, it } from 'vitest';
import * as F from '../../src/app/lib/flow.ts';
import {
  type CardioPlan,
  type CardioSession,
  defaultCardio,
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
/** Six set days, so only `free` is left for an any-day session. */
const fill = (free: number): CardioSession[] =>
  [0, 1, 2, 3, 4, 5, 6]
    .filter((d) => d !== free)
    .map((day): CardioSession => ({ id: `s${day}x`, day, act: 'swim', type: 'easy', mins: 30 }));

describe('your own week: the person’s own key session is never changed', () => {
  it('only legs days left: still the tempo, on a legs day with its legs line, nothing said as eased', () => {
    const w = weekPlan({ plan: own([TEMPO_RIDE]), date: MON, legs: LEGS }),
      ride = w.sessions.find((s) => s.id === 'c2');
    expect(ride?.type).toBe('tempo');
    expect(LEGS.map((l) => l.day)).toContain(ride?.day);
    expect(ride?.sameDayLegs).toBe(true);
    expect(w.legsEasy).toBeUndefined();
    expect(w.unplaced).toBeUndefined();
  });
});

describe('an any-day session with no day left is said, never dropped quietly', () => {
  it('every day of the week taken (six set days and a match): left out, and recorded', () => {
    const match = { id: 'e1', act: 'other' as const, name: 'Match', type: 'tempo' as const, days: [0] },
      free = weekPlan({ plan: own([...fill(0), { ...TEMPO_RIDE, id: 'c9' }]), date: MON });
    // Sunday free: placed there, nothing to say.
    expect(free.sessions.find((s) => s.id === 'c9')?.day).toBe(0);
    expect(free.unplaced).toBeUndefined();
    const w = weekPlan({ plan: own([...fill(0), { ...TEMPO_RIDE, id: 'c9' }], { extra: [match] }), date: MON });
    expect(w.sessions.some((s) => s.id === 'c9')).toBe(false);
    expect(w.unplaced).toEqual([{ id: 'c9', act: 'cycle', type: 'tempo' }]);
  });
  it('a goal plan’s week with every day taken by its runs and your sessions: your session left out, said', () => {
    const HALF: Goal = { dist: 'half', date: addD(MON, 7 * 14 + 6), days: [2, 4, 6], longDay: 6, from: 60, start: MON },
      mine = [0, 1, 3, 5].map((day): CardioSession => ({ id: `s${day}x`, day, act: 'swim', type: 'easy', mins: 30 })),
      w = weekPlan({ plan: own([...mine, TEMPO_RIDE], { goal: HALF }), date: MON });
    expect(w.sessions.some((s) => s.id === 'c2')).toBe(false);
    expect(w.unplaced).toEqual([{ id: 'c2', act: 'cycle', type: 'tempo' }]);
  });
  it('a week changed part-way (a closed day): nothing said, the session may be in the days before', () => {
    const w = weekPlan({ plan: own([...fill(0), { ...TEMPO_RIDE, id: 'c9' }]), date: MON, closed: [0] });
    expect(w.sessions.some((s) => s.id === 'c9')).toBe(false);
    expect(w.unplaced).toBeUndefined();
  });
});

describe('Your week says it', () => {
  it('“Spin class left out: no day free.” for a set session with no day left (six set days and a match)', () => {
    const sets = [1, 2, 3, 4, 5, 6].map(
        (day): CardioSession => ({ id: `s${day}x`, day, act: 'swim', type: 'easy', mins: 30 }),
      ),
      d = both({
        gym: false,
        lifts: null,
        liftAvail: [],
        cardioAvail: [],
        cardio: 'yes',
        cardioActs: [],
        cardioPerAct: {},
        cardioPer: null,
        cardioSet: 'yes',
        cardioList: [...sets, { id: 'c9', day: 2, act: 'class', type: 'easy', cls: 'spin', any: true }],
        cardioExtra: [{ id: 'e1', act: 'other', name: 'Match', type: 'tempo', days: [0] }],
      });
    expect(F.previewWeek(d, '2026-12-28').notes).toContain('Spin class left out: no day free.');
  });
});
