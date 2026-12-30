// Phase L6: the diet types, and what a food may contain that some diet leaves out (research brief §4.1,
// notes/research/phaseL-research.md). The diet is a dated setting (settings.diet, history.ts DATED_SETTINGS): a change
// applies from today and past days keep the diet they had. A new plan is Vegetarian until set-up asks (the owner's
// decision, 9 Dec).
import type { Diet } from './prefs.ts';

export type { Diet } from './prefs.ts';

/** The diet types, in the order they are offered. */
export const DIETS: readonly Diet[] = ['vegetarian', 'vegan', 'pescatarian', 'any'];
export const DIET_NAME: Record<Diet, string> = {
  vegetarian: 'Vegetarian',
  vegan: 'Vegan',
  pescatarian: 'Pescatarian',
  any: 'No limits',
};
/** A new plan's diet until set-up asks, and the diet of a plan whose diet can't be read. */
export const DEFAULT_DIET: Diet = 'vegetarian';
/** A diet from anywhere, or null when it isn't one. */
export const cleanDiet = (v: unknown): Diet | null =>
  typeof v === 'string' && (DIETS as readonly string[]).includes(v) ? (v as Diet) : null;
