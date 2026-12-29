// Meal preferences: the UK's 14 allergens and the diet kept with them, and how they're checked when loaded.

export const ALLERGENS = [
  'celery',
  'gluten',
  'crustaceans',
  'eggs',
  'fish',
  'lupin',
  'milk',
  'molluscs',
  'mustard',
  'nuts',
  'peanuts',
  'sesame',
  'soya',
  'sulphites',
] as const;
export type Allergen = (typeof ALLERGENS)[number];
export const ALLERGEN_NAME: Record<Allergen, string> = {
  celery: 'Celery',
  gluten: 'Gluten',
  crustaceans: 'Crustaceans',
  eggs: 'Eggs',
  fish: 'Fish',
  lupin: 'Lupin',
  milk: 'Milk',
  molluscs: 'Molluscs',
  mustard: 'Mustard',
  nuts: 'Tree nuts',
  peanuts: 'Peanuts',
  sesame: 'Sesame',
  soya: 'Soya',
  sulphites: 'Sulphites',
};

export type Diet = 'any' | 'pescatarian' | 'vegetarian' | 'vegan';
export interface MealPrefs {
  diet: Diet;
  /** Allergens: recipes with any of these are left out. */
  allergens: Allergen[];
}
export const DEFAULT_PREFS: MealPrefs = { diet: 'any', allergens: [] };

/** Preferences from anywhere (a saved plan, a file): anything unknown falls back to the defaults. */
export function cleanPrefs(v: unknown): MealPrefs {
  const o = v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  const pick = <T extends string>(x: unknown, ok: readonly T[], d: T): T => (ok.includes(x as T) ? (x as T) : d);
  return {
    diet: pick(o.diet, ['any', 'pescatarian', 'vegetarian', 'vegan'], 'any'),
    allergens: Array.isArray(o.allergens) ? ALLERGENS.filter((a) => (o.allergens as unknown[]).includes(a)) : [],
  };
}
