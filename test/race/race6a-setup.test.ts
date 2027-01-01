// Race plans 6a in set-up: with a goal plan in place, Exercise set-up reads the same key days as the goal sheet and
// the cards (planKeyDays), and re-running set-up keeps the goal, its runs still from the goal. Made-up people only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cfg } from '../../src/app/lib/docs.ts';
import * as exCh from '../../src/app/lib/changes/exercise.ts';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import { addD, today, wkStart } from '../../src/shared/model/dates.ts';
import { exerciseOf, legsOfPlan } from '../../src/shared/model/exerciseplan.ts';
import type { Goal } from '../../src/shared/model/goalplan.ts';
import { placeInDays, planKeyDays } from '../../src/shared/model/gymdays.ts';
import { SPLITS } from '../../src/shared/model/splits.ts';
import { useDocs as setDocs } from '../fixtures.ts';
import { ABLE, withAble } from '../setupd/helpers.ts';
import { runExp } from '../runexp.ts';

async function fresh(): Promise<void> {
  setDocs();
  F._resetFlowForTest();
  const run: FirstRun = {
    first: 'Sam',
    last: 'Kerr',
    handle: '',
    sex: 'female',
    born: '1996-03',
    areas: { exercise: true, study: false, diet: false, planner: false },
    pic: null,
  };
  const deps = {
    saveProfile: async () => true as const,
    savePic: async () => true as const,
    makePic: async () => null,
  };
  expect(await finishFirstRun(run, false, deps)).toBe(true);
}
// Get quicker (1 Jan): only it has the hard session these tests read.
const goal = (): Goal => ({
  aim: 'quicker',
  dist: 'half',
  date: addD(wkStart(today()), 7 * 15 + 6),
  days: [2, 4, 6],
  longDay: 6,
  from: 60,
  start: wkStart(today()),
});
const gymDraft = (p: Partial<F.ExDraft> = {}): F.ExDraft => ({
  ...F.exDraft(),
  ...ABLE,
  gym: true,
  lifts: 3,
  place: 'gym',
  equip: 'mix',
  level: 'some',
  aim: 'general',
  split: 'ppl3',
  liftMins: 45,
  liftAvail: [0, 1, 2, 3, 4, 5, 6],
  cardioAvail: [0, 1, 2, 3, 4, 5, 6],
  cardioSet: 'yes',
  cardioList: [{ id: 'c1', day: 3, act: 'cycle', type: 'easy', mins: 45 }],
  ...p,
});
/** Run and ride suggested, three a week, 30 minutes, the longer one on Saturday. */
const suggest = (d: F.ExDraft): F.ExDraft => ({
  ...d,
  ...ABLE,
  cardio: 'yes',
  cardioSet: 'no',
  cardioActs: ['run', 'cycle'],
  cardioPer: 3,
  cardioPerAct: { run: 2, cycle: 1 },
  cardioExp: withAble({ run: runExp('30', '1y') }),
  cardioMins: 30,
  cardioLong: 6,
});

describe('set-up with a goal plan in place', () => {
  beforeEach(() => fresh());
  afterEach(() => {
    vi.useRealTimers();
  });
  it('places the gym days round the goal’s key runs, as the goal sheet and cards do', () => {
    expect(F.saveArea('exercise', gymDraft())).toBeNull();
    const c0 = exerciseOf(cfg()).plan?.cardio;
    if (!c0) throw new Error('no cardio');
    expect(exCh.saveCardio({ ...c0, own: true, goal: goal() }).ok).toBe(true);
    F._resetFlowForTest();
    // Laid out again (a day you could lift changed), round the goal's key runs.
    const d = { ...F.draftOf('exercise'), liftAvail: [0, 1, 2, 3, 4, 5], cardioAvail: [0, 1, 2, 3, 4, 5] },
      days = F.fillExercise(d).gymDays ?? [],
      p = exerciseOf(cfg()).plan;
    const keys = planKeyDays({ fixed: p?.cardio?.fixed ?? [], goal: goal() });
    // The hard run on Tuesday and the long run on Saturday (an easy ride is no key day).
    expect(keys.map((k) => k.day)).toEqual([2, 6]);
    // By set-up's rules: the set session's day (Wednesday's ride) kept clear.
    expect(days).toEqual(placeInDays(legsOfPlan(p ?? null), [0, 1, 2, 4, 5], SPLITS.ppl3.weekdays, keys, true));
  });
  it('re-running set-up keeps the goal (set sessions changed, or cardio suggested)', () => {
    expect(F.saveArea('exercise', gymDraft())).toBeNull();
    const c0 = exerciseOf(cfg()).plan?.cardio;
    if (!c0) throw new Error('no cardio');
    expect(exCh.saveCardio({ ...c0, own: true, goal: goal() }).ok).toBe(true);
    F._resetFlowForTest();
    const d = F.draftOf('exercise');
    expect(
      F.saveArea('exercise', {
        ...d,
        // The goal plan's ride is under Cardio you like: how long you can ride is asked (M7).
        ...ABLE,
        cardioList: [...(d.cardioList ?? []), { id: 'c2', day: 5, act: 'swim', type: 'easy', mins: 30 }],
      }),
    ).toBeNull();
    expect(exerciseOf(cfg()).plan?.cardio?.goal?.dist).toBe('half');
    F._resetFlowForTest();
    expect(F.saveArea('exercise', suggest(F.draftOf('exercise')))).toBeNull();
    const after = exerciseOf(cfg()).plan?.cardio;
    expect(after?.goal?.dist).toBe('half');
    expect(after?.fixed.some((x) => x.act === 'run')).toBe(false);
    expect(defaultCardio(today()).acts).toEqual(['run']);
  });
  it('re-running set-up with no change writes nothing (suggested, then a goal plan started on the Cardio plan)', () => {
    const s = suggest(gymDraft({ gymDays: [1, 3, 4] }));
    expect(F.saveArea('exercise', s)).toBeNull();
    const c0 = exerciseOf(cfg()).plan?.cardio;
    if (!c0) throw new Error('no cardio');
    expect(exCh.saveCardio({ ...c0, own: true, goal: goal() }).ok).toBe(true);
    // What's compared: the suggested week as the goal plan keeps it (its other sessions) is the plan as it is, so
    // nothing is saved at all; a changed answer is not. Opened again, the answers are as saved.
    F._resetFlowForTest();
    const cur = exerciseOf(cfg()).plan?.cardio ?? null,
      back = F.draftOf('exercise');
    expect(F.sameSuggested(cur, F.fillCardio(F.fillExercise(back)))).toBe(true);
    // Batch G: runs and rides have a count each; a changed count is a changed answer.
    expect(F.sameSuggested(cur, F.fillCardio(F.fillExercise({ ...back, cardioPerAct: { run: 2, cycle: 2 } })))).toBe(
      false,
    );
    const history = (): string => JSON.stringify((cfg() as { history?: unknown }).history ?? null),
      plan = (): string => JSON.stringify(exerciseOf(cfg()).plan),
      h0 = history(),
      p0 = plan();
    // Another day, the same answers: nothing to write.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${addD(today(), 2)}T10:00:00`));
    expect(F.saveArea('exercise', back)).toBeNull();
    expect(plan()).toBe(p0);
    expect(history()).toBe(h0);
    F._resetFlowForTest();
    expect(F.saveArea('exercise', F.draftOf('exercise'))).toBeNull();
    expect(plan()).toBe(p0);
    expect(history()).toBe(h0);
  });
});
