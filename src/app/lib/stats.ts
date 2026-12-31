// The numbers on the Progress screen for a time range: totals against targets, and the series for each chart.
// Pure reads of the documents; nothing here changes data. Chart x values are days since the range starts.
import { activityMins } from './activemins.ts';
import { knownExercises } from './exercises.ts';
import { addD, diffD, earlier, fmtS, wkStart } from '../../shared/model/dates.ts';
import { CLASS_ID, MAC, type MacKey } from '../../shared/model/defaults.ts';
import type { Meas } from '../../shared/model/types.ts';
import { allDays, body, readDay } from './docs.ts';
import { PROTEIN_OK, foodTotals, liftDone, weekStats } from './plan.ts';
import { firstDay, firstWeekStats, proteinDay } from './dated.ts';

export type Range = '1m' | '3m' | 'all';
export interface Pt {
  x: number;
  y: number;
}
export interface BarItem {
  l: string;
  v: number;
}
export interface Session {
  d: string;
  /** The heaviest weight lifted that day, and the most reps done at that weight. */
  top: number;
  reps: number;
}

/** Protein counts as "on target" at 90% of the target or more. */
export { PROTEIN_OK };

/** The first day of the range. "All" starts at the plan's first day (firstDay: its start, or the first day logged if
 *  logging began earlier), never that week's Monday (G3a review), or at an earlier weigh-in, so a starting weight
 *  still shows on the charts. Nothing else starts it early: not a practice paper or a period mark. */
export function rangeStart(range: Range, today: string): string {
  if (range === '1m') return addD(today, -29);
  if (range === '3m') return addD(today, -90);
  const weighed = allDays().find((d) => (readDay(d).w ?? 0) > 0),
    plan = firstDay();
  return weighed && weighed < plan ? weighed : earlier(plan, today);
}
/** The Monday of each week that overlaps the range. */
export function weeksIn(from: string, to: string): string[] {
  const weeks: string[] = [];
  for (let w = wkStart(from); w <= to; w = addD(w, 7)) weeks.push(w);
  return weeks;
}

export interface Totals {
  lifts: number;
  classes: number;
  studyMin: number;
  proteinDays: number;
  loggedDays: number;
  brisk: number;
  /** Cardio sessions logged (review of F1). */
  cardio: number;
  /** Schedule items and extras ticked. */
  ticks: number;
}
export function totals(from: string, to: string): Totals {
  const out: Totals = {
    lifts: 0,
    classes: 0,
    studyMin: 0,
    proteinDays: 0,
    loggedDays: 0,
    brisk: 0,
    cardio: 0,
    ticks: 0,
  };
  for (const d of allDays()) {
    if (d < from || d > to) continue;
    const r = readDay(d);
    if (liftDone(d)) out.lifts++;
    if (r.gym?.done && r.gym.choice === CLASS_ID) out.classes++;
    out.cardio += r.cardio?.length ?? 0;
    for (const x of Object.values(r.t ?? {})) {
      out.ticks++;
      if (x.k === 'study') out.studyMin += x.m || 0;
    }
    for (const e of r.extra ?? [])
      if (e.done) {
        out.ticks++;
        if (e.kind === 'study') out.studyMin += e.mins;
      }
    const f = foodTotals(d);
    if (f.any) {
      out.loggedDays++;
      // Against that day's own target (Phase I): raising it later never takes a past protein day away.
      if (proteinDay(d)) out.proteinDays++;
    }
    out.brisk += activityMins(r, d);
  }
  return out;
}

/** The weekly targets for just the plan days in the range: each week's target, shared out by how many of its days
 *  fall in the range. Days before the plan's first day (firstDay) are not counted, and the week it begins mid-week has
 *  the first week's figures, as the score and the other pages count them (firstWeekStats; G3a review). */
