// Race plans batch 6b (22 Dec), the model: a goal's walk breaks in long runs (`wr`), its recent time (`recent`), a new
// marathon plan's long run (`top`), the cardio plan's steps in hard sessions (`steps`), and ride and pool-swim goals.
// Format 29: an older app's cleanGoal drops the new parts and deletes a ride or swim goal (its distance unknown), so
// they are carried back where its save comes without them, on the plan and in each dated change's copy. Made-up data.
import { describe, expect, it } from 'vitest';
import { cleanCardio, defaultCardio } from '../../src/shared/model/cardio.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { cleanGoal, type Goal } from '../../src/shared/model/goalplan.ts';
import { MON } from '../fixtures.ts';

const HALF: Goal = { dist: 'half', date: addD(MON, 7 * 12 + 6), days: [2, 4, 6], longDay: 6, from: 60, start: MON };
const NEW: Pick<Goal, 'wr' | 'recent'> = {
  wr: [4, 1],
  recent: { d: '10k', mins: 63, on: addD(MON, -10) },
};
const RIDE: Goal = { dist: 'ride100', date: addD(MON, 7 * 12 + 6), days: [2, 4, 6], longDay: 6, from: 75, start: MON };

describe('the goal’s 6b parts', () => {
  it('cleanGoal keeps walk breaks, a recent time and a marathon’s long run', () => {
    expect(cleanGoal({ ...HALF, ...NEW })).toEqual({ ...HALF, ...NEW });
    const m = { ...HALF, dist: 'marathon' as const, from: 120, top: 210 };
    expect(cleanGoal(m)).toEqual(m);
  });
  it('junk goes: a ratio not offered, a recent time out of range, a top not on 5 minutes or past 210', () => {
    const g = cleanGoal({ ...HALF, wr: [7, 3], recent: { d: 'marathon', mins: 200, on: MON } });
    expect(g?.wr).toBeUndefined();
    expect(g?.recent).toBeUndefined();
    expect(cleanGoal({ ...HALF, recent: { ...NEW.recent, mins: 5 } })?.recent).toBeUndefined();
    expect(cleanGoal({ ...HALF, recent: { ...NEW.recent, on: '2026-02-30' } })?.recent).toBeUndefined();
    expect(cleanGoal({ ...HALF, dist: 'marathon', top: 212 })?.top).toBeUndefined();
    expect(cleanGoal({ ...HALF, dist: 'marathon', top: 215 })?.top).toBeUndefined();
    expect(cleanGoal({ ...HALF, top: 210 })?.top).toBeUndefined();
  });
  it('a recent time only on 10k and half plans', () => {
    expect(cleanGoal({ ...HALF, dist: '10k', ...NEW })?.recent).toEqual(NEW.recent);
    expect(cleanGoal({ ...HALF, dist: '5k', ...NEW })?.recent).toBeUndefined();
    expect(cleanGoal({ ...HALF, dist: 'marathon', from: 120, ...NEW })?.recent).toBeUndefined();
  });
  it('ride and swim goals are kept, without running’s own parts', () => {
    expect(cleanGoal(RIDE)).toEqual(RIDE);
    expect(cleanGoal({ ...RIDE, newer: true, walk: true, pickups: true, ...NEW })).toEqual(RIDE);
    const swim: Goal = { ...RIDE, dist: 'swim1500', from: 600 };
    expect(cleanGoal(swim)).toEqual(swim);
    // A swim's longest swim is in metres: from 400 m without stopping.
    expect(cleanGoal({ ...swim, from: 100 })?.from).toBe(400);
    expect(cleanGoal({ ...RIDE, from: 300 })?.from).toBe(300);
  });
  it('the steps in hard sessions on the cardio plan', () => {
    const p = cleanCardio({ ...defaultCardio(MON), steps: { noStart: true, noAfter: 'yes' } });
    expect(p?.steps).toEqual({ noStart: true });
    expect(cleanCardio({ ...defaultCardio(MON), steps: {} })?.steps).toBeUndefined();
  });
});
