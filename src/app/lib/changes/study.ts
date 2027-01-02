// Phase L5: changes to the study plans and to study logged with its times. Plan changes save "cfg" and are dated from
// today (the owner's rule: the past never changes; switching a plan between DAILY and WEEKLY applies from today).
// The first change stores the plans: until then they are worked out from the old single target and exam.
import { iso, today as todayNow, uid } from '../../../shared/model/dates.ts';
import { weekAndWeekend } from '../../../shared/model/weektimes.ts';
import {
  MAX_TOPIC,
  MAX_TOPICS,
  cleanPapers,
  isStudyType,
  MAX_PAPER_NAME,
  MAX_SCORE,
  MAX_PAPERS_A_DAY,
  type Paper,
  type StudyType,
  cleanPace,
  cleanStudyPlans,
  type ExamPace,
  type ExamPaces,
  MAX_EXAM_HOURS,
  DEFAULT_PLAN_NAME,
  freeShade,
  MAX_DAY_MIN,
  MAX_MONTH_MIN,
  MAX_EXAMS,
  MAX_PLANS,
  MAX_WEEK_MIN,
  monthShare,
  type StudyExam,
  type StudyPlan,
  type StudyTarget,
  studyPlansOf,
  withStudyPlans,
} from '../../../shared/model/studyplans.ts';
import { cleanDate, cleanSetup, cleanText, cleanTime } from '../../../shared/model/validate.ts';
import type { Settings } from '../../../shared/model/types.ts';
import { cfg, editDay, readDay, save, saveDay } from '../docs.ts';
import { plansOn, studyWindows } from '../studyplans.ts';
import { minutesNow, placedWeek, studyTimes } from '../studyplace.ts';
import { endOf, placeSession, type Session } from '../studylog.ts';
import { dated } from './dated.ts';
import { done, type Outcome, refuse } from './outcome.ts';

/** The plans as they are now, as a copy to change. */
const current = (): StudyPlan[] => JSON.parse(JSON.stringify(studyPlansOf(cfg().settings))) as StudyPlan[];

/**
 * Stores the study plans from today: checked as a saved plan is (validate.ts), with the old single target and exam
 * kept in step (studyplans.ts studyMirrors). Nothing is saved when nothing changed.
 */
export function savePlans(next: readonly StudyPlan[], t = todayNow()): Outcome {
  const clean = cleanStudyPlans(next);
  if (!clean) return refuse('That is not a study plan');
  if (clean.length !== next.length) return refuse('Give each plan a name');
  const s0 = cfg().settings,
    // A monthly target goes with its plan, and stops when the plan is no longer weekly at the month's share.
    month = Object.fromEntries(
      Object.entries(s0.studyMonth ?? {}).filter(([id, m]) => {
        const p = clean.find((x) => x.id === id);
        return !!p && p.target === 'weekly' && p.week === monthShare(m);
      }),
    ),
    s = { ...s0 };
  if (Object.keys(month).length) s.studyMonth = month;
  else delete s.studyMonth;
  const after = withStudyPlans(s, clean, t);
  if (
    JSON.stringify(s0.studyMonth ?? {}) === JSON.stringify(month) &&
    JSON.stringify(s.studyPlans ?? null) === JSON.stringify(clean) &&
    s.studyMin === after.studyMin &&
    s.exam === after.exam &&
    s.examName === after.examName
  )
    return done;
  // Set-up's study follows the plans' days, as set-up places it (re-review 3): a day taken off loses its block. With a
  // study time chosen, a day added gets one at that time; with none chosen, nothing is added and the
  // blocks keep their times (re-review 4).
  const was = minutesNow(cfg()),
    at = studyTimes(cfg());
  dated(() => {
    cfg().settings = noWeekendTime(after);
    cfg().schedule = { ...cfg().schedule, ...placedWeek(cfg(), at ? was : minutesNow(cfg()), at, true) };
  });
  save('cfg');
  return done;
}

/** The settings with set-up's weekend study time taken off once the daily plans' days no longer have both a weekday and
 *  a Saturday or Sunday (review, 31 Dec; flow.ts weekendStudy): an old weekend time never comes back by itself when a
 *  day is added later. */
