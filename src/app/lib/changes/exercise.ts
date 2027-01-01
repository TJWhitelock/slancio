// Phase L4 changes: choosing a gym split (a ready-made one or "Your own"), saving "Your own" split, the cardio plan,
// ticking cardio off, and whether eating and classes follow training's dates. Each applies from today (the plan's
// dated history), so days gone by keep what they had. Each returns an Outcome; the caller shows it.
import {
  type Activity,
  type CardioPlan,
  keepRoute as keepRoutePure,
  type SessionType,
  tickLog,
  untickLog,
} from '../../../shared/model/cardio.ts';
import type { Cadence } from '../../../shared/model/cadence.ts';
import { clone, today } from '../../../shared/model/dates.ts';
import {
  exerciseOf,
  chooseSplit as choose,
  clearSplit as clearSplitPure,
  type PlanChange,
  saveCardio as saveCardioPure,
  setDaysOff as setDaysOffPure,
  setGymCadence as setCadencePure,
  type SplitSpec,
} from '../../../shared/model/exerciseplan.ts';
import {
  applyGymDays,
  type GymDaysOption,
  startGoal as startGoalPure,
  stopGoal as stopGoalPure,
} from '../../../shared/model/gymdays.ts';
import { eventAnswered } from '../../../shared/model/cardiocards.ts';
import { cfg, putDay, putPlan, readDay, save } from '../docs.ts';
import type { HomeKit } from '../../../shared/model/library.ts';
import type { SplitKey } from '../../../shared/model/splits.ts';
import { compactIfDue } from './dated.ts';
import { withKept } from '../exercise.ts';
import { done, type Outcome, refuse } from './outcome.ts';

/** Stores a pure change to the plan, after compacting the history if it is due (as dated() does). */
function put(f: () => PlanChange, t: string): Outcome {
  compactIfDue(t);
  const r = f();
  if (!r.ok) return refuse(r.problem);
  // O5: a session ticked today stays as it was (exercise.ts withKept).
  putPlan(withKept(cfg(), r.cfg, t));
  return done;
}
/** No gym split from today (Your week: Weight training turned off), so no legs days are read from one. */
export const clearSplit = (t = today()): Outcome => put(() => clearSplitPure(cfg(), t), t);
/** Uses a gym split from today: its workouts go into the plan (exercises leaving keep their history). */
export const chooseSplit = (spec: SplitSpec, t = today()): Outcome => put(() => choose(cfg(), spec, t), t);
/** What there is at home, and the heaviest dumbbell (home-kit plan): the one source set-up, Settings and "Home workout
 *  today" read (not dated: it plans nothing by itself). Nothing is saved when it is as it was. */
export function setHomeKit(kit: readonly HomeKit[], dbMax: number | null = null): void {
  const s = cfg().settings,
    max = kit.includes('dumbbells') && dbMax ? dbMax : undefined;
  if (JSON.stringify(s.homeKit ?? null) === JSON.stringify(kit) && s.homeDbMax === max) return;
  s.homeKit = [...kit];
  if (max) s.homeDbMax = max;
  else delete s.homeDbMax;
  save('cfg');
}
/** The ready-made split a new kit builds again: the one in use, when it is at home. */
export function kitPlan(): SplitKey | null {
  const s = exerciseOf(cfg()).plan?.split;
  return s && s.id !== 'own' && s.place === 'home' ? s.id : null;
}
/** The gym split's easier week: every 4th (3 + 1), 5th (4 + 1, the default) or 6th week. */
export const setGymCadence = (c: Cadence, t = today()): Outcome => put(() => setCadencePure(cfg(), c, t), t);
/** The gym days from today (set-up rework C5: one place for them): the split's weekdays, in session order, and the
 *  planner's gym blocks moved to match. Nothing is stored when nothing changes. */
export function setGymDays(weekdays: readonly number[], t = today()): Outcome {
  compactIfDue(t);
  const r = applyGymDays(cfg(), weekdays, t);
  if (!r.ok) return refuse(r.problem);
  if (r.cfg !== cfg()) putPlan(withKept(cfg(), r.cfg, t));
  return done;
}
/** "My days off" on or off for the split (set-up audit C19), from today, dated with the plan. Unchanged: nothing. */
export function setDaysOff(on: boolean, t = today()): Outcome {
  const sp = exerciseOf(cfg()).plan?.split;
  if (!sp || !!sp.daysOff === on) return done;
  return put(() => setDaysOffPure(cfg(), on, t), t);
}
/** Saves the cardio plan from today, or stops it (null). */
export const saveCardio = (plan: CardioPlan | null, t = today()): Outcome =>
  put(() => saveCardioPure(cfg(), plan, t), t);
/** Race plans 6a, B3: a goal plan saved with the gym days picked for it (or none), in one dated change. It answers
 *  "You can set up an event now" too (review of H2), so stopping the plan never brings that card back. */
export const startGoal = (plan: CardioPlan, pick: GymDaysOption | null, t = today()): Outcome =>
  put(() => {
    const r = startGoalPure(cfg(), plan, pick, t);
    return r.ok && plan.goal ? { ...r, cfg: eventAnswered(r.cfg) } : r;
  }, t);
/** Review: a goal plan stopped (the cardio plan without it) and, with `back`, the split it switched from put back. */
export const stopGoal = (plan: CardioPlan, back: boolean, t = today()): Outcome =>
  put(() => stopGoalPure(cfg(), plan, back, t), t);

/** Ticks a cardio session off on a day, with its minutes, distance or when you went if given (or changes them; the
 *  time is kept when left out). Cardio is a tick, not timed in the app (owner's decision, 10 Dec 15:21). The one way
 *  a cardio tick is stored (Today, the Exercise tab and day pages all come here through actions.ts). */
export function tickCardio(
  d: string,
  s: { id: string; act: Activity; type?: SessionType },
  o: { mins?: number | null; km?: number | null; at?: string | null; work?: boolean; name?: string | null } = {},
): Outcome {
  const day = clone(readDay(d)),
    logs = tickLog(day.cardio, s, o);
  if (!logs) return refuse('That session can’t be ticked off.');
  day.cardio = logs;
  putDay(d, day);
  return done;
}
/** Cardio extras: a route kept from logging (its name and distance; the same name takes the new distance). */
export function keepRoute(name: string, km: number): void {
  const s = cfg().settings,
    next = keepRoutePure(s.routes, name, km);
  if (JSON.stringify(next) === JSON.stringify(s.routes ?? [])) return;
  if (next.length) s.routes = next;
  else delete s.routes;
  save('cfg');
}
/** Cardio extras: a saved route taken off the list. */
export function removeRoute(name: string): void {
  const s = cfg().settings,
    next = (s.routes ?? []).filter((r) => r.n !== name);
  if (next.length) s.routes = next;
  else delete s.routes;
  save('cfg');
}
/** Unticks a cardio session on a day. */
export function untickCardio(d: string, id: string): Outcome {
  const day = clone(readDay(d)),
    logs = untickLog(day.cardio, id);
  if (logs.length) day.cardio = logs;
  else delete day.cardio;
  putDay(d, Object.keys(day).length ? day : null);
  return done;
}
