// Phase L5: the study plans as the app reads them, by date. Pure reads of the store.
// Each date reads the plans in effect that day (dated.ts planOn): a plan from before Phase L5 is one plan, worked out
// from its single target and exam (shared/model/studyplans.ts), so every day gone by reads as it did.
// Study logged without a plan (everything from before Phase L5) counts for its block's plan, or the day's first plan.
import { addD, diffD, dow, earlier, fmtS, later, mins, today as todayNow, wkStart } from '../../shared/model/dates.ts';
import {
  dailyMins,
  examLabel,
  FIRST_PLAN_ID,
  type StudyExam,
  type StudyPlan,
  studyPlansOf,
  weeklyMins,
} from '../../shared/model/studyplans.ts';
import type { Extra, Tick } from '../../shared/model/types.ts';
import {
  addedStudy,
  blocksFor,
  examDatesOn,
  firstWeekMins,
  freedStudy,
  pausedOn,
  planOn,
  STUDY_WALK_FROM,
  stoppedStudy,
  stopsOn,
  studyGoneAtStart,
  weekStats,
} from './dated.ts';
import { cfg, readDay } from './docs.ts';
import { ledgerBlockPlan, ledgerStudyPlans, templateOn } from './history.ts';
import { blockMinutes, busyWeek, taperWeek } from './plan.ts';
import { studiedText, type Window } from './studylog.ts';

/** The study plans in effect on a date. */
export const plansOn = (d: string): StudyPlan[] => studyPlansOf(planOn(d).settings);
/** The plans as they are now (from today on). */
export const studyPlans = (): StudyPlan[] => studyPlansOf(cfg().settings);
/** One plan as it is on a date, or undefined. */
export const studyPlanOn = (id: string, d: string): StudyPlan | undefined => plansOn(d).find((p) => p.id === id);
/** A plan's name on a date: as the day's plan had it, kept in the ledger once the day is frozen (Tom, 30 Dec: a plan
 *  removed later still names the study done for it). Undefined for a plan the day didn't have. */
export function studyPlanName(id: string, d: string): string | undefined {
  // A frozen day reads the ledger only: its plan is no longer kept (review, 30 Dec).
  const f = ledgerStudyPlans(cfg(), d);
  return f ? f.names[id] : studyPlanOn(id, d)?.name;
}

/** The ids of the plans on a day, its first plan first: kept in the ledger once the day is frozen (30 Dec), else
 *  `plans`, the day's. A day frozen before the ledger kept the study plans (no `study` part) reads none, so its study
 *  counts for the first plan's id (FIRST_PLAN_ID, p1) and History names it plain Study. That is safe only because no
 *  ledger without the study part ever matters (beta: no compatibility code): keep it so if the ledger's shape changes
 *  again. */
const idsOn = (d: string, plans: readonly StudyPlan[]): readonly string[] =>
  ledgerStudyPlans(cfg(), d)?.ids ?? plans.map((p) => p.id);
/** A study block's plan as the template of day `d` had it: kept in the ledger once the day is frozen (30 Dec). */
const blockPlan = (d: string, id: string): string | undefined =>
  (ledgerBlockPlan(cfg(), d, id) ?? templateOn(cfg(), d).find((b) => b.id === id)?.p) || undefined;
/** The plan an id names on a day, or the day's first plan when it names none of them. */
const known = (p: string | undefined, ids: readonly string[]): string =>
  p && ids.includes(p) ? p : (ids[0] ?? FIRST_PLAN_ID);
/** The plan a study tick on a day counts for: its own, its block's (as the day's plan had it), or the day's first. */
export function planOfTick(d: string, id: string, t: Tick, plans: readonly StudyPlan[] = plansOn(d)): string {
  const ids = idsOn(d, plans);
  if (t.p && ids.includes(t.p)) return t.p;
  return known(blockPlan(d, id), ids);
}
/** The plan study added to a day counts for: its own, the block it was moved from (as that day had it), or the day's
 *  first plan. */
