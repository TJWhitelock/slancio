// What a tap does: each action makes a change (in changes/) to the day on screen, then handles the screen:
// closing the sheet, a message or Undo, a buzz, the rest timer. Only the screen code calls these.
// The changes themselves take the day explicitly and never touch the screen, so they can be tested alone.
import * as fp from './foodprefs.ts';
import { keptValue, RECALC_KEY, recalcOffer } from './recalc.ts';
import type { LeaveOut } from '../../shared/model/leaveout.ts';
import type { FoodSwitch } from '../../shared/model/foodprefs.ts';
import type { EatingTimes } from '../../shared/recipes/rules.ts';
import type { Meal } from '../../shared/recipes/types.ts';
import * as wc from './weekcheck.ts';
import { BUSY_RUN_KEY } from './busyrun.ts';
import { fmtDist, fmtWeight, unitsNow } from './units.ts';
import type { Block, Units } from '../../shared/model/types.ts';
import * as csv from './csv.ts';
import { addD, dayFull, dow, fmtD, hm, num, today, uid, wkStart } from '../../shared/model/dates.ts';
import { commit, compactIfDue, dated } from './changes/dated.ts';
import { targetsOn } from './history.ts';
import { type Used, wakeBed } from './setup.ts';
import * as mw from './logfood.ts';
import { setMealTime as setMealTimePure, tickTime } from './mealtimes.ts';
import * as wk from './workplan.ts';
import type { OneOff, WorkHours, WorkWeek } from '../../shared/model/work.ts';
import { cleanDate, cleanTime } from '../../shared/model/validate.ts';
import { after, asInput, moveStudyEvery, moveStudyWeek, skipOn } from './moves.ts';
import { combine, type Done } from './planchange.ts';
import { words } from './words.ts';
import { beforeStart, dayLocked, isFrozen, lastNightOf, macrosOnDay, planOn, startsLine, trackingOn } from './dated.ts';
import { macroBy } from './macroby.ts';
import { slotNameOn } from './eats.ts';
import { refreshReminders } from './notify.ts';
import { setRecipeLogged } from './recipepage.ts';
import { noteLogged } from './recipes.ts';
import { totalsAdd } from './recipelog.ts';
import { RECIPE_WORDS } from '../../shared/recipes/words.ts';
import * as wp from './weekplan.ts';
import type { BlockInput } from './weekplan.ts';
import { CLASS_ID } from '../../shared/model/defaults.ts';
import type {
  Cfg,
  DocName,
  Effort,
  Exercise,
  Feel,
  Kind,
  Look,
  NumSetting,
  Off,
  SetupArea,
  DaySlot,
} from '../../shared/model/types.ts';
import type { Tint } from '../../shared/model/tint.ts';
import type { ExamPace } from '../../shared/model/studyplans.ts';
import { clockOf, resetClock, setClock, startClock, stopClock, unstopClock } from './clock.ts';
import * as body from './changes/body.ts';
import * as day from './changes/day.ts';
import * as files from './changes/files.ts';
import * as gym from './changes/gym.ts';
import * as meals from './changes/meals.ts';
import type { Outcome } from './changes/outcome.ts';
import * as plan from './changes/plan.ts';
import * as px from './changes/physio.ts';
import { physioOf } from '../../shared/model/physio.ts';
import * as goalsCh from './changes/goals.ts';
import type { TaperOffer } from './taperoffer.ts';
import { INBED_KEY, inBedSig, type Night } from './inbed.ts';
import * as studyCh from './changes/study.ts';
import * as setupCh from './changes/setup.ts';
import type { WeekTimes } from '../../shared/model/weektimes.ts';
import * as exCh from './changes/exercise.ts';
import { moveOffer, raceAsk } from './exercise.ts';
import * as own from './ownedit.ts';
import { stretchHabit } from './stretch.ts';
import {
  type Activity,
  type CardioPlan,
  MAX_ROUTES,
  moveIn,
  routeFull,
  type SessionType,
} from '../../shared/model/cardio.ts';
import { exerciseOf } from '../../shared/model/exerciseplan.ts';
import type { GymDaysOption } from '../../shared/model/gymdays.ts';
import type { Cadence } from '../../shared/model/cadence.ts';
import { needsSetup, SETUP_AREAS, setupName } from './areas.ts';
import { cleanSetup } from '../../shared/model/validate.ts';
import { setAllergens, setDiet } from './diet.ts';
import type { PlannerAnswers, SetupAnswers } from './setup.ts';
import type { Diet } from '../../shared/model/diet.ts';
import type { Allergen } from '../../shared/model/prefs.ts';
import type { Card } from './coach.ts';
import { swapFromNow as swapFromNowCard, versionChange } from '../../shared/model/coach.ts';
import { EXERCISES } from '../../shared/model/library.ts';
import type { Area } from './goals.ts';
import type { Answers, SplitId } from './trainer.ts';
import {
  allDays,
  body as bodyLog,
  cfg,
  fingerprint,
  frozenDay,
  monthDoc,
  readDay,
  setPeriodMark,
  resetPlan as resetPlanDoc,
  save,
  snapshot,
} from './docs.ts';
import type { HomeKit } from '../../shared/model/library.ts';
import { cleanAnswers } from '../../shared/model/trainer.ts';
import { activeGym, cap, classLabel, isWorkout, liteCuts, setsIn, workoutUnderWay } from './plan.ts';
import { running, runs } from './study.ts';
import { hasAnyData } from './progress.ts';
import {
  buzz,
  clearFail,
  closeSheet,
  fail,
  focusWhenDrawn,
  go,
  markFinished,
  openSheet,
  openDay,
  openWeekPage,
  openWorkout,
  say,
  setUi,
  startRest,
  stopRest,
  toast,
  ui,
} from './ui.ts';

const date = (): string => ui.date;

/** Make a change that removes something, and offer Undo instead of asking "are you sure?" first.
 *  Pass the day for a change to one day, so Undo puts back only that day. */
function undoable(names: DocName[], msg: string, fn: () => void, day?: string): void {
  const back = snapshot(names, day);
  fn();
  toast(msg, guarded(back, names, day));
}
/** An Undo that puts things back only if nothing has changed them since (another tap, or a merge from another
 *  device); otherwise putting the old copy back would silently undo that later change too. */
function guarded(back: () => void, names: DocName[], day?: string): () => string | undefined {
  const after = fingerprint(names, day);
  return () => {
    if (fingerprint(names, day) !== after) return "It has changed since, so it wasn't put back";
    back();
    return undefined;
  };
}
/** A form was submitted: show the problem beside it, or close it. What it saved is there to see, so `message` is
 *  only read out (toast plan, 22 Dec). */
function finish(o: Outcome, message?: string, at = 'sheet'): boolean {
  if (!o.ok) {
    fail(o.problem, at);
    return false;
  }
  if (at === 'sheet') closeSheet();
  else clearFail();
  if (message) say(message);
  return true;
}
/** The short buzz for ticking something (design review 3.5). Only these actions buzz for a tick. */
export const TICK_BUZZ = 10;
const buzzIf = (on: boolean | null): void => {
  if (on) buzz(TICK_BUZZ);
};

/* ----- days saved as they were (Phase I) ----- */
/** What a tap says on a day saved as it was: its plan has been compacted away, so it is read-only. */
export const FROZEN_DAY = "This day is saved as it was, so it can't be changed now";
/** True, with a message, when day `d` is saved as it was (the store refuses changes to it too, in docs.ts). */
function frozen(d = date()): boolean {
  if (!isFrozen(d)) return false;
  toast(FROZEN_DAY);
  return true;
}
/** What a tap says on a day before the plan's start (Tom, 30 Dec): "Your plan starts Mon 4 Jan: days before it can't be
 *  changed". */
export const beforeStartText = (): string => `${startsLine()}: days before it can't be changed`;
/** True, with a message, when day `d` can't be changed: saved as it was, or before the plan's start date. The actions
 *  that asked frozen() ask this (practice papers ask frozen() only: a paper can be dated long before the plan). */
function locked(d = date()): boolean {
  return frozen(d) || before(d);
}
/** True, with a message, when day `d` is before the plan's start (never a day saved as it was). For the actions that had
 *  no frozen() guard (the store refuses those days), so a day saved as it was keeps exactly the rules it had. Weigh-ins
 *  and measurements have neither: a starting weight before day 1 is logged from Body (the review's decision, 30 Dec). */
function before(d = date()): boolean {
  if (!beforeStart(d)) return false;
  toast(beforeStartText());
  return true;
}

/* ----- moving between days ----- */
export const goDay = (d: string): void => setUi({ date: d, gymStep: 0 });
export const shiftDay = (n: number): void => setUi({ date: n === 0 ? today() : addD(ui.date, n), gymStep: 0 });

/* ----- the day's schedule ----- */
export const tick = (id: string): void => {
  if (!locked()) buzzIf(day.tick(date(), id));
};
export const tickExtra = (id: string): void => {
  if (!locked()) buzzIf(day.tickExtra(date(), id));
};
export function removeExtra(id: string): void {
  const d = date();
  if (before(d)) return;
  undoable(
    [monthDoc(d)],
    'Removed',
    () => {
      day.removeExtra(d, id);
      closeSheet();
    },
    d,
  );
}
export const unskip = (id: string): void => {
  if (!before()) day.unskip(date(), id);
};
export function skipToday(id: string): void {
  if (!before()) day.skipToday(date(), id);
  closeSheet();
}
/** Takes a workout moved or added to the day off it, with Undo (a moved one goes back to its own day). */
export function removeGymExtra(id: string): void {
  const d = date(),
    x = (readDay(d).extra ?? []).find((e) => e.id === id);
  if (before(d)) return;
  if (x?.from && x.src) {
    closeSheet();
    unmoveWorkout(x.from, x.src);
    return;
  }
  removeExtra(id);
}
export const setTaper = (on: boolean): void => plan.setTaper(on);
/** Plans a week as normal, busy or away, with Undo. */
export function planWeek(ws: string, how: plan.WeekPlan): void {
  // Undo puts back the plan and each of the seven days on its own, so another phone's changes to other days in those
  // months are left alone, and a month that had no record yet is handled too.
  // The plan itself changes only when the busy flag does; otherwise it isn't touched, so it isn't part of the Undo.
  const withCfg = cfg().busy.includes(ws) !== (how === 'busy'),
    days = Array.from({ length: 7 }, (_, i) => addD(ws, i)),
    backs = [...(withCfg ? [snapshot(['cfg'])] : []), ...days.map((x) => snapshot([monthDoc(x)], x))],
    fp = (): string =>
      [...(withCfg ? [fingerprint(['cfg'])] : []), ...days.map((x) => fingerprint([monthDoc(x)], x))].join('|');
  plan.planWeek(ws, today(), how);
  const after = fp();
  toast(how === 'away' ? 'Marked as away' : how === 'busy' ? 'Planned as a busy week' : 'Back to a normal week', () => {
    if (fp() !== after) return "It has changed since, so it wasn't put back";
    for (const b of backs) b();
    return undefined;
  });
}
/** "Busy next week too" (ranked list 18): the next week planned as Busy, with Undo. */
export const busyNextToo = (ws: string): void => planWeek(addD(ws, 7), 'busy');
/** Answers the three-Busy-weeks question once for this run (`start`, its first Monday), with Undo. "Smaller" opens
 *  Settings, whose first group holds each part of the plan; the person makes it smaller there, nothing is changed for
 *  them. */
