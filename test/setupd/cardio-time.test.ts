// "Cardio start time" (Tom's review, 28 Dec: the agreed batch A follow-up, built in batch D): planned cardio can have a
// time of its own, beside the gym's Start time. With none set the automatic rule stays (the free time after work, or
// 09:00 on a day without work). Set sessions keep their own times. Made-up data only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type CardioPlan, cleanCardio, defaultCardio, weekPlan } from '../../src/shared/model/cardio.ts';
import { saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { cfg, putPlan } from '../../src/app/lib/docs.ts';
import { placeDay } from '../../src/app/lib/planner.ts';
import { MON, useDocs } from '../fixtures.ts';

const plan = (o: Partial<CardioPlan> = {}): CardioPlan => ({
  ...defaultCardio(MON),
  acts: ['run'],
  perWeek: 3,
  ...o,
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${MON}T10:00:00`));
});
afterEach(() => vi.useRealTimers());

describe('the plan keeps one start time for planned cardio', () => {
  it('kept when it is a time, dropped when it is not', () => {
    expect(cleanCardio(plan({ at: '06:30' }))?.at).toBe('06:30');
    for (const bad of ['6:30', '24:00', '', 'soon', 630])
      expect(cleanCardio({ ...plan(), at: bad } as unknown as CardioPlan)?.at, String(bad)).toBeUndefined();
  });
  it('every suggested session takes it; a set session keeps its own time', () => {
    const w = weekPlan({
      plan: plan({
        at: '06:30',
        perWeek: 3,
        fixed: [{ id: 'c1', day: 6, act: 'cycle', type: 'easy', at: '10:00' }],
      }),
      date: MON,
    });
    const mine = w.sessions.filter((s) => !s.fixed);
    expect(mine.length).toBeGreaterThan(0);
    for (const s of mine) expect(s.at).toBe('06:30');
    expect(w.sessions.find((s) => s.fixed)?.at).toBe('10:00');
  });
  it('none set: the sessions have no time of their own', () => {
    for (const s of weekPlan({ plan: plan(), date: MON }).sessions) expect(s.at).toBeUndefined();
  });
});

describe('the week places planned cardio at it', () => {
  const put = (p: CardioPlan): void => {
    const r = saveCardio(cfg(), p, MON);
    if (!r.ok) throw new Error(r.problem);
    putPlan(r.cfg);
  };
  it('at the time set, as the session’s own (not one the Planner found)', () => {
    useDocs();
    put(plan({ at: '06:30' }));
    const all = [0, 1, 2, 3, 4, 5, 6].flatMap((i) => placeDay(addD(MON, i)).filter((p) => p.kind === 'cardio'));
    expect(all.length).toBeGreaterThan(0);
    for (const p of all) {
      expect(p.s).toBe('06:30');
      expect(p.found).toBe(false);
    }
  });
  it('none set: the automatic rule (after Monday’s work, mid-morning without work)', () => {
    useDocs();
    put(plan());
    const all = [0, 1, 2, 3, 4, 5, 6].flatMap((i) => placeDay(addD(MON, i)).filter((p) => p.kind === 'cardio'));
    expect(all.length).toBeGreaterThan(0);
    for (const p of all) expect(p.found).toBe(true);
    expect(all.map((p) => p.s)).not.toContain('06:30');
  });
});
