// The first week from a mid-week start (first-week fix, 31 Dec): the workouts go on the days you could lift that are
// still left from the start, by the spacing rules, from the rotation's first workout; the target is what fits. The
// Thursday-evening, Wednesday and Saturday tables of the plan (the first-week plan, 31 Dec), as unit tests. Made-up
// plans only.
import { describe, expect, it } from 'vitest';
import {
  firstWeekKeys,
  type FirstWeekIn,
  openOnStart,
  placeFirstWeek,
  placeFirstWeekWhy,
} from '../../src/shared/model/firstweek.ts';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { DN, dow } from '../../src/shared/model/dates.ts';

const THU = '2026-12-31',
  WED = '2027-01-13',
  SAT = '2027-01-02';
/** Full body A and B (both legs), and upper/lower A and B (the lower ones legs). */
const FB = [true, true],
  UL = [false, true, false, true];
const ALL = [0, 1, 2, 3, 4, 5, 6],
  MWF = [1, 3, 5];
/** The usual weeks set-up places with every day free (Full body 3: Mon, Wed, Fri; Upper/lower 4: Mon, Tue, Thu, Fri). */
const FB3 = [1, 3, 5],
  UL4 = [1, 2, 4, 5];
const days = (ds: string[]): string[] => ds.map((d) => DN[dow(d)] as string);
const place = (o: Partial<FirstWeekIn>): string[] =>
  days(
    placeFirstWeek({ start: THU, avail: ALL, usual: FB3, legs: FB, keys: [], afterHard: true, startOpen: true, ...o }),
  );

describe('Thursday evening (21:15, the 18:00 workout already gone)', () => {
  const thu = { start: THU, startOpen: false };
  it('full body 3, all days: Friday only (Saturday follows Friday’s legs; Sunday sits before Monday’s)', () => {
    expect(place({ ...thu })).toEqual(['Fri']);
  });
  it('upper/lower 4, all days: Friday and Saturday (Sunday would make Sunday to Tuesday three in a row)', () => {
    expect(place({ ...thu, usual: UL4, legs: UL })).toEqual(['Fri', 'Sat']);
  });
  it('full body 3, Monday, Wednesday and Friday only: Friday', () => {
    expect(place({ ...thu, avail: MWF })).toEqual(['Fri']);
  });
  it('the start day open (an evening workout still ahead): Thursday too, then nothing next to it', () => {
    expect(place({ start: THU, startOpen: true })).toEqual(['Thu', 'Sat']);
  });
});

describe('Wednesday morning (09:00, the 18:00 workout still ahead)', () => {
  const wed = { start: WED, startOpen: true };
  it('full body 3, all days: Wednesday and Friday', () => {
    expect(place({ ...wed })).toEqual(['Wed', 'Fri']);
  });
  it('upper/lower 4, all days: Wednesday, Thursday and Saturday', () => {
    expect(place({ ...wed, usual: UL4, legs: UL })).toEqual(['Wed', 'Thu', 'Sat']);
  });
  it('full body 3, Monday, Wednesday and Friday only: Wednesday and Friday', () => {
    expect(place({ ...wed, avail: MWF })).toEqual(['Wed', 'Fri']);
  });
});

describe('Saturday morning (10:00, the 18:00 workout still ahead)', () => {
  const sat = { start: SAT, startOpen: true };
  it('full body 3, all days: Saturday (Sunday sits before Monday’s legs)', () => {
    expect(place({ ...sat })).toEqual(['Sat']);
  });
  it('upper/lower 4, all days: Saturday', () => {
    expect(place({ ...sat, usual: UL4, legs: UL })).toEqual(['Sat']);
  });
  it('full body 3, Monday, Wednesday and Friday only: nothing left that week', () => {
    expect(place({ ...sat, avail: MWF })).toEqual([]);
  });
  it('the weekend workout at 10:00 gone at 10:30: nothing (Sunday sits before Monday’s legs)', () => {
    expect(place({ ...sat, startOpen: false })).toEqual([]);
  });
});

