// A recipe's sizes cut down to what the Recipes search reads (src/worker/recipes.ts), written by the import beside the
// full sizes (scripts/recipe-import.ts), so a search over 1,000 recipes reads a few hundred bytes a recipe instead of
// every size's amounts and full nutrition. The search picks, filters and ranks on these exactly as on the full sizes
// (rules.ts pickSize, sizeMatches and rank; test/recipes/slim.test.ts checks it on every made-up recipe): per size its
// factor, whether it is as written, its kcal, protein and salt as the scaler worked them out, and per nutrient the
// value, or when there is none the "at least" floor and the known part. Nothing else (no amounts, units, statuses or
// "about" marks), so these are never shown or used for anything but the search.
//
// The JSON is small on purpose: { c: [min, max], f: floor_g, a: authored_index, u: limits.up, d: limits.down,
// s: [[pct, authored 1|0, kcal, protein, salt_most_cg, kcal, protein, fat, saturates, carbohydrate, sugars, fibre,
// salt], ...] }, each nutrient a number (its value), null (nothing known), or [at_least, known_part] (either null).
//
// This file imports nothing but types: the release package runs the import on the deploy machine with Node alone.

import type { Limit, Nutrient, NutrientEntry, Size, Sizes } from './types.ts';

/** The nutrients in the order the slim form keeps them (types.ts NUTRIENTS). */
const ORDER: readonly Nutrient[] = ['kcal', 'protein', 'fat', 'saturates', 'carbohydrate', 'sugars', 'fibre', 'salt'];

type SlimNutrient = number | null | [number | null, number | null];
type SlimSize = [number, 0 | 1, number | null, number | null, number, ...SlimNutrient[]];
export interface SlimSizes {
  c: [number, number];
  f: number | null;
  a: number;
  u: Limit;
  d: Limit;
  s: SlimSize[];
}

function slimNutrient(e: NutrientEntry): SlimNutrient {
  if (e.value !== null) return e.value;
  const at = e.at_least ?? null,
    known = e.known_part ?? null;
  return at === null && known === null ? null : [at, known];
}

/** The sizes as the search reads them. */
export function slimSizes(sz: Omit<Sizes, 'evaluated'>): SlimSizes {
  return {
    c: [sz.scale.min, sz.scale.max],
    f: sz.floor_g,
    a: sz.authored_index,
    u: sz.limits.up,
    d: sz.limits.down,
    s: sz.stepper.map(
      (z) =>
        [
          z.pct,
          z.authored ? 1 : 0,
          z.kcal,
          z.protein,
          z.salt_most_cg,
          ...ORDER.map((k) => slimNutrient(z.nutrition[k])),
        ] as SlimSize,
    ),
  };
}

function fullNutrient(k: Nutrient, v: SlimNutrient | undefined): NutrientEntry {
  const unit = k === 'kcal' ? 'kcal' : 'g';
  if (typeof v === 'number') return { value: v, unit, status: 'known' };
  if (!Array.isArray(v)) return { value: null, unit, status: 'unknown' };
  const [at, known] = v;
  return {
    value: null,
    unit,
    status: at === null ? 'unknown' : 'at least',
    ...(at !== null ? { at_least: at } : {}),
    ...(known !== null ? { known_part: known } : {}),
  };
}

/** A size's nutrition, each nutrient made only when read (most searches read one or two of the eight). */
class SlimNutrition {
  readonly z: SlimSize;
  constructor(z: SlimSize) {
    this.z = z;
  }
}
for (const [i, k] of ORDER.entries())
  Object.defineProperty(SlimNutrition.prototype, k, {
    get(this: SlimNutrition) {
      return fullNutrient(k, this.z[5 + i]);
    },
    enumerable: true,
  });

/** Back to the shape the shared rules take: no amounts, and each nutrient with only what the search reads. */
export function fromSlim(s: SlimSizes): Sizes {
  const stepper: Size[] = s.s.map((z) => ({
    pct: z[0],
    authored: z[1] === 1,
    kcal: z[2],
    protein: z[3],
    salt_most_cg: z[4],
    amounts: [],
    nutrition: new SlimNutrition(z) as unknown as Size['nutrition'],
  }));
  return {
    floor_g: s.f,
    scale: { min: s.c[0], max: s.c[1] },
    stepper,
    authored_index: s.a,
    limits: { up: s.u, down: s.d },
    evaluated: [],
  };
}

/** Whether parsed JSON is a slim form this app can read (anything else: the search reads the full sizes). */
export function isSlim(v: unknown): v is SlimSizes {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const o = v as Record<string, unknown>;
  return (
    Array.isArray(o.c) &&
    typeof o.a === 'number' &&
    typeof o.u === 'string' &&
    typeof o.d === 'string' &&
    Array.isArray(o.s) &&
    o.s.length > 0 &&
    o.s.every((z) => Array.isArray(z) && z.length === 5 + ORDER.length && typeof z[0] === 'number')
  );
}
