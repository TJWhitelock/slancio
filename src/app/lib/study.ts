// Study: the month's target and hours, how far behind the month is so far, and Home's one-line summary.
// Pure reads of the store.
import { addD, dow, hrs } from '../../shared/model/dates.ts';
import { cfg, readDay } from './docs.ts';
import { blockMinutes, weekStats } from './plan.ts';

/** Study minutes done on a day: ticked study blocks (at the time recorded) and extra study marked done. */
export function studyOn(d: string): number {
  const r = readDay(d);
  let m = 0;
  for (const t of Object.values(r.t ?? {})) if (t.k === 'study') m += t.m || 0;
  for (const e of r.extra ?? []) if (e.done && e.kind === 'study') m += e.mins || 0;
  return m;
}

/** How much study each day is due, in minutes, from the plan itself: each weekday gets its own planned study time,
 *  scaled so a week adds up to the weekly target. With no study in the plan, the target is spread evenly over 7 days. */
function dueOn(d: string): number {
  const c = cfg(),
    week = c.settings.studyMin * 60;
  if (!(week > 0)) return 0;
  const planned = (w: number): number =>
    (c.schedule[w] ?? []).filter((b) => b.kind === 'study').reduce((m, b) => m + blockMinutes(b), 0);
  const perWeek = [0, 1, 2, 3, 4, 5, 6].reduce((m, w) => m + planned(w), 0);
  return perWeek > 0 ? (planned(dow(d)) * week) / perWeek : week / 7;
}

/** The month that holds `d`: minutes done, the month's target in minutes (each day's due study, less days off and days
 *  before the plan started), and how many minutes behind. "Behind" is fair: only days before `d` are due (today isn't
 *  over), and study done up to and including `d` counts. */
export function monthStudy(d: string): { done: number; target: number; behind: number; from: string; to: string } {
  const s = cfg().settings,
    from = `${d.slice(0, 7)}-01`;
  let to = from;
  while (addD(to, 1).slice(0, 7) === from.slice(0, 7)) to = addD(to, 1);
  let done = 0,
    doneSoFar = 0,
    target = 0,
    due = 0;
  for (let x = from; x <= to; x = addD(x, 1)) {
    const m = studyOn(x);
    done += m;
    if (x <= d) doneSoFar += m;
    if ((s.start && x < s.start) || readDay(x).off) continue;
    const share = dueOn(x);
    target += share;
    if (x < d) due += share;
  }
  return { done, target: Math.round(target), behind: Math.max(0, Math.round(due - doneSoFar)), from, to };
}

/** "Study: 1.5 of 7 h this week, 12 of 31 h this month", or null with no study target. */
export function studyLine(d: string): string | null {
  if (!cfg().settings.track.study || !(cfg().settings.studyMin > 0)) return null;
  const w = weekStats(d),
    m = monthStudy(d);
  return `Study: ${hrs(w.study)} of ${w.studyTarget} h this week, ${hrs(m.done)} of ${hrs(m.target)} h this month`;
}
