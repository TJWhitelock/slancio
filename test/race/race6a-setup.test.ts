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
import { placeGym, planKeyDays } from '../../src/shared/model/gymdays.ts';
import { useDocs as setDocs } from '../fixtures.ts';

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
    planBy: 'days',
    pic: null,
  };
  const deps = {
    saveProfile: async () => true as const,
    savePic: async () => true as const,
    makePic: async () => null,
  };
  expect(await finishFirstRun(run, false, deps)).toBe(true);
}
const goal = (): Goal => ({
  dist: 'half',
  date: addD(wkStart(today()), 7 * 15 + 6),
  days: [2, 4, 6],
  longDay: 6,
  from: 60,
  start: wkStart(today()),
});
const gymDraft = (p: Partial<F.ExDraft> = {}): F.ExDraft => ({
  ...F.exDraft(),
  gym: true,
  lifts: 3,
  place: 'gym',
  equip: 'mix',
  level: 'some',
  aim: 'general',
  split: 'ppl3',
  cardio: 'yes',
  cardioWay: 'own',
  cardioList: [{ id: 'c1', day: 3, act: 'cycle', type: 'easy', mins: 45 }],
  ...p,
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
    const d = F.draftOf('exercise'),
      pl = F.gymPlacement(d),
      p = exerciseOf(cfg()).plan;
    const keys = planKeyDays({ fixed: p?.cardio?.fixed ?? [], goal: goal() });
    // The hard run on Tuesday and the long run on Saturday (an easy ride is no key day).
    expect(keys.map((k) => k.day)).toEqual([2, 6]);
    expect(pl?.days).toEqual(placeGym(legsOfPlan(p ?? null), pl?.days ?? [], keys, !!d.gymDays, true).days);
  });
  it('re-running set-up keeps the goal (own list changed, or Suggest picked)', () => {
    expect(F.saveArea('exercise', gymDraft())).toBeNull();
    const c0 = exerciseOf(cfg()).plan?.cardio;
    if (!c0) throw new Error('no cardio');
    expect(exCh.saveCardio({ ...c0, own: true, goal: goal() }).ok).toBe(true);
    F._resetFlowForTest();
    const d = F.draftOf('exercise');
    expect(
      F.saveArea('exercise', {
        ...d,
        cardioList: [...(d.cardioList ?? []), { id: 'c2', day: 5, act: 'swim', type: 'easy', mins: 30 }],
      }),
    ).toBeNull();
    expect(exerciseOf(cfg()).plan?.cardio?.goal?.dist).toBe('half');
    F._resetFlowForTest();
    const s = {
      ...F.draftOf('exercise'),
      cardioWay: 'suggest' as const,
      cardioSet: 'no' as const,
      cardioActs: ['run' as const, 'cycle' as const],
      cardioPer: 3,
      cardioRun: '30' as const,
      cardioRunFor: '1y' as const,
      cardioUsual: { run: { mins: 30 }, cycle: { mins: 45 } },
    };
    expect(F.saveArea('exercise', s)).toBeNull();
    const after = exerciseOf(cfg()).plan?.cardio;
    expect(after?.goal?.dist).toBe('half');
    expect(after?.fixed.some((x) => x.act === 'run')).toBe(false);
    expect(defaultCardio(today()).acts).toEqual(['run']);
  });
  it('re-running set-up with no change writes nothing (Suggest, then a goal plan started on the Cardio plan)', () => {
    const s = {
      ...gymDraft(),
      cardioWay: 'suggest' as const,
      cardioSet: 'no' as const,
      cardioActs: ['run' as const, 'cycle' as const],
      cardioPer: 3,
      cardioRun: '30' as const,
      cardioRunFor: '1y' as const,
      cardioUsual: { run: { mins: 30 }, cycle: { mins: 45 } },
      gymDays: [1, 3, 4],
    };
    expect(F.saveArea('exercise', s)).toBeNull();
    const c0 = exerciseOf(cfg()).plan?.cardio;
    if (!c0) throw new Error('no cardio');
    expect(exCh.saveCardio({ ...c0, own: true, goal: goal() }).ok).toBe(true);
    // What's compared: the suggested week as the goal plan keeps it (its other sessions) is the plan as it is, so
    // nothing is saved at all; a changed answer is not.
    const cur = exerciseOf(cfg()).plan?.cardio ?? null;
    expect(F.sameSuggested(cur, F.draftCardio(s))).toBe(true);
    expect(F.sameSuggested(cur, F.draftCardio({ ...s, cardioUsual: { run: { mins: 30 }, cycle: { mins: 60 } } }))).toBe(
      false,
    );
    const history = (): string => JSON.stringify((cfg() as { history?: unknown }).history ?? null),
      plan = (): string => JSON.stringify(exerciseOf(cfg()).plan),
      h0 = history(),
      p0 = plan();
    // Another day, the same answers: nothing to write.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${addD(today(), 2)}T10:00:00`));
    expect(F.saveArea('exercise', s)).toBeNull();
    expect(plan()).toBe(p0);
    expect(history()).toBe(h0);
    F._resetFlowForTest();
    expect(F.saveArea('exercise', F.draftOf('exercise'))).toBeNull();
    expect(plan()).toBe(p0);
    expect(history()).toBe(h0);
  });
});
