// G3a (31 Dec, fine-comb M3 and the rest of H4): Plan week counts planned cardio as Exercise does, never offers
// "0 workouts", and offers Busy only when it changes something. Busy changes no cardio: it drops a workout (from two or
// more), halves the study target and makes habits optional, and its line says which. Made-up data only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { weekStats } from '../../src/app/lib/dated.ts';
import { cfg, putPlan } from '../../src/app/lib/docs.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { weekChoices } from '../../src/app/lib/week.ts';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { saveCardio } from '../../src/shared/model/exerciseplan.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

const docs = useDocs;
const WEEK = addD(MON, 42); // a Monday (28 Dec), the plan's seventh week, after BUSY_HABITS_FROM
type Screen = FunctionComponent<Record<string, unknown>>;
const S: Record<string, Screen> = {};
beforeAll(async () => {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/PlanWeek.tsx', import.meta.url))
  )) as Record<string, Screen>;
  S.PlanWeekPage = m.PlanWeekPage as Screen;
});
const page = (): string =>
  renderToStaticMarkup(createElement(S.PlanWeekPage as Screen))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${WEEK}T12:00:00`));
  setUi({ date: WEEK, tab: 'today', week: WEEK, sheet: null });
});
afterEach(() => vi.useRealTimers());

/** Exercise with `lifts` workouts a week (no class, no activity minutes), `runs` runs a week; no study, no habits. */
function usePlan(lifts: number, runs: number, tweak: (c: Cfg) => void = () => {}): void {
  docs({}, (c) => {
    c.settings.lifts = lifts;
    c.settings.pilates = 0;
    c.settings.brisk = 0;
    c.settings.track = { ...c.settings.track, train: true, study: false, habits: false, food: 'meals' };
    c.settings.setup = { todo: [], planner: true, nudge: true, planBy: 'times', planChosen: 'times' };
    c.habits = [];
    for (let d = 0; d < 7; d++)
      c.schedule[d] = (c.schedule[d] ?? [])
        .filter((b) => b.kind !== 'gym')
        .concat(
          lifts && [1, 3, 5].includes(d) ? [{ id: `g${d}`, s: '18:00', e: '19:00', label: 'Gym', kind: 'gym' }] : [],
        );
    tweak(c);
  });
  if (!runs) return;
  const r = saveCardio(cfg(), { ...defaultCardio(MON), acts: ['run'], perWeek: runs }, MON);
  if (!r.ok) throw new Error(r.problem);
  putPlan(r.cfg);
}
const choice = (v: string) => weekChoices(WEEK).find((x) => x.v === v);

describe('Plan week for a runner', () => {
  it('a runner with nothing else: the week’s cardio, no "0 workouts", and no Busy that would change nothing', () => {
    usePlan(0, 4);
    const n = weekStats(WEEK).cardioTarget;
    expect(n).toBeGreaterThan(0);
    expect(choice('normal')?.meta).toBe(`${n} cardio sessions`);
    expect(choice('busy')).toBeUndefined();
    expect(weekChoices(WEEK).map((x) => x.v)).toEqual(['normal', 'away']);
    const w = page();
    expect(w).not.toContain('0 workouts');
    expect(w).not.toContain('Busy');
    expect(w).toContain(`Normal ${n} cardio sessions`);
  });
  it('a runner who studies: Busy halves the study and leaves the cardio as it is', () => {
    usePlan(0, 4, (c) => {
      c.settings.track.study = true;
      c.settings.studyMin = 5;
    });
    const n = weekStats(WEEK).cardioTarget;
    expect(choice('normal')?.meta).toBe(`${n} cardio sessions · 5 h study`);
    expect(choice('busy')?.meta).toBe(`${n} cardio sessions · 2 h 30 study`);
  });
  it('a runner with habits: Busy makes them optional, and says so', () => {
    usePlan(0, 4, (c) => {
      c.settings.track.habits = true;
      c.habits = [{ k: 'hread', label: 'Read' }];
    });
    const n = weekStats(WEEK).cardioTarget;
    expect(choice('normal')?.meta).toBe(`${n} cardio sessions`);
    expect(choice('busy')?.meta).toBe(`${n} cardio sessions · habits optional`);
  });
  it('a runner’s week already planned as Busy keeps Busy on offer, checked', () => {
    usePlan(0, 4, (c) => {
      c.busy = [WEEK];
    });
    expect(choice('busy')).toBeDefined();
    expect(page()).toContain('Busy');
  });
  it('one workout a week and runs: Busy drops no workout, so it isn’t offered', () => {
    usePlan(1, 2);
    const n = weekStats(WEEK).cardioTarget;
    expect(choice('normal')?.meta).toBe(`1 workout · ${n} cardio sessions`);
    expect(choice('busy')).toBeUndefined();
  });
});

describe('the other Busy offers on Plan week, by the same rule', () => {
  const friday = (): void => {
    vi.setSystemTime(new Date(`${addD(WEEK, 4)}T12:00:00`));
    setUi({ date: addD(WEEK, 4) });
  };
  it('after "Too much": next week offered as Busy to someone who lifts, not to a runner it would change nothing for', () => {
    usePlan(3, 2);
    friday();
    A.answerWeekCheck(WEEK, 'load', 'too');
    expect(page()).toContain('Plan next week as Busy');
    usePlan(0, 4);
    friday();
    A.answerWeekCheck(WEEK, 'load', 'too');
    expect(page()).toContain('How was the load this week?');
    expect(page()).not.toContain('Plan next week as Busy');
  });
  it('"Busy next week too" only when Busy changes something next week', () => {
    usePlan(3, 2, (c) => {
      c.busy = [WEEK];
    });
    expect(page()).toContain('Busy next week too');
    usePlan(0, 4, (c) => {
      c.busy = [WEEK];
    });
    expect(page()).not.toContain('Busy next week too');
  });
});

describe('Plan week for someone who lifts and runs', () => {
  it('Normal and Busy say the workouts and the runs; Busy has a workout fewer and the same runs', () => {
    usePlan(3, 2);
    const n = weekStats(WEEK).cardioTarget;
    expect(n).toBe(2);
    expect(choice('normal')?.meta).toBe('3 workouts · 2 cardio sessions');
    expect(choice('busy')?.meta).toBe('2 workouts · 2 cardio sessions');
  });
  it('weights only: as before', () => {
    usePlan(3, 0);
    expect(choice('normal')?.meta).toBe('3 workouts');
    expect(choice('busy')?.meta).toBe('2 workouts');
  });
});
