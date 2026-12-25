// The browsing fields on each recipe from the kitchen's tool version 14 (its export contract, 23 Dec 2026): the dish
// family, the cuisine, and the pre-training band ("fuel"), on the search row and the page alike. Values and display
// words as the kitchen lists them (UK English, sentence case). Every tool 14 entry has all three; `fuel` is null on a
// recipe that isn't for before training. A recipe with a band is listed by its band, never as a moderate-protein or
// high-protein one, whatever its protein floor (owner, 23 Dec 2026).

import type { Meal } from './types.ts';

const LD: readonly Meal[] = ['lunch', 'dinner'];
const B: readonly Meal[] = ['breakfast'];
const S: readonly Meal[] = ['snack'];

/** Each dish family: its display words and the meals it may be on. */
export const FAMILIES = {
  pasta: { name: 'Pasta', meals: LD },
  curry: { name: 'Curry and dal', meals: LD },
  'stir-fry': { name: 'Stir-fry', meals: LD },
  plate: { name: 'Main with sides', meals: LD },
  traybake: { name: 'Traybake', meals: LD },
  stew: { name: 'Stew and chilli', meals: LD },
  sandwich: { name: 'Sandwich and wrap', meals: LD },
  'salad-bowl': { name: 'Salad bowl', meals: LD },
  soup: { name: 'Soup', meals: LD },
  'jacket-potato': { name: 'Jacket potato', meals: LD },
  pie: { name: 'Pie', meals: LD },
  'pasta-bake': { name: 'Pasta bake', meals: LD },
  'rice-dish': { name: 'Rice dish', meals: LD },
  tacos: { name: 'Tacos and burritos', meals: LD },
  eggs: { name: 'Eggs', meals: LD },
  'fish-classic': { name: 'Fish classics', meals: LD },
  'noodle-bowl': { name: 'Noodles', meals: LD },
  meatballs: { name: 'Meatballs and patties', meals: LD },
  'flatbread-pizza': { name: 'Flatbread pizza', meals: LD },
  'stuffed-veg': { name: 'Stuffed vegetables', meals: LD },
  fritters: { name: 'Fritters and pancakes', meals: LD },
  skewers: { name: 'Skewers', meals: LD },
  dumplings: { name: 'Dumplings', meals: LD },
  'grain-bowl': { name: 'Rice and grain bowl', meals: LD },
  porridge: { name: 'Porridge', meals: B },
  'eggs-on-toast': { name: 'Eggs on toast', meals: B },
  'yogurt-bowl': { name: 'Yogurt bowl', meals: B },
  'on-toast': { name: 'On toast', meals: B },
  'overnight-oats': { name: 'Overnight oats', meals: B },
  'pancakes-bakes': { name: 'Pancakes and bakes', meals: B },
  'cooked-breakfast': { name: 'Cooked breakfast', meals: B },
  shake: { name: 'Shake', meals: ['breakfast', 'snack'] },
  'world-breakfast': { name: 'World breakfast', meals: B },
  'fruit-and-protein': { name: 'Fruit and protein', meals: S },
  'on-crackers': { name: 'On crackers', meals: S },
  'yogurt-pot': { name: 'Yogurt pot', meals: S },
  dip: { name: 'Dip', meals: S },
  'home-bake': { name: 'Home bake', meals: S },
  'roasted-pulses-nuts': { name: 'Roasted pulses and nuts', meals: S },
  'mini-meal': { name: 'Mini meal', meals: S },
  'pre-training': { name: 'Before training', meals: S },
} as const satisfies Record<string, { name: string; meals: readonly Meal[] }>;
export type Family = keyof typeof FAMILIES;
export const FAMILY_KEYS = Object.keys(FAMILIES) as Family[];

export const CUISINES = {
  american: 'American',
  british: 'British',
  caribbean: 'Caribbean',
  'central-european': 'Central European',
  chinese: 'Chinese',
  egyptian: 'Egyptian',
  ethiopian: 'Ethiopian',
  french: 'French',
  goan: 'Goan',
  greek: 'Greek',
  indian: 'Indian',
  indonesian: 'Indonesian',
  italian: 'Italian',
  japanese: 'Japanese',
  korean: 'Korean',
  'latin-american': 'Latin American',
  levantine: 'Levantine',
  mediterranean: 'Mediterranean',
  mexican: 'Mexican',
  modern: 'Modern',
  'north-african': 'North African',
  persian: 'Persian',
  spanish: 'Spanish',
  thai: 'Thai',
  turkish: 'Turkish',
  vietnamese: 'Vietnamese',
  'west-african': 'West African',
} as const;
export type Cuisine = keyof typeof CUISINES;
export const CUISINE_KEYS = Object.keys(CUISINES) as Cuisine[];

/** Each recipe's main protein (tool version 15, on the search row only; null when none stands out), with its words. */
export const PROTEINS = {
  chicken: 'Chicken',
  turkey: 'Turkey',
  beef: 'Beef',
  pork: 'Pork, ham and bacon',
  lamb: 'Lamb',
  duck: 'Duck',
  'white-fish': 'White fish',
  'salmon-trout': 'Salmon and trout',
  tuna: 'Tuna',
  'mackerel-sardines': 'Mackerel and sardines',
  seafood: 'Prawns and seafood',
  eggs: 'Eggs',
  tofu: 'Tofu',
  tempeh: 'Tempeh',
  edamame: 'Edamame',
  quorn: 'Quorn',
  'veg-sausages': 'Vegetarian sausages',
  lentils: 'Lentils and split peas',
  chickpeas: 'Chickpeas',
  beans: 'Beans',
  cheese: 'Cheese',
  'cottage-cheese': 'Cottage cheese',
  quark: 'Quark',
  'yogurt-milk': 'Yogurt and milk',
} as const;
export type Protein = keyof typeof PROTEINS;
export const PROTEIN_KEYS = Object.keys(PROTEINS) as Protein[];

/** The pre-training bands: display words and the meals each may be on. */
export const FUEL = {
  'meal-3-4h': { name: 'Before training · 3 to 4 hours', meals: ['breakfast', 'lunch', 'dinner'] },
  'snack-1-3h': { name: 'Before training · 1 to 3 hours', meals: S },
  'snack-30-60': { name: 'Before training · 30 to 60 minutes', meals: S },
  'bite-30': { name: 'Before training · under 30 minutes', meals: S },
} as const satisfies Record<string, { name: string; meals: readonly Meal[] }>;
export type Fuel = keyof typeof FUEL;
export const FUEL_KEYS = Object.keys(FUEL) as Fuel[];

/** What is wrong with a recipe's browsing fields for its meal (the kitchen checks the same before writing them), or
 *  null. The values themselves are checked against the lists first. */
export function browseProblem(meal: Meal, family: Family, fuel: Fuel | null): string | null {
  if (!(FAMILIES[family].meals as readonly Meal[]).includes(meal)) return `family ${family} is not a ${meal} family`;
  if (fuel !== null && !(FUEL[fuel].meals as readonly Meal[]).includes(meal))
    return `fuel ${fuel} is not for a ${meal}`;
  if (meal === 'snack' && (fuel !== null) !== (family === 'pre-training'))
    return fuel === null ? 'a pre-training snack needs a fuel band' : 'a snack band needs family pre-training';
  return null;
}
