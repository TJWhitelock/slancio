// Set-up C9 (Fable's finding 3, stories 21, 28, 29, 37; R9, R11 and EX: no hard session in the first six weeks or on a
// run/walk start). The running question in Suggest a week, with one follow-up for "30 minutes or more" (owner,
// 19 Dec): "Running regularly for: under 3 months · 3–12 months · a year or more". Made-up data only.
import { describe, expect, it } from 'vitest';
import { addD } from '../../src/shared/model/dates.ts';
import {
  type CardioPlan,
  cleanCardio,
  defaultCardio,
  NEW_NO_HARD_DAYS,
  runLevelFor,
  setRunAnswer,
  toSuggested,
  weekPlan,
  withRunAnswer,
} from '../../src/shared/model/cardio.ts';
import { RUN_FOR } from '../../src/shared/model/runwalk.ts';
import { MON } from '../fixtures.ts';

const plan = (o: Partial<CardioPlan> = {}): CardioPlan => ({ ...defaultCardio(MON), perWeek: 4, ...o });

describe('C9: the level from the answers', () => {
  it('under 30 minutes is New; 30 or more goes by how long you have run regularly', () => {
    for (const a of ['walk', '1', '5', '10', '20'] as const) expect(runLevelFor(a)).toBe('new');
    expect(runLevelFor('30')).toBeNull();
    expect(runLevelFor('30', 'lt3')).toBe('new');
    expect(runLevelFor('30', '3to12')).toBe('some');
    expect(runLevelFor('30', '1y')).toBe('lots');
    expect(RUN_FOR.map((x) => x.l)).toEqual(['Under 3 months', '3–12 months', 'A year or more']);
  });
  it('setRunAnswer: under 30 minutes starts the run/walk ladder; 30 or more never does', () => {
    const a = setRunAnswer(plan(), '5', null, MON);
    expect(a).toMatchObject({ runAns: '5', runLevel: 'new', runFrom: MON, rw: { stage: 5, since: MON } });
    const b = setRunAnswer(a, '30', '1y', addD(MON, 3));
    expect(b.rw).toBeUndefined();
    expect(b).toMatchObject({ runAns: '30', runLevel: 'lots', runFrom: addD(MON, 3) });
    // The same answers again keep the day they were first given (and the stage reached).
    const c = setRunAnswer({ ...a, rw: { stage: 6, since: addD(MON, 9) } }, '5', null, addD(MON, 20));
    expect(c.runFrom).toBe(MON);
    expect(c.rw).toEqual({ stage: 6, since: addD(MON, 9) });
  });
  it('withRunAnswer takes the follow-up too, once', () => {
    expect(withRunAnswer(plan(), '30', MON, '3to12')).toMatchObject({ runLevel: 'some', runFrom: MON });
    expect(withRunAnswer(plan({ runAns: '30' }), '30', MON, '1y').runLevel).toBeUndefined();
  });
  it('kept as stored', () => {
    const c = cleanCardio({ ...plan(), runLevel: 'some', runFrom: MON });
    expect(c).toMatchObject({ runLevel: 'some', runFrom: MON });
    const bad = cleanCardio({ ...plan(), runLevel: 'pro', runFrom: '2026-02-30' });
    expect(bad?.runLevel).toBeUndefined();
    expect(bad?.runFrom).toBeUndefined();
  });
  it('a suggested week keeps the ladder (switching from your own week)', () => {
    expect(toSuggested(plan({ own: true, rw: { stage: 2, since: MON } })).rw).toEqual({ stage: 2, since: MON });
  });
});

describe('C9: a suggested week follows the running answer', () => {
  it('on run/walk: every run a run/walk session at the stage, no long run, no hard session', () => {
    const w = weekPlan({ plan: setRunAnswer(plan(), '5', null, MON), date: MON });
    const runs = w.sessions.filter((s) => s.act === 'run');
    // Race plans 6a, E2 (R10): a new runner has a day between runs, so three of the four fit the week (Sunday to
    // Monday counts too); the fourth is said on its day.
    expect(runs).toHaveLength(3);
    expect(w.r10).toHaveLength(1);
    for (const s of runs) {
      expect(s.rw).toBe(true);
      expect(s.type).toBe('easy');
      expect(s.desc).toMatch(/^Stage 5: /);
    }
    expect(w.hard).toBe(0);
  });
  it('New: no hard session for the first six weeks, then the usual one', () => {
    const p = setRunAnswer(plan(), '30', 'lt3', MON);
    expect(weekPlan({ plan: p, date: MON }).hard).toBe(0);
    expect(weekPlan({ plan: p, date: addD(MON, 35) }).hard).toBe(0);
    expect(weekPlan({ plan: p, date: addD(MON, NEW_NO_HARD_DAYS) }).hard).toBe(1);
    expect(weekPlan({ plan: p, date: MON }).sessions.some((s) => s.type === 'long')).toBe(true);
  });
  it('Some and Lots: hard sessions from the start', () => {
    expect(weekPlan({ plan: setRunAnswer(plan(), '30', '3to12', MON), date: MON }).hard).toBe(1);
    expect(weekPlan({ plan: setRunAnswer(plan(), '30', '1y', MON), date: MON }).hard).toBe(1);
  });
  it('the running level never stops hard rides when the week has no runs', () => {
    const p = setRunAnswer(plan({ acts: ['cycle'] }), '30', 'lt3', MON);
    expect(weekPlan({ plan: p, date: MON }).hard).toBe(1);
  });
});
