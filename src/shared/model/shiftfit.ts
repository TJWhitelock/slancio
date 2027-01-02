// Set-up audit W5 (1 Jan): nothing timed is planned inside work. A workout, a study block or a cardio session whose
// time falls in a shift (or in the sleep after a night shift) moves to the nearest free time that day, between waking
// and bedtime; with no room, it is left off that day, with a plain reason. Pure, in minutes from the day's midnight, so
// any page (Your week, Today, the cardio week) can use it unchanged: give it the day's shift and last night's.
import type { Shift } from './work.ts';

const minOf = (t: string): number => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
export const hhmm = (m: number): string => {
  const x = ((Math.round(m) % 1440) + 1440) % 1440;
  return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
};
/** Half an hour to get to and from work: nothing is placed right up against a shift. */
export const TRAVEL = 30;
/** After a night shift (one ending after midnight), the hours slept: nothing is placed in them. */
export const SLEEP_AFTER_NIGHT = 8 * 60;
/** The steps a free time is looked for in. */
const STEP = 15;
export interface Busy {
  s: number;
  e: number;
}
/** A shift's start and end in minutes, the end past 1440 when it runs past midnight. */
function spanOf(sh: Shift): Busy {
  const s = minOf(sh.s),
    e = minOf(sh.e);
  return { s, e: e > s ? e : e + 1440 };
}
/** What work keeps a day busy: its own shift with the travel either side, and last night's shift's tail with the sleep
 *  after it. */
export function workBusy(today: Shift | null, before: Shift | null): Busy[] {
  const out: Busy[] = [];
  if (today?.s && today.e) {
    const x = spanOf(today);
    out.push({ s: x.s - TRAVEL, e: x.e + TRAVEL });
  }
  if (before?.s && before.e) {
    const x = spanOf(before);
    if (x.e > 1440) out.push({ s: 0, e: x.e - 1440 + SLEEP_AFTER_NIGHT });
  }
  return out;
}
const overlaps = (a: Busy, b: Busy): boolean => a.s < b.e && b.s < a.e;
/** Why something timed isn't on a work day, said plainly. */
export const NO_ROOM = 'no time clear of work that day';
export type Fit = { k: 'kept' } | { k: 'moved'; s: string; e: string } | { k: 'off'; why: string };
/**
 * Where something planned at `s` for `mins` goes on a day with this work: kept when clear of it; else the free time
 * nearest to it (earlier on a tie) that is clear of work and of `others`, from waking to bedtime (07:00 to 23:00 on a
 * day without them); else off, with the reason.
 */
export function clearOfWork(
  s: string,
  mins: number,
  busy: readonly Busy[],
  day: { wake: number | null; bed: number | null },
  others: readonly Busy[] = [],
): Fit {
  if (!s || !busy.length) return { k: 'kept' };
  const at = minOf(s),
    len = Math.max(1, mins);
  if (!busy.some((b) => overlaps({ s: at, e: at + len }, b))) return { k: 'kept' };
  const from = day.wake ?? 7 * 60,
    to = day.bed != null && day.bed > from ? day.bed : 23 * 60;
  let best: number | null = null;
  for (let t = Math.ceil(from / STEP) * STEP; t + len <= to; t += STEP) {
    const x = { s: t, e: t + len };
    if (busy.some((b) => overlaps(x, b)) || others.some((o) => overlaps(x, o))) continue;
    if (best == null || Math.abs(t - at) < Math.abs(best - at)) best = t;
  }
  return best == null ? { k: 'off', why: NO_ROOM } : { k: 'moved', s: hhmm(best), e: hhmm(best + len) };
}

/**
 * "My days off" (set-up audit C19; walkthrough N4, N9): which of a week's days off hold its `n` workouts, spread out
 * (the first and last day off, then evenly between), so two workouts over Friday to Sunday go Friday and Sunday, not
 * Friday and Saturday. One source for Today, Your week and Your first week.
 */
export function spreadDaysOff<T>(offs: readonly T[], n: number): T[] {
  if (n <= 0) return [];
  if (n >= offs.length) return [...offs];
  if (n === 1) return offs.slice(0, 1);
  const out: T[] = [];
  for (let i = 0; i < n; i++) {
    const x = offs[Math.round((i * (offs.length - 1)) / (n - 1))];
    if (x !== undefined && !out.includes(x)) out.push(x);
  }
  return out;
}
