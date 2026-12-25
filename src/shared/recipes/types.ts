// Shapes for Slancio kitchen recipes (format v2) as the import file carries them, and what the scaler works out from
// them. No recipe content lives in this repo: the recipes come from the private kitchen repo's export at import time,
// and the tests use made-up foods ("Food A") and recipes ("Test bowl").

import type { Cuisine, Family, Fuel, Protein } from './browse.ts';

export type UnitKind = 'count' | 'piece' | 'pack' | 'spoon' | 'pinch' | 'grams' | 'ml' | 'free';
/** What one unit of a size's whole-number amount means, per kind. */
export type Base = 'item' | 'twelfth' | 'quarter_tsp' | 'cg' | 'ml' | 'fixed';

/** A unit as written in a recipe: `kind` plus that kind's fields (see units.ts). */
export type RawUnit = { kind: string } & Record<string, unknown>;

/** A food's values per 100 g as the kitchen repo gives them: a number, "Tr" (a trace), "N" (not measured) or null. */
export type FoodCell = string | number | null;
export interface Food {
  code: string;
  name: string;
  per_100g: Record<string, FoodCell>;
}

export interface Ingredient {
  key: string;
  name: string;
  unit: RawUnit;
  grams?: number;
  aisle?: string;
  shop?: string;
  role?: string;
  food?: Food;
}

export interface CountSpec {
  of: string;
  per?: number;
  each_g?: number;
  word: string;
  plural: string;
}

/** The parts of a recipe the scaler and renderer read. */
export interface RecipeV2 {
  ingredients: Ingredient[];
  counts?: Record<string, CountSpec>;
  amounts?: Record<string, RawUnit>;
  dish?: { text?: string } | null;
  scale?: { min: number; max: number };
  steps?: string[];
  rest?: Record<string, string>;
  portions?: number[];
}

export const NUTRIENTS = ['kcal', 'protein', 'fat', 'saturates', 'carbohydrate', 'sugars', 'fibre', 'salt'] as const;
export type Nutrient = (typeof NUTRIENTS)[number];
export type NutrientStatus = 'known' | 'about' | 'unknown' | 'at least';

/** One nutrient for one portion, with the checker's statuses ("about", "at least", unknown). */
export interface NutrientEntry {
  value: number | null;
  unit: string;
  status: NutrientStatus;
  known_part?: number;
  unknown_could_add_up_to?: number;
  unknown_share_of_known?: number | null;
  about?: boolean;
  at_least?: number;
  floor?: boolean;
}
export type Nutrition = Record<Nutrient, NutrientEntry>;

export interface SizeAmount {
  key: string;
  amount: number;
  base: Base;
  grams: number;
  measure: string;
}

export interface Size {
  /** The factor in hundredths: 100 is the recipe as written. */
  pct: number;
  authored: boolean;
  kcal: number | null;
  protein: number | null;
  /** The salt judged against 2 g, in whole hundredths of a gram. */
  salt_most_cg: number;
  amounts: SizeAmount[];
  nutrition: Nutrition;
}

export type DropReason = 'salt' | 'rule2' | 'protein' | 'range';
export type Limit = DropReason | 'max' | 'min' | 'fixed';

export interface Evaluated {
  pct: number;
  result: 'kept' | 'close' | 'dropped' | 'same';
  same_as?: number;
  reasons?: DropReason[];
  kcal?: number | null;
  protein?: number | null;
  salt_most_cg?: number;
}

export interface Sizes {
  floor_g: number | null;
  scale: { min: number; max: number };
  stepper: Size[];
  authored_index: number;
  limits: { up: Limit; down: Limit };
  evaluated: Evaluated[];
}

export interface RenderedIngredient {
  key: string;
  name: string;
  measure: string;
  grams: number;
}

export interface Rendered {
  pct: number;
  portions: number;
  ingredients: RenderedIngredient[];
  steps: string[];
  rest: string[];
}

/** Why the chosen size is the one shown: near the aim, at an end of the range (and why it stops there), or fixed. */
export type ChoiceReason = 'fixed' | 'sized' | 'closest' | `up:${Limit}` | `down:${Limit}`;

export const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
export type Meal = (typeof MEALS)[number];
export const RECIPE_DIETS = ['meat', 'fish', 'vegetarian', 'vegan'] as const;
export type RecipeDiet = (typeof RECIPE_DIETS)[number];
export const EQUIPMENT = ['hob', 'oven', 'microwave', 'kettle', 'blender', 'toaster'] as const;
export type Equipment = (typeof EQUIPMENT)[number];
export const KEEPS = ['freezes', 'fridge', 'packs', 'now'] as const;
export type Keeps = (typeof KEEPS)[number];

/** A recipe's search row in the import file: what the Recipes list filters and ranks on. */
export interface RecipeRow {
  code: string;
  id: string;
  name: string;
  meal: Meal;
  diet: RecipeDiet;
  /** Hands-on and cooking minutes for one portion. */
  minutes: number;
  /** Also needs a night in the fridge (overnight oats). */
  overnight: boolean;
  kcal: number;
  kcal_about: boolean;
  protein: number;
  carbohydrate: number;
  fat: number;
  saturates: number | null;
  saturates_min_g: number | null;
  sugars: number | null;
  fibre: number | null;
  fibre_min_g: number | null;
  salt: number | null;
  protein_per_100kcal_cg: number | null;
  allergens: string[];
  equipment: Equipment[];
  keeps: Keeps[];
  cost_band: number;
  protein_floor_g: number | null;
  sizes_kcal_min: number;
  sizes_kcal_max: number;
  fixed: boolean;
  portions: number[];
  /** "Also leave out": which of pork, beef, alcohol and allium it has, once the kitchen's export carries them. */
  tags?: string[];
  /** The browsing fields (browse.ts), from tool version 14: an import from before has none. */
  cuisine?: Cuisine;
  family?: Family;
  /** The pre-training band, null when the recipe isn't for before training. */
  fuel?: Fuel | null;
  /** The main protein (browse.ts), from tool version 15, on the search row only: null when none stands out; an import
   *  from before has none. */
  main_protein?: Protein | null;
  /** Its shop names with their aisles (cookwith.ts shopsOf): not in the export, worked out from the body by the import
   *  (25 Dec), for Cook with. A row written before has none. */
  shops?: [string, string][];
}
