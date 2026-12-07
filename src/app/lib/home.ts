// Home: the greeting and this month's changes. Pure reads of the store.
import { addD } from '../../shared/model/dates.ts';
import { body } from './docs.ts';
import { exerciseNames, liftSessions } from './stats.ts';
import { tracking } from './plan.ts';

export const greeting = (hour: number): string =>
  hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

/** A change with its sign: "+0.5 cm", "−1.2 cm" (a real minus sign) or "No change". */
export function signed(v: number, unit: string, dp = 1): string {
  const c = Math.round(v * 10 ** dp) / 10 ** dp;
  return c === 0 ? 'No change' : (c < 0 ? '−' : '+') + Math.abs(c) + unit;
}

/** What changed over the last four weeks: waist, hips, and the lift that went up most. Each needs two readings on
 *  different days: the last one from four to eight weeks ago (or else the first inside the four weeks), and the latest. */
export function monthChanges(t: string): { l: string; v: string }[] {
  // A starting reading older than eight weeks would turn "this month" into a much longer change, so it is not used.
  const from = addD(t, -28),
    oldest = addD(t, -56),
    out: { l: string; v: string }[] = [];
  const pick = <T extends { d: string }>(xs: T[]): [T, T] | null => {
    const before = xs.filter((x) => x.d <= from && x.d >= oldest),
      base = before[before.length - 1] ?? xs.find((x) => x.d > from),
      last = xs[xs.length - 1];
    return base && last && last.d > base.d ? [base, last] : null;
  };
  const ms = body()
    .meas.filter((m) => m.d <= t)
    .sort((a, b) => a.d.localeCompare(b.d));
  for (const [k, l] of [
    ['waist', 'Waist'],
    ['hips', 'Hips'],
  ] as const) {
    const p = pick(ms.filter((m) => m[k] != null));
    if (p) out.push({ l, v: signed((p[1][k] ?? 0) - (p[0][k] ?? 0), ' cm') });
  }
  if (!tracking().train) return out;
  const names = exerciseNames();
  let best: { l: string; v: string; g: number } | null = null;
  for (const [id, ss] of Object.entries(liftSessions())) {
    const p = pick(ss.filter((x) => x.d <= t).sort((a, b) => a.d.localeCompare(b.d)));
    if (!p) continue;
    const g = p[1].top - p[0].top;
    if (g > 0 && (!best || g > best.g)) best = { l: names[id] ?? id, v: signed(g, ' kg'), g };
  }
  if (best) out.push({ l: best.l, v: best.v });
  return out;
}