export function planOfExtra(d: string, x: Extra, plans: readonly StudyPlan[] = plansOn(d)): string {
  const ids = idsOn(d, plans);
  if (x.p && ids.includes(x.p)) return x.p;
  return known(x.from && x.src ? blockPlan(x.from, x.src) : undefined, ids);
}
/** Study minutes done on a day, by plan. They add up to study.ts studyOn. */
export function studyByPlan(d: string): Record<string, number> {
  const r = readDay(d),
    plans = plansOn(d),
    out: Record<string, number> = {};
  const add = (p: string, m: number): void => {
    if (m) out[p] = (out[p] ?? 0) + m;
  };
  for (const [id, t] of Object.entries(r.t ?? {})) if (t.k === 'study') add(planOfTick(d, id, t, plans), t.m || 0);
  for (const x of r.extra ?? []) if (x.done && x.kind === 'study') add(planOfExtra(d, x, plans), x.mins || 0);
  return out;
}
/** Minutes a plan had done from `from` to `to`, inclusive. */
export function planDone(id: string, from: string, to: string): number {
  let n = 0;
  for (let x = from; x <= to; x = addD(x, 1)) n += studyByPlan(x)[id] ?? 0;
  return n;
}

/** The planned study windows on a day, for placing a session (studylog.ts): its study blocks not skipped, and study
 *  added to it and not yet done, each with its plan. */
export function studyWindows(d: string): Window[] {
  const b = blocksFor(d),
    plans = plansOn(d),
    rec = readDay(d),
    out: Window[] = [];
  for (const x of b.base)
    if (x.kind === 'study' && !b.skip[x.id])
      out.push({
        id: x.id,
        from: 'block',
        s: x.s,
        e: x.e,
        m: blockMinutes(x),
        p: known(
          x.p,
          plans.map((p) => p.id),
        ),
        label: x.label,
      });
  for (const x of rec.extra ?? [])
    if (x.kind === 'study' && !x.done)
      out.push({ id: x.id, from: 'extra', s: x.s, e: x.e, m: x.mins, p: planOfExtra(d, x, plans), label: x.label });
  return out;
}
/** A study block's line once done: "Studied 2 h · 18:00–20:00" (null when it isn't ticked as study). */
export function blockStudied(d: string, id: string): { m: number; s: string; e: string; text: string } | null {
  const t = readDay(d).t?.[id];
  if (t?.k !== 'study') return null;
  return { m: t.m, s: t.s ?? '', e: t.e ?? '', text: studiedText(t.m, t.s, t.e) };
}

/* ----- targets ----- */
/** To the nearest 5 minutes. */
const r5 = (n: number): number => Math.round(n / 5) * 5;
/**
 * Each plan's study target for the week of `d`, in minutes. They add up to the week's study target (the week view's,
 * dated.ts weekStats: half in a busy week, less days off, and as it was judged for a week frozen in the ledger). A plan
 * added during the week counts only the days it had (dated.ts addedStudy), and one that stops at an exam that week or
 * before only the days before it (dated.ts stoppedStudy, final walk N7); the rest is shared by the other plans by each
 * one's weekly figure (a daily plan's days added up), as in the plans of the week's last day, so a plan added on a
 * Wednesday leaves the others' targets as they were. With one plan its target is the week's.
 */
/** The exam a week before FREED_STUDY_UNTIL was eased for and its plan (dated.ts freedStudy is 0 from then): the first
 *  exam, of the plans of the week's last day, whose fortnight covers four or more of its days (plan.ts taperWeek). Put
 *  back by the merge (2 Jan) so those weeks' plan targets add up as they did. */
