// Set-up rework C5 (19 Dec): one place for gym days. The gym split's weekdays (exercise.ts SplitChoice.weekdays, in
// session order) are the gym days; the planner's gym blocks in the weekly schedule follow them. Every change to the
// days comes through applyGymDays, so the legs rules, the cardio week and Today read the same days. Pure: the app
// stores the result (app/lib/changes/exercise.ts setGymDays).
import { clone, mins, uid } from './dates.ts';
import { exerciseOf, EXERCISE_READ_ONLY, type PlanChange } from './exerciseplan.ts';
import { planVersion } from './exercise.ts';
import { withHistory } from './history.ts';
import type { Block, Cfg } from './types.ts';

/** Monday first, as the week is shown. */
export const MON_FIRST = [1, 2, 3, 4, 5, 6, 0] as const;
const monPos = (d: number): number => (d + 6) % 7;
const weekend = (d: number): boolean => d === 0 || d === 6;

/**
 * Days picked (in any order) put in session order: the cyclic order the days already had, so a layout that starts on
 * Wednesday still does after a day is changed. The days are taken Monday first and turned to start on the first of
 * the old days still picked; with none of them, Monday first.
 */
export function inSessionOrder(days: readonly number[], was: readonly number[]): number[] {
  const sorted = [...new Set(days)].sort((a, b) => monPos(a) - monPos(b)),
    start = was.find((d) => sorted.includes(d));
  if (start == null) return sorted;
  const i = sorted.indexOf(start);
  return [...sorted.slice(i), ...sorted.slice(0, i)];
}

/** The session the first week starts on (C5): the one whose weekday is `day` or the next to come. With more days than
 *  sessions (Full body 3), the first week takes them in turn, so position i is session i % sessions. */
export function firstSession(weekdays: readonly number[], sessions: number, day: number): number {
  if (!weekdays.length || sessions < 1) return 0;
  for (let k = 0; k < 7; k++) {
    const i = weekdays.indexOf((day + k) % 7);
    if (i >= 0) return i % sessions;
  }
  return 0;
}

/** A workout's name in one short word, for the gym-day chips: Push, Pull, Legs, Full, Upper, Lower. */
export function shortWord(name: string): string {
  return name.trim().split(/\s+/)[0] ?? '';
}

/** Your week's session length from the split (C5): the average session, rounded up to 45, 60, 75 or 90 minutes. */
export function lengthChoice(sessionMins: readonly number[]): 45 | 60 | 75 | 90 | null {
  const xs = sessionMins.filter((m) => Number.isFinite(m) && m > 0);
  if (!xs.length) return null;
  const avg = xs.reduce((a, b) => a + b, 0) / xs.length;
  return avg <= 45 ? 45 : avg <= 60 ? 60 : avg <= 75 ? 75 : 90;
}

const isWake = (b: Block): boolean => b.kind === 'note' && !b.e && b.label === 'Wake up';
const isBed = (b: Block): boolean => b.kind === 'note' && !b.e && b.label === 'Go to bed';
const addMins = (t: string, m: number): string => {
  const [h = 0, mm = 0] = t.split(':').map(Number);
  const total = Math.min(23 * 60 + 59, h * 60 + mm + m);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};
/** A block put into a day in time order: after waking, before bedtime. */
function insertTimed(day: Block[], b: Block): Block[] {
  const i = day.findIndex((x) => !isWake(x) && (isBed(x) || (!!x.s && x.s > b.s)));
  return i < 0 ? [...day, b] : [...day.slice(0, i), b, ...day.slice(i)];
}

/**
 * The weekly schedule with its gym blocks on `days` (C5): blocks on days no longer gym days move to the new ones
 * (the dropped days first, Monday first), keeping their id, time and length; a new day with none to take gets one at
 * the usual gym time (weekday or weekend) for the usual length; gym blocks left over go. A schedule with no gym block
 * at all (Your week not set up) is left as it is. Nothing but gym blocks changes.
 */
export function gymSchedule(
  schedule: Record<number, Block[]>,
  days: readonly number[],
  was: readonly number[],
  newId: () => string = uid,
): Record<number, Block[]> {
  const has = (d: number): boolean => (schedule[d] ?? []).some((b) => b.kind === 'gym'),
    all = MON_FIRST.filter(has);
  if (!all.length) return schedule;
  const want = new Set(days),
    from = [
      ...all.filter((d) => !want.has(d) && was.includes(d)),
      ...all.filter((d) => !want.has(d) && !was.includes(d)),
    ],
    to = MON_FIRST.filter((d) => want.has(d) && !has(d));
  const usual = (we: boolean): { s: string; len: number } => {
    const pick = all.find((d) => weekend(d) === we) ?? all[0] ?? 1,
      b = (schedule[pick] ?? []).find((x) => x.kind === 'gym' && !!x.s);
    const len = b?.s && b.e && mins(b.s, b.e) > 0 ? mins(b.s, b.e) : 60;
    return { s: b?.s || (we ? '10:00' : '18:00'), len };
  };
  const out: Record<number, Block[]> = clone(schedule);
  to.forEach((d, i) => {
    const src = from[i];
    let day = (out[d] ?? []).slice();
    if (src != null) {
      const moving = (out[src] ?? []).filter((b) => b.kind === 'gym');
      out[src] = (out[src] ?? []).filter((b) => b.kind !== 'gym');
      for (const b of moving) day = insertTimed(day, b);
    } else {
      const u = usual(weekend(d));
      day = insertTimed(day, { id: newId(), s: u.s, e: addMins(u.s, u.len), label: 'Gym session', kind: 'gym' });
    }
    out[d] = day;
  });
  for (const src of from.slice(to.length)) out[src] = (out[src] ?? []).filter((b) => b.kind !== 'gym');
  return out;
}

/**
 * The gym days changed from today (C5): the split's weekdays set to `weekdays` (in session order; the workouts, and
 * so any swaps, kept, and the build-and-easier cycle carried on), and the planner's gym blocks moved to match, dated
 * through the history. The same plan back when nothing would change.
 */
export function applyGymDays(
  cfg: Cfg,
  weekdays: readonly number[],
  today: string,
  newId: () => string = uid,
): PlanChange {
  const { plan, readOnly } = exerciseOf(cfg);
  if (readOnly) return { ok: false, problem: EXERCISE_READ_ONLY };
  const s = plan?.split;
  if (!plan || !s) return { ok: false, problem: 'Choose a split first.' };
  const n = s.weekdays.length;
  if (
    weekdays.length !== n ||
    new Set(weekdays).size !== n ||
    weekdays.some((d) => !Number.isInteger(d) || d < 0 || d > 6)
  )
    return { ok: false, problem: `Pick ${n} different days.` };
  const schedule = gymSchedule(cfg.schedule, weekdays, s.weekdays, newId),
    sameDays = s.weekdays.join() === weekdays.join();
  if (sameDays && schedule === cfg.schedule) return { ok: true, cfg };
  if (sameDays && JSON.stringify(schedule) === JSON.stringify(cfg.schedule)) return { ok: true, cfg };
  const next = clone(cfg) as Cfg,
    p = clone(plan);
  if (p.split) p.split.weekdays = [...weekdays];
  p.v = planVersion(p);
  next.exercise = p;
  next.schedule = schedule === cfg.schedule ? next.schedule : clone(schedule);
  return { ok: true, cfg: withHistory(cfg, next, today) };
}
