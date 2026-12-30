// F4, L4 (fine-comb audit, 30 Dec): "Log something else" offers what set sessions do (Running, Cycling, Swimming,
// Rowing, A class, Walking and Something else), Something else takes a name as a set session's does, and a walk or
// something else logged counts as a set session of that kind does once ticked off. Made-up data only.
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { activityOn } from '../../src/app/lib/activity.ts';
import { activityMins } from '../../src/app/lib/activemins.ts';
import { cardioCsv } from '../../src/app/lib/csv.ts';
import { dayCounts } from '../../src/app/lib/plan.ts';
import { cfg, putPlan, readDay } from '../../src/app/lib/docs.ts';
import { cardioPlannedOn } from '../../src/app/lib/exercise.ts';
import { saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { cleanLog, defaultCardio, longestBefore, MAX_EXTRA_NAME, tickLog } from '../../src/shared/model/cardio.ts';
import { MON, useDocs } from '../fixtures.ts';

// The sheets are .tsx, read the way the other screen tests read them (the test build has no JSX).
let CardioLogSheet: FunctionComponent<{ d: string; id: string }>;
let addPaths: (d: string) => { l: string; meta: string }[];
beforeAll(async () => {
  const dir = '../../src/app/components/sheets/';
  ({ CardioLogSheet } = (await import(`${dir}cardio.tsx`)) as { CardioLogSheet: typeof CardioLogSheet });
  ({ addPaths } = (await import(`${dir}day.tsx`)) as { addPaths: typeof addPaths });
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${MON}T20:00:00`));
});
afterEach(() => vi.useRealTimers());

function ok<T>(r: { ok: true; cfg: T } | { ok: false; problem: string }): T {
  if (!r.ok) throw new Error(r.problem);
  return r.cfg;
}
const DAY = '2026-12-21';
const text = (h: string): string =>
  h
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

describe('L4: the list matches set sessions', () => {
  it('What you did: Running, Cycling, Swimming, Rowing, A class, Walking, Something else', () => {
    useDocs();
    const h = renderToStaticMarkup(createElement(CardioLogSheet, { d: MON, id: 'x1' })),
      group = /<div[^>]*role="radiogroup"[^>]*aria-label="What you did"[\s\S]*?<\/div>/.exec(h)?.[0] ?? '';
    expect(group).not.toBe('');
    expect(text(group)).toBe('Running Cycling Swimming Rowing A class Walking Something else');
  });
  it('the + sheet’s Exercise row names them', () => {
    useDocs();
    expect(addPaths(MON).find((x) => x.l === 'Exercise')?.meta).toBe(
      'A run, swim, ride, walk, class or something else',
    );
  });
});

describe('L4: Something else keeps its name', () => {
  it('a log of something else keeps a name (trimmed, up to the set session’s length); nothing else does', () => {
    expect(cleanLog({ id: 'x1', act: 'other', mins: 60, name: '  Five-a-side ' })).toEqual({
      id: 'x1',
      act: 'other',
      mins: 60,
      name: 'Five-a-side',
    });
    expect(cleanLog({ id: 'x1', act: 'other', name: 'x'.repeat(60) })?.name).toBe('x'.repeat(MAX_EXTRA_NAME));
    expect(cleanLog({ id: 'x1', act: 'other', name: '   ' })).toEqual({ id: 'x1', act: 'other' });
    expect(cleanLog({ id: 'x1', act: 'walk', name: 'Hike' })).toEqual({ id: 'x1', act: 'walk' });
    expect(cleanLog({ id: 'x1', act: 'other', name: 7 })).toEqual({ id: 'x1', act: 'other' });
  });
  it('saving again without a name keeps the one given; a new name replaces it; an empty one clears it', () => {
    const one = tickLog([], { id: 'x1', act: 'other' }, { mins: 60, name: 'Five-a-side' }) ?? [];
    expect(one[0]?.name).toBe('Five-a-side');
    expect(tickLog(one, { id: 'x1', act: 'other' }, { mins: 70 })?.[0]).toEqual({
      id: 'x1',
      act: 'other',
      mins: 70,
      name: 'Five-a-side',
    });
    expect(tickLog(one, { id: 'x1', act: 'other' }, { mins: 70, name: 'Hike' })?.[0]?.name).toBe('Hike');
    expect(tickLog(one, { id: 'x1', act: 'other' }, { mins: 70, name: null })?.[0]?.name).toBeUndefined();
  });
  it('logged from the sheet’s action, it shows by its name in History and the cardio export', () => {
    useDocs();
    expect(A.logCardio(MON, { id: 'x1', act: 'other' }, { mins: 60, km: null, at: null, name: 'Five-a-side' })).toBe(
      true,
    );
    expect(readDay(MON).cardio).toEqual([{ id: 'x1', act: 'other', mins: 60, name: 'Five-a-side' }]);
    expect(activityOn(MON, MON).find((x) => x.kind === 'cardio')).toMatchObject({ title: 'Five-a-side', sub: '1 h' });
    expect(cardioCsv().split('\r\n')[1]).toBe(`${MON},Five-a-side,60,,,`);
  });
});

describe('L4: a walk or something else logged counts as a set session of that kind does', () => {
  it('the day’s ticks, activity minutes and the 30-day longest read the same as a set walk and a set Other ticked', () => {
    // A Monday with activity minutes (from 14 December).
    vi.setSystemTime(new Date(`${DAY}T20:00:00`));
    // The day with neither: the baseline both are counted from.
    useDocs();
    const none = dayCounts(DAY);
    // A set walk (30 min) and a set Other (60 min) on Monday in your own week, both ticked off.
    putPlan(
      ok(
        saveCardio(
          cfg(),
          {
            ...defaultCardio(DAY),
            // A suggested week of runs (none on Monday), with the two set sessions beside it.
            days: [3],
            perWeek: 1,
            extra: [
              { id: 'e1', act: 'walk', type: 'easy', days: [1], mins: 30 },
              { id: 'e2', act: 'other', type: 'easy', days: [1], mins: 60, name: 'Football' },
            ],
          },
          DAY,
        ),
      ),
    );
    expect(cardioPlannedOn(DAY).map((s) => s.act)).toEqual(['walk', 'other']);
    for (const s of cardioPlannedOn(DAY))
      expect(
        A.logCardio(DAY, { id: s.id, act: s.act, type: s.type }, { mins: s.mins ?? null, km: null, at: null }),
      ).toBe(true);
    const set = { counts: dayCounts(DAY), mins: activityMins(readDay(DAY), DAY) };
    // The same two done from Log something else, with nothing planned.
    useDocs();
    expect(A.logCardio(DAY, { id: 'x1', act: 'walk' }, { mins: 30, km: null, at: null })).toBe(true);
    expect(A.logCardio(DAY, { id: 'x2', act: 'other' }, { mins: 60, km: null, at: null, name: 'Football' })).toBe(true);
    const logged = { counts: dayCounts(DAY), mins: activityMins(readDay(DAY), DAY) };
    expect(logged.mins).toBe(90);
    expect(logged.mins).toBe(set.mins);
    // Two more ticks, both done, either way.
    expect([logged.counts.done - none.done, logged.counts.total - none.total]).toEqual([2, 2]);
    expect([set.counts.done - none.done, set.counts.total - none.total]).toEqual([2, 2]);
    // Neither is your longest run, ride, swim or row (C8), set or not.
    expect(longestBefore('2026-12-22', (d) => readDay(d).cardio)).toBeNull();
  });
});
