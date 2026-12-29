// Your first week (batch D; Tom's review, 28 Dec, items 15 and 19): the Workouts row with the programme's settings, and
// the Food row with the diet word and the allergies. Made-up people only.
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as F from '../../src/app/lib/flow.ts';
import { both, firstRun, freshEach } from './helpers.ts';

freshEach();

describe('Your first week (item 15, 19)', () => {
  it('the Workouts row shows the programme’s settings: the real length, the easier week, ongoing', () => {
    firstRun();
    expect(F.saveArea('exercise', both({ cardio: 'no', cardioActs: [] }))).toBeNull();
    expect(F.exerciseLine()).toMatch(/^Full body, 3 days · about \d+( to \d+)? min · easier week every 5th · ongoing$/);
  });
  it('the Food row: the diet word ("No limits" for no restriction, frame f), the allergies, then how food is tracked', async () => {
    const { dietSummary } = (await import(
      /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/setup/Flow.tsx', import.meta.url))
    )) as { dietSummary: () => string };
    firstRun((c) => {
      c.settings.diet = 'any';
      c.settings.mealPrefs = { ...c.settings.mealPrefs, diet: 'any', allergens: [] };
    });
    expect(dietSummary()).toMatch(/^No limits · No allergies(?: · |$)/);
    firstRun((c) => {
      c.settings.diet = 'vegetarian';
      c.settings.mealPrefs = { ...c.settings.mealPrefs, diet: 'vegetarian', allergens: ['peanuts', 'milk'] };
    });
    expect(dietSummary()).toMatch(/^Vegetarian · Milk, Peanuts(?: · |$)/);
  });
});
