// Changes to what was eaten on a day. Every function takes the day it changes and saves it.
import { uid } from '../../../shared/model/dates.ts';
import type { MealLog, Mfp, Slot } from '../../../shared/model/types.ts';
import { cfg, editDay, save, saveDay } from '../docs.ts';
import { mealFor } from '../plan.ts';
import { done, refuse, type Outcome } from './outcome.ts';

const mealLog = (day: string, s: Slot): MealLog => {
  const m = mealFor(day, s);
  return { id: m.id, n: m.n, kcal: m.kcal, p: m.p, out: !!m.out, done: true };
};
/** Ticks or unticks the planned meal. Returns whether it is now eaten. */
export function toggleMeal(day: string, s: Slot): boolean {
  const r = editDay(day);
  r.meals ??= {};
  const now = !r.meals[s]?.done;
  if (now) r.meals[s] = mealLog(day, s);
  else delete r.meals[s];
  saveDay(day);
  return now;
}
/** Picks a different planned option. If the old one was already ticked, the new one is ticked instead. */
export function pickMeal(day: string, s: Slot, v: string): void {
  const r = editDay(day),
    cur = r.meals?.[s],
    was = !!(cur?.done && !cur.own);
  (r.pick ??= {})[s] = v;
  if (r.meals && !cur?.own) delete r.meals[s];
  if (was) (r.meals ??= {})[s] = mealLog(day, s);
  saveDay(day);
}
export interface Ate {
  n: string;
  kcal: number | null;
  p: number | null;
  c: number | null;
  f: number | null;
  fi: number | null;
  /** Also keep it as an option for this meal in the plan. */
  keep: boolean;
}
/** Something other than the plan was eaten. */
export function saveAte(day: string, s: Slot, o: Ate): Outcome {
  const n = o.n.trim();
  if (!n) return refuse('Say what you had');
  const m: MealLog = { id: 'own', n, kcal: o.kcal ?? 0, p: o.p ?? 0, done: true, own: true };
  if (o.c != null) m.c = o.c;
  if (o.f != null) m.f = o.f;
  if (o.fi != null) m.fi = o.fi;
  if (o.kcal == null && o.p == null) m.nomac = true;
  (editDay(day).meals ??= {})[s] = m;
  saveDay(day);
  if (o.keep) {
    cfg().meals[s].push({ id: uid(), n, kcal: o.kcal ?? 0, p: o.p ?? 0 });
    save('cfg');
  }
  return done;
}
/** The day's totals copied from MyFitnessPal. */
export function saveMfp(day: string, m: Mfp): Outcome {
  if (m.kcal == null && m.p == null)
    return refuse(cfg().settings.track.kcal ? 'Enter at least calories or protein' : 'Enter the protein');
  editDay(day).mfp = m;
  saveDay(day);
  return done;
}
export function clearMfp(day: string): void {
  delete editDay(day).mfp;
  saveDay(day);
}
export function addFood(day: string, n: string, kcal: number | null, p: number | null): Outcome {
  if (!n.trim() && kcal == null && p == null)
    return refuse(cfg().settings.track.kcal ? 'Enter a name, calories or protein' : 'Enter a name or the protein');
  (editDay(day).food ??= []).push({ n: n.trim() || 'Other food', kcal: kcal ?? 0, p: p ?? 0 });
  saveDay(day);
  return done;
}
export function deleteFood(day: string, i: number): void {
  editDay(day).food?.splice(i, 1);
  saveDay(day);
}
