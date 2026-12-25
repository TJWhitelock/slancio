// "Another snack" (food rework PR 8, owner 22 Dec 2026, Q5): when a meal's aim is bigger than its largest recipe size,
// Settings › Nutrition offers eating one more time a day, as one line and a button under Meals a day. Only the snack
// step: the shake step waits until shake recipes exist. Driven by the cookbook, with no Worker change: the Recipes list
// remembers, on this phone, a meal for which every recipe it showed was at its largest size (and that size), and
// forgets it once a search for that meal shows a recipe that fits. Nothing is offered on Today or anywhere else.
//
// Which step helps which meal: going from 3 to 4, or 4 to 5, makes the main meals smaller; going from 5 to 6 makes only
// the snacks smaller. So a main meal is offered the next number up at 3 or 4, a snack 6 at 5, and nothing else.
//
// What is remembered goes with what sized it (review, 22 Dec): the diet, the allergens, the recipe switches and the
// eating times. Once any of those changes, it is forgotten until the Recipes list sees the meal again.
import { type EatingTimes, type MealAim, saltCapCg } from '../../shared/recipes/rules.ts';
import { MEAL_WORDS } from '../../shared/recipes/words.ts';
import { MEALS, type Meal } from '../../shared/recipes/types.ts';
import { answersNow, dietNow } from './diet.ts';
import { cfg } from './docs.ts';
import { switchesNow, timesNow } from './foodprefs.ts';
import type { SearchAnswer, SearchBody } from './recipes.ts';
import { LARGEST, lsPut, readJson } from './storage.ts';

/** The largest size seen for a meal, in the aim's terms (whole kcal, or protein in grams). */
export interface Largest {
  by: 'kcal' | 'protein';
  v: number;
}
type Seen = Partial<Record<Meal, Largest>>;

/** What the remembered sizes go with now: the diet, the allergens, the recipe switches and the eating times. */
export function largestBy(): string {
  const c = cfg(),
    sw = switchesNow();
  return JSON.stringify([
    dietNow(c),
    [...answersNow(c).allergens].sort(),
    sw.lessSalt,
    sw.lowerSatFat,
    sw.moderateProtein,
    timesNow(),
  ]);
}
/** Recipes held back from a bigger size by this meal's salt or saturated fat: they say nothing about the largest size. */
const HELD = new Set(['up:salt', 'up:salt-share', 'up:satfat-share']);

/** What this phone remembers, for the diet, allergens, recipe switches and eating times now. */
export function largestSeen(): Seen {
  const raw = readJson(LARGEST),
    out: Seen = {};
  if (raw.by !== largestBy()) return out;
  for (const m of MEALS) {
    const x = raw[m] as Partial<Largest> | undefined;
    if (x && (x.by === 'kcal' || x.by === 'protein') && typeof x.v === 'number' && Number.isFinite(x.v) && x.v > 0)
      out[m] = { by: x.by, v: x.v };
  }
  return out;
}

/** A plain list for one meal, in its best-fit order: no words searched for, no other filter, no Moderate protein, the switches as Settings
 *  has them. Only such a list says anything about the meal's largest size. */
function plainList(body: SearchBody): boolean {
  const f = body.filters;
  if (
    body.q ||
    f.readyIn ||
    f.nutrients?.length ||
    f.equipment ||
    f.keeps?.length ||
    f.diet ||
    f.fuel ||
    f.cuisines?.length ||
    f.family ||
    f.families?.length ||
    f.proteins?.length ||
    f.cookWith?.length ||
    f.avoid?.length ||
    (f.sort && f.sort !== 'fit')
  )
    return false;
  if (body.aim.by === 'none' || body.moderateDg !== undefined || body.moderate) return false;
  // The list's own switches (its Filters, 23 Dec), when they differ from Settings › Nutrition's, size it differently.
  const sw = switchesNow();
  return body.lowerSatFat === sw.lowerSatFat && body.caps.saltCg === saltCapCg(f.meal, timesNow(), sw.lessSalt);
}
/** The rows that say something about the largest size: not fixed, not held back by salt or saturated fat, and not a
 *  pre-training recipe (sized by its own rule, rules.ts fuelAim). */
