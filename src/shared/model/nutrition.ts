// Phase L6: the nutrients worth watching on each diet, from the Phase L research brief §4
// (notes/research/phaseL-research.md).
import type { Diet } from './diet.ts';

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
