// Track macros, day to day (owner, 18 Dec: the recommended mockup). The person logs either the day's total (copied from
// MyFitnessPal or any tracker, or added up) or meal by meal, and can switch on any day. A day with totals entered counts
// its totals (plan.ts foodTotals); otherwise it counts as it was logged that day. The choice is a dated setting
// (settings.macroBy), so a switch applies from today, the same on every phone, and a day gone by never changes.
import { dated } from './changes/dated.ts';
import { dayTargets } from './dated.ts';
import { cfg, readDay, save } from './docs.ts';

export type MacroBy = 'day' | 'meal';
/** Whether macros are tracked (the "Track macros" choice; stored as the old MyFitnessPal value). */
export const macrosOn = (): boolean => cfg().settings.track.food === 'mfp';
/** The choice as it is now (the day's total unless switched). */
export const macroPref = (): MacroBy => (cfg().settings.macroBy === 'meal' ? 'meal' : 'day');
/** How a day is logged: by its totals when entered, else as that day's plan had it (frozen in the ledger once the day
 *  is compacted). */
export function macroBy(d: string): MacroBy {
  if (readDay(d).mfp) return 'day';
  return dayTargets(d).byMeal ? 'meal' : 'day';
}
/** Switch from today on. */
export function setMacroBy(v: MacroBy): void {
  if (macroPref() === v) return;
  const s = { ...cfg().settings };
  if (v === 'meal') s.macroBy = 'meal';
  else delete s.macroBy;
  dated(() => {
    cfg().settings = s;
  });
  save('cfg');
}
/** Meals ticked, in words (18 Dec, "Tick it's done"): "2 of 4 meals", "No meals planned". */
export const mealsWords = (m: { done: number; total: number }): string =>
  m.total ? `${m.done} of ${m.total} ${m.total === 1 ? 'meal' : 'meals'}` : 'No meals planned';
