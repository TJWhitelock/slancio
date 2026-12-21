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
      'Sets your protein target to 0.8 g per kg of body weight a day, never above 1.3 g, and puts recipes nearest that share first. Snacks are left out.',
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
  kettleNote: 'A kettle is fine for both, and a blender for No-cook.',
  keeps: 'Keeps',
  freezes: 'Freezes',
  packedLunch: 'Packed lunch',
  always: 'Your diet and allergies always apply.',
} as const;

/** The Recipes list (P4): its search, the line over the rows, the notes under them, and its states. */
export const LIST_WORDS = {
  title: 'Recipes',
  search: 'Search recipes',
  filters: (n: number): string => `Filters · ${n}`,
  sized: (n: number): string => `${n} ${n === 1 ? 'recipe' : 'recipes'} · sized for you`,
  footer: (meal: string): string => `Figures are for your ${meal} portion. Allergens: check each recipe.`,
  footerAsWritten: 'Figures are for one portion as written. Allergens: check each recipe.',
  notKnown: (figure: string): string => `${figure} not known`,
  notKnownNote:
    'Not known: an ingredient has no UK food data for that figure. It is left out of a filter on that figure.',
  loading: 'Loading recipes…',
  offline: 'Couldn’t load recipes. Check your connection.',
  error: 'Couldn’t load recipes right now.',
  tryAgain: 'Try again',
  none: 'No recipes match.',
  clear: 'Clear filters',
  notYet: 'No recipes yet.',
  dietMost: (out: number, total: number): string => `Your diet and allergies leave out ${out} of ${total} recipes.`,
  left: (n: number): string => `${n} ${n === 1 ? 'is' : 'are'} left before filters.`,
  mealPrefs: 'Meal preferences',
  always: 'Diet and allergies: always on',
  changeThem: 'Change them in Meal preferences.',
  forPortion: (meal: string): string => `For your ${meal} portion`,
  forAsWritten: 'For one portion, as written',
  any: 'Any',
  show: (n: number): string => `Show ${n}`,
  times: 'How many times a day do you like to eat?',
  timesNote: '3: breakfast, lunch and dinner. 4: a snack too. Recipes are sized to each meal’s share of the day.',
} as const;

/** A nutrient's name in the Filters sheet and in "… not known". */
export const NUTRIENT_WORDS: Record<'kcal' | 'protein' | 'carbohydrate' | 'fat' | 'fibre' | 'salt', string> = {
  kcal: 'Calories',
  protein: 'Protein',
  carbohydrate: 'Carbs',
  fat: 'Fat',
  fibre: 'Fibre',
  salt: 'Salt',
};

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

/** "salt over your share for this meal" (or saturated fat's). */
const overShare = (what: 'salt' | 'satfat'): string =>
  `${what === 'salt' ? 'salt' : 'saturated fat'} over your share for this meal`;
/** The line under a recipe's figures when every size is over your share (opened from a meal after a switch tightened
 *  it): the smallest is shown, and can't be added. */
export const overShareLine = (what: 'salt' | 'satfat'): string => `Takes ${overShare(what)}.`;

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
  if (reason === 'up:salt-share') return `${closest} A bigger portion would take ${overShare('salt')}.`;
  if (reason === 'up:satfat-share') return `${closest} A bigger portion would take ${overShare('satfat')}.`;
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

/** The recipe page (P5, the approved mockup, screen 3), its Add to a day sheet (screen 4) and the meal sheet's row
 *  (screen 5). The figures are always for one portion; Portions 2 and 4 only change the amounts to cook. */
export const RECIPE_WORDS = {
  your: (meal: string): string => `Your ${meal}`,
  smaller: 'Smaller',
  larger: 'Larger',
  portions: 'Portions',
  contains: 'Contains, from its ingredients:',
  containsNone: 'None of the 14 allergens, from its ingredients.',
  noGluten: 'No gluten-containing ingredients as written. Check every label.',
  ingredients: 'Ingredients',
  method: 'Method',
  storage: 'Storage',
  creditHead: 'Slancio kitchen: nutrition worked out from UK food data.',
  creditBody:
    'Contains public sector information licensed under the Open Government Licence v3.0 (McCance and Widdowson’s Composition of Foods Integrated Dataset).',
  notKnown: 'not known',
  atLeast: 'at least',
  about: 'about',
  add: 'Add to a day',
  loading: 'Loading the recipe…',
  offline: 'Couldn’t load this recipe. Check your connection.',
  error: 'Couldn’t load this recipe right now.',
  gone: 'This recipe is no longer in the list.',
  day: 'Day',
  meal: 'Meal',
  today: 'Today',
  addTo: (when: string): string => `Add to ${when}`,
  added: (when: string): string => `Added to ${when}`,
  logged: 'Logged already',
  loggedLine: (meal: string, day: string, n: string): string =>
    `You logged ${meal} ${day}: ${n}. Adding keeps that log; the recipe becomes the idea only.`,
  pin: 'Replaces your pinned favourite',
  recipe: 'Replaces a recipe',
  out: 'Replaces eating out',
  onlyThis: (n: string, day: string): string => `${n}, for this ${day} only.`,
  outOnly: (day: string): string => `For this ${day} only.`,
  see: 'See the recipe',
  seeSized: (meal: string): string => `sized for your ${meal}`,
  tag: 'Recipe',
} as const;
