// Phase L2: each area's own set-up, run in place on its tab the first time it is opened (Planner's on Plan week). The
// answers start from what the plan has (setup.ts answersFor), so finishing with nothing changed changes nothing. Each
// part goes through the change it would go through in Settings, so it is dated from today like any other change; the
// caller (actions.ts) takes one Undo for the whole set-up.
import { kcalCheck, kcalCheckText, kcalStopText } from '../kcalfloor.ts';
import { kcalRuleNow } from '../noloss.ts';
import { defaultCardio } from '../../../shared/model/cardio.ts';
import { today as todayNow, uid, wkStart } from '../../../shared/model/dates.ts';
import { weeksOf } from '../../../shared/model/goals.ts';
import { cleanName } from '../../../shared/model/validate.ts';
import type { Block, NumSetting, SetupArea } from '../../../shared/model/types.ts';
import { goalsState } from '../coaching.ts';
import { cfg, save } from '../docs.ts';
import { dietNow, setDiet, setSuggestions, suggestionsOn } from '../diet.ts';
import { exerciseOf } from '../../../shared/model/exerciseplan.ts';
import { inSessionOrder } from '../../../shared/model/gymdays.ts';
import { freshIdeas } from '../ideas.ts';
import {
  defaultAnswers,
  hasWorkBlocks,
  plannerFrom,
  plannerNext,
  type PlannerAnswers,
  type SetupAnswers,
  wakeBed,
} from '../setup.ts';
import { areaOn, liftsNow, setupOf } from '../areas.ts';
import { cleanAnswers } from '../../../shared/model/trainer.ts';
import { cleanWork, tidyWork, workProblem } from '../../../shared/model/work.ts';
import { workNow } from '../workplan.ts';
import { studyPlans } from '../studyplans.ts';
import { monthShare } from '../../../shared/model/studyplans.ts';
import { commit, dated } from './dated.ts';
import * as goalsCh from './goals.ts';
import * as exCh from './exercise.ts';
import { done, type Outcome, refuse } from './outcome.ts';
import * as plan from './plan.ts';
import * as studyCh from './study.ts';

/** Monday first, as the week is shown. */
const WEEK = [1, 2, 3, 4, 5, 6, 0] as const;
type Act = NonNullable<SetupAnswers['cardioAct']>;
const isAct = (v: unknown): v is Act => v === 'run' || v === 'cycle' || v === 'swim' || v === 'row';
/** The activity the cards and Settings show for a cardio plan (its first one Set-up can name, else Run). */
export const shownAct = (acts: readonly string[] | undefined): Act => acts?.find(isAct) ?? 'run';

/** Set-up's answers as the plan has them now: what each area's card starts from. Each set-up compares the answers
 *  with these and changes only what differs, so Done with nothing changed writes no change at all, and what a card
 *  can't show (each day's own study minutes, a second cardio activity) stays as it is unless its field changes. */
export function answersNow(t = todayNow()): SetupAnswers {
  const c = cfg(),
    s = c.settings,
    d0 = defaultAnswers(),
    g = goalsState(t).goals.training,
    dated = g.kind === 'dated' && g.end >= t,
    p = studyPlans()[0],
    exam = p?.exams.find((e) => e.date >= t),
    cardio = exerciseOf(c).plan?.cardio,
    daily = p?.target === 'daily',
    most = p ? Math.max(0, ...p.days) : 0;
  return {
    ...d0,
    track: { ...s.track },
    planner: areaOn('planner', c),
    lifts: s.lifts,
    // The class as it is, even one still called "Class" (a plan's default name). Only a new plan's unused default
    // (no classes) shows as none.
    className: s.pilates || s.className !== 'Class' ? s.className : '',
    classes: s.pilates,
    steps: s.show.steps === false ? 0 : s.steps,
    trainer: c.trainer ? cleanAnswers(c.trainer) : null,
    split: null,
    dated,
    weeks: dated ? weeksOf(g) : d0.weeks,
    cardio: cardio?.perWeek ?? 0,
    cardioAct: shownAct(cardio?.acts),
    planName: p?.name ?? 'Study',
    studyTarget: daily ? 'daily' : 'weekly',
    studyHours: p ? p.week / 60 : s.studyMin,
    dailyMins: daily && most ? most : 60,
    studyDays: daily ? WEEK.filter((d) => (p?.days[d] ?? 0) > 0) : d0.studyDays,
    exam: exam?.date ?? '',
    examName: exam?.name ?? '',
    // Phase L5: the plan's other exams to come, so Done leaves them as they are.
    moreExams: (p?.exams ?? []).filter((e) => e.date >= t && e !== exam).map((e) => ({ name: e.name, date: e.date })),
    kcal: s.kcal,
    protein: s.protein,
    carbs: s.carbs,
    fat: s.fat,
    fibre: s.fibre,
    weighDays: [...s.weighDays],
    diet: dietNow(c),
    mealIdeas: suggestionsOn(c, t),
  };
}

