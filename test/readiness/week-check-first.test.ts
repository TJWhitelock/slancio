// Readiness review R7 (23 Dec): the weekly check asks only about a week the plan covers. Made-up data only.
import { describe, expect, it } from 'vitest';
import { checkWeek } from '../../src/app/lib/weekcheck.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { MON, useDocs } from '../fixtures.ts';

const D = (n: number): string => addD(MON, n);
const docs = useDocs;

describe('R7. no weekly check about the week before the plan', () => {
  it('a plan starting this week is not asked about last week on its Tuesday', () => {
    docs({}, (c) => {
      c.settings.start = D(7);
    });
    expect(checkWeek(D(8))).toBeNull();
    expect(checkWeek(D(11))).toBe(D(7));
    expect(checkWeek(D(15))).toBe(D(7));
  });
  it('a day logged before the start still counts as covered', () => {
    // Something done in the plan (a weigh-in or period mark alone doesn't count since O7: a starting weight can be
    // logged before day 1).
    docs({ [D(2)]: { brisk: 20 } }, (c) => {
      c.settings.start = D(7);
    });
    expect(checkWeek(D(8))).toBe(MON);
  });
});
