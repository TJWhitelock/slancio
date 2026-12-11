// Habits: whether one is done on a day, and how to describe its goal. Pure reads.
import type { Day, Habit } from '../../shared/model/types.ts';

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
