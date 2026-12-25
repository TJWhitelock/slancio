// The import check for the kitchen repo's export file. The import refuses the whole file on any problem, so a bad
// file never replaces the live recipes. It checks:
//  * the export is from the kitchen tools' version this scaler matches (TOOL_VERSION), and no other;
//  * exactly the allowed fields everywhere, with lengths, value sets and number ranges;
//  * codes of 16 characters or fewer that pass the app's id rule, each used once;
//  * no "<" or ">" in any text, and no control characters;
//  * equipment from the app's six, or the kitchen's ['none'] (no equipment), which the checked entries carry as [];
//  * allergens only from the app's 14 (src/shared/model/prefs.ts);
//  * tags ("Also leave out": pork, beef, alcohol, allium; src/shared/model/leaveout.ts) on the search row and the page:
//    from those four, the same on both; every entry has them from tool version 14 (the kitchen's export always writes
//    them from then, in that order; [] means none of the four);
//  * from tool version 14, the browsing fields on the search row and the page, the same on both (browse.ts): `cuisine`
//    and `family` from the kitchen's lists, never null, the family one of its meal's; `fuel` a pre-training band or
//    null (always there), a snack band only on a pre-training snack and every pre-training snack with one, the meal
//    band only on a breakfast, lunch or dinner;
//  * from tool version 15, `main_protein` on the search row only (not the page): one of the kitchen's keys (browse.ts
//    PROTEINS), or null when none stands out; always there;
//  * none of the banned foods (grapefruit, cranberry juice, kelp, sea moss, liquorice, potassium salt substitutes);
//  * no size over 2.00 g salt;
//  * every size worked out again by the TypeScript scaler equals the exported one (the Python scaler's), and so do
//    the nutrition, the measures and the limits; every size renders for every portion with no token left;
//  * sizes_nofloor, when an entry has it (the sizes with the protein floor at 0, for Moderate protein): the same shape,
//    floor_g 0, no size over 2.00 g salt, and every size equal to the TypeScript scaler's with the floor at 0.

import { LEAVE_OUT } from '../model/leaveout.ts';
import { browseProblem, CUISINE_KEYS, type Family, FAMILY_KEYS, type Fuel, FUEL_KEYS, PROTEIN_KEYS } from './browse.ts';
import { ALLERGENS } from '../model/prefs.ts';
import { cleanId } from '../model/validate.ts';
import { amountsOf, render, shareProblems } from './render.ts';
import { nutritionFor, Parsed, sizes as scaleSizes } from './scale.ts';
import {
  EQUIPMENT,
  type Food,
  KEEPS,
  MEALS,
  NUTRIENTS,
  RECIPE_DIETS,
  type RecipeRow,
  type RecipeV2,
  type Sizes,
} from './types.ts';
import { UnitError } from './units.ts';
import { LINE_PORTIONS } from './words.ts';

export const EXPORT_FORMAT = 1;
/** The kitchen tools' version the TypeScript scaler and renderer match exactly (tools/check.py TOOL_VERSION). An export
 *  from any other version is refused: its sizes or words may differ from what this app works out. */
export const TOOL_VERSION = '15';
export const RECIPE_FORMAT = 2;
export const CODE_MAX = 16;
/** The most recipes one import takes. The search is measured within the Worker's CPU time at 1,000
 *  (test/server/recipes-load.test.ts); going past 1,200 needs another performance step first. */
export const MAX_RECIPES = 1200;
export const SALT_MAX_CG = 200;

/** Foods no recipe may contain, in any name or step: they interact with common medicines or carry too much iodine or
 *  potassium for some people. */
export const BANNED_FOODS: readonly [string, RegExp][] = [
  ['grapefruit', /grapefruit/i],
  ['cranberry juice', /cranberry\s+juice/i],
  ['kelp', /\bkelp\b/i],
  ['sea moss', /\bsea\s*moss\b|\birish\s+moss\b/i],
  ['liquorice', /liquorice|licorice/i],
  [
    'potassium salt substitute',
    /potassium\s+chloride|salt\s+substitute|lo-?\s?salt|low[\s-]sodium\s+salt|\bsaxa\s+so\s+low\b/i,
  ],
];

