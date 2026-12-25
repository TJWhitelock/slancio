// The Recipes list's client (P4, 21 Dec 2026): whether an import is live (GET /api/recipes/status: the Nutrition
// tab's book icon shows only then), and the search (POST /api/recipes/search, a JSON body, so the words searched for
// are never in an address). What the search asks for is worked out here from the plan as it is now: the meal's aim (its
// share of the calorie target, or of protein with calories off), the salt and saturated-fat caps from the switches,
// the moderate protein share with Moderate protein on, diet and allergies (always on), and the filters. The Worker picks
// each recipe's size with the same rules (shared/recipes/rules.ts). Nothing here reads or changes a day.
import { LEAVE_OUT_LINE, type LeaveOut, leaveOutAllows } from '../../shared/model/leaveout.ts';
import { ALLERGEN_NAME, type Allergen, type Diet } from '../../shared/model/prefs.ts';
import { DIET_NAME } from '../../shared/model/diet.ts';
import { kindOf, slotsFor } from '../../shared/model/defaults.ts';
import type { DaySlot } from '../../shared/model/types.ts';
import {
  DIET_ALLOWS,
  DIET_FILTERS,
  dietAllows,
  type DietFilter,
  type EatingTimes,
  type EquipmentFilter,
  type FoodSwitches,
  type KeepsFilter,
  type MealAim,
  mealAim,
  mealsOffered,
  type NutrientFilter,
  saltCapCg,
  satFatCapDg,
  type Sort,
  WORD_MAX,
  WORDS_MAX,
} from '../../shared/recipes/rules.ts';
import {
  CUISINE_KEYS,
  CUISINES,
  type Cuisine,
  FAMILIES,
  FAMILY_KEYS,
  type Family,
  FUEL_KEYS,
  type Fuel,
  PROTEIN_KEYS,
  PROTEINS,
  type Protein,
} from '../../shared/recipes/browse.ts';
import {
  MEALS,
  type Meal,
  NUTRIENTS,
  type Nutrient,
  RECIPE_DIETS,
  type RecipeDiet,
} from '../../shared/recipes/types.ts';
import { basicsTyped, COOK_WITH_MAX, foldName, isBasic, SHOP_MAX, typedName } from '../../shared/recipes/cookwith.ts';
import { FILTER_WORDS, LINE_OVERNIGHT, LIST_WORDS, NUTRIENT_WORDS, SWITCH_WORDS } from '../../shared/recipes/words.ts';
import { FOOD_SWITCHES } from '../../shared/model/foodprefs.ts';
import { answersNow, dietNow } from './diet.ts';
import { cfg } from './docs.ts';
import { emit } from './events.ts';
import { leaveOutNow, moderateShare, switchesNow, timesNow } from './foodprefs.ts';
import type { RecipeData } from './recipepage.ts';
import { fuelLive } from './recipestatus.ts';
import { DEFAULT_WINDOWS, type MainMeal, type MealWindow, mealAnchor } from './mealtimes.ts';
import { lsPut, RECENT, readJson } from './storage.ts';
import { account } from './sync.ts';
import type { RecipeListView } from './ui.ts';

/** Ready in: the Filters sheet's choices (and Any), as the Worker takes them (rules.ts READY_IN). */
export const READY_CHOICES = [15, 20, 30, 45, 60] as const;
export type ReadyIn = (typeof READY_CHOICES)[number];
/** The nutrients the Filters sheet offers, for your portion. */
export const FILTER_NUTRIENTS = ['kcal', 'protein', 'carbohydrate', 'fat', 'fibre', 'salt'] as const;
export type FilterNutrient = (typeof FILTER_NUTRIENTS)[number];

/** The list's filters. A meal is always picked: the figures are for your portion of it. */
export interface ListFilters {
  meal: Meal;
  readyIn: ReadyIn | null;
  /** At most one per nutrient. */
  nutrients: NutrientFilter[];
  equipment: EquipmentFilter | null;
  keeps: KeepsFilter[];
  /** Vegetarian or Vegan, within the diet in Settings (UX review, 23 Dec): it never changes Settings. */
  diet: DietFilter | null;
  /** The three switches for this list only (owner, 23 Dec): what differs from Settings › Nutrition, which they start
   *  from and never change. */
  sw: Partial<FoodSwitches>;
  /** Before training: recipes with a pre-training band only (offered once the live import has one). */
  fuel: boolean;
  /** Any of these cuisines (offered from the cuisines the meal has; owner, 23 Dec). */
  cuisines: Cuisine[];
  /** One dish family, from a tile on the Recipes page (owner, 24 and 25 Dec); null is All. Not one of the Filters. */
  family: Family | null;
  /** Any of these dish families: the Recipes page's Something different (the small ones, 25 Dec). Not one of the
   *  Filters. */
  families: Family[];
  /** Any of these main proteins (Filters, 25 Dec; offered once the live import's rows carry one). */
  proteins: Protein[];
  /** Leave out (Filters › Ingredients): words in neither the name nor an ingredient's name. Lower case, at most
   *  WORDS_MAX (ingredientWord). */
  avoid: string[];
  /** Cook with (25 Dec): shop names you have now, as the kitchen spells them, at most COOK_WITH_MAX. Never saved. */
  cookWith: string[];
  /** The list's order. Not a filter. */
  sort: Sort;
}
/** No filters: the switches as Settings has them, or as given (Clear: all off). */
export const noFilters = (meal: Meal, sw: Partial<FoodSwitches> = {}): ListFilters => ({
  meal,
  readyIn: null,
  nutrients: [],
  equipment: null,
  keeps: [],
  diet: null,
  sw: { ...sw },
  fuel: false,
  cuisines: [],
  family: null,
  families: [],
  proteins: [],
  avoid: [],
  cookWith: [],
  sort: 'fit',
});
/** The switches the list uses: Settings › Nutrition's, with this list's own changes. */
export const listSwitches = (f: ListFilters, base: FoodSwitches = switchesNow()): FoodSwitches => ({
  ...base,
  ...f.sw,
});
/** How many filters were added on the list (the meal is not one), a switch only where it differs from Settings ›
 *  Nutrition: what Clear all would take off. */
