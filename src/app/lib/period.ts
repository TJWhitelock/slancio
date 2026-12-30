// Period tracking, first version (owner, 15 Dec; Fable's review): the per-day marks as stored since Phase F, read
// into cycle starts, the cycle day and the last cycle's length, all from the person's own dates and only shown
// within guards, so an unlogged month never reads as "Day 143". No predictions, no advice.
import { addD, diffD } from '../../shared/model/dates.ts';
import { dayTargets } from './dated.ts';
import { allDays, cfg, readDay } from './docs.ts';

/** On only when switched on (What you track); never assumed. With a day: as the switch was that day (dated, and
 *  frozen in the ledger once the day is compacted, so a later change never redraws the past). */
export const periodOn = (d?: string): boolean => (d ? dayTargets(d).showPeriod : cfg().settings.show.period === true);
/** Offered when Sex is Female, and to anyone who has it on, so it can be switched off again. */
export const periodOffered = (): boolean => cfg().settings.sex === 'female' || periodOn();

/** A marked day with none in the 10 days before starts a period: a spot a few days later is the same one. */
const GAP = 10;
/** Past this, the cycle day isn't shown: more likely unlogged, pregnant, or on contraception than a real cycle. */
const MAX_DAY = 60;

const marked = (to: string): string[] => allDays().filter((d) => d <= to && readDay(d).period === true);
/** The days periods started, oldest first, up to `to`. */
export function cycleStarts(to: string): string[] {
  const days = marked(to),
    set = new Set(days);
  return days.filter((d) => {
    for (let i = 1; i <= GAP; i++) if (set.has(addD(d, -i))) return false;
    return true;
  });
}
/** Today's cycle day (null past 60), the last start, and the days between the last two starts (null with one). */
export function cycleNow(t: string): { day: number | null; start: string; length: number | null } | null {
  const s = cycleStarts(t),
    start = s[s.length - 1],
    prev = s[s.length - 2];
  if (!start) return null;
  const day = diffD(t, start) + 1;
  return { day: day <= MAX_DAY ? day : null, start, length: prev ? diffD(start, prev) : null };
}

/** The 7-day average weight ending on `d`, if there is a weigh-in within two days of it. */
function weekAvg(d: string, after = 0): number | null {
  const near = Array.from({ length: 3 + after }, (_, i) => addD(d, i - 2)).some((x) => readDay(x).w);
  if (!near) return null;
  const ws = Array.from({ length: 7 }, (_, i) => readDay(addD(d, -i)).w).filter((w): w is number => !!w);
  return ws.length ? Math.round((ws.reduce((a, b) => a + b, 0) / ws.length) * 10) / 10 : null;
}
/** Last cycle's 7-day average weight on today's cycle day, compared like with like (the evidence's advice). Null
 *  unless last cycle ran 21–35 days and both days had a weigh-in within two days. */
export function lastCycleWeight(t: string): { was: number; day: number } | null {
  const c = cycleNow(t),
    s = cycleStarts(t),
    prev = s[s.length - 2];
  if (!c?.day || !c.length || !prev || c.length < 21 || c.length > 35 || c.day > c.length) return null;
  if (weekAvg(t) === null) return null;
  const was = weekAvg(addD(prev, c.day - 1), 2);
  return was === null ? null : { was, day: c.day };
}
