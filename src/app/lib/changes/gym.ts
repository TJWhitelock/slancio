// Changes to a day's training: which session, each set's weight and reps, and finishing.
import type { HomeKit } from '../../../shared/model/library.ts';
import { restSeconds } from '../../../shared/model/defaults.ts';
import type { Effort, Feel, SetLog } from '../../../shared/model/types.ts';
import { editDay, saveDay } from '../docs.ts';
import { exDone, exFor, homeFor } from '../plan.ts';

/** Choose today's session: a workout key, the class, "none" for a rest day, or "" to clear the choice.
 *  Choosing the same workout again keeps the sets already logged, and when it started. Phase L3: `now` ("HH:MM") is
 *  when a workout was started in the app, kept as its real start (plan = intention, log = what happened). */
export function train(day: string, choice: string, now?: string): void {
  const r = editDay(day);
  if (!choice) delete r.gym;
  else if (choice === 'none') r.gym = { choice: 'none' };
  else {
    const keep = r.gym?.choice === choice;
    const feel = keep ? r.gym?.feel : undefined,
      s = keep ? r.gym?.s : undefined,
      e = keep ? r.gym?.e : undefined,
      swap = keep ? r.gym?.swap : undefined,
      home = keep ? r.gym?.home : undefined,
      lite = keep ? r.gym?.lite : undefined,
      eff = keep ? r.gym?.eff : undefined;
    r.gym = {
      choice,
      done: keep ? !!r.gym?.done : false,
      sets: (keep && r.gym?.sets) || {},
      ...(feel ? { feel } : {}),
      ...(s ? { s } : now ? { s: now } : {}),
      ...(s && e ? { e } : {}),
      ...(swap ? { swap } : {}),
      ...(home ? { home } : {}),
      ...(lite ? { lite } : {}),
      ...(eff ? { eff } : {}),
    };
  }
  saveDay(day);
}
/** This day only (18 Dec): an exercise swapped for another (`to` null puts it back). False with no workout chosen. */
export function swapToday(day: string, from: string, to: string | null): boolean {
  const r = editDay(day);
  if (!r.gym || r.gym.choice === 'none') return false;
  const swap = { ...(r.gym.swap ?? {}) };
  if (to && to !== from) swap[from] = to;
  else delete swap[from];
  if (Object.keys(swap).length) r.gym.swap = swap;
  else delete r.gym.swap;
  saveDay(day);
  return true;
}
/** "Home workout today" on or off for the day's workout. False with no workout chosen. */
export function homeToday(day: string, on: boolean, kit?: readonly HomeKit[]): boolean {
  const r = editDay(day);
  if (!r.gym || r.gym.choice === 'none') return false;
  // The home version replaces the day's own swaps (a swapped gym lift would stay at the gym). The day keeps the kit it
  // was done with (home-kit plan section 10).
  if (on) {
    r.gym.home = true;
    delete r.gym.swap;
    if (kit) {
      r.gym.homeKit = [...kit];
      // And what it was picked for, so a later change to the answers leaves the day as it was.
      const o = homeFor(),
        as = {
          ...(o.level ? { level: o.level } : {}),
          ...(o.aim ? { aim: o.aim } : {}),
        };
      r.gym.homeAs = as; // kept even when empty (no answers yet), so answers given later don't reach this day
    }
  } else {
    delete r.gym.home;
    delete r.gym.homeKit;
    delete r.gym.homeAs;
  }
  saveDay(day);
  return true;
}
/** "Lighter today" on or off (23 Dec): half the sets at the same weights, this day only. False with no workout chosen. */
export function liteToday(day: string, on: boolean): boolean {
  const r = editDay(day);
  if (!r.gym || r.gym.choice === 'none') return false;
  if (on) r.gym.lite = true;
  else delete r.gym.lite;
  saveDay(day);
  return true;
}
/** The effort tap after an exercise's last set (23 Dec); the same answer again clears it. */
export function setEffort(day: string, ex: string, v: Effort): void {
  const r = editDay(day);
  if (!r.gym) return;
  const eff = { ...(r.gym.eff ?? {}) };
  if (eff[ex] === v) delete eff[ex];
  else eff[ex] = v;
  if (Object.keys(eff).length) r.gym.eff = eff;
  else delete r.gym.eff;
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
/** Returns whether the session is now marked done (null if no session is chosen). Phase L3: `now` ("HH:MM") is when a
 *  workout started in the app was finished, kept as its real finish; not finished after all, the finish goes. */
export function toggleGymDone(day: string, now?: string): boolean | null {
  const r = editDay(day);
  if (!r.gym) return null;
  r.gym.done = !r.gym.done;
  if (!r.gym.done) delete r.gym.e;
  else if (now && r.gym.s) r.gym.e = now;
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
/** A number typed into a set's weight or reps box. Reps on a set not yet done are a plan ("pr"), not a result.
 *  A new weight also goes into the later sets that are not done yet, so it is typed once for the exercise. */
export function typeSet(day: string, ex: string, i: number, k: 'w' | 'r', v: number | null): void {
  const g = editDay(day).gym;
  if (!g) return;
  const a = setsFor(day, ex, i),
    s = a[i] as SetLog;
  if (k === 'w') {
    const was = s.w ?? null;
    s.w = v;
    // Typed here by hand: a weight typed later into an earlier set never overwrites it. Cleared again, the set
    // follows earlier sets once more.
    if (v == null) delete s.t;
    else s.t = 1;
    // The later sets still to do follow it: those with no weight yet, or the weight this set had (filled from it
    // before). One given a weight of its own (typed, or last time's tapped in) keeps it, even if it is the same.
    const e = exFor(g.choice, day).find((x) => x.id === ex);
    if (e)
      for (let j = i + 1; j < e.sets; j++) {
        while (a.length <= j) a.push({});
        const o = a[j] as SetLog;
        if (!((o.r ?? 0) > 0) && !o.t && (o.w == null || o.w === was)) o.w = v;
      }
  } else if ((s.r ?? 0) > 0) {
    if (v && v > 0) s.r = Math.round(v);
  } else s.pr = v;
  saveDay(day);
}
/** Last time's numbers put into a set not yet done, in one tap (the "Last" column of the set table). */
export function fillSet(day: string, ex: string, i: number, w: number | null, reps: number): void {
  if (!editDay(day).gym) return;
  const s = setsFor(day, ex, i)[i] as SetLog;
  if ((s.r ?? 0) > 0) return;
  s.w = w;
  s.t = 1;
  s.pr = reps;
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
  const exs = exFor(r.gym.choice, day),
    e = exs.find((x) => x.id === ex),
    lastEx = exs[exs.length - 1]?.id === ex;
  // Carried forward: the next set, if it isn't done and has no numbers of its own yet, starts from this one.
  if (e && i + 1 < e.sets) {
    const a = setsFor(day, ex, i + 1),
      nx = a[i + 1] as SetLog;
    if (!((nx.r ?? 0) > 0)) {
      if (nx.w == null && s.w != null) nx.w = s.w;
      if (nx.pr == null) nx.pr = s.r;
    }
  }
  saveDay(day);
  // Rest before the next set, unless this finished the last exercise.
  return { ok: true, done: true, rest: e && !(lastEx && exDone(e, r.gym)) ? restSeconds(e) : null };
}
