// Phase L5 (screens): the words and figures the Study tab, Plans and exams and the Log time sheet show for the study
// plans. Reads only; every figure comes from studyplans.ts, so the screens and the logic can never disagree.
// Each plan's progress is shown in the unit its person chose (owner, 9 Dec 22:32): a DAILY plan against today's minutes
// ("0 of 30 min today"), a WEEKLY plan against the week's ("55 min of 5 h this week"). What is left is only ever
// counted against that target, never against a block (owner, 10 Dec 15:18).
import { addD, dayName, diffD, DN, dow, earlier, fmtS, today as todayNow } from '../../shared/model/dates.ts';
import {
  examLabel,
  monthOf,
  type StudyExam,
  type StudyPlan,
  SHADES,
  weeklyMins,
} from '../../shared/model/studyplans.ts';
import { blockMinutes } from './plan.ts';
import {
  blockStudied,
  planDone,
  planOfExtra,
  planOfTick,
  planProgress,
  type PlanProgress,
  plansOn,
} from './studyplans.ts';
import { range } from './studylog.ts';
import { EXAM_DAY_FROM, pausedOn, stopsOn, timeline, weekStats } from './dated.ts';
import { EXAM_QUIET_DAYS } from '../../shared/model/goals.ts';
import type { Item } from './today.ts';
import { allDays, cfg, readDay } from './docs.ts';
import { fig } from './words.ts';

/** The shades' names, for the colour choice (styles.css .sh0 to .sh5 draw them, light and dark). */
export const SHADE_NAMES = ['Violet', 'Lavender', 'Teal', 'Rust', 'Blue', 'Amber'] as const;
/** The class that draws a plan in its shade. */
export const shadeClass = (p: Pick<StudyPlan, 'shade'>): string =>
  `sh${Number.isInteger(p.shade) && p.shade >= 0 && p.shade < SHADES ? p.shade : 0}`;

/** A figure in minutes or hours (lib/words.ts). */
export { fig };
/** "0 of 30 min", "55 min of 5 h", "1 h 10 of 2 h": the unit once when both are in minutes. */
export function ofText(done: number, target: number): string {
  if (Math.round(target) < 60 && Math.round(done) < 60) return `${Math.max(0, Math.round(done))} of ${fig(target)}`;
  return `${fig(done)} of ${fig(target)}`;
}

/** What a plan's target is, wherever it is summed up (Study, Settings, Your first week): planWords (Tom's review, 28 Dec:
 *  "Daily · 1 h · Weekends" said two things). */
export const targetText = (p: StudyPlan): string => planWords(p);
/** A plan's target worded from its actual days (Tom's review, 28 Dec: "Daily · 1 h · Weekends"
 *  said two things): "1 h on Sat, Sun", "2 h every day", "30 min on Mon to Fri", "2 h a week on Mon, Tue, Thu",
 *  "9 h a week, every day" (different minutes on all seven), "5 h a week", "20 h a month". */
export function planWords(p: StudyPlan): string {
  const m = monthOf(p, cfg().settings.studyMonth);
  if (m) return `${fig(m)} a month${p.on?.length ? `, ${daysWords(p.on)}` : ''}`;
  // With the days it is placed on (set-up audit C12): "10 h a week, on Mon, Wed, Fri".
  if (p.target === 'weekly')
    return p.week ? `${fig(p.week)} a week${p.on?.length ? `, ${daysWords(p.on)}` : ''}` : 'No target yet';
  const on = [1, 2, 3, 4, 5, 6, 0].filter((d) => (p.days[d] ?? 0) > 0);
  if (!on.length) return 'No study days yet';
  const where = daysWords(on),
    mins = on.map((d) => p.days[d] ?? 0);
  if (mins.some((x) => x !== mins[0]))
    return `${fig(mins.reduce((a, b) => a + b, 0))} a week${on.length === 7 ? ',' : ''} ${where}`;
  return `${fig(mins[0] ?? 0)} ${where}`;
}
/** Study days in words, Monday first: "every day", "on Mon to Fri", "on Sat, Sun" (0 is Sunday). */
export function daysWords(days: readonly number[]): string {
  const on = [1, 2, 3, 4, 5, 6, 0].filter((d) => days.includes(d));
  if (on.length === 7) return 'every day';
  return on.join() === '1,2,3,4,5' ? 'on Mon to Fri' : `on ${on.map((d) => DN[d]).join(', ')}`;
}
/** A daily plan's weekly figure as set, for its form ("About 3 h 30 a week"): worked out, never asked (owner). */
export const weekFigureText = (days: readonly number[]): string => {
  const m = days.reduce((a, b) => a + Math.max(b, 0), 0);
  return m ? `About ${fig(m)} a week` : 'No study days yet';
};

