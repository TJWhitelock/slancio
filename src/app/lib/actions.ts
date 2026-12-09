// What a tap does: each action makes a change (in changes/) to the day on screen, then handles the screen:
// closing the sheet, a message or Undo, a buzz, the rest timer. Only the screen code calls these.
// The changes themselves take the day explicitly and never touch the screen, so they can be tested alone.
import type { MealPrefs, Rotation } from '../../shared/model/rotations.ts';
import * as csv from './csv.ts';
import { addD, hm, num, today } from '../../shared/model/dates.ts';
import { CLASS_ID } from '../../shared/model/defaults.ts';
import type { DocName, Feel, Kind, Look, NumSetting, Off, Slot } from '../../shared/model/types.ts';
import { clockOf, resetClock, setClock, startClock, stopClock, unstopClock } from './clock.ts';
import * as body from './changes/body.ts';
import * as day from './changes/day.ts';
import * as files from './changes/files.ts';
import * as gym from './changes/gym.ts';
import * as meals from './changes/meals.ts';
import type { Outcome } from './changes/outcome.ts';
import * as plan from './changes/plan.ts';
import { cfg, docNames, fingerprint, hasPlan, monthDoc, readDay, resetPlan as resetPlanDoc, snapshot } from './docs.ts';
import { activeGym, classLabel, isWorkout, setsIn, workoutUnderWay } from './plan.ts';
import { QUICK } from './eat.ts';
import type { Choice, Length, Place } from '../../shared/model/programmes.ts';
import { running, runs } from './study.ts';
import {
  buzz,
  clearFail,
  closeSheet,
  fail,
  go,
  markFinished,
  openWorkout,
  setUi,
  startRest,
  stopRest,
  toast,
  ui,
} from './ui.ts';

const date = (): string => ui.date;
export { MAX_FILE } from './changes/files.ts';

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
/** A form was submitted: show the problem beside it, or close it and confirm. */
function finish(o: Outcome, message?: string, at = 'sheet'): boolean {
  if (!o.ok) {
    fail(o.problem, at);
    return false;
  }
  if (at === 'sheet') closeSheet();
  else clearFail();
  if (message) toast(message);
  return true;
}
/** The short buzz for ticking something (design review 3.5). Only these actions buzz for a tick. */
export const TICK_BUZZ = 10;
const buzzIf = (on: boolean | null): void => {
  if (on) buzz(TICK_BUZZ);
};

/* ----- moving between days ----- */
export const goDay = (d: string): void => setUi({ date: d, gymStep: 0 });
export const shiftDay = (n: number): void => setUi({ date: n === 0 ? today() : addD(ui.date, n), gymStep: 0 });

