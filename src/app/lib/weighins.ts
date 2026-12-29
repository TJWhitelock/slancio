// Weigh-ins and measurements on a chosen day (owner, 16 Dec, the recommended option; sleep and weight research): how
// often is asked first, every day, once a week or never, with nothing picked for the person. Once a week asks for one
// day, Saturday offered first. Body measurements come every 4 weeks on the weigh-in day, so there is one day to remember.
import { addD, diffD, dow } from '../../shared/model/dates.ts';

export type WeighFreq = 'daily' | 'weekly' | 'never' | 'custom';
/** The day offered first for a weekly weigh-in: Saturday (0 Sunday … 6 Saturday). */
export const WEIGH_FIRST_DAY = 6;
/** Days between measurements, and how late one may wait for a weigh-in day before it is asked for on any day. */
export const MEASURE_EVERY = 28;
export const MEASURE_LATE = 35;
const ALL = [0, 1, 2, 3, 4, 5, 6];
const FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** How often, from the stored days: a plan from before with other days (Mon, Wed, Fri) is "custom", kept as it is. */
export function weighFreq(days: readonly number[], on = true): WeighFreq {
  const v = [...new Set(days)];
  if (!on || !v.length) return 'never';
  if (v.length === 7) return 'daily';
  return v.length === 1 ? 'weekly' : 'custom';
}
/** The days for a choice: every day, the one day chosen (Saturday unless another is given), or none. */
export function daysFor(f: Exclude<WeighFreq, 'custom'>, day: number = WEIGH_FIRST_DAY): number[] {
  return f === 'daily' ? [...ALL] : f === 'weekly' ? [day] : [];
}
/** In words, for a settings row: "Every day", "Once a week, Saturday", "Mon, Wed, Fri" or "Never". */
export function weighText(days: readonly number[], on = true): string {
  const f = weighFreq(days, on);
  if (f === 'daily') return 'Every day';
  if (f === 'never') return 'Never';
  const v = [...new Set(days)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  return f === 'weekly' ? `Once a week, ${FULL[v[0] ?? WEIGH_FIRST_DAY]}` : v.map((d) => SHORT[d]).join(', ');
}
/**
 * Whether body measurements are due on `d`: the first set any day; after that 4 weeks on, on a weigh-in day, or on any day
 * once 5 weeks have gone (so a skipped weigh-in day never holds them back for long), or any day with no weigh-in days.
 */
export function measureDue(d: string, last: string | null, weighDays: readonly number[]): boolean {
  if (!last) return true;
  const gap = diffD(d, last);
  if (gap < MEASURE_EVERY) return false;
  return !weighDays.length || weighDays.includes(dow(d)) || gap >= MEASURE_LATE;
}
/** The next day body measurements are due, from `d` on: for "next Sat 9 Jan" on the weigh-ins page. */
export function nextMeasure(d: string, last: string | null, weighDays: readonly number[]): string {
  for (let i = 0; i < 400; i++) if (measureDue(addD(d, i), last, weighDays)) return addD(d, i);
  return d;
}
