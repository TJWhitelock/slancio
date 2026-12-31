// G3a review (31 Dec, with M1): Trends counts a first week from a mid-week start as the score and the other pages do:
// from the plan's first day, with the first week's figures (firstWeekOf), never from that week's Monday with the whole
// week's targets shared out by days. Made-up data only; the clock is pinned.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { firstWeekStats, weekScore, weekStats } from '../../src/app/lib/dated.ts';
import { rangeStart, targets } from '../../src/app/lib/stats.ts';
import type { Block, Day } from '../../src/shared/model/types.ts';
import { useDocs } from '../fixtures.ts';

const docs = useDocs;
const FRI = '2027-01-01',
  SAT = '2027-01-02',
  SUN = '2027-01-03',
  THU = '2027-01-07',
  SUN2 = '2027-01-10';
beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }));
afterEach(() => vi.useRealTimers());
const at = (d: string): void => void vi.setSystemTime(new Date(`${d}T20:00:00`));

const gym: Block = { id: 'g', s: '18:30', e: '19:30', label: 'Gym session', kind: 'gym' };
const study: Block = { id: 's', s: '20:00', e: '21:00', label: 'Study', kind: 'study' };
/** Weights on `gymDays`, `studyMin` h of study a week, from `start`. */
function usePlan(start: string, gymDays: number[], studyMin: number, days: Record<string, Day> = {}): void {
  docs(days, (c) => {
    c.settings.start = start;
    c.settings.lifts = 3;
    c.settings.pilates = 0;
    c.settings.brisk = 0;
    c.settings.studyMin = studyMin;
    c.settings.track = { ...c.settings.track, train: true, study: studyMin > 0, habits: false, food: 'off' };
    for (let d = 0; d < 7; d++) c.schedule[d] = [...(gymDays.includes(d) ? [{ ...gym }] : []), { ...study }];
  });
}

describe('Trends, range All, in a first week from a mid-week start', () => {
  it('a Saturday joiner with Mon/Wed/Fri weights: from Saturday, and no workout target', () => {
    usePlan(SAT, [1, 3, 5], 0);
    at(SUN);
    expect(rangeStart('all', SUN)).toBe(SAT);
    expect(targets(rangeStart('all', SUN), SUN).lifts).toBe(0);
    expect(firstWeekStats(weekStats(SUN)).liftTarget).toBe(0);
    expect(weekScore(SUN, SUN)).toBeNull();
  });
  it('a starting weight logged the day before still shows on the charts, but no target counts from it', () => {
    usePlan(SAT, [1, 3, 5], 0, { [FRI]: { w: 70 } });
    at(SUN);
    expect(rangeStart('all', SUN)).toBe(FRI);
    expect(targets(FRI, SUN).lifts).toBe(0);
  });
  it('only a weigh-in starts range All early: a practice paper or a period mark months back doesn’t', () => {
    usePlan(SAT, [1, 3, 5], 0, {
      '2026-09-01': { pp: [{ id: 'p1', name: 'Paper 1', score: 60, of: 100 }] } as unknown as Day,
      '2026-10-01': { period: true },
    });
    at(SUN);
    expect(rangeStart('all', SUN)).toBe(SAT);
  });
  it('a Thursday start with Tue/Thu/Sat and 7 h of study: the score’s figures (2 workouts, 4 h)', () => {
    usePlan(THU, [2, 4, 6], 7);
    at(SUN2);
    const from = rangeStart('all', SUN2),
      tg = targets(from, SUN2),
      st = firstWeekStats(weekStats(SUN2));
    expect(from).toBe(THU);
    expect(tg.lifts).toBe(st.liftTarget);
    expect(tg.lifts).toBe(2);
    expect(Math.round(tg.studyMin)).toBe(240);
  });
  it('the weeks after the first are counted whole, as before', () => {
    usePlan(THU, [2, 4, 6], 7);
    at('2027-01-17');
    const tg = targets(rangeStart('all', '2027-01-17'), '2027-01-17');
    expect(tg.lifts).toBe(2 + 3);
    expect(Math.round(tg.studyMin)).toBe(240 + 420);
  });
});