export function answerBusyRun(start: string, smaller: boolean): void {
  undoable(['cfg'], 'Noted', () => {
    goalsCh.dismissKey(BUSY_RUN_KEY, start);
  });
  if (smaller) go('more');
}
/** The weekly check's answer for week `ws` (ranked list 6), with Undo. An answer that makes "Too much" or "Hard to
 *  sleep" two weeks running starts a hold (weekcheck.ts); one already ended isn't started again by the same answers. */
export function answerWeekCheck(ws: string, q: 'load' | 'sleep', v: string): void {
  undoable(['cfg'], 'Noted', () => {
    const was = wc.startsHold(ws);
    goalsCh.dismissKey(q === 'load' ? wc.loadKey(ws) : wc.sleepKey(ws), v);
    const why = wc.holdCause(ws);
    if (!was && why && !wc.holdOn()) goalsCh.dismissKey(wc.HOLD_KEY, wc.holdValue(today(), ws, why));
  });
}
/** Ends the weekly check's hold (ranked list 6): only ever by the person, with Undo. */
export function endHold(): void {
  undoable(['cfg'], 'Hold ended', () => {
    goalsCh.dismissKey(wc.HOLD_KEY, wc.holdEnded(today()));
  });
}
/** Marks a week's review as read (on its Sunday). */
export const markReviewed = (sunday: string): void => day.markReviewed(sunday);
/** Starts the study timer today, for a study block or extra (`id`) and a subject. Phase L5: for a study plan (`p`),
 *  and in 25/5 mode (`pom`; left out: the mode last chosen, setStudyPom). */
export function startStudy(id?: string, sub?: string, p?: string, pom?: boolean, tags: studyCh.SessionTags = {}): void {
  const t = today();
  if (before(t)) return;
  if (running(t)) {
    toast('A study timer is already running');
    return;
  }
  const st = cfg().settings;
  day.startRun(t, Date.now(), id, sub, {
    ...(p ? { p } : {}),
    pom: pom ?? !!st.pom,
    pl: st.pomLen ?? 25,
    ...(tags.ty ? { ty: tags.ty } : {}),
    ...(tags.tp ? { tp: tags.tp } : {}),
  });
  closeSheet();
  buzz();
}
/** Stops the study timer (the latest, or the one started on day `on`) and logs the time, with Undo (which puts the
 *  timer back as it was, still running). */
export function stopStudy(on?: string): void {
  const r = on ? runs(today()).find((x) => x.day === on) : running(today());
  if (!r) return;
  const names: DocName[] = [monthDoc(r.day)];
  const back = snapshot(names, r.day);
  const m = day.stopRun(r.day, Date.now());
  if (m == null) {
    toast('That day is full. Remove something added to it, then stop the timer.');
    return;
  }
  buzz();
  toast(`Logged ${hm(m)} of study`, guarded(back, names, r.day));
}
/** Phase L5, "Log time": study done on the day shown, `m` minutes from `start` (HH:MM; the sheet suggests
 *  studylog.ts logStart, now less the minutes), for a plan and subject. It attaches to the planned block it
 *  overlaps, or shows as its own row at those times. */
export function logStudy(m: number, start: string, p?: string, sub?: string, tags: studyCh.SessionTags = {}): boolean {
  const d = date();
  if (locked(d)) return false;
  const o = studyCh.logStudy(d, m, start, p, sub, Date.now(), tags);
  if (!finish(o)) return false;
  say(`Logged ${hm(m)} of study`);
  return true;
}
/** Settings › Your day's wake-up or bedtime for every day (set-up audit C14): each day with the time most days have (or
 *  none) takes the new one; a day with its own keeps it. From today, with Undo. */
export function setDayTimes(which: 'wake' | 'bed', t: string): void {
  const label = which === 'wake' ? 'Wake up' : 'Go to bed',
    mine = (b: Block): boolean => b.kind === 'note' && !b.e && b.label === label,
    was = usualTime(which);
  if (!t || t === was) return;
  undoable(['cfg'], which === 'wake' ? 'Wake-up changed' : 'Bedtime changed', () => {
    dated(() => {
      const sch = cfg().schedule;
      for (const d of [0, 1, 2, 3, 4, 5, 6]) {
        const list = sch[d] ?? [],
          b = list.find(mine);
        if (b && (b.s === was || !b.s)) b.s = t;
        else if (!b) sch[d] = [...list, { id: uid(), s: t, e: '', label, kind: 'note' }];
      }
    });
    save('cfg');
  });
}
/** The wake-up or bedtime most days have ('' none), Monday first on a tie. */
export function usualTime(which: 'wake' | 'bed'): string {
  const ts = [1, 2, 3, 4, 5, 6, 0].flatMap((d) => {
      const m = wakeBed(cfg().schedule[d] ?? [])[which];
      return m ? [m] : [];
    }),
    n = new Map<string, number>();
  for (const x of ts) n.set(x, (n.get(x) ?? 0) + 1);
  let best = '';
  for (const x of ts) if ((n.get(x) ?? 0) > (n.get(best) ?? 0)) best = x;
  return best;
}
/** Phase L5: a change to the study plans (studyCh), from today. The study goal follows the next exam, as with the
 *  single exam (saveExam). A removal says so with Undo (`undo`); anything else is there to see, so it is read out. */
function planChange(o: () => Outcome, message: string, undo = false): boolean {
  const back = snapshot(['cfg']),
    was = cfg().settings.exam;
  if (!finish(o())) return false;
  if (cfg().settings.exam !== was) goalsCh.followExam();
  if (undo) toast(message, guarded(back, ['cfg']));
  else say(message);
  return true;
}
/** A subject added or changed, with its monthly target when it has one (set-up audit W4: Month in Settings too). */
export const addStudyPlan = (f: studyCh.PlanForm, month: number | null = null): boolean =>
  planChange(() => {
    const o = studyCh.addPlan(f);
    return o.ok && o.id && month ? studyCh.setStudyMonth(o.id, month) : o;
  }, 'Subject added');
export const editStudyPlan = (id: string, f: Partial<studyCh.PlanForm>, month?: number | null): boolean =>
  planChange(() => {
    const o = studyCh.editPlan(id, f);
    return o.ok && month !== undefined ? studyCh.setStudyMonth(id, month) : o;
  }, 'Subject saved');
export const removeStudyPlan = (id: string): boolean =>
  planChange(() => studyCh.removePlan(id), 'Subject removed', true);
/** Pauses a study plan, or picks it up again (ranked list 7). */
export const pauseStudyPlan = (id: string, on: boolean): boolean =>
  planChange(() => studyCh.setPaused(id, on), on ? 'Plan paused' : 'Plan picked up again');
/** Adds an exam to a plan, or changes one (`examId`). Study round two: with `pace`, its hours needed and extra time
 *  too, in the same change. */
export const saveStudyExam = (planId: string, name: string, date: string, examId?: string, pace?: ExamPace): boolean =>
  planChange(
    () => {
      const bad = pace ? studyCh.paceProblem(pace) : null;
      if (bad) return bad;
      const o = studyCh.saveExam(planId, name, date, examId);
      return o.ok && o.id && pace ? studyCh.setExamPace(planId, o.id, pace) : o;
    },
    examId ? 'Exam saved' : 'Exam added',
  );
export const removeStudyExam = (planId: string, examId: string): boolean =>
  planChange(() => studyCh.removeExam(planId, examId), 'Exam removed', true);
/** The study timer's 25/5 mode, for the next session. */
export const setStudyPom = (on: boolean): void => studyCh.setPom(on);
/** The timer's preset with breaks, for the next session (study round two). */
export const setStudyPomLen = (len: 15 | 25 | 45): void => studyCh.setPomLen(len);
/** "Hide the clock" on the running timer. */
export const setStudyHideClock = (on: boolean): void => studyCh.setHideClock(on);
/** A practice paper logged, or changed (`was`), with Undo (study round two). Undo puts back each day it touched. */
export function savePaper(f: studyCh.PaperForm, was?: { day: string; id: string }): boolean {
  const days = [...new Set([cleanDate(f.d) ?? '', was?.day ?? ''].filter(Boolean))];
  if (days.some((x) => frozen(x))) return false;
  const backs = days.map((x) => snapshot([monthDoc(x)], x)),
    fp = (): string => days.map((x) => fingerprint([monthDoc(x)], x)).join('|');
  if (!finish(studyCh.savePaper(f, was))) return false;
  const after = fp();
  toast(was ? 'Paper saved' : 'Paper logged', () => {
    if (fp() !== after) return "It has changed since, so it wasn't put back";
    for (const b of backs) b();
    return undefined;
  });
  return true;
}
/** Removes a practice paper, with Undo. */
export function removePaper(day: string, id: string): void {
  if (frozen(day)) return;
  undoable([monthDoc(day)], 'Paper removed', () => finish(studyCh.removePaper(day, id)), day);
}
/** Adds a topic to a study plan (shows the problem beside the box called `at`). */
export const addTopic = (planId: string, name: string, at = 'topic-t'): boolean =>
  finish(studyCh.addTopic(planId, name), undefined, at);
