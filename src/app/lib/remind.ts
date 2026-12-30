// Reminders from the plan (16 Dec, phase 1). The phone works out the person's next 14 days, as kind and local time
// only, and sends them to the server, which sends what is due (src/worker/push.ts). Worked out here because the day's
// rules (moves, skips, days off, dated plans) live in the app:
// - 'w' "YYYY-MM-DDTHH:MM": a workout (a gym block or a cardio session) with a time, not done yet.
// - 'x' "YYYY-MM-DD": a day with something still owed (the evening reminder comes only then).
// - 'o' "YYYY-MM-DD": a day off (F5, 16 Dec): no morning or meal reminders that day. With Just the days (Plan by,
//   owner 26 Dec) every day has it, and no 'h' or 'g' goes either: the only reminder that comes is "Anything left to
//   tick" at its time (the server's 'o' stops morning and meal reminders and nothing else). The phone's own choices
//   are kept, so Days and times brings them back unchanged.
// - 'y' "YYYY-MM-DDTHH:MM": a study block with a time, not done yet (phase 3.2), the first 3 of a day at most.
// - 'g' "YYYY-MM-DD": a weigh-in day not yet weighed (phase 3.3): the morning reminder can say so.
// - 'q' and 'u' "YYYY-MM-DDTHH:MM": each night's quiet hours, from and until (phase 3.4, 16 Dec): an hour before the
//   Planner's "Go to bed" until its "Wake up" the next day, or 22:00 to 07:00 without them. No Friends notifications
//   or evening check-in then; a time the person chose (a workout, the morning, a meal) still comes.
// - 'n' "YYYY-MM-DD|b,l": the meals logged or ticked that day (audit change 3, Tom, 28 Dec), by the server's letter for
//   each (push.ts MEAL_KINDS), so no meal reminder comes for a meal already had. Never what was eaten.
// - 'h' "YYYY-MM-DD|key,key": the habits on that day's list, ticked or not (Tom, 28 Dec: a habit's reminder comes at
//   its time, no longer "if not done by"), by their random keys.
// Nothing else: no names, no meals, no weights.
import { addD, dow, today } from '../../shared/model/dates.ts';
import { areaOn, endOfDayOnly } from './areas.ts';
import { beforeStart, planOn, timeline, trackingOn } from './dated.ts';
import { readDay } from './docs.ts';
import { busyCovers, habitDue, habitOwed } from './habits.ts';
import type { Item } from './today.ts';
import type { DaySlot } from '../../shared/model/types.ts';
import { wakeBed } from './setup.ts';
import { MAX_HABITS, STUDY_PER_DAY } from '../../shared/limits.ts';

export type Entry = [at: string, k: 'w' | 'x' | 'o' | 'y' | 'g' | 'q' | 'u' | 'h' | 'n'];
/** Each meal's letter, as the server names its reminder (push.ts MEAL_KINDS), in the order of the day. */
const MEAL_LETTER: readonly [DaySlot, string][] = [
  ['breakfast', 'b'],
  ['amsnack', 'ma'],
  ['lunch', 'l'],
  ['snack', 's'],
  ['dinner', 'd'],
  ['evesnack', 'me'],
];
/** How far ahead the schedule goes (Fable's review): two weeks, so a phone left closed for days still gets them. */
export const DAYS_AHEAD = 14;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** A workout row: a gym block from the plan or added for the day, or a cardio session. */
const workout = (x: Item): boolean =>
  x.k === 'cardio' || (x.k === 'block' && x.b.kind === 'gym' && !x.skip) || (x.k === 'extra' && x.x.kind === 'gym');
/** A study block: from the plan (not moved or skipped) or added for the day. */
const studyRow = (x: Item): boolean =>
  (x.k === 'block' && x.b.kind === 'study' && !x.skip) || (x.k === 'extra' && x.x.kind === 'study');
/** Something that can be ticked, isn't yet, and is owed that day (markers and "nice to do" rows are never "left"; nor
 *  is a times-a-week habit, or a chosen-days one on another day: F1, 16 Dec, habits research). */
const open = (x: Item, d: string): boolean =>
  'done' in x &&
  !x.done &&
  !(x.k === 'block' && (x.skip || x.opt)) &&
  !(x.k === 'extra' && x.opt) &&
  !(x.k === 'habit' && notOwed(x.key, d));
const notOwed = (key: string, d: string): boolean => {
  const h = planOn(d).habits.find((x) => x.k === key);
  return !!h && !habitOwed(h, d);
};

/** Quiet hours without the Planner's times (as Friends notifications always kept). */
export const QUIET_FROM = '22:00',
  QUIET_UNTIL = '07:00';
