// Busy in a first, part week (31 Dec loose ends, item 2): the first week's workouts are the gym days planned from the
// start, and Busy takes one off that (above 1), as it takes one off the workouts a whole week would have. Before, the
// one Busy took off the whole week's target was lost to the cap, so Busy dropped nothing and Plan week hid it. Today's
// session left over once the week's target is met (spareGym) reads the same first-week figure. Made-up data only; the
// clock is pinned.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { firstWeekStats, isFrozen, spareGym, weekScore, weekStats } from '../../src/app/lib/dated.ts';
import { cfg, putDay, putPlan } from '../../src/app/lib/docs.ts';
import { judgeFor } from '../../src/app/lib/changes/dated.ts';
import * as plan from '../../src/app/lib/changes/plan.ts';
import { compactHistory } from '../../src/app/lib/history.ts';
import { CLASS_ID } from '../../src/shared/model/defaults.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { busyChanges, weekChoices } from '../../src/app/lib/week.ts';
import { addD } from '../../src/shared/model/dates.ts';
import type { Block, Cfg, Day } from '../../src/shared/model/types.ts';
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

/** Weights only, `lifts` a week, a gym block on `days` (0 Sunday), the plan starting `start`; Busy when `busy`;
 *  `more` changes the plan further. */
function usePlan(start: string, days: number[], lifts: number, busy = false, more: (c: Cfg) => void = () => {}): void {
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
    more(c);
  });
  setUi({ date: start, week: start, tab: 'today', sheet: null });
}
const lifts = (d: string, busy: boolean): number => firstWeekStats(weekStats(d, busy)).liftTarget;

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
  it('a first week eased for an exam drops one as Busy does: Mon Wed Fri from Wednesday, 1 workout', () => {
    // The exam on Thursday 14 Jan, easing on: the whole week of 4 Jan is in its fortnight.
    usePlan(WED, [1, 3, 5], 3, false, (c) => {
      c.settings.exam = addD(MON, 10);
      c.settings.taper = true;
    });
    expect(firstWeekStats(weekStats(WED)).liftTarget).toBe(1);
    // A whole week eased the same way: 2 of 3.
    usePlan(MON, [1, 3, 5], 3, false, (c) => {
      c.settings.exam = addD(MON, 10);
      c.settings.taper = true;
    });
    expect(firstWeekStats(weekStats(MON)).liftTarget).toBe(2);
  });
  it('a Busy first week compacted into the ledger keeps 1 workout, and its score', () => {
    usePlan(WED, [1, 3, 5], 3, true);
    putDay(WED, { gym: { choice: 'upper', done: true } } as Day);
    // A change a fortnight on, which compaction then drops, freezing the weeks before it.
    vi.setSystemTime(new Date(`${addD(MON, 14)}T09:00:00`));
    expect(plan.setNumSetting('protein', '120')).toBe(true);
    const t = addD(MON, 200);
    vi.setSystemTime(new Date(`${t}T09:00:00`));
    const before = weekScore(SUN, t);
    expect(before?.parts.find((x) => x.k === 'lifts')).toMatchObject({ done: 1, of: 1 });
    putPlan(compactHistory(cfg(), judgeFor(t), { from: WED, today: t, target: 0 }));
    expect(isFrozen(WED)).toBe(true);
    expect(firstWeekStats(weekStats(WED)).liftTarget).toBe(1);
    expect(weekScore(SUN, t)).toEqual(before);
  });
  it('Today’s left-over workout reads the first week’s classes as the pages do: a class done meets its share', () => {
    // From Friday, gym Monday to Saturday, 1 workout and 2 classes a week: the first week's share is 1 of each.
    usePlan(FRI, [1, 2, 3, 4, 5, 6], 1, false, (c) => {
      c.settings.pilates = 2;
    });
    putDay(FRI, { gym: { choice: 'upper', done: true } } as Day);
    putDay(SUN, { gym: { choice: CLASS_ID, done: true } } as Day);
    expect(firstWeekStats(weekStats(FRI))).toMatchObject({ liftTarget: 1, classTarget: 1 });
    vi.setSystemTime(new Date(`${addD(MON, 5)}T09:00:00`));
    expect(spareGym(addD(MON, 5))).toBe(true);
  });
  it('a normal first week from Wednesday, Wednesday done: Friday’s workout still counts', () => {
    usePlan(WED, [1, 3, 5], 3);
    putDay(WED, { gym: { choice: 'upper', done: true } } as Day);
    vi.setSystemTime(new Date(`${FRI}T09:00:00`));
    expect(spareGym(FRI)).toBe(false);
  });
});
