// Onboarding redesign, part A (20 Dec; Fable's review M3 to M5 and M7, the owner's answers and the approved mockups):
// "Turn a day off first" clears, one day-chip control, the page system and progress people can read and hear.
// Made-up people only.
import { describe, expect, it } from 'vitest';
import { saysFull } from '../../src/app/views/setup/GymDays.tsx';

describe('M7: "Turn a day off first" clears', () => {
  it('shows only while the days and the number of workouts are as they were when a further day was refused', () => {
    const at = { days: [1, 3, 5], n: 3 };
    expect(saysFull(at, [1, 3, 5], 3)).toBe(true);
    // A day turned off.
    expect(saysFull(at, [1, 3], 3)).toBe(false);
    // The number of workouts changed (the same days on).
    expect(saysFull(at, [1, 3, 5], 4)).toBe(false);
    // The days moved (placed again round a fixed session).
    expect(saysFull(at, [1, 3, 6], 3)).toBe(false);
    expect(saysFull(null, [1, 3, 5], 3)).toBe(false);
  });
});
