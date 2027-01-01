// The date and time pickers' working parts, kept apart from the screen so they can be tested: UK wording, weeks that
// start on Monday, real 24-hour times, and which dates can be picked.
import { addD, dayFull, earlier, iso, MN, pd, today } from '../../shared/model/dates.ts';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

/** "7 Dec 2026": a date field's value, short enough for a field half the width of a phone. */
export function fieldDate(s: string): string {
  const d = pd(s);
  return `${d.getDate()} ${MN[d.getMonth()] ?? ''} ${d.getFullYear()}`;
}
/** "Monday 7 December 2026", what a screen reader says for a day in the calendar. */
export function spokenDate(s: string): string {
  const d = pd(s);
  return `${dayFull(d.getDay())} ${d.getDate()} ${MONTHS[d.getMonth()] ?? ''} ${d.getFullYear()}`;
}
/** "Tuesday 8 December", the day a screen is about, above its title. */
export function longDate(s: string): string {
  const d = pd(s);
  return `${dayFull(d.getDay())} ${d.getDate()} ${MONTHS[d.getMonth()] ?? ''}`;
}
/** A month's name, 1 to 12 ("March"). */
export const monthName = (m: number): string => MONTHS[m - 1] ?? '';
/** "December 2026". Month is 0 to 11. */
export const monthTitle = (y: number, m: number): string => `${MONTHS[m] ?? ''} ${y}`;

/** The month as weeks of seven, Monday first, with null for days outside it. Month is 0 to 11. */
export function monthGrid(y: number, m: number): (string | null)[][] {
  const first = iso(new Date(y, m, 1, 12)),
    lead = (pd(first).getDay() + 6) % 7,
    days = new Date(y, m + 1, 0, 12).getDate();
  const cells: (string | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: days }, (_, i) => addD(first, i)),
  ];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
}

/**
 * Which days can be picked. A plan can start up to 4 weeks back (or further, if it already does) and up to a year
 * ahead. An exam can be from today to two years ahead.
 */
export function dateLimits(kind: 'start' | 'exam', current: string): { min: string; max: string } {
  const t = today();
  if (kind === 'exam') return { min: t, max: addD(t, 730) };
  const back = addD(t, -28);
  return { min: current ? earlier(back, current) : back, max: addD(t, 365) };
}

/** A real 24-hour "HH:MM" time. */
export const validTime = (v: string): boolean => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

/** The last time set in set-up (set-up audit F10, 1 Jan): the next time field there opens on it, not on now. In memory
 *  only, for this visit. */
let lastSet = '';
export const rememberTime = (v: string): void => {
  if (validTime(v)) lastSet = v;
};
export const lastTime = (): string => lastSet;
/** Where a time field's wheels open (walkthrough N12): its own time; else, remembering, the last time set, or 07:00
 *  when none is yet, never the phone's clock; not remembering (a reminder's chip), now. */
export const timeFrom = (shown: string, recall: boolean): string =>
  shown || (recall ? lastSet || '07:00' : startTime());
/** Where the time wheels start for a time not set yet: now, to the nearest 5 minutes. */
export function startTime(now = new Date()): string {
  const t = (Math.round((now.getHours() * 60 + now.getMinutes()) / 5) * 5) % (24 * 60);
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}
