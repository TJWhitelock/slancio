// Tom's 19 Dec rule made a soft note (cardio goal build, 1 Jan, decision 12): "No hard session the day before legs"
// counts hard sessions only. A long session the day before legs is the research's soft note (exercise.md rows 35 and
// 38), as it already was with the switch off. Legs on or the day before any key session still breaks the base rule.
// Made-up people only.
import { describe, expect, it } from 'vitest';
import { judge, placeGym, placeInDays } from '../../src/shared/model/gymdays.ts';
import { placeFirstWeekWhy } from '../../src/shared/model/firstweek.ts';
import {
  type CardioPlan,
  type CardioSession,
  clashes,
  defaultCardio,
  weekPlan,
} from '../../src/shared/model/cardio.ts';
import { DN, dow } from '../../src/shared/model/dates.ts';

const FB = [true, true, true],
  LONG_SAT = { day: 6, long: true, name: 'long run' },
  HARD_SAT = { day: 6, long: false, name: 'intervals' };

describe('judge: the switch counts hard sessions only', () => {
  it('legs on Sunday after Saturday’s long run: a soft note, not a clash, with the switch on', () => {
    const j = judge(FB, [2, 4, 0], [LONG_SAT], true);
    expect(j.hard).toBe(false);
    expect(j.soft).toEqual([0]);
  });
  it('legs on Sunday after Saturday’s intervals: still a clash with the switch on', () => {
    expect(judge(FB, [2, 4, 0], [HARD_SAT], true).hard).toBe(true);
  });
  it('legs the day before a long run still breaks the base rule', () => {
    expect(judge(FB, [1, 3, 5], [LONG_SAT], true).hard).toBe(true);
  });
});

describe('Tom’s week: full body 3, long run on Saturday, every day free, the switch on', () => {
  const spare = { days: [0, 1, 2, 3, 4, 5, 6], need: 2 };
  it('Tuesday, Thursday and Sunday', () => {
    expect(placeInDays(FB, [0, 1, 2, 3, 4, 5, 6], [1, 3, 5], [LONG_SAT], true, spare)).toEqual([2, 4, 0]);
  });
  it('placeGym on days not chosen keeps the soft note only as a last resort, and says it', () => {
    const p = placeGym(FB, [2, 4, 0], [LONG_SAT], true, true);
    expect(p).toMatchObject({ days: [2, 4, 0], fits: true, soft: [0] });
    expect(p.note).toBe('Sunday follows the long run');
  });
  it('a first week from Thursday takes Thursday and Sunday (two workouts, not one)', () => {
    const r = placeFirstWeekWhy({
      start: '2026-12-31',
      avail: [0, 1, 2, 3, 4, 5, 6],
      usual: [2, 4, 0],
      legs: [true, true],
      keys: [LONG_SAT],
      afterHard: true,
      startOpen: true,
    });
    expect(r.dates.map((d) => DN[dow(d)])).toEqual(['Thu', 'Sun']);
  });
});

describe('the cardio side', () => {
  const plan = (fixed: CardioSession[]): CardioPlan => ({
    ...defaultCardio('2026-12-28'),
    own: true,
    acts: ['run'],
    fixed,
    perWeek: fixed.length,
  });
  it('a set long run the day before legs is no clash card', () => {
    const p = plan([{ id: 'c1', day: 6, act: 'run', type: 'long', mins: 60 }]);
    expect(clashes(p, [{ day: 0 }]).filter((c) => c.kind === 'before-legs')).toEqual([]);
  });
  it('a set hard run the day before legs still is', () => {
    const p = plan([{ id: 'c1', day: 6, act: 'run', type: 'intervals' }]);
    expect(clashes(p, [{ day: 0 }]).map((c) => c.kind)).toContain('before-legs');
  });
  it('a suggested long run keeps off the day before legs where another day has room', () => {
    const w = weekPlan({
      plan: { ...defaultCardio('2026-12-28'), acts: ['run'], perWeek: 2 },
      date: '2026-12-28',
      legs: [{ day: 0 }, { day: 2 }, { day: 4 }],
    });
    const long = w.sessions.find((s) => s.type === 'long');
    expect(long).toBeDefined();
    expect([1, 3, 6]).toContain(long?.day);
  });
  it('the long run on the day asked for, with legs the next day: kept there', () => {
    const w = weekPlan({
      plan: { ...defaultCardio('2026-12-28'), acts: ['run'], perWeek: 2, longDay: 6 },
      date: '2026-12-28',
      legs: [{ day: 0 }, { day: 2 }, { day: 4 }],
    });
    expect(w.sessions.find((s) => s.type === 'long')?.day).toBe(6);
  });
});