/** A number setting, only when it differs (so a set-up left as it was records no change). */
function num(k: NumSetting, v: number, o: { lowOk?: boolean } = {}): void {
  if (Number.isFinite(v) && cfg().settings[k] !== v) plan.setNumSetting(k, String(v), o);
}

/** The weeks training runs for now (0: ongoing). */
function trainingWeeks(t: string): number {
  const g = goalsState(t).goals.training;
  return g.kind === 'dated' && g.end >= t ? weeksOf(g) : 0;
}

/**
 * Exercise: the split picker's (or the personal trainer's) split, else workouts a week, the class, how
 * long training runs, an optional cardio plan, and steps a day.
 */
export function setUpExercise(a: SetupAnswers, t = todayNow()): Outcome {
  const weeks = a.dated ? a.weeks : 0;
  let programme = false;
  if (a.trainer && a.split) {
    const o = goalsCh.applySplit(a.trainer, a.split, weeks, t, a.weekdays);
    if (!o.ok) return o;
    // Phase L4: every split writes its workouts a week itself.
    programme = true;
  } else if (weeks !== trainingWeeks(t)) {
    const o = goalsCh.setTrainingWeeks(weeks, t);
    if (!o.ok) return o;
  }
  // A ready-made programme sets the workouts a week itself.
  if (!programme) num('lifts', Math.max(0, Math.min(7, Math.round(a.lifts))));
  const cls = a.className.trim();
  if (cls && cls !== cfg().settings.className) plan.setTextSetting('className', cls);
  num('pilates', cls ? Math.max(0, Math.min(7, Math.round(a.classes))) : 0);
  // 0 leaves steps out (the row goes from Today); the target is kept for when they come back.
  const steps = Math.max(0, Math.round(a.steps));
  if (steps) num('steps', steps);
  if ((cfg().settings.show.steps !== false) !== steps > 0) plan.toggleShow('steps');
  const o = setCardio(a.cardio ?? 0, a.cardioAct ?? 'run', t);
  if (!o.ok) return o;
  plan.setUpDone('exercise');
  return done;
}

/** A daily step goal from set-up's Habits (owner, 18 Dec: steps moved there from Exercise): the goal, and the steps row
 *  shown. */
export function setStepGoal(n: number): Outcome {
  const v = Math.round(n);
  if (!(v >= 500 && v <= 30000)) return { ok: false, problem: 'Set a step goal between 500 and 30,000' };
  num('steps', v);
  if (cfg().settings.show.steps === false) plan.toggleShow('steps');
  return done;
}

/** One subject from set-up's Study (owner, 18 Dec): a plan with a daily, weekly or monthly target and an optional exam. */
export interface SubjectAnswers {
  /** The plan it is, once there is one. */
  id?: string;
  name: string;
  target: 'daily' | 'weekly' | 'monthly';
  /** Minutes: on each study day (daily), a week or a month. */
  mins: number;
  /** Daily: the study days (0 Sunday). */
  days: number[];
  /** YYYY-MM-DD, or ''. */
  exam: string;
  /** As it came back from the plan, unchanged: the plan is left exactly as it is (its own minutes each day, its other
   *  exams, a pause). */
  same?: boolean;
}
/**
 * Set-up's subjects (owner, 18 Dec: several study plans in set-up, "1 hour a day on DevOps and 3 hours a week on AWS").
 * The first is the plan every plan starts with; the rest are added, or changed when set up already. A subject taken
 * off again goes (`gone`: plans this flow added). A monthly target is kept as its weekly share with the month beside it.
 * Returns the plan ids in order, or the problem.
 */
