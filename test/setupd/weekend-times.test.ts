// "Different time at weekends" for the gym, planned cardio and study (31 Dec, Tom: "during the week I go at x time but
// on weekends it's a different time or not specific ... the same for cardio" and study). One switch component and
// shared rules (weektimes.ts) for all three. Made-up people only; the clock is pinned.
import { describe, expect, it } from 'vitest';
import { timesWords, weekendDay } from '../../src/shared/model/weektimes.ts';
import { src } from './helpers.ts';

describe('weektimes.ts: the shared rules', () => {
  it('Saturday and Sunday are the weekend', () => {
    expect([0, 1, 2, 3, 4, 5, 6].filter(weekendDay)).toEqual([0, 6]);
  });
  it('says the times as the gym always has: one, both, or only the one with a time', () => {
    expect(timesWords({ wk: '18:00', we: '18:00' })).toBe('18:00');
    expect(timesWords({ wk: '18:00' })).toBe('18:00');
    expect(timesWords({ we: '10:00' })).toBe('10:00');
    expect(timesWords({ wk: '18:00', we: '10:00' })).toBe('18:00, weekends 10:00');
    expect(timesWords({ wk: '18:00', we: '' })).toBe('on weekdays 18:00');
    expect(timesWords({ wk: '', we: '10:00' })).toBe('at weekends 10:00');
    expect(timesWords({ wk: '', we: '' })).toBe('');
    expect(timesWords({})).toBe('');
  });
});

describe('One switch component for every weekend time', () => {
  it('lives in setup/parts.tsx, named by `q`, and the gym uses it (no copy left in YourWeek.tsx)', () => {
    const parts = src('app/views/setup/parts.tsx'),
      week = src('app/views/setup/YourWeek.tsx');
    expect(parts).toMatch(/export function WeekendTime\(/);
    expect(parts).toMatch(/data-q=\{`\$\{q\}-weekend`\}/);
    expect(parts).toMatch(/data-q=\{`\$\{q\}-time-weekend`\}/);
    expect(week).not.toMatch(/function WeekendTime/);
    expect(week).toMatch(/<WeekendTime q="gym"/);
  });
});