/** A plan's progress in its own unit: "0 of 30 min today", "55 min of 5 h this week". A daily plan with nothing to do
 *  today says so ("Not a study day", or what was done anyway). */
export function progressText(pp: PlanProgress): string {
  if (pp.unit === 'daily') {
    // The start day after its study time (final walk W10): as Your first week says it.
    if (!pp.target && pp.gone && !pp.done) return 'Nothing more today';
    if (!pp.target) return pp.done ? `${fig(pp.done)} today · not a study day` : 'Not a study day';
    return `${ofText(pp.done, pp.target)} today`;
  }
  if (!pp.target) return `${fig(pp.done)} this week`;
  return `${ofText(pp.done, pp.target)} this week`;
}
/** "1 h 05 not planned" while some of the target has no study planned for it; '' otherwise. */
export const notPlannedText = (pp: PlanProgress): string =>
  pp.notPlanned > 0 ? `${fig(pp.notPlanned)} not planned` : '';

/** What one of a plan's exams shows: its name (or the plan's) and how far off it is. */
export interface ExamChip {
  id: string;
  label: string;
  /** "in 60 days · 7 Feb", "tomorrow · 7 Feb", "today", or "7 Feb · gone by". */
  text: string;
  days: number;
}
export function examChip(p: StudyPlan, e: StudyExam, d = todayNow()): ExamChip {
  const days = diffD(e.date, d);
  const text =
    days < 0
      ? `${fmtS(e.date)} · gone by`
      : days === 0
        ? 'today'
        : days === 1
          ? `tomorrow · ${fmtS(e.date)}`
          : `in ${days} days · ${fmtS(e.date)}`;
  return { id: e.id, label: examLabel(p, e), text, days };
}
/** The allowance on a plan's weekly target (AR 42): about 85% of planned study gets done. */
export const ALLOWANCE = 0.85;
/** An exam's pace (study round two, AR 42 and 54): the hours the plan's weekly target covers by the exam, less the
 *  allowance and a half-target week in every 7, against the hours needed with any extra time. */
export interface Pace {
  cover: number;
  need: number;
  fits: boolean;
  date: string;
}
/** Null with no hours needed ("Not sure"), no weekly target, or on and after the exam day. A paused plan's caller
 *  shows none either. A description of the plan, never a prediction. */
export function paceFor(p: StudyPlan, e: StudyExam, t = todayNow()): Pace | null {
  const pace = cfg().settings.examPace?.[p.id]?.[e.id],
    days = diffD(e.date, t),
    // The plan's hours are shared evenly between its exams still to come (review, 23 Dec: no agreed rule covers
    // several exams in one plan).
    ahead = Math.max(1, p.exams.filter((x) => diffD(x.date, t) > 0).length),
    week = weeklyMins(p) / ahead;
  if (!pace?.h || days <= 0 || week <= 0) return null;
  // Study for the plan since the figures were set (before today) is taken off what is needed, shared the same way.
  const done = pace.on && pace.on < t ? planDone(p.id, pace.on, addD(t, -1)) / ahead : 0,
    cover = Math.round((week / 60) * ALLOWANCE * (days / 7) * (13 / 14)),
    need = Math.max(0, Math.round(pace.h * (1 + (pace.x ?? 0) / 100) - done / 60));
  return { cover, need, fits: cover >= need, date: e.date };
}
/** "At this pace you’ll cover about 80 h by 14 May." */
export const paceSentence = (x: Pace): string => `At this pace you’ll cover about ${x.cover} h by ${fmtS(x.date)}.`;
/** A plan's exams still to come (today included), soonest first: what the Study tab's plan cards show. */
export const examsToCome = (p: StudyPlan, d = todayNow()): ExamChip[] =>
  p.exams.map((e) => examChip(p, e, d)).filter((x) => x.days >= 0);