export const AISLES = ['veg', 'meat', 'dairy', 'chilled', 'bakery', 'cupboard', 'frozen'] as const;
const FOOD_KEYS = ['kcal', 'protein', 'fat', 'saturates', 'carbohydrate', 'sugars', 'fibre', 'sodium_mg'] as const;
const ROW_FIELDS = [
  'code',
  'id',
  'name',
  'meal',
  'diet',
  'minutes',
  'overnight',
  'kcal',
  'kcal_about',
  'protein',
  'carbohydrate',
  'fat',
  'saturates',
  'saturates_min_g',
  'sugars',
  'fibre',
  'fibre_min_g',
  'salt',
  'protein_per_100kcal_cg',
  'allergens',
  'equipment',
  'keeps',
  'cost_band',
  'protein_floor_g',
  'sizes_kcal_min',
  'sizes_kcal_max',
  'fixed',
  'portions',
] as const;
/** On the search row and the page alike: needed from tool version 14 (TAGS_FROM), with the browsing fields. */
const TAGS = 'tags';
const TAGS_FROM = 14;
const BROWSE = ['cuisine', 'family', 'fuel'] as const;
const FROM_14 = [TAGS, ...BROWSE];
/** On the search row only, needed from tool version 15 (PROTEIN_FROM). */
const MAIN_PROTEIN = 'main_protein';
const PROTEIN_FROM = 15;
const BODY_REQUIRED = [
  'code',
  'id',
  'name',
  'meal',
  'diet',
  'serves',
  'scale',
  'dish',
  'equipment',
  'keeps',
  'prep_mins',
  'cook_mins',
  'steps',
  'step_mins',
  'storage',
  'rest',
  'portions',
  'portions_line',
  'ingredients',
  'measures',
  'nutrition_per_serving',
  'allergens',
  'review',
];
const BODY_OPTIONAL = ['counts', 'amounts', 'alongside', 'oven', 'overnight'];

/** Tags from the four, each once, in the app's order (the kitchen writes them so). */
function checkTags(P: Problems, where: string, v: unknown): void {
  if (!P.setOf(where, v, LEAVE_OUT)) return;
  if (
    !sameJson(
      v,
      LEAVE_OUT.filter((k) => v.includes(k)),
    )
  )
    P.add(where, `must be in the order ${LEAVE_OUT.join(', ')}`);
}
/** The browsing fields from the kitchen's lists (their fit with the meal is checked once the row matches the body). */
function checkBrowse(P: Problems, where: string, o: Obj): void {
  P.oneOf(`${where}.cuisine`, o.cuisine, CUISINE_KEYS);
  P.oneOf(`${where}.family`, o.family, FAMILY_KEYS);
  if (o.fuel !== null) P.oneOf(`${where}.fuel`, o.fuel, FUEL_KEYS);
}
const NUTRIENT_FIELDS = [
  'value',
  'unit',
  'status',
  'known_part',
  'unknown_could_add_up_to',
  'unknown_share_of_known',
  'about',
  'at_least',
  'floor',
];
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const KEY_RE = /^[a-z][a-z0-9_]{0,23}$/;
const NUM_CELL_RE = /^\d+(?:\.\d+)?$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const HEX64_RE = /^[a-f0-9]{64}$/;
/** The kitchen's equipment for a recipe that needs none (no-cook: only ever on its own). The checked entries carry an
 *  empty list instead, so the No-cook and Microwave only filters let it through. */
const NO_EQUIPMENT = 'none';
/** The longest food value as text: CoFID figures the kitchen works out can carry a float's 17 digits. */
const CELL_MAX = 24;
/** The longest text anywhere in the file (a step or the credit line). */
const TEXT_MAX = 1000;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const isInt = (v: unknown, lo: number, hi: number): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= lo && v <= hi;
const isNum = (v: unknown, lo: number, hi: number): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;

/** A checked export entry: the search row, the recipe page's body, and the sizes. */
export interface ExportEntry {
  code: string;
  row: RecipeRow;
  body: Obj & RecipeV2;
  sizes: Omit<Sizes, 'evaluated'>;
  /** The sizes with the protein floor at 0 (Moderate protein ranks with these), when the export has them. */
  sizes_nofloor?: Omit<Sizes, 'evaluated'>;
}
export type ExportCheck = { ok: true; recipes: ExportEntry[] } | { ok: false; problems: string[] };

