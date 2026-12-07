// What a tap does: each action makes a change (in changes/) to the day on screen, then handles the screen:
// closing the sheet, a message or Undo, a buzz, the rest timer. Only the screen code calls these.
// The changes themselves take the day explicitly and never touch the screen, so they can be tested alone.
import { addD, today } from '../../shared/model/dates.ts';
import { CLASS_ID } from '../../shared/model/defaults.ts';
import type { DocName, Feel, Kind, Look, NumSetting, Off, Slot } from '../../shared/model/types.ts';
import { resetClock, startClock, stopClock, unstopClock } from './clock.ts';
import * as body from './changes/body.ts';
import * as day from './changes/day.ts';
import * as files from './changes/files.ts';
import * as gym from './changes/gym.ts';
import * as meals from './changes/meals.ts';
import type { Outcome } from './changes/outcome.ts';
import * as plan from './changes/plan.ts';
import { docNames, fingerprint, hasPlan, monthDoc, readDay, resetPlan as resetPlanDoc, snapshot } from './docs.ts';
import { classLabel } from './plan.ts';
import { buzz, clearFail, closeSheet, fail, go, setUi, startRest, stopRest, toast, ui } from './ui.ts';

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
const buzzIf = (on: boolean | null): void => {
  if (on) buzz();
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
export const setBrisk = (v: number | null): void => day.setBrisk(date(), v);
export const setWeight = (v: number | null): void => day.setWeight(date(), v);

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
  meals.clearMfp(date());
  closeSheet();
}
export const addFood = (n: string, kcal: number | null, p: number | null): boolean =>
  finish(meals.addFood(date(), n, kcal, p));
export function deleteFood(i: number): void {
  const d = date();
  undoable([monthDoc(d)], 'Removed', () => meals.deleteFood(d, i), d);
}

/* ----- gym ----- */
export function train(choice: string): void {
  stopRest();
  setUi({ sheet: null, gymStep: 0 });
  // A different workout (or none) starts the clock afresh.
  if ((readDay(date()).gym?.choice ?? '') !== choice) resetClock(date());
  gym.train(date(), choice);
  // The workout clock runs on this phone from the moment a workout is started today.
  if (choice && choice !== 'none' && choice !== CLASS_ID && date() === today()) startClock(date());
  // A workout opens the Gym screen. The class is just logged, unless it was chosen on Today.
  if (choice && choice !== 'none' && (choice !== CLASS_ID || ui.tab === 'today')) go('gym');
}
export function toggleGymDone(): void {
  const done = gym.toggleGymDone(date());
  // Only today's clock: finishing (or carrying on with) an older day must not stamp a time days later.
  if (date() === today()) {
    if (done) stopClock(date());
    else if (done === false) unstopClock(date());
  }
  if (!done) return;
  stopRest();
  buzz([30, 40, 30]);
  toast(readDay(date()).gym?.choice === CLASS_ID ? `${classLabel()} class logged` : 'Workout logged. Well done.');
}
export const setFeel = (feel: Feel): void => gym.setFeel(date(), feel);
export const stepSet = (ex: string, i: number, k: 'w' | 'r', dir: 1 | -1, current: number | null): void =>
  gym.stepSet(date(), ex, i, k, dir, current);
export const typeSet = (ex: string, i: number, k: 'w' | 'r', v: number | null): void =>
  gym.typeSet(date(), ex, i, k, v);
export function toggleSet(ex: string, i: number, reps: number | null, weight: number | null): void {
  const r = gym.toggleSet(date(), ex, i, reps, weight);
  if (!r.ok) {
    toast(r.problem);
    return;
  }
  if (r.done) {
    buzz();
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
export const setPick = (weekday: number, s: Slot, v: string): void => plan.setPick(weekday, s, v);
export const setLook = (l: Look): void => plan.setLook(l);
export const setMatchPhone = (on: boolean): void => plan.setMatchPhone(on);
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
export const saveCalendar = (): void =>
  void saveFile('slancio-week.ics', files.calendarText(today(), new Date()), 'text/calendar');
