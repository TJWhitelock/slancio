// Set-up C15 (Fable's M14; owner, 19 Dec): new to running and lifting, running can start two weeks after lifting.
// CardioPlan.runStart: runs before it are left out of the week (other activities stay). Made-up data only.
import { describe, expect, it } from 'vitest';
import { type CardioPlan, cleanCardio, defaultCardio, weekPlan } from '../../src/shared/model/cardio.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { MON } from '../fixtures.ts';

const plan = (o: Partial<CardioPlan> = {}): CardioPlan => ({ ...defaultCardio(MON), ...o });

describe('C15: runStart', () => {
  it('runs before it are left out; from it on, the week is as usual', () => {
    const p = plan({ perWeek: 4, acts: ['run', 'cycle'], runStart: addD(MON, 14) });
    const first = weekPlan({ plan: p, date: MON });
    expect(first.sessions.some((s) => s.act === 'run')).toBe(false);
    expect(first.sessions.some((s) => s.act === 'cycle')).toBe(true);
    const third = weekPlan({ plan: p, date: addD(MON, 14) }),
      usual = weekPlan({ plan: plan({ perWeek: 4, acts: ['run', 'cycle'] }), date: addD(MON, 14) });
    expect(third.sessions).toEqual(usual.sessions);
  });
  it('in the middle of a week: the days before it have no run', () => {
    const p = plan({ perWeek: 3, runStart: addD(MON, 3) }),
      w = weekPlan({ plan: p, date: MON });
    for (const s of w.sessions) expect(s.date >= addD(MON, 3)).toBe(true);
  });
  it('your own week too, run/walk sessions included', () => {
    const p = plan({
      own: true,
      perWeek: 2,
      rw: { stage: 1, since: MON },
      runStart: addD(MON, 14),
      fixed: [
        { id: 'c1', day: 2, act: 'run', type: 'easy', rw: true },
        { id: 'c2', day: 4, act: 'swim', type: 'easy', mins: 30 },
      ],
    });
    expect(weekPlan({ plan: p, date: MON }).sessions.map((s) => s.id)).toEqual(['c2']);
    expect(weekPlan({ plan: p, date: addD(MON, 14) }).sessions.map((s) => s.id)).toEqual(['c1', 'c2']);
  });
  it('kept as stored: a date, else left out', () => {
    expect(cleanCardio({ ...plan(), runStart: addD(MON, 14) })?.runStart).toBe(addD(MON, 14));
    expect(cleanCardio({ ...plan(), runStart: 'soon' })?.runStart).toBeUndefined();
  });
});
