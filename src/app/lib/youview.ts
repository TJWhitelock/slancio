// The You tab's Progress (the owner's option C, 11 Dec): the last 12 weeks as one square a day, and the 12-week trends
// (a best lift, weekly study, the 7-day average weight). Pure reads of the store, through the dated readers, so a day
// gone by is always shown as it was: a plan changed today never changes it.
import { fmtWeight, unitsNow, weightAxis } from './units.ts';
import { addD, today, wkStart } from '../../shared/model/dates.ts';
import { cfg } from './docs.ts';
import { weekOnPlan, weekStats } from './dated.ts';
import { liftTrends, rolling7, weeklyTrend } from './progress.ts';
import { change } from './stats.ts';
import { fig } from './studyview.ts';

/** How many weeks the grid and the trends cover. */
export const WEEKS = 12;
/** The Monday of the first of the 12 weeks ending with the week of `t`. */
export const firstWeek = (t: string): string => addD(wkStart(t), -7 * (WEEKS - 1));

/** One day of the grid: how much of it was done, 0 (nothing) to 3 (on plan, or a day off), or null for a day before
 *  the plan began or still to come (an empty square). */
export interface HeatDay {
  d: string;
  level: 0 | 1 | 2 | 3 | null;
}
/** How dark a day's square is, from the share of its plan done (as the week strip's arc): 0.8 and more is on plan. */
export const levelOf = (f: number): 0 | 1 | 2 | 3 => (f <= 0 ? 0 : f < 0.5 ? 1 : f < 0.8 ? 2 : 3);

/** The last 12 weeks, oldest first, Monday to Sunday, with how many days were on plan out of those that count (as Week
 *  review counts them). */
export function heat(t: string = today()): { days: HeatDay[]; on: number; of: number } {
  const days: HeatDay[] = [];
  let on = 0,
    of = 0;
  for (let i = 0; i < WEEKS; i++) {
    const w = weekOnPlan(addD(firstWeek(t), 7 * i), t);
    on += w.on;
    of += w.of;
    for (const x of w.days)
      days.push({ d: x.d, level: x.state === 'before' || x.state === 'future' ? null : levelOf(x.f) });
  }
  return { days, on, of };
}
/** One trend row: what it is, a line under it, the figure now, and the points of its small line. */
export interface TrendRow {
  k: 'lift' | 'study' | 'weight';
  title: string;
  sub: string;
  value: string;
  pts: number[];
  /** The area colour of the line. */
  area: 'train' | 'study' | 'eat';
}

/** "Up 1.1 kg" as the line under a figure: "up 1.1 kg". */
const lower = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);

/**
 * The 12-week trends, each only where there is something to show. An area switched off keeps its trend (the owner's
 * rule: what was done stays shown). The lift is the one done most often in the 12 weeks (the latest first on a tie).
 */
export function trendRows(t: string = today()): TrendRow[] {
  const from = firstWeek(t),
    rows: TrendRow[] = [];
  const lifts = liftTrends(from, t, WEEKS).sort((a, b) => b.pts.length - a.pts.length);
  const lift = lifts[0];
  if (lift)
    rows.push({
      k: 'lift',
      title: lift.name,
      sub: lift.up && lift.up !== 'No change' ? `Best set, ${lift.up} in 12 weeks` : 'Best set',
      value: lift.best,
      pts: lift.pts,
      area: 'train',
    });
  // Study by week, from the plan's first week (a week before it has nothing to count).
  const start = cfg().settings.start || from,
    weeks: string[] = [];
  for (let i = 0; i < WEEKS; i++) {
    const ws = addD(from, 7 * i);
    if (addD(ws, 6) >= start) weeks.push(ws);
  }
  const mins = weeks.map((ws) => weekStats(ws).study);
  if (mins.some((m) => m > 0)) {
    // The weeks gone by on average; this week only when it is the only one.
    const past = mins.length > 1 ? mins.slice(0, -1) : mins,
      avg = past.reduce((a, b) => a + b, 0) / past.length;
    rows.push({ k: 'study', title: 'Study', sub: 'A week on average', value: fig(avg), pts: mins, area: 'study' });
  }
  const r7 = rolling7(from, t),
    now = r7[r7.length - 1]?.y;
  if (now != null) {
    const cu = unitsNow().w === 'st' ? 'lb' : unitsNow().w,
      cax = weightAxis(cu),
      ch = r7.length > 1 ? change(cax.of(r7[0]?.y ?? 0), cax.of(now), cax.unit) : null;
    rows.push({
      k: 'weight',
      title: 'Weight',
      sub: `${weeklyTrend(t) ? 'Average of your last 4 weigh-ins' : '7-day average'}${ch && ch !== 'No change' ? `, ${lower(ch)}` : ''}`,
      value: fmtWeight(now),
      pts: r7.map((p) => p.y),
      area: 'eat',
    });
  }
  return rows;
}
