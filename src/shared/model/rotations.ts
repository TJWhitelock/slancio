// Weeks of meals built from someone's preferences: which meal ideas fit, and three different weeks from them, each
// checked against the daily protein target. Pure functions, so the same answers give the same weeks.
import { type FoodTag, FOOD_TAGS, mealFits, mealTags } from './diet.ts';
import { type LibMeal, MEAL_LIBRARY, type MealDiet } from './meals.ts';
import type { Allergen, Budget, CookTime, MealPrefs } from './prefs.ts';

export { cleanPrefs, DEFAULT_PREFS, type Budget, type CookTime, type Diet, type MealPrefs } from './prefs.ts';
import type { Slot } from './types.ts';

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

/** Meals from the ideas that are in the plan now but no longer fit the answers (an allergen added later, say). */
export function misfits(ids: Iterable<string>, p: MealPrefs): LibMeal[] {
  const out = new Map<string, LibMeal>();
  for (const id of ids) {
    const x = MEAL_LIBRARY.find((y) => y.id === id);
    if (x && !fits(x, p)) out.set(x.id, x);
  }
  return [...out.values()];
}

/** How many meals each week has for each meal of the day. */
export const PER_SLOT: Record<Slot, number> = { breakfast: 3, lunch: 3, dinner: 4, snack: 2 };
const SLOT_LIST: readonly Slot[] = ['breakfast', 'lunch', 'dinner', 'snack'];
/** Monday to Sunday, as the plan numbers weekdays. */
const DAYS = [1, 2, 3, 4, 5, 6, 0] as const;

export interface Rotation {
  id: 'protein' | 'easy' | 'variety';
  name: string;
  why: string;
  meals: Record<Slot, LibMeal[]>;
  /** The meal for each weekday (0 = Sunday) and meal of the day, by id. */
  picks: Record<number, Partial<Record<Slot, string>>>;
  /** Planned protein for each weekday, Monday first. */
  perDay: number[];
  /** True when every day reaches the protein target. */
  meets: boolean;
  /** Phase L6: what its meals contain that a diet may leave out (all their tags). */
  tags: FoodTag[];
}

function lay(meals: Record<Slot, LibMeal[]>): Pick<Rotation, 'picks' | 'perDay'> {
  const picks: Rotation['picks'] = {},
    perDay: number[] = [];
  DAYS.forEach((wd, i) => {
    const row: Partial<Record<Slot, string>> = {};
    let p = 0;
    SLOT_LIST.forEach((sl, j) => {
      const list = meals[sl];
      // Each meal of the day starts at a different point, so the same meals don't always fall together.
      const x = list.length ? list[(i + j) % list.length] : undefined;
      if (x) {
        row[sl] = x.id;
        p += x.p;
      }
    });
    picks[wd] = row;
    perDay.push(p);
  });
  return { picks, perDay };
}

/** Swaps the lowest-protein meal for a better one from `pool`, while any day is short, until nothing better is left.
 *  Each week passes its own pool, so it keeps its character (cheap and quick, or different) while it's lifted. */
function lift(meals: Record<Slot, LibMeal[]>, pool: Record<Slot, LibMeal[]>, target: number): void {
  for (let guard = 0; guard < 40; guard++) {
    if (Math.min(...lay(meals).perDay) >= target) return;
    let best: { sl: Slot; i: number; to: LibMeal; gain: number } | null = null;
    for (const sl of SLOT_LIST)
      meals[sl].forEach((cur, i) => {
        for (const to of pool[sl]) {
          if (meals[sl].some((x) => x.id === to.id)) continue;
          const gain = to.p - cur.p;
          if (gain > 0 && (!best || gain > best.gain)) best = { sl, i, to, gain };
        }
      });
    if (!best) return;
    const b: { sl: Slot; i: number; to: LibMeal } = best;
    meals[b.sl][b.i] = b.to;
  }
}

/** A library meal that is vegetarian or vegan. */
export const vegetarian = (m: LibMeal): boolean => m.diet === 'veg' || m.diet === 'vegan';
/** Up to three different weeks of meals that fit the preferences, each lifted towards the protein target. Also says
 *  which meals of the day nothing fits. */
