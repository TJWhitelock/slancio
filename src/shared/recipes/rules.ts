// How a meal's recipes are sized, capped, filtered and ranked for one person (owner's answers, 19-21 Dec 2026):
//  * Meal split 25/30/35/10 (breakfast, lunch, dinner, snack). Eating 3 times a day keeps the 25:30:35 proportions and
//    has no snack.
//  * A meal's aim is the day's calorie target times its share; with calories off, the protein target times its share;
//    with neither, the recipe as written for one.
//  * Per-meal caps: salt is the meal's share of 6 g a day (5 g with Less salt), and never over 2.00 g; saturated fat is
//    the meal's share of 10% of the day's energy (7% with Lower saturated fat), at 9 kcal a gram. With calories off
//    there is no saturated-fat cap: Lower saturated fat puts lower recipes first and drops nothing.
//  * Moderate protein ranks recipes by how close their protein is to a moderate share (0.8 g per kg a day); it never
//    filters by protein. Moderate-protein recipes (no protein floor) are listed only with it on, and then they are the
//    only snacks, as no other snack fits a moderate share (owner, 22 Dec 2026; the Worker's search, recipes.ts).
//  * Lower saturated fat, Less salt and Moderate protein are plain switches in Settings › Nutrition: no reason is asked.
// All the sums are on whole numbers (kcal, tenths of a gram, hundredths of a gram), half up unless a cap says otherwise.

import type { Allergen, Diet } from '../model/prefs.ts';
import type { Cuisine, Family, Protein } from './browse.ts';
import { choose, known, NEAR } from './scale.ts';
import type {
  ChoiceReason,
  Equipment,
  Meal,
  Nutrient,
  NutrientEntry,
  RecipeDiet,
  RecipeRow,
  Size,
  Sizes,
} from './types.ts';
import { ratio, rhu } from './units.ts';

export type EatingTimes = 3 | 4 | 5 | 6;
/** Each meal's share of the day, in percent, when eating 4 times a day. */
export const MEAL_SPLIT: Record<Meal, number> = { breakfast: 25, lunch: 30, dinner: 35, snack: 10 };
export const SALT_DAY_G = 6;
export const LESS_SALT_DAY_G = 5;
/** No size of any recipe is offered over this, in hundredths of a gram. */
export const SALT_SIZE_MAX_CG = 200;
export const SAT_FAT_PCT = 10;
export const LOWER_SAT_FAT_PCT = 7;
export const KCAL_PER_G_FAT = 9;
/** Moderate protein: 0.8 g per kg of body weight a day, in tenths of a gram per kg. */
export const MODERATE_DG_PER_KG = 8;
/** A protein target is never above 1.3 g per kg a day with Moderate protein on, in tenths of a gram per kg. */
export const MODERATE_MAX_DG_PER_KG = 13;

/** The three Recipes switches (Settings › Nutrition). */
export interface FoodSwitches {
  lowerSatFat: boolean;
  lessSalt: boolean;
  moderateProtein: boolean;
}
export const NO_SWITCHES: FoodSwitches = { lowerSatFat: false, lessSalt: false, moderateProtein: false };

/** A meal's share of the day as an exact fraction, or null when that meal isn't eaten. */
export interface Share {
  num: number;
  den: number;
}

/** Each meal's share of the day, in percent, when eating 5 or 6 times a day: the snacks share 25% between them. */
export const MAIN_SPLIT_MORE: Record<Exclude<Meal, 'snack'>, number> = { breakfast: 20, lunch: 25, dinner: 30 };
/** How many snacks a day each number of eating times has. */
export const SNACKS: Record<EatingTimes, number> = { 3: 0, 4: 1, 5: 2, 6: 3 };

/** The meal's share: 25/30/35/10 for 4 times a day; for 3, the same 25:30:35 proportions out of 90 and no snack; for
 *  5 and 6 (owner, 22 Dec), 20/25/30 and the snacks sharing 25% exactly (12.5% each at 5, a third of 25% each at 6), as
 *  exact fractions so a day's shares add up to exactly the day. Every snack of a day has the same share. */
