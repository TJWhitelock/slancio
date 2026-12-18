// Busy weeks that repeat (ranked list 18, 17 Dec, the habits research): a Busy week can be carried into the next with
// one tap, and after three Busy weeks running, Plan week asks once whether a smaller normal plan would fit better.
// Asked on Plan week only, never on Today and never as a notification. Nothing changes by itself.
import { addD, wkStart } from '../../shared/model/dates.ts';
import { storedCoach } from './coaching.ts';
import { cfg } from './docs.ts';
import { weekPlan } from './changes/plan.ts';

/** The coach store key for the three-weeks question, with the run's first Monday as its answer. */
export const BUSY_RUN_KEY = 'busy-run';
/** Busy weeks running before the question. */
export const BUSY_RUN = 3;

const busy = (ws: string): boolean => cfg().busy.includes(ws);

/** "Busy next week too": offered on a week planned as Busy, from this one on, while the next is a normal week (never
 *  over an Away week: planning it as Busy would take its holidays off, review). */
export const busyNextOffer = (ws: string, t: string): boolean =>
  ws >= wkStart(t) && weekPlan(ws, t) === 'busy' && weekPlan(addD(ws, 7), t) === 'normal';

/** The first Monday of the run of Busy weeks that `ws` ends, or null when `ws` and the BUSY_RUN - 1 weeks before it
 *  aren't all Busy. Only this week or later is asked about; answered for this run, it isn't asked again. */
export function busyRunAsk(ws: string, t: string): string | null {
  if (ws < wkStart(t) || storedCoach().readOnly) return null;
  for (let i = 0; i < BUSY_RUN; i++) if (!busy(addD(ws, -7 * i))) return null;
  let start = addD(ws, -7 * (BUSY_RUN - 1));
  while (busy(addD(start, -7))) start = addD(start, -7);
  return storedCoach().store.dismissed[BUSY_RUN_KEY] === start ? null : start;
}