/** Equal as JSON values, whatever the key order (Python writes 46.0 where JSON.parse reads 46: the same number). */
export function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((x, i) => sameJson(x, b[i]));
  }
  if (isObj(a) && isObj(b)) {
    const ka = Object.keys(a).filter((k) => a[k] !== undefined),
      kb = Object.keys(b).filter((k) => b[k] !== undefined);
    return ka.length === kb.length && ka.every((k) => Object.hasOwn(b, k) && sameJson(a[k], b[k]));
  }
  return false;
}

class Problems {
  readonly list: string[] = [];
  add(where: string, what: string): void {
    if (this.list.length < 200) this.list.push(`${where}: ${what}`);
  }
  /** Exactly these fields (optional ones may be missing). */
  fields(where: string, o: unknown, required: readonly string[], optional: readonly string[] = []): o is Obj {
    if (!isObj(o)) {
      this.add(where, 'must be an object');
      return false;
    }
    const extra = Object.keys(o).filter((k) => !required.includes(k) && !optional.includes(k));
    const missing = required.filter((k) => !Object.hasOwn(o, k));
    if (extra.length) this.add(where, `unexpected field(s) ${extra.sort().join(', ')}`);
    if (missing.length) this.add(where, `missing field(s) ${missing.join(', ')}`);
    return !extra.length && !missing.length;
  }
  text(where: string, v: unknown, max: number, empty = false): v is string {
    if (typeof v !== 'string' || (!empty && !v.trim()) || v.length > max) {
      this.add(where, `must be text of ${empty ? 0 : 1} to ${max} characters`);
      return false;
    }
    return true;
  }
  oneOf<T extends string>(where: string, v: unknown, ok: readonly T[]): v is T {
    if (!ok.includes(v as T)) {
      this.add(where, `must be one of ${ok.join(', ')}`);
      return false;
    }
    return true;
  }
  setOf<T extends string>(where: string, v: unknown, ok: readonly T[], max = ok.length): v is T[] {
    if (!Array.isArray(v) || v.length > max || new Set(v).size !== v.length || !v.every((x) => ok.includes(x as T))) {
      this.add(where, `must be a list of different values from ${ok.join(', ')}`);
      return false;
    }
    return true;
  }
  int(where: string, v: unknown, lo: number, hi: number): v is number {
    if (!isInt(v, lo, hi)) this.add(where, `must be a whole number from ${lo} to ${hi}`);
    return isInt(v, lo, hi);
  }
  num(where: string, v: unknown, lo: number, hi: number, nullable = false): boolean {
    const ok = (nullable && v === null) || isNum(v, lo, hi);
    if (!ok) this.add(where, `must be a number from ${lo} to ${hi}${nullable ? ' or null' : ''}`);
    return ok;
  }
  bool(where: string, v: unknown): void {
    if (typeof v !== 'boolean') this.add(where, 'must be true or false');
  }
}

/** Every text in the file, with where it is: for the "<"/">" and control-character checks and the banned foods. */
function texts(v: unknown, where: string, out: [string, string][] = []): [string, string][] {
  if (typeof v === 'string') out.push([where, v]);
  else if (Array.isArray(v)) v.forEach((x, i) => void texts(x, `${where}[${i}]`, out));
  else if (isObj(v))
    for (const [k, x] of Object.entries(v)) {
      out.push([`${where} (field name)`, k]);
      texts(x, `${where}.${k}`, out);
    }
  return out;
}

function checkNutrition(P: Problems, where: string, n: unknown): void {
  if (!P.fields(where, n, NUTRIENTS)) return;
  for (const k of NUTRIENTS) {
    const e: unknown = n[k];
    const w = `${where}.${k}`;
    if (!P.fields(w, e, ['value', 'unit', 'status'], NUTRIENT_FIELDS.slice(3))) continue;
    P.num(`${w}.value`, e.value, 0, 10000, true);
    P.oneOf(`${w}.unit`, e.unit, [k === 'kcal' ? 'kcal' : 'g']);
    P.oneOf(`${w}.status`, e.status, ['known', 'about', 'unknown', 'at least']);
    for (const f of ['known_part', 'unknown_could_add_up_to', 'at_least'])
      if (Object.hasOwn(e, f)) P.num(`${w}.${f}`, e[f], 0, 100000);
    if (Object.hasOwn(e, 'unknown_share_of_known'))
      P.num(`${w}.unknown_share_of_known`, e.unknown_share_of_known, 0, 1e9, true);
    for (const f of ['about', 'floor']) if (Object.hasOwn(e, f)) P.bool(`${w}.${f}`, e[f]);
  }
}

