// The weekly food summary (backlog batch 2, 23 Dec; nutrition audit 13, made minimal): on the Nutrition tab on a
// Monday, last week (Monday to Sunday) as plain figures: the days at the protein target, the average calories and the
// weight's change over two weeks. No advice, no question and no verdict. Only with macros: off with "Tick it's
// done", with Diet off and with Hide numbers. Each day is read against its own targets and tracking (dated.ts), so a
// day gone by reads the same whatever changes later.
import { addD, dow } from '../../shared/model/dates.ts';
import { dayTargets, macroRows, proteinDay, trackingOn } from './dated.ts';
import { numbersHidden } from './hidenumbers.ts';
import { foodTotals } from './plan.ts';
import { rolling7 } from './progress.ts';

export interface FoodWeek {
  /** Days at the protein target, of the days with macros, something logged and a protein target. Null: none. */
  protein: { on: number; of: number } | null;
  /** The average calories a day over the days they were counted and entered, whole. Null: none. */
  kcal: number | null;
  /** The weight's change over the two weeks to last Sunday (7-day averages), in kg to one decimal. Null: not known. */
  weight: number | null;
}

/** Last week's summary on Monday `t`, or null: not a Monday, not macros now, numbers hidden, or nothing logged
 *  all week. */
export function foodWeek(t: string): FoodWeek | null {
  // What today tracks, as dated (30 Dec: a change from a later week leaves today's card as it was).
  const tr = trackingOn(t);
  if (dow(t) !== 1 || tr.food !== 'mfp' || numbersHidden()) return null;
  const mon = addD(t, -7),
    sun = addD(t, -1);
  let logged = 0,
    on = 0,
    of = 0,
    kcalSum = 0,
    kcalDays = 0;
  for (let i = 0; i < 7; i++) {
    const d = addD(mon, i),
      dt = dayTargets(d);
    // Only a day with macros and something logged counts: a day left empty is no day at all.
    if (dt.track.food !== 'mfp' || !foodTotals(d).any) continue;
    logged++;
    if (dt.protein > 0) {
      of++;
      if (proteinDay(d)) on++;
    }
    const k = dt.track.kcal ? macroRows(d).find((r) => r.k === 'kcal')?.v : null;
    if (k != null && k > 0) {
      kcalSum += k;
      kcalDays++;
    }
  }
  if (!logged) return null;
  // The latest 7-day average in last week, against the latest one at least 14 days before it.
  let weight: number | null = null;
  if (tr.weight) {
    const from = addD(sun, -27),
      pts = rolling7(from, sun).map((p) => ({ d: addD(from, p.x), y: p.y })),
      last = pts.at(-1),
      before = last ? pts.filter((p) => p.d <= addD(last.d, -14)).at(-1) : undefined;
    if (last && before && last.d >= mon && before.d >= addD(last.d, -20))
      weight = Math.round((last.y - before.y) * 10) / 10;
  }
  const out: FoodWeek = {
    protein: of ? { on, of } : null,
    kcal: kcalDays ? Math.round(kcalSum / kcalDays) : null,
    weight,
  };
  return out.protein || out.kcal !== null || out.weight !== null ? out : null;
}
