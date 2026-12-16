// Reminders from the plan (16 Dec, phase 1): the schedule the phone sends (kind and local time only), and when the
// offer card shows. Made-up plan only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { addD } from '../../src/shared/model/dates.ts';
import { DAYS_AHEAD, planSchedule } from '../../src/app/lib/remind.ts';
import { showRemindOffer } from '../../src/app/lib/remindoffer.ts';
import { MON, useDocs } from '../fixtures.ts';

describe('the schedule', () => {
  it('each workout with a time, and each day with something left; nothing else, for two weeks', () => {
    useDocs();
    const s = planSchedule(MON),
      w = s.filter(([, k]) => k === 'w').map(([at]) => at);
    // The test Monday's gym block at 18:00, in both weeks (the starter plan's other gym days come too).
    expect(w).toEqual(expect.arrayContaining([`${MON}T18:00`, `${addD(MON, 7)}T18:00`]));
    expect(w).not.toContain(`${MON}T19:30`);
    expect(w.length).toBe(new Set(w).size);
    expect(s.every(([at]) => at >= MON && at < addD(MON, DAYS_AHEAD))).toBe(true);
    expect(s).toContainEqual([MON, 'x']);
    // Only kind and time: no names.
    expect(JSON.stringify(s)).not.toMatch(/Gym|Study|Work/);
  });
  it('a workout done, or on a day off, is left out; a day off has nothing left', () => {
    useDocs();
    const before = planSchedule(MON).filter(([, k]) => k === 'w');
    useDocs({
      [MON]: { gym: { done: true } as never },
      [addD(MON, 7)]: { off: 'Holiday' },
    });
    const s = planSchedule(MON),
      w = s.filter(([, k]) => k === 'w').map(([at]) => at);
    expect(w).not.toContain(`${MON}T18:00`);
    expect(w.some((at) => at.startsWith(addD(MON, 7)))).toBe(false);
    expect(s).not.toContainEqual([addD(MON, 7), 'x']);
    expect(w.length).toBeLessThan(before.length);
  });
  it('a workout moved to another time that day goes at its new time', () => {
    useDocs({ [MON]: { at: { g: { s: '19:15', e: '20:15' } } } });
    expect(planSchedule(MON).filter(([, k]) => k === 'w')[0]).toEqual([`${MON}T19:15`, 'w']);
  });
});

describe('the offer card', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('never shows where this browser can’t show notifications', () => {
    useDocs({ [MON]: { t: { a: { m: 0, k: 'routine', l: 'Wake up' } } } });
    expect(showRemindOffer()).toBe(false);
  });
});