function easedPlan(ws: string, plans: readonly StudyPlan[]): string | null {
  if (!taperWeek(ws) || !freedStudy(ws)) return null;
  const sun = addD(ws, 6),
    dates = new Set(examDatesOn(sun));
  // A paused plan takes no freed study (review): its time stays with the others.
  const paused = pausedOn(sun);
  for (const p of plans)
    for (const e of p.exams) {
      if (paused.includes(p.id) || !dates.has(e.date)) continue;
      const a = later(ws, addD(e.date, -13)),
        b = earlier(sun, e.date);
      if (a <= b && diffD(b, a) + 1 >= 4) return p.id;
    }
  return null;
}
export function planWeekTargets(d: string): Record<string, number> {
  const ws = wkStart(d),
    plans = plansOn(addD(ws, 6)),
    total = Math.round(weekStats(d).studyTarget * 60),
    out: Record<string, number> = {};
  if (!plans.length) return out;
  const mid = addedStudy(d),
    added = { ...mid, ...stoppedStudy(d, undefined, mid) },
    kept = plans.filter((p) => !(p.id in added)),
    eased = easedPlan(ws, plans),
    freed = eased ? Math.min(total, freedStudy(d)) : 0,
    base = Math.max(0, total - freed - Object.values(added).reduce((a, b) => a + b, 0)),
    // A plan paused on the week's last day has no share (ranked list 7).
    paused = pausedOn(addD(ws, 6)),
    raw = kept.map((p) => (paused.includes(p.id) ? 0 : weeklyMins(p))),
    sum = raw.reduce((a, b) => a + b, 0);
  kept.forEach((p, i) => {
    out[p.id] = r5(sum > 0 ? (base * (raw[i] ?? 0)) / sum : 0);
  });
  for (const p of plans) {
    if (p.id in added) out[p.id] = added[p.id] ?? 0;
    if (p.id === eased) out[p.id] = (out[p.id] ?? 0) + freed;
  }
  // Rounding never makes the plans add up to more or less than the week: the difference goes to the largest.
  const diff = total - Object.values(out).reduce((a, b) => a + b, 0),
    big = plans.reduce((a, p) => ((out[p.id] ?? 0) > (out[a.id] ?? 0) ? p : a), plans[0] as StudyPlan);
  if (diff) out[big.id] = Math.max(0, (out[big.id] ?? 0) + diff);
  return out;
}
/** A DAILY plan's target on a day, in minutes: its minutes for that day of the week, none on a day off, from its exam
 *  when it stops there (final walk N7), half in a busy week (to the nearest 5 minutes), and on the start day only the
 *  share whose time hadn't gone at the start (final walk W10). 0 for a weekly plan. */
export function planDayTarget(p: StudyPlan, d: string): number {
  if (readDay(d).off || pausedOn(d).includes(p.id) || (stopsOn(p) && d >= stopsOn(p) && d >= STUDY_WALK_FROM)) return 0;
  const gone = studyGoneAtStart(d, p.id),
    m = gone ? r5(dailyMins(p, dow(d)) * (1 - gone)) : dailyMins(p, dow(d));
  return busyWeek(d) ? r5(m / 2) : m;
}
/** Minutes of a plan's study still planned from `d` (at `now`, HH:MM, on `d`) to `to`: its study blocks not done or
 *  skipped and study added and not done; on `d`, only what is still ahead of `now` (the rest of a block under way). */
