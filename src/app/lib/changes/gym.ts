// Changes to a day's training: which session, each set's weight and reps, and finishing.
import { restSeconds } from '../../../shared/model/defaults.ts';
import type { Feel, SetLog } from '../../../shared/model/types.ts';
import { editDay, saveDay } from '../docs.ts';
import { exDone, exFor } from '../plan.ts';

/** Choose today's session: a workout key, the class, "none" for a rest day, or "" to clear the choice.
 *  Choosing the same workout again keeps the sets already logged. */
export function train(day: string, choice: string): void {
  const r = editDay(day);
  if (!choice) delete r.gym;
  else if (choice === 'none') r.gym = { choice: 'none' };
  else {
    const keep = r.gym?.choice === choice;
    const feel = keep ? r.gym?.feel : undefined;
    r.gym = {
      choice,
      done: keep ? !!r.gym?.done : false,
      sets: (keep && r.gym?.sets) || {},
      ...(feel ? { feel } : {}),
    };
  }
  saveDay(day);
}
/** How the workout felt; the same answer again clears it. */
export function setFeel(day: string, feel: Feel): void {
  const r = editDay(day);
  if (!r.gym) return;
  if (r.gym.feel === feel) delete r.gym.feel;
  else r.gym.feel = feel;
  saveDay(day);
}
/** Returns whether the session is now marked done (null if no session is chosen). */
export function toggleGymDone(day: string): boolean | null {
  const r = editDay(day);
  if (!r.gym) return null;
  r.gym.done = !r.gym.done;
  saveDay(day);
  return r.gym.done;
}
/** The list of sets for an exercise, long enough to hold set i. */
function setsFor(day: string, ex: string, i: number): SetLog[] {
  const g = editDay(day).gym;
  if (!g) return [];
  const sets = (g.sets ??= {});
  const a = (sets[ex] ??= []);
  while (a.length <= i) a.push({});
  return a;
}
/** The − and + buttons on a set's weight (k = 'w') or reps (k = 'r'). A new weight also fills the later sets
 *  that are not done yet. Reps on a set not yet done are a plan ("pr"), not a result. */
export function stepSet(day: string, ex: string, i: number, k: 'w' | 'r', dir: 1 | -1, current: number | null): void {
  const r = editDay(day);
  if (!r.gym) return;
  const e = exFor(r.gym.choice, day).find((x) => x.id === ex);
  const step = k === 'w' ? (e && e.step > 0 ? e.step : 2.5) : e?.u === 'sec' ? 5 : 1;
  const v = Math.max(0, Math.round(((current ?? 0) + step * dir) * 100) / 100);
  const a = setsFor(day, ex, i),
    s = a[i] as SetLog;
  if (k === 'w') {
    s.w = v;
    const n = e ? e.sets : a.length;
    for (let j = i + 1; j < n; j++) {
      while (a.length <= j) a.push({});
      const o = a[j] as SetLog;
      if (!((o.r ?? 0) > 0)) o.w = v;
    }
  } else if ((s.r ?? 0) > 0) s.r = Math.max(1, v);
  else s.pr = v;
  saveDay(day);
}
/** A number typed into a set's weight or reps box. */
export function typeSet(day: string, ex: string, i: number, k: 'w' | 'r', v: number | null): void {
  if (!editDay(day).gym) return;
  const s = setsFor(day, ex, i)[i] as SetLog;
  if (k === 'w') s.w = v;
  else if ((s.r ?? 0) > 0) {
    if (v && v > 0) s.r = Math.round(v);
  } else s.pr = v;
  saveDay(day);
}
export type SetToggle =
  | { ok: false; problem: string }
  /** done: the set is now done. rest: seconds to rest before the next set, or null for no rest timer. */
  | { ok: true; done: boolean; rest: number | null };
/** Marks a set done with these reps (and weight), or undone. */
export function toggleSet(day: string, ex: string, i: number, reps: number | null, weight: number | null): SetToggle {
  const r = editDay(day);
  if (!r.gym) return { ok: true, done: false, rest: null };
  const s = setsFor(day, ex, i)[i] as SetLog;
  if ((s.r ?? 0) > 0) {
    s.pr = s.r ?? null;
    s.r = 0;
    saveDay(day);
    return { ok: true, done: false, rest: null };
  }
  if (!reps || reps < 1) return { ok: false, problem: 'Enter the reps first' };
  s.r = Math.round(reps);
  if (weight != null) s.w = weight;
  delete s.pr;
  saveDay(day);
  // Rest before the next set, unless this finished the last exercise.
  const exs = exFor(r.gym.choice, day),
    e = exs.find((x) => x.id === ex),
    lastEx = exs[exs.length - 1]?.id === ex;
  return { ok: true, done: true, rest: e && !(lastEx && exDone(e, r.gym)) ? restSeconds(e) : null };
}
