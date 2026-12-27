// First run phase 2 (15 Dec): Today's one-off check of what a plan made before the set-up flow was filled in with.
// Made-up people only.
import { beforeEach, describe, expect, it } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { checkItems, showCheck } from '../../src/app/lib/checkthese.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { finishFirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { useDocs } from '../fixtures.ts';

const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };

describe('a plan made from the old starting point', () => {
  beforeEach(() => useDocs());
  it('lists what of it is still there, each with where it is changed', () => {
    // The targets only with Track macros (18 Dec): the old plan ticks meals, so there are none to check.
    expect(showCheck().map((x) => [x.k, x.page])).toEqual([
      ['diet', 'nutrition'],
      ['brisk', 'exercise'],
      ['workouts', 'programme'],
    ]);
  });
  it('lists no starter meals: since food rework PR 3 the Meals editor changes nothing on screen', () => {
    useDocs({}, (c) => {
      c.settings.track.food = 'meals';
    });
    expect(checkItems().map((x) => x.k)).not.toContain('meals');
    expect(checkItems().map((x) => x.page)).not.toContain('meals');
  });
  it('starter meals still mark a plan from the old starting point, so its other things are listed', () => {
    useDocs({}, (c) => {
      c.settings.track.food = 'meals';
      c.settings.track.train = false;
    });
    expect(showCheck().map((x) => x.k)).toEqual(['diet', 'brisk']);
  });
  it('goes for good once these are right, on every phone (kept with the plan)', () => {
    A.checkedDefaults('diet targets');
    expect(showCheck()).toEqual([]);
    expect(checkItems().length).toBeGreaterThan(0);
  });
  it('steps and brisk walking only while daily habits are tracked (their page shows them only then)', () => {
    useDocs({}, (c) => {
      c.settings.track.habits = false;
    });
    expect(showCheck().map((x) => x.k)).not.toContain('brisk');
  });
  it('leaves what was changed out, and needs two things left to show at all', () => {
    useDocs({}, (c) => {
      c.settings.diet = 'vegan';
      c.settings.kcal = 2300;
      c.settings.show.brisk = false;
      c.settings.track.food = 'off';
      c.order = ['upper', 'lowerA', 'lowerB'];
    });
    expect(showCheck()).toEqual([]);
  });
});

describe('a plan from the set-up flow', () => {
  it('has nothing to check', async () => {
    useDocs();
    F._resetFlowForTest();
    await finishFirstRun(
      {
        first: 'Sam',
        last: 'Kerr',
        handle: '',
        sex: 'male',
        born: '1996-03',
        areas: { exercise: false, study: false, diet: true, planner: false },
        planBy: 'days',
        pic: null,
      },
      false,
      deps,
    );
    expect(showCheck()).toEqual([]);
    F.saveArea('diet', {
      ...F.dietDraft(),
      diet: 'vegetarian',
      allergens: [],
      food: 'meals',
      targets: 'own',
      kcal: 2000,
      protein: 100,
      weigh: 'never',
    });
    expect(cfg().settings.diet).toBe('vegetarian');
    // Chosen in the flow, not filled in: with no starter meals or workouts, a vegetarian 2,000 kcal plan is their own.
    expect(showCheck()).toEqual([]);
  });
});
