// Race plans 6a, chunk E (contradiction 16 and R10): in a suggested week the long session is a run and the hard one
// goes to the first other activity picked, in the order ride, row, swim; a new runner never gets a suggested run next
// to a run, and someone with some running never three run days in a row. A run that can't fit is left out and said on
// the day, with one fix: a day to turn on. Made-up data only.
import { describe, expect, it } from 'vitest';
import { type CardioPlan, defaultCardio, weekPlan } from '../../src/shared/model/cardio.ts';
import { MON } from '../fixtures.ts';

const plan = (o: Partial<CardioPlan>): CardioPlan => ({ ...defaultCardio(MON), ...o });
const week = (p: CardioPlan) => weekPlan({ plan: p, date: MON });
const runDays = (p: CardioPlan): number[] =>
  week(p)
    .sessions.filter((s) => s.act === 'run')
    .map((s) => s.day);

describe('E1: the long session is a run, the hard one the first other activity', () => {
  it('run and ride: the long session is a run, the hard one a ride', () => {
    const w = week(plan({ acts: ['run', 'cycle'], perWeek: 4 }));
    expect(w.sessions.find((s) => s.type === 'long')?.act).toBe('run');
    expect(w.sessions.filter((s) => s.hard).map((s) => s.act)).toEqual(['cycle']);
    expect(w.hardTo).toBe('cycle');
  });
  it('the order is ride, row, swim, whatever order they were picked in', () => {
    const w = week(plan({ acts: ['swim', 'run', 'row'], perWeek: 4 }));
    expect(w.sessions.find((s) => s.type === 'long')?.act).toBe('run');
    expect(w.sessions.filter((s) => s.hard).map((s) => s.act)).toEqual(['row']);
  });
  it('running alone, or no running: as before, and nothing to say', () => {
    const w = week(plan({ acts: ['run'], perWeek: 4 }));
    expect(w.sessions.filter((s) => s.hard).map((s) => s.act)).toEqual(['run']);
    expect(w.hardTo).toBeUndefined();
    expect(week(plan({ acts: ['cycle', 'swim'], perWeek: 4 })).hardTo).toBeUndefined();
  });
});

describe('E2: a day between runs for a new runner, never three in a row with some running', () => {
  it('a new runner: no suggested run next to a run, with any days', () => {
    for (const days of [
      [0, 1, 2, 3, 4, 5, 6],
      [2, 3, 6, 0],
      [1, 2, 3, 4],
    ])
      for (const perWeek of [2, 3, 4]) {
        const p = plan({ acts: ['run'], perWeek, runLevel: 'new', runFrom: MON, days }),
          ds = runDays(p);
        for (const d of ds) expect(ds, JSON.stringify({ days, perWeek })).not.toContain((d + 1) % 7);
      }
  });
  it('a run that can’t fit is left out and said on its day, with a day to turn on', () => {
    const p = plan({ acts: ['run'], perWeek: 4, runLevel: 'new', runFrom: MON, days: [2, 3, 6, 0] }),
      w = week(p);
    expect(w.sessions.map((s) => s.day)).toEqual([3, 6]);
    expect(w.r10).toEqual([{ day: 2, next: 3, add: 1 }]);
  });
  it('with another activity picked, the easy session goes to it instead', () => {
    const p = plan({ acts: ['run', 'cycle'], perWeek: 4, runLevel: 'new', runFrom: MON, days: [2, 3, 6, 0] }),
      w = week(p),
      ds = runDays(p);
    for (const d of ds) expect(ds).not.toContain((d + 1) % 7);
    expect(w.sessions).toHaveLength(4);
  });
  it('some running: never three run days in a row', () => {
    const p = plan({ acts: ['run'], perWeek: 5, runLevel: 'some', days: [1, 2, 3, 4, 5] }),
      ds = runDays(p);
    for (const d of ds) expect(ds.includes((d + 1) % 7) && ds.includes((d + 2) % 7)).toBe(false);
  });
  it('lots of running: as before', () => {
    expect(runDays(plan({ acts: ['run'], perWeek: 5, runLevel: 'lots', days: [1, 2, 3, 4, 5] }))).toHaveLength(5);
  });
});
