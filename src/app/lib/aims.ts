// Aims per meal (food rework PR 1, owner 22 Dec 2026): what the Nutrition tab shows for a meal in place of an idea.
// A meal's aim is the day's targets (dated: dayTargets) split by the eating times in use (25 : 30 : 35 : 10, or
// 25 : 30 : 35 eating 3 times a day), kcal and protein only, and only with Track macros ("Tick it's done" shows no
// macros). Nothing is stored.
import { SLOTS } from '../../shared/model/defaults.ts';
import type { Slot } from '../../shared/model/types.ts';
import { MEAL_SPLIT, type MealAims, mealAims, mealShare } from '../../shared/recipes/rules.ts';
import { dayTargets } from './dated.ts';
import { timesNow } from './foodprefs.ts';

/** A meal's aims on day `d`, or null (Tick it's done, a meal not eaten, or no targets). */
export function aimsOn(d: string, slot: Slot): MealAims | null {
  const t = dayTargets(d);
  if (t.track.food !== 'mfp') return null;
  return mealAims(slot, timesNow(), { kcal: t.track.kcal ? t.kcal : null, proteinG: t.protein });
}

/** "Aim 600 kcal · 36 g protein" (either part alone when only one is in use). */
export function aimLine(a: MealAims): string {
  const parts = [a.kcal !== null ? `${a.kcal} kcal` : '', a.protein !== null ? `${a.protein} g protein` : ''];
  return `Aim ${parts.filter(Boolean).join(' · ')}`;
}

/** The one line under the meals: where the aims come from. */
export function aimsFoot(): string {
  const times = timesNow(),
    split = SLOTS.filter((s) => mealShare(s, times)).map((s) => MEAL_SPLIT[s]);
  return `Aims: your day’s targets split ${split.join(' : ')}.`;
}
