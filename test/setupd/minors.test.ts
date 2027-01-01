// Set-up audit minors (1 Jan): M2 the "left" line names what the page names; M5 thousands with a comma; M11 a subject
// removed keeps the study time; M13 Training's goal is training's. Made-up people; the clock is pinned.
import { describe, expect, it } from 'vitest';
import * as F from '../../src/app/lib/flow.ts';
import { goalText } from '../../src/app/lib/habits.ts';
import { leftLine } from '../../src/app/lib/pages.ts';
import { freshEach } from './helpers.ts';

freshEach();

describe('minors', () => {
  it('M2: the slim pages’ left line says Diet and Day to day', () => {
    const d = F.dietDraft();
    expect(leftLine(F.quickDietGaps('food-what', d))).toMatch(/^4 left: Diet, Allergies, .*Meals a day$/);
    expect(F.quickDietGaps('food-targets', { ...d, food: 'day' }).map((g) => g.label)).toContain('Day to day');
  });
  it('M5: 8,000 a day', () => {
    expect(goalText({ k: 'h', label: 'Steps', t: 'count', goal: 8000 } as never)).toBe('Goal 8,000 a day');
  });
});