export const filterCount = (f: ListFilters, base: FoodSwitches = switchesNow()): number => {
  const on = listSwitches(f, base),
    sw = {
      lowerSatFat: on.lowerSatFat !== base.lowerSatFat,
      lessSalt: on.lessSalt !== base.lessSalt,
      moderateProtein: on.moderateProtein !== base.moderateProtein,
    };
  return (
    (f.readyIn ? 1 : 0) +
    f.nutrients.length +
    (f.equipment ? 1 : 0) +
    f.keeps.length +
    (f.diet ? 1 : 0) +
    (f.fuel && fuelLive() ? 1 : 0) +
    f.cuisines.length +
    f.proteins.length +
    f.avoid.length +
    (f.cookWith.length ? 1 : 0) +
    (sw.lowerSatFat ? 1 : 0) +
    (sw.lessSalt ? 1 : 0) +
    (sw.moderateProtein ? 1 : 0)
  );
};
/** A diet that narrows the one in Settings (Vegetarian narrows Anything and Pescatarian; Vegan all but Vegan). */
export const dietNarrows = (inSettings: Diet, d: DietFilter): boolean =>
  DIET_ALLOWS[d].length < DIET_ALLOWS[inSettings].length;
/** The diets the list offers to narrow to now. */
export const dietChoices = (inSettings: Diet = dietNow(cfg())): DietFilter[] =>
  DIET_FILTERS.filter((d) => dietNarrows(inSettings, d));

/** The meal to start on: breakfast before 10, lunch before 3, then dinner; among the meals offered. Eating 5 or 6
 *  times a day (22 Dec), the snack between meals: 10 to 12 and 3 to 5, and from 9 in the evening at 6. */
export function defaultMeal(hour: number, offered: readonly Meal[], times: EatingTimes = 4): Meal {
  const snack = times >= 5 && ((hour >= 10 && hour < 12) || (hour >= 15 && hour < 17) || (times === 6 && hour >= 21));
  const want: Meal = snack ? 'snack' : hour < 10 ? 'breakfast' : hour < 15 ? 'lunch' : 'dinner';
  if (offered.includes(want)) return want;
  // A snack not offered (eating 3 times a day): the meal that comes next.
  if (snack)
    return hour < 12 && offered.includes('lunch')
      ? 'lunch'
      : offered.includes('dinner')
        ? 'dinner'
        : (offered[0] ?? 'dinner');
  return offered[0] ?? 'dinner';
}
/** The meals the list offers now: no snack when eating 3 times a day (with Moderate protein on, moderate snacks only). */
export const mealsNow = (): Meal[] => mealsOffered(timesNow());
/** Today's meals Log it offers (food rework PR 3; eating times, 22 Dec): today's eating times' meals, 3 to 6 a day, in
 *  the day's order (no snack at 3). */
export const logMeals = (): DaySlot[] => [...slotsFor(timesNow())];
/** The meal Log it starts on: the recipe's own meal when today has it; for a snack, today's snack nearest the time of
 *  day (where each sits on the timeline: mealtimes.ts mealAnchor, from the day's meal windows `w`); else the first of
 *  today's meals. */
export function startSlot(
  meals: readonly DaySlot[],
  want: DaySlot,
  now: Date = new Date(),
  w: Record<MainMeal, MealWindow> = DEFAULT_WINDOWS,
): DaySlot {
  const kind = kindOf(want),
    same = meals.filter((s) => kindOf(s) === kind);
  if (kind === 'snack' && same.length) {
    const at = now.getHours() * 60 + now.getMinutes(),
      gap = (s: DaySlot): number => {
        const [h = 0, m = 0] = mealAnchor(s, w).split(':').map(Number);
        return Math.abs(h * 60 + m - at);
      };
    return same.reduce((a, b) => (gap(b) < gap(a) ? b : a));
  }
  return meals.includes(want) ? want : (meals[0] ?? 'dinner');
}

/** Whether a recipe's Log it shows: only with food tracked (its page can stay open as tracking is switched off). */
export const logItOn = (): boolean => cfg().settings.track.food !== 'off';
/** Calories are tracked with a target: the aim is the meal's share of it. */
export function caloriesOn(): boolean {
  const s = cfg().settings;
  return s.track.kcal === true && s.kcal > 0;
}
/** The meal's aim now, at a number of eating times (today's unless given). */
export function aimFor(meal: Meal, times: EatingTimes = timesNow()): MealAim {
  const s = cfg().settings;
  return mealAim(meal, times, { kcal: caloriesOn() ? s.kcal : null, proteinG: s.protein });
}
/** The meal's aim now. */
export const aimNow = (meal: Meal): MealAim => aimFor(meal);

export interface SearchBody {
  diet: Diet;
  allergens: Allergen[];
  q: string;
  aim: MealAim;
  caps: { saltCg: number | null; satFatDg: number | null };
  lowerSatFat: boolean;
  /** Moderate protein is on: moderate recipes are listed, and they are the only snacks. */
  moderate?: true;
  /** Its share for the meal, in tenths of a gram, when there is one to rank by. */
  moderateDg?: number;
  filters: {
    meal: Meal;
    readyIn?: number;
    nutrients?: NutrientFilter[];
    equipment?: EquipmentFilter;
    keeps?: KeepsFilter[];
    diet?: DietFilter;
    /** Before training, only while the live import has a pre-training recipe. */
    fuel?: true;
    cuisines?: Cuisine[];
    family?: Family;
    families?: Family[];
    proteins?: Protein[];
    avoid?: string[];
    cookWith?: string[];
    sort?: Sort;
  };
  /** "Also leave out" (Settings › Nutrition), only when something is ticked. */
  leaveOut?: LeaveOut[];
}

/** What the search asks for, from the plan now and the filters, with the list's switches. A meal not offered now is the
 *  first one that is; a diet that no longer narrows the one in Settings is left out. */
