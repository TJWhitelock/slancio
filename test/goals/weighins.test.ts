// Weigh-ins and measurements on a chosen day (owner, 16 Dec): how often first, one day for once a week (Saturday
// offered first), waist and hips every 4 weeks on the weigh-in day.
import { describe, expect, it } from 'vitest';
import { daysFor, MEASURE_EVERY, measureDue, nextMeasure, weighFreq, weighText } from '../../src/app/lib/weighins.ts';

const SAT = '2026-12-19';

describe('weigh-ins on a chosen day', () => {
  it('reads how often from the days, keeping a plan from before as its own days', () => {
    expect(weighFreq([0, 1, 2, 3, 4, 5, 6])).toBe('daily');
    expect(weighFreq([6])).toBe('weekly');
    expect(weighFreq([])).toBe('never');
    expect(weighFreq([6], false)).toBe('never');
    expect(weighFreq([1, 3, 5])).toBe('custom');
  });
  it('gives the days for a choice, Saturday first for once a week', () => {
    expect(daysFor('daily')).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(daysFor('weekly')).toEqual([6]);
    expect(daysFor('weekly', 0)).toEqual([0]);
    expect(daysFor('never')).toEqual([]);
  });
  it('says it in words, Monday first', () => {
    expect(weighText([0, 1, 2, 3, 4, 5, 6])).toBe('Every day');
    expect(weighText([6])).toBe('Once a week, Saturday');
    expect(weighText([5, 1, 3])).toBe('Mon, Wed, Fri');
    expect(weighText([0, 1])).toBe('Mon, Sun');
    expect(weighText([])).toBe('Never');
  });
  it('asks for waist and hips every 4 weeks on the weigh-in day, or any day a week late', () => {
    expect(MEASURE_EVERY).toBe(28);
    expect(measureDue(SAT, null, [6])).toBe(true);
    const last = '2026-11-21'; // a Saturday, 4 weeks before SAT
    expect(measureDue('2026-12-18', last, [6])).toBe(false);
    expect(measureDue(SAT, last, [6])).toBe(true);
    expect(measureDue('2026-12-20', last, [6])).toBe(false);
    expect(measureDue('2026-12-26', last, [6])).toBe(true);
    // A week late, any day.
    expect(measureDue('2026-12-27', last, [6])).toBe(true);
    // No weigh-in days: any day 4 weeks on.
    expect(measureDue('2026-12-20', last, [])).toBe(true);
    expect(nextMeasure('2026-12-01', last, [6])).toBe(SAT);
    expect(nextMeasure('2026-12-01', null, [6])).toBe('2026-12-01');
  });
});
