// Saved data nothing reads (Tom, 29 Dec): the "Meal suggestions" answer, the meal preferences' budget, cooking time
// and foods to avoid, and the plan's meal options (cfg.meals). None is written, and the cleaners drop them (beta: no
// code for older plans). Made-up plans only.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as diet from '../../src/app/lib/diet.ts';
import { buildPlan, defaultAnswers } from '../../src/app/lib/setup.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { cleanPrefs, DEFAULT_PREFS } from '../../src/shared/model/prefs.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';

const SRC = fileURLToPath(new URL('../../src', import.meta.url));
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : [];
  });
const source = files(SRC)
  .map((p) => readFileSync(p, 'utf8'))
  .join('\n');

describe('Meal suggestions', () => {
  it('is gone: no switch, no answer, nothing written by set-up', () => {
    expect(Object.keys(diet)).not.toContain('suggestionsOn');
    expect(Object.keys(diet)).not.toContain('setSuggestions');
    expect(source).not.toMatch(/mealIdeas|Meal suggestions/);
    expect(buildPlan({ ...defaultAnswers(), diet: 'vegan' }).settings.show).not.toHaveProperty('mealIdeas');
  });
});

describe('meal preferences', () => {
  it('keep the diet and the allergies only: budget, cooking time and foods to avoid are dropped', () => {
    expect(cleanPrefs({ diet: 'vegan', budget: 'tight', time: 'quick', avoid: 'olives', allergens: ['milk'] })).toEqual(
      { diet: 'vegan', allergens: ['milk'] },
    );
    expect(DEFAULT_PREFS).toEqual({ diet: 'any', allergens: [] });
    expect(defaultCfg().settings.mealPrefs).toEqual({ diet: 'vegetarian', allergens: [] });
  });
});

describe('the plan’s meal options (cfg.meals)', () => {
  it('are not in a new plan, and a stored one is dropped', () => {
    expect(defaultCfg()).not.toHaveProperty('meals');
    expect(buildPlan({ ...defaultAnswers(), clean: true })).not.toHaveProperty('meals');
    const stored = { ...defaultCfg(), meals: { breakfast: [{ id: 'b1', n: 'Toast', kcal: 200, p: 8 }] } };
    expect(cleanCfg(stored)).not.toHaveProperty('meals');
  });
  it('the privacy page says what the plan keeps instead: meals a day', () => {
    const page = readFileSync(join(SRC, 'app/views/settings/privacy.tsx'), 'utf8').replace(/\s+/g, ' ');
    expect(page).toContain('your plan (schedule, workouts, meals a day, targets');
  });
});
