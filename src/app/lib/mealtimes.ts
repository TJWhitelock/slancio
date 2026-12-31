// Phase L6, flexible meal times (the owner's decision, 10 Dec 15:23): meals have no clock time. They sit in the day
// where their rough window falls (snacks between meals); ticking a meal records the time it was ticked, which can be
// changed. Rough meal windows, never shown, only place untimed meals in order; the Planner checks a session only
// against a meal time the person gave (fine comb 31 Dec, M4). Meal reminders live in Notification settings (notify.ts).
//
// Pure, like planchange.ts: each change takes the plan (and a way to read days) and hands back a Done. Nothing here
// changes what a past day counts: a meal's time is only where it sits.
import { pad } from '../../shared/model/dates.ts';
import { SLOTN } from '../../shared/model/defaults.ts';
import type { Block, Cfg, DaySlot, MealLog } from '../../shared/model/types.ts';
import { cleanTime } from '../../shared/model/validate.ts';
import { type DayOf, type Done, draft, type Refused, refused } from './planchange.ts';

const toMin = (t: string): number => {
  const [h = 0, m = 0] = t.split(':').map(Number);
  return h * 60 + m;
};
const toTime = (m: number): string => {
  const x = Math.min(23 * 60 + 59, Math.max(0, Math.round(m)));
  return `${pad(Math.floor(x / 60))}:${pad(x % 60)}`;
};

/* ----- rough windows (never shown) ----- */
export type MainMeal = 'breakfast' | 'lunch' | 'dinner';
export const MAIN_MEALS: readonly MainMeal[] = ['breakfast', 'lunch', 'dinner'];
export interface MealWindow {
  s: string;
  e: string;
}
/** Where meals roughly fall when nothing says otherwise (a convention): breakfast from waking for 90 minutes, lunch
 *  12:00 to 14:00, dinner 18:00 to 20:00. */
export const DEFAULT_WINDOWS: Readonly<Record<MainMeal, MealWindow>> = {
  breakfast: { s: '07:00', e: '08:30' },
  lunch: { s: '12:00', e: '14:00' },
  dinner: { s: '18:00', e: '20:00' },
};
/** How long breakfast's window lasts from waking, in minutes. */
const BREAKFAST_LENGTH = 90;
/** The day's waking time, from its "Wake up" marker, if it has one. */
const wakeOf = (blocks: readonly Block[]): string =>
  blocks.find((b) => /^wake/i.test(b.label.trim()) && !!cleanTime(b.s))?.s ?? '';
/**
 * The rough meal windows for a day: breakfast from waking (from its blocks), lunch and dinner at their usual times.
 * Hidden: they only place meals with no time in the day's order (never the Planner's checks: givenMealTimes). The
 * caller gives the day's blocks (e.g. dated.ts blocksFor(d).base).
 */
export function mealWindows(blocks: readonly Block[]): Record<MainMeal, MealWindow> {
  const bs = wakeOf(blocks) || DEFAULT_WINDOWS.breakfast.s;
  return {
    breakfast: { s: bs, e: toTime(toMin(bs) + BREAKFAST_LENGTH) },
    lunch: { ...DEFAULT_WINDOWS.lunch },
    dinner: { ...DEFAULT_WINDOWS.dinner },
  };
}

/**
 * The meal times the person gave, the only ones the Planner checks a session against (fine comb 31 Dec, M4, Tom's
 * decision): breakfast, as eaten at waking, only when the day has a waking time of their own (its "Wake up"). Nothing
 * stores a lunch or dinner time, so neither is checked; the rough windows above are never used for it.
 */
export function givenMealTimes(blocks: readonly Block[]): Partial<Record<MainMeal, MealWindow>> {
  const up = wakeOf(blocks);
  return up ? { breakfast: { s: up, e: toTime(toMin(up) + BREAKFAST_LENGTH) } } : {};
}

/* ----- where meals sit on the timeline ----- */
/** Where a meal with no tick time sits, for ordering only (never shown): the start of its window (breakfast at
 *  waking), the snack halfway between lunch and dinner, the morning snack halfway between breakfast and lunch, the
 *  evening snack 90 minutes after dinner's window (eating times, 22 Dec). */
export function mealAnchor(slot: DaySlot, w: Record<MainMeal, MealWindow>): string {
  if (slot === 'snack') return toTime((toMin(w.lunch.e) + toMin(w.dinner.s)) / 2);
  if (slot === 'amsnack') return toTime((toMin(w.breakfast.e) + toMin(w.lunch.s)) / 2);
  if (slot === 'evesnack') return toTime(toMin(w.dinner.e) + 90);
  return w[slot].s;
}
/** A meal's place on the timeline: the time it was ticked when it has one, else its anchor. */
export const mealKey = (slot: DaySlot, log: MealLog | undefined, w: Record<MainMeal, MealWindow>): string =>
  log?.done && cleanTime(log.at) ? (log.at as string) : mealAnchor(slot, w);
/** What a meal row says about when: the time it was ticked ("Lunch · 13:05"), or the meal's name when it has no time
 *  (logged for another day). */
export function mealWhen(
  slot: DaySlot,
  log?: MealLog,
  name: string = SLOTN[slot],
): { label: string; at: string | null } {
  const at = log?.done ? cleanTime(log.at) || null : null;
  // The meal's name alone when it has no time (combined review, 14 Dec): no "· morning".
  return { label: at ? `${name} · ${at}` : name, at };
}
/**
 * A day's timed items with its meals put in place: the items in time order, and each meal after every item at or
 * before its key (so breakfast comes after waking up at the same time); meals with the same key keep the order given
 * (give them breakfast, lunch, snack, dinner). Works on any item shape.
 */
export function placeMeals<T, M>(
  timed: readonly T[],
  timeOf: (x: T) => string,
  meals: readonly M[],
  keyOf: (m: M) => string,
): (T | M)[] {
  const items = timed.map((x, i) => ({ x, t: timeOf(x), i })).sort((p, q) => p.t.localeCompare(q.t) || p.i - q.i),
    ms = meals.map((m, i) => ({ m, k: keyOf(m), i })).sort((p, q) => p.k.localeCompare(q.k) || p.i - q.i),
    out: (T | M)[] = [];
  let j = 0;
  for (const it of items) {
    while (j < ms.length && (ms[j] as { k: string }).k < it.t) out.push((ms[j++] as { m: M }).m);
    out.push(it.x);
  }
  while (j < ms.length) out.push((ms[j++] as { m: M }).m);
  return out;
}

/* ----- the time a meal was had ----- */
/** The time to record when a meal is logged: now, for today; nothing for another day (it sits at its part of the
 *  day). Pass it to logfood.ts logAte/logPortion/logRecent as `at`. */
export function tickTime(d: string, now: Date = new Date()): string | undefined {
  const day = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  return d === day ? `${pad(now.getHours())}:${pad(now.getMinutes())}` : undefined;
}
/** "When did you have it?": changes the time a logged meal was had, with Undo. Refuses a meal not logged and a time
 *  that isn't HH:MM. A time can be changed, not taken away. */
export function setMealTime(
  cfg: Cfg,
  dayOf: DayOf,
  d: string,
  slot: DaySlot,
  hhmm: string,
): Done | Refused<'not-logged' | 'bad-time'> {
  if (!dayOf(d)?.meals?.[slot]?.done) return refused('not-logged', 'Log the meal first');
  const at = cleanTime(hhmm);
  if (!at) return refused('bad-time', 'Enter a time like 12:30');
  const dr = draft(cfg, dayOf);
  (dr.day(d).meals?.[slot] as MealLog).at = at;
  return dr.done({});
}
