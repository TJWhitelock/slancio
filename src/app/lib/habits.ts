// Habits: whether one is done on a day, when one is due, and how to describe its goal. Pure reads.
import { addD, dow, wkStart } from '../../shared/model/dates.ts';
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
  // Thousands with a comma, as set-up and Settings write them (set-up audit M5: "Goal 8000 a day").
  h.t === 'mins'
    ? `Goal ${(h.goal ?? 1).toLocaleString('en-GB')} minutes a day`
    : h.t === 'count'
      ? `Goal ${(h.goal ?? 1).toLocaleString('en-GB')} a day`
      : '';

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
  // How often not chosen (28 Dec): shown every day, as an optional row.
  if (!w || 'open' in w) return true;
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
/** Whether planning week `ws` as Busy makes any of its habits `hs` optional (Plan week's Busy line, M3, 31 Dec): from
 *  BUSY_HABITS_FROM, a habit that counts against a day by its own rule (every day, or on chosen days). */
export const busyEasesHabits = (ws: string, hs: readonly Habit[]): boolean =>
  ws >= BUSY_HABITS_FROM && hs.some((h) => !h.when || 'days' in h.when);
/** Whether a habit not done on a day counts against it: only an every-day habit, or a chosen-days one on its days,
 *  and never in a Busy week (ranked list 18). Times-a-week habits, and chosen-days ones done on another day, only ever
 *  add (Fable's review). */
export function habitOwed(h: Habit, d: string): boolean {
  return owedByRule(h, d) && !busyCovers(d);
}
/** How often was not chosen (habits set-up, 28 Dec). */
export const isOpen = (h: Habit): boolean => !!h.when && 'open' in h.when;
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
/** The words for habitRecent: "5 of 7 days" or "2 of 3 this week". */
export function recentText(h: Habit, d: string, r = habitRecent(h, d)): string {
  return h.when && 'times' in h.when
    ? `${r.done} of ${r.of} this week`
    : `${r.done} of ${r.of} ${r.of === 1 ? 'day' : 'days'}`;
}
/** "Every day", "Mon, Wed, Fri" or "3 times a week"; nothing when how often was not chosen. */
export function whenText(h: Habit): string {
  const w = h.when;
  if (!w) return 'Every day';
  if ('open' in w) return '';
  if ('times' in w) return w.times === 1 ? 'Once a week' : `${w.times} times a week`;
  const N = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return [1, 2, 3, 4, 5, 6, 0]
    .filter((x) => w.days.includes(x))
    .map((x) => N[x])
    .join(', ');
}