const toMins = (t: string): number => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const atOf = (d: string, mins: number): string => {
  const day = Math.floor(mins / 1440),
    m = mins - day * 1440;
  return `${addD(d, day)}T${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
/** The night after day `d`: quiet from an hour before its bedtime (a bedtime before noon is after midnight) until
 *  waking the next day, from the Planner while it is on; otherwise 22:00 to 07:00. */
export function quietNight(d: string): { from: string; until: string; planner: boolean } {
  const fixed = { from: `${d}T${QUIET_FROM}`, until: `${addD(d, 1)}T${QUIET_UNTIL}`, planner: false },
    c = planOn(d),
    n = addD(d, 1),
    cn = planOn(n);
  if (!areaOn('planner', c) || !areaOn('planner', cn)) return fixed;
  const { bed } = wakeBed(c.schedule[dow(d)] ?? []),
    { wake } = wakeBed(cn.schedule[dow(n)] ?? []);
  if (!bed || !wake || !TIME.test(bed) || !TIME.test(wake)) return fixed;
  const from = atOf(d, toMins(bed) + (bed < '12:00' ? 1440 : 0) - 60),
    until = `${n}T${wake}`;
  return from < until ? { from, until, planner: true } : fixed;
}

/** "21:30" from "2026-11-16T21:30". */
export const hhmm = (at: string): string => at.slice(11, 16);
/** Whether a clock time ("HH:MM") falls in a night's quiet hours (ranked list 4, 17 Dec: Notification settings notes it
 *  once beside a time you choose). The night runs from its start past midnight to waking. */
export function inQuiet(t: string, q: { from: string; until: string }): boolean {
  const a = hhmm(q.from),
    b = hhmm(q.until);
  return a <= b ? t >= a && t < b : t >= a || t < b;
}
/** What the plan knows of a reminder's time, offered as a labelled choice when it is switched on and never set by
 *  itself (Tom, 28 Dec: nothing pre-filled). The evening check-in: 90 minutes before bed (half an hour before quiet
 *  hours), from the Planner's bedtime; null without one. */
export function eveningOffer(d: string = today()): string | null {
  const q = quietNight(d);
  return q.planner ? hhmm(atOf(q.from.slice(0, 10), toMins(hhmm(q.from)) - 30)) : null;
}
/** The morning one: the Planner's "Wake up" that day; null without one. */
export function morningOffer(d: string = today()): string | null {
  const c = planOn(d);
  if (!areaOn('planner', c)) return null;
  const { wake } = wakeBed(c.schedule[dow(d)] ?? []);
  return wake && TIME.test(wake) ? wake : null;
}

/** The schedule from `from` for DAYS_AHEAD days, in time order. */
export function planSchedule(from: string = today()): Entry[] {
  const out: Entry[] = [];
  // Quiet hours: the night before (from midnight at the earliest), then each night.
  for (let i = -1; i < DAYS_AHEAD; i++) {
    const q = quietNight(addD(from, i)),
      start = `${from}T00:00`;
    if (q.until <= start) continue;
    out.push([q.from < start ? start : q.from, 'q'], [q.until, 'u']);
  }
  // Just the days, as the person chose it: only the end-of-day reminder (owner, 26 Dec; re-review 5).
  const endOnly = endOfDayOnly();
  for (let i = 0; i < DAYS_AHEAD; i++) {
    const d = addD(from, i);
    // A day before the plan's start (Tom, 30 Dec): nothing is owed, so it is a day off to the server (no morning or
    // meal reminders) and nothing else; no "plan starts today" message either.
    if (beforeStart(d)) {
      out.push([d, 'o']);
      continue;
    }
    if (readDay(d).off) {
      out.push([d, 'o']);
      continue;
    }
    const items = timeline(d),
      had = readDay(d).meals ?? {},
      ate = MEAL_LETTER.filter(([slot]) => had[slot]?.done === true).map(([, l]) => l);
    if (ate.length) out.push([`${d}|${ate.join(',')}`, 'n']);
    if (items.some((x) => open(x, d))) out.push([d, 'x']);
    if (endOnly) {
      out.push([d, 'o']);
      continue;
    }
    if (items.some((x) => x.k === 'habit' && x.key === 'weigh' && !x.done)) out.push([d, 'g']);
    // Habits on the day's list by their own rule, ticked or not (Tom, 28 Dec: "at this time"): their keys only, never
    // names; each phone sends a habit's reminder at its own time only on a day it is in this list. A tick doesn't take
    // it off, nor put a habit on a day that isn't its own. None in a Busy week, where habits are optional (as before).
    const listed = (busyCovers(d) ? [] : items)
      .filter((x): x is Extract<Item, { k: 'habit' }> => x.k === 'habit' && x.key !== 'weigh' && x.key !== 'brisk')
      .filter((x) => {
        // Due by its own rule on a day with nothing ticked: what was ticked that day doesn't change the list.
        const h = planOn(d).habits.find((y) => y.k === x.key);
        return !!h && habitDue(h, d, {});
      })
      .map((x) => x.key)
      .filter((k) => /^[A-Za-z0-9_-]{1,40}$/.test(k))
      .slice(0, MAX_HABITS);
    if (listed.length) out.push([`${d}|${listed.join(',')}`, 'h']);
    for (const x of items) if (workout(x) && 'done' in x && !x.done && TIME.test(x.t)) out.push([`${d}T${x.t}`, 'w']);
    // The day's first 3 study blocks by time (ticking one doesn't bring a fourth in), only while study is tracked.
    if (trackingOn(d).study) {
      const first = items
        .filter((x) => studyRow(x) && TIME.test(x.t))
        .sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : 0))
        .slice(0, STUDY_PER_DAY);
      for (const t of new Set(first.filter((x) => 'done' in x && !x.done).map((x) => x.t)))
        out.push([`${d}T${t}`, 'y']);
    }
  }
  return out.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}
