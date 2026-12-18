// "Tick it's done" (owner, 18 Dec): no macros anywhere but recipes. A day that ticks meals shows how many are ticked,
// counts no protein day and scores no protein target; Track macros is unchanged.
import { describe, expect, it } from 'vitest';
import { dayCounts, macrosOnDay, weekTargets } from '../../src/app/lib/dated.ts';
import { mealsWords } from '../../src/app/lib/macroby.ts';
import type { Day } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

const lunch: Day = { meals: { lunch: { id: 'x', n: 'Lentil soup', kcal: 400, p: 120, done: true } } };

describe('Tick it’s done shows no macros', () => {
  it('counts meals ticked, never a protein target', () => {
    useDocs({ [MON]: lunch }, (c) => {
      c.settings.track.food = 'meals';
      c.settings.protein = 100;
    });
    expect(macrosOnDay(MON)).toBe(false);
    expect(mealsWords(dayCounts(MON).meals)).toBe('1 of 4 meals');
    expect(weekTargets(MON).map((x) => x.k)).not.toContain('protein');
  });
  it('Track macros keeps the protein target', () => {
    useDocs({ [MON]: lunch }, (c) => {
      c.settings.track.food = 'mfp';
      c.settings.protein = 100;
    });
    expect(macrosOnDay(MON)).toBe(true);
    expect(weekTargets(MON).map((x) => x.k)).toContain('protein');
  });
  it('meals in words', () => {
    expect(mealsWords({ done: 0, total: 0 })).toBe('No meals planned');
    expect(mealsWords({ done: 1, total: 1 })).toBe('1 of 1 meal');
  });
});
