// Phase 21b: the saved meal preferences (the diet and allergies; budget, time and foods to avoid dropped on 29 Dec) are
// cleaned as they are read.
import { describe, expect, it } from 'vitest';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { cleanPrefs, DEFAULT_PREFS } from '../../src/shared/model/prefs.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';

describe('the saved answers', () => {
  it('cleans saved answers', () => {
    expect(
      cleanPrefs({
        diet: 'carnivore',
        budget: 'tight',
        time: 'x',
        avoid: 'nuts<script>\u0007',
        allergens: ['milk', 'bogus', 'milk'],
      }),
    ).toEqual({ diet: 'any', allergens: ['milk'] });
    expect(cleanPrefs(null)).toEqual(DEFAULT_PREFS);
    // Phase L6: the answers' diet follows the plan's diet type.
    expect(
      cleanCfg({ ...defaultCfg(), settings: { ...defaultCfg().settings, diet: 'any', mealPrefs: { diet: 'vegan' } } })
        .settings.mealPrefs.diet,
    ).toBe('any');
  });
});
