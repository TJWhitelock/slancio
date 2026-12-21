// Stretch at the end of sessions in the app (yoga batch C, owner 19 Dec: Q9 to Q11 recommended): the size chosen (none
// until chosen: no step), the Stretch habit a session's stretch can tick (never made for anyone), a session coming up
// (holds are then 30 s at most: no held-stretch routine before a session), the week's minutes per area (planned from
// the week's sessions, never a log), and "last night" for a wind-down tick made the next morning. Pure reads.
import { addD, today } from '../../shared/model/dates.ts';
import type { Habit } from '../../shared/model/types.ts';
import {
  type AfterId,
  afterForCardio,
  afterForWorkout,
  areaWeek,
  type StretchSize,
} from '../../shared/content/stretch.ts';
import { isFrozen, planOn, trackingOn, weekStats } from './dated.ts';
import { cfg } from './docs.ts';
import { cardioWeekOf } from './exercise.ts';
import { setsIn, workoutUnderWay } from './plan.ts';
import { placeDay } from './planner.ts';

/** "Stretch at the end of sessions?": the three answers, in this order, none selected until picked. */
export const STRETCH_SIZES: readonly { v: 0 | 5 | 10; l: string }[] = [
  { v: 0, l: 'No' },
  { v: 5, l: '5 minutes' },
  { v: 10, l: '10 minutes' },
];
/** The size chosen for the stretch step, or null: No, or not answered. */
export function stretchSize(): StretchSize | null {
  const v = cfg().settings.stretchEnd;
  return v === 5 || v === 10 ? v : null;
}
/** The Stretch habit (made from the Stretch start), while it shows on Today; null when there is none. */
export function stretchHabit(): Habit | null {
  const c = cfg();
  return c.habits.find((h) => !h.t && h.routine === 'stretch' && c.settings.show[h.k] !== false) ?? null;
}
/** A gym workout's routine (null: the person's pick). */
export const afterForGym = (choice: string): AfterId | null => afterForWorkout(cfg().workouts[choice]?.items ?? []);

const minsOf = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};
/** A session coming up: a gym or cardio session today, not done, planned to start within the hour, or today's workout
 *  open with nothing logged yet. Holds are then 30 s at most (the research: long holds cost a little just before
 *  lifting or fast running). */
export function sessionSoon(now: Date = new Date()): boolean {
  const t = today(),
    g = workoutUnderWay(t);
  if (g && !setsIn(g)) return true;
  const m = now.getHours() * 60 + now.getMinutes();
  return placeDay(t).some((x) => {
    if (x.done || (x.kind !== 'gym' && x.kind !== 'cardio') || !x.s) return false;
    const until = minsOf(x.s) - m;
    return until >= 0 && until <= 60;
  });
}
/** The routines of the week's planned sessions: its workouts (as many as the week has, in the plan's order) and its
 *  cardio sessions. A session with no routine of its own (a mix, a swim, a yoga class) isn't counted. */
function weekSessions(d: string): AfterId[] {
  const c = cfg(),
    out: AfterId[] = [];
  if (trackingOn(d).train) {
    const order = c.order.filter((k) => c.workouts[k]),
      n = weekStats(d).liftTarget;
    for (let i = 0; i < n && order.length; i++) {
      const a = afterForGym(order[i % order.length] ?? '');
      if (a) out.push(a);
    }
  }
  for (const s of cardioWeekOf(d)?.sessions ?? []) {
    const a = afterForCardio(s);
    if (a && a !== 'none') out.push(a);
  }
  return out;
}
/** The week's minutes per area at the size chosen; none with No or no answer. */
export function stretchWeek(d: string): { area: string; secs: number }[] {
  const size = stretchSize();
  return size ? areaWeek(weekSessions(d), size, cfg().settings.leaveOut ?? []) : [];
}
/** Last night, for a wind-down tick made the next morning: yesterday, until midday, if the habit was in yesterday's
 *  plan and yesterday can still change; otherwise null. */
export function lastNight(k: string, now: Date = new Date()): string | null {
  if (now.getHours() >= 12) return null;
  const y = addD(today(), -1);
  return !isFrozen(y) && planOn(y).habits.some((h) => h.k === k) ? y : null;
}