export function setUpSubjects(
  subs: readonly SubjectAnswers[],
  gone: readonly string[],
  t = todayNow(),
  /** Days and times (26 Dec): the time each study day starts ('' none); left out, set-up's blocks keep theirs. */
  at?: string,
): Outcome & { ids?: string[] } {
  const ids: string[] = [],
    // Each plan's minutes on each day before this save (none on Study's first set-up): a day set-up put study on
    // before is only put on again when its time changes, so a block the person deleted stays deleted.
    was = new Map(
      setupOf().todo.includes('study')
        ? []
        : studyPlans().map((p) => [p.id, p.target === 'daily' ? [...p.days] : []] as const),
    );
  let followed = false;
  // The plan every plan starts with is taken by the first subject only on a first set-up (no subject is a plan yet,
  // and none was taken off), never by a new subject once others are plans (review, 18 Dec).
  const takeFirst = !subs.some((x) => x.id) && !gone.length;
  for (const [i, x] of subs.entries()) {
    const kept = x.id ? studyPlans().find((p) => p.id === x.id) : undefined;
    if (kept && x.same) {
      ids.push(kept.id);
      continue;
    }
    const name = cleanName(x.name) || 'Study',
      mins = Math.max(0, Math.round(x.mins)),
      daily = x.target === 'daily',
      week = x.target === 'monthly' ? monthShare(mins) : x.target === 'weekly' ? mins : undefined,
      days = Array.from({ length: 7 }, (_, d) => (x.days.includes(d) ? mins : 0)),
      form: studyCh.PlanForm = {
        name,
        target: daily ? 'daily' : 'weekly',
        ...(daily ? { days } : { week: week ?? 0 }),
      },
      had = kept || (i === 0 && takeFirst ? studyPlans()[0] : undefined);
    let id = had?.id;
    if (had) {
      const same =
        had.name === name &&
        had.target === form.target &&
        (daily ? JSON.stringify(days) === JSON.stringify(had.days) : week === had.week);
      if (!same) {
        const o = studyCh.editPlan(had.id, form, t);
        if (!o.ok) return o;
      }
    } else {
      const o = studyCh.addPlan(form, t);
      if (!o.ok) return o;
      id = o.id;
    }
    if (!id) return refuse('That plan has gone');
    const m = studyCh.setStudyMonth(id, x.target === 'monthly' ? mins : null, t);
    if (!m.ok) return m;
    const p = studyPlans().find((y) => y.id === id),
      first = p?.exams.find((e) => e.date >= t);
    if (x.exam && (!first || first.date !== x.exam)) {
      const o = studyCh.saveExam(id, first?.name ?? '', x.exam, first?.id, t);
      if (!o.ok) return o;
      followed = true;
    } else if (!x.exam && first) {
      // The exam date cleared: that exam goes (its past and other exams stay).
      const o = studyCh.removeExam(id, first.id, t);
      if (!o.ok) return o;
      followed = true;
    }
    ids.push(id);
  }
  // Subjects taken off go, once the ones kept are saved, so at least one plan is always left.
  for (const id of gone)
    if (!ids.includes(id) && studyPlans().some((p) => p.id === id) && studyPlans().length > 1) {
      const o = studyCh.removePlan(id, t);
      if (!o.ok) return o;
    }
  // The study goal follows the exams, as when an exam changes in Settings (only when one changed).
  if (followed) goalsCh.followExam(t);
  // The time chosen is kept (review S1), so the Times row, the Study page and later moves use it, not a block's.
  if (at !== undefined) plan.setStudyAt(at);
  placeStudy(was, at);
  plan.setUpDone('study');
  return { ...done, ids };
}

