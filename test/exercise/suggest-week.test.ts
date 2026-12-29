// Set-up C10 (Fable's D5, D6, D7, M1–M4, M20; R10, R14; owner, 19 Dec): Suggest a week with fixed sessions placed
// first and counted, "Days you can train", sessions a week 1 to 6, and the runs line as text only. Made-up data only.
import { describe, expect, it } from 'vitest';
import {
  type CardioPlan,
  type CardioSession,
  cleanCardio,
  daysOn,
  defaultCardio,
  weekPlan,
} from '../../src/shared/model/cardio.ts';
import { MON } from '../fixtures.ts';

const plan = (o: Partial<CardioPlan> = {}): CardioPlan => ({ ...defaultCardio(MON), ...o });
const S = (o: Partial<CardioSession> & Pick<CardioSession, 'id' | 'day'>): CardioSession => ({
  act: 'run',
  type: 'easy',
  ...o,
});

describe('C10: days you can train', () => {
  it('suggestions skip the days turned off; fixed sessions keep theirs', () => {
    const p = plan({ perWeek: 3, days: [1, 3, 5], fixed: [S({ id: 'c1', day: 6, type: 'long', km: 10 })] });
    const w = weekPlan({ plan: p, date: MON });
    expect(w.sessions.map((s) => s.day).sort()).toEqual([1, 3, 6].sort());
    for (const s of w.sessions.filter((x) => !x.fixed)) expect([1, 3, 5]).toContain(s.day);
  });
  it('a fixed session’s day is on whatever the chips say', () => {
    expect(daysOn(plan({ days: [1, 3], fixed: [S({ id: 'c1', day: 6 })] }))).toEqual([1, 3, 6]);
    expect(daysOn(plan())).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });
  it('M1: one day on, one session, never two on a day (R14)', () => {
    const w = weekPlan({ plan: plan({ perWeek: 4, days: [6] }), date: MON });
    expect(w.sessions).toHaveLength(1);
    expect(w.sessions[0]?.day).toBe(6);
    expect(w.hard).toBe(0);
  });
  it('kept as stored: known days, each once; all seven is the same as none', () => {
    expect(cleanCardio({ ...plan(), days: [5, 1, 1, 9] })?.days).toEqual([1, 5]);
    expect(cleanCardio({ ...plan(), days: [0, 1, 2, 3, 4, 5, 6] })?.days).toBeUndefined();
    expect(cleanCardio({ ...plan(), days: [] })?.days).toBeUndefined();
  });
});

describe('C10: fixed sessions inside a suggested week', () => {
  it('M2: four fixed with three picked: all four kept, nothing added', () => {
    const fixed = [1, 3, 5, 6].map((day, i) => S({ id: `c${i + 1}`, day }));
    const w = weekPlan({ plan: plan({ perWeek: 4, fixed }), date: MON });
    expect(w.sessions.map((s) => s.id)).toEqual(['c1', 'c2', 'c3', 'c4']);
  });
  it('M20: a fixed spin class is the week’s hard session: no intervals on top', () => {
    const w = weekPlan({
      plan: plan({ perWeek: 3, fixed: [{ id: 'c1', day: 2, act: 'class', type: 'easy', cls: 'spin' }] }),
      date: MON,
    });
    expect(w.sessions.filter((s) => s.hard).map((s) => s.act)).toEqual(['class']);
  });
});