/** Takes a topic off a plan, with Undo. */
export function removeTopic(planId: string, name: string): void {
  undoable(['cfg'], `Removed ${name}`, () => studyCh.removeTopic(planId, name));
}
/** "Add 5 minutes" to the running timer's study part. */
export function addStudyFive(): void {
  const r = running(today());
  if (r && day.addRunFive(r.day, Date.now())) say('5 minutes added');
}
/** Throws a timer away (the latest, or the one started on day `on`), with Undo. */
export function discardStudy(on?: string): void {
  const r = on ? runs(today()).find((x) => x.day === on) : running(today());
  if (!r) return;
  undoable([monthDoc(r.day)], 'Timer stopped, nothing logged', () => day.discardRun(r.day), r.day);
}
/** Changes the subject of the running timer. */
export function setStudySubject(sub: string): void {
  const r = running(today());
  if (r) day.setRunSub(r.day, sub);
}
/** Adds a study subject (shows the problem beside the box called `at`). */
export const addSubject = (n: string, at = 'subject'): boolean => finish(plan.addSubject(n), undefined, at);
/** Adds a habit, or saves changes to one, from the habit sheet. */
/** Yoga batch A: the kinds of position left out of routines. */
export const setLeaveOut = (kinds: Parameters<typeof plan.setLeaveOut>[0]): void => plan.setLeaveOut(kinds);
export function saveHabit(k: string | null, f: plan.HabitForm, quiet = false): boolean {
  const o = k ? plan.editHabit(k, f) : plan.addHabit(f);
  // A habit made while habits are off (physio's "Make a habit for this"): habits switch on, so it shows (review, 28 Dec).
  if (o.ok && !k && !cfg().settings.track.habits) plan.setTrack({ habits: true });
  // In set-up's habits pages, no toast (no toasts inside the flow).
  return finish(o, quiet ? undefined : k ? 'Habit saved' : 'Habit added');
}
/** Removes a habit, with Undo. Logged days keep their entries. */
export function removeHabit(k: string): void {
  const h = cfg().habits.find((x) => x.k === k);
  undoable(['cfg'], `Removed ${h?.label ?? 'the habit'}`, () => {
    plan.removeHabit(k);
    closeSheet();
  });
}
/** Removes a subject, with Undo. */
export function removeSubject(n: string): void {
  undoable(['cfg'], `Removed ${n}`, () => plan.removeSubject(n));
}
/** Corrects how long a ticked study block (or extra study) took. */
export function setStudyMinutes(id: string, m: number): void {
  if (before()) return;
  if (!day.setStudyMinutes(date(), id, m)) {
    fail('Enter between 1 minute and 24 hours.');
    return;
  }
  clearFail();
  say(`Study time saved: ${Math.round(m)} min`);
}
export function addItem(o: day.NewItem): boolean {
  // Every week (or onto a weekday in the editor): a change to the weekday from today on.
  if (o.day != null || o.weekly) {
    const label = o.label.trim();
    if (!label) {
      fail('Give it a name');
      return false;
    }
    const ws = o.day != null ? [o.day] : [...new Set(o.days ?? [dow(date())])],
      m = o.mins ?? undefined,
      b: BlockInput = { label, s: o.s, e: o.e, kind: o.kind, ...(m ? { m } : {}) };
    if (!ws.length) {
      fail('Pick at least one day');
      return false;
    }
    const [w] = ws;
    if (ws.length === 1 && w != null) return setDay(w, [...(cfg().schedule[w] ?? []).map(asInput), b], 'Added');
    // Several weekdays (batch O6): a block on each, in one group so they can be deleted together, as one change.
    const g = uid(),
      r = wp.setWeekdays(
        fresh(),
        ws.map((x) => ({ weekday: x, blocks: [...(cfg().schedule[x] ?? []).map(asInput), { ...b, g }] })),
        { today: today(), dayOf: readDay },
      );
    if (!r.ok) {
      fail(r.problem);
      return false;
    }
    stored(r, 'Added');
    return true;
  }
  // On a date (batch O6): today or a day to come, up to a year ahead, as the app's other date pickers allow.
  if (o.on != null) {
    const d = cleanDate(o.on);
    if (!d || d < today() || d > addD(today(), 365)) {
      fail('Pick a date from today to a year ahead');
      return false;
    }
    if (locked(d)) return false;
    return finish(day.addItem(d, o), d === date() ? 'Added' : `Added to ${fmtD(d)}`);
  }
  if (before()) return false;
  return finish(day.addItem(date(), o), 'Added');
}
export const saveExtra = (id: string, o: { label: string; s: string; e: string }): boolean =>
  !before() && finish(day.saveExtra(date(), id, o), 'Saved');
export function setOff(v: Off | ''): void {
  // A day saved as it was can't change (review r1 M2): say so, as every other change to it does.
  if (!locked()) day.setOff(date(), v);
  closeSheet();
}
/** Period tracking (15 Dec): one day of Body log's strip. */
export const togglePeriodOn = (d: string): void => day.togglePeriod(d);
/** "Period started" on a day: marks it, and reads it out ("Day 1" shows; a tap on the day's toggle takes it off, so
 *  there is no Undo bar: toast plan Q3). False on a day saved as it was (it can't change). */
export function periodStarted(d: string): boolean {
  if (frozenDay(d)) return false;
  day.setPeriod(d, true);
  say(`Period started on ${fmtD(d)}`);
  return true;
}
/** "Remove period days": every marked day, older days saved as they were included (period review, 15 Dec), with an
 *  Undo that puts them back. */
export function removePeriodDays(): () => string | undefined {
  const gone = allDays().filter((d) => readDay(d).period === true);
  for (const d of gone) setPeriodMark(d, false);
  return () => {
    for (const d of gone) setPeriodMark(d, true);
    return undefined;
  };
}
/** Whether any day is marked (for "Remove period days" in Settings, even with the switch off). */
export const anyPeriodDays = (): boolean => allDays().some((d) => readDay(d).period === true);
/** Yoga batch B (review): ticks a habit on day `d` (the day a practice started), never un-ticks; false when that day
 *  can't change. */
export const tickHabitOn = (d: string, k: string): boolean => {
  if (locked(d)) return false;
  day.tickHabit(d, k);
  return true;
};
/** Yoga batch A: a finished routine ticks its habit for today (never un-ticks); false when today can't change. */
export const tickHabitToday = (k: string): boolean => tickHabitOn(today(), k);
/* ----- Stretch at the end of sessions (yoga batch C) ----- */
/** "Stretch at the end of sessions?" No (0), 5 or 10 minutes. */
export const setStretchEnd = (v: 0 | 5 | 10 | null): void => plan.setStretchEnd(v);
/** The remembered answer to "Tick Stretch for today too?", changed in Settings › Exercise. */
export const setStretchTick = (v: 'always' | 'never' | null): void => plan.setStretchTick(v);
/** A session's stretch finished: with a Stretch habit, its tick as remembered ("Yes, always" ticks it now), or the
 *  question (asked until answered "Yes, always" or "No, keep them separate"). No Stretch habit: nothing, and none is
 *  made. `label` is the habit's name, or null. */
export function stretchDone(): { ask: boolean; ticked: boolean; label: string | null } {
  const h = stretchHabit();
  if (!h) return { ask: false, ticked: false, label: null };
  const how = cfg().settings.stretchTick;
  if (how === 'always') return { ask: false, ticked: tickHabitToday(h.k), label: h.label };
  return { ask: how !== 'never', ticked: false, label: h.label };
}
/** The answer to "Tick Stretch for today too?": Yes, always (remembered, and ticked now), Not this time (nothing kept:
 *  asked again next time), or No, keep them separate (remembered). */
export function answerStretchTick(a: 'always' | 'once' | 'never'): boolean {
  if (a === 'once') return false;
  plan.setStretchTick(a);
  const h = stretchHabit();
  return a === 'always' && !!h && tickHabitToday(h.k);
}
/** Yoga batch C, wind-down: a read-then-do practice ticked the next morning, until midday, for last night. False when
 *  it can't be (after midday, the habit wasn't in yesterday's plan, or yesterday can't change). */
export function tickLastNight(k: string): boolean {
  const y = lastNightOf(k);
  return !!y && tickHabitOn(y, k);
}
/** Yoga batch B (review): "Not for me right now" has been offered after a Stop. */
export const markPauseOffered = (): void => plan.markPauseOffered();
/** Yoga batch B, "Not for me right now": the habit leaves Today from today, its reminder with it, and the app says so,
 *  with Undo. Back from Settings › Habits › Show on Today. */
export function pauseHabit(k: string): void {
  const h = cfg().habits.find((x) => x.k === k);
  // Already paused (review): nothing changes and nothing is said.
  if (!h || cfg().settings.show[k] === false) return;
  undoable(['cfg'], `${h.label} paused`, () => {
    plan.pauseHabit(k);
    closeSheet();
  });
}
/* ----- "My physio's exercises" (owner, 21 Dec) ----- */
/** Adds an entry (null) or saves changes to one, from the entry sheet. */
export function savePhysio(id: string | null, f: px.PxForm): boolean {
  const was = id ? physioOf(cfg()).find((x) => x.id === id) : undefined,
    ok = finish(px.saveEntry(id, f), id ? 'Saved' : 'Added');
  // Agreed Q2 (batch G): a library lift with gym sessions counts towards its muscles; what the app took off its own
  // sets, or put back, is said on the page with Undo (the entry stays as given).
  if (ok) px.recountAndSay(`${(was?.n ?? f.n).trim()} isn’t done with gym sessions now.`);
  return ok;
}
/** Takes an entry off the list, with Undo. Days already ticked keep their ticks; sets taken off for it go back. */
export function removePhysio(id: string): void {
  const name =
      physioOf(cfg())
        .find((x) => x.id === id)
        ?.n.trim() ?? 'That exercise',
    back = px.removeEntry(id);
  closeSheet();
  if (!back) return;
  px.recountAndSay(`${name} is off the list.`);
  // Undo brings it back as changed now, so the removal, if another phone has it, doesn't win (merge.ts); it counts again.
  toast(
    'Removed',
    guarded(() => {
      back();
      px.recountAndSay('');
    }, ['cfg']),
  );
}
/** A go ticked (on) or unticked: always today, whatever day the screen shows (the list shows today's goes). */
export const physioTick = (id: string, on: boolean): void => {
  const t = today();
  if (locked(t)) return;
  const n = px.tickGo(t, id, on);
  if (n != null) buzzIf(on);
};
/** The hold timer finished: one go for today, if the day has one left. False when nothing was ticked. */
export const physioGo = (id: string): boolean => {
  const t = today();
  return !dayLocked(t) && px.tickGo(t, id, true) != null;
};
/** The routines sheet's tick: today, whatever day the screen shows. */
export const toggleHabitToday = (k: string): void => {
  const t = today();
  if (!locked(t)) buzzIf(day.toggleHabit(t, k));
};
/** A tick habit's row tapped on day `d`: that day. */
export function tapHabit(k: string, d: string): void {
  if (!locked(d)) buzzIf(day.toggleHabit(d, k));
}
// A box saves on leaving, which can come after the day on screen has changed (a week on while typing), so the boxes
// pass the day they were drawn for (`d`), and the value never lands on another day.
export const setBrisk = (v: number | null, d = date()): void => {
  if (!before(d)) day.setBrisk(d, v);
};
export const setHabitNum = (k: string, v: number | null, d = date()): void => {
  if (!before(d)) day.setHabitNum(d, k, v);
};
/** A counted Water's − or + (30 Dec): its new count, with a tick's buzz on the tap that reaches the day's goal. */
export function countHabit(k: string, n: number, d = date()): void {
  if (locked(d)) return;
  const goal = planOn(d).habits.find((h) => h.k === k)?.goal ?? 1,
    was = readDay(d).habn?.[k] ?? 0;
  day.setHabitNum(d, k, n);
  buzzIf(was < goal && n >= goal);
}
/** The weight box in Log body: blank clears the day's weigh-in; anything else must be a real weight, or it says so
 *  and keeps what was there. */
