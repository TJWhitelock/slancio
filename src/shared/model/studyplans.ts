// Phase L5: study plans. A person can follow more than one course at a time (two courses, say), each with its own
// name, colour shade, exams (none, one, or several, e.g. "Part A" and "Part B") and its own target, set either DAILY
// (minutes on each chosen study day; the weekly figure is worked out) or WEEKLY (a total the Planner spreads out).
//
// Stored in the plan's settings (settings.studyPlans), so they are dated by the plan history like every other target
// (history.ts DATED_SETTINGS): a change applies from today, and days gone by keep the plans they had.
//
// Plans from before Phase L5 have no study plans, only the single study target and exam (settings.studyMin, exam,
// examName). They are never rewritten on load: studyPlansOf() reads them as one plan, worked out from those fields on
// each day as that day had them, so every day gone by reads exactly as it did. The first change to the plans stores
// them; its history entry keeps `null` for "worked out from the old fields", so days before it still read that way.
//
// The old fields stay, kept in step with the plans (studyMirrors), so every reader that has not moved to the plans
// (the week's study target, the study due each day, the goals' exam) keeps working: studyMin is the plans' weekly
// total, exam the next exam of any plan.
import type { Settings } from './types.ts';

export interface StudyExam {
  id: string;
  /** "Part A". May be '' for a plan's only exam: then it is shown by the plan's name (examLabel). */
  name: string;
  /** YYYY-MM-DD. */
  date: string;
}
export type StudyTarget = 'daily' | 'weekly';
export interface StudyPlan {
  id: string;
  /** "Practice Exam", "Spanish". */
  name: string;
  /** Which of the study shades (0 to SHADES - 1) the plan is drawn in. */
  shade: number;
  /** Which target counts. Both figures are kept, so switching back finds the old one. */
  target: StudyTarget;
  /** WEEKLY: minutes a week in all. */
  week: number;
  /** DAILY: minutes on each day of the week, by day number (0 is Sunday, as dates.ts dow). 0: not a study day. */
  days: number[];
  /** In date order. */
  exams: StudyExam[];
  /** "Stop at the exam" (set-up audit C13): no study is planned after its last exam. Left out: it keeps going. */
  untilExam?: true;
  /** "Keep going" picked for after the exam (review nit): kept so Settings shows it chosen. Left out with neither: it
   *  keeps going, and nothing shows as picked, as it was never asked. */
  goOn?: true;
  /** WEEKLY: the weekdays its week is placed on, shared out (set-up audit C12). Left out: placed on none. */
  on?: number[];
}

export const MAX_PLANS = 6;
export const MAX_EXAMS = 6;
/** How many colour shades plans can have; the app's styles give each a light and a dark colour. */
export const SHADES = 6;
export const MAX_PLAN_NAME = 40;
export const MAX_EXAM_NAME = 40;
/** The most a weekly target can be (168 hours, as settings.studyMin) and a daily one (a whole day), in minutes. */
export const MAX_WEEK_MIN = 168 * 60;
export const MAX_DAY_MIN = 24 * 60;
/** The plan worked out from a plan from before Phase L5: its id and its exam's, fixed so every device and every day
 *  works out the same plan, and study logged without a plan counts for it. */
export const FIRST_PLAN_ID = 'p1';
export const FIRST_EXAM_ID = 'e1';
/** The name of a plan worked out from the old fields when the exam had no name. */
export const DEFAULT_PLAN_NAME = 'Study';

/** The legacy fields the plans are worked out from, and kept in step with. */
type Legacy = Pick<Settings, 'studyMin' | 'exam' | 'examName'>;
/** The study plans in settings: what is stored (null or absent: worked out from the old fields). */
type WithPlans = Legacy & { studyPlans?: StudyPlan[] | null; pausedPlans?: string[] };