export function mealShare(meal: Meal, times: EatingTimes): Share | null {
  if (times === 3) return meal === 'snack' ? null : { num: MEAL_SPLIT[meal], den: 90 };
  if (times === 4) return { num: MEAL_SPLIT[meal], den: 100 };
  const n = SNACKS[times],
    den = 100 * n;
  return meal === 'snack' ? { num: 25, den } : { num: MAIN_SPLIT_MORE[meal] * n, den };
}

/** The meals offered: no snack when eating 3 times a day. With Moderate protein on, Snack lists moderate snacks only. */
export function mealsOffered(times: EatingTimes): Meal[] {
  return (['breakfast', 'lunch', 'dinner', 'snack'] as const).filter((m) => mealShare(m, times) !== null);
}

/** The day's targets the aim comes from: calories (when on), else protein (grams). */
export interface DayTargets {
  kcal?: number | null;
  proteinG?: number | null;
}

/** What a meal's size is chosen for: whole kcal, protein in grams (to 0.1), or the recipe as written for one. */
export type MealAim = { by: 'kcal'; value: number } | { by: 'protein'; value: number } | { by: 'none' };

const positive = (x: number | null | undefined): x is number => typeof x === 'number' && Number.isFinite(x) && x > 0;
/** x in tenths, half up (x >= 0). */
const tenths = (x: number): number => {
  const r = ratio(x);
  if (!r || r.n < 0n) return 0;
  return Number((2n * r.n * 10n + r.d) / (2n * r.d));
};

/** The meal's aim: the day's kcal x its share; with calories off, protein x its share; else as written for one. */
export function mealAim(meal: Meal, times: EatingTimes, day: DayTargets): MealAim {
  const sh = mealShare(meal, times);
  if (!sh) return { by: 'none' };
  if (positive(day.kcal)) return { by: 'kcal', value: rhu(Math.round(day.kcal) * sh.num, sh.den) };
  if (positive(day.proteinG)) return { by: 'protein', value: rhu(tenths(day.proteinG) * sh.num, sh.den) / 10 };
  return { by: 'none' };
}

/** A meal's aims (food rework, 22 Dec): the day's kcal and protein targets times its share, whole numbers half up.
 *  Null for a target not in use (calories off, no protein target); null as a whole for a meal not eaten or with no
 *  target at all. */
export interface MealAims {
  kcal: number | null;
  protein: number | null;
}
export function mealAims(meal: Meal, times: EatingTimes, day: DayTargets): MealAims | null {
  const sh = mealShare(meal, times);
  if (!sh) return null;
  const kcal = positive(day.kcal) ? rhu(Math.round(day.kcal) * sh.num, sh.den) : null,
    protein = positive(day.proteinG) ? rhu(tenths(day.proteinG) * sh.num, 10 * sh.den) : null;
  return kcal === null && protein === null ? null : { kcal, protein };
}

/** The most salt a meal's size may have, in hundredths of a gram: its share of 6 g (5 g with Less salt), at most 2 g.
 *  A cap rounds down, so the day's shares never add up to more than the day. */
export function saltCapCg(meal: Meal, times: EatingTimes, lessSalt: boolean): number | null {
  const sh = mealShare(meal, times);
  if (!sh) return null;
  const day = (lessSalt ? LESS_SALT_DAY_G : SALT_DAY_G) * 100;
  return Math.min(SALT_SIZE_MAX_CG, Math.floor((day * sh.num) / sh.den));
}

/** The most saturated fat a meal's size may have, in tenths of a gram: its share of 10% of the day's energy (7% with
 *  Lower saturated fat) at 9 kcal a gram, rounded down. Null with calories off: then nothing is dropped. */
