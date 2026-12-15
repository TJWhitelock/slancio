// Period tracking, first version (owner, 15 Dec; Fable's review): per-day marks as stored today, "Period started" in
// Body log, cycle day and length worked out from your own dates with guards, the same cycle day's weight last cycle,
// one switch (offered when Sex is Female), and "Remove period days" with Undo. Made-up people only.
import { beforeEach, describe, expect, it } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import * as files from '../../src/app/lib/changes/files.ts';
import { cfg, readDay } from '../../src/app/lib/docs.ts';
import { cycleNow, cycleStarts, lastCycleWeight, periodOffered, periodOn } from '../../src/app/lib/period.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { useDocs } from '../fixtures.ts';

const T = '2026-12-15';
const mark = (...days: string[]): void => {
  for (const d of days) if (!readDay(d).period) A.togglePeriodOn(d);
};
const run = (start: string, n: number): string[] => Array.from({ length: n }, (_, i) => addD(start, i));

describe('cycle starts', () => {
  beforeEach(() => useDocs());
  it('are marked days with no marked day in the 10 days before', () => {
    mark(...run('2026-10-20', 5), ...run('2026-11-18', 4), ...run(T, 1));
    expect(cycleStarts(T)).toEqual(['2026-10-20', '2026-11-18', T]);
  });
  it('treat a spot a few days after a period as the same one', () => {
    mark(...run('2026-11-18', 4), '2026-11-27');
    expect(cycleStarts(T)).toEqual(['2026-11-18']);
  });
});

describe('cycle day and length', () => {
  beforeEach(() => useDocs());
  it('counts the day from the last start, with the length between the last two starts', () => {
    mark(...run('2026-10-20', 5), ...run('2026-11-18', 4));
    expect(cycleNow(T)).toEqual({ day: 28, start: '2026-11-18', length: 29 });
  });
  it('shows no day once it would pass 60, and no length with one start', () => {
    mark(...run('2026-09-01', 4));
    expect(cycleNow(T)).toEqual({ day: null, start: '2026-09-01', length: null });
    useDocs();
    expect(cycleNow(T)).toBeNull();
  });
});

describe('the same cycle day last cycle', () => {
  const weigh = (d: string, w: number): void => A.logWeight(String(w), d);
  beforeEach(() =>
    useDocs({}, (c) => {
      c.settings.track.weight = true;
    }),
  );
  it('gives last cycle’s 7-day average on the same cycle day, with weigh-ins near both days', () => {
    mark(...run('2026-10-20', 5), ...run('2026-11-18', 4));
    for (const d of run('2026-11-10', 8)) weigh(d, 63.7);
    for (const d of run('2026-12-09', 7)) weigh(d, 63.4);
    // Today is day 28; last cycle's day 28 was 16 Nov.
    expect(lastCycleWeight(T)).toEqual({ was: 63.7, day: 28 });
  });
  it('shows nothing when last cycle was outside 21–35 days, or there was no weigh-in near that day', () => {
    mark(...run('2026-10-01', 5), ...run('2026-11-18', 4));
    for (const d of run('2026-10-20', 40)) weigh(d, 63);
    expect(lastCycleWeight(T)).toBeNull();
    useDocs({}, (c) => {
      c.settings.track.weight = true;
    });
    mark(...run('2026-10-20', 5), ...run('2026-11-18', 4));
    weigh(T, 63);
    expect(lastCycleWeight(T)).toBeNull();
  });
});

describe('the switch', () => {
  it('is offered when Sex is Female, or once it is on; off unless switched on', () => {
    useDocs();
    expect(periodOn()).toBe(false);
    expect(periodOffered()).toBe(false);
    A.setSex('female');
    expect(periodOffered()).toBe(true);
    A.setSex('male');
    expect(periodOffered()).toBe(false);
    useDocs({}, (c) => {
      c.settings.show.period = true;
    });
    expect([periodOn(), periodOffered()]).toEqual([true, true]);
  });
});

describe('marking and removing', () => {
  beforeEach(() => useDocs());
  it('"Period started" marks the day, and Undo takes it off', () => {
    const undo = A.periodStarted(T);
    expect(readDay(T).period).toBe(true);
    expect(undo?.()).toBeUndefined();
    expect(readDay(T).period).toBeFalsy();
  });
  it('"Remove period days" clears every marked day, and Undo puts them back', () => {
    mark(...run('2026-11-18', 4), T);
    const undo = A.removePeriodDays();
    expect(cycleStarts(T)).toEqual([]);
    undo();
    expect(cycleStarts(T)).toEqual(['2026-11-18', T]);
    expect(cfg().settings.show.period).toBe(false);
    expect(A.anyPeriodDays()).toBe(true);
  });
  it('never sends the period switch in a profile file made for someone else (review)', () => {
    useDocs({}, (c) => {
      c.settings.show.period = true;
    });
    const prof = JSON.parse(files.profileText(T)) as {
      docs: { cfg: { data: { settings: { show: { period?: boolean } } } } };
    };
    expect(prof.docs.cfg.data.settings.show.period).toBe(false);
  });
});