function checkFood(P: Problems, where: string, f: unknown): void {
  if (!P.fields(where, f, ['code', 'name', 'per_100g'])) return;
  P.text(`${where}.code`, f.code, 16);
  P.text(`${where}.name`, f.name, 200);
  if (!P.fields(`${where}.per_100g`, f.per_100g, FOOD_KEYS)) return;
  for (const k of FOOD_KEYS) {
    const c = (f.per_100g as Obj)[k];
    if (
      !(c === null || c === 'Tr' || c === 'N' || (typeof c === 'string' && NUM_CELL_RE.test(c) && c.length <= CELL_MAX))
    )
      P.add(`${where}.per_100g.${k}`, 'must be a number as text, "Tr", "N" or null');
  }
}

function checkRow(P: Problems, where: string, r: unknown, tags: boolean, protein: boolean): r is RecipeRow {
  const fields = [...ROW_FIELDS, ...(tags ? FROM_14 : []), ...(protein ? [MAIN_PROTEIN] : [])];
  if (!P.fields(where, r, fields, tags ? [] : [TAGS])) return false;
  if (Object.hasOwn(r, TAGS)) checkTags(P, `${where}.tags`, r.tags);
  if (tags) checkBrowse(P, where, r);
  if (protein && r.main_protein !== null) P.oneOf(`${where}.main_protein`, r.main_protein, PROTEIN_KEYS);
  if (typeof r.code !== 'string' || r.code.length > CODE_MAX || cleanId(r.code) === null)
    P.add(`${where}.code`, `must be ${CODE_MAX} characters or fewer: letters, digits, - or _`);
  if (!(typeof r.id === 'string' && SLUG_RE.test(r.id) && r.id.length <= 64)) P.add(`${where}.id`, 'must be a slug');
  P.text(`${where}.name`, r.name, 80);
  P.oneOf(`${where}.meal`, r.meal, MEALS);
  P.oneOf(`${where}.diet`, r.diet, RECIPE_DIETS);
  P.int(`${where}.minutes`, r.minutes, 1, 600);
  P.bool(`${where}.overnight`, r.overnight);
  P.int(`${where}.kcal`, r.kcal, 0, 3000);
  P.bool(`${where}.kcal_about`, r.kcal_about);
  for (const k of ['protein', 'carbohydrate', 'fat'] as const) P.num(`${where}.${k}`, r[k], 0, 500);
  for (const k of ['saturates', 'saturates_min_g', 'sugars', 'fibre', 'fibre_min_g', 'salt'] as const)
    P.num(`${where}.${k}`, r[k], 0, 500, true);
  if ((r.saturates === null) === (r.saturates_min_g === null))
    P.add(`${where}.saturates`, 'exactly one of saturates and saturates_min_g is given');
  if (r.fibre !== null && r.fibre_min_g !== null) P.add(`${where}.fibre`, 'fibre and fibre_min_g cannot both be given');
  if (r.protein_per_100kcal_cg !== null) P.int(`${where}.protein_per_100kcal_cg`, r.protein_per_100kcal_cg, 0, 2500);
  P.setOf(`${where}.allergens`, r.allergens, ALLERGENS);
  if (!sameJson(r.equipment, [NO_EQUIPMENT])) P.setOf(`${where}.equipment`, r.equipment, EQUIPMENT);
  P.setOf(`${where}.keeps`, r.keeps, KEEPS);
  P.int(`${where}.cost_band`, r.cost_band, 1, 3);
  P.num(`${where}.protein_floor_g`, r.protein_floor_g, 0, 100, true);
  P.int(`${where}.sizes_kcal_min`, r.sizes_kcal_min, 0, 4500);
  P.int(`${where}.sizes_kcal_max`, r.sizes_kcal_max, 0, 4500);
  P.bool(`${where}.fixed`, r.fixed);
  if (!(sameJson(r.portions, [1]) || sameJson(r.portions, [1, 2, 4])))
    P.add(`${where}.portions`, 'must be [1] or [1, 2, 4]');
  if (typeof r.salt === 'number' && Math.round(r.salt * 100) > SALT_MAX_CG) P.add(`${where}.salt`, 'is over 2.00 g');
  return true;
}

