// Reminders from the plan (16 Dec, phase 1). The phone works out the person's next 14 days, as kind and local time
// only, and sends them to the server, which sends what is due (src/worker/push.ts). Worked out here because the day's
// rules (moves, skips, days off, dated plans) live in the app:
// - 'w' "YYYY-MM-DDTHH:MM": a workout (a gym block or a cardio session) with a time, not done yet.
// - 'x' "YYYY-MM-DD": a day with something still owed (the evening reminder comes only then).
// - 'o' "YYYY-MM-DD": a day off (F5, 16 Dec): no morning or meal reminders that day.
// - 'y' "YYYY-MM-DDTHH:MM": a study block with a time, not done yet (phase 3.2), the first 3 of a day at most.
// - 'g' "YYYY-MM-DD": a weigh-in day not yet weighed (phase 3.3): the morning reminder can say so.
// - 'q' and 'u' "YYYY-MM-DDTHH:MM": each night's quiet hours, from and until (phase 3.4, 16 Dec): an hour before the
//   Planner's "Go to bed" until its "Wake up" the next day, or 22:00 to 07:00 without them. No Friends notifications
//   or evening check-in then; a time the person chose (a workout, the morning, a meal) still comes.
// Nothing else: no names, no meals, no weights.
import { addD, dow, today } from '../../shared/model/dates.ts';
import { areaOn } from './areas.ts';
import { planOn, timeline, trackingOn } from './dated.ts';
import { readDay } from './docs.ts';
import { habitOwed } from './habits.ts';
import type { Item } from './today.ts';
import type { Reminders } from './notify.ts';
import { wakeBed } from './setup.ts';

export type Entry = [at: string, k: 'w' | 'x' | 'o' | 'y' | 'g' | 'q' | 'u'];
/** How far ahead the schedule goes (Fable's review): two weeks, so a phone left closed for days still gets them. */
export const DAYS_AHEAD = 14;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** A workout row: a gym block from the plan or added for the day, or a cardio session. */
const workout = (x: Item): boolean =>
  x.k === 'cardio' || (x.k === 'block' && x.b.kind === 'gym' && !x.skip) || (x.k === 'extra' && x.x.kind === 'gym');
/** A study block: from the plan (not moved or skipped) or added for the day. */
const studyRow = (x: Item): boolean =>
  (x.k === 'block' && x.b.kind === 'study' && !x.skip) || (x.k === 'extra' && x.x.kind === 'study');
/** At most this many study reminders' blocks a day (the agreed study rule), unless the person asks for more. */
export const STUDY_PER_DAY = 3;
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

/** Whether a clock time falls inside a night's quiet hours (the Reminders page says so under the time). */
export function insideQuiet(t: string, q: { from: string; until: string }): boolean {
  if (!TIME.test(t)) return false;
  const d = q.from.slice(0, 10);
  return [`${d}T${t}`, `${addD(d, 1)}T${t}`].some((at) => at >= q.from && at < q.until);
}
/** "21:30" from "2026-11-16T21:30". */
export const hhmm = (at: string): string => at.slice(11, 16);
/** The evening check-in's starting time when first switched on: 90 minutes before bed (half an hour before quiet
 *  hours) with the Planner's bedtime, or 21:00. */
export function eveningStart(d: string = today(), fallback = '21:00'): string {
  const q = quietNight(d);
  return q.planner ? hhmm(atOf(q.from.slice(0, 10), toMins(hhmm(q.from)) - 30)) : fallback;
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
  for (let i = 0; i < DAYS_AHEAD; i++) {
    const d = addD(from, i);
    if (readDay(d).off) {
      out.push([d, 'o']);
      continue;
    }
    const items = timeline(d);
    if (items.some((x) => open(x, d))) out.push([d, 'x']);
    if (items.some((x) => x.k === 'habit' && x.key === 'weigh' && !x.done)) out.push([d, 'g']);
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

/** Phase 2 (16 Dec): the most reminders this phone could get on one day of the next `days`, from its switches and the
 *  plan's schedule: the morning and each meal (not on a day off, as the server sends them), the evening (only on a day
 *  with something left) and each workout. Friends notifications aren't counted: they come when people do things. */
export function busiest(r: Reminders, sched: readonly Entry[], from: string = today(), days = DAYS_AHEAD): number {
  let most = 0;
  const meals = Object.keys(r.meals).length;
  for (let i = 0; i < days; i++) {
    const d = addD(from, i),
      off = sched.some(([at, k]) => k === 'o' && at === d),
      left = sched.some(([at, k]) => k === 'x' && at === d),
      works = r.work ? sched.filter(([at, k]) => k === 'w' && at.startsWith(`${d}T`)).length : 0,
      studies =
        r.study === null
          ? 0
          : sched.filter(([at, k]) => k === 'y' && at.startsWith(`${d}T`)).length * (r.study ? 2 : 1);
    most = Math.max(most, (off ? 0 : (r.morning ? 1 : 0) + meals) + (r.evening && left ? 1 : 0) + works + studies);
  }
  return most;
}