export function searchBody(f: ListFilters, q: string, sw: FoodSwitches = listSwitches(f)): SearchBody {
  const s = cfg().settings,
    times = timesNow(),
    offered = mealsOffered(times),
    meal = offered.includes(f.meal) ? f.meal : (offered[0] ?? 'dinner'),
    moderate = sw.moderateProtein ? moderateShare(meal) : null;
  const filters: SearchBody['filters'] = { meal };
  if (f.readyIn) filters.readyIn = f.readyIn;
  if (f.nutrients.length) filters.nutrients = f.nutrients.map((n) => ({ ...n }));
  if (f.equipment) filters.equipment = f.equipment;
  if (f.keeps.length) filters.keeps = [...f.keeps];
  if (f.diet && dietNarrows(dietNow(cfg()), f.diet)) filters.diet = f.diet;
  if (f.fuel && fuelLive()) filters.fuel = true;
  if (f.cuisines.length) filters.cuisines = [...f.cuisines];
  if (f.family) filters.family = f.family;
  if (f.families.length) filters.families = [...f.families];
  if (f.proteins.length) filters.proteins = [...f.proteins];
  if (f.avoid.length) filters.avoid = [...f.avoid];
  if (f.cookWith.length) filters.cookWith = [...f.cookWith];
  if (f.sort !== 'fit') filters.sort = f.sort;
  return {
    diet: dietNow(cfg()),
    allergens: answersNow(cfg()).allergens,
    q: q.trim().slice(0, 60),
    aim: aimNow(meal),
    caps: {
      saltCg: saltCapCg(meal, times, sw.lessSalt),
      satFatDg: satFatCapDg(meal, times, caloriesOn() ? s.kcal : null, sw.lowerSatFat),
    },
    lowerSatFat: sw.lowerSatFat,
    ...(sw.moderateProtein ? { moderate: true as const } : {}),
    ...(moderate !== null ? { moderateDg: moderate } : {}),
    filters,
    ...(leaveOutNow().length ? { leaveOut: leaveOutNow() } : {}),
  };
}

