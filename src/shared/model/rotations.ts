// Which meal ideas fit someone's preferences: the diet, budget, cooking time, allergens and foods to avoid. Pure
// functions, so the same answers give the same ideas.
import { mealFits } from './diet.ts';
import type { LibMeal, MealDiet } from './meals.ts';
import type { Allergen, Budget, CookTime, MealPrefs } from './prefs.ts';

export { cleanPrefs, DEFAULT_PREFS, type Budget, type CookTime, type Diet, type MealPrefs } from './prefs.ts';

const MAX_COST: Record<Budget, number> = { tight: 1, normal: 2, any: 3 };
const MAX_MINS: Record<CookTime, number> = { quick: 15, some: 30, any: Number.POSITIVE_INFINITY };

/** Group words that leave out a whole group of foods, by allergen or by what a meal is. Every allergen's name is here,
 *  so typing one leaves out at least what its Allergies button does. Keys are without plural endings. */
const GROUPS: Record<string, { allergens?: Allergen[]; diets?: MealDiet[]; words?: string[] }> = {
  dairy: { allergens: ['milk'] },
  milk: { allergens: ['milk'] },
  lactose: { allergens: ['milk'] },
  cheese: { words: ['cheese', 'cheddar'] },
  egg: { allergens: ['eggs'] },
  gluten: { allergens: ['gluten'] },
  wheat: { allergens: ['gluten'] },
  nut: { allergens: ['nuts', 'peanuts'] },
  peanut: { allergens: ['peanuts'] },
  soya: { allergens: ['soya'] },
  soy: { allergens: ['soya'] },
  fish: { allergens: ['fish'] },
  seafood: { allergens: ['fish', 'crustaceans', 'molluscs'] },
  shellfish: { allergens: ['crustaceans', 'molluscs'] },
  crustacean: { allergens: ['crustaceans'] },
  prawn: { allergens: ['crustaceans'] },
  shrimp: { allergens: ['crustaceans'] },
  crab: { allergens: ['crustaceans'] },
  lobster: { allergens: ['crustaceans'] },
  mollusc: { allergens: ['molluscs'] },
  celery: { allergens: ['celery'] },
  mustard: { allergens: ['mustard'] },
  sesame: { allergens: ['sesame'] },
  lupin: { allergens: ['lupin'] },
  sulphite: { allergens: ['sulphites'] },
  sulfite: { allergens: ['sulphites'] },
  meat: { diets: ['meat'] },
  tomato: { words: ['tomato', 'passata', 'salsa'] },
};
/** Lower case, accents taken off, and "yogurt" spelt one way. */
const norm = (t: string): string =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/yogurt/g, 'yoghurt');
/** A word without a plural ending: "nuts" → "nut", "tomatoes" → "tomato", "berries" → "berry". */
const stem = (w: string): string =>
  w.endsWith('ies') ? `${w.slice(0, -3)}y` : w.endsWith('oes') ? w.slice(0, -2) : w.endsWith('s') ? w.slice(0, -1) : w;
/** The words in "foods to avoid" (3 letters or more), normalised and without plural endings. */
export const avoidWords = (avoid: string): string[] =>
  norm(avoid)
    .split(/[,;\n]+/)
    .map((w) => w.trim().split(/\s+/).map(stem).join(' '))
    .filter((w) => w.length >= 3);

/** True if a food to avoid rules a meal out: a group word ("dairy", "fish", "meat", any allergen), also as the last
 *  word of a phrase ("oily fish", "tree nuts"); or any word in its name or ingredients that starts with it, or (for 4
 *  letters or more) ends with it ("corn" in sweetcorn). "-free" words don't count ("egg" isn't in "egg-free"). */
function avoids(meal: LibMeal, words: string[]): boolean {
  const text = norm([meal.n, ...meal.ing.map((i) => i[0])].join(' ')).replace(/\b[a-z]+-free\b/g, ' ');
  const tokens = text
    .split(/[^a-z]+/)
    .filter(Boolean)
    .map(stem);
  return words.some((w) => {
    const last = w.split(/[\s']+/).pop() ?? w;
    for (const g of [GROUPS[w], GROUPS[last]]) {
      if (g?.allergens?.some((a) => meal.allergens.includes(a))) return true;
      if (g?.diets?.includes(meal.diet)) return true;
    }
    const look = [w, ...(GROUPS[w]?.words ?? []), ...(GROUPS[last]?.words ?? [])];
    return look.some((x) =>
      /[\s']/.test(x) ? text.includes(x) : tokens.some((t) => t.startsWith(x) || (x.length >= 4 && t.endsWith(x))),
    );
  });
}

/** True if a meal fits: the diet (none of its exclusion tags is one the diet leaves out, Phase L6), budget and time,
 *  none of the allergens, and none of the foods to avoid. */
export function fits(meal: LibMeal, p: MealPrefs): boolean {
  if (!mealFits(p.diet, meal)) return false;
  if (meal.cost > MAX_COST[p.budget] || meal.mins > MAX_MINS[p.time]) return false;
  if (meal.allergens.some((a) => p.allergens.includes(a))) return false;
  return !avoids(meal, avoidWords(p.avoid));
}