export function satFatCapDg(meal: Meal, times: EatingTimes, dayKcal: number | null, lower: boolean): number | null {
  const sh = mealShare(meal, times);
  if (!sh || !positive(dayKcal)) return null;
  const pct = lower ? LOWER_SAT_FAT_PCT : SAT_FAT_PCT;
  return Math.floor((Math.round(dayKcal) * pct * 10 * sh.num) / (100 * KCAL_PER_G_FAT * sh.den));
}

/** A day's protein target with Moderate protein on, in tenths of a gram: never above 1.3 g per kg. */
export function moderateCapDg(targetG: number, weightKg: number): number {
  return Math.min(tenths(targetG), rhu(tenths(weightKg) * MODERATE_MAX_DG_PER_KG, 10));
}

/** A meal's moderate protein share, in tenths of a gram: 0.8 g per kg a day times the meal's share. */
export function moderateShareDg(meal: Meal, times: EatingTimes, weightKg: number): number | null {
  const sh = mealShare(meal, times);
  if (!sh || !positive(weightKg)) return null;
  return rhu(tenths(weightKg) * MODERATE_DG_PER_KG * sh.num, 10 * sh.den);
}

// --- choosing a size within the caps -------------------------------------------------------------------------------

/** The per-meal caps: salt in hundredths of a gram, saturated fat in tenths (null: no cap). */
export interface Caps {
  saltCg: number | null;
  satFatDg: number | null;
}

/** Whether a figure is under a cap: a plain figure is compared; "at least X" is over when X is, else not known. */
export type Verdict = 'yes' | 'no' | 'unknown';

const dg = (x: number): number => Math.round(x * 10);

/** A size's saturated fat against a cap in tenths of a gram. */
export function satFatUnder(e: NutrientEntry, capDg: number): Verdict {
  if (e.value !== null) return dg(e.value) <= capDg ? 'yes' : 'no';
  if (e.at_least !== undefined && dg(e.at_least) > capDg) return 'no';
  return 'unknown';
}

/** Why a size was picked: the scaler's reasons, or a bigger size left out by this meal's salt or saturated-fat share. */
export type SizeReason = ChoiceReason | 'up:salt-share' | 'up:satfat-share';

export interface Picked {
  size: Size;
  index: number;
  reason: SizeReason;
  /** The saturated-fat figure isn't fully known, so it may be over the cap. */
  satFatUnknown: boolean;
}

/** Sizes over the caps are left out, then the nearest to the aim is picked. Null when every size is over a cap. */
export function pickSize(sz: Sizes, aim: MealAim, caps: Caps): Picked | null {
  const fits = (s: Size): { ok: boolean; why?: 'salt' | 'satfat' } => {
    if (caps.saltCg !== null && s.salt_most_cg > caps.saltCg) return { ok: false, why: 'salt' };
    if (caps.satFatDg !== null && satFatUnder(s.nutrition.saturates, caps.satFatDg) === 'no')
      return { ok: false, why: 'satfat' };
    return { ok: true };
  };
  const kept = sz.stepper.filter((s) => fits(s).ok);
  if (!kept.length) return null;
  const authIndex = kept.findIndex((s) => s.authored);
  const narrowed: Sizes = { ...sz, stepper: kept, authored_index: Math.max(0, authIndex) };
  let index: number, reason: SizeReason;
  if (aim.by === 'none') {
    index = Math.max(0, authIndex);
    reason = sz.limits.up === 'fixed' ? 'fixed' : 'sized';
  } else [index, reason] = choose(narrowed, aim.value, aim.by);
  const size = kept[index] as Size;
  // Aim above the largest size left, and a bigger size was there before the caps: say which share stopped it.
  if (reason.startsWith('up:')) {
    const bigger = sz.stepper.find((s) => s.pct > size.pct && !fits(s).ok);
    if (bigger) reason = fits(bigger).why === 'satfat' ? 'up:satfat-share' : 'up:salt-share';
  }
  const satFatUnknown = caps.satFatDg !== null && satFatUnder(size.nutrition.saturates, caps.satFatDg) === 'unknown';
  return { size, index, reason, satFatUnknown };
}

