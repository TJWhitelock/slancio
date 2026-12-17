// Activity minutes (owner, 16 Dec, the recommended option): from the week of 14 December brisk minutes leave Today's
// habits and the day's figures, and the week counts brisk walking plus the minutes of cardio logged. Days and weeks
// before then count as they always did.
import { describe, expect, it } from 'vitest';
import { ACTIVITY_FROM, activityMins, briskDaily, cardioMins } from '../../src/app/lib/activemins.ts';
import { dayCounts, timeline, weekStats, weekTargets } from '../../src/app/lib/dated.ts';
import { addD } from '../../src/shared/model/dates.ts';
import type { Day } from '../../src/shared/model/types.ts';
import { useDocs } from '../fixtures.ts';

const BEFORE = addD(ACTIVITY_FROM, -7),
  AFTER = ACTIVITY_FROM;
const walk = (brisk: number, cardio = 0): Day => ({
  brisk,
  ...(cardio ? { cardio: [{ id: 'c1', act: 'run' as const, type: 'easy' as const, mins: cardio }] } : {}),
});
const keys = (d: string): string[] => timeline(d).flatMap((x) => (x.k === 'habit' ? [x.key] : []));

describe('activity minutes', () => {
  it('counts brisk walking and cardio minutes from 14 Dec, brisk only before', () => {
    expect(briskDaily(BEFORE)).toBe(true);
    expect(briskDaily(AFTER)).toBe(false);
    expect(cardioMins(walk(0, 40))).toBe(40);
    expect(activityMins(walk(20, 40), AFTER)).toBe(60);
    expect(activityMins(walk(20, 40), BEFORE)).toBe(20);
  });
  it('leaves Today’s habits from 14 Dec; a day before keeps its row and its count', () => {
    useDocs({ [BEFORE]: walk(30), [AFTER]: walk(30) }, (c) => {
      c.settings.track.habits = true;
      c.settings.show.brisk = true;
    });
    expect(keys(BEFORE)).toContain('brisk');
    expect(keys(AFTER)).not.toContain('brisk');
    const b = dayCounts(BEFORE).habits,
      a = dayCounts(AFTER).habits;
    // The same brisk minutes on both days: only the day before counts them as a habit.
    expect(b.total - a.total).toBe(1);
  });
  it('the week counts cardio too from 14 Dec, called activity minutes; weeks before are as they were', () => {
    useDocs({ [BEFORE]: walk(20, 40), [AFTER]: walk(20, 40) }, (c) => {
      c.settings.track.habits = true;
      c.settings.brisk = 150;
    });
    expect(weekStats(BEFORE).brisk).toBe(20);
    expect(weekStats(AFTER).brisk).toBe(60);
    expect(weekTargets(BEFORE).find((x) => x.k === 'brisk')?.label).toBe('Brisk minutes');
    expect(weekTargets(AFTER).find((x) => x.k === 'brisk')?.label).toBe('Activity minutes');
  });
});
