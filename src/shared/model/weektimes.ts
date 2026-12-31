// "Different time at weekends" (point 3, 30 Dec; cardio and study 31 Dec): a time for weekdays and, when it differs,
// one for Saturdays and Sundays. The gym, planned cardio and study each keep theirs in their own place; these are the
// rules they share.

/** Saturday or Sunday (0 Sunday, 6 Saturday). */
export const weekendDay = (d: number): boolean => d === 0 || d === 6;

/** Whether "Different time at weekends" has anything to do for these days (31 Dec): a weekday AND a Saturday or Sunday
 *  among them. With only weekend days the one time already is the weekends'; with only weekdays there is no weekend. */
export const weekAndWeekend = (days: readonly number[]): boolean =>
  days.some(weekendDay) && days.some((d) => !weekendDay(d));

/** A time on weekdays and at weekends: '' for any time those days; absent where there is nothing on such a day. */
export interface WeekTimes {
  wk?: string;
  we?: string;
}

/** The times as a line says them: "18:00"; "18:00, weekends 10:00"; with one at no time, only the other ("on weekdays
 *  18:00", "at weekends 10:00"); '' with none. */
export function timesWords(t: WeekTimes): string {
  const { wk, we } = t;
  if (wk && we && wk !== we) return `${wk}, weekends ${we}`;
  if (wk) return we === '' ? `on weekdays ${wk}` : wk;
  if (we) return wk === '' ? `at weekends ${we}` : we;
  return '';
}

/** The time on a weekday: the weekend time on a Saturday or Sunday while there is one ('' any time those days), else
 *  the weekdays' ('' when there is none). */
export const timeOnDay = (wk: string | undefined, we: string | undefined, day: number): string =>
  (weekendDay(day) && we !== undefined ? we : wk) ?? '';

/** A weekend time from anywhere, made safe: '' (any time at weekends) or "HH:MM", kept only when it differs from the
 *  weekdays' (`wk`, absent for none); otherwise absent, and the weekends take the weekdays' time. */
export function cleanWeekend(we: unknown, wk: string | undefined): string | undefined {
  const t = weekendTime(we);
  return t === undefined || t === (wk ?? '') ? undefined : t;
}

/** A weekend time from anywhere, as a time only: '' (any time at weekends) or "HH:MM", else absent. For one kept where
 *  the weekdays' time isn't (the gym's lives on its blocks), so cleanWeekend's "differs" rule is met when it is saved. */
export const weekendTime = (we: unknown): string | undefined =>
  typeof we === 'string' && (we === '' || /^([01]\d|2[0-3]):[0-5]\d$/.test(we)) ? we : undefined;