/** One recipe in the list: enough for its row. */
export interface ListRow {
  code: string;
  /** The size picked for your portion (its factor), for the recipe page to start on. */
  pct: number | null;
  name: string;
  meal: Meal;
  /** Null from a Worker that doesn't send it. */
  diet: RecipeDiet | null;
  minutes: number;
  overnight: boolean;
  kcal: number | null;
  protein: number | null;
  figure_unknown: boolean;
  unknown_of: Nutrient[];
  over_moderate: boolean;
  /** Why this size was picked (the Worker's reason): 'up:max' is the largest size, as the aim is bigger. */
  reason: string;
  /** A pre-training recipe's band, else null. */
  fuel: Fuel | null;
  /** Its carbohydrate for your portion, in grams (null when not known, or not a pre-training recipe). */
  carbs: number | null;
  /** With Cook with on: how many of yours it uses, and how many other things to get (the basics not counted). */
  cook: { uses: number; more: number } | null;
}
export interface SearchAnswer {
  rows: ListRow[];
  matched: number;
  left_out: { diet: number; allergens: number; caps: number; filters: number };
  /** The cuisines the meal has within diet and allergies (none from an import before them). */
  cuisines: Cuisine[];
  /** The dish families the meal has under everything else asked, with how many recipes each, biggest first (none
   *  from an import before them): the Dish row. */
  families: { family: Family; n: number }[];
  /** The recipes opened on this phone moved a recipe of this list later: the foot says so. */
  unopenedFirst: boolean;
  /** Which order the list is in (the live import and the week; null from an older Worker): a later page in another
   *  starts the list again. */
  order: string | null;
  /** How many of the list are ready in 30 minutes, freeze, and are for before training (0 from an older Worker): the
   *  Recipes page's Or start from offers only the ones with a recipe. */
  quick: Quick;
  /** How many each option of the Filters sheet would give, each group counted with every other one applied (none
   *  from an older Worker); `proteins` only once the live import's rows carry a main protein, else null. */
  facets: Facets;
}
export const GOOD_FOR = ['freezes', 'packed-lunch', 'fuel', 'microwave-only', 'no-cook'] as const;
export type GoodFor = (typeof GOOD_FOR)[number];
export interface Facets {
  cuisines: Partial<Record<Cuisine, number>>;
  /** By "15" … "60", and "any". */
  readyIn: Partial<Record<string, number>>;
  proteins: Partial<Record<Protein, number>> | null;
  good: Partial<Record<GoodFor, number>>;
}
export interface Quick {
  ready30: number;
  freezes: number;
  fuel: number;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const count = (v: unknown): number => (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : 0);
const figure = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
function parseRow(v: unknown): ListRow | null {
  if (!isObj(v)) return null;
  if (typeof v.code !== 'string' || typeof v.name !== 'string' || !MEALS.includes(v.meal as Meal)) return null;
  if (typeof v.minutes !== 'number' || !Number.isFinite(v.minutes)) return null;
  return {
    code: v.code,
    pct: typeof v.pct === 'number' && Number.isInteger(v.pct) ? v.pct : null,
    name: v.name,
    meal: v.meal as Meal,
    diet: RECIPE_DIETS.includes(v.diet as RecipeDiet) ? (v.diet as RecipeDiet) : null,
    minutes: Math.max(0, Math.round(v.minutes)),
    overnight: v.overnight === true,
    kcal: figure(v.kcal),
    protein: figure(v.protein),
    figure_unknown: v.figure_unknown === true,
    unknown_of: Array.isArray(v.unknown_of) ? NUTRIENTS.filter((n) => (v.unknown_of as unknown[]).includes(n)) : [],
    over_moderate: v.over_moderate === true,
    reason: typeof v.reason === 'string' ? v.reason.slice(0, 40) : '',
    fuel: FUEL_KEYS.includes(v.fuel as Fuel) ? (v.fuel as Fuel) : null,
    carbs: FUEL_KEYS.includes(v.fuel as Fuel) ? figure(v.carbs) : null,
    cook: isObj(v.cook) && count(v.cook.uses) > 0 ? { uses: count(v.cook.uses), more: count(v.cook.more) } : null,
  };
}
/** The Worker's answer, checked: rows it can't read are dropped. Null when it isn't a search answer at all. */
export function parseAnswer(v: unknown): SearchAnswer | null {
  if (!isObj(v) || !Array.isArray(v.rows)) return null;
  const lo = isObj(v.left_out) ? v.left_out : {};
  return {
    rows: v.rows.map(parseRow).filter((r): r is ListRow => r !== null),
    matched: count(v.matched),
    left_out: {
      diet: count(lo.diet),
      allergens: count(lo.allergens),
      caps: count(lo.caps),
      filters: count(lo.filters),
    },
    cuisines: Array.isArray(v.cuisines) ? CUISINE_KEYS.filter((c) => (v.cuisines as unknown[]).includes(c)) : [],
    families: parseFamilies(v.families),
    unopenedFirst: v.unopened_first === true,
    order: typeof v.order === 'string' && v.order.length <= 120 ? v.order : null,
    facets: parseFacets(v.facets),
    quick: {
      ready30: count(isObj(v.quick) ? v.quick.ready30 : 0),
      freezes: count(isObj(v.quick) ? v.quick.freezes : 0),
      fuel: count(isObj(v.quick) ? v.quick.fuel : 0),
    },
  };
}
/** The answer's counts per option: known keys with whole counts only. */
function parseFacets(v: unknown): Facets {
  const pick = <K extends string>(o: unknown, keys: readonly K[]): Partial<Record<K, number>> => {
    const out: Partial<Record<K, number>> = {};
    if (isObj(o))
      for (const k of keys) {
        const n = o[k];
        if (Object.hasOwn(o, k) && typeof n === 'number' && Number.isSafeInteger(n) && n >= 0) out[k] = n;
      }
    return out;
  };
  const f = isObj(v) ? v : {};
  return {
    cuisines: pick(f.cuisines, CUISINE_KEYS),
    readyIn: pick(f.readyIn, [...READY_CHOICES.map(String), 'any']),
    proteins: isObj(f.proteins) ? pick(f.proteins, PROTEIN_KEYS) : null,
    good: pick(f.good, GOOD_FOR),
  };
}
/** The answer's families: known ones, each once (the first), with a whole count of at least 1; biggest first, then by
 *  their words. */
function parseFamilies(v: unknown): { family: Family; n: number }[] {
  if (!Array.isArray(v)) return [];
  const out: { family: Family; n: number }[] = [];
  for (const x of v)
    if (
      isObj(x) &&
      FAMILY_KEYS.includes(x.family as Family) &&
      typeof x.n === 'number' &&
      Number.isSafeInteger(x.n) &&
      x.n > 0 &&
      !out.some((y) => y.family === x.family)
    )
      out.push({ family: x.family as Family, n: x.n });
  return out.sort((a, b) => b.n - a.n || FAMILIES[a.family].name.localeCompare(FAMILIES[b.family].name, 'en-GB'));
}

/** The big four first (owner's mockup, 23 Dec; the most liked in the UK), then the rest by name. */
const BIG_FOUR: readonly Cuisine[] = ['italian', 'chinese', 'british', 'indian'];
export const cuisineOrder = (list: readonly Cuisine[]): Cuisine[] => [
  ...BIG_FOUR.filter((c) => list.includes(c)),
  ...list.filter((c) => !BIG_FOUR.includes(c)).sort((a, b) => CUISINES[a].localeCompare(CUISINES[b], 'en-GB')),
];

/** Diet and allergies left out more than half of the recipes looked at: how many, of how many, and how many are left
 *  before the filters. */
export function dietMost(a: SearchAnswer | null): { out: number; total: number; left: number } | null {
  if (!a) return null;
  const out = a.left_out.diet + a.left_out.allergens,
    total = out + a.left_out.caps + a.left_out.filters + a.matched;
  return total > 0 && out * 2 > total ? { out, total, left: total - out } : null;
}
/** One page of the list (the Worker's PAGE_ROWS): Show 20 more adds the next. */
export const PAGE = 20;
/** The list's foot (owner's mockup, 24 Dec): "20 of 318 · Close matches you haven't opened come first"; how many are
 *  shown while there are more to show, and the order only when the recipes opened moved one of this list later. */
export function footLine(a: SearchAnswer): string | null {
  const parts = [
    ...(a.rows.length < a.matched ? [LIST_WORDS.shownOf(a.rows.length, a.matched)] : []),
    ...(a.unopenedFirst ? [LIST_WORDS.unopenedFirst] : []),
  ];
  return parts.length ? parts.join(' · ') : null;
}
/** The list with the next page's rows added after it, for the screen and for Back; null when the page is from another
 *  order (another import or week, another count, or a recipe already shown), so the list starts again. */
export function nextPage(res: SearchOk, page: SearchAnswer): SearchOk | null {
  const have = new Set(res.a.rows.map((r) => r.code));
  if (page.order !== res.a.order || page.matched !== res.a.matched || page.rows.some((r) => have.has(r.code)))
    return null;
  return { ...res, a: { ...res.a, rows: [...res.a.rows, ...page.rows] } };
}
/** "Vegetarian, no peanuts, no milk, no onion or garlic." */
export function dietLine(diet: Diet, allergens: readonly Allergen[], leave: readonly LeaveOut[] = []): string {
  const parts = [
    ...(diet === 'any' ? [] : [DIET_NAME[diet]]),
    ...allergens.map((a) => `no ${ALLERGEN_NAME[a].toLowerCase()}`),
    ...leave.map((k) => LEAVE_OUT_LINE[k]),
  ];
  const t = parts.join(', ');
  return t ? `${t.charAt(0).toUpperCase()}${t.slice(1)}.` : '';
}

/** A row's figures for your portion, each part marked when it is not known, time first (UX review, 23 Dec): "25 min ·
 *  610 kcal · 38 g protein". No diet word: your diet already applies (the Recipes page, 25 Dec). Protein in whole
 *  grams, as the recipe page shows it. */
export function rowParts(r: ListRow, kcalOn: boolean): { t: string; unknown?: true }[] {
  const no = (k: FilterNutrient): { t: string; unknown: true } => ({
    t: LIST_WORDS.notKnown(NUTRIENT_WORDS[k].toLowerCase()),
    unknown: true,
  });
  const out: { t: string; unknown?: true }[] = [{ t: `${r.minutes} min${r.overnight ? ` ${LINE_OVERNIGHT}` : ''}` }];
  if (kcalOn) out.push(r.kcal === null ? no('kcal') : { t: `${r.kcal} kcal` });
  out.push(r.protein === null ? no('protein') : { t: `${Math.round(r.protein)} g protein` });
  // A pre-training recipe: its carbohydrate too (Before training, 23 Dec).
  if (r.fuel) out.push(r.carbs === null ? no('carbohydrate') : { t: `${Math.round(r.carbs)} g carbs` });
  for (const k of r.unknown_of)
    if (k !== 'kcal' && k !== 'protein' && (FILTER_NUTRIENTS as readonly string[]).includes(k))
      out.push(no(k as FilterNutrient));
  return out;
}
// --- asking the Worker ---------------------------------------------------------------------------------------------

/** A list found, with the codes of the recipes opened that it was asked with (its later pages are asked with the same,
 *  so the order under them stays). */
export type SearchOk = { k: 'ok'; a: SearchAnswer; live: boolean; seen: string[] };
export type SearchResult = SearchOk | { k: 'offline' } | { k: 'error' };
/** One search, with the codes of the recipes opened on this phone (they go after the rest of their band; not part of
 *  what the list is kept by, so Back keeps the list as it was), or the ones given; from `offset` when given (a page of
 *  20, or `limit` of them, at most 50). No answer at all is offline; any other problem is an error (Try again). */
export async function searchRecipes(
  body: SearchBody,
  signal?: AbortSignal,
  page: { offset?: number; limit?: number; seen?: string[] } = {},
): Promise<SearchResult> {
  let r: Response;
  const seen = page.seen ?? openedCodes();
  try {
    r = await fetch('/api/recipes/search', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'manual',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-Slancio-Account': account },
      body: JSON.stringify({
        ...body,
        ...(seen.length ? { seen } : {}),
        ...(page.offset !== undefined ? { offset: page.offset } : {}),
        ...(page.limit !== undefined ? { limit: page.limit } : {}),
      }),
      ...(signal ? { signal } : {}),
    });
  } catch {
    return { k: 'offline' };
  }
  if (r.status !== 200) return { k: 'error' };
  try {
    const j = (await r.json()) as unknown,
      a = parseAnswer(j);
    return a ? { k: 'ok', a, live: isObj(j) && j.live === true, seen } : { k: 'error' };
  } catch {
    return { k: 'error' };
  }
}

