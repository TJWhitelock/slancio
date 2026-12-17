// The numbers on the Progress screen, and the reminders on Today.
import { describe, it, expect } from 'vitest';
import { reminders, MEASURE_EVERY } from '../../src/app/lib/reminders.ts';
import { change, macroBars, rangeStart, targets, totals, weeksIn, weightSeries } from '../../src/app/lib/stats.ts';
import type { Body, Day } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';
import type { Cfg } from '../../src/shared/model/types.ts';

const days: Record<string, Day> = {
  '2026-11-16': {
    t: { s: { m: 90, k: 'study', l: 'Study' }, a: { m: 0, k: 'routine', l: 'Wake up' } },
    gym: { choice: 'lowerA', done: true },
    meals: { lunch: { id: 'l1', n: 'Wrap', kcal: 450, p: 95, done: true } },
    w: 60,
    brisk: 30,
  },
  '2026-11-17': {
    gym: { choice: 'pilates', done: true },
    meals: { lunch: { id: 'l1', n: 'Wrap', kcal: 450, p: 20, done: true } },
  },
  '2026-11-18': {
    extra: [{ id: 'x', label: 'Extra study', kind: 'study', mins: 30, s: '', e: '', done: true }],
    w: 59,
  },
};

describe('totals for a range', () => {
  it('counts lifts, classes, study, protein days and ticks inside the range only', () => {
    useDocs({ ...days, '2026-10-01': { brisk: 999 } });
    expect(totals(MON, '2026-11-18')).toEqual({
      lifts: 1,
      classes: 1,
      studyMin: 120,
      proteinDays: 1, // 95 g is over 90% of the 100 g target; 20 g is not
      loggedDays: 2,
      brisk: 30,
      ticks: 3,
    });
  });
  it('shares weekly targets out by the days in range, and skips days before the plan started', () => {
    useDocs();
    expect(targets(MON, '2026-11-22')).toMatchObject({ lifts: 3, classes: 1 });
    expect(targets('2026-11-09', '2026-11-22')).toMatchObject({ lifts: 3 }); // the week before the plan counts nothing
  });
});

describe('ranges and series', () => {
  it('starts "Month" 30 days back (today included), and "All" at the plan start', () => {
    useDocs(days);
    expect(rangeStart('1m', '2026-12-20')).toBe('2026-11-21');
    expect(rangeStart('all', '2026-11-22')).toBe(MON);
    expect(weeksIn('2026-11-18', '2026-11-30')).toEqual(['2026-11-16', '2026-11-23', '2026-11-30']);
  });
  it('plots weigh-ins by days since the range starts', () => {
    useDocs(days);
    expect(weightSeries(MON, '2026-11-22').dots).toEqual([
      { x: 0, y: 60 },
      { x: 2, y: 59 },
    ]);
  });
  it('averages a macro only over days with food logged', () => {
    useDocs(days);
    const [week] = macroBars(['2026-11-16'], 'p');
    expect(week?.v).toBe(Math.round((95 + 20) / 2));
  });
  it('says the change in plain words', () => {
    expect(change(60, 59.2, ' kg')).toBe('Down 0.8 kg');
    expect(change(70, 70, ' cm')).toBe('No change');
    expect(change(undefined, 1, ' cm')).toBeNull();
  });
});

describe('Today reminders', () => {
  const log = (meas: Body['meas'], photos: string[] = []): Body => ({ meas, photos, bloods: [], checks: {} });
  // Measurements and photos are opt-in (off for new plans); these tests switch them on.
  const bodyOn = (c: Cfg): void => {
    c.settings.track.body = true;
  };
  it('asks for starting measurements and photos, and the getting-started list early on', () => {
    useDocs({}, bodyOn);
    expect(reminders('2026-11-18', true).map((r) => r.k)).toEqual(['start', 'meas', 'photo']);
    expect(reminders('2026-11-18', false).map((r) => r.k)).toEqual(['meas', 'photo']);
  });
  it(`asks for measurements again ${MEASURE_EVERY} days after the last ones, on a weigh-in day (16 Dec)`, () => {
    useDocs({}, bodyOn, log([{ d: MON, waist: 70, hips: 95 }], ['2026-12-01']));
    expect(reminders('2026-12-13', false).map((r) => r.k)).toEqual([]);
    // 28 days on is a Monday, one of the plan's weigh-in days (Mon, Wed, Fri).
    expect(reminders('2026-12-14', false)).toEqual([{ k: 'meas', first: false }]);
    // Tuesday isn't a weigh-in day: it waits for Wednesday.
    expect(reminders('2026-12-15', false)).toEqual([]);
    expect(reminders('2026-12-16', false)).toEqual([{ k: 'meas', first: false }]);
  });
  it("shows the plan's check-in cards for their weeks until dismissed", () => {
    const card = { k: 'wk4', from: 4, to: 5, title: 'Check in', text: '', list: [], go: '' as const };
    useDocs({}, (c) => void c.cards.push(card), log([{ d: '2026-12-07', waist: 70, hips: 95 }], ['2026-12-07']));
    expect(reminders('2026-12-07', false)).toEqual([{ k: 'card', card }]); // week 4
    expect(reminders('2026-11-30', false)).toEqual([]); // week 3
  });
});