export function logWeight(raw: string, d = date()): void {
  if (!raw.trim()) {
    clearFail();
    day.setWeight(d, null);
    return;
  }
  const v = num(raw);
  if (v == null || !(v > 20 && v < 300)) {
    fail(weightRange(), 'weighlog');
    return;
  }
  clearFail();
  day.setWeight(d, v);
}
/** Saves the weigh-in sheet for day `d`: a weight between 20 and 300 kg, or says what's wrong and keeps it open. */
// In the person's units (Settings → Units, 16 Dec).
const weightRange = (): string => {
  const w = (kg: number): string => (unitsNow().w === 'kg' ? `${kg} kg` : fmtWeight(kg));
  return `Enter your weight: more than ${w(20)} and less than ${w(300)}.`;
};
export function saveWeighIn(d: string, v: number | null): void {
  if (v == null || !(v > 20 && v < 300)) {
    fail(weightRange());
    return;
  }
  day.setWeight(d, v);
  closeSheet();
}
/** Clears the weigh-in for day `d`, with Undo. */
export function clearWeighIn(d: string): void {
  closeSheet();
  undoable([monthDoc(d)], 'Weigh-in cleared', () => day.setWeight(d, null), d);
}

/* ----- the weekly schedule (Phase I: each change applies from today and keeps the next seven days right) ----- */
/** The plan to work a Phase I change out from: compacted first when its history is past its budget (and saved), so
 *  the change, and its Undo, are made from the plan as it will be stored (I-int r1b #4). */
function fresh(): Cfg {
  compactIfDue();
  return cfg();
}
/** Stores a Phase I change and closes the sheet. With `undo` (a deletion, a copy over other days) it says so with
 *  Undo; otherwise the change is there to see, so `msg` is only read out (toast plan, 22 Dec). */
function stored(r: Done, msg: string, undo = false): void {
  closeSheet();
  // Set-up's study comes off the week's workouts in the plan's own save (docs.ts save), with this change and its Undo.
  const back = commit(r);
  if (undo) toast(msg, back);
  else say(msg);
}
/** Sets a weekday's blocks from today on (weekplan.ts setWeekday). Shows the problem beside the form if refused. */
function setDay(weekday: number, blocks: BlockInput[], msg: string, undo = false): boolean {
  const r = wp.setWeekday(fresh(), weekday, blocks, { today: today(), dayOf: readDay });
  if (!r.ok) {
    fail(r.problem);
    return false;
  }
  stored(r, msg, undo);
  return true;
}
export function saveBlock(
  weekday: number,
  id: string,
  o: { label: string; s: string; e: string; kind: Kind },
): boolean {
  if (!o.label.trim()) {
    fail('Give it a name');
    return false;
  }
  // The block edited is the person's own from now on (set-up never moves it); its study plan stays. Saved with nothing
  // changed, it is as it was (re-review 2). A workout edited loses set-up's mark on purpose too (F3 re-check): it stays
  // when weight training is taken off.
  const same = (b: Block): boolean => b.label === o.label && b.s === o.s && b.e === o.e && b.kind === o.kind;
  const blocks = (cfg().schedule[weekday] ?? []).map((b) =>
    b.id === id && !same(b)
      ? {
          id,
          label: o.label,
          s: o.s,
          e: o.e,
          kind: o.kind,
          ...(b.m != null ? { m: b.m } : {}),
          ...(b.p && o.kind === 'study' ? { p: b.p } : {}),
          ...(b.g ? { g: b.g } : {}),
        }
      : asInput(b),
  );
  return setDay(weekday, blocks, 'Saved');
}
export function deleteBlock(weekday: number, id: string): void {
  setDay(weekday, (cfg().schedule[weekday] ?? []).filter((b) => b.id !== id).map(asInput), 'Deleted', true);
}
/** The weekdays a group's blocks are on (batch O6: a to-do added to several days at once), Monday first. */
export const groupDays = (g: string): number[] =>
  wp.WEEK_ORDER.filter((w) => (cfg().schedule[w] ?? []).some((b) => b.g === g));
/** "Delete from all its days": a group's blocks off every weekday, from today on, as one change with one Undo. */
export function deleteGroup(g: string): void {
  const days = groupDays(g);
  if (!days.length) return;
  const r = wp.setWeekdays(
    fresh(),
    days.map((w) => ({ weekday: w, blocks: (cfg().schedule[w] ?? []).filter((b) => b.g !== g).map(asInput) })),
    { today: today(), dayOf: readDay },
  );
  if (!r.ok) {
    fail(r.problem);
    return;
  }
  stored(r, 'Deleted', true);
}
/** "Copy to other days…": the weekday's blocks on each day picked, from today on. */
export function copyDays(from: number, to: number[]): boolean {
  const r = wp.copyWeekday(fresh(), from, to, { today: today(), dayOf: readDay });
  if (!r.ok) {
    fail(r.problem);
    return false;
  }
  stored(r, 'Copied', true);
  return true;
}
/** "Add a workout day": a workout on a weekday from today on, and (when the logic suggests it and the person chose to)
 *  one more workout a week, as one change with one Undo. `raise` is the number picked, or null to keep the target. */
export function addWorkoutDay(o: wp.AddWorkoutDay, raise: number | null): boolean {
  const r = wp.addWorkoutDay(fresh(), o, { today: today(), dayOf: readDay });
  if (!r.ok) {
    fail(r.problem);
    return false;
  }
  if (raise != null && r.target.suggested === raise) {
    const t = wp.setWeeklyTarget(r.cfg, r.target.key, raise, { today: today() });
    if (t.ok) {
      const both = combine(r, t);
      if (t.fromNextWeek) {
        // The new row is there to see, so it is read out; the raise waits for next week, a planned change: it stays a
        // message, with one Undo for both.
        say('Workout day added');
        stored(both, `From next week: ${perWeek(r.target.key, raise)}.`, true);
      } else stored(both, 'Workout day added');
      return true;
    }
  }
  stored(r, 'Workout day added');
  return true;
}
/** "four workouts a week", "one class a week": a weekly target in words (I-int r1a #6). */
const perWeek = (key: 'lifts' | 'pilates', n: number): string =>
  `${words(n)} ${key === 'lifts' ? (n === 1 ? 'workout' : 'workouts') : n === 1 ? 'class' : 'classes'} a week`;
/** Workouts or classes a week, from today on: says when it counts from next week (a raise mid-week). */
export function setWeeklyTarget(key: 'lifts' | 'pilates', n: number): boolean {
  const r = wp.setWeeklyTarget(fresh(), key, n, { today: today() });
  if (!r.ok) {
    fail(r.problem);
    return false;
  }
  // A raise that waits for next week is a planned change, not to be seen this week: a message, with Undo.
  stored(r, r.fromNextWeek ? `From next week: ${perWeek(key, r.now)}.` : 'Saved', r.fromNextWeek);
  return true;
}

/* ----- moving a workout or a study block (Phase I) ----- */
/** Tries a workout move and, when it goes through, stores it (with `also`, a second change in the same Undo). */
export function moveWorkout(o: wp.MoveWorkout, also?: (r: Done) => Done | null): wp.MoveResult {
  // Just this once, from or to a day that can't change: refused (every week is a change to the plan from today).
  // The refusal is the sheet's to show (once): no message of its own here.
  if (o.mode === 'week' && (beforeStart(o.from) || beforeStart(o.to)))
    return { ok: false, reason: 'bad-date', problem: beforeStartText() };
  const r = wp.moveWorkout(fresh(), readDay, o);
  if (!r.ok) return r;
  const extra = also ? also(r) : null,
    t = moveText(r),
    done = extra ? combine(r, extra) : r;
  // Every week changes the weekly plan, which the row's own Undo doesn't cover: a message with Undo (review, 22 Dec).
  if (r.kind === 'every') {
    stored(done, t.what, true);
    return r;
  }
  // Just this once: where it went is on the row ("Moved to …", with its own Undo), so it is read out; what that means
  // for the week isn't to be seen, so that part stays a message.
  stored(done, t.what);
  if (t.more) toast(t.more);
  return r;
}
/** What a move says: where it went, and what that means for the week. */
function moveText(r: Exclude<wp.MoveResult, { ok: false }>): { what: string; more: string } {
  if (r.kind === 'every') return { what: `Moved to every ${dayFull(r.to)}`, more: '' };
  const day = r.to === today() ? 'today' : dayFull(dow(r.to));
  const what = r.kind === 'back' ? `Back on ${day}` : r.swapped ? `Swapped with ${day}` : `Moved to ${day}`;
  return {
    what,
    more: [r.restCleared ? `${cap(day)} is a workout day now` : '', r.crossesWeek ? 'It counts towards that week' : '']
      .filter(Boolean)
      .join('. '),
  };
}
/** Skips a weekly block on a day, as a change to combine with a move. */
export const skipAlso =
  (d: string, id: string) =>
  (r: Done): Done =>
    skipOn(r.cfg, after(r, readDay), d, id);
/** Moves a study block just this week or every week. */
export function moveStudyBlock(o: { from: string; id: string; to: string }, mode: 'week' | 'every'): boolean {
  if (mode === 'week' && (before(o.from) || before(o.to))) return false;
  const t = today(),
    r =
      mode === 'week'
        ? moveStudyWeek(fresh(), readDay, { ...o, today: t })
        : moveStudyEvery(fresh(), readDay, { ...o, today: t });
  if (!r.ok) {
    fail(r.problem);
    return false;
  }
  // Every week changes the weekly plan: Undo. Just this once, the row says where it went: read out.
  stored(
    r,
    mode === 'every' ? `Moved to every ${dayFull(dow(o.to))}` : `Moved to ${o.to === t ? 'today' : dayFull(dow(o.to))}`,
    mode === 'every',
  );
  return true;
}
/** A "Moved to …" or "Skipped" workout row's Undo: puts it back on its own day (both halves of a swap). */
export function unmoveWorkout(d: string, id: string): void {
  if (before(d)) return;
  const r = wp.unmove(fresh(), readDay, { day: d, id, today: today() });
  if (!r.ok) {
    toast(r.problem);
    return;
  }
  commit(r);
  // The row is back where it was: read out.
  say(r.swapped ? 'Both put back' : 'Put back');
}
/** Puts the plan back to the blank starter plan, with Undo. History stays. */
export function resetPlan(): void {
  undoable(['cfg'], 'Plan settings reset', () => {
    resetPlanDoc();
    closeSheet();
  });
}

/* ----- meals ----- */
/* ----- logging what was eaten: nothing is logged until the person says what they had, or taps Had it ----- */
/** A log on day `d`: when it was ticked, and how food was tracked that day (a day gone by is logged as it was then).
 *  Today, with Tick meals, naming the meal is optional (fine comb 30 Dec, M2); a day gone by is as it was. */
