// Readiness review batch A (23 Dec): a plan made mid-week says nothing untrue in its first week. Made-up data only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as F from '../../src/app/lib/flow.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { liftPlan, weekPlan } from '../../src/app/lib/dated.ts';
import { cardioWeekOf } from '../../src/app/lib/exercise.ts';
import { endFlow, setNumSetting } from '../../src/app/lib/changes/plan.ts';
import { useDocs } from '../fixtures.ts';
import { runExp } from '../runexp.ts';

const docs = useDocs;

const WED = '2026-12-23',
  FRI = '2026-12-25';
const at = (d: string): void => {
  vi.setSystemTime(new Date(`${d}T12:00:00`));
};
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  at(WED);
});
afterEach(() => vi.useRealTimers());

/** A first run on WED with Exercise only, then Exercise set up from the draft. */
async function newPlan(d: Partial<F.ExDraft>): Promise<void> {
  docs();
  const { finishFirstRun } = await import('../../src/app/lib/firstrun.ts');
  F._resetFlowForTest();
  expect(
    await finishFirstRun(
      {
        first: 'Sam',
        last: '',
        handle: '',
        sex: 'female',
        born: '1996-03',
        areas: { exercise: true, study: false, diet: false, planner: false },
        pic: null,
      },
      false,
      { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null },
    ),
  ).toBe(true);
  // Your week (27 Dec; G5): the days you could lift and each workout's length are asked too.
  expect(
    F.saveArea('exercise', {
      ...F.exDraft(),
      cardioSet: 'no',
      liftAvail: [1, 2, 3, 4, 5, 6, 0],
      cardioAvail: [1, 2, 3, 4, 5, 6, 0],
      liftMins: 45,
      ...d,
    } as F.ExDraft),
  ).toBeNull();
}
const gym: Partial<F.ExDraft> = {
  cardio: 'no',
  gym: true,
  lifts: 3,
  place: 'gym',
  equip: 'mix',
  level: 'new',
  aim: 'general',
  split: 'fb3',
};
const runs: Partial<F.ExDraft> = {
  cardio: 'yes',
  cardioWay: 'suggest',
  cardioSet: 'no',
  cardioActs: ['run'],
  cardioExp: { run: runExp('5') },
  cardioGoal: { ...F.NO_GOAL_DRAFT, aim: 'fitness' },
  cardioPer: 2,
};

describe('B1. a new plan’s first week counts its workouts', () => {
  it('a gym plan made on a Wednesday has its workouts a week that week', async () => {
    await newPlan(gym);
    expect(cfg().settings.lifts).toBe(3);
    expect(weekPlan(WED).settings.lifts).toBe(3);
    expect(liftPlan(WED, 7).lifts).toBe(3);
  });
  it('with running too', async () => {
    await newPlan({ ...gym, ...runs, split: 'fb2', lifts: 2 });
    expect(weekPlan(WED).settings.lifts).toBe(2);
  });
  it('a target raised later in the first week still takes effect from the next week', async () => {
    await newPlan(gym);
    endFlow();
    at(FRI);
    setNumSetting('lifts', '4');
    expect(cfg().settings.lifts).toBe(4);
    expect(weekPlan(FRI).settings.lifts).toBe(3);
  });
});

describe('R6. a cardio plan made this week is not “changed”', () => {
  it('no “Your plan changed on …” in the week it was made', async () => {
    await newPlan(runs);
    const w = cardioWeekOf(WED);
    expect(w).not.toBeNull();
    expect(w?.changed).toBeUndefined();
  });
});