describe('the rules', () => {
  it('Tom’s week (long run Sunday, usual Tuesday, Wednesday, Friday): Friday; Saturday is the day before the long run', () => {
    const keys = [{ day: 0, long: true, name: 'long session' }];
    expect(place({ start: THU, startOpen: false, usual: [3, 5, 2], keys })).toEqual(['Fri']);
  });
  it('never more than a usual week has, even with every day left', () => {
    expect(place({ start: '2027-01-05', avail: ALL, usual: [3], legs: [true] }).length).toBe(1);
  });
  it('no legs on days in a row, Sunday to the next week’s Monday too', () => {
    // A usual week with Sunday and Monday (so two in a row is allowed): Sunday's workout is legs, so Monday's mustn't be.
    const out = placeFirstWeek({
      start: SAT,
      avail: [0],
      usual: [1, 3, 5, 0],
      legs: [true, false],
      keys: [],
      afterHard: false,
      startOpen: true,
    });
    // Sunday takes A (legs); Monday's would be B (no legs): allowed.
    expect(days(out)).toEqual(['Sun']);
    expect(
      placeFirstWeek({
        start: SAT,
        avail: [0],
        usual: [1, 3, 5, 0],
        legs: [true],
        keys: [],
        afterHard: false,
        startOpen: true,
      }),
      // Set-up audit W8 (1 Jan): every workout legs, so the usual week has Sunday and Monday's legs in a row itself; the
      // first week may too (it was refused).
    ).toEqual(['2027-01-03']);
  });
  it('the key days a plan makes: its set-day ones, and a suggested week’s long day', () => {
    const c = { ...defaultCardio('2026-12-28'), acts: ['run' as const], longDay: 0 };
    expect(firstWeekKeys(c).map((k) => k.day)).toEqual([0]);
    expect(firstWeekKeys({ ...c, own: true })).toEqual([]);
    expect(firstWeekKeys(undefined)).toEqual([]);
  });
});

describe('the start day: nothing at a time already gone when the plan started (item 2)', () => {
  const plan = (startedAt?: string) => {
    const c = defaultCfg();
    c.settings.start = THU;
    if (startedAt) c.settings.startedAt = startedAt;
    c.schedule[4] = [{ id: 'b', s: '23:00', e: '', label: 'Go to bed', kind: 'note' }];
    return c;
  };
  it('a time before the plan started is gone; one after it is not', () => {
    expect(openOnStart(plan(`${THU}T21:15`), THU, '07:00', 30)).toBe(false);
    expect(openOnStart(plan(`${THU}T21:15`), THU, '21:00', 45)).toBe(false);
    expect(openOnStart(plan(`${THU}T21:15`), THU, '21:30', 45)).toBe(true);
  });
  it('no time: open while there is its length before bedtime', () => {
    expect(openOnStart(plan(`${THU}T22:00`), THU, '', 45)).toBe(true);
    expect(openOnStart(plan(`${THU}T22:30`), THU, '', 45)).toBe(false);
  });
  it('a bedtime after midnight (00:30) is the same night (review S2)', () => {
    const c = plan(`${THU}T23:00`);
    c.schedule[4] = [{ id: 'b', s: '00:30', e: '', label: 'Go to bed', kind: 'note' }];
    expect(openOnStart(c, THU, '', 45)).toBe(true);
    expect(openOnStart(c, THU, '', 120)).toBe(false);
  });
  it('another day, no start time kept, or one kept for another date: open', () => {
    expect(openOnStart(plan(`${THU}T21:15`), '2027-01-01', '07:00', 30)).toBe(true);
    expect(openOnStart(plan(), THU, '07:00', 30)).toBe(true);
    expect(openOnStart(plan('2026-12-30T21:15'), THU, '07:00', 30)).toBe(true);
  });
});

describe('why no more (re-check of M2): the reason that stopped the next workout', () => {
  const o = (x: Partial<FirstWeekIn>): FirstWeekIn => ({
    start: SAT,
    avail: ALL,
    usual: UL4,
    legs: UL,
    keys: [],
    afterHard: true,
    startOpen: true,
    ...x,
  });
  it('every day left took one: left', () => {
    const r = placeFirstWeekWhy(o({ usual: FB3, legs: FB, avail: [6, 1, 3] }));
    expect(days(r.dates)).toEqual(['Sat']);
    expect(r.limit).toEqual({ k: 'left' });
  });
  it('Sunday too would make four days in a row, more than the usual week’s two: row', () => {
    const r = placeFirstWeekWhy(o({}));
    expect(days(r.dates)).toEqual(['Sat']);
    expect(r.limit).toEqual({ k: 'row' });
  });
  it('legs on days in a row (Friday and Saturday, full body) that the usual week has too: both (set-up audit W8)', () => {
    const r = placeFirstWeekWhy(o({ start: '2027-01-01', usual: [1, 2, 3, 4, 5, 6, 0], legs: FB, avail: [5, 6] }));
    expect(days(r.dates)).toEqual(['Fri', 'Sat']);
    expect(r.limit).toEqual({ k: 'left' });
  });
  it('the long run on Sunday: a workout would move Monday’s to legs, the day after it: carry, with the key', () => {
    const key = { day: 0, long: true, name: 'long run' },
      r = placeFirstWeekWhy(o({ keys: [key] }));
    expect(r.dates).toEqual([]);
    expect(r.limit).toEqual({ k: 'carry', key });
  });
  it('legs moved to other days with no rule at risk: allowed (Wednesday, Thursday and Saturday)', () => {
    const r = placeFirstWeekWhy(o({ start: WED }));
    expect(days(r.dates)).toEqual(['Wed', 'Thu', 'Sat']);
  });
});