const ateOn = (d: string): mw.AteOpts => ({
  at: tickTime(d),
  food: trackingOn(d).food,
  ...(d === today() ? { optionalName: true } : {}),
});
/** Stores a log, or says why not; with the day’s totals it opens the totals instead. */
function logged(r: ReturnType<typeof mw.logAte>, msg: string, d = date(), quiet = false): boolean {
  if (locked(d)) return false;
  if (!r.ok) {
    if (r.reason === 'mfp-mode') {
      openSheet({ k: 'mfp' });
      return false;
    }
    fail(r.problem);
    return false;
  }
  buzz();
  // A meal logged in place of another loses that one: Undo. Otherwise the tick shows it.
  // Quiet: the screen says what was logged and has its own Undo (a recipe page's bar).
  // A meal ticked with no name (Had it) and named now loses nothing: no "in place of".
  if (r.replaced?.n) stored(r, `${msg}, in place of ${r.replaced.n}`, !quiet);
  else stored(r, msg);
  return true;
}
/** Log it (food rework PR 3, 22 Dec): a recipe logged today, at the moment of logging, whatever day is on screen (a
 *  sheet left open past midnight logs to the new day). With macros counted by the day's totals (Enter the day’s totals, or
 *  totals entered), one portion's figures of the size shown are added to today's totals, with Undo putting them back
 *  exactly; no meal is logged. Otherwise to meal `s`: with macros its figures (logfood.ts logPortion),
 *  with "Tick meals" its name only. A meal logged already is replaced only if the sheet named it (`shown`, checked
 *  again now): if not, nothing is logged and false lets the sheet say what it would replace. From a recipe's page
 *  (`code`), the page's bar says what was logged and carries the Undo (UX review, 23 Dec), so it is only read out.
 *  Logged, a recipe with its meal (`meal`) goes first in Logged before with today (28 Dec); Undo puts that back too. */
export function logRecipe(
  s: DaySlot,
  portion: mw.Portion,
  shown: string | null = null,
  code?: string,
  meal?: Meal,
): boolean {
  const t = today(),
    names: DocName[] = [monthDoc(t)];
  /** The day's Undo, then Logged before as it was (only once the day's was put back). */
  const withMark = (undo: () => string | undefined): (() => string | undefined) => {
    const putBack = code && meal ? noteLogged(code, meal, t) : null;
    return () => {
      const why = undo();
      if (!why) putBack?.();
      return why;
    };
  };
  if (macrosOnDay(t) && macroBy(t) === 'day') {
    if (locked(t)) return false;
    const back = snapshot(names, t),
      o = meals.addToMfp(t, totalsAdd(portion));
    if (!o.ok) {
      fail(o.problem);
      return false;
    }
    buzz();
    closeSheet();
    const undo = withMark(guarded(back, names, t));
    if (code) {
      setRecipeLogged({ code, day: t, slot: null, undo });
      say(RECIPE_WORDS.addedTotals);
    } else toast(RECIPE_WORDS.addedTotals, undo);
    return true;
  }
  const had = readDay(t).meals?.[s];
  if (had?.done && had.n !== shown) return false;
  const o = ateOn(t),
    back = snapshot(names, t);
  const ok = logged(
    macrosOnDay(t)
      ? mw.logPortion(fresh(), readDay, t, s, portion, o)
      : mw.logAte(fresh(), readDay, t, { n: portion.n, slot: s }, o),
    `Logged: ${portion.n}`,
    t,
    !!code,
  );
  if (ok && code) setRecipeLogged({ code, day: t, slot: s, undo: withMark(guarded(back, names, t)) });
  return ok;
}
/** Undo on a recipe page's bar: what Log it did, taken back (or the reason it can't be). */
export function unlogRecipe(undo: () => string | undefined): void {
  setRecipeLogged(null);
  const why = undo();
  if (why) toast(why);
}
/** A meal logged for the day taken off again, with Undo. */
export function unlogMeal(s: DaySlot): void {
  const d = date();
  if (before(d)) return;
  undoable(
    [monthDoc(d)],
    'Taken off',
    () => {
      const r = readDay(d);
      if (r.meals?.[s]?.done) meals.takeOffMeal(d, s);
      closeSheet();
    },
    d,
  );
}
/** One of the recent meals again. */
export const logRecent = (s: DaySlot, f: { n: string; kcal: number; p: number }): boolean =>
  logged(mw.logRecent(fresh(), readDay, date(), f, s, ateOn(date())), `Logged: ${f.n}`);
/** Tick meals' "Had it" (fine comb 30 Dec, M2): the meal ticked in one tap, with no name. */
export const hadIt = (s: DaySlot): boolean =>
  logged(mw.logAte(fresh(), readDay, date(), { n: '', slot: s }, ateOn(date())), `Logged: ${slotNameOn(s, date())}`);
/** What was typed, with optional numbers. */
export const logAte = (s: DaySlot, o: Omit<mw.AteInput, 'slot'>): boolean =>
  logged(mw.logAte(fresh(), readDay, date(), { ...o, slot: s }, ateOn(date())), 'Saved');
/** Settings › Nutrition's allergies (not dated: recipes read them as they are now). The chips show them, and a tap puts one back: no message. */
export function setAllergies(list: readonly Allergen[]): void {
  commit(setAllergens(fresh(), list, today()));
}
export const saveMfp = (m: Parameters<typeof meals.saveMfp>[1]): boolean =>
  !before() && finish(meals.saveMfp(date(), m), 'Totals saved');
export function clearMfp(): void {
  const d = date();
  if (before(d)) return;
  undoable(
    [monthDoc(d)],
    'Totals cleared',
    () => {
      meals.clearMfp(d);
      closeSheet();
    },
    d,
  );
}
export const addFood = (n: string, kcal: number | null, p: number | null): boolean =>
  !before() && finish(meals.addFood(date(), n, kcal, p));
export function deleteFood(i: number): void {
  // Not "Removed" with an Undo on a day saved as it was: the store keeps it as it was.
  if (locked()) return;
  const d = date();
  undoable([monthDoc(d)], 'Removed', () => meals.deleteFood(d, i), d);
}

/* ----- gym ----- */
/** Whether any set of the day's workout is done or has a weight typed in (what clearing the workout would lose). */
export const setsLogged = (d = date()): boolean => setsIn(readDay(d).gym);
export function train(choice: string): void {
  if (locked()) return;
  // A workout (or the class) starts, or changes to another, only on today. On any other day only clearing it and "not
  // training" go through; the screens offer nothing else there, so this is the last line of defence.
  if (choice && choice !== 'none' && date() !== today()) {
    toast('A workout can only be started on the day');
    return;
  }
  stopRest();
  setUi({ sheet: null, gymStep: 0 });
  const d = date(),
    had = readDay(d).gym,
    changed = (had?.choice ?? '') !== choice;
  // Changing a chosen session (another workout, none, or no workout) loses its sets and its clock: offer Undo, which
  // puts both back exactly as they were. Leaving "not training" with nothing logged loses nothing, so there is no Undo;
  // nor does replacing a workout from an old programme that was never begun (Today and Train don't show it).
  const names: DocName[] = [monthDoc(d)],
    lose = !!activeGym(d)?.choice && changed && (had?.choice !== 'none' || setsIn(had)),
    back = lose ? snapshot(names, d) : null,
    clock = clockOf(d);
  // A different workout (or none) starts the clock afresh.
  if (changed) resetClock(d);
  // Phase L3: a workout started in the app keeps the time it really started (today only).
  gym.train(d, choice, isWorkout(choice) ? tickTime(d) : undefined);
  // The workout clock runs on this phone from the moment a workout is started today.
  if (isWorkout(choice) && date() === today()) startClock(date());
  // A workout opens workout mode. The class is just logged, unless it was chosen on Today (then Train shows it). No
  // workout (or not training) leaves workout mode for Train.
  if (isWorkout(choice)) openWorkout();
  else if (choice === CLASS_ID ? ui.tab === 'today' && !ui.settings : ui.workout) openDay('gym', d);
  if (back)
    toast(
      choice === 'none'
        ? 'Not training today'
        : choice
          ? `Changed to ${choice === CLASS_ID ? classLabel() : (cfg().workouts[choice]?.name ?? 'another workout')}`
          : had?.choice === CLASS_ID
            ? 'Class cleared'
            : 'Workout cleared',
      guarded(
        () => {
          back();
          setClock(d, clock);
        },
        names,
        d,
      ),
    );
}
/** Opens the day's workout full screen when it has one under way (the "Workout in progress" bar, Train, Today);
 *  otherwise Exercise on that day: the tab for today, the day's page for any other day (L1 r1b #1), where a finished
 *  workout, the class and a day saved as it was can be seen (and the first two corrected). The bar always means
 *  today's. */
export function resumeWorkout(d = today()): void {
  if (!frozen(d) && !beforeStart(d) && workoutUnderWay(d)) {
    if (d !== date()) setUi({ date: d, gymStep: 0 });
    openWorkout();
  } else openDay('gym', d);
}
export function toggleGymDone(): void {
  if (locked()) return;
  const was = readDay(date()).gym;
  // Nothing is ticked off before its day (the class can be set for a day to come by older versions).
  if (was && !was.done && date() > today()) {
    toast('This can be ticked off on the day');
    return;
  }
  const d = date(),
    names: DocName[] = [monthDoc(d)],
    // Finishing a workout can be undone (review E r1a #1): the day and its clock as they were.
    back = was && !was.done && isWorkout(was.choice) ? snapshot(names, d) : null,
    clock = clockOf(d);
  // Phase L3: and the time it really finished (today only: an older day's finish would be stamped days later).
  const done = gym.toggleGymDone(d, tickTime(d));
  // Only today's clock: finishing (or carrying on with) an older day must not stamp a time days later.
  if (d === today()) {
    if (done) stopClock(d);
    else if (done === false) unstopClock(d);
  }
  const choice = readDay(d).gym?.choice;
  // Not finished after all: back into the workout. Finished: out of workout mode, to the summary on Train.
  if (done === false && isWorkout(choice)) openWorkout();
  if (!done) return;
  // The summary counts its figures up, this once.
  if (isWorkout(choice)) markFinished(d);
  // Out of workout mode to the summary: on Exercise for today, on the day's page for a day gone by (L1 r1b #1).
  if (ui.workout) openDay('gym', d);
  stopRest();
  buzz([30, 40, 30]);
  if (choice === CLASS_ID || !back) {
    say(choice === CLASS_ID ? `${classLabel()} class logged` : 'Workout saved');
    return;
  }
  toast(
    'Workout saved',
    guarded(
      () => {
        back();
        setClock(d, clock);
        // Back into the workout, where it was left.
        if (date() === d) openWorkout();
      },
      names,
      d,
    ),
  );
}
/** Sets are logged on the day or after it, never before (a workout chosen ahead by an older version is only planned). */
function setsToday(d = date()): boolean {
  if (d <= today()) return true;
  toast('Sets can be logged on the day');
  return false;
}
export const setFeel = (feel: Feel): void => {
  if (!before()) gym.setFeel(date(), feel);
};
/** The effort tap after an exercise's last set (23 Dec), today only; the same answer again clears it. */
export function setEffort(ex: string, v: Effort): void {
  if (date() === today() && !locked()) gym.setEffort(date(), ex, v);
}
/** Last time's set, put into this set in one tap. */
export function fillSet(ex: string, i: number, w: number | null, reps: number): void {
  if (!before() && setsToday()) gym.fillSet(date(), ex, i, w, reps);
}
export function typeSet(ex: string, i: number, k: 'w' | 'r', v: number | null, d = date()): void {
  if (!before(d) && setsToday(d)) gym.typeSet(d, ex, i, k, v);
}
export function toggleSet(ex: string, i: number, reps: number | null, weight: number | null): void {
  if (locked() || !setsToday()) return;
  const r = gym.toggleSet(date(), ex, i, reps, weight);
  if (!r.ok) {
    toast(r.problem);
    return;
  }
  if (r.done) {
    buzz(TICK_BUZZ);
    if (date() === today()) startClock(date()); // in case the workout was started on another phone
  }
  if (r.rest) startRest(r.rest);
  else stopRest();
}