const toMins = (t: string): number => {
  const [h = 0, m = 0] = t.split(':').map(Number);
  return h * 60 + m;
};
const hhmmOf = (n: number): string => {
  const x = Math.max(0, Math.min(23 * 60 + 59, n));
  return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
};
/** The workouts at a time on a weekday, as [start, end] minutes, in order: its gym blocks and the timed set sessions
 *  (a fixed session on that day, or a walk or an Other with that day; an hour when no length is given). */
function busyOn(weekday: number, day: readonly Block[]): [number, number][] {
  const cardio = exerciseOf(cfg()).plan?.cardio,
    span = (at: string, m: number | undefined): [number, number] => [toMins(at), toMins(at) + (m || 60)];
  return [
    ...day.filter((b) => b.kind === 'gym' && b.s && b.e).map((b): [number, number] => [toMins(b.s), toMins(b.e)]),
    ...(cardio?.fixed ?? []).filter((x) => !x.any && x.day === weekday && x.at).map((x) => span(x.at ?? '', x.mins)),
    ...(cardio?.extra ?? []).filter((x) => x.days.includes(weekday) && x.at).map((x) => span(x.at ?? '', x.mins)),
  ].sort((a, b) => a[0] - b[0]);
}
/**
 * Days and times: study's time on a day for `m` minutes from `at` (owner, 26 Dec: workouts and study never overlap).
 * Clear of every workout, it stays at `at`. Otherwise it goes after the workouts it runs into (after the last, when one
 * follows another), so long as it ends by bedtime; else before them, from waking; else it has no time that day (null).
 */
function studyAt(at: string, m: number, weekday: number, day: readonly Block[]): { s: string; e: string } | null {
  const busy = busyOn(weekday, day),
    { wake, bed } = wakeBed(day),
    first = wake ? toMins(wake) : 0,
    last = bed && toMins(bed) > first ? toMins(bed) : 24 * 60 - 1,
    hits = (s: number): [number, number] | undefined => busy.find(([a, b]) => s < b && a < s + m),
    asked = toMins(at);
  // As chosen, when clear of the workouts and over by midnight (no block is cut short).
  if (!hits(asked) && asked + m <= 24 * 60 - 1) return { s: at, e: hhmmOf(asked + m) };
  let after = asked;
  for (let h = hits(after); h; h = hits(after)) after = h[1];
  if (after + m <= last) return { s: hhmmOf(after), e: hhmmOf(after + m) };
  let before = (hits(asked)?.[0] ?? asked) - m;
  for (let h = hits(before); h; h = hits(before)) before = h[0] - m;
  if (before >= first) return { s: hhmmOf(before), e: hhmmOf(before + m) };
  return null;
}

/**
 * Each daily subject's time on each of its days, as a study block (Fable's review M6, capture 098: set-up made the
 * study plans but never put study on the week, so Today, the week chart and Your Monday had none). With Just the days
 * no time is asked, so none is made up: the block holds the minutes and its plan, marked as set-up's (`by`). With Days
 * and times (26 Dec, `at`) each block starts at the study time, or when a workout on the day ends. Left out, a block
 * keeps the time it has. Only set-up's blocks follow the subject's days and minutes, and go with it; every other block
 * (the person's own, or one from an older app) is left exactly as it is. A day with a study block for the plan gets
 * none; a day whose minutes are as they were (`was`, the minutes each plan had on each day) gets none either, so one
 * deleted stays deleted. Dated from today, so days gone by read as before.
 */