/** The last few lists found, by what each asked for (the Recipes page, a list and a search: 25 Dec): Back draws one
 *  again at once, where it was scrolled to, without asking again (for 15 minutes; any change to what is asked for asks
 *  again). */
let lastLists: { key: string; res: SearchResult; at: number; pin: boolean }[] = [];
const KEEP_LIST_MS = 15 * 60_000;
/** How many of the lists' answers are kept, and apart from them how many of the Recipes page's own (`pin`: one a
 *  meal), so quick chips and search words never push the page's out. */
const KEEP_LISTS = 4,
  KEEP_PINNED = 4;
export function keptList(key: string, now = Date.now()): SearchResult | null {
  const l = lastLists.find((x) => x.key === key);
  return l && now - l.at < KEEP_LIST_MS ? l.res : null;
}
export function keepList(key: string, res: SearchResult, now = Date.now(), pin = false): void {
  if (res.k !== 'ok') return;
  const was = lastLists.find((x) => x.key === key),
    all = [{ key, res, at: now, pin: pin || !!was?.pin }, ...lastLists.filter((x) => x.key !== key)];
  lastLists = [...all.filter((x) => x.pin).slice(0, KEEP_PINNED), ...all.filter((x) => !x.pin).slice(0, KEEP_LISTS)];
}
/** The search's other meals for the words last searched (Back from a recipe), kept only when every meal answered. */
let otherKept: { key: string; rows: ListRow[]; at: number } | null = null;
export function keepOther(key: string, rows: ListRow[], allOk: boolean, now = Date.now()): void {
  if (allOk) otherKept = { key, rows, at: now };
}
export function keptOther(key: string, now = Date.now()): ListRow[] | null {
  return otherKept && otherKept.key === key && now - otherKept.at < KEEP_LIST_MS ? otherKept.rows : null;
}

// --- recent recipes (UX review, 23 Dec) ------------------------------------------------------------------------------

/** A recipe opened lately, as Recent on the list shows it. */
export interface Recent {
  code: string;
  name: string;
  meal: Meal;
}
const RECENT_MAX = 3;
/** How many opened codes are kept, for the search to put after the rest of their band (the Worker's SEEN_MAX). */
const OPENED_MAX = 50;
const CODE_RE = /^[A-Za-z0-9_-]{1,16}$/;
/** The codes of the recipes opened lately on this phone, newest first, at most OPENED_MAX (only the codes are kept). */
export function openedCodes(): string[] {
  const list = readJson(RECENT).list;
  if (!Array.isArray(list)) return [];
  const out: string[] = [];
  for (const c of list)
    if (typeof c === 'string' && CODE_RE.test(c) && !out.includes(c) && out.length < OPENED_MAX) out.push(c);
  return out;
}
/** The codes of the last few recipes opened on this phone, newest first: Recent. */
export const recentCodes = (): string[] => openedCodes().slice(0, RECENT_MAX);
/** A recipe opened: first in Recent, at once. */
export function noteRecent(code: string): void {
  if (!CODE_RE.test(code)) return;
  lsPut(RECENT, JSON.stringify({ list: [code, ...openedCodes().filter((c) => c !== code)].slice(0, OPENED_MAX) }));
}
/** Recent as the list shows it: each code's name and meal from the phone's copy of its page (`find`), and only those
 *  the diet, allergies and "Also leave out" ticks always on allow, as the list itself. One with no copy yet is left
 *  out until it has one. */
export function recentRows(
  codes: readonly string[],
  find: (code: string) => RecipeData | null,
  diet: Diet,
  allergens: readonly Allergen[],
  leave: readonly LeaveOut[] = [],
): Recent[] {
  const out: Recent[] = [];
  for (const code of codes) {
    const b = find(code)?.body;
    if (!b || !MEALS.includes(b.meal)) continue;
    if (!dietAllows({ diet: b.diet, allergens: b.allergens.contains }, diet, allergens)) continue;
    if (!leaveOutAllows((b as { tags?: unknown }).tags, leave)) continue;
    out.push({ code, name: b.name, meal: b.meal });
  }
  return out;
}

// --- the list's own state, shared by the page and its Filters sheet -------------------------------------------------

