// The date and time pickers' working parts, kept apart from the screen so they can be tested: UK wording, weeks that
// start on Monday, 24-hour times in 5-minute steps, and which dates can be picked.
import { addD, dayFull, earlier, iso, MN, pad, pd, today } from '../../shared/model/dates.ts';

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

/** Minutes to offer: every 5, plus the minute already set when it is not one of them, so it still shows as chosen. */
export function minuteChoices(v: string): number[] {
  const steps = Array.from({ length: 12 }, (_, i) => i * 5);
  const m = validTime(v) ? Number(v.slice(3)) : null;
  return m == null || steps.includes(m) ? steps : [...steps, m].sort((a, b) => a - b);
}
/** The time with a new hour, keeping the minutes (or :00 when there was no time). */
export const setHour = (v: string, h: number): string => `${pad(h)}:${validTime(v) ? v.slice(3) : '00'}`;
/** The time with new minutes, keeping the hour (or `hour`, the current hour on screen, when there was no time). */
export const setMinute = (v: string, m: number, hour: number): string =>
  `${validTime(v) ? v.slice(0, 2) : pad(hour)}:${pad(m)}`;
