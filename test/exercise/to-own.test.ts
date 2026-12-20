// Set-up C12 (Fable's M9, M10, Q2; owner, 19 Dec): a suggested week to your own week keeps this week's sessions, each
// on its day with its distance or time; run/walk sessions stay run/walk; walks and Others stay. Made-up data only.
import { describe, expect, it } from 'vitest';
import { type CardioPlan, type CardioSession, defaultCardio, toOwn, weekPlan } from '../../src/shared/model/cardio.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { MON } from '../fixtures.ts';

const plan = (o: Partial<CardioPlan> = {}): CardioPlan => ({ ...defaultCardio(MON), ...o });
const long: CardioSession = { id: 'c1', day: 6, act: 'run', type: 'long', km: 10 };

describe('C12: toOwn', () => {
  it('this week’s sessions become the list, on their days, with their amounts', () => {
    const p = plan({ perWeek: 3, usual: { run: { km: 5 } }, fixed: [long] }),
      w = weekPlan({ plan: p, date: MON }),
      o = toOwn({ plan: p, date: MON });
    expect(o.own).toBe(true);
    expect(o.fixed.map((s) => s.day)).toEqual(w.sessions.map((s) => s.day));
    expect(o.perWeek).toBe(o.fixed.length);
    // The fixed long run as it was set (its distance kept), the easy runs at the usual 5 km.
    expect(o.fixed.find((s) => s.day === 6)).toMatchObject({ type: 'long', km: 10 });
    for (const s of o.fixed.filter((x) => x.type === 'easy')) expect(s.km).toBe(5);
    // Fresh ids, none of them any-day, the week the same as before.
    expect(new Set(o.fixed.map((s) => s.id)).size).toBe(o.fixed.length);
    expect(o.fixed.some((s) => s.any)).toBe(false);
    const again = weekPlan({ plan: o, date: MON });
    expect(again.sessions.map((s) => [s.day, s.type, s.km ?? s.mins ?? null])).toEqual(
      w.sessions.map((s) => [s.day, s.type, s.km ?? s.mins ?? null]),
    );
  });
  it('an easier week is read from the build week before it (full lengths kept)', () => {
    const p = plan({ perWeek: 3, usual: { run: { mins: 40 } }, fixed: [long] });
    let d = MON;
    while (!weekPlan({ plan: p, date: d }).easier) d = addD(d, 7);
    const o = toOwn({ plan: p, date: d });
    expect(o.fixed.find((s) => s.day === 6)?.km).toBe(10);
    for (const s of o.fixed.filter((x) => x.type === 'easy')) expect(s.mins).toBe(40);
  });
  it('run/walk sessions stay run/walk; walks and Others stay as they are', () => {
    const walk = { id: 'e1', act: 'walk' as const, type: 'easy' as const, days: [0, 1, 2, 3, 4, 5, 6] },
      p = plan({ perWeek: 3, rw: { stage: 2, since: MON }, runAns: '1', extra: [walk] }),
      o = toOwn({ plan: p, date: MON });
    expect(o.fixed.length).toBe(3);
    for (const s of o.fixed) expect(s.rw).toBe(true);
    expect(o.rw).toEqual({ stage: 2, since: MON });
    expect(o.extra).toEqual([walk]);
  });
  it('intervals keep their format, not a time', () => {
    const p = plan({ perWeek: 4, runLevel: 'some', runFrom: addD(MON, -100) }),
      o = toOwn({ plan: p, date: MON }),
      hard = o.fixed.find((s) => s.type === 'intervals');
    expect(hard?.fmt).toBeTruthy();
    expect(hard?.mins).toBeUndefined();
  });
  it('your own week already: as it is', () => {
    const p = plan({ own: true, fixed: [long], perWeek: 1 });
    expect(toOwn({ plan: p, date: MON })).toEqual(p);
  });
});
