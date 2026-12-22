// Phase L6: protein-rich foods, protein guidance and the nutrients worth watching on each diet, from the Phase L
// research brief §4 (notes/research/phaseL-research.md). Protein values are USDA FoodData Central (SR Legacy) per
// 100 g, as the brief gives them, with a typical UK portion; foods the brief says to "use the pack label" for carry no
// number. General guidance, not personal advice: the protein helper only proposes a figure and never changes a target.
import { type Diet, type FoodTag, fitsDiet } from './diet.ts';
import type { Aisle, LibMeal } from './meals.ts';
import type { Allergen } from './prefs.ts';

/* ----- protein-rich foods (§4.4) ----- */
export interface ProteinFood {
  id: string;
  /** The food, as the list shows it. */
  n: string;
  tags: readonly FoodTag[];
  allergens: readonly Allergen[];
  /** Grams of protein per 100 g, or null: check the pack label. */
  per100: number | null;
  /** A typical UK portion, in words ("150 g", "2 large (100 g)"). */
  portion: string;
  /** Grams of protein in that portion, or null: check the pack label. */
  perPortion: number | null;
  /** The USDA FoodData Central id the figure is from. */
  fdc: number | null;
}
const f = (
  id: string,
  n: string,
  tags: FoodTag[],
  allergens: Allergen[],
  per100: number | null,
  portion: string,
  perPortion: number | null,
  fdc: number | null,
): ProteinFood => ({ id, n, tags, allergens, per100, portion, perPortion, fdc });
/** The brief's table, in its order, then the foods it says to read the pack label for. */
export const PROTEIN_FOODS: readonly ProteinFood[] = [
  f('chicken', 'Chicken breast, roasted', ['poultry'], [], 31.0, '120 g', 37, 171477),
  f('beef', 'Beef mince 90% lean, cooked', ['meat'], [], 28.4, '100 g', 28, 171794),
  f('salmon', 'Salmon, farmed, cooked', ['fish'], ['fish'], 22.1, '140 g', 31, 175168),
  f('cod', 'Cod, cooked', ['fish'], ['fish'], 22.8, '140 g', 32, 171956),
  f('tuna', 'Tuna, tinned in water, drained', ['fish'], ['fish'], 19.4, '100 g', 19, 173709),
  f('prawns', 'Prawns, cooked', ['shellfish'], ['crustaceans'], 24.0, '80 g', 19, 175180),
  f('eggs', 'Eggs', ['egg'], ['eggs'], 12.6, '2 large (100 g)', 13, 171287),
  f('greek', 'Greek-style yoghurt, low-fat', ['dairy'], ['milk'], 9.95, '150 g', 15, 170903),
  f('cottage', 'Cottage cheese, 1% fat', ['dairy'], ['milk'], 12.4, '100 g', 12, 173417),
  f('cheddar', 'Cheddar', ['dairy'], ['milk'], 22.9, '30 g', 7, 173414),
  f('milk', 'Milk', ['dairy'], ['milk'], 3.15, '250 ml', 8, 171265),
  f('tofu', 'Tofu, firm, calcium-set', [], ['soya'], 17.3, '100 g', 17, 172475),
  f('tempeh', 'Tempeh', [], ['soya'], 20.3, '100 g', 20, 174272),
  f('edamame', 'Edamame', [], ['soya'], 11.9, '80 g', 10, 168411),
  f('lentils', 'Lentils, boiled', [], [], 9.02, '150 g', 14, 172421),
  f('chickpeas', 'Chickpeas, boiled', [], [], 8.86, '150 g', 13, 173757),
  f('kidney', 'Kidney beans, boiled', [], [], 9.49, '150 g', 14, 175197),
  f('black', 'Black beans, boiled', [], [], 8.86, '150 g', 13, 173735),
  f('soya-drink', 'Soya drink, unsweetened, fortified', [], ['soya'], 2.86, '250 ml', 7, 175215),
  f('hemp', 'Hemp seeds, hulled', [], [], 31.6, '30 g', 9, 170148),
  f('peanut', 'Peanut butter', [], ['peanuts'], 22.2, '2 tbsp (32 g)', 7, 172470),
  f('almonds', 'Almonds', [], ['nuts'], 21.2, '30 g', 6, 170567),
  f('oats', 'Oats, dry', [], ['gluten'], 13.2, '40 g', 5, 173904),
  f('quinoa', 'Quinoa, cooked', [], [], 4.4, '185 g', 8, 168917),
  // Use the pack label (§4.4): no reputable per-100 g figure was found for these. Quorn has egg white; seitan is
  // wheat gluten; protein powders vary (whey is from milk), so they are tagged cautiously.
  f('quorn', 'Quorn and other mycoprotein', ['egg'], ['eggs'], null, 'Check the pack', null, null),
  f('seitan', 'Seitan', [], ['gluten', 'soya'], null, 'Check the pack', null, null),
  f('skyr', 'Skyr', ['dairy'], ['milk'], null, 'Check the pack', null, null),
  f('baked-beans', 'Baked beans', [], [], null, 'Check the pack', null, null),
  f('powder', 'Protein powder', ['dairy'], ['milk', 'soya'], null, 'Check the pack', null, null),
];
/** The protein-rich foods a diet eats, without any of the allergens given. */
export const proteinFoods = (diet: Diet, allergens: readonly Allergen[] = []): ProteinFood[] =>
  PROTEIN_FOODS.filter((x) => fitsDiet(diet, x.tags) && !x.allergens.some((a) => allergens.includes(a)));

