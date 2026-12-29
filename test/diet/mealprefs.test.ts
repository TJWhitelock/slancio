// Phase 21b: the saved meal preferences (diet, budget, time, foods to avoid, allergies) are cleaned as they are read.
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
    ).toEqual({
      diet: 'any',
      budget: 'tight',
      time: 'any',
      avoid: 'nuts script  ',
      allergens: ['milk'],
    });
    expect(cleanPrefs(null)).toEqual(DEFAULT_PREFS);
    // Phase L6: the answers' diet follows the plan's diet type.
    expect(
      cleanCfg({ ...defaultCfg(), settings: { ...defaultCfg().settings, diet: 'any', mealPrefs: { diet: 'vegan' } } })
        .settings.mealPrefs.diet,
    ).toBe('any');
  });
});
