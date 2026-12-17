// Today as a day plan (owner, 16 Dec, option A): the day's work as two lines, "Start work" and "Finish work". Kept out
// of the views so it can be tested on its own.
import { WORK_ID } from '../../shared/model/work.ts';
import type { Item } from './today.ts';

/** The end of the day's work, as a row of its own (option A, 16 Dec): "Finish work" at the work's end time. */
export const WORK_END = `${WORK_ID}:end`;
/** The day's work: from the work hours, or (plans from before them) a note block called "Work". */
export const isWork = (x: Item): boolean =>
  x.k === 'marker' && !x.extra && (x.b.id === WORK_ID || (x.b.kind === 'note' && /^work$/i.test(x.b.label.trim())));
/** The items with "Finish work" put in at its time: before the first row that starts after it (or last, for work
 *  that ends after midnight). Work with no end time has none. */
export function withFinishWork(items: Item[]): Item[] {
  const i = items.findIndex((x) => isWork(x) && x.k === 'marker' && !!x.b.e);
  const w = items[i];
  if (w?.k !== 'marker' || !w.b.e) return items;
  const e = w.b.e,
    // Work that ends after midnight finishes the next day: last, and says so (review).
    next = e <= w.b.s,
    end: Item = { ...w, t: e, label: next ? 'next day' : 'Finish work', b: { ...w.b, id: WORK_END, s: e, e: '' } },
    j = next ? -1 : items.findIndex((x, k) => k > i && !!x.t && x.t > e),
    out = [...items];
  out.splice(j < 0 ? out.length : j, 0, end);
  return out;
}
