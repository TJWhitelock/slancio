// Meal preferences for recipes (owner, 21 Dec 2026): the three switches, as the app reads and changes them (the stored
// value: shared/model/foodprefs.ts), and the eating times the recipes size by (today's: eats.ts). Each change saves at once. Moderate protein switched
// on also sets the protein target to 0.8 g per kg of the weight known, through the dated target setter (from today, so
// a day gone by keeps its target), and while it is on a typed target is held at 1.3 g per kg (changes/plan.ts).
import {
  cleanFoodPrefs,
  type FoodPrefs,
  type FoodSwitch,
  moderateMax,
  moderateTarget,
  switchesOf,
  withFoodPrefs,
} from '../../shared/model/foodprefs.ts';
import { cleanLeaveOut, type LeaveOut } from '../../shared/model/leaveout.ts';
import { type EatingTimes, type FoodSwitches, mealAim, moderateShareDg } from '../../shared/recipes/rules.ts';
import type { Meal } from '../../shared/recipes/types.ts';
import { cfg, save } from './docs.ts';
import { weightNow } from './eat.ts';
import { eatsNow, setEats } from './eats.ts';

/** The stored preferences now (null: all the defaults). */
export const foodPrefsNow = (): FoodPrefs | null => cleanFoodPrefs(cfg().settings.foodPrefs);
export const switchesNow = (): FoodSwitches => switchesOf(foodPrefsNow());
/** Today's eating times (dated: eats.ts), which recipes are sized by. */
export const timesNow = (): EatingTimes => eatsNow();
export const moderateOn = (): boolean => switchesNow().moderateProtein;

/** The weight Moderate protein works from: the latest weekly average, else the calculator's kept answer. */
export function recipeWeight(): number | null {
  const w = weightNow() ?? cfg().settings.calc?.weight ?? null;
  return w != null && Number.isFinite(w) && w >= 30 && w <= 300 ? w : null;
}

/** The most a protein target may be now: 1.3 g per kg with Moderate protein on and a weight known, else no limit. */
export const proteinMaxNow = (): number | null => (moderateOn() ? moderateMax(recipeWeight()) : null);

/** A meal's moderate protein share in tenths of a gram (Moderate protein): 0.8 g per kg a day times the meal's share;
 *  with no weight known, the meal's share of the protein target. Null for a meal not eaten, or nothing to go on. */
export function moderateShare(meal: Meal): number | null {
  const times = timesNow(),
    kg = recipeWeight();
  if (kg !== null) return moderateShareDg(meal, times, kg);
  const aim = mealAim(meal, times, { proteinG: cfg().settings.protein });
  return aim.by === 'protein' ? Math.round(aim.value * 10) : null;
}

function store(p: FoodPrefs | null): void {
  const s = cfg().settings;
  if (p) s.foodPrefs = p;
  else delete s.foodPrefs;
  save('cfg');
}

/** Switch one on or off. Moderate protein on: the target it sets (0.8 g per kg) when a weight is known and the target
 *  differs, for the caller to set through the dated setter. */
export function setFoodSwitch(k: FoodSwitch, on: boolean): { protein: number | null } {
  const now = foodPrefsNow();
  if (switchesOf(now)[k] === on) return { protein: null };
  store(withFoodPrefs(now, { [k]: on }));
  if (k !== 'moderateProtein' || !on) return { protein: null };
  const kg = recipeWeight(),
    g = kg === null ? null : moderateTarget(kg);
  return { protein: g !== null && g !== cfg().settings.protein ? g : null };
}

/** "Also leave out" ticks now (23 Dec): none when nothing is ticked. */
export const leaveOutNow = (): LeaveOut[] => cleanLeaveOut(cfg().settings.foodLeaveOut) ?? [];
/** Ticks one on or off; saved at once, not dated (it only changes which recipes are listed). */
export function setLeaveOut(k: LeaveOut, on: boolean): void {
  const now = leaveOutNow();
  if (now.includes(k) === on) return;
  const next = cleanLeaveOut(on ? [...now, k] : now.filter((x) => x !== k)),
    s = cfg().settings;
  if (next) s.foodLeaveOut = next;
  else delete s.foodLeaveOut;
  save('cfg');
}

/** How many times a day, 3 to 6, from today (eats.ts). */
export const setEatingTimes = (t: EatingTimes): void => setEats(t);
