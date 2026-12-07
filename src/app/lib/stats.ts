// The numbers on the Progress screen for a time range: totals against targets, and the series for each chart.
// Pure reads of the documents; nothing here changes data. Chart x values are days since the range starts.
import { addD, diffD, earlier, fmtS, wkStart } from '../../shared/model/dates.ts';
import { CLASS_ID, MAC, type MacKey } from '../../shared/model/defaults.ts';
import type { Meas } from '../../shared/model/types.ts';
import { allDays, body, cfg, readDay } from './docs.ts';
import { PROTEIN_OK, foodTotals, liftDone, planStart, weekStats, weeklyAvg } from './plan.ts';

export type Range = '1w' | '1m' | '3m' | 'all';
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

/** The first day of the range. "All" starts at the plan start, or the first logged day if logging began earlier. */
export function rangeStart(range: Range, today: string): string {
  if (range === '1w') return addD(today, -6);
  if (range === '1m') return addD(today, -29);
  if (range === '3m') return addD(today, -90);
  const first = allDays()[0];
  return first && first < planStart() ? first : earlier(planStart(), today);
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
  /** Schedule items and extras ticked. */
  ticks: number;
}
export function totals(from: string, to: string): Totals {
  const s = cfg().settings;
  const out: Totals = { lifts: 0, classes: 0, studyMin: 0, proteinDays: 0, loggedDays: 0, brisk: 0, ticks: 0 };
  for (const d of allDays()) {
    if (d < from || d > to) continue;
    const r = readDay(d);
    if (liftDone(d)) out.lifts++;
    if (r.gym?.done && r.gym.choice === CLASS_ID) out.classes++;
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
      if (s.protein > 0 && f.p >= s.protein * PROTEIN_OK) out.proteinDays++;
    }
    out.brisk += r.brisk || 0;
  }
  return out;
}

/** The weekly targets for just the plan days in the range: each week's target, shared out by how many of its days
 *  fall in the range. Days before the plan started (or before the first logged day, if earlier) are not counted. */
export function targets(from: string, to: string): { lifts: number; classes: number; studyMin: number; brisk: number } {
  const first = allDays()[0];
  const tStart = first && first < planStart() ? first : planStart();
  const tg = { lifts: 0, classes: 0, studyMin: 0, brisk: 0 };
  for (const w of weeksIn(from, to)) {
    const st = weekStats(w);
    let n = 0;
    for (let i = 0; i < 7; i++) {
      const x = addD(w, i);
      if (x >= from && x <= to && x >= tStart) n++;
    }
    tg.lifts += (st.liftTarget * n) / 7;
    tg.classes += (st.classTarget * n) / 7;
    tg.studyMin += (st.studyTarget * 60 * n) / 7;
    tg.brisk += (st.briskTarget * n) / 7;
  }
  return {
    lifts: Math.round(tg.lifts),
    classes: Math.round(tg.classes),
    studyMin: tg.studyMin,
    brisk: Math.round(tg.brisk),
  };
}

/** Single weigh-ins, and the weekly average line. */
export function weightSeries(from: string, to: string): { dots: Pt[]; weekly: Pt[] } {
  const x = (d: string): number => diffD(d, from);
  const dots = allDays()
    .filter((d) => d >= from && d <= to && readDay(d).w)
    .map((d) => ({ x: x(d), y: readDay(d).w ?? 0 }));
  const weekly = weeklyAvg(from, to).map((w) => ({ x: Math.max(0, x(w.d)), y: Math.round(w.v * 10) / 10 }));
  return { dots, weekly };
}

/** Waist and hips in the range, and every measurement ever (for the first-to-latest table). */
export function measureSeries(from: string, to: string): { all: Meas[]; inRange: Meas[]; waist: Pt[]; hips: Pt[] } {
  const all = body().meas,
    inRange = all.filter((m) => m.d >= from && m.d <= to),
    x = (d: string): number => diffD(d, from);
  return {
    all,
    inRange,
    waist: inRange.filter((m) => m.waist).map((m) => ({ x: x(m.d), y: m.waist ?? 0 })),
    hips: inRange.filter((m) => m.hips).map((m) => ({ x: x(m.d), y: m.hips ?? 0 })),
  };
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
  for (const w of Object.values(cfg().workouts)) for (const e of w.items) names[e.id] = e.n;
  return names;
}

/** Study hours per week, to one decimal place. */
export const studyByWeek = (weeks: string[]): BarItem[] =>
  weeks.map((w) => ({ l: fmtS(w), v: Math.round(weekStats(w).study / 6) / 10 }));
export const briskByWeek = (weeks: string[]): BarItem[] => weeks.map((w) => ({ l: fmtS(w), v: weekStats(w).brisk }));
/** One macro by day for a one-week range, otherwise the daily average by week. Days with no food logged are left out
 *  of the averages. */
export function macroBars(range: Range, from: string, weeks: string[], mk: MacKey): BarItem[] {
  const val = (d: string): number | null => {
    const f = foodTotals(d);
    const v = f[mk];
    return f.any && v != null ? v : null;
  };
  if (range === '1w')
    return Array.from({ length: 7 }, (_, i) => {
      const d = addD(from, i);
      return { l: fmtS(d), v: val(d) ?? 0 };
    });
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
