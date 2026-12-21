// "Home workout today" from the kit (home-kit plan, 20 Dec, section 10; owner's answer 10; mockup 6, Q10): the day keeps
// the kit it was done with; each gym lift becomes what the kit allows, with the home version's own reps and rest; two
// lifts on one home exercise are done once; a day from before the kit keeps its dumbbell versions; the gym lifts'
// go-up counts are untouched. Made-up data only.
import { describe, expect, it } from 'vitest';
import { asDone, plannedId } from '../../src/shared/model/swaps.ts';
import { cleanDay } from '../../src/shared/model/validate.ts';
import type { Exercise } from '../../src/shared/model/types.ts';

const ex = (id: string, n: string, p: Partial<Exercise> = {}): Exercise => ({
  id,
  n,
  sets: 3,
  lo: 6,
  hi: 10,
  w: 60,
  step: 2.5,
  ...p,
});
const GYM = [
  ex('squat', 'Back squat'),
  ex('bench', 'Bench press'),
  ex('seatedrow', 'Seated cable row'),
  ex('latpull', 'Lat pulldown'),
];

describe('Home workout today', () => {
  it('from the kit: what it allows, with the home version’s own reps and rest', () => {
    const out = asDone(GYM, { home: true, homeKit: [] }, { level: 'some', aim: 'general' });
    expect(out.map((e) => e.id)).toEqual(['bwlunge', 'pushup', 'towelrow']);
    const p = out.find((e) => e.id === 'pushup');
    expect([p?.sets, p?.lo, p?.hi, p?.rest, p?.w]).toEqual([3, 8, 20, 120, null]);
    // The row and the pull-down land on one home exercise: done once.
    expect(out.filter((e) => e.id === 'towelrow')).toHaveLength(1);
  });
  it('a day from before the kit keeps its dumbbell versions', () => {
    expect(asDone(GYM, { home: true }).map((e) => e.id)).toEqual(['gobletsquat', 'dbbench', 'dbrow', 'csrow']);
  });
  it('the planned lift behind each one shown', () => {
    const g = { home: true as const, homeKit: [] };
    expect(plannedId(g, 'pushup', GYM, { level: 'some' })).toBe('bench');
    expect(plannedId(g, 'towelrow', GYM, { level: 'some' })).toBe('seatedrow');
  });
  it('the day keeps the kit, cleaned', () => {
    const d = cleanDay({ gym: { choice: 'fba', home: true, homeKit: ['bar', 'x', 'bar'] } } as never);
    expect(d.gym?.homeKit).toEqual(['bar']);
    expect(cleanDay({ gym: { choice: 'fba', homeKit: ['bar'] } } as never).gym?.homeKit).toBeUndefined();
  });
});