/** Moderate protein: the size nearest the moderate share (by protein), within the caps. */
export function pickModerate(sz: Sizes, shareDg: number, caps: Caps): Picked | null {
  return pickSize(sz, { by: 'protein', value: shareDg / 10 }, caps);
}

/** With Moderate protein on, the smallest size left is still more than 10% over the share. */
export function overModerateShare(p: Picked, shareDg: number): boolean {
  const pr = p.size.protein;
  return p.index === 0 && pr !== null && dg(pr) * 10 > shareDg * 11;
}

// --- filters -------------------------------------------------------------------------------------------------------

export type EquipmentFilter = 'microwave-only' | 'no-cook';
export type KeepsFilter = 'freezes' | 'packed-lunch';
export interface NutrientFilter {
  key: Nutrient;
  /** kcal whole, grams to 0.1 (salt to 0.01). */
  atLeast?: number;
  atMost?: number;
}
/** The Filters sheet. Diet and allergies are always on and come from Settings › Nutrition, so they're not here. */
export interface Filters {
  meal?: Meal;
  /** Ready in this many minutes or fewer (overnight recipes are never "ready in"). */
  readyIn?: number;
  nutrients?: NutrientFilter[];
  equipment?: EquipmentFilter;
  keeps?: KeepsFilter[];
  /** Diet, narrowing within the diet in Settings (UX review, 23 Dec): it never widens it. */
  diet?: DietFilter;
  /** Any of these cuisines (browse.ts; an empty list narrows nothing). */
  cuisines?: Cuisine[];
  /** This dish family. */
  family?: Family;
  /** Any of these dish families (the Recipes page's Something different: the small ones, 25 Dec). */
  families?: Family[];
  /** Before training: only recipes with a pre-training band. */
  fuel?: boolean;
  /** Any of these main proteins (tool version 15; a recipe from before has none, so never matches). */
  proteins?: Protein[];
  /** Words each in the name or an ingredient's name (must have), or in neither (leave out): read by the database. */
  must?: string[];
  avoid?: string[];
  /** The list's order: best fit (as ranked), quickest, or most protein for your portion. */
  sort?: Sort;
  /** Only these recipes, by code (the Saved chip, Logged before and Recent, 28 Dec); an empty list is none. Read by the
   *  Worker per row, never by rowMatches. */
  codes?: string[];
}
export const SORTS = ['fit', 'quick', 'protein'] as const;
export type Sort = (typeof SORTS)[number];
/** The most words each of must have and leave out takes, and the longest. */
export const WORDS_MAX = 5;
export const WORD_MAX = 30;
/** The diets the list narrows to. */
export const DIET_FILTERS = ['vegetarian', 'vegan'] as const;
export type DietFilter = (typeof DIET_FILTERS)[number];
export const READY_IN = [15, 20, 30, 45, 60] as const;

/** What each Equipment filter allows. A kettle is allowed in both, and No-cook allows a blender, so shakes count as
 *  no-cook (owner, 21 Dec 2026). */
export const EQUIPMENT_ALLOWED: Record<EquipmentFilter, readonly Equipment[]> = {
  'microwave-only': ['microwave', 'kettle'],
  'no-cook': ['kettle', 'blender'],
};
const KEEPS_MAP: Record<KeepsFilter, RecipeRow['keeps'][number]> = { freezes: 'freezes', 'packed-lunch': 'packs' };
/** The recipe diets each diet (Settings › Nutrition) allows. */
export const DIET_ALLOWS: Record<Diet, readonly RecipeDiet[]> = {
  any: ['meat', 'fish', 'vegetarian', 'vegan'],
  pescatarian: ['fish', 'vegetarian', 'vegan'],
  vegetarian: ['vegetarian', 'vegan'],
  vegan: ['vegan'],
};

