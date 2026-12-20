// Habits: whether one is done on a day, when one is due, and how to describe its goal. Pure reads.
import { addD, diffD, dow, fmtS, wkStart } from '../../shared/model/dates.ts';
import type { Day, Habit } from '../../shared/model/types.ts';
import { cfg, readDay } from './docs.ts';

/** What a tick habit offers from its menu: Yoga's or Stretch's routines, or Meditate's techniques (yoga batch B). A
 *  Meditate habit made before batch B, by its start's own name, offers them too. Counted or timed habits offer none. */
export const routineOf = (h: Habit): Habit['routine'] =>
  h.t ? undefined : (h.routine ?? (h.label.trim() === 'Meditate' ? 'meditate' : undefined));

/** A tick habit is done when ticked; a counted or timed one when the day's number reaches its goal. */
export const habitDone = (h: Habit, rec: Day): boolean =>
  h.t ? (rec.habn?.[h.k] ?? 0) >= (h.goal ?? 1) : !!rec.hab?.[h.k];

/** True if anything was logged on day `d` (its record `rec`) for one of the habits in the plan that day, done or not:
 *  a tick for a tick habit, a number for a counted or timed one. (Leftovers from removed habits, or a tick on a habit
 *  now counted, don't count.) It reads the plan in effect on the day (dated.ts). */
export { anyHabit } from './dated.ts';

/** "Goal 8 a day" or "Goal 20 minutes a day". Empty for a tick. */
export const goalText = (h: Habit): string =>
  h.t === 'mins' ? `Goal ${h.goal ?? 1} minutes a day` : h.t === 'count' ? `Goal ${h.goal ?? 1} a day` : '';

/** Times done in the week of `d` before `d` (Monday to the day before), for a times-a-week habit. */
function doneBefore(h: Habit, d: string): number {
  let n = 0;
  for (let x = wkStart(d); x < d; x = addD(x, 1)) if (habitDone(h, readDay(x))) n++;
  return n;
}
/** Habits (15 Dec): whether a habit shows on a day. Every day (no `when`); chosen days on those days, or any day it was
 *  done; times a week until done that many times in the week (the day it was met still shows it, done). */
export function habitDue(h: Habit, d: string, rec: Day = readDay(d)): boolean {
  const w = h.when;
  if (!w) return true;
  if ('days' in w) return w.days.includes(dow(d)) || habitDone(h, rec);
  return habitDone(h, rec) || doneBefore(h, d) < w.times;
}
/** The first week a Busy week covers habits (ranked list 18, 17 Dec): weeks before it read as they did (as
 *  activemins.ts ACTIVITY_FROM). */
export const BUSY_HABITS_FROM = '2026-12-21';
/** Day `d` is in a week planned as Busy, from BUSY_HABITS_FROM: its habits are optional. A tick still counts; a day
 *  not ticked counts against nothing. */
export const busyCovers = (d: string): boolean => {
  const ws = wkStart(d);
  return ws >= BUSY_HABITS_FROM && cfg().busy.includes(ws);
};
/** A habit's own rule for a day: an every-day habit, or a chosen-days one on its days. */
const owedByRule = (h: Habit, d: string): boolean => {
  const w = h.when;
  return !w || ('days' in w && w.days.includes(dow(d)));
};
/** Whether a habit not done on a day counts against it: only an every-day habit, or a chosen-days one on its days,
 *  and never in a Busy week (ranked list 18). Times-a-week habits, and chosen-days ones done on another day, only ever
 *  add (Fable's review). */
export function habitOwed(h: Habit, d: string): boolean {
  return owedByRule(h, d) && !busyCovers(d);
}
/** A times-a-week habit's week so far, `d` included: "2 of 3". */
export function habitWeek(h: Habit, d: string): { done: number; of: number } {
  const of = h.when && 'times' in h.when ? h.when.times : 7;
  return { done: Math.min(of, doneBefore(h, d) + (habitDone(h, readDay(d)) ? 1 : 0)), of };
}
/** How a habit has gone lately: done of the days it was due in the last seven days to `d` (a times-a-week habit: its
 *  week so far, of its times). `marks` has one square per due day (or per time), oldest first, filled when done. Days
 *  not due are never counted or drawn (Fable's review). No streaks. */