const telling = (a: SearchAnswer) => a.rows.filter((r) => r.reason !== 'fixed' && !HELD.has(r.reason) && !r.fuel);

/** How many of a list's recipes are looked at: the first 50, as before the list came 20 at a time (the Worker's
 *  SEARCH_ROWS, the most it returns). */
export const LARGEST_ROWS = 50;
/** After the list's first page `a` (20, 24 Dec): whether noteLargest needs more of the list to decide, as it looked at
 *  the first LARGEST_ROWS before paging. Only for a plain list with more to show whose page has no recipe that fits;
 *  one that fits settles it (it would be among the first 50 too). */
export function largestNeedsMore(body: SearchBody, a: SearchAnswer): boolean {
  if (!plainList(body) || a.rows.length >= Math.min(a.matched, LARGEST_ROWS)) return false;
  return telling(a).every((r) => r.reason === 'up:max');
}

/** After a search: a plain list for one meal whose recipes are all at their largest size is remembered, with that
 *  size; one with a recipe that fits forgets it. A recipe held back by salt or saturated fat counts for neither. With
 *  `askedBy` (largestBy() when it was asked for), nothing is noted once that has changed. */
export function noteLargest(body: SearchBody, a: SearchAnswer, askedBy: string = largestBy()): void {
  const aim = body.aim;
  if (askedBy !== largestBy() || !plainList(body) || aim.by === 'none') return;
  const rows = telling(a);
  if (!rows.length) return;
  const seen = largestSeen(),
    by = aim.by,
    at = rows.every((r) => r.reason === 'up:max'),
    figs = rows.map((r) => (by === 'kcal' ? r.kcal : r.protein)).filter((x): x is number => x !== null);
  if (at && figs.length) seen[body.filters.meal] = { by, v: Math.max(...figs) };
  else if (!at) delete seen[body.filters.meal];
  else return;
  lsPut(LARGEST, JSON.stringify({ ...seen, by: largestBy() }));
}

/** The offer, if any: the meal, its aim now, the largest recipe seen, the next number of times a day and the meal's
 *  aim then. Main meals before the snack, the biggest first. */
export interface SnackOffer {
  meal: Meal;
  aim: number;
  largest: number;
  by: 'kcal' | 'protein';
  next: EatingTimes;
  after: number;
}
export function snackOffer(
  times: EatingTimes,
  aimOf: (m: Meal, t: EatingTimes) => MealAim,
  seen: Seen,
): SnackOffer | null {
  for (const meal of ['dinner', 'lunch', 'breakfast', 'snack'] as const) {
    const big = seen[meal];
    if (!big) continue;
    const next: EatingTimes | null =
      meal === 'snack' ? (times === 5 ? 6 : null) : times === 3 ? 4 : times === 4 ? 5 : null;
    if (!next) continue;
    const now = aimOf(meal, times),
      then = aimOf(meal, next);
    if (now.by !== big.by || then.by !== big.by || now.value <= big.v) continue;
    return { meal, aim: now.value, largest: big.v, by: big.by, next, after: then.value };
  }
  return null;
}

const fig = (v: number, by: 'kcal' | 'protein'): string =>
  by === 'kcal' ? `${Math.round(v)} kcal` : `${Math.round(v * 10) / 10} g protein`;
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
/** The line's parts (mockup ET 2-left): "Dinner: 910 kcal." in bold, then "The largest dinner recipe is 820 kcal. At 5
 *  times a day, dinner is 780 kcal."; and the button, "Eat 5 times a day". */
export function offerWords(o: SnackOffer): { lead: string; rest: string; button: string } {
  const m = MEAL_WORDS[o.meal];
  return {
    lead: `${cap(m)}: ${fig(o.aim, o.by)}.`,
    rest: `The largest ${m} recipe is ${fig(o.largest, o.by)}. At ${o.next} times a day, ${o.meal === 'snack' ? 'each snack' : m} is ${fig(o.after, o.by)}.`,
    button: `Eat ${o.next} times a day`,
  };
}