/** Diet and allergies: always on, never switchable. */
export function dietAllows(
  row: Pick<RecipeRow, 'diet' | 'allergens'>,
  diet: Diet,
  avoid: readonly Allergen[],
): boolean {
  return DIET_ALLOWS[diet].includes(row.diet) && !row.allergens.some((a) => avoid.includes(a as Allergen));
}

/** The row-level filters (meal, Ready in, Equipment, Keeps, Diet, and the browsing ones: a recipe imported before
 *  tool version 14 has no cuisine, family or band, so it never matches one of those). */
export function rowMatches(
  row: Pick<RecipeRow, 'meal' | 'minutes' | 'overnight' | 'equipment' | 'keeps'> &
    Partial<Pick<RecipeRow, 'diet' | 'cuisine' | 'family' | 'fuel' | 'main_protein'>>,
  f: Filters,
): boolean {
  if (f.meal && row.meal !== f.meal) return false;
  if (f.diet && !(row.diet && DIET_ALLOWS[f.diet].includes(row.diet))) return false;
  if (f.readyIn !== undefined && (row.overnight || row.minutes > f.readyIn)) return false;
  if (f.equipment && !row.equipment.every((e) => EQUIPMENT_ALLOWED[f.equipment as EquipmentFilter].includes(e)))
    return false;
  for (const k of f.keeps ?? []) if (!row.keeps.includes(KEEPS_MAP[k])) return false;
  if (f.cuisines?.length && !(row.cuisine && f.cuisines.includes(row.cuisine))) return false;
  if (f.family && row.family !== f.family) return false;
  if (f.families?.length && !(row.family && f.families.includes(row.family))) return false;
  if (f.fuel && !row.fuel) return false;
  if (f.proteins?.length && !(row.main_protein && f.proteins.includes(row.main_protein))) return false;
  return true;
}

/** The nutrient filters, on the size picked for your portion: yes, no, or not known (an "at least" or unknown figure). */
export function sizeMatches(size: Size, filters: readonly NutrientFilter[] = []): Verdict {
  let out: Verdict = 'yes';
  for (const f of filters) {
    const e = size.nutrition[f.key];
    const per = f.key === 'kcal' ? 1 : f.key === 'salt' ? 100 : 10;
    const at = (x: number): number => Math.round(x * per);
    const v = e.value,
      floor = e.at_least ?? null;
    if (f.atLeast !== undefined) {
      if (v !== null) {
        if (at(v) < at(f.atLeast)) return 'no';
      } else if (floor === null || at(floor) < at(f.atLeast)) out = 'unknown';
    }
    if (f.atMost !== undefined) {
      if (v !== null) {
        if (at(v) > at(f.atMost)) return 'no';
      } else if (floor !== null && at(floor) > at(f.atMost)) return 'no';
      else out = 'unknown';
    }
  }
  return out;
}

// --- ranking -------------------------------------------------------------------------------------------------------

export interface Ranked {
  /** `fuel`: a pre-training recipe, ranked by the calorie aim when there is one (fuelAim), else like the rest. */
  row: Pick<RecipeRow, 'code'> & Partial<Pick<RecipeRow, 'fuel'>>;
  picked: Picked;
}

/** The aim a pre-training recipe is sized and ranked by: the meal's calories, never protein (it is listed by its band,
 *  never as a moderate-protein or high-protein recipe; owner, 23 Dec 2026). With calories off, as written for one. */
export const fuelAim = (aim: MealAim): MealAim => (aim.by === 'kcal' ? aim : { by: 'none' });

/** Ties among near-equal fits (cookbook at scale, 23 Dec): the person's own order, and the recipes they opened. */
export interface Fair {
  /** Whose order: the signed-in person (never shown or kept). */
  seed: string;
  /** Codes opened on their phone: after the rest of their band. */
  seen: ReadonlySet<string>;
}
/** Lower saturated fat with calories off: bands of half a gram, in tenths. */
const SAT_FAT_BAND_DG = 5;

