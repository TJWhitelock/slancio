// Ranked list 18 (17 Dec, the habits research): a Busy week covers habits. From the week of 21 Dec, a habit not
// ticked in a Busy week counts against nothing; a tick still counts. A Busy week can be carried into the next, and after
// three running, Plan week asks once about a smaller normal plan. Made-up data only.
import { describe, expect, it } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { busyNextOffer, busyRunAsk } from '../../src/app/lib/busyrun.ts';
import { dayCounts } from '../../src/app/lib/dated.ts';
import { cfg, putDay, readDay } from '../../src/app/lib/docs.ts';
import { BUSY_HABITS_FROM, busyCovers, habitLonger, habitOwed, habitRecent } from '../../src/app/lib/habits.ts';
import { addD } from '../../src/shared/model/dates.ts';
import type { Habit } from '../../src/shared/model/types.ts';
import { useDocs } from '../fixtures.ts';

const W = BUSY_HABITS_FROM, // a Monday
  READ: Habit = { k: 'read', label: 'Read', sub: '' },
  tick = (d: string): void => putDay(d, { ...readDay(d), hab: { ...(readDay(d).hab ?? {}), read: true } });
const withBusy = (weeks: string[]): void =>
  useDocs({}, (c) => {
    c.habits = [READ];
    c.busy = weeks;
    // Weigh-ins count on their own days, not as a habit.
    c.settings.weighDays = [];
  });

describe('a Busy week covers habits', () => {
  it('makes a habit optional in a Busy week, from the week of 21 Dec only', () => {
    withBusy([W, addD(W, -7)]);
    expect(busyCovers(W)).toBe(true);
    expect(habitOwed(READ, addD(W, 2))).toBe(false);
    // The week before 21 Dec reads as it did, Busy or not.
    expect(busyCovers(addD(W, -3))).toBe(false);
    expect(habitOwed(READ, addD(W, -3))).toBe(true);
    // A normal week: owed as before.
    expect(habitOwed(READ, addD(W, 9))).toBe(true);
  });
  it('counts a tick in a Busy week, and nothing for a day not ticked', () => {
    withBusy([W]);
    tick(addD(W, 1));
    const sun = addD(W, 6);
    expect(habitRecent(READ, sun)).toEqual({ done: 1, of: 1, marks: [true] });
    expect(dayCounts(addD(W, 2)).habits).toEqual({ done: 0, total: 0 });
    expect(dayCounts(addD(W, 1)).habits).toEqual({ done: 1, total: 1 });
  });
});

describe('Busy weeks that repeat', () => {
  it('offers "Busy next week too" on a Busy week from this one on, while the next isn’t Busy', () => {
    withBusy([W]);
    expect(busyNextOffer(W, W)).toBe(true);
    expect(busyNextOffer(addD(W, 7), W)).toBe(false);
    // Never over an Away week (review): planning it Busy would take its holidays off.
    for (let i = 7; i < 14; i++) putDay(addD(W, i), { ...readDay(addD(W, i)), off: 'Holiday' });
    expect(busyNextOffer(W, W)).toBe(false);
    for (let i = 7; i < 14; i++) {
      const r = { ...readDay(addD(W, i)) };
      delete r.off;
      putDay(addD(W, i), r);
    }
    // A week gone by isn't offered.
    expect(busyNextOffer(W, addD(W, 7))).toBe(false);
    A.busyNextToo(W);
    expect(cfg().busy).toContain(addD(W, 7));
    expect(busyNextOffer(W, W)).toBe(false);
  });
  it('asks once after three Busy weeks running, and not again for that run', () => {
    withBusy([W, addD(W, 7)]);
    expect(busyRunAsk(addD(W, 7), W)).toBeNull();
    withBusy([W, addD(W, 7), addD(W, 14)]);
    const third = addD(W, 14);
    expect(busyRunAsk(third, W)).toBe(W);
    A.answerBusyRun(W, false);
    expect(busyRunAsk(third, W)).toBeNull();
    // A fourth week of the same run isn't asked again.
    cfg().busy.push(addD(W, 21));
    expect(busyRunAsk(addD(W, 21), W)).toBeNull();
  });
});

describe('the 4-week count in a Busy week (with the longer history)', () => {
  it('counts a tick, and leaves out a day not ticked, as the 7 days do', () => {
    withBusy([W]);
    tick(addD(W, 1));
    const sun = addD(W, 6),
      // Begun 10 days before the Busy week: 10 normal days owed, none ticked; the Busy week adds its one tick.
      r = habitLonger(READ, sun, addD(W, -10), (x) => (x >= addD(W, -10) ? READ : undefined));
    expect(r.four).toEqual({ done: 1, of: 11 });
  });
});
