// The words the recipe screens use for sizes, switches and filters, kept in one place so a test can read every one of
// them (test/recipes/words.test.ts): plain, honest lines that say what the app did and why, never what anyone should do.

import type { MealAim, SizeReason } from './rules.ts';
import type { Meal, Size } from './types.ts';

export const LINE_AS_WRITTEN = 'As written for one.';
export const LINE_FIXED = 'Made as written: baked in a fixed dish.';
export const LINE_MODERATE = 'More protein than your moderate share; this is the smallest size.';
export const LINE_PORTIONS = 'Times and pan sizes are for one portion.';
export const LINE_OVERNIGHT = 'plus overnight in the fridge';
export const LINE_FIGURE_UNKNOWN = 'Not known for every ingredient';

/** The three Meal preferences switches: a label and one line on what each does. No reason is asked for any. */
export const SWITCH_WORDS = {
  lowerSatFat: {
    label: 'Lower saturated fat',
    detail:
      'Keeps saturated fat in each meal to its share of 7% of your energy instead of 10%. With calories off, recipes lower in saturated fat come first.',
  },
  lessSalt: {
    label: 'Less salt',
    detail: 'Keeps salt in each meal to its share of 5 g a day instead of 6 g.',
  },
  moderateProtein: {
    label: 'Moderate protein',
    detail:
      'Puts recipes nearest a moderate share of protein first (0.8 g per kg of body weight a day) and leaves out snacks.',
  },
} as const;

export const FILTER_WORDS = {
  title: 'Filters',
  meal: 'Meal',
  readyIn: 'Ready in',
  readyInOption: (mins: number): string => `${mins} min or less`,
  nutrients: 'Nutrients for your portion',
  atLeast: 'At least',
  atMost: 'At most',
  equipment: 'Equipment',
  microwaveOnly: 'Microwave only',
  noCook: 'No-cook',
  kettleNote: 'A kettle is fine for both.',
  keeps: 'Keeps',
  freezes: 'Freezes',
  packedLunch: 'Packed lunch',
  always: 'Your diet and allergies always apply.',
} as const;

export const MEAL_WORDS: Record<Meal, string> = {
  breakfast: 'breakfast',
  lunch: 'lunch',
  dinner: 'dinner',
  snack: 'snack',
};

/** Protein to 0.1 g, without a trailing ".0". */
const grams = (g: number): string => String(Math.round(g * 10) / 10);

/** A size's figure in the aim's terms: "533 kcal", or "34 g protein" with calories off. */
export function sizeFigure(size: Size, by: MealAim['by']): string {
  if (by === 'protein') return `${grams(size.protein ?? 0)} g protein`;
  return `${size.kcal ?? 0} kcal`;
}

const aimFigure = (aim: MealAim): string =>
  aim.by === 'kcal' ? `${aim.value} kcal` : aim.by === 'protein' ? `${grams(aim.value)} g protein` : '';

/**
 * The line under a recipe's figures saying why this size: sized for the meal, as close as the recipe goes (and what
 * stops it), kept at the kitchen's protein floor, made as written, or as written for one when there is no aim.
 */
export function reasonLine(reason: SizeReason, meal: Meal, aim: MealAim, size: Size, floorG: number | null): string {
  if (aim.by === 'none') return reason === 'fixed' ? LINE_FIXED : LINE_AS_WRITTEN;
  const m = MEAL_WORDS[meal];
  const closest = `Closest to your ${m} (${aimFigure(aim)}): ${sizeFigure(size, aim.by)}.`;
  if (reason === 'fixed') return LINE_FIXED;
  if (reason === 'sized') return `Sized for your ${m}`;
  if (reason === 'closest') return closest;
  if (reason === 'up:salt') return `${closest} A bigger portion would take salt over 2 g.`;
  if (reason === 'up:salt-share') return `${closest} A bigger portion would take salt over your share for this meal.`;
  if (reason === 'up:satfat-share')
    return `${closest} A bigger portion would take saturated fat over your share for this meal.`;
  if (reason.startsWith('up:')) return `Largest size: ${sizeFigure(size, aim.by)}.`;
  if (reason === 'down:protein' && floorG !== null) return `Kept at ${grams(floorG)} g protein.`;
  return `Smallest size: ${sizeFigure(size, aim.by)}.`;
}

/** The list row's figures for your portion: "610 kcal · 38 g protein · 25 min" (calories off: no kcal). */
export function rowFigures(size: Size, minutes: number, caloriesOn: boolean, overnight = false): string {
  const parts = [`${grams(size.protein ?? 0)} g protein`, `${minutes} min${overnight ? ` ${LINE_OVERNIGHT}` : ''}`];
  if (caloriesOn) parts.unshift(`${size.kcal ?? 0} kcal`);
  return parts.join(' · ');
}