export function plannedAhead(id: string, d: string, to: string, now = ''): number {
  let n = 0;
  for (let x = d; x <= to; x = addD(x, 1)) {
    const rec = readDay(x);
    if (rec.off) continue;
    for (const w of studyWindows(x)) {
      if (w.p !== id || (w.from === 'block' && rec.t?.[w.id])) continue;
      let m = w.m || mins(w.s, w.e);
      if (x === d && now && w.s) {
        const end = w.e && w.e > w.s ? w.e : '24:00';
        if (end <= now) continue;
        if (w.s < now) m = Math.min(m, mins(now, end));
      }
      n += m;
    }
  }
  return n;
}
export interface PlanProgress {
  plan: StudyPlan;
  /** The unit the person chose: progress is shown in it. */
  unit: 'daily' | 'weekly';
  /** Against the target in that unit (the day's for a daily plan, the week's for a weekly one), in minutes. */
  target: number;
  done: number;
  /** What is left of the target (never below 0). Only the target has time left: a block never does. */
  left: number;
  /** Study of this plan still planned (from now, in the day for a daily plan, in the week for a weekly one). */
  planned: number;
  /** What is left that nothing planned covers: "1 h 5 min not planned · Plan it". */
  notPlanned: number;
  /** A DAILY plan on the start day whose study time had all gone when the plan started (final walk W10): nothing is
   *  owed today, and it says "Nothing more today". */
  gone: boolean;
  /** The week as a whole, in either unit: its target (the plan's share of the week view's study target, which is
   *  rounded to the half hour) and done. */
  week: { target: number; done: number };
  /** A DAILY plan's weekly figure as set: its days this week added up (none on days off, half in a busy week),
   *  e.g. 175 for 25 min a day (L5 r1 #11). The weekly target for a weekly plan. */
  weekFigure: number;
}
/**
 * A plan's progress on day `d` (for today, pass the time `now` so blocks already over aren't counted as planned):
 * a DAILY plan against that day's minutes, a WEEKLY plan against the week's. Null when the day's plans have no such
 * plan. On a day gone by nothing is still planned, so all that was left shows as not planned.
 */
export function planProgress(id: string, d: string, now = '', t: string = todayNow()): PlanProgress | null {
  const plan = studyPlanOn(id, d);
  if (!plan) return null;
  const ws = wkStart(d),
    sun = addD(ws, 6),
    week = { target: planWeekTargets(d)[id] ?? 0, done: planDone(id, ws, sun) },
    from = d < t ? '' : d,
    clockNow = d === t ? now : '';
  if (plan.target === 'daily') {
    const target = planDayTarget(plan, d),
      done = studyByPlan(d)[id] ?? 0,
      left = Math.max(0, target - done),
      planned = from ? plannedAhead(id, d, d, clockNow) : 0;
    let weekFigure = 0;
    for (let x = ws; x <= sun; x = addD(x, 1)) weekFigure += planDayTarget(plan, x);
    return {
      plan,
      unit: 'daily',
      target,
      done,
      left,
      planned,
      notPlanned: Math.max(0, left - planned),
      gone: dailyMins(plan, dow(d)) > 0 && studyGoneAtStart(d, id) >= 1,
      week,
      weekFigure,
    };
  }
  // G1: the week the plan begins mid-week counts its share of the target, as Study's This week does (firstWeekMins).
  const share = week.target > 0 ? firstWeekMins(ws, week.target) : 0,
    left = Math.max(0, share - week.done),
    // A week gone by has nothing still planned; this week, from today on.
    start = d < t ? (sun >= t ? t : '') : d,
    planned = start ? plannedAhead(id, start, sun, start === t ? now : '') : 0;
  return {
    plan,
    unit: 'weekly',
    target: share,
    done: week.done,
    left,
    planned,
    notPlanned: Math.max(0, left - planned),
    gone: false,
    week: { ...week, target: share },
    weekFigure: share,
  };
}

/* ----- exams ----- */
export interface ExamLine {
  plan: StudyPlan;
  exam: StudyExam;
  /** The exam's own name, or its plan's. */
  label: string;
  /** Days from `d` (0 on the day). */
  days: number;
  /** "in 60 days · 7 Feb", "today", "tomorrow". */
  text: string;
}
const countdown = (days: number, date: string): string =>
  days === 0 ? 'today' : days === 1 ? `tomorrow · ${fmtS(date)}` : `in ${days} days · ${fmtS(date)}`;
const line = (plan: StudyPlan, exam: StudyExam, d: string): ExamLine => {
  const days = diffD(exam.date, d);
  return { plan, exam, label: examLabel(plan, exam), days, text: countdown(days, exam.date) };
};
/** Every exam still to come on `d` (on it or later), across the plans in effect that day, soonest first. */
export function examsAhead(d: string): ExamLine[] {
  const out: ExamLine[] = [];
  for (const p of plansOn(d)) for (const e of p.exams) if (e.date >= d) out.push(line(p, e, d));
  return out.sort((a, b) => a.days - b.days);
}