function noWeekendTime(s: Settings): Settings {
  const st = cleanSetup(s.setup);
  if (st.studyAtWeekend === undefined) return s;
  const days = studyPlansOf(s).flatMap((p) =>
    p.target === 'daily' ? [0, 1, 2, 3, 4, 5, 6].filter((d) => (p.days[d] ?? 0) > 0) : [],
  );
  if (weekAndWeekend(days)) return s;
  const { studyAtWeekend: _, ...rest } = st;
  return { ...s, setup: rest };
}
export interface PlanForm {
  name: string;
  target: StudyTarget;
  /** "Stop at the exam" (set-up audit C13), or false for "Keep going" (kept as picked, review nit); left out, as it
   *  is. */
  untilExam?: boolean;
  /** WEEKLY: the weekdays its week is placed on (set-up audit C12); [] none; left out, as it is. */
  on?: number[];
  /** WEEKLY: minutes a week. */
  week?: number;
  /** DAILY: minutes on each day of the week (0 Sunday); one number for the same every day. */
  days?: number[] | number;
  shade?: number;
}
const daysOf = (v: PlanForm['days'], fallback: number[]): number[] =>
  typeof v === 'number' ? Array.from({ length: 7 }, () => v) : Array.isArray(v) ? v : fallback;
/** The form's problem, if any. */
function check(f: PlanForm, days: number[], week: number): string | null {
  if (!cleanText(f.name, 40).trim()) return 'Give the plan a name';
  if (!(week >= 0 && week <= MAX_WEEK_MIN)) return 'Enter up to 168 hours a week';
  if (days.length !== 7 || days.some((m) => !(m >= 0 && m <= MAX_DAY_MIN))) return 'Enter up to 24 hours a day';
  return null;
}
/** Adds a study plan (from today). Returns its id, or the problem. */
export function addPlan(f: PlanForm, t = todayNow()): Outcome & { id?: string } {
  const plans = current();
  if (plans.length >= MAX_PLANS) return refuse(`Up to ${MAX_PLANS} subjects`);
  const week = Math.round(f.week ?? 0),
    days = daysOf(
      f.days,
      Array.from({ length: 7 }, () => 0),
    ).map(Math.round),
    problem = check(f, days, week);
  if (problem) return refuse(problem);
  const id = `p${uid().slice(1)}`;
  plans.push({
    id,
    name: cleanText(f.name, 40).trim(),
    shade: f.shade ?? freeShade(plans),
    target: f.target,
    week,
    days,
    exams: [],
    ...(f.untilExam ? { untilExam: true as const } : f.untilExam === false ? { goOn: true as const } : {}),
    ...(f.on?.length ? { on: [...f.on].sort() } : {}),
  });
  const o = savePlans(plans, t);
  return o.ok ? { ...o, id } : o;
}
/** Changes a plan's name, colour or target (from today). Switching DAILY and WEEKLY keeps the other figure for later. */
export function editPlan(id: string, f: Partial<PlanForm>, t = todayNow()): Outcome {
  const plans = current(),
    p = plans.find((x) => x.id === id);
  if (!p) return refuse('That plan has gone');
  const days = daysOf(f.days, p.days).map(Math.round),
    week = Math.round(f.week ?? p.week),
    name = f.name ?? p.name,
    problem = check({ name, target: f.target ?? p.target }, days, week);
  if (problem) return refuse(problem);
  Object.assign(p, { name: cleanText(name, 40).trim(), target: f.target ?? p.target, week, days });
  if (f.untilExam === true) {
    p.untilExam = true;
    delete p.goOn;
  } else if (f.untilExam === false) {
    delete p.untilExam;
    p.goOn = true;
  }
  if (f.on?.length) p.on = [...f.on].sort();
  else if (f.on) delete p.on;
  if (f.shade != null) p.shade = f.shade;
  return savePlans(plans, t);
}
/** Removes a plan from today (days gone by keep it, and its study stays logged). */
export function removePlan(id: string, t = todayNow()): Outcome {
  const plans = current();
  if (!plans.some((p) => p.id === id)) return refuse('That plan has gone');
  // A paused plan removed is no longer paused (validate.ts keeps only stored plans' ids).
  if (cfg().settings.pausedPlans?.includes(id)) setPaused(id, false, t);
  // Its exams' hours needed and extra time, and its topics, go with it.
  for (const e of plans.find((p) => p.id === id)?.exams ?? []) setExamPace(id, e.id, {});
  setTopics(id, []);
  return savePlans(
    plans.filter((p) => p.id !== id),
    t,
  );
}
/** Pauses a plan from today, or picks it up again (ranked list 7, 17 Dec): no target, pace, reminders or proposed
 *  study while paused. Its exams, history and study logged are kept, and days gone by read as they did. */
