// Set-up audit W5, C2, C19, F4 (1 Jan): "Your day" (wake-up, bedtime, work) is asked first, straight after the areas
// page, for everyone who picked Exercise, Study or Habits, whether or not a time is set later. Nutrition alone asks
// nothing about the day. Your day can't be dropped from set-up. Made-up people; the clock is pinned.
import { describe, expect, it } from 'vitest';
import { areaOn, needsSetup } from '../../src/app/lib/areas.ts';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { freshEach } from './helpers.ts';

freshEach();

const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };
const run = (areas: Partial<FirstRun['areas']>): FirstRun => ({
  first: 'Sam',
  last: '',
  handle: '',
  sex: 'female',
  born: '1996-03',
  areas: { exercise: false, study: false, diet: false, planner: false, ...areas },
  pic: null,
});
async function begin(areas: Partial<FirstRun['areas']>): Promise<void> {
  F.startQuick();
  expect(await finishFirstRun(run(areas), false, deps)).toBe(true);
}

describe('Your day first, and always', () => {
  it('Exercise picked: Your day is on, still to set up, and the first page', async () => {
    await begin({ exercise: true, diet: true });
    expect(areaOn('planner')).toBe(true);
    expect(needsSetup('planner')).toBe(true);
    expect(F.flowView()).toBe('planner');
    expect(F.flowAreas()).toEqual(['planner', 'exercise', 'diet']);
  });
  it('Study alone, or Habits alone: Your day is asked too', async () => {
    await begin({ study: true });
    expect(F.flowView()).toBe('planner');
    F._resetFlowForTest();
    await begin({ habits: true });
    expect(F.flowView()).toBe('planner');
  });
  it('Nutrition alone: nothing about the day is asked', async () => {
    await begin({ diet: true });
    expect(areaOn('planner')).toBe(false);
    expect(F.flowView()).toBe('diet');
  });
  it('Your day has no "Don’t plan" in set-up', async () => {
    await begin({ exercise: true, study: true });
    expect(F.canDrop('planner')).toBe(false);
    expect(F.canDrop('exercise')).toBe(true);
  });
});
