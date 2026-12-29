// Phase L6: protein-rich snack ideas and the nutrients worth watching on each diet, from the Phase L research brief §4
// (notes/research/phaseL-research.md). Protein values are USDA FoodData Central (SR Legacy), as the brief gives them,
// for a typical UK portion. The protein suggestion went with its card (readiness R14).
import type { Diet } from './diet.ts';
import type { Aisle, LibMeal } from './meals.ts';
import type { Allergen } from './prefs.ts';

/**
 * Snack ideas from the brief's protein-rich foods (§4.4), where a food is a snack on its own (the app's style: a short
 * name and its portion). Their protein is the brief's per portion. Their calories (not in the brief) are per portion from UK CoFID or the same
 * FoodData Central entry, checked against typical UK labels (small fixes, 11 Dec); null where no figure agrees with the
 * protein, so `noKcal` says so (the app shows protein only, and logs no calories). Skyr has no number: `label` says to
 * read the pack. Eggs and edamame are snack ideas already.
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

/* ----- copy (§6): short lines, no lessons ----- */
// No referral lines (owner, 16–17 Dec): no GP, dietitian or pharmacist line. The vegan B12, omega-3 and iodine lines
// name a supplement, as NHS and BDA advice does (Tom kept them, 29 Dec). No health questions (final walkthrough,
// 23 Dec): the oily fish line that asked about pregnancy went.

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