function checkBody(P: Problems, where: string, b: unknown, tags: boolean): b is Obj & RecipeV2 {
  if (
    !P.fields(
      where,
      b,
      tags ? [...BODY_REQUIRED, ...FROM_14] : BODY_REQUIRED,
      tags ? BODY_OPTIONAL : [...BODY_OPTIONAL, TAGS],
    )
  )
    return false;
  if (Object.hasOwn(b, TAGS)) checkTags(P, `${where}.tags`, b.tags);
  if (tags) checkBrowse(P, where, b);
  P.int(`${where}.serves`, b.serves, 1, 1);
  if (P.fields(`${where}.scale`, b.scale, ['min', 'max'])) {
    P.num(`${where}.scale.min`, (b.scale as Obj).min, 0.75, 1);
    P.num(`${where}.scale.max`, (b.scale as Obj).max, 1, 1.5);
  }
  if (b.dish !== null && P.fields(`${where}.dish`, b.dish, ['text', 'fixed'])) {
    P.text(`${where}.dish.text`, (b.dish as Obj).text, 120);
    P.bool(`${where}.dish.fixed`, (b.dish as Obj).fixed);
  }
  P.int(`${where}.prep_mins`, b.prep_mins, 0, 600);
  P.int(`${where}.cook_mins`, b.cook_mins, 0, 600);
  const steps = b.steps;
  if (!Array.isArray(steps) || steps.length < 1 || steps.length > 30) P.add(`${where}.steps`, 'must be 1 to 30 steps');
  else steps.forEach((s, i) => void P.text(`${where}.steps[${i}]`, s, TEXT_MAX));
  if (!Array.isArray(b.step_mins) || b.step_mins.length !== (Array.isArray(steps) ? steps.length : -1))
    P.add(`${where}.step_mins`, 'must give minutes for each step');
  else b.step_mins.forEach((m, i) => void P.int(`${where}.step_mins[${i}]`, m, 0, 1440));
  P.text(`${where}.storage`, b.storage, TEXT_MAX);
  const keys = Array.isArray(b.ingredients) ? b.ingredients.map((i) => (isObj(i) ? i.key : null)) : [];
  if (!isObj(b.rest)) P.add(`${where}.rest`, 'must be an object');
  else
    for (const [k, v] of Object.entries(b.rest)) {
      if (!keys.includes(k)) P.add(`${where}.rest.${k}`, 'is not an ingredient');
      P.text(`${where}.rest.${k}`, v, TEXT_MAX);
    }
  if (Object.hasOwn(b, 'alongside') && !(Array.isArray(b.alongside) && b.alongside.every((x) => isInt(x, 2, 30))))
    P.add(`${where}.alongside`, 'must list step numbers');
  if (Object.hasOwn(b, 'overnight')) P.int(`${where}.overnight`, b.overnight, 2, 30);
  if (Object.hasOwn(b, 'oven') && P.fields(`${where}.oven`, b.oven, ['c', 'gas'], ['fan_c'])) {
    const o = b.oven as Obj;
    P.int(`${where}.oven.c`, o.c, 100, 260);
    P.int(`${where}.oven.gas`, o.gas, 1, 9);
    if (Object.hasOwn(o, 'fan_c')) P.int(`${where}.oven.fan_c`, o.fan_c, 80, 240);
  }
  if (!(sameJson(b.portions, [1]) || sameJson(b.portions, [1, 2, 4])))
    P.add(`${where}.portions`, 'must be [1] or [1, 2, 4]');
  const many = Array.isArray(b.portions) && b.portions.length > 1;
  if (b.portions_line !== (many ? LINE_PORTIONS : null))
    P.add(`${where}.portions_line`, many ? `must be "${LINE_PORTIONS}"` : 'must be null with one portion');
  const ings = b.ingredients;
  if (!Array.isArray(ings) || ings.length < 1 || ings.length > 30) P.add(`${where}.ingredients`, 'must be 1 to 30');
  else
    ings.forEach((ing, i) => {
      const w = `${where}.ingredients[${i}]`;
      if (!P.fields(w, ing, ['key', 'name', 'grams', 'unit', 'aisle', 'shop', 'food'], ['role'])) return;
      if (!(typeof ing.key === 'string' && KEY_RE.test(ing.key))) P.add(`${w}.key`, 'must be a key');
      P.text(`${w}.name`, ing.name, 120);
      P.num(`${w}.grams`, ing.grams, 0.01, 5000);
      P.oneOf(`${w}.aisle`, ing.aisle, AISLES);
      P.text(`${w}.shop`, ing.shop, 120);
      if (Object.hasOwn(ing, 'role')) P.oneOf(`${w}.role`, ing.role, ['anchor']);
      checkFood(P, `${w}.food`, ing.food);
    });
  if (!Array.isArray(b.measures)) P.add(`${where}.measures`, 'must be a list');
  else
    b.measures.forEach((m, i) => {
      const w = `${where}.measures[${i}]`;
      if (!P.fields(w, m, ['key', 'name', 'measure', 'grams'])) return;
      P.text(`${w}.measure`, m.measure, 200);
    });
  checkNutrition(P, `${where}.nutrition_per_serving`, b.nutrition_per_serving);
  if (P.fields(`${where}.allergens`, b.allergens, ['contains', 'labels', 'check_labels'])) {
    const a = b.allergens as Obj;
    P.setOf(`${where}.allergens.contains`, a.contains, ALLERGENS);
    if (!(Array.isArray(a.labels) && a.labels.length === (Array.isArray(a.contains) ? a.contains.length : -1)))
      P.add(`${where}.allergens.labels`, 'must name each allergen');
    else a.labels.forEach((l, i) => void P.text(`${where}.allergens.labels[${i}]`, l, 40));
    P.text(`${where}.allergens.check_labels`, a.check_labels, 200);
  }
  if (P.fields(`${where}.review`, b.review, ['file', 'reviewer', 'date'])) {
    const r = b.review as Obj;
    P.text(`${where}.review.file`, r.file, 80);
    P.text(`${where}.review.reviewer`, r.reviewer, 40);
    if (!(typeof r.date === 'string' && DATE_RE.test(r.date))) P.add(`${where}.review.date`, 'must be a date');
  }
  return true;
}