function placeStudy(was: ReadonlyMap<string, readonly number[]>, at?: string): void {
  const plans = studyPlans(),
    first = plans[0]?.id,
    mine = (b: Block): boolean => b.kind === 'study' && b.by === 'setup' && !!b.p,
    next: Record<number, Block[]> = {};
  for (let day = 0; day < 7; day++) {
    const list = cfg().schedule[day] ?? [],
      out: Block[] = [],
      // Its time: at the study time (Days and times), kept as it is (left out), or none.
      when = (b: Pick<Block, 's'> | null, m: number): { s: string; e: string } =>
        at === undefined
          ? b?.s
            ? { s: b.s, e: hhmmOf(toMins(b.s) + m) }
            : { s: '', e: '' }
          : at
            ? (studyAt(at, m, day, list) ?? { s: '', e: '' })
            : { s: '', e: '' };
    for (const b of list) {
      if (!mine(b)) {
        out.push(b);
        continue;
      }
      const p = plans.find((x) => x.id === b.p),
        m = p && p.target === 'daily' ? (p.days[day] ?? 0) : 0;
      // Gone, weekly now, off this day or a second one for the same plan: it goes.
      if (!p || !m || out.some((x) => mine(x) && x.p === b.p)) continue;
      const w = when(b, m);
      out.push(b.m === m && b.label === p.name && b.s === w.s && b.e === w.e ? b : { ...b, m, label: p.name, ...w });
    }
    for (const p of plans) {
      const m = p.target === 'daily' ? (p.days[day] ?? 0) : 0;
      if (!m || m === was.get(p.id)?.[day]) continue;
      if (out.some((b) => b.kind === 'study' && (b.p === p.id || (!b.p && p.id === first)))) continue;
      out.push({ id: uid(), ...when(null, m), label: p.name, kind: 'study', m, p: p.id, by: 'setup' });
    }
    next[day] = out;
  }
  const sc = cfg().schedule,
    same = [0, 1, 2, 3, 4, 5, 6].every((d) => JSON.stringify(next[d]) === JSON.stringify(sc[d] ?? []));
  if (same) return;
  dated(() => {
    cfg().schedule = { ...cfg().schedule, ...next };
  });
  save('cfg');
}

/**
 * Set-up's study blocks moved again from the study time chosen (review of 26 Dec, must-fix 2): after the workouts move
 * (a new gym time, other gym days, set sessions), so study never sits on one. Only set-up's own blocks, and none added.
 * Nothing without a study time chosen.
 */
export function restudy(): void {
  const at = setupOf().studyAt;
  if (!at) return;
  placeStudy(new Map(studyPlans().map((p) => [p.id, p.target === 'daily' ? [...p.days] : []] as const)), at);
}

/**
 * Days and times switched on (owner, 26 Dec): Your week on with its usual wake and bed where the week has none, set up
 * already so set-up never asks them; changeable in Settings › Your week. No work is assumed: Work blocks or work hours
 * the week already has stay, and none are added. Gym and study blocks are left as they are.
 */
export function usualTimes(): Outcome {
  const c = cfg(),
    p = plannerFrom(c.schedule),
    // Work blocks already on the week stay as they are (plannerNext keeps them); none are made up.
    hasWork = hasWorkBlocks(c.schedule);
  plan.setPlanner(true);
  dated(() => {
    cfg().settings.setup = { ...setupOf(), times: true };
  });
  const next = plannerNext(
    cfg().schedule,
    { ...p, workDays: hasWork ? p.workDays : [], gymDays: [], gymWeekday: '', gymWeekend: '', gymMins: 0 },
    false,
  );
  if (JSON.stringify(next) !== JSON.stringify(cfg().schedule)) {
    dated(() => {
      cfg().schedule = next;
    });
    save('cfg');
  }
  plan.setUpDone('planner');
  return done;
}

/** "You have 2 fixed sessions": why sessions a week can't go lower. */
export const fixedText = (n: number): string => `You have ${n} fixed ${n === 1 ? 'session' : 'sessions'}`;
/** The cardio plan's fixed sessions now (the lowest sessions a week can be), 0 with none. */
export const fixedNow = (): number => exerciseOf(cfg()).plan?.cardio?.fixed.length ?? 0;

/** The cardio plan's sessions a week and activity (0: no cardio plan). Everything else in a plan already there is
 *  kept, its activities too unless the activity shown changes; a new one starts from the usual plan (cardio.ts
 *  defaultCardio). */