/** A stable number for a person and a recipe (32-bit FNV-1a, then a final mix): their own order, not the codes'. */
export function tieOrder(seed: string, code: string): number {
  let h = 0x811c9dc5;
  const s = `${seed}\u0000${code}`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  // A final mix (murmur3's fmix32): without it codes that differ only at the end ("-01", "-02") get neighbouring
  // numbers, and one batch's recipes stay together.
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * The order of the Recipes list. Moderate protein: nearest the moderate share first. Lower saturated fat with calories
 * off: lower saturated fat first (drops nothing). Otherwise nearest the aim first. Ties by code, so the order is stable.
 * With `fair` (the Worker's search), near-equal fits share a band (within a tenth of the aim or share, as the scaler
 * counts a size near enough; half a gram of saturated fat), and within a band what wasn't opened comes first, then the
 * person's own order: so the same few codes don't always lead.
 */
export function rank<T extends Ranked>(
  items: readonly T[],
  aim: MealAim,
  sw: FoodSwitches,
  moderateDg: number | null = null,
  fair?: Fair,
): T[] {
  const moderate = sw.moderateProtein && moderateDg !== null,
    satFat = !moderate && sw.lowerSatFat && aim.by !== 'kcal';
  type Mode = 'moderate' | 'satfat' | 'kcal' | 'protein' | 'none';
  // A pre-training recipe is sized by the calorie aim (fuelAim), so it is ranked by it too; with calories off it is
  // sized as written, and ranked by the same yardstick as the rest, so like is compared with like.
  const mode = (x: T): Mode =>
    x.row.fuel && aim.by === 'kcal' ? 'kcal' : moderate ? 'moderate' : satFat ? 'satfat' : aim.by;
  const key = (x: T, m: Mode): number => {
    const s = x.picked.size;
    if (m === 'moderate') return Math.abs(dg(s.protein ?? 0) - (moderateDg as number));
    if (m === 'satfat') {
      const k = known(s.nutrition.saturates);
      return k === null ? Number.MAX_SAFE_INTEGER : dg(k);
    }
    if (m === 'kcal' && aim.by === 'kcal') return Math.abs((s.kcal ?? 0) - aim.value);
    if (m === 'protein' && aim.by === 'protein') return Math.abs(dg(s.protein ?? 0) - dg(aim.value));
    return 0;
  };
  const byCode = (a: T, b: T): number => (a.row.code < b.row.code ? -1 : a.row.code > b.row.code ? 1 : 0);
  if (!fair) return [...items].sort((a, b) => key(a, mode(a)) - key(b, mode(b)) || byCode(a, b));
  // The band: whole tenths of the target away (the scaler's NEAR), or half grams of saturated fat.
  const target = (m: Mode): number =>
    m === 'moderate'
      ? (moderateDg as number)
      : m === 'kcal' && aim.by === 'kcal'
        ? aim.value
        : m === 'protein' && aim.by === 'protein'
          ? dg(aim.value)
          : 0;
  const band = (k: number, m: Mode): number => {
    if (k === Number.MAX_SAFE_INTEGER) return k;
    if (m === 'satfat') return Math.floor(k / SAT_FAT_BAND_DG);
    const t = target(m);
    return t > 0 ? Math.floor((k * NEAR) / t) : 0;
  };
  const keyed = items.map((x) => {
    const m = mode(x);
    return { x, b: band(key(x, m), m), seen: fair.seen.has(x.row.code) ? 1 : 0, t: tieOrder(fair.seed, x.row.code) };
  });
  keyed.sort((a, b) => a.b - b.b || a.seen - b.seen || a.t - b.t || byCode(a.x, b.x));
  return keyed.map((k) => k.x);
}
