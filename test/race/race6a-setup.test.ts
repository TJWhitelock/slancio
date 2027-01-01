// Race plans 6a in set-up: with a goal plan in place, Exercise set-up reads the same key days as the goal sheet and
// the cards (planKeyDays), and re-running set-up keeps the goal, its runs still from the goal. Made-up people only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cfg } from '../../src/app/lib/docs.ts';
import * as exCh from '../../src/app/lib/changes/exercise.ts';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import { addD, today, wkStart } from '../../src/shared/model/dates.ts';
import { exerciseOf } from '../../src/shared/model/exerciseplan.ts';
import type { Goal } from '../../src/shared/model/goalplan.ts';
import { planKeyDays } from '../../src/shared/model/gymdays.ts';
import { useDocs as setDocs } from '../fixtures.ts';
import { ABLE, FITNESS, withAble } from '../setupd/helpers.ts';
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
  // A goal in place stays while set-up says it (Your cardio goal, 1 Jan); none yet: General fitness.
  cardioGoal: d.cardioGoal ?? FITNESS,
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
    // Laid out again (a day you could lift changed), round the goal's key runs: the goal as set-up now asks it (Your
    // cardio goal, 1 Jan), opened with the plan's answers.
    const d = { ...F.draftOf('exercise'), liftAvail: [0, 1, 2, 3, 4, 5] },
      f = F.fillExercise(d),
      days = f.gymDays ?? [],
      p = exerciseOf(cfg()).plan;
    expect(d.cardioGoal).toMatchObject({ aim: 'quicker', dist: 'half', dated: 'date', from: '60' });
    const g = F.fillCardio(f).goal;
    expect(g?.dist).toBe('half');
    const keys = planKeyDays({ fixed: p?.cardio?.fixed ?? [], goal: g });
    // The weights keep off the key runs' days (the set session's day, Wednesday's ride, too); the legs rules round
    // them are placeInDays' (test/setupd/spread-legs.test.ts).
    expect(keys.length).toBeGreaterThan(0);
    for (const k of keys) expect(days).not.toContain(k.day);
    expect(days).not.toContain(3);
  });
  it('re-running set-up keeps the goal while set-up says it (or cardio suggested)', () => {
    expect(F.saveArea('exercise', gymDraft())).toBeNull();
    const c0 = exerciseOf(cfg()).plan?.cardio;
    if (!c0) throw new Error('no cardio');
    expect(exCh.saveCardio({ ...c0, own: true, goal: goal() }).ok).toBe(true);
    F._resetFlowForTest();
    const d = F.draftOf('exercise');
    expect(
      F.saveArea('exercise', {
        ...d,
        // The goal plan's ride is under Cardio you like: its experience is asked (M7, design B).
        // A plan made before the experience answers asks them again (beta).
        cardioExp: withAble({ ...d.cardioExp, run: runExp('30', '1y') }),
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
    const back = F.draftOf('exercise');
    // Set-up opens with the goal's answers (decision 4): the same answers keep that goal as it is.
    expect(back.cardioGoal?.dist).toBe('half');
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