let filters: ListFilters | null = null;
/** The list's filters now (a meal picked by the time of day the first time). */
export function listFilters(): ListFilters {
  const offered = mealsNow();
  if (!filters) filters = noFilters(defaultMeal(new Date().getHours(), offered, timesNow()));
  if (!offered.includes(filters.meal)) filters = { ...filters, meal: offered[0] ?? 'dinner' };
  return filters;
}
export function setListFilters(f: ListFilters): void {
  filters = f;
  // The dish dropped (the Recipes page's chips and sheet work on its filters, with no dish): the list last opened is
  // no longer the one in memory, so its address is put back when it is shown again (Forward).
  // Its dish and start only: a meal not offered now stands in for the address's (listFilters), and is not another list.
  if (lastView && !sameView({ ...listView(f, listStart), meal: lastView.meal }, lastView)) lastView = null;
  emit();
}
/** Clear all and Clear filters: every filter added on the list off, the switches back as Settings › Nutrition has
 *  them (the person's own choices: never all off; owner, 25 Dec), the list's meal and dish kept (its family, or
 *  Something different's families). */
export const clearedFor = (f: ListFilters): ListFilters => ({
  ...noFilters(f.meal),
  family: f.family,
  families: [...f.families],
});

// --- the Recipes page: pick first, then the list; search behind the magnifier (owner's mockup, 25 Dec) ---------------

/** A dish family with fewer recipes than this (for the meal, your diet and allergies) goes in Something different. */
export const FOLD_UNDER = 3;
/** The Recipes page's tiles: All with how many, each dish family with FOLD_UNDER or more (biggest first, as the answer
 *  has them), and the rest folded into Something different. With no family that big there is only All: Something
 *  different would be the same list. */
export function pickTiles(
  families: SearchAnswer['families'],
  matched: number,
): { all: number; tiles: SearchAnswer['families']; other: { families: Family[]; n: number } | null } {
  const tiles = families.filter((x) => x.n >= FOLD_UNDER),
    small = families.filter((x) => x.n < FOLD_UNDER);
  return {
    all: matched,
    tiles,
    other:
      tiles.length && small.length
        ? { families: small.map((x) => x.family), n: small.reduce((t, x) => t + x.n, 0) }
        : null,
  };
}
/** Or start from: a list with one of these on from the start. */
export type Start = 'ready30' | 'freezes' | 'fuel';
const START_ORDER: readonly Start[] = ['ready30', 'freezes', 'fuel'];
/** Or start from's chips: only those with a recipe (Before training only once the live import has one). */
export function startChips(quick: Quick, fuel = fuelLive()): { key: Start; text: string }[] {
  return START_ORDER.filter((k) => quick[k] > 0 && (k !== 'fuel' || fuel)).map((key) => ({
    key,
    text: LIST_WORDS.start[key],
  }));
}
/** Whether the start chip's filter is still on. */
const startOn = (f: ListFilters, k: Start): boolean =>
  k === 'ready30' ? f.readyIn === 30 : k === 'freezes' ? f.keeps.includes('freezes') : f.fuel;
/** The list's title: its dish, Something different, the start chip it came from while that is still on, else "All
 *  dinners". */
export function listTitle(f: ListFilters, from: Start | null = null): string {
  if (f.family) return FAMILIES[f.family].name;
  if (f.families.length) return LIST_WORDS.other;
  if (from && startOn(f, from)) return LIST_WORDS.start[from];
  return LIST_WORDS.allOf(f.meal);
}
/** What already applies from your settings, on the Recipes page: "Vegetarian · no peanuts · less salt · sized for your
 *  dinner" (as written for one when there is no aim). */
export function appliedLine(
  diet: Diet,
  allergens: readonly Allergen[],
  leave: readonly LeaveOut[],
  sw: Partial<FoodSwitches>,
  meal: Meal,
  asWritten: boolean,
): string {
  const t = [
    ...(diet === 'any' ? [] : [DIET_NAME[diet]]),
    ...allergens.map((a) => `no ${ALLERGEN_NAME[a].toLowerCase()}`),
    ...leave.map((k) => LEAVE_OUT_LINE[k]),
    ...FOOD_SWITCHES.filter((k) => sw[k]).map((k) => SWITCH_WORDS[k].label.toLowerCase()),
    asWritten ? LIST_WORDS.asWrittenShort : LIST_WORDS.sizedFor(meal),
  ].join(' · ');
  return `${t.charAt(0).toUpperCase()}${t.slice(1)}`;
}
/** What applies on the Recipes page, from Settings and the list's switches now (so it always matches what is asked). */
export function pageLine(f: ListFilters): string {
  return appliedLine(
    dietNow(cfg()),
    answersNow(cfg()).allergens,
    leaveOutNow(),
    listSwitches(f),
    f.meal,
    aimNow(f.meal).by === 'none',
  );
}
/** Where the list was opened from: a start chip names it (for its title), a tile none. */
let listStart: Start | null = null;
export const listFrom = (): Start | null => listStart;
/** The list for a tile or a start chip: its own filters, from the start. */
export function setListFrom(f: ListFilters, from: Start | null): void {
  listStart = from;
  filters = f;
  lastView = listView(f, from);
  emit();
}
/** The list for a tile or a start chip (Filters, 25 Dec: the filters on carry over): its meal and dish, and a start
 *  chip's own filter added. */
export function dishFilters(
  meal: Meal,
  dish: { family?: Family; families?: Family[] },
  start: Start | null,
): ListFilters {
  const f = { ...listFilters(), meal, family: dish.family ?? null, families: [...(dish.families ?? [])] };
  return start ? withStart(f, start) : f;
}
/** A start chip's filter on, the rest as they are. */
function withStart(f: ListFilters, k: Start): ListFilters {
  // A stricter time already on stays (30 min or less never widens 15).
  if (k === 'ready30') return { ...f, readyIn: f.readyIn && f.readyIn < 30 ? f.readyIn : 30 };
  if (k === 'freezes') return { ...f, keeps: f.keeps.includes('freezes') ? f.keeps : [...f.keeps, 'freezes'] };
  return { ...f, fuel: true };
}
/** What the Recipes page (and the search, for each meal) asks with: the filters on, no dish. */
export const pageFilters = (meal: Meal = listFilters().meal): ListFilters => ({
  ...listFilters(),
  meal,
  family: null,
  families: [],
});
/** A list's meal and dish (for its address). */
export const listView = (f: ListFilters, from: Start | null): RecipeListView => ({
  meal: f.meal,
  family: f.family,
  families: [...f.families],
  start: from,
});
/** The same list, whatever filters are on now. */
export const sameView = (a: RecipeListView, b: RecipeListView): boolean =>
  a.meal === b.meal &&
  a.family === b.family &&
  a.start === b.start &&
  a.families.length === b.families.length &&
  a.families.every((x, i) => b.families[i] === x);
