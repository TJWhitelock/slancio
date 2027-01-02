// Aims per meal (food rework PR 1, owner 22 Dec 2026): what the Nutrition tab shows for a meal in place of an idea.
// A meal's aim is the day's targets (dated: dayTargets) split by that day's eating times (dated: eats.ts; 25 : 30 :
// 35 : 10, 25 : 30 : 35 eating 3 times a day, 20 : 25 : 30 and the snacks sharing 25% at 5 or 6), kcal and protein
// only, and only with the targets shown (macros, or Just show my targets; ticking meals shows no macros). Each snack's aim is its share (Q2). Nothing is
// stored.
import { kindOf, slotsFor } from '../../shared/model/defaults.ts';
import type { DaySlot } from '../../shared/model/types.ts';
import { MAIN_SPLIT_MORE, MEAL_SPLIT, type MealAims, mealAims, SNACKS } from '../../shared/recipes/rules.ts';
import { dayTargets } from './dated.ts';
import { eatsOn } from './eats.ts';
import { showsTargets } from './foodlog.ts';

/** A meal's aims on day `d`, or null (Tick meals, a meal not eaten that day, or no targets). */
export function aimsOn(d: string, slot: DaySlot): MealAims | null {
  const t = dayTargets(d),
    times = eatsOn(d);
  if (!showsTargets(t.track)) return null;
  // A snack logged before switching down has no share that day: no aim.
  if (slot === 'amsnack' && times < 5) return null;
  if (slot === 'evesnack' && times < 6) return null;
  return mealAims(kindOf(slot), times, { kcal: t.track.kcal ? t.kcal : null, proteinG: t.protein });
}

/** "Aim 600 kcal · 36 g protein" (either part alone when only one is in use). */
export function aimLine(a: MealAims): string {
  const parts = [
    a.kcal !== null ? `${a.kcal.toLocaleString('en-GB')} kcal` : '',
    a.protein !== null ? `${a.protein} g protein` : '',
  ];
  return `Aim ${parts.filter(Boolean).join(' · ')}`;
}

/** The one line under the meals: where the aims come from, that day, in the order the meals are listed (set-up audit
 *  M4: the snack's share sat last while the snack sat third): "split 25 : 30 : 10 : 35"; at 6, "20 : 8.3 : 25 : 8.3 :
 *  30 : 8.3". */
export function aimsFoot(d: string): string {
  const times = eatsOn(d),
    n = SNACKS[times],
    snack = times >= 5 ? Math.round(250 / n) / 10 : MEAL_SPLIT.snack,
    share = (sl: DaySlot): number => {
      const k = kindOf(sl);
      return k === 'snack' ? snack : times >= 5 ? MAIN_SPLIT_MORE[k] : MEAL_SPLIT[k];
    };
  return `Aims: your day’s targets split ${slotsFor(times).map(share).join(' : ')}.`;
}