/** One plan's card on the Study tab. */
export interface PlanCard {
  plan: StudyPlan;
  progress: PlanProgress | null;
  /** The bar: done against the target in the plan's unit (0 to 1). */
  fill: number;
  line: string;
  notPlanned: string;
  exams: ExamChip[];
  /** Paused (ranked list 7): no target, pace or "not planned"; the card says "Paused". */
  paused: boolean;
  /** Stopped at its exam (final walk N7): from its last exam on, no target or "not planned"; the card says so. */
  stopped: boolean;
}
/** What a plan stopped at its exam says in place of its target (final walk N7), as set-up's "Stop at the exam". */
export const STOPPED = 'Stopped at the exam';
/** Every plan stopped at its exam or paused on day `t` (review R4): nothing is left to chase, so This week shows no
 *  target or pace. */
export function nothingToChase(t = todayNow()): boolean {
  const ps = plansOn(t),
    paused = pausedOn(t);
  return ps.length > 0 && ps.every((p) => paused.includes(p.id) || (!!stopsOn(p) && t >= (stopsOn(p) as string)));
}
/** The Study tab's plan cards, as of now (`now` HH:MM today, so blocks already over count as not planned). */
export function planCards(now: string, t = todayNow()): PlanCard[] {
  // The plans as today has them (a change dated later, from next week, is not shown yet).
  return plansOn(t).map((plan) => {
    const paused = pausedOn(t).includes(plan.id),
      stopped = !!stopsOn(plan) && t >= stopsOn(plan),
      progress = paused || stopped ? null : planProgress(plan.id, t, now, t);
    return {
      plan,
      progress,
      fill: progress?.target ? Math.min(1, progress.done / progress.target) : 0,
      line: paused ? 'Paused' : stopped ? STOPPED : progress ? progressText(progress) : '',
      notPlanned: progress ? notPlannedText(progress) : '',
      exams: examsToCome(plan, t),
      paused,
      stopped,
    };
  });
}

/** Hours by week, for one plan (by id) or all of them (''), with each week's target: the plan's own share of the week
 *  view's study target, or the whole of it. */
export function hoursByWeek(weeks: readonly string[], id: string, t = todayNow()): { l: string; v: number }[] {
  return weeks.map((ws) => {
    const to = earlier(addD(ws, 6), t),
      m = id ? planDone(id, ws, to) : weekStats(ws).study;
    return { l: fmtS(ws), v: Math.round((m / 60) * 100) / 100 };
  });
}

/* ----- the day's study ----- */
/** One study row on the Study tab: a study block of the plan (not moved or skipped) or study added to the day. */
export interface StudyItem {
  x: Extract<Item, { k: 'block' | 'extra' }>;
  id: string;
  /** Its start, for the time column. */
  at: string;
  done: boolean;
  plan: StudyPlan | undefined;
  /** The plan's name (the block's own name when it has no plan). */
  label: string;
  /** "1 h", "Studied 2 h · 18:00–20:00", "21:10–21:55 · 45 min". */
  sub: string;
}
/** The study on day `d`, in time order, each with its plan as that day had it. */
export function studyItems(d: string): StudyItem[] {
  const plans = plansOn(d),
    rec = readDay(d),
    out: StudyItem[] = [];
  for (const x of timeline(d)) {
    if (x.k === 'block' && x.b.kind === 'study' && !x.skip) {
      const b = x.b,
        tk = rec.t?.[b.id],
        pid = tk?.k === 'study' ? planOfTick(d, b.id, tk, plans) : (plans.find((p) => p.id === b.p) ?? plans[0])?.id,
        plan = plans.find((p) => p.id === pid),
        st = x.done ? blockStudied(d, b.id) : null,
        // A block's own name, when it is not just "Study" or the plan's name, says which block it is.
        own = b.label && b.label !== 'Study' && b.label !== plan?.name ? b.label : '';
      out.push({
        x,
        id: b.id,
        at: b.s,
        done: x.done,
        plan,
        label: plan?.name ?? b.label,
        sub: [own, st ? st.text : blockMinutes(b) ? fig(blockMinutes(b)) : ''].filter(Boolean).join(' · '),
      });
    } else if (x.k === 'extra' && x.x.kind === 'study') {
      const e = x.x,
        plan = plans.find((p) => p.id === planOfExtra(d, e, plans));
      // A session of its own keeps its real start and finish ("21:10–21:55 · 45 min").
      const when = x.done && e.s && e.e ? range(e.s, e.e) : '';
      out.push({
        x,
        id: e.id,
        at: e.s,
        done: x.done,
        plan,
        label: plan?.name ?? e.label,
        sub: [when, e.mins ? fig(e.mins) : ''].filter(Boolean).join(' · '),
      });
    }
  }
  return out;
}
/** The exams on day `d`, each with its plan (ranked list 2, 17 Dec): Study says "Exam day" for them, and their plans'
 *  study blocks stay off the day (dated.ts examDayFilter). */
