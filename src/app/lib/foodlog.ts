// How food is tracked (batch E, 29 Dec; review #25): one of four, the same in set-up, on Nutrition's set-up card and in
// Settings › What you track › Food. Each maps onto the stored setting (Track.food, and settings.macroBy for macros):
// - Just show my targets: 'aims', the day's aims as text, with nothing to log;
// - Tick meals: 'meals', each meal ticked, no numbers;
// - Enter the day's totals: 'mfp' with the day's totals (macroBy left out);
// - Meal by meal: 'mfp' with macroBy 'meal'.
// Types only from elsewhere, so any module can read it.
import type { FoodTrack, Track } from '../../shared/model/types.ts';

/** The four answers, as set-up and Settings offer them. */
export type FoodPick = 'aims' | 'meals' | 'day' | 'meal';
/** Each answer's words: its name, its one line (set-up adds the full stop), and the short word for Settings' rows and
 *  the last look ("No limits · targets only · 125 g protein"). */
export const FOOD_PICKS: readonly { v: FoodPick; t: string; d: string; short: string }[] = [
  { v: 'aims', t: 'Just show my targets', d: 'Your daily aims, with nothing to log', short: 'targets only' },
  { v: 'meals', t: 'Tick meals', d: 'Tick each meal when you’ve had it', short: 'tick meals' },
  {
    v: 'day',
    t: 'Enter the day’s totals',
    d: 'Calories and protein once a day, from any tracker',
    short: 'day’s totals',
  },
  { v: 'meal', t: 'Meal by meal', d: 'Add what you eat at each meal', short: 'meal by meal' },
];
/** The answer the setting stands for (`byMeal`: settings.macroBy is 'meal'), or null with Nutrition off. */
export function pickOf(food: FoodTrack, byMeal: boolean): FoodPick | null {
  if (food === 'off') return null;
  if (food === 'mfp') return byMeal ? 'meal' : 'day';
  return food;
}
/** What an answer stores: how food is tracked, and for macros whether it is meal by meal. */
export function trackOf(p: FoodPick): { food: Exclude<FoodTrack, 'off'>; byMeal: boolean } {
  if (p === 'day' || p === 'meal') return { food: 'mfp', byMeal: p === 'meal' };
  return { food: p, byMeal: false };
}
/** An answer's short word, for Settings' rows and the last look. */
export const pickWord = (p: FoodPick): string => FOOD_PICKS.find((x) => x.v === p)?.short ?? '';
/** Food is logged: meals ticked, or macros entered (by the day or meal by meal). Not with Just show my targets or with
 *  Nutrition off: then nothing asks to log food (no meal rows, no + Food, no meal reminders, no Log it). */
export const logsFood = (t: Pick<Track, 'food'>): boolean => t.food === 'meals' || t.food === 'mfp';
/** The day's protein and calorie targets are shown: Just show my targets, or macros. Ticking meals weighs nothing. */
export const showsTargets = (t: Pick<Track, 'food'>): boolean => t.food === 'aims' || t.food === 'mfp';