/* ----- body ----- */
/** The measurement sheet's Save, for day `d`: the sheet closes once they're saved. A first set for the day is there to
 *  see, so only read out; changing a day's measurements replaces them, so it offers Undo (batch F review). */
export function addMeasure(d: string, v: body.MeasIn): boolean {
  const had = bodyLog().meas.some((x) => x.d === d),
    back = snapshot(['body']),
    o = body.addMeasure(d, v);
  if (!o.ok || !had) return finish(o, 'Measurements saved');
  closeSheet();
  toast('Measurements changed', guarded(back, ['body']));
  return true;
}
export function deleteMeasure(d: string): void {
  undoable(['body'], 'Measurements removed', () => body.deleteMeasure(d));
}

/* ----- settings and editors ----- */
/** A number target. A weekly one raised mid-week counts from next week (this week keeps the lowest it had): it says
 *  so. */
/** Settings › Nutrition: one of the three Recipes switches (21 Dec). Moderate protein switched on also sets the protein
 *  target to 0.8 g per kg from today when a weight is known, said with Undo (which puts back the switch and the
 *  target). */
export function setFoodSwitch(k: FoodSwitch, on: boolean): void {
  const back = snapshot(['cfg']),
    r = fp.setFoodSwitch(k, on);
  if (r.protein === null) return;
  plan.setNumSetting('protein', String(r.protein), { lowOk: true });
  toast(`Protein target: ${r.protein} g a day`, guarded(back, ['cfg']));
}
/** Settings › Nutrition › Also leave out: one tick on or off, saved at once. No message: the tick is there to see. */
export const setFoodLeaveOut = (k: LeaveOut, on: boolean): void => fp.setLeaveOut(k, on);
/** Settings › Nutrition: how many times a day, from today (eats.ts). Reminders follow: a dropped snack's stops, one
 *  eaten again comes back. */
export function setEatingTimes(t: EatingTimes): void {
  fp.setEatingTimes(t);
  void refreshReminders();
}
export function setNumSetting(k: NumSetting, raw: string, o: { lowOk?: boolean } = {}): void {
  // Phase L5: with several study plans, each has its own target (L5 r1 #3); with none, there is nothing to set.
  if (!plan.setNumSetting(k, raw, o)) {
    toast(
      cfg().settings.studyPlans?.length
        ? 'Each study plan has its own target: set it in Study'
        : 'No study plans yet: add one in Study',
    );
    return;
  }
  const v = cfg().settings[k],
    max = k === 'protein' ? fp.proteinMaxNow() : null;
  // Moderate protein (21 Dec): a typed target over 1.3 g per kg is held there, and says so.
  if (max !== null && v === max && (num(raw) ?? 0) > max) toast(`${v} g a day: the most with Moderate protein on`);
  else if (WEEKLY.has(k) && lowestThisWeek(k) < v) toast(`From next week: ${NUM_WORDS[k]?.(v) ?? v}`);
}
/** Settings → Nutrition → Work my targets out again (17 Dec): the calculator's targets, set together (its own answer
 *  needs no "Use anyway?"), and its answers kept or cleared, with Undo. */
export function setFoodTargets(v: Used): void {
  const back = snapshot(['cfg']);
  for (const k of ['kcal', 'protein', 'carbs', 'fat', 'fibre'] as const)
    if (cfg().settings[k] !== v[k]) plan.setNumSetting(k, String(v[k]), { lowOk: true });
  plan.setCalc(v.kept);
  toast('Targets updated', guarded(back, ['cfg']));
}
/** The Nutrition tab's "Use it" (recalculate with today's weight): the calorie and protein targets the calculator
 *  gives with the weight now, and its kept answers with that weight, with Undo. */
export function takeRecalc(): void {
  const o = recalcOffer(today()),
    s = cfg().settings;
  // Only what the offer names: calories (when counted) and protein.
  if (o) setFoodTargets({ ...o, kcal: s.track.kcal ? o.kcal : s.kcal, carbs: s.carbs, fat: s.fat, fibre: s.fibre });
}
/** The Nutrition tab's "Keep mine": no offer again until the weight moves another 2 kg. The offer going is there to
 *  see, so it is only read out. */
export function keepTargets(): void {
  const o = recalcOffer(today());
  if (!o) return;
  const r = goalsCh.dismissKey(RECALC_KEY, keptValue(today(), o.kg));
  if (!r.ok) toast(r.problem);
  else say('Targets kept');
}
const WEEKLY = new Set<NumSetting>(['studyMin', 'brisk', 'lifts', 'pilates']);
const NUM_WORDS: Partial<Record<NumSetting, (n: number) => string>> = {
  studyMin: (n) => `${n} h of study a week.`,
  brisk: (n) => `${n} brisk minutes a week.`,
  lifts: (n) => `${n} a week.`,
  pilates: (n) => `${n} a week.`,
};
const lowestThisWeek = (k: NumSetting): number => {
  const ws = wkStart(today());
  return Math.min(...Array.from({ length: 7 }, (_, i) => targetsOn(cfg(), addD(ws, i))[k]));
};
export const setTextSetting = (k: 'goal' | 'className' | 'examName', raw: string): void => plan.setTextSetting(k, raw);
export const savePlan = (start: string, weeks: number): void => plan.savePlan(start, weeks);
export const setUnits = (u: Units): void => plan.setUnits(u);
export const setAppearance = (a: { look: Look; matchPhone: boolean; tint?: Tint }): void => plan.setAppearance(a);
export const toggleShow = (k: string): void => plan.toggleShow(k);
export function setTrack(p: Parameters<typeof plan.setTrack>[0]): void {
  plan.setTrack(p);
  if (p.food) foodRemindersFollow();
}
/** How food is tracked, one of the four answers (batch E), from today. */
export function setFood(p: Parameters<typeof plan.setFood>[0]): void {
  plan.setFood(p);
  foodRemindersFollow();
}
/** How food is tracked changed (batch E review): meal reminders stop with Just show my targets and come back with a
 *  way of logging (notify.ts mealsEaten), so this phone's reminders are sent again at once, as for eating times. */
export function foodRemindersFollow(): void {
  void refreshReminders();
}

/* ----- Phase L2: the short set-up and each area's own ----- */
/** An area's set-up, finished on its tab: one Undo for all of it, which brings the card back. Nothing is kept when a
 *  part is refused: the problem shows beside the card's button. */
export function finishSetup(area: SetupArea, a: SetupAnswers | PlannerAnswers): boolean {
  const back = snapshot(['cfg']),
    o = area === 'planner' ? setupCh.setUpPlanner(a as PlannerAnswers) : setupCh.SET_UP[area](a as SetupAnswers);
  if (!o.ok) {
    back();
    fail(o.problem, `setup-${area}`);
    return false;
  }
  clearFail();
  if (area === 'diet') foodRemindersFollow();
  setUpToast(area, back);
  return true;
}
/** An area just set up on its tab (its card, or Exercise's own pages, Your week D9): "Exercise is set up", with Undo
 *  (to `back`, the plan before) and the next area still to set up one tap away. */
/** Set-up saved with General fitness while a goal plan was in place (1 Jan): the goal plan stops, with Undo. */
export function saveStoppingGoal<T extends { ok: boolean }>(save: () => T): T {
  const back = snapshot(['cfg']),
    o = save();
  if (o.ok) toast('Goal plan stopped', guarded(back, ['cfg']));
  return o;
}
export function setUpToast(area: SetupArea, back: () => void): void {
  const undo = guarded(back, ['cfg']),
    // The next area still to set up, as Today's card lists them (follow-ups, 14 Dec): offered on the message, so it is
    // one tap away; you stay on the tab just set up. After the last one of a first run (nothing logged yet), all is
    // set up; an area switched on again later just says so (review N2).
    next = SETUP_AREAS.find((x) => needsSetup(x));
  toast(
    next || hasAnyData() ? `${setupName(area)} is set up` : 'All set up',
    () => {
      const m = undo();
      // The card comes back: the focus goes to its heading, not to the page (L2 r1 #3).
      if (m === undefined) focusWhenDrawn(`#su-${area}`);
      return m;
    },
    undefined,
    next ? { label: `Set up ${setupName(next)}`, run: () => goSetUp(next) } : undefined,
  );
}
/** Opens where an area is set up: its tab, or Plan week for Your week. */
export const goSetUp = (area: SetupArea): void =>
  area === 'planner' ? openWeekPage('planweek') : go(area === 'exercise' ? 'gym' : area === 'study' ? 'study' : 'food');
/** Settings → What you track: an area on or off (the three tabs through what is tracked, Planner through its own
 *  switch). */
export function setArea(a: SetupArea, v: boolean): void {
  // A first run's flag left over with nothing left to set up (review): an area switched on now gets its card.
  if (v && cleanSetup(cfg().settings.setup).flow && !SETUP_AREAS.some((x) => needsSetup(x))) plan.endFlow();
  if (a === 'exercise') plan.setTrack({ train: v });
  else if (a === 'study') plan.setTrack({ study: v });
  // Diet on again logs food as it did before (MyFitnessPal stays MyFitnessPal).
  else if (a === 'diet') {
    if (v) plan.setTrack({ food: plan.lastFood() });
    else plan.dietOff();
    foodRemindersFollow();
  } else plan.setPlanner(v);
}
/** The Planner area on or off (on again brings its set-up card back to Plan week). */
export const setPlanner = (on: boolean): void => plan.setPlanner(on);
/** Settings › Study: the study time and its weekend one (walkthrough, 31 Dec), placed as set-up places them. The
 *  choice shows on the page: no message. */
