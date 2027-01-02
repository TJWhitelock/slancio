// Set-up audit M6 (1 Jan): on the day the plan starts, a meal whose time had gone when it started isn't counted
// ("0 of 6 done" at 21:15 counted breakfast and lunch); one ticked anyway still counts. Other days as before.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { dayCounts } from '../../src/app/lib/dated.ts';
import { useDocs } from '../fixtures.ts';

const D = '2027-01-07';
const at = (t: string): void => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${D}T${t}:00`));
  useDocs({}, (c) => {
    c.settings.start = D;
    c.settings.startedAt = `${D}T${t}`;
    c.settings.track.food = 'meals';
  });
};
afterEach(() => vi.useRealTimers());

describe('the first day’s meals', () => {
  it('started at 21:15: the meals already over are left out', () => {
    at('21:15');
    expect(dayCounts(D).meals.total).toBe(0);
  });
  it('started at 13:00: breakfast is left out, lunch on', () => {
    at('13:00');
    expect(dayCounts(D).meals.total).toBe(3);
  });
  it('the next day: every meal', () => {
    at('13:00');
    expect(dayCounts('2027-01-08').meals.total).toBe(4);
  });
});