/** The list last opened or put back, by its address: an address is put back once, so filters changed on it since
 *  (a quick chip, or a meal not offered now standing in for its own) stay. */
let lastView: RecipeListView | null = null;
/** Another meal on the Recipes page: its own filters, and the next list drawn puts its address back (Forward to the
 *  list last opened shows that list, not this meal's). */
export function setPageMeal(m: Meal): void {
  filters = { ...listFilters(), meal: m, family: null, families: [] };
  lastView = null;
  emit();
}
/** The list its address names (a reload, a link, Back or Forward to another list), when it isn't the one last opened
 *  or put back: put back quietly, before it is drawn. */
export function restoreList(v: RecipeListView | null): void {
  if (!v || (lastView && sameView(lastView, v))) return;
  // The filters on stay (none after a reload).
  filters = dishFilters(v.meal, { ...(v.family ? { family: v.family } : {}), families: v.families }, v.start);
  listStart = v.start;
  lastView = v;
}
/** The search screen's words (its own: the list's Filters never see them). */
let searchText = '';
export const searchWords = (): string => searchText;
export function setSearchWords(q: string): void {
  searchText = q;
  emit();
}

// --- Filters: the chips over the list and the ingredient words (25 Dec) ---------------------------------------------

/** A nutrient filter in words: "Protein at least 30 g", "Calories at most 600 kcal". */
export function nutrientText(f: NutrientFilter, lower = true): string {
  const name = NUTRIENT_WORDS[f.key as FilterNutrient] ?? f.key,
    unit = f.key === 'kcal' ? ' kcal' : ' g',
    at = f.atLeast !== undefined ? `${FILTER_WORDS.atLeast} ${f.atLeast}` : `${FILTER_WORDS.atMost} ${f.atMost}`;
  return `${name} ${lower ? at.toLowerCase() : at}${unit}`;
}
/** An ingredient word as kept: trimmed, single spaces, lower case; null when empty, over WORD_MAX or with a control
 *  character. */
export function ingredientWord(raw: string): string | null {
  const w = raw.trim().replace(/\s+/g, ' ').toLowerCase();
  // biome-ignore lint/suspicious/noControlCharactersInRegex: refusing control characters is the point
  return w && w.length <= WORD_MAX && !/[\u0000-\u001f\u007f]/.test(w) ? w : null;
}
/** The list with a word added: once, and at most WORDS_MAX. */
export function addWord(list: readonly string[], raw: string): string[] {
  const w = ingredientWord(raw);
  return w && !list.includes(w) && list.length < WORDS_MAX ? [...list, w] : [...list];
}
/** One applied filter as a chip: its words, and the filters with it taken off. `avoid`: a leave-out word. */
export interface AppliedChip {
  key: string;
  text: string;
  off: ListFilters;
  avoid?: true;
}
/** Every filter on, as chips that take it off (the list's quick chips show 30 min or less, Freezes and Before
 *  training themselves when `quick`), in the sheet's order; the switches the list uses among them. */
export function appliedChips(f: ListFilters, quick: boolean, fuel = fuelLive()): AppliedChip[] {
  const out: AppliedChip[] = [];
  // Cook with first: it decides what the list is (its order too). One chip for all of them.
  if (f.cookWith.length)
    out.push({ key: 'cook', text: LIST_WORDS.cookChip(...f.cookWith), off: { ...f, cookWith: [] } });
  for (const c of f.cuisines)
    out.push({ key: `c-${c}`, text: CUISINES[c], off: { ...f, cuisines: f.cuisines.filter((x) => x !== c) } });
  if (f.readyIn && !(quick && f.readyIn === 30))
    out.push({ key: 'ready', text: FILTER_WORDS.readyInOption(f.readyIn), off: { ...f, readyIn: null } });
  for (const p of f.proteins)
    out.push({ key: `p-${p}`, text: PROTEINS[p], off: { ...f, proteins: f.proteins.filter((x) => x !== p) } });
  for (const k of f.keeps)
    if (!(quick && k === 'freezes'))
      out.push({
        key: `k-${k}`,
        text: k === 'freezes' ? FILTER_WORDS.freezes : FILTER_WORDS.packedLunch,
        off: { ...f, keeps: f.keeps.filter((x) => x !== k) },
      });
  if (f.fuel && fuel && !quick)
    out.push({ key: 'fuel', text: FILTER_WORDS.beforeTraining, off: { ...f, fuel: false } });
  if (f.equipment)
    out.push({
      key: 'eq',
      text: f.equipment === 'no-cook' ? FILTER_WORDS.noCook : FILTER_WORDS.microwaveOnly,
      off: { ...f, equipment: null },
    });
  if (f.diet) out.push({ key: 'diet', text: DIET_NAME[f.diet], off: { ...f, diet: null } });
  for (const n of f.nutrients)
    out.push({
      key: `n-${n.key}`,
      text: nutrientText(n),
      off: { ...f, nutrients: f.nutrients.filter((x) => x !== n) },
    });
  // A switch the list turned on (one Settings has on is the person's own: the Recipes page's line says so).
  const base = switchesNow(),
    sw = listSwitches(f, base);
  // One Settings has on, turned off for the list, is said too ("Less salt off"): its × turns it back on.
  for (const k of FOOD_SWITCHES)
    if (sw[k] !== base[k]) {
      const { [k]: _off, ...rest } = f.sw;
      out.push({
        key: `s-${k}`,
        text: sw[k] ? SWITCH_WORDS[k].label : LIST_WORDS.switchOff(SWITCH_WORDS[k].label),
        off: { ...f, sw: rest },
      });
    }
  for (const w of f.avoid)
    out.push({
      key: `a-${w}`,
      text: LIST_WORDS.leaveOutChip(w),
      off: { ...f, avoid: f.avoid.filter((x) => x !== w) },
      avoid: true,
    });
  return out;
}

// --- Cook with: the shop names it offers (25 Dec) -------------------------------------------------------------------