export function examsToday(d: string): { id: string; label: string; after: number; stops: boolean }[] {
  // Days before EXAM_DAY_FROM read as they did (merge check, 2 Jan).
  if (d < EXAM_DAY_FROM) return [];
  // The exam day (after 0) and its quiet days (1 to EXAM_QUIET_DAYS, ranked list 11); `stops`: its plan stops at it
  // (final walk N7).
  return plansOn(d).flatMap((p) =>
    p.exams
      .map((e) => ({
        id: `${p.id}:${e.id}`,
        label: examLabel(p, e),
        after: diffD(d, e.date),
        stops: stopsOn(p) === e.date,
      }))
      .filter((x) => x.after >= 0 && x.after <= EXAM_QUIET_DAYS),
  );
}
/** The day study is proposed again for every exam listed (examsToday): the one most recently sat decides, as it is
 *  the last to finish its quiet days. */
export const quietUntil = (t: string, exams: readonly { after: number }[]): string =>
  addD(t, EXAM_QUIET_DAYS + 1 - Math.min(...exams.map((e) => e.after)));
/** An exam still ahead, or still in its quiet days, for any plan on day `t`: the study goal's "How did it go?" waits
 *  while one is (review: a second exam, or one sat a day later, keeps it quiet). */
export const examStillOn = (t: string): boolean =>
  plansOn(t).some((p) => p.exams.some((e) => diffD(t, e.date) <= EXAM_QUIET_DAYS));
/** The first study still to do today for plan `p` (any plan when ''): what the timer starts for. */
export function nextStudyFor(t: string, p: string): StudyItem | null {
  return studyItems(t).find((x) => !x.done && (!p || x.plan?.id === p)) ?? null;
}

/** Minutes since midnight of "HH:MM". */
const minOf = (v: string): number => Number(v.slice(0, 2)) * 60 + Number(v.slice(3, 5));
/** A study item's window in minutes since midnight: its start and finish (no finish: an hour), or null with no start. */
function windowOf(x: StudyItem): [number, number] | null {
  if (!/^\d\d:\d\d$/.test(x.at)) return null;
  const s = minOf(x.at),
    e = x.x.k === 'block' ? x.x.b.e : x.x.x.e,
    end = /^\d\d:\d\d$/.test(e ?? '') ? minOf(e as string) : s + 60;
  return [s, end > s ? end : 1440];
}
/**
 * What the Study tab's timer starts for, at `hhmm` today (owner's rule, as Log time): the study still to do for plan
 * `p` (any plan when '') that is under way or starts within 15 minutes, or that has no time. Otherwise none, and the
 * session goes on a planned block only if it overlaps it (studylog.ts windowFor), else it is a row of its own at its
 * real time. A timer started at noon never ticks a 6 pm block.
 */