export function habitRecent(
  h: Habit,
  d: string,
  /** The habit as each day had it (planOn), so days before it was added or its rule changed use that day's rule or
   *  are left out (review). Left out: the habit as it is now. */
  asOn: (x: string) => Habit | undefined = () => h,
): { done: number; of: number; marks: boolean[] } {
  const w = h.when;
  if (w && 'times' in w) {
    const wk = habitWeek(h, d);
    return { ...wk, marks: Array.from({ length: wk.of }, (_, i) => i < wk.done) };
  }
  const marks: boolean[] = [];
  for (let i = 6; i >= 0; i--) {
    const x = addD(d, -i),
      then = asOn(x);
    if (!then || !owedByRule(then, x)) continue;
    // A Busy week's day counts only when done (ranked list 18): the count can't drop for a day not ticked.
    const done = habitDone(then, readDay(x));
    if (done || !busyCovers(x)) marks.push(done);
  }
  return { done: marks.filter(Boolean).length, of: marks.length, marks };
}
/** A habit's longer history (ranked list 16, 17 Dec): the last 4 weeks to `d` and every day it was done since it began
 *  (the first day `asOn` has it, from `from`). Plain counts that can't break: no runs, no records, no gaps. `four` is left
 *  out while the habit is a week old or less (it would say what the week says), `since` while it is 4 weeks old or less.
 *  The 4 weeks are whole weeks, this one so far included, so a times-a-week habit counts at most its times in each week,
 *  of its times in each week it existed (review: never more done than "of"). Each day is judged by the habit as that day
 *  had it. */
export function habitLonger(
  h: Habit,
  d: string,
  from: string,
  asOn: (x: string) => Habit | undefined = () => h,
): { four?: { done: number; of: number }; since?: { done: number; first: string } } {
  let first = '';
  for (let x = from; x <= d; x = addD(x, 1))
    if (asOn(x)) {
      first = x;
      break;
    }
  if (!first) return {};
  const age = diffD(d, first) + 1,
    start4 = addD(wkStart(d), -21);
  let all = 0,
    done4 = 0,
    of4 = 0,
    wk = '',
    cap = 0,
    inWk = 0;
  for (let x = first; x <= d; x = addD(x, 1)) {
    const then = asOn(x);
    if (!then) continue;
    const done = habitDone(then, readDay(x));
    if (done) all++;
    if (x < start4) continue;
    const w = then.when;
    if (w && 'times' in w) {
      // A new week (or the habit's first day in it): its times are owed once.
      if (wkStart(x) !== wk) {
        wk = wkStart(x);
        cap = w.times;
        inWk = 0;
        of4 += cap;
      }
      if (done && inWk < cap) {
        inWk++;
        done4++;
      }
    } else if (owedByRule(then, x) && (done || !busyCovers(x))) {
      // A Busy week's day counts only when done (ranked list 18), as habitRecent's 7 days do.
      of4++;
      if (done) done4++;
    }
  }
  return {
    ...(age > 7 ? { four: { done: done4, of: of4 } } : {}),
    ...(age > 28 ? { since: { done: all, first } } : {}),
  };
}
/** The words for habitLonger, after recentText's: " · 19 of 28 in 4 weeks · 64 times since 2 Nov" (with the year
 *  once it is more than a year back). */
export function longerText(r: ReturnType<typeof habitLonger>, d: string): string {
  const f = r.since?.first ?? '';
  return (
    (r.four ? ` · ${r.four.done} of ${r.four.of} in 4 weeks` : '') +
    (r.since
      ? ` · ${r.since.done} ${r.since.done === 1 ? 'time' : 'times'} since ${fmtS(f)}${diffD(d, f) > 365 ? ` ${f.slice(0, 4)}` : ''}`
      : '')
  );
}
/** The words for habitRecent: "5 of 7 days" or "2 of 3 this week". */
export function recentText(h: Habit, d: string, r = habitRecent(h, d)): string {
  return h.when && 'times' in h.when
    ? `${r.done} of ${r.of} this week`
    : `${r.done} of ${r.of} ${r.of === 1 ? 'day' : 'days'}`;
}
/** "Every day", "Mon, Wed, Fri" or "3 times a week". */
export function whenText(h: Habit): string {
  const w = h.when;
  if (!w) return 'Every day';
  if ('times' in w) return w.times === 1 ? 'Once a week' : `${w.times} times a week`;
  const N = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return [1, 2, 3, 4, 5, 6, 0]
    .filter((x) => w.days.includes(x))
    .map((x) => N[x])
    .join(', ');
}
