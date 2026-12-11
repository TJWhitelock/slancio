// Phase L4: the easier-week calendar (research §1.4 and §2.5): build for 3 weeks, then 1 easier week, and repeat, with
// no end date. The person can make it 4 + 1 or 5 + 1. Weeks run Monday to Sunday, as the app's weeks do, and are
// counted from the Monday the plan started (`from`), so a past week always reads the same. With a gym split, the cardio
// plan follows the split's start and cadence (exerciseplan.ts cardioCalendar), so the whole plan has one set of easier
// weeks; without one, the cardio plan keeps its own.
import { addD, diffD, wkStart } from './dates.ts';

/** Build weeks before each easier week. */
export type Cadence = 3 | 4 | 5;
export const CADENCES: readonly Cadence[] = [3, 4, 5];
export const DEFAULT_CADENCE: Cadence = 3;
export const isCadence = (v: unknown): v is Cadence => v === 3 || v === 4 || v === 5;

export interface BlockWeek {
  /** The week's Monday. */
  monday: string;
  /** Which block (1 for the first); 0 before the plan started. */
  block: number;
  /** The week within the block, 1 to cadence + 1; 0 before the plan started. */
  week: number;
  /** The block's last week, the easier one. */
  easier: boolean;
}
/** Where a day falls in the build-and-easier cycle counted from `from`'s week. */
export function blockWeek(from: string, d: string, cadence: Cadence = DEFAULT_CADENCE): BlockWeek {
  const monday = wkStart(d),
    first = wkStart(from),
    n = Math.floor(diffD(monday, first) / 7);
  if (n < 0) return { monday, block: 0, week: 0, easier: false };
  const len = cadence + 1;
  return { monday, block: Math.floor(n / len) + 1, week: (n % len) + 1, easier: n % len === cadence };
}
/** The Monday of the next easier week on or after a day. */
export function nextEasier(from: string, d: string, cadence: Cadence = DEFAULT_CADENCE): string {
  for (let m = wkStart(d > from ? d : from), i = 0; i < cadence + 1; i++, m = addD(m, 7))
    if (blockWeek(from, m, cadence).easier) return m;
  return wkStart(d);
}
/** Sets in an easier gym week: a third to a half fewer, the load kept (research §1.4, Bell et al. [10]); never fewer
 *  than one. 2 → 1, 3 → 2, 4 → 2, 5 → 3. */
export const easierSets = (sets: number): number => Math.max(1, Math.ceil(sets / 2));
/** Cardio volume in an easier week: about a quarter less (20 to 30%, a common approach). */
export const EASIER_VOLUME = 0.75;
