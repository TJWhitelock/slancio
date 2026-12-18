// Track macros, day to day (owner, 18 Dec: the recommended mockup). The person logs either the day's total (copied from
// MyFitnessPal or any tracker, or added up) or meal by meal, and can switch on any day. A day with totals entered counts
// its totals (plan.ts foodTotals); otherwise its meals count. Which way the meals card opens is this phone's last choice.
import { cfg, readDay } from './docs.ts';
import { lsGet, lsPut, MACRO_BY } from './storage.ts';
import { emit } from './events.ts';

export type MacroBy = 'day' | 'meal';
/** Whether macros are tracked (the "Track macros" choice; stored as the old MyFitnessPal value). */
export const macrosOn = (): boolean => cfg().settings.track.food === 'mfp';
/** How the day is logged: a day with totals entered is "day"; otherwise this phone's last choice (the day's total at
 *  first, as before). */
export function macroBy(d: string): MacroBy {
  if (readDay(d).mfp) return 'day';
  return lsGet(MACRO_BY) === 'meal' ? 'meal' : 'day';
}
export function setMacroBy(v: MacroBy): void {
  lsPut(MACRO_BY, v);
  emit();
}