/** Minutes to a whole number in range. */
const clampMin = (v: number, hi: number): number => Math.min(hi, Math.max(0, Math.round(v)));
/** A daily figure spread over the whole week, to the nearest 5 minutes: a weekly plan's suggestion for its days. */
const evenly = (week: number): number[] => Array.from({ length: 7 }, () => Math.round(week / 7 / 5) * 5);

/** The single plan of a plan from before Phase L5: the study target (hours a week) as a weekly target, the exam (if
 *  any) as its only exam, named after the exam. */
export function legacyPlan(s: Legacy): StudyPlan {
  const week = clampMin((s.studyMin || 0) * 60, MAX_WEEK_MIN);
  return {
    id: FIRST_PLAN_ID,
    name: (s.examName ?? '').trim() || DEFAULT_PLAN_NAME,
    shade: 0,
    target: 'weekly',
    week,
    days: evenly(week),
    exams: s.exam ? [{ id: FIRST_EXAM_ID, name: '', date: s.exam }] : [],
  };
}
/** The study plans in effect for a version of the settings: those stored, or the one worked out from the old fields. */
export const studyPlansOf = (s: WithPlans): StudyPlan[] =>
  Array.isArray(s.studyPlans) ? s.studyPlans : [legacyPlan(s)];
/** Whether the plans are stored (false: worked out from the old fields). */
export const plansStored = (s: WithPlans): boolean => Array.isArray(s.studyPlans);

/** The most a monthly target can be, in minutes (owner, 18 Dec): 200 hours. */
export const MAX_MONTH_MIN = 200 * 60;
/** A month's minutes as a weekly share (12 months over 52 weeks), as the planner places study week by week. */
export const monthShare = (month: number): number => Math.round((month * 12) / 52);
/** A plan's monthly target in minutes, or null: set for it, and still matching its weekly figure (a change made by an
 *  older app, which knows only the weekly figure, turns it back into a weekly plan). */
export function monthOf(p: StudyPlan, month: Record<string, number> | undefined): number | null {
  const m = month?.[p.id];
  return m && p.target === 'weekly' && monthShare(m) === p.week ? m : null;
}
/** Cleans the monthly targets: whole minutes from 1 to MAX_MONTH_MIN, for plans that are there (a list of ids). */
export function cleanStudyMonth(raw: unknown, ids?: readonly string[]): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, MAX_PLANS * 2)) {
    if (k.length > 40 || (ids && !ids.includes(k)) || typeof v !== 'number' || !Number.isFinite(v)) continue;
    const m = Math.round(v);
    if (m >= 1 && m <= MAX_MONTH_MIN && Object.keys(out).length < MAX_PLANS) out[k] = m;
  }
  return out;
}
/** A plan's minutes a week: its weekly target, or its daily minutes added up. */
export const weeklyMins = (p: StudyPlan): number => (p.target === 'daily' ? p.days.reduce((a, b) => a + b, 0) : p.week);
/** A DAILY plan's minutes on a day of the week (0 Sunday); 0 for a weekly plan, which has no set days. */
export const dailyMins = (p: StudyPlan, dow: number): number => (p.target === 'daily' ? (p.days[dow] ?? 0) : 0);
/** A weekly plan's week shared over `n` days, to 5 minutes (at least 5). */
export const weekShare = (week: number, n: number): number => (n ? Math.max(5, Math.round(week / n / 5) * 5) : 0);
/**
 * A weekly plan's week shared over its days so the shares add up to the week exactly (final walk N8: seven blocks of
 * 1 h 25 left "5 min not planned" of 10 h every week). Each day gets the week over the days, down to 5 minutes, and the
 * 5 minutes left over go one each to the first days, Monday first (a last odd minute or two to the first day). So 10 h
 * over seven days is 1 h 30 on Monday and 1 h 25 on the rest. Returns the minutes by weekday (0 Sunday).
 */
