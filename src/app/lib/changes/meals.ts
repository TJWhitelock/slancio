// Changes to what was eaten on a day. Every function takes the day it changes and saves it.
import { uid } from '../../../shared/model/dates.ts';
import { kindOf } from '../../../shared/model/defaults.ts';
import type { DaySlot, MealLog, Mfp } from '../../../shared/model/types.ts';
import { cfg, editDay, readDay, save, saveDay } from '../docs.ts';
import { foodTotals, mealFor } from '../plan.ts';
import { done, refuse, type Outcome } from './outcome.ts';

const mealLog = (day: string, s: DaySlot): MealLog => {
  const m = mealFor(day, s);
  return { id: m.id, n: m.n, kcal: m.kcal, p: m.p, out: !!m.out, done: true };
};
/** Ticks or unticks the planned meal. Returns whether it is now eaten. */
export function toggleMeal(day: string, s: DaySlot): boolean {
  const r = editDay(day);
  r.meals ??= {};
  const now = !r.meals[s]?.done;
  if (now) r.meals[s] = mealLog(day, s);
  else delete r.meals[s];
  saveDay(day);
  return now;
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
export function saveAte(day: string, s: DaySlot, o: Ate): Outcome {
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
    cfg().meals[kindOf(s)].push({ id: uid(), n, kcal: o.kcal ?? 0, p: o.p ?? 0 });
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
/** Figures added to the day's totals (Log it with the day’s totals, food rework PR 3): to the totals entered, or else to
 *  what counts now (the meals and food logged), so nothing drops out. A figure not known adds nothing; fibre is kept. */
export function addToMfp(
  day: string,
  add: { kcal: number | null; p: number | null; c: number | null; f: number | null },
): Outcome {
  const t = foodTotals(day),
    cur: Mfp = readDay(day).mfp ?? { kcal: t.kcal, p: t.p, c: t.c, f: t.f, fi: t.fi },
    sum = (a: number | null, b: number | null): number | null => (b == null ? a : Math.round(((a ?? 0) + b) * 10) / 10);
  return saveMfp(day, {
    kcal: sum(cur.kcal, add.kcal),
    p: sum(cur.p, add.p),
    c: sum(cur.c, add.c),
    f: sum(cur.f, add.f),
    fi: cur.fi,
  });
}
export function clearMfp(day: string): void {
  delete editDay(day).mfp;
  saveDay(day);
}
export function addFood(day: string, n: string, kcal: number | null, p: number | null): Outcome {
  if (!n.trim() && kcal == null && p == null)
    return refuse(
      cfg().settings.track.food !== 'mfp'
        ? 'Enter what it was'
        : cfg().settings.track.kcal
          ? 'Enter a name, calories or protein'
          : 'Enter a name or the protein',
    );
  (editDay(day).food ??= []).push({ n: n.trim() || 'Other food', kcal: kcal ?? 0, p: p ?? 0 });
  saveDay(day);
  return done;
}
export function deleteFood(day: string, i: number): void {
  editDay(day).food?.splice(i, 1);
  saveDay(day);
}