export function timerFor(t: string, p: string, hhmm: string): StudyItem | null {
  const now = minOf(hhmm);
  return (
    studyItems(t).find((x) => {
      if (x.done || (p && x.plan?.id !== p)) return false;
      const w = windowOf(x);
      return !w || (now >= w[0] - 15 && now < w[1]);
    }) ?? null
  );
}
/** The next study still planned today for plan `p` (any plan when '') that hasn't ended by `hhmm`, to say what comes
 *  next. */
export function studyAhead(t: string, p: string, hhmm: string): StudyItem | null {
  const now = minOf(hhmm);
  return studyItems(t).find((x) => !x.done && (!p || x.plan?.id === p) && (windowOf(x)?.[1] ?? 1440) > now) ?? null;
}

/* ----- Log time ----- */
/** Minutes since midnight at `nowMs`: the most Log time can log today, so it never ends after now. */
export const sinceMidnight = (nowMs: number): number => {
  const d = new Date(nowMs);
  return d.getHours() * 60 + d.getMinutes();
};
/** The most minutes Log time takes on day `d` at `nowMs`: up to now today, a whole day before today. */
export const logCap = (d: string, nowMs: number, t = todayNow()): number =>
  d === t ? sinceMidnight(nowMs) : d < t ? 1440 : 0;
/** The plan a new session counts for by default: the plan of the next study still to do today, else the first. */
export function defaultPlan(t = todayNow()): string {
  const plans = plansOn(t),
    next = nextStudyFor(t, '')?.plan?.id;
  return next && plans.some((x) => x.id === next) ? next : (plans[0]?.id ?? '');
}

/* ----- topic reviews (study round two, AR 44) ----- */
/** The gaps between reviews, in days: on time, reviews fall 1, 3, 7, 14 and 30 days after a topic's first session
 *  (the agreed rule; final review, nit 4). */
export const REVIEW_GAPS = [1, 2, 4, 7, 16] as const;
/** When a topic is next due for review, from the days it was studied (YYYY-MM-DD, any order) up to `t`. A review is
 *  done by a session on or after its day, and the next one is counted on from that session (review, 23 Dec: a review
 *  done late moves the next one on). A review not done stays due; null when there is none (never studied, or all
 *  five done). */
export function nextReview(days: readonly string[], t: string): string | null {
  const on = [...new Set(days.filter((d) => d <= t))].sort(),
    first = on[0];
  if (!first) return null;
  let step = 0,
    due = addD(first, REVIEW_GAPS[0]);
  for (const d of on.slice(1)) {
    if (d < due) continue;
    step += 1;
    const gap = REVIEW_GAPS[step];
    if (gap === undefined) return null;
    due = addD(d, gap);
  }
  return due;
}
/** A plan's topics due for review, soonest first, at most 5 (AR 44): shown on its card only, never pushed. */
export function reviewsFor(p: StudyPlan, t = todayNow()): { topic: string; due: string }[] {
  const topics = cfg().settings.topics?.[p.id] ?? [];
  if (!topics.length) return [];
  const days = new Map<string, string[]>(topics.map((x) => [x, []])),
    add = (d: string, tps: readonly string[] | undefined, plan: string): void => {
      if (plan === p.id) for (const tp of tps ?? []) days.get(tp)?.push(d);
    };
  for (const d of allDays()) {
    if (d > t) continue;
    const r = readDay(d),
      plans = plansOn(d);
    for (const [id, x] of Object.entries(r.t ?? {})) if (x.k === 'study') add(d, x.tp, planOfTick(d, id, x, plans));
    for (const e of r.extra ?? []) if (e.done && e.kind === 'study') add(d, e.tp, planOfExtra(d, e, plans));
  }
  return topics
    .map((topic) => ({ topic, due: nextReview(days.get(topic) ?? [], t) ?? '' }))
    .filter((x) => x.due)
    .sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0))
    .slice(0, 5);
}
/** "Review today", "Review tomorrow", "Review on Thu": a review is never more than 6 days off. */
export function reviewText(due: string, t = todayNow()): string {
  const n = diffD(due, t);
  return n <= 0 ? 'Review today' : n === 1 ? 'Review tomorrow' : `Review on ${dayName(dow(due))}`;
}