export function weekShares(week: number, on: readonly number[]): number[] {
  const out = Array.from({ length: 7 }, () => 0),
    days = [1, 2, 3, 4, 5, 6, 0].filter((d) => on.includes(d)),
    total = Math.max(0, Math.round(week));
  if (!days.length) return out;
  const base = Math.floor(total / days.length / 5) * 5;
  let left = total - base * days.length;
  for (const d of days) out[d] = base;
  for (const d of days) {
    if (left < 5) break;
    out[d] = (out[d] ?? 0) + 5;
    left -= 5;
  }
  const first = days[0] as number;
  out[first] = (out[first] ?? 0) + left;
  return out;
}
/** The minutes set-up places on a weekday (set-up audit C12): a daily plan's own, and a weekly (or monthly) plan's share
 *  on the days chosen for it (weekShares: they add up to its week). */
export const placedMins = (p: StudyPlan, dow: number): number =>
  p.target === 'daily' ? (p.days[dow] ?? 0) : p.on?.includes(dow) ? (weekShares(p.week, p.on)[dow] ?? 0) : 0;
/** Weekdays, each once, sorted; anything else dropped. */
const onDays = (v: unknown): number[] =>
  Array.isArray(v) ? [...new Set(v.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : [];
/** What an exam is called: its own name, or its plan's. */
export const examLabel = (p: StudyPlan, e: StudyExam): string => e.name || p.name;

export interface ExamRef {
  plan: StudyPlan;
  exam: StudyExam;
}
/** Every exam of every plan, in date order (then by plan order). */
export function allExams(plans: readonly StudyPlan[]): ExamRef[] {
  const out: ExamRef[] = [];
  for (const plan of plans) for (const exam of plan.exams) out.push({ plan, exam });
  return out.sort((a, b) => (a.exam.date < b.exam.date ? -1 : a.exam.date > b.exam.date ? 1 : 0));
}
/**
 * The exam that matters on a date, across all plans: the next one on or after it, or, with none to come, the latest
 * gone by. With one exam it is always that exam, exactly as the single exam was before Phase L5 (the exam fortnight
 * and the exam line read it whether it is to come or gone by).
 */
export function nearestExam(plans: readonly StudyPlan[], d: string): ExamRef | null {
  const all = allExams(plans);
  return all.find((x) => x.exam.date >= d) ?? all[all.length - 1] ?? null;
}

/**
 * The old single-target fields, kept in step with the plans: the weekly total (hours), the exam that matters today,
 * and the name (`was`: the name as it is). The name is never changed by storing the plans (L5 r1 #1): the plan worked
 * out for the days before they were stored takes its name from it, and an unnamed exam stays "Your exam". Only
 * renaming the first plan (FIRST_PLAN_ID) renames it.
 */
export function studyMirrors(
  plans: readonly StudyPlan[],
  today: string,
  was = '',
  /** Paused plans (ranked list 7): their minutes are left out of the week's target. */
  paused: readonly string[] = [],
): Legacy {
  const total = plans.reduce((n, p) => n + (paused.includes(p.id) ? 0 : weeklyMins(p)), 0),
    near = nearestExam(plans, today),
    first = plans.find((p) => p.id === FIRST_PLAN_ID);
  return {
    studyMin: Math.min(168, Math.round((total / 60) * 100) / 100),
    exam: near?.exam.date ?? '',
    examName: first && first.name !== legacyName(was) ? first.name : was,
  };
}
/** Settings with these plans stored, and the old fields kept in step. */
export function withStudyPlans<S extends WithPlans>(s: S, plans: StudyPlan[], today: string): S {
  return { ...s, studyPlans: plans, ...studyMirrors(plans, today, s.examName ?? '', s.pausedPlans ?? []) };
}
/** The first plan's name worked out from the old exam name. */
const legacyName = (examName: string): string => (examName ?? '').trim() || DEFAULT_PLAN_NAME;
/**
 * What the old wording calls an exam ("<name> in 20 days", "Your exam" when ''): its own name, else its plan's. The
 * first plan's own exam (the single exam from before) keeps the old exam name as it is, '' included, so storing the
 * plans never renames an exam on any day (L5 r1 #1). `examName` is settings.examName.
 */
export function examTitle(p: StudyPlan, e: StudyExam, examName: string): string {
  if (e.name) return e.name;
  if (p.id === FIRST_PLAN_ID && p.name === legacyName(examName)) return (examName ?? '').trim();
  return p.name;
}

/**
 * An edit made through the old single-target rows (the exam sheet, the exam date, the exam name, the study minimum,
 * Goals' "until your exam") once the plans are stored (L5 r1 #3): it goes to the plans, so the old fields never split
 * from them. The exam: the plan whose exam matters today (else the first plan) has that exam moved, added, or removed
 * when cleared. The name renames the first plan (the name the row shows, L5 r2 #3). The study minimum sets the weekly
 * total of the only plan; with several plans it can't be shared out, so it is refused (null). Settings without stored
 * plans come back unchanged.
 */
export function legacyEdit<S extends WithPlans>(
  s: S,
  edit: { exam?: string; examName?: string; studyMin?: number },
  today: string,
  newId: () => string,
): S | null {
  if (!plansStored(s)) return { ...s, ...edit };
  const plans = JSON.parse(JSON.stringify(s.studyPlans)) as StudyPlan[],
    near = nearestExam(plans, today),
    target = plans.find((p) => p.id === near?.plan.id) ?? plans[0];
  if (edit.studyMin !== undefined) {
    if (plans.length !== 1 || !target) return null;
    target.target = 'weekly';
    target.week = clampMin(edit.studyMin * 60, MAX_WEEK_MIN);
  }
  if (edit.exam !== undefined && target) {
    const e = near && near.plan.id === target.id ? target.exams.find((x) => x.id === near.exam.id) : undefined;
    if (!edit.exam) target.exams = target.exams.filter((x) => x !== e);
    else if (e) e.date = edit.exam;
    else if (target.exams.length < MAX_EXAMS) target.exams.push({ id: newId(), name: '', date: edit.exam });
    target.exams.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  } else if (edit.exam && !target) {
    // No plan at all: the exam comes with a plan of its own, named as the old name has it.
    plans.push({ ...legacyPlan({ studyMin: 0, exam: edit.exam, examName: edit.examName ?? s.examName }), id: newId() });
  }
  // The name is the one the row shows: the first plan's (L5 r2 #3), never the plan whose exam is next. Cleared, the
  // first plan goes back to unnamed ("Your exam"), as before. Without a first plan, only the old name changes.
  const named = edit.examName?.trim(),
    first = plans.find((p) => p.id === FIRST_PLAN_ID);
  let was = s.examName;
  if (edit.examName !== undefined) {
    if (first) first.name = named ? named.slice(0, MAX_PLAN_NAME) : DEFAULT_PLAN_NAME;
    was = named ? (first ? was : named) : '';
  }
  return withStudyPlans({ ...s, examName: was }, plans, today);
}

/* ----- checking stored plans (validate.ts, the plan history) ----- */
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const ID = /^[A-Za-z0-9_-]{1,40}$/;
const BAD = new Set(['__proto__', 'constructor', 'prototype']);
const cleanId = (v: unknown): string | null => (typeof v === 'string' && ID.test(v) && !BAD.has(v) ? v : null);
// biome-ignore lint/suspicious/noControlCharactersInRegex: removing control characters is the point of this line
const CONTROL = /[\u0000-\u001f\u007f]/g;
/** Text only: control characters to spaces, trimmed, at most `n` characters. */
const text = (v: unknown, n: number): string =>
  typeof v === 'string' ? v.replace(CONTROL, ' ').trim().slice(0, n) : '';
const mins = (v: unknown, hi: number): number => (typeof v === 'number' && Number.isFinite(v) ? clampMin(v, hi) : 0);
/** A real date, YYYY-MM-DD. */
const date = (v: unknown): string | null => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const [y = 0, m = 0, d = 0] = v.split('-').map(Number),
    x = new Date(Date.UTC(y, m - 1, d));
  return x.getUTCFullYear() === y && x.getUTCMonth() === m - 1 && x.getUTCDate() === d ? v : null;
};

/** Stored study plans from anywhere (a saved plan, a backup, the plan history): at most MAX_PLANS, each
 *  id once, with a name; at most MAX_EXAMS real-dated exams each, ids once, in date order; minutes whole and in range.
 *  Returns null for anything that is not a list (the plans are then worked out from the old fields). */
export function cleanStudyPlans(raw: unknown): StudyPlan[] | null {
  if (!Array.isArray(raw)) return null;
  const out: StudyPlan[] = [];
  for (const x of raw.slice(0, MAX_PLANS * 4)) {
    if (out.length >= MAX_PLANS || !isObj(x)) continue;
    const id = cleanId(x.id),
      name = text(x.name, MAX_PLAN_NAME);
    if (!id || !name || out.some((p) => p.id === id)) continue;
    const days = Array.isArray(x.days) ? x.days : [],
      exams: StudyExam[] = [];
    for (const y of Array.isArray(x.exams) ? x.exams.slice(0, MAX_EXAMS * 4) : []) {
      if (exams.length >= MAX_EXAMS || !isObj(y)) continue;
      const eid = cleanId(y.id),
        d = date(y.date);
      if (eid && d && !exams.some((e) => e.id === eid))
        exams.push({ id: eid, name: text(y.name, MAX_EXAM_NAME), date: d });
    }
    exams.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const shade = typeof x.shade === 'number' && Number.isFinite(x.shade) ? Math.round(x.shade) : 0;
    out.push({
      id,
      name,
      shade: shade >= 0 && shade < SHADES ? shade : 0,
      target: x.target === 'daily' ? 'daily' : 'weekly',
      week: mins(x.week, MAX_WEEK_MIN),
      days: Array.from({ length: 7 }, (_, i) => mins(days[i], MAX_DAY_MIN)),
      exams,
      ...(x.untilExam === true ? { untilExam: true as const } : x.goOn === true ? { goOn: true as const } : {}),
      ...(onDays(x.on).length ? { on: onDays(x.on) } : {}),
    });
  }
  return out;
}

/** cleanStudyPlans for a stored value: a list that had plans but kept none (all junk) is no list at all, so the plans
 *  are worked out from the old fields again rather than stored as none while the old target stays (L5 r1 #10). */
export function cleanStoredPlans(raw: unknown): StudyPlan[] | null {
  const out = cleanStudyPlans(raw);
  return out && !out.length && Array.isArray(raw) && raw.length ? null : out;
}

/* ----- hours needed and extra time (study round two, 23 Dec) ----- */
/** For one exam: the hours needed (absent: "Not sure") and "Plan with extra time" (+25%, +50% or +100%; absent: none).
 *  They feed only today's pace sentence, so they are kept beside the plans (settings.examPace), not dated, by plan id
 *  and exam id. */
export interface ExamPace {
  h?: number;
  x?: 25 | 50 | 100;
  /** The day the figures were set (review, 23 Dec): the plan's study from then on is taken off the hours needed. */
  on?: string;
}
export type ExamPaces = Record<string, Record<string, ExamPace>>;
export const MAX_EXAM_HOURS = 5000;
export const EXTRA_TIMES = [25, 50, 100] as const;
/** One exam's figures, cleaned: whole hours from 1 to MAX_EXAM_HOURS, extra time only beside hours. Null: nothing. */
export function cleanPace(raw: unknown): ExamPace | null {
  if (!isObj(raw) || typeof raw.h !== 'number' || !Number.isFinite(raw.h)) return null;
  const h = Math.round(raw.h);
  if (h < 1 || h > MAX_EXAM_HOURS) return null;
  const x = raw.x === 25 || raw.x === 50 || raw.x === 100 ? raw.x : undefined,
    on = date(raw.on);
  return { h, ...(x ? { x } : {}), ...(on ? { on } : {}) };
}
/** settings.examPace, cleaned: sound ids, at most MAX_PLANS plans of MAX_EXAMS exams, sound figures only. */
export function cleanExamPace(raw: unknown): ExamPaces {
  const out: ExamPaces = {};
  if (!isObj(raw)) return out;
  for (const [p, exams] of Object.entries(raw).slice(0, MAX_PLANS * 2)) {
    if (!cleanId(p) || !isObj(exams) || Object.keys(out).length >= MAX_PLANS) continue;
    const one: Record<string, ExamPace> = {};
    for (const [e, v] of Object.entries(exams).slice(0, MAX_EXAMS * 2)) {
      const c = cleanPace(v);
      if (cleanId(e) && c && Object.keys(one).length < MAX_EXAMS) one[e] = c;
    }
    if (Object.keys(one).length) out[p] = one;
  }
  return out;
}

/* ----- block types and practice papers (study round two, 23 Dec) ----- */
/** What kind of study a logged session was (AR 46): optional, counted only in the weekly check. */
export type StudyType = 'read' | 'recall' | 'q' | 'paper';
export const STUDY_TYPES: readonly { v: StudyType; l: string }[] = [
  { v: 'read', l: 'Read' },
  { v: 'recall', l: 'Recall' },
  { v: 'q', l: 'Questions' },
  { v: 'paper', l: 'Timed paper' },
];
export const isStudyType = (v: unknown): v is StudyType => STUDY_TYPES.some((x) => x.v === v);
/** A practice paper, on the day it was done (AR 45): its name and, if given, its score as written ("54/80", "62%"). */
export interface Paper {
  id: string;
  n: string;
  sc?: string;
}
export const MAX_PAPER_NAME = 60;
export const MAX_SCORE = 12;
export const MAX_PAPERS_A_DAY = 10;
/** A day's practice papers, cleaned: a sound id once, a name, a score only as short text. */
export function cleanPapers(raw: unknown): Paper[] {
  const out: Paper[] = [];
  for (const x of Array.isArray(raw) ? raw.slice(0, MAX_PAPERS_A_DAY * 2) : []) {
    if (out.length >= MAX_PAPERS_A_DAY || !isObj(x)) continue;
    const id = cleanId(x.id),
      n = text(x.n, MAX_PAPER_NAME),
      sc = text(x.sc, MAX_SCORE);
    if (id && n && !out.some((p) => p.id === id)) out.push(sc ? { id, n, sc } : { id, n });
  }
  return out;
}

/* ----- topics (study round two, 23 Dec) ----- */
/** A plan's topics (AR 44, minimal): names, each once whatever its case, kept beside the plans (settings.topics), not
 *  dated. A session can name one; reviews follow from those sessions (studyview.ts reviewsFor). */
export type Topics = Record<string, string[]>;
export const MAX_TOPICS = 30;
export const MAX_TOPIC = 40;
/** settings.topics, cleaned: sound plan ids, at most MAX_PLANS of them, MAX_TOPICS names each, each name once. */
export function cleanTopics(raw: unknown): Topics {
  const out: Topics = {};
  if (!isObj(raw)) return out;
  for (const [p, list] of Object.entries(raw).slice(0, MAX_PLANS * 2)) {
    if (!cleanId(p) || !Array.isArray(list) || Object.keys(out).length >= MAX_PLANS) continue;
    const names: string[] = [];
    for (const x of list.slice(0, MAX_TOPICS * 2)) {
      const n = typeof x === 'string' ? text(x, MAX_TOPIC) : '';
      if (n && names.length < MAX_TOPICS && !names.some((y) => y.toLowerCase() === n.toLowerCase())) names.push(n);
    }
    if (names.length) out[p] = names;
  }
  return out;
}

/* ----- shades ----- */
/** A shade not yet used by any plan (the first one when all are). */
export function freeShade(plans: readonly StudyPlan[]): number {
  for (let i = 0; i < SHADES; i++) if (!plans.some((p) => p.shade === i)) return i;
  return plans.length % SHADES;
}
