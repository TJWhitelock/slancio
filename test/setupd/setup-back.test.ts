// Set-up audit C1 and F5 (1 Jan): a Back arrow on every set-up page, the first one after the areas page included,
// which opens "What should Slancio plan?" again with the areas as picked; "Don't plan {area}" says so with Undo, which
// brings the area back where it was, answers and all; and a thin progress bar with no step count. Made-up people.
import { describe, expect, it } from 'vitest';
import { areaOn } from '../../src/app/lib/areas.ts';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { runUndo, toastMsg, toastUndo } from '../../src/app/lib/ui.ts';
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
const day = (): F.WeekDraft => ({ ...F.draftOf('planner'), wake: '07:00', bed: '23:00', works: false });

describe('Back on the first set-up page', () => {
  it('opens the areas page again, with the areas as picked', async () => {
    await begin({ exercise: true, study: true });
    expect(F.backOf('planner', F.draftOf('planner'))).toEqual({ k: 'areas' });
    F.openAreas();
    expect(F.flowView()).toBe('areas');
    expect(F.areasPicked()).toEqual({ exercise: true, diet: false, study: true, habits: false });
  });
  it('Next there switches areas on and off, and the flow carries on at the first still to set up', async () => {
    await begin({ exercise: true, study: true });
    F.openAreas();
    expect(F.saveAreas({ exercise: true, diet: true, study: false, habits: false })).toBeNull();
    expect(areaOn('diet')).toBe(true);
    expect(areaOn('study')).toBe(false);
    expect(F.flowView()).toBe('planner');
    expect(F.flowAreas()).toEqual(['planner', 'exercise', 'diet']);
  });
  it('none picked: it says so and stays', async () => {
    await begin({ exercise: true });
    F.openAreas();
    expect(F.saveAreas({ exercise: false, diet: false, study: false, habits: false })).toBe('Choose at least one');
    expect(F.flowView()).toBe('areas');
  });
  it('only Nutrition left: Your day goes too; Exercise back: Your day is asked again', async () => {
    await begin({ exercise: true, diet: true });
    F.openAreas();
    expect(F.saveAreas({ exercise: false, diet: true, study: false, habits: false })).toBeNull();
    expect(areaOn('planner')).toBe(false);
    expect(F.flowView()).toBe('diet');
    F.openAreas();
    expect(F.saveAreas({ exercise: true, diet: true, study: false, habits: false })).toBeNull();
    expect(F.flowView()).toBe('planner');
  });
  it('Back on the areas page goes back to the page it came from, nothing changed', async () => {
    await begin({ exercise: true });
    F.openAreas();
    F.closeAreas();
    expect(F.flowView()).toBe('planner');
  });
});

describe('"Don’t plan" has Undo', () => {
  it('says so, and Undo brings the area back at its page with its answers', async () => {
    await begin({ exercise: true, study: true });
    expect(F.saveArea('planner', day())).toBeNull();
    const d = { ...F.draftOf('exercise'), gym: true };
    F.keepDraft('exercise', d);
    F.dropArea('exercise');
    expect(areaOn('exercise')).toBe(false);
    expect(toastMsg).toBe('Exercise won’t be planned');
    expect(toastUndo).toBeTruthy();
    runUndo();
    expect(areaOn('exercise')).toBe(true);
    expect(F.flowView()).toBe('exercise');
    expect(F.draftOf('exercise').gym).toBe(true);
  });
});

describe('Progress', () => {
  it('a share of the pages ahead, growing page by page, with no words', async () => {
    await begin({ exercise: true, study: true });
    const first = F.progressNow();
    expect(first).not.toBeNull();
    expect(first ?? 1).toBeGreaterThan(0);
    expect(F.saveArea('planner', day())).toBeNull();
    const next = F.progressNow();
    expect(next ?? 0).toBeGreaterThan(first ?? 1);
    expect(next ?? 1).toBeLessThan(1);
  });
});