export function rotations(p: MealPrefs, target: number): { list: Rotation[]; empty: Slot[] } {
  // The weeks follow the diet type (Phase L6, the owner's decision 9 Dec: meat and fish meals come back for Pescatarian
  // and Anything; before, the built-in ideas were vegetarian whatever the answer). The answers' diet is the plan's diet
  // type (validate.ts keeps them the same).
  const pool = Object.fromEntries(
    SLOT_LIST.map((sl) => [sl, MEAL_LIBRARY.filter((x) => x.slot === sl && fits(x, p))]),
  ) as Record<Slot, LibMeal[]>;
  const empty = SLOT_LIST.filter((sl) => !pool[sl].length);
  const byP = (a: LibMeal, b: LibMeal): number => b.p - a.p || a.id.localeCompare(b.id);
  const take = (sort: (a: LibMeal, b: LibMeal) => number, skip: Set<string> = new Set()) =>
    Object.fromEntries(
      SLOT_LIST.map((sl) => {
        const s = [...pool[sl]].sort(sort),
          fresh = s.filter((x) => !skip.has(x.id));
        return [sl, [...fresh, ...s.filter((x) => skip.has(x.id))].slice(0, PER_SLOT[sl])];
      }),
    ) as Record<Slot, LibMeal[]>;
  const only = (keep: (x: LibMeal, sl: Slot) => boolean) =>
    Object.fromEntries(SLOT_LIST.map((sl) => [sl, pool[sl].filter((x) => keep(x, sl))])) as Record<Slot, LibMeal[]>;
  // Most protein: the best that fit, lifted from all of them.
  const protein = take(byP);
  lift(protein, pool, target);
  // Quick and cheap: lifted only with meals no dearer and no slower than the ones it already has.
  const easy = take((a, b) => a.cost - b.cost || a.mins - b.mins || byP(a, b));
  const worst = (sl: Slot) => ({
    cost: Math.max(0, ...easy[sl].map((x) => x.cost)),
    mins: Math.max(0, ...easy[sl].map((x) => x.mins)),
  });
  lift(
    easy,
    only((x, sl) => x.cost <= worst(sl).cost && x.mins <= worst(sl).mins),
    target,
  );
  // Something different: meals the protein week doesn't use (after it was lifted), lifted only with those.
  const used = new Set(SLOT_LIST.flatMap((sl) => protein[sl].map((x) => x.id)));
  const variety = take(byP, used);
  lift(
    variety,
    only((x) => !used.has(x.id)),
    target,
  );
  // Still short of the target: the snacks are filled from every snack that fits, whatever the week's character, so a
  // ready-made week reaches the target where the snacks can do it (I-int r1a #5).
  const snacksOnly = only((_, sl) => sl === 'snack');
  for (const w of [protein, easy, variety]) lift(w, snacksOnly, target);
  const plans: [Rotation['id'], string, string, Record<Slot, LibMeal[]>][] = [
    ['protein', 'Most protein', 'The highest-protein meals that fit.', protein],
    ['easy', 'Quick and cheap', 'The cheapest and quickest meals that fit.', easy],
    ['variety', 'Something different', 'Meals the first week doesn’t use, where there are enough.', variety],
  ];
  const list: Rotation[] = [];
  const seen = new Set<string>();
  for (const [id, name, why, meals] of plans) {
    const key = SLOT_LIST.map((sl) =>
      meals[sl]
        .map((x) => x.id)
        .sort()
        .join('+'),
    ).join('|');
    if (seen.has(key)) continue; // the same meals as a week already offered
    seen.add(key);
    const laid = lay(meals),
      all = Object.values(meals).flat();
    list.push({
      id,
      name,
      why,
      meals,
      ...laid,
      meets: Math.min(...laid.perDay) >= target,
      tags: FOOD_TAGS.filter((t) => all.some((x) => mealTags(x).includes(t))),
    });
  }
  return { list: empty.length === SLOT_LIST.length ? [] : list, empty };
}

/**
 * A ready-made week's protein, plainly: "About 112 g of protein a day, at least 100 g on every day." when every day
 * reaches the target; "About 104 g a day, some days come to 84 g." when the average does but some days don't; and
 * "About 87 g a day, a little under your 100 g." (or "under", more than 15 g short) when the average doesn't. No foods
 * are named and no lower target is suggested. `short` is said after the amount (the meals nothing fits).
 */
export function proteinLine(perDay: readonly number[], target: number, short = ''): string {
  const avg = Math.round(perDay.reduce((a, b) => a + b, 0) / Math.max(1, perDay.length)),
    low = Math.min(...perDay);
  if (low >= target) return `About ${avg} g of protein a day${short}, at least ${low} g on every day.`;
  if (avg >= target) return `About ${avg} g a day${short}, some days come to ${low} g.`;
  return `About ${avg} g a day${short}, ${target - avg <= 15 ? 'a little under' : 'under'} your ${target} g.`;
}