/** Why a product isn't offered to this person (the Worker says: no recipe they can have uses it). */
export const INGREDIENT_OUT = ['diet', 'allergies', 'leaveOut'] as const;
export type IngredientOut = (typeof INGREDIENT_OUT)[number];
/** One shop name the live import has, with its aisle, and why it isn't offered when it isn't. */
export interface Ingredient {
  shop: string;
  aisle: string;
  out?: IngredientOut;
}
/** What the shop names are asked for with: the diet, allergies and "Also leave out" ticks always on (as the search). */
const ingredientsBody = (): { diet: Diet; allergens: Allergen[]; leaveOut?: LeaveOut[] } => ({
  diet: dietNow(cfg()),
  allergens: answersNow(cfg()).allergens,
  ...(leaveOutNow().length ? { leaveOut: leaveOutNow() } : {}),
});
/** The shop names, once fetched this visit, with what they were asked with (another diet asks again). */
let ingredientsKept: { key: string; list: Ingredient[] } | null = null;
let ingredientsAsked: { key: string; p: Promise<Ingredient[] | null> } | null = null;
export const keptIngredients = (): Ingredient[] | null => {
  const key = JSON.stringify(ingredientsBody());
  return ingredientsKept && ingredientsKept.key === key ? ingredientsKept.list : null;
};
/** The shop names Cook with offers for the diet, allergies and ticks now, asked once this visit (again only after a
 *  failure, or for another diet); null offline or on an error. A POST: the diet and allergies never in an address. */
export function loadIngredients(): Promise<Ingredient[] | null> {
  const body = ingredientsBody(),
    key = JSON.stringify(body),
    kept = keptIngredients();
  if (kept) return Promise.resolve(kept);
  if (ingredientsAsked && ingredientsAsked.key === key) return ingredientsAsked.p;
  const p = (async () => {
    try {
      const r = await fetch('/api/recipes/ingredients', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'manual',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-Slancio-Account': account },
        body: key,
      });
      if (r.status !== 200) return null;
      const j = (await r.json()) as unknown,
        got = isObj(j) && Array.isArray(j.ingredients) ? j.ingredients : null;
      if (!got) return null;
      const list = got
        .filter(
          (x): x is Ingredient =>
            isObj(x) &&
            typeof x.shop === 'string' &&
            x.shop.length > 0 &&
            x.shop.length <= SHOP_MAX &&
            !isBasic(x.shop),
        )
        .map((x) => ({
          shop: x.shop,
          aisle: typeof x.aisle === 'string' ? x.aisle : '',
          ...(INGREDIENT_OUT.includes(x.out as IngredientOut) ? { out: x.out } : {}),
        }));
      ingredientsKept = { key, list };
      return list;
    } catch {
      return null;
    } finally {
      if (ingredientsAsked?.key === key) ingredientsAsked = null;
    }
  })();
  ingredientsAsked = { key, p };
  return p;
}
export const _resetIngredientsForTest = (): void => {
  ingredientsKept = null;
  ingredientsAsked = null;
};
/** How many suggestions the box shows at once; past them, "N more: keep typing". */
export const SUGGEST_MAX = 8;
/** A name with brackets, commas and hyphens as spaces, so each word in it starts after a space. */
const spaced = (n: string): string => ` ${n.replace(/[(),-]/g, ' ').replace(/\s+/g, ' ')}`;
/** Every shop name with what is typed in it, or each word typed at the start of one of its words (folded, other
 *  spellings as the kitchen's: cookwith.ts), not picked yet: those starting with what is typed first, then those with
 *  it at the start of a word, then those with each word typed at the start of one of theirs, then the rest, each lot
 *  in the list's order. */
export function suggestIngredients(
  list: readonly Ingredient[],
  typed: string,
  picked: readonly string[],
): Ingredient[] {
  const q = typedName(typed);
  if (!q) return [];
  const words = q.split(' '),
    have = new Set(picked.map((x) => foldName(x))),
    rank = (n: string): number =>
      n.startsWith(q) ? 0 : spaced(n).includes(` ${q}`) ? 1 : words.every((w) => spaced(n).includes(` ${w}`)) ? 2 : 3;
  return list
    .map((x, i) => ({ x, n: foldName(x.shop), i }))
    .map((y) => ({ ...y, r: rank(y.n) }))
    .filter((y) => !have.has(y.n) && (y.r < 3 || y.n.includes(q)))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((y) => y.x);
}
/** What the box shows for what is typed: the first SUGGEST_MAX names offered and how many more; the basics it names
 *  (always counted as in); why nothing is offered, when it isn't; and what Enter picks: a name typed in full (folded,
 *  other spellings as the kitchen's), or the only one offered, and never when a basic is typed (so "olive oil" never
 *  adds sardines in olive oil, "rice" never rice flour). */
export function cookTyped(
  list: readonly Ingredient[],
  typed: string,
  picked: readonly string[],
): {
  shown: Ingredient[];
  more: number;
  basics: string[];
  nothing: 'none' | 'picked' | IngredientOut | null;
  enter: string | null;
} {
  const q = typedName(typed),
    // What the diet, allergies and ticks leave out is never offered; it only says why, when it is all there is.
    matches = suggestIngredients(list, typed, picked),
    all = matches.filter((x) => !x.out),
    hidden = matches.filter((x) => x.out),
    basics = basicsTyped(typed),
    top = all[0];
  const wasPicked = (): boolean =>
    suggestIngredients(
      picked.map((shop) => ({ shop, aisle: '' })),
      typed,
      [],
    ).length > 0;
  // The allergies, then the ticks, then the diet: what would let one through is what is said.
  const why = (): IngredientOut | null =>
    (['allergies', 'leaveOut', 'diet'] as const).find((o) => hidden.some((x) => x.out === o)) ?? null;
  return {
    shown: all.slice(0, SUGGEST_MAX),
    more: Math.max(0, all.length - SUGGEST_MAX),
    basics,
    nothing: q && !all.length && !basics.length ? (wasPicked() ? 'picked' : (why() ?? 'none')) : null,
    enter: basics.length
      ? null
      : (all.find((x) => foldName(x.shop) === q)?.shop ?? (all.length === 1 ? (top?.shop ?? null) : null)),
  };
}
/** The list with a shop name added: once whatever its case, and at most COOK_WITH_MAX. */
export const addCook = (list: readonly string[], shop: string): string[] =>
  list.some((x) => x.toLowerCase() === shop.toLowerCase()) || list.length >= COOK_WITH_MAX
    ? [...list]
    : [...list, shop];