export function setCardio(perWeek: number, act: Act, t = todayNow()): Outcome {
  const { plan: ex, readOnly } = exerciseOf(cfg()),
    cur = ex?.cardio ?? null,
    n = Math.max(0, Math.min(7, Math.round(perWeek)));
  if (!n && !cur) return done;
  const acts = cur && act === shownAct(cur.acts) ? cur.acts : [act];
  if (cur && cur.perWeek === n && acts === cur.acts) return done;
  if (readOnly) return refuse('This plan was changed on a newer version of the app. Update it here first.');
  if (!n) return exCh.saveCardio(null, t);
  const base = cur ?? defaultCardio(t);
  // Never fewer than the fixed sessions, and never raised quietly: refused with the reason (as the cardio plan's own
  // "Runs a week" sheet, which offers no fewer).
  if (n < base.fixed.length) return refuse(fixedText(base.fixed.length));
  return exCh.saveCardio({ ...base, from: base.from || wkStart(t), perWeek: n, acts }, t);
}

/**
 * Study: the first study plan's name and target (daily on chosen days, or weekly), and its exam when one is given (an
 * exam already there is moved, never added twice), and any more exams (Phase L5). The study goal follows the exam.
 */
export function setUpStudy(a: SetupAnswers, t = todayNow()): Outcome {
  const p = studyPlans()[0];
  if (!p) return refuse('That plan has gone');
  const was = answersNow(t),
    daily = a.studyTarget === 'daily',
    each = Math.max(0, Math.round(a.dailyMins ?? 0)),
    // Minutes left as they were keep each day's own (a plan can have different minutes on each day); a day newly
    // chosen gets the minutes shown, and new minutes go on every day chosen.
    keepMins = each === was.dailyMins && p.target === 'daily',
    days = Array.from({ length: 7 }, (_, d) =>
      a.studyDays.includes(d) ? (keepMins && (p.days[d] ?? 0) > 0 ? (p.days[d] ?? 0) : each) : 0,
    ),
    week = a.studyHours === was.studyHours ? p.week : Math.round(Math.max(0, a.studyHours) * 60);
  const form: Partial<studyCh.PlanForm> = {
    // The name as the card showed it (the plan's own) is kept as it is: cleaning it again could "change" a name stored
    // before names were cleaned this way (a line separator, a bidi control), and Done would rename the plan.
    name: a.planName === was.planName ? p.name : cleanName(a.planName) || p.name || 'Study',
    target: daily ? 'daily' : 'weekly',
    ...(daily ? { days } : { week }),
  };
  const same =
    form.name === p.name &&
    form.target === p.target &&
    (daily ? JSON.stringify(days) === JSON.stringify(p.days) : week === p.week);
  if (!same) {
    const o = studyCh.editPlan(p.id, form, t);
    if (!o.ok) return o;
  }
  const name = a.examName.trim();
  if (a.exam && (a.exam !== was.exam || name !== was.examName.trim())) {
    const first = studyPlans()[0]?.exams.find((e) => e.date >= t);
    if (!first || first.date !== a.exam || first.name !== name) {
      const o = studyCh.saveExam(p.id, name, a.exam, first?.id, t);
      if (!o.ok) return o;
    }
    // The study goal follows the exam, as it does when the exam changes in Settings.
    goalsCh.followExam(t);
  }
  // Phase L5: more exams (Part A and Part B), each added once: one already there with that name and date is kept.
  let added = false;
  for (const x of a.moreExams ?? []) {
    const name = x.name.trim();
    if (!x.date || studyPlans()[0]?.exams.some((e) => e.date === x.date && e.name === name)) continue;
    const o = studyCh.saveExam(p.id, name, x.date, undefined, t);
    if (!o.ok) return o;
    added = true;
  }
  // The study goal follows the exams only when one was added (L2 r1: Done with nothing changed changes nothing).
  if (added) goalsCh.followExam(t);
  plan.setUpDone('study');
  return done;
}