/**
 * Snack ideas made from the table, where a food is a snack on its own (the app's style: a short name and its portion).
 * Their protein is the table's per portion. Their calories (not in the brief) are per portion from UK CoFID or the same
 * FoodData Central entry, checked against typical UK labels (small fixes, 11 Dec); null where no figure agrees with the
 * protein, so `noKcal` says so (the app shows protein only, and logs no calories). Skyr has no number: `label` says to
 * read the pack. Foods that are part of a meal (mince, lentils, tofu) stay in the list above; eggs and edamame are
 * snack ideas already.
 */
const snack = (
  id: string,
  n: string,
  kcal: number | null,
  p: number,
  diet: LibMeal['diet'],
  allergens: Allergen[],
  ing: [string, number, 'g' | 'ml' | '', Aisle],
  more: Partial<LibMeal> = {},
): LibMeal => ({
  id: `lib-pf-${id}`,
  slot: 'snack',
  n,
  kcal: kcal ?? 0,
  p,
  mins: 2,
  cost: 1,
  diet,
  allergens,
  ing: [ing],
  ...(kcal === null ? { noKcal: true as const } : {}),
  ...more,
});
export const PROTEIN_SNACKS: readonly LibMeal[] = [
  snack('cottage', 'Cottage cheese (100 g)', 100, 12, 'veg', ['milk'], ['Cottage cheese', 100, 'g', 'dairy']),
  snack(
    'greek',
    'Low-fat Greek-style yoghurt (150 g)',
    110,
    15,
    'veg',
    ['milk'],
    ['Low-fat Greek-style yoghurt', 150, 'g', 'dairy'],
  ),
  snack('milk', 'A glass of milk (250 ml)', 120, 8, 'veg', ['milk'], ['Semi-skimmed milk', 250, 'ml', 'dairy']),
  snack(
    'soya',
    'A glass of fortified soya drink (250 ml)',
    80,
    7,
    'vegan',
    ['soya'],
    ['Soya milk', 250, 'ml', 'chilled'],
  ),
  snack('almonds', 'A handful of almonds (30 g)', 185, 6, 'vegan', ['nuts'], ['Almonds', 30, 'g', 'cupboard'], {
    cost: 2,
  }),
  snack('tuna', 'Tuna in water (100 g, drained)', null, 19, 'fish', ['fish'], ['Tuna (tins)', 1, '', 'cupboard'], {
    mins: 3,
  }),
  snack(
    'chicken',
    'Cold roast chicken breast (120 g)',
    185,
    37,
    'meat',
    [],
    ['Cooked chicken breast', 120, 'g', 'meat'],
    {
      cost: 2,
    },
  ),
  snack('skyr', 'A pot of skyr', null, 0, 'veg', ['milk'], ['Skyr', 150, 'g', 'dairy'], { label: true }),
];

/* ----- protein guidance (§4.2) ----- */
/** What the plan is mostly for: weight training, cardio only, or neither. */
export type PlanKind = 'gym' | 'cardio' | 'none';
/** g/kg a day: 1.6 for gym plans and 1.4 for cardio-only plans (both conventions inside the ranges in [23][24]), the
 *  range the app offers, and about 0.3 g/kg per meal over about four meals or snacks. Moderate protein sets 0.8 g/kg
 *  instead (MODERATE_G_PER_KG in foodprefs.ts), below this range. */
export const PROTEIN = { gym: 1.6, cardio: 1.4, lo: 1.2, hi: 2.0, perMeal: 0.3, meals: 4 } as const;
/** Weights the helper works from (kg); outside them it proposes nothing. */
export const WEIGHT_RANGE = { lo: 30, hi: 300 } as const;
export interface ProteinGuide {
  /** The suggested daily figure, in grams (to the nearest 5). */
  perDay: number;
  perKg: number;
  /** The range the app offers (1.2 to 2.0 g/kg), in grams. Moderate protein's 0.8 g/kg (foodprefs.ts) is below it. */
  lo: number;
  hi: number;
  /** About this much at each meal or snack (0.3 g/kg). */
  perMeal: number;
  /** The person's current target, as given, and it in g/kg. */
  current: number | null;
  currentPerKg: number | null;
  /** The suggestion differs from the current target by 5 g or more: worth offering. */
  differs: boolean;
  /** The current target is above 2.0 g/kg: show PROTEIN_HIGH_LINE. */
  high: boolean;
}
const to5 = (g: number): number => Math.round(g / 5) * 5;
/**
 * A protein figure to propose for a weight and plan, with the range and a per-meal amount. Proposes only: the caller
 * shows it with "Use it" and the person decides; nothing here changes a target. Null for a plan with no training or a
 * weight outside 30 to 300 kg (nothing sensible to propose).
 */
