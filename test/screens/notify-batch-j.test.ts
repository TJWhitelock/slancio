// Notifications and Friends, batch J (Tom, 28 Dec; the audit's changes): the count of a busy day's reminders, said
// above 5 a day. Made-up plan only.
import { describe, expect, it } from 'vitest';
import { busiestDay, NONE } from '../../src/app/lib/notify.ts';
import type { Entry } from '../../src/app/lib/remind.ts';
import { useDocs } from '../fixtures.ts';

const D = '2026-12-08',
  E = '2026-12-09';
/** Two days: the first with a workout at 18:00, two study blocks, a habit and something left; the second a day off. */
const SCHED: Entry[] = [
  [`${D}T00:00`, 'q'],
  [`${D}T07:00`, 'u'],
  [D, 'x'],
  [`${D}T18:00`, 'w'],
  [`${D}T12:00`, 'y'],
  [`${D}T19:30`, 'y'],
  [`${D}|rd`, 'h'],
  [`${D}T22:00`, 'q'],
  [`${E}T07:00`, 'u'],
  [E, 'o'],
  [E, 'x'],
];

describe('a busy day’s reminders (habits research: said above 5 a day)', () => {
  it('counts each reminder that day once per minute, never Friends notifications', () => {
    useDocs();
    expect(busiestDay(NONE, SCHED)).toBe(0);
    expect(busiestDay({ ...NONE, friends: 'rkc' }, SCHED)).toBe(0);
    const all = {
      ...NONE,
      morning: '07:30',
      evening: '21:00',
      meals: { breakfast: '08:00', lunch: '12:30', dinner: '18:30' },
      work: 15 as const,
      study: 10 as const,
      habits: { rd: '20:00' },
    };
    // Morning, evening, 3 meals, the workout (17:45), 2 study blocks twice each, and the habit: 11.
    expect(busiestDay(all, SCHED)).toBe(11);
    // At the start only: 9. Two at the same minute come as one notification: a meal at the study block's start.
    expect(busiestDay({ ...all, study: 0 }, SCHED)).toBe(9);
    expect(busiestDay({ ...all, study: 0, meals: { ...all.meals, lunch: '12:00' } }, SCHED)).toBe(8);
  });
  it('a day off has only the evening check-in', () => {
    useDocs();
    expect(
      busiestDay({ ...NONE, morning: '07:30', evening: '21:00' }, [
        [E, 'o'],
        [E, 'x'],
      ]),
    ).toBe(1);
  });
});