/* ----- the day's schedule ----- */
export const tick = (id: string): void => buzzIf(day.tick(date(), id));
export const tickExtra = (id: string): void => buzzIf(day.tickExtra(date(), id));
export function removeExtra(id: string): void {
  const d = date();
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
export const unskip = (id: string): void => day.unskip(date(), id);
export function skipToday(id: string): void {
  day.skipToday(date(), id);
  closeSheet();
}
export function moveStudy(id: string, to: string): void {
  const msg = day.moveStudy(date(), id, to);
  if (msg) toast(msg);
  closeSheet();
}
export function addStudy(m: number, isDone = false): void {
  if (!Number.isFinite(m) || m < 1 || m > 1440) {
    fail('Enter between 1 minute and 24 hours.');
    return;
  }
  day.addStudy(date(), m, isDone);
  closeSheet();
}
export const setTaper = (on: boolean): void => plan.setTaper(on);
/** Sets up a programme's workouts, with Undo (which puts the old workouts back). */
export function applyProgramme(c: Choice, length: Length, place: Place): boolean {
  const back = snapshot(['cfg']),
    o = plan.applyProgramme(c, length, place);
  if (!o.ok) {
    fail(o.problem);
    return false;
  }
  toast('Programme set up. Your past workouts are kept.', guarded(back, ['cfg']));
  go('gym');
  return true;
}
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
/** Marks a week's review as read (on its Sunday). */
export const markReviewed = (sunday: string): void => day.markReviewed(sunday);
/** Starts the study timer today, for a study block or extra (`id`) and a subject. */
export function startStudy(id?: string, sub?: string): void {
  const t = today();
  if (running(t)) {
    toast('A study timer is already running');
    return;
  }
  day.startRun(t, Date.now(), id, sub);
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
export const saveHabit = (k: string | null, f: plan.HabitForm): boolean =>
  finish(k ? plan.editHabit(k, f) : plan.addHabit(f), k ? 'Habit saved' : 'Habit added');
/** Removes a habit, with Undo. Logged days keep their entries. */
export function removeHabit(k: string): void {
  const h = cfg().habits.find((x) => x.k === k);
  undoable(['cfg'], `Removed ${h?.label ?? 'the habit'}`, () => {
    plan.removeHabit(k);
    closeSheet();
  });
}
/** Saves the answers for weeks of meals (as each is changed). */
export const saveMealPrefs = (p: MealPrefs): void => plan.saveMealPrefs(p);
/** Uses one of the suggested weeks of meals, with Undo. */
export function applyWeek(id: Rotation['id']): void {
  const back = snapshot(['cfg']);
  const r = plan.applyWeek(id);
  if (!r.ok) {
    fail(r.problem);
    return;
  }
  toast('Your week of meals is set. See it on Eat.', guarded(back, ['cfg']));
}
/** Removes a subject, with Undo. */
export function removeSubject(n: string): void {
  undoable(['cfg'], `Removed ${n}`, () => plan.removeSubject(n));
}
/** Corrects how long a ticked study block (or extra study) took. */
export function setStudyMinutes(id: string, m: number): void {
  if (!day.setStudyMinutes(date(), id, m)) {
    fail('Enter between 1 minute and 24 hours.');
    return;
  }
  clearFail();
  toast(`Study time saved: ${Math.round(m)} min`);
}
export const addItem = (o: day.NewItem): boolean => finish(day.addItem(date(), o), 'Added');
export const saveExtra = (id: string, o: { label: string; s: string; e: string }): boolean =>
  finish(day.saveExtra(date(), id, o), 'Saved');
export function setOff(v: Off | ''): void {
  day.setOff(date(), v);
  closeSheet();
}
export const togglePeriod = (): void => day.togglePeriod(date());
export const toggleHabit = (k: string): void => buzzIf(day.toggleHabit(date(), k));
// A box saves on leaving, which can come after the day on screen has changed (a swipe while typing), so the boxes
// pass the day they were drawn for (`d`), and the value never lands on another day.
export const setBrisk = (v: number | null, d = date()): void => day.setBrisk(d, v);
export const setHabitNum = (k: string, v: number | null, d = date()): void => day.setHabitNum(d, k, v);
export const setWeight = (v: number | null): void => day.setWeight(date(), v);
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
    fail(WEIGHT_RANGE, 'weighlog');
    return;
  }
  clearFail();
  day.setWeight(d, v);
}
/** Saves the weigh-in sheet for day `d`: a weight between 20 and 300 kg, or says what's wrong and keeps it open. */
const WEIGHT_RANGE = 'Enter your weight in kg: more than 20 and less than 300.';
export function saveWeighIn(d: string, v: number | null): void {
  if (v == null || !(v > 20 && v < 300)) {
    fail(WEIGHT_RANGE);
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

/* ----- the weekly schedule ----- */
export const saveBlock = (
  weekday: number,
  id: string,
  o: { label: string; s: string; e: string; kind: Kind },
): boolean => finish(plan.saveBlock(weekday, id, o), 'Saved');
export function deleteBlock(weekday: number, id: string): void {
  undoable(['cfg'], 'Deleted', () => {
    plan.deleteBlock(weekday, id);
    closeSheet();
  });
}
export function copySchedule(from: number, to: number): void {
  undoable(['cfg'], 'Copied', () => plan.copySchedule(from, to));
}
/** Puts the plan back to the blank starter plan, with Undo. History stays. */
export function resetPlan(): void {
  undoable(['cfg'], 'Plan settings reset', () => {
    resetPlanDoc();
    closeSheet();
  });
}

/* ----- meals ----- */
/** Ticks or unticks a meal. Unticking one that was typed in ("Had something else", or edited) offers Undo,
 *  because it removes what was typed. */
export function toggleMeal(s: Slot): void {
  const d = date(),
    had = readDay(d).meals?.[s];
  if (had?.done && had.own) undoable([monthDoc(d)], 'Removed what you had', () => meals.toggleMeal(d, s), d);
  else buzzIf(meals.toggleMeal(d, s));
}
export function pickMeal(s: Slot, v: string): void {
  meals.pickMeal(date(), s, v);
  closeSheet();
}
export function saveAte(s: Slot, o: meals.Ate): boolean {
  const ok = finish(meals.saveAte(date(), s, o), 'Saved');
  if (ok) buzz();
  return ok;
}
export const saveMfp = (m: Parameters<typeof meals.saveMfp>[1]): boolean =>
  finish(meals.saveMfp(date(), m), 'Totals saved');
export function clearMfp(): void {
  const d = date();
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
  finish(meals.addFood(date(), n, kcal, p));
/** One tap on Eat: adds a quick protein amount or a recent food to the day, says so, and offers Undo. */
export function quickFood(n: string, kcal: number, p: number): void {
  const d = date(),
    names: DocName[] = [monthDoc(d)],
    back = snapshot(names, d);
  if (!meals.addFood(d, n, kcal, p).ok) return;
  buzz();
  toast(`Added ${QUICK.test(n) ? `${p} g protein` : n}`, guarded(back, names, d));
}
export function deleteFood(i: number): void {
  const d = date();
  undoable([monthDoc(d)], 'Removed', () => meals.deleteFood(d, i), d);
}

/* ----- gym ----- */
/** Whether any set of the day's workout is done or has a weight typed in (what clearing the workout would lose). */
export const setsLogged = (d = date()): boolean => setsIn(readDay(d).gym);
export function train(choice: string): void {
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
  gym.train(d, choice);
  // The workout clock runs on this phone from the moment a workout is started today.
  if (isWorkout(choice) && date() === today()) startClock(date());
  // A workout opens workout mode. The class is just logged, unless it was chosen on Today (then Train shows it). No
  // workout (or not training) leaves workout mode for Train.
  if (isWorkout(choice)) openWorkout();
  else if (choice === CLASS_ID ? ui.tab === 'today' : ui.workout) go('gym');
  if (back)
    toast(
      choice === 'none'
        ? 'Not training today'
        : choice
          ? `Changed to ${choice === CLASS_ID ? classLabel() : (cfg().workouts[choice]?.name ?? 'another workout')}`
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
 *  otherwise Train. The bar always means today's. */
export function resumeWorkout(d = today()): void {
  if (d !== date()) setUi({ date: d, gymStep: 0 });
  if (workoutUnderWay(d)) openWorkout();
  else go('gym');
}
export function toggleGymDone(): void {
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
  const done = gym.toggleGymDone(d);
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
  if (ui.workout) go('gym');
  stopRest();
  buzz([30, 40, 30]);
  if (choice === CLASS_ID || !back) {
    toast(choice === CLASS_ID ? `${classLabel()} class logged` : 'Workout saved');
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
export const setFeel = (feel: Feel): void => gym.setFeel(date(), feel);
/** Last time's set, put into this set in one tap. */
export function fillSet(ex: string, i: number, w: number | null, reps: number): void {
  if (setsToday()) gym.fillSet(date(), ex, i, w, reps);
}
export function typeSet(ex: string, i: number, k: 'w' | 'r', v: number | null, d = date()): void {
  if (setsToday(d)) gym.typeSet(d, ex, i, k, v);
}
export function toggleSet(ex: string, i: number, reps: number | null, weight: number | null): void {
  if (!setsToday()) return;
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
export const addMeasure = (w: number | null, h: number | null): boolean =>
  finish(body.addMeasure(date(), w, h), 'Measurements saved', 'meas');
export function deleteMeasure(d: string): void {
  undoable(['body'], 'Measurements removed', () => body.deleteMeasure(d));
}
export function logPhotos(): void {
  body.logPhotos(date());
  toast('Photos logged');
}
export function deletePhoto(d: string): void {
  undoable(['body'], 'Photo date removed', () => body.deletePhoto(d));
}
export const addBlood = (v: body.Bloods): boolean => finish(body.addBlood(date(), v), 'Results saved', 'blood');
export function deleteBlood(i: number): void {
  undoable(['body'], 'Results removed', () => body.deleteBlood(i));
}
export const dismissCard = (k: string): void => body.dismissCard(k, today());

/* ----- settings and editors ----- */
export const setNumSetting = (k: NumSetting, raw: string): void => plan.setNumSetting(k, raw);
export const setDateSetting = (k: 'start' | 'exam', raw: string): void => plan.setDateSetting(k, raw);
export const setTextSetting = (k: 'goal' | 'className' | 'examName', raw: string): void => plan.setTextSetting(k, raw);
export const setPlanWeeks = (n: number): void => plan.setPlanWeeks(n);
export const saveExam = (name: string, date: string): void => plan.saveExam(name, date);
export const savePlan = (start: string, weeks: number): void => plan.savePlan(start, weeks);
export const setPick = (weekday: number, s: Slot, v: string): void => plan.setPick(weekday, s, v);
export const setAppearance = (a: { look: Look; matchPhone: boolean }): void => plan.setAppearance(a);
export const toggleShow = (k: string): void => plan.toggleShow(k);
export const setTrack = (p: Parameters<typeof plan.setTrack>[0]): void => plan.setTrack(p);

export const addExercise = (): number => plan.addExercise(ui.editingWorkout);
export function saveExercise(i: number, o: plan.ExerciseEdit): void {
  plan.saveExercise(ui.editingWorkout, i, o);
  closeSheet();
  toast('Saved');
}
export function deleteExercise(i: number): void {
  undoable(['cfg'], 'Exercise deleted', () => {
    plan.deleteExercise(ui.editingWorkout, i);
    closeSheet();
  });
}
export const addMealOption = (): number => plan.addMealOption(ui.editingSlot);
export function saveMealOption(i: number, n: string, kcal: number | null, p: number | null): void {
  plan.saveMealOption(ui.editingSlot, i, n, kcal, p);
  closeSheet();
  toast('Saved');
}
export function deleteMealOption(i: number): void {
  undoable(['cfg'], 'Option deleted', () => {
    plan.deleteMealOption(ui.editingSlot, i);
    closeSheet();
  });
}

/* ----- backup, restore, profile and calendar files ----- */
export const backupText = (): string => files.backupText(today());
export const profileText = (): string => files.profileText(today());
/** Loads a setup file (the plan only) or a backup (everything), with Undo when it replaces an existing plan.
 *  Undoing a backup puts back every document that was here; days that only the backup had stay. */
export function restoreFrom(txt: string): boolean {
  const had = hasPlan(),
    before = docNames(),
    backPlan = snapshot(['cfg']),
    backAll = snapshot(before);
  const r = files.restoreFrom(txt);
  if (!r.ok) {
    fail(r.problem);
    return false;
  }
  closeSheet();
  const undo = !had ? undefined : r.kind === 'setup' ? guarded(backPlan, ['cfg']) : guarded(backAll, before);
  toast(r.kind === 'setup' ? 'Your plan is loaded' : 'Backup restored', undo);
  return true;
}
/** Hands a file to the phone: the share sheet on iPhone (Save to Files, AirDrop, Mail), or a download elsewhere. */
export async function saveFile(name: string, text: string, type = 'application/json'): Promise<void> {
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
/** The spreadsheet files on Backup and export. */
export type CsvKind = 'lifts' | 'weigh' | 'study' | 'food';
const CSV: Record<CsvKind, { name: string; text: () => string }> = {
  lifts: { name: 'lifts', text: csv.liftsCsv },
  weigh: { name: 'weigh-ins', text: csv.weighCsv },
  study: { name: 'study', text: csv.studyCsv },
  food: { name: 'food', text: csv.foodCsv },
};
export const saveCsv = (k: CsvKind): void =>
  void saveFile(`slancio-${CSV[k].name}-${today()}.csv`, CSV[k].text(), 'text/csv');
export const saveCalendar = (): void =>
  void saveFile('slancio-week.ics', files.calendarText(today(), new Date()), 'text/calendar');
