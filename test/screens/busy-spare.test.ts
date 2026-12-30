// Fine-comb audit 30 Dec, M4: a Busy week said "2 workouts" but still scheduled and chased a third. Once a Busy week's
// workouts are done, the session left over is optional: not counted against the day, said to be "Nice to do", and the
// hero doesn't push it. Done anyway, it counts. Made-up data only; the clock is pinned.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { dayCounts, spareGym, timeline, weekStats } from '../../src/app/lib/dated.ts';
import { cfg, putDay, putPlan } from '../../src/app/lib/docs.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

const DAY = addD(MON, 28); // a Monday
type Screen = FunctionComponent<Record<string, unknown>>;
const S: Record<string, Screen> = {};
beforeAll(async () => {
  const load = async (file: string): Promise<Record<string, unknown>> =>
    (await import(/* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url)))) as Record<
      string,
      unknown
    >;
  S.Today = (await load('views/Today.tsx')).Today as Screen;
});
const html = (name: string, props: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(createElement(S[name] as Screen, props));
const at = (d: string, hhmm: string): void => {
  vi.setSystemTime(new Date(`${d}T${hhmm}:00`));
  setUi({ date: d, tab: 'today' });
};
/** The hero card alone. */
const hero = (): string => {
  const h = html('Today'),
    i = h.indexOf('todayhero');
  return h.slice(i, h.indexOf('</section>', i));
};
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => vi.useRealTimers());

/** Three gym days (Mon, Wed, Fri at 18:00), three workouts a week, no classes; the week of DAY planned Busy. */
function useBusyWeek(done: number[]): void {
  useDocs({}, (c) => {
    c.settings.lifts = 3;
    c.settings.pilates = 0;
    for (let d = 0; d < 7; d++) c.schedule[d] = (c.schedule[d] ?? []).filter((b) => b.kind !== 'gym');
    for (const d of [1, 3, 5])
      c.schedule[d] = [
        ...(c.schedule[d] ?? []),
        { id: `g${d}`, s: '18:00', e: '19:00', label: 'Gym session', kind: 'gym' },
      ];
    c.busy = [DAY];
  });
  for (const i of done) putDay(addD(DAY, i), { gym: { choice: 'upper', done: true } } as Day);
}
const FRI = addD(DAY, 4);
const gymRow = (d: string) => timeline(d).find((x) => x.k === 'block' && x.b.kind === 'gym');

describe('a week eased for an exam whose workouts are done (review of F1): the same', () => {
  it('gym Mon, Wed and Fri, three a week eased to two, Mon and Wed done: Friday’s session is optional', () => {
    // The exam on Friday 4 Dec, easing on: the week of 23 Nov is in its fortnight.
    const WK = '2026-11-23',
      fri = addD(WK, 4);
    useDocs({}, (c) => {
      c.settings.lifts = 3;
      c.settings.pilates = 0;
      c.settings.exam = '2026-12-04';
      c.settings.taper = true;
      for (let d = 0; d < 7; d++) c.schedule[d] = (c.schedule[d] ?? []).filter((b) => b.kind !== 'gym');
      for (const d of [1, 3, 5])
        c.schedule[d] = [
          ...(c.schedule[d] ?? []),
          { id: `g${d}`, s: '18:00', e: '19:00', label: 'Gym session', kind: 'gym' },
        ];
    });
    for (const i of [0, 2]) putDay(addD(WK, i), { gym: { choice: 'upper', done: true } } as Day);
    expect(weekStats(WK).liftTarget).toBe(2);
    expect(dayCounts(fri).train).toEqual({ done: 0, total: 0 });
    expect(gymRow(fri)).toMatchObject({ opt: true });
    at(fri, '17:50');
    expect(hero()).not.toContain('Start workout');
  });
  it('a normal week whose targets are met on other days: the gym day left over is optional too', () => {
    useBusyWeek([0, 2]);
    const c = cfg();
    c.busy = [];
    c.settings.lifts = 2;
    putPlan(c as Cfg);
    expect(dayCounts(FRI).train).toEqual({ done: 0, total: 0 });
  });
  it('a day with no gym block is never spare', () => {
    useBusyWeek([0, 2]);
    expect(spareGym(addD(DAY, 1))).toBe(false);
  });
});

describe('M4: a Busy week whose workouts are done', () => {
  it('Monday’s and Wednesday’s done: Friday’s session is optional, not counted, and the hero doesn’t push it', () => {
    useBusyWeek([0, 2]);
    expect(dayCounts(FRI).train).toEqual({ done: 0, total: 0 });
    expect(gymRow(FRI)).toMatchObject({ opt: true, done: false });
    at(FRI, '17:50');
    const h = hero();
    expect(h).not.toContain('Start workout');
    expect(h).not.toContain('Next · 18:00');
    // Still on the day, said to be optional.
    const page = html('Today');
    expect(page).toContain('Nice to do');
  });
  it('done anyway, it counts as done', () => {
    useBusyWeek([0, 2, 4]);
    expect(dayCounts(FRI).train).toEqual({ done: 1, total: 1 });
  });
  it('only one done: Friday still counts, and the hero still has it', () => {
    useBusyWeek([0]);
    expect(dayCounts(FRI).train).toEqual({ done: 0, total: 1 });
    expect(gymRow(FRI)).not.toMatchObject({ opt: true });
    at(FRI, '17:50');
    expect(hero()).toContain('Next · 18:00');
  });
  it('a normal week: the third session counts as it always did', () => {
    useBusyWeek([0, 2]);
    const c = cfg();
    c.busy = [];
    putPlan(c as Cfg);
    expect(dayCounts(FRI).train).toEqual({ done: 0, total: 1 });
  });
});