export function targets(
  from: string,
  to: string,
): { lifts: number; classes: number; studyMin: number; brisk: number; cardio: number } {
  const tStart = firstDay();
  const tg = { lifts: 0, classes: 0, studyMin: 0, brisk: 0, cardio: 0 };
  for (const w of weeksIn(from, to)) {
    const st = firstWeekStats(weekStats(w));
    // The week's days the plan covers (all seven but in its first week), and those of them in the range.
    let of = 0,
      n = 0;
    for (let i = 0; i < 7; i++) {
      const x = addD(w, i);
      if (x < tStart) continue;
      of++;
      if (x >= from && x <= to) n++;
    }
    if (!of) continue;
    tg.lifts += (st.liftTarget * n) / of;
    tg.classes += (st.classTarget * n) / of;
    tg.studyMin += (st.studyTarget * 60 * n) / of;
    tg.brisk += (st.briskTarget * n) / of;
    // Planned cardio (review of F1), as the week's score and You count it.
    tg.cardio += (st.cardioTarget * n) / of;
  }
  return {
    lifts: Math.round(tg.lifts),
    classes: Math.round(tg.classes),
    studyMin: tg.studyMin,
    brisk: Math.round(tg.brisk),
    cardio: Math.round(tg.cardio),
  };
}

/** Single weigh-ins in the range (the 7-day average line is rolling7 in progress.ts). */
export function weightSeries(from: string, to: string): { dots: Pt[] } {
  const x = (d: string): number => diffD(d, from);
  const dots = allDays()
    .filter((d) => d >= from && d <= to && readDay(d).w)
    .map((d) => ({ x: x(d), y: readDay(d).w ?? 0 }));
  return { dots };
}

/** Every measurement ever (for the first-to-latest table). The charts use sinceFirst in progress.ts. */
export function measureSeries(): { all: Meas[] } {
  return { all: body().meas };
}

/** Every exercise's sessions, oldest first, from every logged day. */
export function liftSessions(): Record<string, Session[]> {
  const sess: Record<string, Session[]> = {};
  for (const d of allDays()) {
    const g = readDay(d).gym;
    if (!g?.sets) continue;
    for (const [id, sets] of Object.entries(g.sets)) {
      const ss = sets.filter((x) => (x.r ?? 0) > 0);
      if (!ss.length) continue;
      const top = Math.max(...ss.map((x) => x.w || 0)),
        reps = Math.max(...ss.filter((x) => (x.w || 0) === top).map((x) => x.r ?? 0));
      (sess[id] ??= []).push({ d, top, reps });
    }
  }
  return sess;
}
/** Exercise names by id, across every workout. */
export function exerciseNames(): Record<string, string> {
  const names: Record<string, string> = {};
  for (const [id, x] of knownExercises()) names[id] = x.n;
  return names;
}

export const briskByWeek = (weeks: string[]): BarItem[] => weeks.map((w) => ({ l: fmtS(w), v: weekStats(w).brisk }));
/** One macro as the daily average by week. Days with no food logged are left out of the averages. */
export function macroBars(weeks: string[], mk: MacKey): BarItem[] {
  const val = (d: string): number | null => {
    const f = foodTotals(d);
    const v = f[mk];
    return f.any && v != null ? v : null;
  };
  return weeks.map((w) => {
    let sum = 0,
      n = 0;
    for (let i = 0; i < 7; i++) {
      const v = val(addD(w, i));
      if (v != null) {
        sum += v;
        n++;
      }
    }
    return { l: fmtS(w), v: n ? Math.round(sum / n) : 0 };
  });
}
export const isMacro = (k: string): k is MacKey => k in MAC;

/** A one-line answer to "is it working?": "Down 0.8 kg", "Up 1 cm" or "No change". */
export function change(a: number | undefined, b: number | undefined, unit: string, dp = 1): string | null {
  if (a == null || b == null) return null;
  const c = Math.round((b - a) * 10 ** dp) / 10 ** dp;
  return c === 0 ? 'No change' : (c < 0 ? 'Down ' : 'Up ') + Math.abs(c) + unit;
}