/** Diet: the diet type, meal suggestions, how food is logged, the day's targets and the weigh-in days. */
export function setUpDiet(a: SetupAnswers, t = todayNow()): Outcome {
  // Calorie floors (17 Dec): a new target is refused under the floor, and under the lowest suggested is asked about
  // first. Checked before anything is saved; a plan already under the floor and left as it is goes through.
  if (Number.isFinite(a.kcal) && a.kcal !== cfg().settings.kcal) {
    const sex = cfg().settings.sex,
      r = kcalRuleNow(t),
      c = kcalCheck(a.kcal, sex, r);
    if (c === 'stop') return refuse(kcalStopText(sex, r));
    if (c === 'check' && a.kcalOk !== a.kcal) return refuse(kcalCheckText(a.kcal, sex, r));
  }
  const was = answersNow(t);
  let ideas = false;
  if (a.diet && a.diet !== was.diet) {
    const r = setDiet(cfg(), a.diet, t);
    if (!r.ok) return refuse(r.problem);
    commit(r);
    ideas = true;
  }
  if (suggestionsOn(cfg(), t) !== (a.mealIdeas !== false)) {
    commit(setSuggestions(cfg(), a.mealIdeas !== false, t));
    ideas = true;
  }
  if (a.track.food !== 'off' && a.track.food !== cfg().settings.track.food) plan.setTrack({ food: a.track.food });
  if (a.track.kcal !== cfg().settings.track.kcal) plan.setTrack({ kcal: a.track.kcal });
  for (const k of ['kcal', 'protein', 'carbs', 'fat', 'fibre'] as const) num(k, a[k], { lowOk: a.kcalOk === a.kcal });
  // The calculator's answers (17 Dec): kept, or cleared, when the targets came from it.
  if (a.calcKept !== undefined) plan.setCalc(a.calcKept);
  if (cfg().settings.track.weight) plan.setWeighDays(a.weighDays);
  // The ideas follow a new diet or suggestions switched on; left as they were, today's ideas stay as they are.
  if (ideas) freshIdeas();
  plan.setUpDone('diet');
  return done;
}

/** Planner: waking, bedtime, work, and (with Exercise on) the gym's days and times, from today. */
export function setUpPlanner(p: PlannerAnswers, t = todayNow()): Outcome {
  if (!p.wake || !p.bed) return refuse('Choose when you wake and go to bed');
  // Phase L3: the work hours from the set-up's work editor, stored from today in place of "Work" blocks; only when
  // they differ from what the card started from (workNow: the hours stored, or an older plan's weekly "Work" blocks),
  // so Done with nothing changed writes nothing and an older plan's Work blocks stay as they are.
  const c = cfg(),
    given = p.work ? cleanWork(p.work) : null,
    same = !!given && JSON.stringify(given) === JSON.stringify(cleanWork(workNow(c))),
    work = same ? null : given,
    problem = p.work && !same ? (work ? workProblem(work) : 'Those work hours don’t look right.') : null;
  if (problem) return refuse(problem);
  // C5, one place for gym days: with a gym split they are the split's days, so a change here changes the split's
  // weekdays (in session order) and its gym blocks together. Cardio only: no gym days asked or written.
  const gym = liftsNow(c),
    split = gym ? exerciseOf(c).plan?.split : undefined;
  if (split) {
    const n = split.weekdays.length,
      days = [...new Set(p.gymDays)];
    if (days.length !== n) return refuse(`Pick ${n} gym ${n === 1 ? 'day' : 'days'}`);
    if ([...days].sort().join() !== [...split.weekdays].sort().join()) {
      const o = exCh.setGymDays(inSessionOrder(days, split.weekdays), t);
      if (!o.ok) return o;
    }
  }
  const next = plannerNext(cfg().schedule, work ? { ...p, workDays: [] } : p, gym),
    hours = work ? tidyWork(work, t) : null;
  if (
    JSON.stringify(next) !== JSON.stringify(cfg().schedule) ||
    (hours && JSON.stringify(hours) !== JSON.stringify(c.settings.work))
  ) {
    dated(() => {
      cfg().schedule = next;
      if (hours) cfg().settings.work = hours;
    });
    save('cfg');
  }
  // The gym blocks may have moved: study comes off them again.
  restudy();
  plan.setUpDone('planner');
  return done;
}

/** Which set-up each area runs. */
export const SET_UP: Record<Exclude<SetupArea, 'planner'>, (a: SetupAnswers, t?: string) => Outcome> = {
  exercise: setUpExercise,
  study: setUpStudy,
  diet: setUpDiet,
};