export function proteinSuggestion(
  weightKg: number,
  kind: PlanKind,
  current: number | null = null,
  /** Moderate protein on (Meal preferences, 21 Dec): this figure a kg instead (0.8), whatever the plan. */
  moderate?: number,
): ProteinGuide | null {
  if (
    (kind === 'none' && moderate === undefined) ||
    !Number.isFinite(weightKg) ||
    weightKg < WEIGHT_RANGE.lo ||
    weightKg > WEIGHT_RANGE.hi
  )
    return null;
  const perKg = moderate ?? PROTEIN[kind as Exclude<PlanKind, 'none'>],
    perDay = to5(weightKg * perKg),
    cur = current != null && Number.isFinite(current) && current > 0 ? current : null,
    curKg = cur == null ? null : Math.round((cur / weightKg) * 10) / 10;
  return {
    perDay,
    perKg,
    lo: to5(weightKg * PROTEIN.lo),
    hi: to5(weightKg * PROTEIN.hi),
    perMeal: to5(weightKg * PROTEIN.perMeal),
    current: cur,
    currentPerKg: curKg,
    differs: cur == null || Math.abs(cur - perDay) >= 5,
    high: cur != null && cur / weightKg > PROTEIN.hi,
  };
}
/** The plan's kind for protein: weight training when training is tracked with workouts a week, cardio only when
 *  training is tracked with cardio sessions but no workouts, else none. */
export const planKind = (train: boolean, lifts: number, cardioSessions = 0): PlanKind =>
  !train ? 'none' : lifts > 0 ? 'gym' : cardioSessions > 0 ? 'cardio' : 'none';

/* ----- copy (§6): short lines, no lessons ----- */
// No referral lines (owner, 16–17 Dec): no GP, dietitian or pharmacist line, and no supplement line.
export const PROTEIN_HIGH_LINE = "Higher targets aren't right for everyone.";
/** For Anything and Pescatarian, beside the fish line (§4.3). */
export const OILY_FISH_LINE =
  'Pregnant, breastfeeding or might become pregnant? No more than two portions of oily fish a week.';

/* ----- nutrients worth watching (§4.3): one short line each ----- */
export interface Nutrient {
  k: 'vitd' | 'b12' | 'iron' | 'calcium' | 'omega3' | 'iodine' | 'zinc';
  name: string;
  line: string;
}
const VIT_D: Nutrient = {
  k: 'vitd',
  name: 'Vitamin D',
  line: '10 µg a day is worth considering in autumn and winter.',
};
const VIT_D_VEGAN: Nutrient = {
  k: 'vitd',
  name: 'Vitamin D',
  line: '10 µg a day in autumn and winter, from a non-animal source.',
};
const FISH_OMEGA: Nutrient = { k: 'omega3', name: 'Omega-3', line: 'Two portions of fish a week, one of them oily.' };
const PLANT_OMEGA: Nutrient = { k: 'omega3', name: 'Omega-3', line: 'Linseed, chia, hemp, walnuts or rapeseed oil.' };
const IRON: Nutrient = {
  k: 'iron',
  name: 'Iron',
  line: 'Beans, lentils, tofu, dark leafy greens and fortified cereals.',
};
const ZINC: Nutrient = { k: 'zinc', name: 'Zinc', line: 'Beans, lentils, nuts, seeds and wholegrains.' };
export const NUTRIENTS: Record<Diet, readonly Nutrient[]> = {
  any: [VIT_D, FISH_OMEGA],
  pescatarian: [VIT_D, FISH_OMEGA],
  vegetarian: [
    VIT_D,
    { k: 'b12', name: 'B12', line: 'Milk, cheese, eggs and fortified foods.' },
    IRON,
    PLANT_OMEGA,
    ZINC,
  ],
  vegan: [
    VIT_D_VEGAN,
    { k: 'b12', name: 'B12', line: 'Fortified foods; a supplement may be needed.' },
    IRON,
    {
      k: 'calcium',
      name: 'Calcium',
      line: 'About 700 mg a day: fortified soya, oat or pea drinks, calcium-set tofu, tahini or bread.',
    },
    { ...PLANT_OMEGA, line: 'Linseed, chia, hemp, walnuts, rapeseed oil or an algae supplement.' },
    { k: 'iodine', name: 'Iodine', line: 'Fortified plant drinks or a supplement.' },
    ZINC,
  ],
};
/** The nutrients worth watching on a diet, as "Name: line." strings, in order. */
export const nutrientLines = (diet: Diet): string[] => NUTRIENTS[diet].map((x) => `${x.name}: ${x.line}`);
