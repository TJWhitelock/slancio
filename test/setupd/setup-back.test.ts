// Set-up audit C1 and F5 (1 Jan): a Back arrow on every set-up page, the first one after the areas page included,
// which opens "What should Slancio plan?" again with the areas as picked; "Don't plan {area}" says so with Undo, which
// brings the area back where it was, answers and all; and a thin progress bar with no step count. Made-up people.
import { describe, expect, it } from 'vitest';
import { areaOn } from '../../src/app/lib/areas.ts';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { runUndo, toastMsg, toastUndo } from '../../src/app/lib/ui.ts';
import { pagesOf } from '../../src/app/lib/pages.ts';
import { both, freshEach } from './helpers.ts';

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

describe('Progress with batch A’s cardio pages (review of the merge, 1 Jan)', () => {
  const cardioRun = (): F.ExDraft =>
    both({ cardioActs: ['run'], cardioAvail: [1, 3, 5], cardioPer: 2, cardioMins: 30 });
  it('counts Your cardio goal and Your cardio week, never Set sessions, one step each', async () => {
    await begin({ exercise: true });
    expect(F.saveArea('planner', day())).toBeNull();
    F.keepDraft('exercise', cardioRun());
    const keys = pagesOf('exercise', F.draftOf('exercise')).map((p) => p.key);
    expect(keys).toEqual(expect.arrayContaining(['ex-goal', 'ex-cardio-week']));
    expect(keys).not.toContain('ex-sets');
    // Your day, the Exercise pages and Your first week: each page one step of the bar.
    const total = 1 + keys.length + 1;
    const at = (k: string): number | null => {
      F.goPage('exercise', k);
      return F.progressNow();
    };
    expect(at('ex-goal')).toBeCloseTo((1 + keys.indexOf('ex-goal') + 1) / total);
    expect(at('ex-cardio-week')).toBeCloseTo((1 + keys.indexOf('ex-cardio-week') + 1) / total);
  });
  it('never drops when pages are added: it holds and shares out what is left', async () => {
    await begin({ exercise: true });
    expect(F.saveArea('planner', day())).toBeNull();
    // Weights only at first: fewer pages, so the bar is further on.
    F.keepDraft('exercise', both({ cardio: 'no', cardioActs: [] }));
    F.goPage('exercise', 'ex-lift-week');
    const before = F.progressNow() ?? 0;
    // Cardio ticked: its three pages join, on the same page the bar holds.
    F.keepDraft('exercise', cardioRun());
    F.goPage('exercise', 'ex-lift-week');
    expect(F.progressNow()).toBeCloseTo(before);
    // And it grows from there to the end.
    F.goPage('exercise', 'ex-cardio');
    const next = F.progressNow() ?? 0;
    expect(next).toBeGreaterThan(before);
    F.goPage('exercise', 'ex-preview');
    expect(F.progressNow() ?? 0).toBeGreaterThan(next);
  });
});
