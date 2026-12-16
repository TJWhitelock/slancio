// Reminders from the plan (16 Dec, phase 1). The phone works out the person's next 14 days, as kind and local time
// only, and sends them to the server, which sends what is due (src/worker/push.ts). Worked out here because the day's
// rules (moves, skips, days off, dated plans) live in the app:
// - 'w' "YYYY-MM-DDTHH:MM": a workout (a gym block or a cardio session) with a time, not done yet.
// - 'x' "YYYY-MM-DD": a day with something still left (the evening reminder comes only then).
// Nothing else: no names, no meals, no weights.
import { addD, today } from '../../shared/model/dates.ts';
import { timeline } from './dated.ts';
import { readDay } from './docs.ts';
import type { Item } from './today.ts';

export type Entry = [at: string, k: 'w' | 'x'];
/** How far ahead the schedule goes (Fable's review): two weeks, so a phone left closed for days still gets them. */
export const DAYS_AHEAD = 14;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** A workout row: a gym block from the plan or added for the day, or a cardio session. */
const workout = (x: Item): boolean =>
  x.k === 'cardio' || (x.k === 'block' && x.b.kind === 'gym' && !x.skip) || (x.k === 'extra' && x.x.kind === 'gym');
/** Something that can be ticked and isn't yet (markers and "nice to do" rows are never "left"). */
const open = (x: Item): boolean =>
  'done' in x && !x.done && !(x.k === 'block' && (x.skip || x.opt)) && !(x.k === 'extra' && x.opt);

/** The schedule from `from` for DAYS_AHEAD days, in time order. */
export function planSchedule(from: string = today()): Entry[] {
  const out: Entry[] = [];
  for (let i = 0; i < DAYS_AHEAD; i++) {
    const d = addD(from, i);
    if (readDay(d).off) continue;
    const items = timeline(d);
    if (items.some(open)) out.push([d, 'x']);
    for (const x of items) if (workout(x) && 'done' in x && !x.done && TIME.test(x.t)) out.push([`${d}T${x.t}`, 'w']);
  }
  return out.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}