const SIZE_FIELDS = ['pct', 'authored', 'kcal', 'protein', 'salt_most_cg', 'amounts', 'nutrition'];

function checkSizesShape(P: Problems, where: string, s: unknown, noFloor = false): s is ExportEntry['sizes'] {
  if (!P.fields(where, s, ['floor_g', 'scale', 'stepper', 'authored_index', 'limits'])) return false;
  if (noFloor) {
    if (s.floor_g !== 0) P.add(`${where}.floor_g`, 'must be 0');
  } else P.num(`${where}.floor_g`, s.floor_g, 0, 100, true);
  if (!Array.isArray(s.stepper) || s.stepper.length < 1 || s.stepper.length > 16) {
    P.add(`${where}.stepper`, 'must be 1 to 16 sizes');
    return false;
  }
  s.stepper.forEach((z, i) => {
    const w = `${where}.stepper[${i}]`;
    if (!P.fields(w, z, SIZE_FIELDS)) return;
    if (!(isInt(z.salt_most_cg, 0, 100000) && z.salt_most_cg <= SALT_MAX_CG))
      P.add(`${w}.salt_most_cg`, 'is over 2.00 g salt');
    checkNutrition(P, `${w}.nutrition`, z.nutrition);
  });
  return true;
}

/** Check a whole export file (already parsed from JSON). Any problem refuses the whole file. */
export function checkExport(doc: unknown): ExportCheck {
  const P = new Problems();
  const top = [
    'export_format',
    'recipe_format',
    'tool_version',
    'cofid_file',
    'cofid_sha256',
    'credit',
    'count',
    'recipes',
  ];
  if (!P.fields('file', doc, top)) return { ok: false, problems: P.list };
  if (doc.export_format !== EXPORT_FORMAT) P.add('file.export_format', `must be ${EXPORT_FORMAT}`);
  if (doc.recipe_format !== RECIPE_FORMAT) P.add('file.recipe_format', `must be ${RECIPE_FORMAT}`);
  if (!(typeof doc.tool_version === 'string' && /^\d{1,4}$/.test(doc.tool_version)))
    P.add('file.tool_version', 'must be a version number');
  else if (doc.tool_version !== TOOL_VERSION)
    P.add(
      'file.tool_version',
      `is ${doc.tool_version}, but this app reads exports from tool version ${TOOL_VERSION} only (its scaler and words match that version of the kitchen's tools exactly)`,
    );
  P.text('file.cofid_file', doc.cofid_file, 120);
  if (!(typeof doc.cofid_sha256 === 'string' && HEX64_RE.test(doc.cofid_sha256)))
    P.add('file.cofid_sha256', 'must be a sha256');
  P.text('file.credit', doc.credit, TEXT_MAX);
  const recipes = doc.recipes;
  if (!Array.isArray(recipes) || recipes.length < 1 || recipes.length > MAX_RECIPES) {
    P.add('file.recipes', `must be 1 to ${MAX_RECIPES} recipes`);
    return { ok: false, problems: P.list };
  }
  if (doc.count !== recipes.length) P.add('file.count', 'must be the number of recipes');

  // Text everywhere: no angle brackets or control characters, within the length limit, and no banned food.
  for (const [w, t] of texts(doc, 'file')) {
    if (/[<>]/.test(t)) P.add(w, 'has "<" or ">"');
    // biome-ignore lint/suspicious/noControlCharactersInRegex: refusing control characters is the point
    if (/[\u0000-\u001f\u007f]/.test(t)) P.add(w, 'has a control character');
    if (t.length > TEXT_MAX) P.add(w, `is over ${TEXT_MAX} characters`);
    for (const [food, re] of BANNED_FOODS) if (re.test(t)) P.add(w, `names a banned food (${food})`);
  }

  const codes = new Set<string>(),
    tags = Number(doc.tool_version) >= TAGS_FROM,
    protein = Number(doc.tool_version) >= PROTEIN_FROM;
  recipes.forEach((e, i) => {
    const where = `recipes[${i}]`;
    if (!P.fields(where, e, ['code', 'row', 'body', 'sizes'], ['sizes_nofloor'])) return;
    const rowOk = checkRow(P, `${where}.row`, e.row, tags, protein);
    const bodyOk = checkBody(P, `${where}.body`, e.body, tags);
    const sizesOk = checkSizesShape(P, `${where}.sizes`, e.sizes);
    const nf = Object.hasOwn(e, 'sizes_nofloor');
    const nofloorOk = !nf || checkSizesShape(P, `${where}.sizes_nofloor`, e.sizes_nofloor, true);
    if (!rowOk || !bodyOk || !sizesOk || !nofloorOk) return;
    const row = e.row as RecipeRow,
      body = e.body as Obj & RecipeV2,
      sz = e.sizes as ExportEntry['sizes'];
    const code = e.code;
    if (typeof code !== 'string' || code !== row.code || code !== body.code)
      P.add(`${where}.code`, 'must be the same in the entry, row and body');
    else if (codes.has(code)) P.add(`${where}.code`, `${code} is used twice`);
    else codes.add(code);
    for (const k of ['id', 'name', 'meal', 'diet', 'equipment', 'keeps', 'portions'] as const)
      if (!sameJson(row[k], body[k])) P.add(`${where}.row.${k}`, 'must match the body');
    if (!sameJson(row.allergens, (body.allergens as unknown as Obj).contains))
      P.add(`${where}.row.allergens`, 'must match the body');
    if (!sameJson(row.tags, body.tags)) P.add(`${where}.row.tags`, 'must match the body');
    if (tags) {
      for (const k of BROWSE) if (!sameJson(row[k], body[k])) P.add(`${where}.row.${k}`, 'must match the body');
      const fam = row.family as Family,
        fuel = (row.fuel ?? null) as Fuel | null;
      // Values off the lists are refused above; the fit with the meal only for values on them.
      const why =
        FAMILY_KEYS.includes(fam) && (fuel === null || FUEL_KEYS.includes(fuel))
          ? browseProblem(row.meal, fam, fuel)
          : null;
      if (why) P.add(`${where}.row`, why);
    }
    if (row.minutes !== (body.prep_mins as number) + (body.cook_mins as number))
      P.add(`${where}.row.minutes`, 'must be prep plus cook minutes');
    if (row.overnight !== Object.hasOwn(body, 'overnight')) P.add(`${where}.row.overnight`, 'must match the body');
    if (row.protein_floor_g !== sz.floor_g) P.add(`${where}.row.protein_floor_g`, 'must be the sizes floor');
    recompute(P, where, row, body, sz);
    if (nf) recomputeNoFloor(P, where, body, e.sizes_nofloor as ExportEntry['sizes']);
  });
  if (P.list.length) return { ok: false, problems: P.list };
  return { ok: true, recipes: (recipes as ExportEntry[]).map(noEquipmentAsEmpty) };
}