export const setStudyTimes = (at: WeekTimes): void => void setupCh.setStudyTimes(at);
/** Today's "Finish setting up" lines, hidden (with Undo). */
export function hideSetupNudge(): void {
  undoable(['cfg'], 'Hidden', plan.hideSetupNudge);
}
export const setSex = (v: 'female' | 'male' | 'unsaid'): void => plan.setSex(v);
/** The month and year of birth, set once. */
export const setBorn = (v: string): void => plan.setBorn(v);
export const setFestive = (on: boolean): void => plan.setFestive(on);
export const setHideNumbers = (on: boolean): void => plan.setHideNumbers(on);
export const setEffortTap = (on: boolean): void => plan.setEffortTap(on);
/** Settings → Diet: the diet type, from today, with Undo. */
export function setDietType(d: Diet): void {
  const r = setDiet(cfg(), d, today());
  if (!r.ok) {
    toast(r.problem);
    return;
  }
  commit(r);
  // The person's choice now (29 Dec): Nutrition's set-up card brings it back.
  plan.setDietChosen();
  // The radio shows it and a tap on the old one puts it back, so there is no message (toast plan Q3).
}

export const addExercise = (): number => plan.addExercise(ui.editingWorkout);
export function saveExercise(i: number, o: plan.ExerciseEdit, workout = ui.editingWorkout): void {
  plan.saveExercise(workout, i, o);
  closeSheet();
  say('Saved');
}
/** Settings › Workouts' Save: or, for a leg lift added near a race, Add after the race · Add now first, by the rule
 *  and sheet the own-split editor uses (race plans 6a, C; review). */
export function saveExerciseOrAsk(i: number, o: plan.ExerciseEdit): void {
  const workout = ui.editingWorkout,
    e = cfg().workouts[workout]?.items[i];
  if (e && raceAsk({ id: e.id, n: o.n }, e)) openSheet({ k: 'raceAdd', workout, i, edit: o });
  else saveExercise(i, o, workout);
}
export function deleteExercise(i: number): void {
  undoable(['cfg'], 'Exercise deleted', () => {
    plan.deleteExercise(ui.editingWorkout, i);
    closeSheet();
  });
}

/* ----- spreadsheet and calendar files ----- */
/** Hands a file to the phone: the share sheet on iPhone (Save to Files, AirDrop, Mail), or a download elsewhere. */
export async function saveFile(name: string, text: string, type: string): Promise<void> {
  const file = new File([text], name, { type });
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: name });
      return;
    }
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return;
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
/** The spreadsheet files on Export and delete. */
export type CsvKind = 'lifts' | 'weigh' | 'meas' | 'study' | 'food' | 'habits' | 'cardio';
const CSV: Record<CsvKind, { name: string; text: () => string }> = {
  lifts: { name: 'lifts', text: csv.liftsCsv },
  weigh: { name: 'weigh-ins', text: csv.weighCsv },
  meas: { name: 'measurements', text: csv.measuresCsv },
  study: { name: 'study', text: csv.studyCsv },
  food: { name: 'food', text: csv.foodCsv },
  habits: { name: 'habits', text: csv.habitsCsv },
  cardio: { name: 'cardio', text: csv.cardioCsv },
};
export const saveCsv = (k: CsvKind): void =>
  void saveFile(`slancio-${CSV[k].name}-${today()}.csv`, CSV[k].text(), 'text/csv');
export const saveCalendar = (): void =>
  void saveFile('slancio-week.ics', files.calendarText(today(), new Date()), 'text/calendar');

/* ----- Phase K: goals, the personal trainer and the coach's cards ----- */
/** A change to the goals, or the reason it can't be made. With `undo` (a split, a card put off) it says so with Undo;
 *  a goal's length or end, which the page shows, is only read out (toast plan, 22 Dec). */
function goalChange(msg: string, fn: () => Outcome, undo = false): boolean {
  const back = snapshot(['cfg']),
    o = fn();
  if (!o.ok) {
    toast(o.problem);
    return false;
  }
  if (undo) toast(msg, guarded(back, ['cfg']));
  else say(msg);
  return true;
}
/** Settings → Goals, training: ongoing (0) or a block of so many weeks. */
export const setTrainingWeeks = (weeks: number): boolean =>
  goalChange(weeks ? `Training: ${weeks} weeks` : 'Training: ongoing', () => goalsCh.setTrainingWeeks(weeks));
export const setGoalOngoing = (area: Area): boolean =>
  goalChange(`${area === 'study' ? 'Study' : 'Training'}: ongoing`, () => goalsCh.setOngoing(area));
export const restoreGoal = (area: Area): boolean =>
  goalChange('Your end date is back', () => goalsCh.restoreDated(area));
export const setStudyExam = (date: string): boolean =>
  goalChange('Study: until your exam', () => goalsCh.setStudyExam(date));
/** The end of a dated goal: run it again, or carry on with no end date. The card goes with the answer: Undo. */
export const finishGoal = (area: Area, choice: 'again' | 'ongoing'): boolean =>
  goalChange(
    choice === 'again' ? 'Running it again' : 'Carrying on, no end date',
    () => goalsCh.finishWith(area, choice),
    true,
  );
/** The personal trainer: use a split, ongoing (weeks 0) or for a block of weeks, with one Undo for all of it. */
export function applySplit(a: Answers, id: SplitId, weeks: number, weekdays?: number[]): boolean {
  if (
    !goalChange('Done. Your past workouts are kept.', () => goalsCh.applySplit(a, id, weeks, today(), weekdays), true)
  )
    return false;
  closeSheet();
  go('gym');
  return true;
}
/** Change version (home-kit plan, mockup 7): another rung from now on, with Undo. */
export function changeVersion(e: Exercise, to: string): boolean {
  return acceptCard(versionChange(e, to));
}
/** "What you have at home" saved (home-kit plan section 11): kept for Settings and "Home workout today"; a ready-made
 *  home plan is built again from it (the person's own swaps go, as the sheet said), with the trainer's answers. One
 *  Undo for all of it. */
export function saveHomeKit(kit: HomeKit[], dbMax: number | null): void {
  const s = exCh.kitPlan();
  const keep = (): void => {
    exCh.setHomeKit(kit, dbMax);
    if (s) exCh.chooseSplit({ id: s, kit });
    const tr = cfg().trainer;
    if (tr && (tr as { place?: string }).place === 'home') {
      cfg().trainer = { ...cleanAnswers(tr), kit: [...kit] };
      save('cfg');
    }
  };
  // Workouts built again lose the person's own swaps: Undo. The kit alone is there to see: read out.
  if (s) undoable(['cfg'], 'Saved. Workouts rebuilt', keep);
  else {
    keep();
    say('Saved');
  }
  closeSheet();
}
/** The words after accepting a coach's card. */
const ACCEPTED: Record<Card['kind'], string> = {
  progression: 'Next time: the new weight',
  stall: 'Next time: the new weight',
  lighter: 'Lighter week planned',
  swap: 'Swapped',
  cardio: 'Cardio plan changed',
  sets: 'A third set from next time',
};
/** A coach's card: Accept applies it (with Undo); "Not now" hides it until something changes (with Undo). */
export function acceptCard(card: Card): boolean {
  const r = goalsCh.acceptCard(card);
  if (!r.ok) {
    toast(r.problem);
    return false;
  }
  closeSheet();
  toast(card.done ?? ACCEPTED[card.kind], r.undo);
  return true;
}
/** A card's second way to accept (a cardio clash's "Make it easy"), with Undo. */
export function acceptAlt(card: Card): boolean {
  const r = goalsCh.acceptAltCard(card);
  if (!r.ok) {
    toast(r.problem);
    return false;
  }
  closeSheet();
  toast(card.alt?.done ?? (card.kind === 'cardio' ? 'Made it an easy session' : ACCEPTED[card.kind]), r.undo);
  return true;
}
export const notNowCard = (card: Card): boolean => goalChange('Hidden for now', () => goalsCh.dismissCard(card), true);
/** C7: a card's own "Keep it": put off as "Not now" is, while what it was worked out from is the same. */
export const keepCard = (card: Card): boolean => goalChange('Kept as it is', () => goalsCh.dismissCard(card), true);
/** A note's page link (H2: "You can set up an event now"), once the page it opened closes: the note is answered, as
 *  Got it does, so it shows once. Nothing to say: the page has said it. */
export const answerCardLink = (card: Card): boolean => goalsCh.dismissCard(card).ok;
/** A note card's "Got it": put off as "Not now" is, but it says it was noted (K-int r2 #8). */
export const gotItCard = (card: Card): boolean => goalChange('OK, noted', () => goalsCh.dismissCard(card), true);
/** Swap an exercise in today's workout for another (owner, 18 Dec 23:08): today only. */
export function swapToday(id: string, to: string): boolean {
  if (before()) return false;
  if (!gym.swapToday(date(), id, to)) return false;
  closeSheet();
  // The exercise on screen changes: read out.
  say(`Swapped for ${EXERCISES[to]?.n ?? 'another'} today`);
  return true;
}
/** The same swap from now on: the plan changes from today (the coach's swap), and today's own swap goes. */
export function swapFromNow(id: string, to: string): boolean {
  if (before()) return false;
  const card = swapFromNowCard(id, to);
  if (!card || !acceptCard(card)) return false;
  // The plan has it now, so today's own swap goes.
  gym.swapToday(date(), id, null);
  return true;
}
/** "Home workout today": the day's workout in its home version, or back to the gym's. The same button puts it back,
 *  so there is no Undo bar (toast plan Q3) and, as the sheet closes, it is read out; but the home version replaces the
 *  day's own swaps, which the button doesn't bring back, so then it says so with Undo (review, 22 Dec). */
export function homeToday(on: boolean, kit: readonly HomeKit[] | undefined = cfg().settings.homeKit): boolean {
  const d = date(),
    names: DocName[] = [monthDoc(d)],
    back = snapshot(names, d),
    swaps = on && !!Object.keys(readDay(d).gym?.swap ?? {}).length;
  if (before(d)) return false;
  if (!gym.homeToday(d, on, kit)) return false;
  closeSheet();
  const m = on ? 'Home version today' : 'Gym version today';
  if (swaps) toast(m, guarded(back, names, d));
  else say(m);
  return true;
}
/** "Lighter today" (23 Dec, exercise reference 1-L): half the sets at the same weights, today only, said once with Undo.
 *  Back to all sets is said as the sheet closes. */
export function liteToday(on: boolean): boolean {
  const d = date(),
    names: DocName[] = [monthDoc(d)],
    back = snapshot(names, d);
  const key = readDay(d).gym?.choice ?? '';
  if (before(d)) return false;
  if (d !== today() || (on && !liteCuts(key, d)) || !gym.liteToday(d, on)) return false;
  closeSheet();
  if (on) toast('Half the sets today, same weights', guarded(back, names, d));
  else say('All sets today');
  return true;
}
/** "Home workout today" the first time (home-kit plan, answer 10): the kit asked in the sheet, kept for next time,
 *  then the home version. */
export function homeTodayWith(kit: HomeKit[]): boolean {
  exCh.setHomeKit(kit, cfg().settings.homeDbMax ?? null);
  return homeToday(true, kit);
}

