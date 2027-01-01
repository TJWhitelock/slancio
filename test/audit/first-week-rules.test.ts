// Set-up audit, 1 Jan (batch A): the first week keeps the same rules as Your week. W8: legs on two days in a row are
// allowed in the first week when the usual week has them too (Saturday and Sunday only). W9 is the soft 19 Dec rule
// (legs-soft.test.ts). Made-up plans only.
import { describe, expect, it } from 'vitest';
import { type FirstWeekIn, placeFirstWeekWhy } from '../../src/shared/model/firstweek.ts';
import { DN, dow } from '../../src/shared/model/dates.ts';

const WED = '2027-01-13';
const days = (ds: string[]): string[] => ds.map((d) => DN[dow(d)] as string);
const place = (o: Partial<FirstWeekIn>) =>
  placeFirstWeekWhy({
    start: WED,
    avail: [0, 1, 2, 3, 4, 5, 6],
    usual: [1, 3, 5],
    legs: [true, true],
    keys: [],
    afterHard: true,
    startOpen: true,
    ...o,
  });

describe('W8: weekends only (Saturday and Sunday, full body 2), started on a Wednesday', () => {
  it('both days this week, as every week after (the usual week has legs back to back too)', () => {
    expect(days(place({ avail: [6, 0], usual: [6, 0] }).dates)).toEqual(['Sat', 'Sun']);
  });
  it('legs on days in a row stay out when the usual week keeps them apart', () => {
    // Full body 3 on Monday, Wednesday and Friday: no two legs days in a row this week either.
    const got = days(place({ start: '2027-01-15', usual: [1, 3, 5] }).dates);
    for (const [a, b] of [
      ['Fri', 'Sat'],
      ['Sat', 'Sun'],
    ])
      expect(got.includes(a as string) && got.includes(b as string)).toBe(false);
  });
});