/** An entry whose equipment is the kitchen's ['none'], with an empty list in the row and the body (a copy). */
function noEquipmentAsEmpty(e: ExportEntry): ExportEntry {
  if (!sameJson(e.row.equipment, [NO_EQUIPMENT])) return e;
  return { ...e, row: { ...e.row, equipment: [] }, body: { ...e.body, equipment: [] } };
}

/** sizes_nofloor worked out again with the floor at 0: it must equal the export exactly, and every size renders for
 *  each portion with its shares adding up (the kitchen repo's export checks the same before writing it). */
function recomputeNoFloor(P: Problems, where: string, body: Obj & RecipeV2, nf: ExportEntry['sizes']): void {
  try {
    const p = new Parsed(body);
    if (p.errors.length) return;
    const foods = body.ingredients.map((i) => i.food as Food);
    const { evaluated: _evaluated, ...mine } = scaleSizes(p, nutritionFor(foods), 0);
    if (!sameJson(mine, nf)) {
      const at = mine.stepper.findIndex((s, i) => !sameJson(s, nf.stepper[i]));
      P.add(
        `${where}.sizes_nofloor`,
        `differ from the TypeScript scaler${at >= 0 ? ` (first at size ${at + 1})` : ''}`,
      );
      return;
    }
    const portions = Array.isArray(body.portions) ? body.portions : [1];
    for (const s of mine.stepper)
      for (const n of portions) {
        render(p, amountsOf(s), s.pct, n);
        for (const e of shareProblems(p, amountsOf(s), n))
          P.add(`${where}.sizes_nofloor`, `size ${s.pct} for ${n}: ${e}`);
      }
  } catch (e) {
    P.add(`${where}.sizes_nofloor`, `cannot be scaled: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** Work every size out again with the TypeScript scaler: it must equal the export exactly. */
function recompute(P: Problems, where: string, row: RecipeRow, body: Obj & RecipeV2, sz: ExportEntry['sizes']): void {
  try {
    const p = new Parsed(body);
    if (p.errors.length) {
      P.add(`${where}.body`, p.errors.join('; '));
      return;
    }
    const foods = body.ingredients.map((i) => i.food as Food);
    const got = scaleSizes(p, nutritionFor(foods), sz.floor_g);
    const { evaluated: _evaluated, ...mine } = got;
    if (!sameJson(mine, sz)) {
      const at = got.stepper.findIndex((s, i) => !sameJson(s, sz.stepper[i]));
      P.add(`${where}.sizes`, `differ from the TypeScript scaler${at >= 0 ? ` (first at size ${at + 1})` : ''}`);
      return;
    }
    const auth = got.stepper[got.authored_index];
    if (!auth) return;
    if (!sameJson(auth.nutrition, body.nutrition_per_serving))
      P.add(`${where}.body.nutrition_per_serving`, 'differs from the TypeScript scaler');
    const r1 = render(p, amountsOf(auth), 100, 1);
    if (!sameJson(r1.ingredients, body.measures))
      P.add(`${where}.body.measures`, 'differ from the TypeScript renderer');
    const kcal = auth.kcal,
      protein = auth.protein;
    if (row.kcal !== kcal || row.protein !== protein)
      P.add(`${where}.row`, 'kcal and protein must be the size as written');
    if (row.sizes_kcal_min !== got.stepper[0]?.kcal || row.sizes_kcal_max !== got.stepper[got.stepper.length - 1]?.kcal)
      P.add(`${where}.row`, 'sizes_kcal_min and sizes_kcal_max must be the smallest and largest sizes');
    if (row.fixed !== (got.limits.up === 'fixed')) P.add(`${where}.row.fixed`, 'must match the sizes');
    for (const s of got.stepper)
      for (const n of row.portions) {
        render(p, amountsOf(s), s.pct, n);
        for (const e of shareProblems(p, amountsOf(s), n)) P.add(`${where}.body.steps`, `size ${s.pct} for ${n}: ${e}`);
      }
  } catch (e) {
    P.add(`${where}.body`, `cannot be scaled: ${e instanceof UnitError || e instanceof Error ? e.message : String(e)}`);
  }
}
