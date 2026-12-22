// Team and Racket sport (review, 22 Dec): past days never change. The starter programme's hip adduction had no library
// entry before this batch, so a home day kept it as it was (no kit asked) or left it out (from the kit), and the race
// plans' leg rules didn't count it. Days before SPORT_EX_FROM keep exactly that; from then on it has its home version
// (the side-lying raise) and counts as leg work. Made-up data only.
import { describe, expect, it } from 'vitest';
import { cfg } from '../../src/app/lib/docs.ts';
import { exFor, isLegLift } from '../../src/app/lib/plan.ts';
import { libOn, SPORT_EX_FROM } from '../../src/shared/model/library.ts';
import { asDone, plannedId } from '../../src/shared/model/swaps.ts';
import type { Exercise, SetLog } from '../../src/shared/model/types.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { useDocs } from '../fixtures.ts';

const PAST = addD(SPORT_EX_FROM, -2),
  NEXT = SPORT_EX_FROM;
const ex = (id: string, n: string): Exercise => ({ id, n, sets: 2, lo: 10, hi: 15, w: 20, step: 5 });
const LOWER_B = [ex('squat', 'Squat'), ex('adduction', 'Hip adduction'), ex('facepull', 'Face pulls')];
const ids = (xs: readonly Exercise[]) => xs.map((e) => e.id);

describe('hip adduction on a home day', () => {
  it('a day before the batch, no kit asked: kept as it was, so its logged sets still show', () => {
    expect(ids(asDone(LOWER_B, { home: true }, {}, PAST))).toEqual(['gobletsquat', 'adduction', 'reardelt']);
    expect(plannedId({ home: true }, 'adduction', LOWER_B, {}, PAST)).toBe('adduction');
  });
  it('a day before the batch, from the kit: left out, as it was, and no side-lying raise appears', () => {
    const out = ids(asDone(LOWER_B, { home: true, homeKit: [] }, { level: 'some' }, PAST));
    expect(out).not.toContain('adduction');
    expect(out).not.toContain('sideadd');
  });
  it('from the batch on: the side-lying raise, with or without the kit', () => {
    expect(ids(asDone(LOWER_B, { home: true }, {}, NEXT))).toContain('sideadd');
    expect(ids(asDone(LOWER_B, { home: true, homeKit: [] }, { level: 'some' }, NEXT))).toContain('sideadd');
    expect(plannedId({ home: true }, 'sideadd', LOWER_B, {}, NEXT)).toBe('adduction');
  });
  it('the library entry reads as unknown before the batch, as itself from then on; other ids are untouched', () => {
    expect(libOn('adduction', PAST)).toBeUndefined();
    expect(libOn('adduction', NEXT)?.home).toBe('sideadd');
    expect(libOn('adduction')?.home).toBe('sideadd');
    expect(libOn('squat', PAST)?.pattern).toBe('squat');
  });
  it('the race plans’ leg rules count it only from the batch on', () => {
    expect(isLegLift('adduction', PAST)).toBe(false);
    expect(isLegLift('adduction', NEXT)).toBe(true);
    expect(isLegLift('squat', PAST)).toBe(true);
  });
});

describe('a past day with adduction sets logged reads the same before and after', () => {
  const sets: SetLog[] = [{ r: 12, w: 25 } as SetLog, { r: 11, w: 25 } as SetLog];
  for (const homeKit of [undefined, [] as const])
    it(`Lower B done at home ${homeKit ? 'from the kit' : 'before the kit'}`, () => {
      const gym = {
        choice: 'lowerB',
        home: true as const,
        sets: { adduction: sets },
        ...(homeKit ? { homeKit: [] } : {}),
      };
      useDocs({ [PAST]: { gym } as never });
      const items = cfg().workouts.lowerB?.items ?? [];
      expect(ids(items)).toContain('adduction');
      const shown = ids(exFor('lowerB', PAST));
      // What the day showed before this batch: no kit asked, adduction itself (its sets with it); from the kit, left out.
      if (homeKit) expect(shown).not.toContain('adduction');
      else expect(shown).toContain('adduction');
      expect(shown).not.toContain('sideadd');
      // The same workout done at home on a new day takes the side-lying raise.
      useDocs({ [NEXT]: { gym: { ...gym, sets: {} } } as never });
      expect(ids(exFor('lowerB', NEXT))).toContain('sideadd');
    });
});
