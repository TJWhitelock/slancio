// Set-up C11 (Fable's D8, story 23; R1 as changed, R3): each activity's usual session, by time or distance, in place
// of one session length; the long session never shorter than the usual one; one total line per activity, never added
// across activities. Made-up data only.
import { describe, expect, it } from 'vitest';
import { type CardioPlan, cleanCardio, defaultCardio, totalsBy, weekPlan } from '../../src/shared/model/cardio.ts';
import { totalsLines } from '../../src/app/lib/cardiowords.ts';
import { MON } from '../fixtures.ts';

const plan = (o: Partial<CardioPlan> = {}): CardioPlan => ({ ...defaultCardio(MON), ...o });

describe('C11: the usual session per activity', () => {
  it('easy runs at the usual distance, easy rides at the usual time', () => {
    const w = weekPlan({
      plan: plan({ acts: ['run', 'cycle'], perWeek: 5, usual: { run: { km: 5 }, cycle: { mins: 60 } } }),
      date: MON,
    });
    const easy = w.sessions.filter((s) => s.type === 'easy');
    expect(easy.some((s) => s.act === 'run')).toBe(true);
    for (const s of easy) {
      if (s.act === 'run') expect([s.km, s.mins]).toEqual([5, undefined]);
      if (s.act === 'cycle') expect([s.km, s.mins]).toEqual([undefined, 60]);
    }
  });
  it('falls back to the plan’s easy minutes when an activity has none', () => {
    const w = weekPlan({ plan: plan({ perWeek: 3, easyMins: 40 }), date: MON });
    expect(w.sessions.find((s) => s.type === 'easy')?.mins).toBe(40);
  });
  it('the long session is never shorter than the usual one', () => {
    const byTime = weekPlan({ plan: plan({ perWeek: 3, longMins: 45, usual: { run: { mins: 60 } } }), date: MON });
    expect(byTime.sessions.find((s) => s.type === 'long')?.mins).toBe(60);
    const byKm = weekPlan({ plan: plan({ perWeek: 3, longKm: 6, usual: { run: { km: 8 } } }), date: MON });
    expect(byKm.sessions.find((s) => s.type === 'long')?.km).toBe(8);
  });
  it('kept as stored: one of time or distance, in range, for the four activities only', () => {
    const c = cleanCardio({
      ...plan(),
      usual: {
        run: { km: 5, mins: 30 },
        cycle: { mins: 60 },
        swim: { km: 1.5 },
        class: { mins: 45 },
        row: { mins: 0 },
      },
    });
    expect(c?.usual).toEqual({ run: { km: 5 }, cycle: { mins: 60 }, swim: { km: 1.5 } });
  });
});

describe('C11: totals, one line per activity (R3)', () => {
  it('never adds kilometres across activities', () => {
    const t = totalsBy([
      { act: 'run', km: 5 },
      { act: 'cycle', km: 20 },
      { act: 'run', km: 10 },
      { act: 'cycle', mins: 30 },
      { act: 'swim', km: 1.2 },
    ]);
    expect(t).toEqual([
      { act: 'run', km: 15, mins: 0 },
      { act: 'cycle', km: 20, mins: 30 },
      { act: 'swim', km: 1.2, mins: 0 },
    ]);
  });
  it('in words: "Run · 15 km", "Ride · 20 km · 30 min", "Swim · 1200 m"', () => {
    expect(
      totalsLines([
        { act: 'run', km: 15, mins: 0 },
        { act: 'cycle', km: 20, mins: 30 },
        { act: 'swim', km: 1.2, mins: 0 },
        { act: 'walk', km: 0, mins: 210 },
      ]),
    ).toEqual(['Run · 15 km', 'Ride · 20 km · 30 min', 'Swim · 1200 m', 'Walk · 3 h 30 min']);
  });
});
