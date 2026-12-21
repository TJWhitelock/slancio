// The calendar file, as text. Handing a file to the phone is done by the caller.
import { addD, later } from '../../../shared/model/dates.ts';
import { cfg } from '../docs.ts';
import { buildIcs } from '../ics.ts';
import { planStart } from '../plan.ts';
import { goals } from '../coaching.ts';
import { effective } from '../goals.ts';

/** The weekly schedule as a calendar file, repeating until training's dated goal ends, or for 12 weeks from today
 *  while training is ongoing (or once the goal has ended): the old plan length no longer ends anything (r1a #5). */
export function calendarText(today: string, now: Date): string {
  const g = effective(goals(today).training, today),
    from = later(planStart(), today),
    end = g.kind === 'dated' ? g.end : '';
  return buildIcs(cfg(), from, end > from ? end : addD(from, 12 * 7), now);
}
