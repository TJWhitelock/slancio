// Meal preferences for recipes (owner, 21 Dec 2026): three plain switches, Lower saturated fat, Less salt and Moderate
// protein, and how many times a day the person likes to eat (3 or 4; 5 and 6 come later). No reason is asked and no
// condition is named anywhere: each switch only says what it does. Kept apart from the recipe rules so validate.ts
// (shared with the Worker) can check the setting without them.
//
// Stored as settings.foodPrefs, only what differs from the defaults (all off, 4 times a day); absent: the defaults.
// Not dated: the switches change which recipe size is offered and how the list is ordered, from now on. Where a switch
// changes what a day counts (Moderate protein's protein target), the change goes through the dated target setter, from
// the day it is made, so the days gone by keep what they had. An older app keeps them when it saves (carry.ts, format
// 25).
import type { EatingTimes, FoodSwitches } from '../recipes/rules.ts';

export interface FoodPrefs {
  lowerSatFat?: true;
  lessSalt?: true;
  moderateProtein?: true;
  /** Times a day: 3 (no snack; the 25:30:35 proportions spread over the day). Absent: 4. */
  times?: 3;
}
export type FoodSwitch = keyof FoodSwitches;
export const FOOD_SWITCHES: readonly FoodSwitch[] = ['lowerSatFat', 'lessSalt', 'moderateProtein'];
export const EATING_TIMES: readonly EatingTimes[] = [3, 4];

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** The stored value from anywhere: each switch on only when exactly true, times 3 only when exactly 3. Null when
 *  nothing differs from the defaults (so nothing is stored). */
export function cleanFoodPrefs(v: unknown): FoodPrefs | null {
  if (!isObj(v)) return null;
  const out: FoodPrefs = {};
  for (const k of FOOD_SWITCHES) if (v[k] === true) out[k] = true;
  if (v.times === 3) out.times = 3;
  return Object.keys(out).length ? out : null;
}
/** The three switches as the recipe rules take them. */
export function switchesOf(p: FoodPrefs | null | undefined): FoodSwitches {
  return {
    lowerSatFat: p?.lowerSatFat === true,
    lessSalt: p?.lessSalt === true,
    moderateProtein: p?.moderateProtein === true,
  };
}
/** Times a day: 3 or 4. */
export const timesOf = (p: FoodPrefs | null | undefined): EatingTimes => (p?.times === 3 ? 3 : 4);
/** The stored value with one switch, or the times, changed (null: back to all the defaults). */
export function withFoodPrefs(p: FoodPrefs | null | undefined, ch: Partial<FoodSwitches> & { times?: EatingTimes }) {
  const sw = { ...switchesOf(p), ...Object.fromEntries(Object.entries(ch).filter(([k]) => k !== 'times')) },
    times = ch.times ?? timesOf(p);
  return cleanFoodPrefs({ ...sw, times });
}

/** Moderate protein: 0.8 g per kg a day, never above 1.3 (rules.ts, in tenths). */
export const MODERATE_G_PER_KG = 0.8;
export const MODERATE_MAX_G_PER_KG = 1.3;
/** The protein target Moderate protein sets for a weight: 0.8 g per kg, to the nearest 5 g (never above 1.3 g per kg). */
export function moderateTarget(kg: number): number | null {
  if (!Number.isFinite(kg) || kg < 30 || kg > 300) return null;
  return Math.min(Math.round((kg * MODERATE_G_PER_KG) / 5) * 5, Math.floor(kg * MODERATE_MAX_G_PER_KG));
}
/** The most a protein target may be with Moderate protein on: 1.3 g per kg, in whole grams (null: no weight known). */
export function moderateMax(kg: number | null | undefined): number | null {
  if (kg == null || !Number.isFinite(kg) || kg < 30 || kg > 300) return null;
  return Math.floor(kg * MODERATE_MAX_G_PER_KG);
}