export function setPaused(id: string, on: boolean, t = todayNow()): Outcome {
  const plans = current();
  if (!plans.some((p) => p.id === id)) return refuse('That plan has gone');
  const s = cfg().settings,
    was = s.pausedPlans ?? [];
  if (was.includes(id) === on) return done;
  const paused = on ? [...was, id] : was.filter((x) => x !== id),
    base = { ...s };
  if (paused.length) base.pausedPlans = paused;
  else delete base.pausedPlans;
  const after = withStudyPlans(base, cleanStudyPlans(plans) ?? plans, t);
  dated(() => {
    cfg().settings = after;
  });
  save('cfg');
  return done;
}
/**
 * A plan's monthly target (owner, 18 Dec), or none (`month` null: the plan stays weekly at its weekly share). The plan
 * is stored as weekly with the month's weekly share, so the planner and an older app treat it the same; the month
 * figure is kept beside it. One dated change, from today.
 */
export function setStudyMonth(id: string, month: number | null, t = todayNow()): Outcome {
  const plans = current(),
    p = plans.find((x) => x.id === id);
  if (!p) return refuse('That plan has gone');
  const m = month == null ? null : Math.round(month);
  if (m != null && !(m >= 1 && m <= MAX_MONTH_MIN)) return refuse('Enter up to 200 hours a month');
  const s = cfg().settings,
    was = { ...(s.studyMonth ?? {}) };
  if (m == null && !(id in was)) return done;
  if (m != null && was[id] === m && p.target === 'weekly' && p.week === monthShare(m)) return done;
  if (m == null) delete was[id];
  else {
    was[id] = m;
    p.target = 'weekly';
    p.week = monthShare(m);
  }
  const base = { ...s };
  if (Object.keys(was).length) base.studyMonth = was;
  else delete base.studyMonth;
  const after = withStudyPlans(base, cleanStudyPlans(plans) ?? plans, t);
  dated(() => {
    cfg().settings = after;
  });
  save('cfg');
  return done;
}
/** Adds an exam to a plan, or changes one (`examId`). The name may be empty: the exam is then shown by the plan's.
 *  Returns the exam's id with the outcome. */
export function saveExam(
  planId: string,
  name: string,
  rawDate: string,
  examId?: string,
  t = todayNow(),
): Outcome & { id?: string } {
  const plans = current(),
    p = plans.find((x) => x.id === planId),
    date = cleanDate(rawDate);
  if (!p) return refuse('That plan has gone');
  if (!date) return refuse('Pick a date');
  const e: StudyExam = { id: examId ?? `e${uid().slice(1)}`, name: cleanText(name, 40).trim(), date };
  const i = examId ? p.exams.findIndex((x) => x.id === examId) : -1;
  if (examId && i < 0) return refuse('That exam has gone');
  if (i < 0 && p.exams.length >= MAX_EXAMS) return refuse(`Up to ${MAX_EXAMS} exams a plan`);
  if (i >= 0) p.exams[i] = e;
  else p.exams.push(e);
  p.exams.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const o = savePlans(plans, t);
  return o.ok ? { ...o, id: e.id } : o;
}
/** What is wrong with an exam's hours needed, checked before anything is saved; null when nothing. */
export const paceProblem = (pace: ExamPace): Outcome | null =>
  pace.h != null && Number.isFinite(pace.h) && Math.round(pace.h) > MAX_EXAM_HOURS
    ? refuse(`Enter up to ${MAX_EXAM_HOURS} hours`)
    : null;
/**
 * An exam's hours needed and "Plan with extra time" (study round two): `pace.h` absent or under 1 is "Not sure", and
 * clears both. Not dated (only today's pace sentence reads them), so no plan figure and no day gone by changes.
 */
