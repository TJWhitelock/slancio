// Meal preferences: the UK's 14 allergens and the answers used to suggest weeks of meals, and how they're checked when
// loaded. Kept apart from the meal ideas so the server's checks don't need the whole list of meals.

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
export type Budget = 'tight' | 'normal' | 'any';
export type CookTime = 'quick' | 'some' | 'any';
export interface MealPrefs {
  diet: Diet;
  budget: Budget;
  time: CookTime;
  /** Foods to leave out, in the person's words, separated by commas. */
  avoid: string;
  /** Allergens: meals containing any of these are never suggested. */
  allergens: Allergen[];
  /** Phase I's preferences for meal ideas (shared/model/ideas.ts), stored beside these answers. */
  ideas?: unknown;
}
export const DEFAULT_PREFS: MealPrefs = { diet: 'any', budget: 'any', time: 'any', avoid: '', allergens: [] };

/** Text with control characters and angle brackets turned into spaces. */
const plain = (t: string): string =>
  Array.from(t, (ch) => (ch.charCodeAt(0) < 32 || ch === '\u007f' || ch === '<' || ch === '>' ? ' ' : ch)).join('');

/** Preferences from anywhere (a saved plan, a file): anything unknown falls back to the defaults. */
export function cleanPrefs(v: unknown): MealPrefs {
  const o = v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  const pick = <T extends string>(x: unknown, ok: readonly T[], d: T): T => (ok.includes(x as T) ? (x as T) : d);
  return {
    diet: pick(o.diet, ['any', 'pescatarian', 'vegetarian', 'vegan'], 'any'),
    budget: pick(o.budget, ['tight', 'normal', 'any'], 'any'),
    time: pick(o.time, ['quick', 'some', 'any'], 'any'),
    avoid: typeof o.avoid === 'string' ? plain(o.avoid).slice(0, 200) : '',
    allergens: Array.isArray(o.allergens) ? ALLERGENS.filter((a) => (o.allergens as unknown[]).includes(a)) : [],
  };
}
