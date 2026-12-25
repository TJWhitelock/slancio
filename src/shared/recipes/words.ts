// The words the recipe screens use for sizes, switches and filters, kept in one place so a test can read every one of
// them (test/recipes/words.test.ts): plain, honest lines that say what the app did and why, never what anyone should do.

import type { MealAim, SizeReason } from './rules.ts';
import type { Meal, Size } from './types.ts';

export const LINE_AS_WRITTEN = 'As written for one.';
export const LINE_FIXED = 'Made as written: baked in a fixed dish.';
export const LINE_MODERATE = 'More protein than your moderate share; this is the smallest size.';
export const LINE_PORTIONS = 'Times and pan sizes are for one portion.';
export const LINE_OVERNIGHT = 'plus overnight in the fridge';

/** The three Recipes switches (Settings › Nutrition and the Filters sheet): a label and one line on what each does.
 *  No reason is asked for any. */
export const SWITCH_WORDS = {
  lowerSatFat: {
    label: 'Lower saturated fat',
    detail: 'Saturated fat: up to 7% of your calories, not 10%.',
  },
  lessSalt: {
    label: 'Less salt',
    detail: 'Salt: up to 5 g a day across your meals.',
  },
  moderateProtein: {
    label: 'Moderate protein',
    detail: 'Protein: 0.8 g per kg of body weight a day.',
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
  microwaveOnly: 'Microwave only',
  noCook: 'No-cook',
  kettleNote: 'Both allow a kettle; No-cook a blender too.',
  diet: 'Diet',
  freezes: 'Freezes',
  packedLunch: 'Packed lunch',
  always: 'Your diet and allergies always apply.',
  cuisine: 'Cuisine',
  more: 'More…',
  beforeTraining: 'Before training',
  /** Under Before training, and under the list while it is on (research and owner, 23 Dec): facts, no claim. */
  beforeTrainingLine: 'Before training: mostly carbohydrate, low in fat and fibre.',
  // The Filters sheet's groups and the chips over the list (owner's mockup, 25 Dec).
  addFilter: 'Add filter',
  clear: 'Clear',
  clearAll: 'Clear all',
  pickAny: 'pick any',
  mainProtein: 'Main protein',
  goodFor: 'Good for',
  ingredients: 'Ingredients',
  leaveOut: 'Leave out',
  // Cook with (owner's Counter mockup, 25 Dec): a few things you have now, picked from the kitchen's shop names.
  cookWith: 'Cook with',
  typeHave: 'Type what you have…',
  noSuch: 'No ingredient called that',
  cookFoot: 'Lists recipes using the most of these first. Nothing is saved.',
  cookUpTo: (n: number): string => `Up to ${n} things.`,
  alreadyPicked: 'Already picked',
  // Typed for only what the person's diet, allergies or "Also leave out" ticks leave out.
  notInDiet: 'Not in your diet',
  forAllergies: 'Left out for your allergies',
  forLeaveOut: 'Left out in Settings › Nutrition',
  /** Past the suggestions shown: "4 more: keep typing". */
  moreMatches: (n: number): string => `${n} more: keep typing`,
  suggestions: (n: number): string => `${n} ${n === 1 ? 'suggestion' : 'suggestions'}`,
  /** A basic typed: "Olive oil is always counted as in.", "Rapeseed oil and olive oil are always counted as in." */
  basic: (...names: string[]): string => {
    const l = names.map(String),
      t = l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : (l[0] ?? '');
    return `${t.charAt(0).toUpperCase()}${t.slice(1)} ${l.length > 1 ? 'are' : 'is'} always counted as in.`;
  },
  typeIngredient: 'Type an ingredient',
  add: 'Add',
  upTo: (n: number): string => `Up to ${n} words.`,
  oftenLeftOut: 'Often left out',
  wordsFoot: 'Matches ingredient names, so check labels. Allergies in Settings always apply.',
  done: 'Done',
  sort: 'Sort',
  bestFit: 'Best fit',
  mostOfYours: 'Most of yours first',
  quickest: 'Quickest',
  mostProtein: 'Most protein',
} as const;

/** The Recipes page, its list and its search (P4; the Recipes page, 25 Dec): the line over the rows, the notes under
 *  them, and their states. */
export const LIST_WORDS = {
  title: 'Recipes',
  search: 'Search recipes',
  // The box's placeholder: the app's own "Search", which fits at 320 px with 200% text (its name stays "Search recipes").
  searchShort: 'Search',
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
  recent: 'Recent',
  notYet: 'No recipes yet.',
  dietMost: (out: number, total: number): string => `Your diet and allergies leave out ${out} of ${total} recipes.`,
  left: (n: number): string => `${n} ${n === 1 ? 'is' : 'are'} left before filters.`,
  always: 'Diet and allergies: always on',
  changeThem: 'Change them in Settings › Nutrition.',
  forPortion: (meal: string): string => `For your ${meal} portion`,
  forAsWritten: 'For one portion, as written',
  any: 'Any',
  // The list 20 at a time (owner's mockup, 24 Dec): the next page, and the foot.
  more: (n: number): string => `Show ${n} more`,
  shownOf: (shown: number, matched: number): string => `${shown} of ${matched}`,
  unopenedFirst: 'Close matches you haven’t opened come first',
  // A later page came from another order (a new import, or a new week): the list starts again.
  listChanged: 'The list was updated, so it’s back at the top.',
  // The Recipes page (owner's mockup, 25 Dec): pick a meal and a dish first, then the list; search behind the magnifier.
  change: 'Change',
  changeLabel: 'Change in Settings › Nutrition',
  sizedFor: (meal: Meal): string => `sized for your ${MEAL_WORDS[meal]}`,
  asWrittenShort: 'one portion, as written',
  whatKind: (meal: Meal): string => `What kind of ${MEAL_WORDS[meal]}?`,
  allOf: (meal: Meal): string => `All ${MEAL_PLURAL[meal]}`,
  other: 'Something different',
  startFrom: 'Or start from',
  start: { ready30: '30 min or less', freezes: 'Freezes', fuel: 'Before training' },
  cookStart: 'Cook with what I have',
  /** The chip over the list: "Cook with: chickpeas, spinach +1". */
  cookChip: (...names: string[]): string =>
    `Cook with: ${names.slice(0, 2).join(', ')}${names.length > 2 ? ` +${names.length - 2}` : ''}`,
  /** A row's line with Cook with on: "Uses 2 of yours · 4 more to get". */
  uses: (n: number, more: number): string =>
    `Uses ${n} of yours · ${more ? `${more} more to get` : 'nothing more to get'}`,
  bestFit: (n: number, meal: Meal, sort: 'fit' | 'quick' | 'protein' | 'mine' = 'fit'): string =>
    `${n} ${n === 1 ? MEAL_WORDS[meal] : MEAL_PLURAL[meal]} · ${SORT_FIRST[sort]}`,
  showN: (n: number, meal: Meal): string => `Show ${n} ${n === 1 ? MEAL_WORDS[meal] : MEAL_PLURAL[meal]}`,
  showAll: (meal: Meal): string => `Show ${MEAL_PLURAL[meal]}`,
  leaveOutChip: (w: string): string => `No ${w}`,
  switchOff: (label: string): string => `${label} off`,
  count: (n: number): string => `${n} ${n === 1 ? 'recipe' : 'recipes'}`,
  otherMeals: 'Other meals',
  matchIn: (meal: Meal, n: number): string => `${MEAL_NAME[meal]} · ${n} ${n === 1 ? 'match' : 'matches'}`,
  inMeal: (name: string, meal: Meal): string => `${name} (${MEAL_WORDS[meal]})`,
  inOther: (n: number): string => `${n} in other meals`,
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
export const MEAL_PLURAL: Record<Meal, string> = {
  breakfast: 'breakfasts',
  lunch: 'lunches',
  dinner: 'dinners',
  snack: 'snacks',
};
const SORT_FIRST = {
  fit: 'best fit first',
  quick: 'quickest first',
  protein: 'most protein first',
  mine: 'most of yours first',
} as const;
const MEAL_NAME: Record<Meal, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snack' };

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

/** The recipe page (P5, the approved mockup, screen 3), its Log it sheet (food rework PR 3, F2 D-2) and the meal
 *  sheet's row (screen 5). The figures are always for one portion; Portions 2 and 4 only change the amounts to cook. */
export const RECIPE_WORDS = {
  your: (meal: string): string => `Your ${meal}`,
  smaller: 'Smaller',
  larger: 'Larger',
  portions: 'Portions',
  contains: 'Contains, from its ingredients:',
  containsNone: 'None of the 14 allergens, from its ingredients.',
  noGluten: 'No gluten-containing ingredients as written. Check every label.',
  nutrition: 'Nutrition',
  ingredients: 'Ingredients',
  method: 'Method',
  // The method while cooking (UX review, 23 Dec): the step you are on.
  stepOf: (n: number, of: number): string => `Step ${n} of ${of}`,
  storage: 'Storage',
  creditHead: 'Slancio kitchen: nutrition worked out from UK food data.',
  creditBody:
    'Contains public sector information licensed under the Open Government Licence v3.0 (McCance and Widdowson’s Composition of Foods Integrated Dataset).',
  notKnown: 'not known',
  atLeast: 'at least',
  about: 'about',
  loading: 'Loading the recipe…',
  offline: 'Couldn’t load this recipe. Check your connection.',
  error: 'Couldn’t load this recipe right now.',
  gone: 'This recipe is no longer in the list.',
  // Log it (food rework PR 3, 22 Dec): one of today's meals, and the size shown logged to it.
  logIt: 'Log it',
  meal: 'Meal',
  logAs: (when: string): string => `Log as ${when}`,
  replaces: (n: string): string => `Replaces ${n}.`,
  // Daily total mode: the figures go on today's totals, not a meal.
  adds: (figs: string): string => `Adds ${figs}`,
  addTotals: 'Add to today’s totals',
  addedTotals: 'Added to today’s totals.',
  // On the recipe's bar once logged (UX review, 23 Dec): "Logged as dinner", with Undo.
  loggedAs: (meal: string): string => `Logged as ${meal}`,
  undo: 'Undo',
  see: 'See the recipe',
  seeSized: (meal: string): string => `sized for your ${meal}`,
} as const;