export function setExamPace(planId: string, examId: string, pace: ExamPace, t = todayNow()): Outcome {
  const bad = paceProblem(pace);
  if (bad) return bad;
  const s = cfg().settings,
    all = JSON.parse(JSON.stringify(s.examPace ?? {})) as ExamPaces,
    one = { ...(all[planId] ?? {}) },
    was = one[examId],
    clean = cleanPace({ ...pace, on: undefined });
  // The same figures keep the day they were set; new ones are from today (review: study since then is taken off).
  if (clean) one[examId] = { ...clean, on: was && was.h === clean.h && was.x === clean.x && was.on ? was.on : t };
  else delete one[examId];
  if (Object.keys(one).length) all[planId] = one;
  else delete all[planId];
  if (JSON.stringify(all) === JSON.stringify(s.examPace ?? {})) return done;
  if (Object.keys(all).length) s.examPace = all;
  else delete s.examPace;
  save('cfg');
  return done;
}
export function removeExam(planId: string, examId: string, t = todayNow()): Outcome {
  const plans = current(),
    p = plans.find((x) => x.id === planId);
  if (!p?.exams.some((e) => e.id === examId)) return refuse('That exam has gone');
  p.exams = p.exams.filter((e) => e.id !== examId);
  // Its hours needed and extra time go with it.
  setExamPace(planId, examId, {});
  return savePlans(plans, t);
}
/** The study timer's 25/5 mode, remembered for the next session (not dated: it changes no figure). */
export function setPom(on: boolean): void {
  const s = cfg().settings;
  if (!!s.pom === on) return;
  if (on) s.pom = true;
  else delete s.pom;
  save('cfg');
}

/** The timer's preset with breaks (study round two): 15, 25 or 45 minutes of study; 25, the default, is not stored. */
export function setPomLen(len: 15 | 25 | 45): void {
  const s = cfg().settings;
  if ((s.pomLen ?? 25) === len) return;
  if (len === 25) delete s.pomLen;
  else s.pomLen = len;
  save('cfg');
}
/** "Hide the clock" on the running timer, remembered (not dated). */
export function setHideClock(on: boolean): void {
  const s = cfg().settings;
  if (!!s.hideClock === on) return;
  if (on) s.hideClock = true;
  else delete s.hideClock;
  save('cfg');
}

/** The name a session of its own takes: its plan's on that day. */
export const planName = (day: string, p?: string): string => {
  const plans = plansOn(day);
  return (plans.find((x) => x.id === p) ?? plans[0])?.name ?? DEFAULT_PLAN_NAME;
};
/** Logs a session on a day where it belongs (studylog.ts placeSession). Returns where it went, or null when the day
 *  is too full for a row of its own. */
export function logSession(
  day: string,
  ses: Session,
  endRun = false,
): { to: 'block' | 'extra' | 'session'; id: string } | null {
  const rec = { ...readDay(day) };
  // The timer that ran it stops in the same save.
  if (endRun) delete rec.run;
  const placed = placeSession(rec, ses, studyWindows(day), planName(day, ses.p));
  if (!placed) return null;
  const r = editDay(day);
  for (const k of Object.keys(r)) delete r[k as keyof typeof r];
  Object.assign(r, placed.day);
  saveDay(day);
  return { to: placed.to, id: placed.id };
}
/**
 * "Log time": study done on a day, from `start` (HH:MM) for `m` minutes, for a plan and subject. Like the timer (the
 * owner's call, L5 r1 #7), it attaches to the planned block of its plan it overlaps, always adding to what the block
 * holds; outside any block it is a row of its own at those times. Refuses a time out of range, study today that would
 * end after now (`nowMs`, L5 r1 #13), or a full day.
 */
export function logStudy(
  day: string,
  m: number,
  start: string,
  p?: string,
  sub?: string,
  nowMs: number = Date.now(),
  /** Study round two: what kind of study it was, and its plan's topic. */
  tags: SessionTags = {},
): Outcome {
  if (!Number.isFinite(m) || m < 1 || m > 1440) return refuse('Enter between 1 minute and 24 hours.');
  const s = cleanTime(start);
  if (!s) return refuse('Enter a start time');
  const now = new Date(nowMs),
    [h = 0, mi = 0] = s.split(':').map(Number);
  if (day === iso(now) && h * 60 + mi + Math.round(m) > now.getHours() * 60 + now.getMinutes())
    return refuse('That would end after now. Pick an earlier start or fewer minutes.');
  const ses: Session = { s, e: endOf(s, m), m: Math.round(m) };
  if (p && plansOn(day).some((x) => x.id === p)) ses.p = p;
  const sb = cleanText(sub ?? '', 40).trim();
  if (sb) ses.sub = sb;
  if (isStudyType(tags.ty)) ses.ty = tags.ty;
  const tp = cleanText(tags.tp ?? '', MAX_TOPIC).trim();
  if (tp) ses.tp = tp;
  return logSession(day, ses) ? done : refuse('That day is full. Remove something added to it first.');
}

