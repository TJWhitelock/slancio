// Race plans 6a in set-up: with a goal plan in place, Exercise set-up reads the same key days as the goal sheet and
// the cards (planKeyDays), and re-running set-up keeps the goal, its runs still from the goal. Made-up people only.
import { beforeEach, describe, expect, it } from 'vitest';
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
});
