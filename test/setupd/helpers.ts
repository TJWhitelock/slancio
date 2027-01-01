// Set-up clarity (batch D): the shared set-up for its tests. A phone's storage, the clock pinned, a first run by Days and
// times, and a made-up person lifting and doing cardio. Made-up people only.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, vi } from 'vitest';
import * as F from '../../src/app/lib/flow.ts';
import { closeSheet } from '../../src/app/lib/ui.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { useDocs } from '../fixtures.ts';
import { runExp } from '../runexp.ts';

/** This phone's storage, as the tests read it. */
export const store = new Map<string, string>();
/** Each test starts on the starter plan with nothing kept, on 28 Dec 2026 at noon. */
export function freshEach(): void {
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, String(v)),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
      key: (i: number) => [...store.keys()][i] ?? null,
      get length() {
        return store.size;
      },
    });
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-28T12:00:00Z'));
    useDocs();
    F._resetFlowForTest();
  });
  afterEach(() => {
    closeSheet();
    F._resetFlowForTest();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
}
export const src = (f: string): string => readFileSync(new URL(`../../src/${f}`, import.meta.url), 'utf8');
const ALL = [0, 1, 2, 3, 4, 5, 6];
/** A first run with Your day on, with Exercise still to set up. */
export const firstRun = (more: (c: Cfg) => void = () => {}): void =>
  useDocs({}, (c) => {
    c.settings.setup = {
      todo: ['exercise'],
      planner: true,
      nudge: true,
      flow: true,
    };
    more(c);
  });
/** Rides, swims and rows answered as runs are here (design B): Regular, at it now, 30 minutes (400 m) or more today. */
export const ABLE_EXP = {
  cycle: { hist: 'regular', now: 'yes', brk: null, today: 'over' },
  swim: { hist: 'regular', now: 'yes', brk: null, today: 'over' },
  row: { hist: 'regular', now: 'yes', brk: null, today: 'over' },
} as const satisfies F.ExDraft['cardioExp'];
/** …and General fitness on "Your cardio goal" (Tom, 1 Jan: the goal is asked in set-up), so drafts written before it
 *  save as they did. */
export const FITNESS = { ...F.NO_GOAL_DRAFT, aim: 'fitness' } as const satisfies F.GoalDraft;
export const ABLE = { cardioExp: ABLE_EXP, cardioGoal: FITNESS } as const satisfies Partial<F.ExDraft>;
/** A draft's experience with the rides, swims and rows answered (ABLE) and these on top: `{}` leaves the run out. */
export const withAble = (e: F.ExDraft['cardioExp'] = {}): NonNullable<F.ExDraft['cardioExp']> => ({
  ...ABLE_EXP,
  ...e,
});
/** Weight training at a gym (some lifting, general fitness, 3 sessions of 75 min at 21:00), and runs and rides (30
 *  minutes or more, 3 to 12 months; 2 a week of 30 min, the longer one on Sunday), any day. */
export const both = (o: Partial<F.ExDraft> = {}): F.ExDraft => ({
  ...F.exDraft(),
  ...ABLE,
  cardioSet: 'no',
  gym: true,
  cardio: 'yes',
  place: 'gym',
  level: 'some',
  aim: 'general',
  lifts: 3,
  liftAvail: ALL,
  cardioAvail: ALL,
  liftMins: 75,
  gymTime: '21:00',
  cardioActs: ['run', 'cycle'],
  cardioPer: 2,
  // Each activity's count given (L3, F2: none is shared out for the person).
  cardioPerAct: { run: 1, cycle: 1 },
  cardioMins: 30,
  cardioLong: 0,
  ...o,
  // The rides, swims and rows answered, with the run's answer given here or in `o` ({} leaves it out).
  cardioExp: withAble(o.cardioExp ?? { run: runExp('30', '3to12') }),
});
/** Your day answered, as set-up asks it first for anyone planning Exercise, Study or Habits (set-up audit C2, 1 Jan):
 *  up at 07:00, to bed at 22:30, no set work hours. */
export function dayFirst(wake = '07:00', bed = '22:30'): void {
  if (F.flowView() !== 'planner') return;
  const e = F.saveArea('planner', { ...F.draftOf('planner'), wake, bed, works: false });
  if (e) throw new Error(e);
}
