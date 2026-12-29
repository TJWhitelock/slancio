// Your first week (batch D; Tom's review, 28 Dec, items 15 and 19): the Workouts row with the programme's settings, and
// the Food row with the diet word and the allergies. Made-up people only.
import { describe, expect, it } from 'vitest';
import * as F from '../../src/app/lib/flow.ts';
import { both, firstRun, freshEach, src } from './helpers.ts';

freshEach();

describe('Your first week (item 15, 19)', () => {
  it('the Workouts row shows the programme’s settings: the real length, the easier week, ongoing', () => {
    firstRun();
    expect(F.saveArea('exercise', both({ cardio: 'no', cardioActs: [] }))).toBeNull();
    expect(F.exerciseLine()).toMatch(/^Full body, 3 days · about \d+( to \d+)? min · easier week every 5th · ongoing$/);
  });
  it('the Food row says the diet word and the allergies', () => {
    const flow = src('app/views/setup/Flow.tsx');
    expect(flow).toContain("'No allergies'");
    expect(flow).toContain("[dietLabel(s.diet ?? 'any'), allergies, ");
  });
});