/* ----- practice papers (study round two, AR 45) ----- */
export interface PaperForm {
  n: string;
  /** The day it was done, YYYY-MM-DD: not after today. */
  d: string;
  sc?: string;
}
/**
 * Logs a practice paper on the day it was done, or changes one (`was`: where it is now, by day and id). Moved to
 * another day, it leaves the first. A plain log: a name, a date and a score as written; nothing reads it but the list.
 */
export function savePaper(f: PaperForm, was?: { day: string; id: string }, t = todayNow()): Outcome {
  const n = cleanText(f.n, MAX_PAPER_NAME).trim(),
    sc = cleanText(f.sc ?? '', MAX_SCORE).trim(),
    d = cleanDate(f.d);
  if (!n) return refuse('Give the paper a name');
  if (!d) return refuse('Pick a date');
  if (d > t) return refuse('A paper can be logged once it is done');
  const old = was ? (readDay(was.day).pp ?? []).find((x) => x.id === was.id) : undefined;
  if (was && !old) return refuse('That paper has gone');
  const id = old?.id ?? uid(),
    paper: Paper = sc ? { id, n, sc } : { id, n },
    here = (readDay(d).pp ?? []).filter((x) => x.id !== id);
  if (!old || was?.day !== d) {
    if (here.length >= MAX_PAPERS_A_DAY) return refuse(`Up to ${MAX_PAPERS_A_DAY} papers a day`);
    if (was) dropPaper(was.day, id);
    editDay(d).pp = cleanPapers([...here, paper]);
  } else editDay(d).pp = (readDay(d).pp ?? []).map((x) => (x.id === id ? paper : x));
  saveDay(d);
  return done;
}
function dropPaper(day: string, id: string): void {
  const left = (readDay(day).pp ?? []).filter((x) => x.id !== id),
    r = editDay(day);
  if (left.length) r.pp = left;
  else delete r.pp;
  saveDay(day);
}
/** Removes a practice paper from its day. */
export function removePaper(day: string, id: string): Outcome {
  if (!(readDay(day).pp ?? []).some((x) => x.id === id)) return refuse('That paper has gone');
  dropPaper(day, id);
  return done;
}

/* ----- topics (study round two, AR 44) ----- */
/** What a session may say about itself: its kind and its plan's topic. */
export interface SessionTags {
  ty?: StudyType;
  tp?: string;
}
/** A plan's topics as they are. */
export const topicsOf = (planId: string): string[] => cfg().settings.topics?.[planId] ?? [];
function setTopics(planId: string, list: string[]): void {
  const s = cfg().settings,
    all = { ...(s.topics ?? {}) };
  if (!list.length && !(planId in all)) return;
  if (list.length) all[planId] = list;
  else delete all[planId];
  if (Object.keys(all).length) s.topics = all;
  else delete s.topics;
  save('cfg');
}
/** Adds a topic to a plan (not dated: sessions logged keep the topic they named). */
export function addTopic(planId: string, raw: string): Outcome {
  if (!current().some((p) => p.id === planId)) return refuse('That plan has gone');
  const n = cleanText(raw, MAX_TOPIC).trim(),
    list = topicsOf(planId);
  if (!n) return refuse('Give the topic a name');
  if (list.some((x) => x.toLowerCase() === n.toLowerCase())) return refuse('That topic is there already');
  if (list.length >= MAX_TOPICS) return refuse(`Up to ${MAX_TOPICS} topics a plan`);
  setTopics(planId, [...list, n]);
  return done;
}
/** Takes a topic off a plan. Sessions logged on it keep its name. */
export function removeTopic(planId: string, name: string): void {
  setTopics(
    planId,
    topicsOf(planId).filter((x) => x !== name),
  );
}
