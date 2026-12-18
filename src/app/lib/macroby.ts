// Track macros, day to day (owner, 18 Dec: the recommended mockup). The person logs either the day's total (copied from
// MyFitnessPal or any tracker, or added up) or meal by meal, and can switch on any day. A day with totals entered counts
// its totals (plan.ts foodTotals); otherwise its meals count. Which way the meals card opens is this phone's last choice.
import { today } from '../../shared/model/dates.ts';
import { cfg, readDay } from './docs.ts';
import { lsGet, lsPut, MACRO_BY } from './storage.ts';
import { emit } from './events.ts';

export type MacroBy = 'day' | 'meal';
/** Whether macros are tracked (the "Track macros" choice; stored as the old MyFitnessPal value). */
export const macrosOn = (): boolean => cfg().settings.track.food === 'mfp';
/** This phone's last choice (the day's total at first, as before). */
export const macroPref = (): MacroBy => (lsGet(MACRO_BY) === 'meal' ? 'meal' : 'day');
/** How a day is logged. A day with totals entered counts them. A day gone by reads from its own record (meals logged
 *  and no totals: meal by meal), so the past never changes with the switch or between phones (review, 18 Dec); today
 *  and the days ahead follow this phone's choice. */
export function macroBy(d: string): MacroBy {
  const r = readDay(d);
  if (r.mfp) return 'day';
  if (d < today()) return Object.values(r.meals ?? {}).some((m) => m?.done) ? 'meal' : 'day';
  return macroPref();
}
export function setMacroBy(v: MacroBy): void {
  lsPut(MACRO_BY, v);
  emit();
}