/* ----- Phase L3: the Planner (work hours, one day's times, "When did you go?") ----- */
/** Stores a Planner change with Undo and says so; a refusal is shown beside the form (`at`), or as a message. */
function planned(r: Done | { ok: false; problem: string }, msg: string, at = 'sheet'): boolean {
  if (!r.ok) {
    fail(r.problem, at);
    return false;
  }
  clearFail();
  stored(r, msg);
  return true;
}
/** Saves the work hours (Settings › Planner › Work), from today. */
export const saveWork = (w: WorkHours): boolean =>
  planned(wk.saveWork(fresh(), w, today()), 'Work hours saved', 'work');
/** One day's work changed for that day only (an extra shift, other hours, leave or a day off), or back to usual. */
export const setWorkDay = (d: string, o: OneOff | null): boolean =>
  planned(
    wk.setWorkDay(fresh(), d, o, today()),
    o ? `Work on ${fmtD(d)} changed` : `${fmtD(d)} is back to your usual hours`,
  );
/** A week's hours, for work that changes every week. */
export const setWorkWeek = (ws: string, week: WorkWeek): boolean =>
  planned(wk.setWorkWeek(fresh(), ws, week, today()), 'Work hours for the week saved');
/** Something planned at another time on one day only (Plan week), or back to its usual time; `added` for a time given
 *  to something planned any time that day (point 7, 30 Dec). */
export const planAt = (d: string, key: string, at: { s: string; e: string } | null, added = false): boolean =>
  !before(d) &&
  planned(
    wk.planAt(fresh(), readDay, d, key, at, today()),
    at ? `${added ? 'Planned for' : 'Moved to'} ${at.s} on ${fmtD(d)}` : 'Back to its usual time',
  );
/** "When did you go?": when something ticked without a timer really happened, on the day shown. */
export function setWhen(what: wk.When, hhmm: string): boolean {
  if (locked()) return false;
  return planned(wk.setWhen(fresh(), readDay, date(), what, hhmm, today()), `Moved to ${hhmm}`);
}
/** "When did you have it?": the time a logged meal was had, on the day shown. */
export function setMealTime(slot: DaySlot, hhmm: string): boolean {
  if (locked()) return false;
  return planned(setMealTimePure(fresh(), readDay, date(), slot, hhmm), `${slotNameOn(slot, date())} at ${hhmm}`);
}
/* ----- Phase L4: splits, "Your own" and cardio plans ----- */
/** "Use this split" in the "Your own" editor: the draft from today, on its weekdays, with Undo. A problem (an empty
 *  day, the wrong number of weekdays) shows on the page and nothing is stored. */
export function applyOwnSplit(): boolean {
  const d = own.ownDraft(),
    bad = own.ownProblem(d);
  if (bad) {
    own.ownSay(bad);
    buzz([20, 40, 20]);
    return false;
  }
  const back = snapshot(['cfg']),
    o = exCh.chooseSplit({ id: 'own', own: d.own, weekdays: d.weekdays });
  if (!o.ok) {
    own.ownSay(o.problem);
    return false;
  }
  own.dropOwn();
  toast('Your own split is in use', guarded(back, ['cfg']));
  return true;
}
/** The gym split's easier week: every 4th, 5th or 6th week, from today. The choice shows it: no message. */
export function setGymCadence(c: Cadence): void {
  const o = exCh.setGymCadence(c);
  if (!o.ok) toast(o.problem);
}
/** A change to the cardio plan from today (null stops it). Closes the sheet it came from. With `undo` (a session
 *  removed, the plan stopped, a week chosen for you) it says so with Undo; otherwise the change is there to see, so
 *  `msg` is only read out (toast plan, 22 Dec). */
export function saveCardioPlan(p: CardioPlan | null, msg: string, undo = false): boolean {
  const back = snapshot(['cfg']),
    o = exCh.saveCardio(p);
  if (!o.ok) {
    fail(o.problem);
    return false;
  }
  closeSheet();
  if (undo) toast(msg, guarded(back, ['cfg']));
  else say(msg);
  return true;
}
/** O5, Move… just this week: a set session on `d` to another day of its week from today on (`to`), or back to its
 *  usual day (null), from today. A move says so with Undo; going back is there to see. */
export function moveCardioWeek(d: string, id: string, to: string | null): boolean {
  const o = moveOffer(d, id),
    p = exerciseOf(cfg()).plan?.cardio;
  if (!o || !p || (to != null && !o.days.some((x) => x.date === to && !x.taken)) || (to == null && !o.back)) {
    fail('That day can’t take it.');
    return false;
  }
  const next = moveIn(p, wkStart(d), id, to == null ? null : dow(to));
  if (!next) return false;
  // From today, as every change is (a session ticked today keeps today as it was: exerciseplan.ts cardioWeek).
  return to == null
    ? saveCardioPlan(next, `Back to ${dayFull(o.usual)}`)
    : saveCardioPlan(next, `Moved to ${dayFull(dow(to))}`, true);
}
/** Race plans 6a, C (Q8): a leg exercise added "after the race" (`<workout>:<exercise>`), left out until then. */
export function addAfterRace(workout: string, id: string): boolean {
  const c = exerciseOf(cfg()).plan?.cardio,
    g = c?.goal;
  if (!c || !g) return false;
  const key = `${workout}:${id}`,
    o = exCh.saveCardio({ ...c, goal: { ...g, later: [...new Set([...(g.later ?? []), key])] } });
  if (!o.ok) fail(o.problem);
  return o.ok;
}
/** Race plans 6a, B3: Train for something saved with its gym days (startGoal), with Undo putting the plan back. */
export function startGoalPlan(p: CardioPlan, pick: GymDaysOption | null, msg: string): boolean {
  const back = snapshot(['cfg']),
    o = exCh.startGoal(p, pick);
  if (!o.ok) {
    fail(o.problem);
    return false;
  }
  closeSheet();
  toast(msg, guarded(back, ['cfg']));
  return true;
}
/** Review: "Stop training for this", with the old split put back when Switch back was chosen, with Undo. */
export function stopGoalPlan(p: CardioPlan, back: boolean): boolean {
  const snap = snapshot(['cfg']),
    o = exCh.stopGoal(p, back);
  if (!o.ok) {
    fail(o.problem);
    return false;
  }
  closeSheet();
  toast('Plan stopped: your own week', guarded(snap, ['cfg']));
  return true;
}
/** A cardio session ticked off on its day (a tick, not timed: owner's decision), or unticked with Undo (its minutes,
 *  distance and time go with it). One tap on its row, on Today, the Exercise tab or a day page. Never on a day saved
 *  as it was, nor before its day. */
export function toggleCardio(d: string, s: { id: string; act: Activity; type?: SessionType }): void {
  if (locked(d) || d > today()) return;
  if (readDay(d).cardio?.some((l) => l.id === s.id)) {
    untickCardio(d, s.id);
    return;
  }
  const o = exCh.tickCardio(d, s);
  if (!o.ok) toast(o.problem);
  else buzz(TICK_BUZZ);
}
/** Unticks a cardio session on day `d`, with Undo. */
export function untickCardio(d: string, id: string): void {
  if (locked(d) || !readDay(d).cardio?.some((l) => l.id === id)) return;
  undoable([monthDoc(d)], 'Session unticked', () => exCh.untickCardio(d, id), d);
}
/** The cardio sheet's Save: ticks the session off (if it wasn't) with its minutes, distance and when you went, each
 *  optional (`at` left out keeps the time given before; null clears it). Not on a day saved as it was, nor ahead, nor
 *  with a time later than now today (it is what happened). */
export function logCardio(
  d: string,
  s: { id: string; act: Activity; type?: SessionType },
  o: {
    mins: number | null;
    km: number | null;
    at?: string | null;
    work?: boolean;
    route?: string | null;
    name?: string | null;
  },
): boolean {
  if (locked(d)) return false;
  if (d > today()) {
    fail('You can tick it off on the day.');
    return false;
  }
  if ((o.mins != null && !(o.mins >= 1 && o.mins <= 1440)) || (o.km != null && !(o.km > 0 && o.km <= 500))) {
    fail(`Enter minutes from 1 to 1440 and a distance up to ${fmtDist(500)}.`);
    return false;
  }
  if (o.at && !cleanTime(o.at)) {
    fail('Enter a time like 18:30');
    return false;
  }
  if (o.at && wk.afterNow(d, o.at)) {
    fail(wk.AFTER_NOW);
    return false;
  }
  // Cardio extras (running list #30): a route is kept with its distance; a full list takes no new one (review: none
  // drops off to make room).
  if (o.route && o.km == null) {
    fail('Add the distance to save the route.');
    return false;
  }
  if (o.route && routeFull(cfg().settings.routes, o.route)) {
    fail(`You can have up to ${MAX_ROUTES} routes`);
    return false;
  }
  const was = !!readDay(d).cardio?.some((l) => l.id === s.id),
    r = exCh.tickCardio(d, s, o);
  if (r.ok && o.route && o.km != null) exCh.keepRoute(o.route, o.km);
  if (r.ok && !was) buzz(TICK_BUZZ);
  return finish(r, was ? 'Saved' : 'Ticked off');
}
/** Batch G (the cross-training research, changes 2 and 3): an easy goal-plan session done as a ride, swim or row, for
 *  the minutes given: ticked off under the activity done, so it counts there and never in the planned activity's
 *  longest in the last 30 days. */
export function logSwap(d: string, s: { id: string }, as: 'cycle' | 'swim' | 'row', mins: number | null): boolean {
  return logCardio(d, { id: s.id, act: as, type: 'easy' }, { mins, km: null, at: null });
}
/** Cardio extras: a saved route taken off the list, with Undo (Settings › Cardio and classes). */
export function removeRoute(name: string): void {
  undoable(['cfg'], 'Route removed', () => {
    exCh.removeRoute(name);
  });
}

/** The exam taper's question on Study (ranked list 1, 17 Dec): Ease or Keep as it is, from today, kept for that exam on
 *  every phone, with Undo. */
export function answerTaper(o: TaperOffer, ease: boolean): void {
  undoable(['cfg'], ease ? 'Training eases for the last 2 weeks' : 'Training stays as it is', () => {
    if (o.on !== ease) plan.setTaper(ease);
    goalsCh.dismissKey(o.key, o.date);
  });
}
/** Plan week's question about a night under 7 hours in bed (ranked list 3, 17 Dec): the answer is only kept, with
 *  Undo; nothing else changes. */
export function answerInBed(n: Night): void {
  undoable(['cfg'], 'Noted', () => {
    goalsCh.dismissKey(INBED_KEY, inBedSig(n, today()));
  });
}
/** The Weigh-ins page (readiness R12): every day or a day of the week switches weight tracking on if it was off, as
 *  set-up does; Never leaves no weigh-in days (no reminders) and the weight is still tracked. */
export function setWeighIns(days: number[], freq: 'daily' | 'weekly' | 'never'): void {
  if (freq !== 'never' && !cfg().settings.track.weight) plan.setTrack({ weight: true });
  plan.setWeighDays(days);
}
