// Busy in a first, part week (31 Dec loose ends, item 2): the first week's workouts are the gym days planned from the
// start, and Busy takes one off that (above 1), as it takes one off the workouts a whole week would have. Before, the
// one Busy took off the whole week's target was lost to the cap, so Busy dropped nothing and Plan week hid it. Today's
// session left over once the week's target is met (spareGym) reads the same first-week figure. Made-up data only; the
// clock is pinned.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { firstWeekStats, spareGym, weekScore, weekStats } from '../../src/app/lib/dated.ts';
import { putDay } from '../../src/app/lib/docs.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { busyChanges, weekChoices } from '../../src/app/lib/week.ts';
import { addD } from '../../src/shared/model/dates.ts';
import type { Block, Day } from '../../src/shared/model/types.ts';
import { useDocs } from '../fixtures.ts';

const MON = '2027-01-04',
  WED = addD(MON, 2),
  FRI = addD(MON, 4),
  SUN = addD(MON, 6);
const gym: Block = { id: 'g', s: '18:30', e: '19:30', label: 'Gym session', kind: 'gym' };

type Screen = FunctionComponent<Record<string, unknown>>;
let PlanWeekPage: Screen;
beforeAll(async () => {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/PlanWeek.tsx', import.meta.url))
  )) as Record<string, Screen>;
  PlanWeekPage = m.PlanWeekPage as Screen;
});
beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }));
afterEach(() => vi.useRealTimers());

/** Weights only, `lifts` a week, a gym block on `days` (0 Sunday), the plan starting `start`; Busy when `busy`. */
function usePlan(start: string, days: number[], lifts: number, busy = false): void {
  vi.setSystemTime(new Date(`${start}T09:00:00`));
  useDocs({}, (c) => {
    c.settings.start = start;
    c.settings.lifts = lifts;
    c.settings.pilates = 0;
    c.settings.studyMin = 0;
    c.settings.brisk = 0;
    c.settings.track = { ...c.settings.track, train: true, study: false, habits: false, food: 'off' };
    for (let d = 0; d < 7; d++) c.schedule[d] = days.includes(d) ? [{ ...gym }] : [];
    c.busy = busy ? [MON] : [];
  });
  setUi({ date: start, week: start, tab: 'today', sheet: null });
}
const lifts = (d: string, busy: boolean): number => firstWeekStats(weekStats(d, busy), busy).liftTarget;

describe('the first week’s workouts, normal and Busy', () => {
  // [gym days, workouts a week, start, normal, busy]
  const rows: [string, number[], number, string, number, number][] = [
    ['Mon Wed Fri', [1, 3, 5], 3, WED, 2, 1],
    ['Mon Wed Fri', [1, 3, 5], 3, FRI, 1, 1],
    ['Mon Wed Fri', [1, 3, 5], 3, SUN, 0, 0],
    ['Mon Tue Thu Fri', [1, 2, 4, 5], 4, WED, 2, 1],
    ['Mon Tue Thu Fri', [1, 2, 4, 5], 4, FRI, 1, 1],
    ['Mon Tue Thu Fri', [1, 2, 4, 5], 4, SUN, 0, 0],
    ['Mon Wed Fri Sat', [1, 3, 5, 6], 4, WED, 3, 2],
    ['Mon Wed Fri Sat', [1, 3, 5, 6], 4, FRI, 2, 1],
    ['Mon Wed Fri Sat', [1, 3, 5, 6], 4, SUN, 0, 0],
    // A whole week, as before: Busy takes one off.
    ['Mon Wed Fri', [1, 3, 5], 3, MON, 3, 2],
  ];
  for (const [name, days, n, start, normal, busy] of rows)
    it(`${name}, ${n} a week, from ${start}: ${normal} workouts, ${busy} when Busy; Busy offered only if it drops one`, () => {
      usePlan(start, days, n);
      expect(lifts(start, false)).toBe(normal);
      expect(lifts(start, true)).toBe(busy);
      expect(busyChanges(start)).toBe(busy < normal);
      expect(weekChoices(start).some((x) => x.v === 'busy')).toBe(busy < normal);
    });
  it('Plan week, Mon Wed Fri from Wednesday: Normal 2 workouts, Busy 1 workout', () => {
    usePlan(WED, [1, 3, 5], 3);
    const [normal, busy] = weekChoices(WED);
    expect(normal?.meta).toBe('2 workouts');
    expect(busy?.v).toBe('busy');
    expect(busy?.meta).toBe('1 workout');
    const words = renderToStaticMarkup(createElement(PlanWeekPage)).replace(/<[^>]+>/g, ' ');
    expect(words).toMatch(/Busy\s+1 workout/);
  });
  it('planned Busy, the week’s pages and its score count 1 workout, and Wednesday’s done meets it', () => {
    usePlan(WED, [1, 3, 5], 3, true);
    putDay(WED, { gym: { choice: 'upper', done: true } } as Day);
    expect(firstWeekStats(weekStats(WED)).liftTarget).toBe(1);
    vi.setSystemTime(new Date(`${FRI}T09:00:00`));
    const sc = weekScore(FRI, FRI);
    expect(sc?.parts.find((x) => x.k === 'lifts')).toMatchObject({ done: 1, of: 1 });
  });
  it('planned Busy from Wednesday, Wednesday done: Friday’s workout is the one left over (optional)', () => {
    usePlan(WED, [1, 3, 5], 3, true);
    putDay(WED, { gym: { choice: 'upper', done: true } } as Day);
    vi.setSystemTime(new Date(`${FRI}T09:00:00`));
    expect(spareGym(FRI)).toBe(true);
  });
  it('a normal first week from Wednesday, Wednesday done: Friday’s workout still counts', () => {
    usePlan(WED, [1, 3, 5], 3);
    putDay(WED, { gym: { choice: 'upper', done: true } } as Day);
    vi.setSystemTime(new Date(`${FRI}T09:00:00`));
    expect(spareGym(FRI)).toBe(false);
  });
});
