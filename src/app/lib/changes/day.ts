// Changes to one day: ticking things off, extras added for the day, skipping or moving, and the day's numbers.
// Every function takes the day it changes ("YYYY-MM-DD") and saves it.
import { fmtD, mins, uid } from '../../../shared/model/dates.ts';
import type { Block, Kind, Off } from '../../../shared/model/types.ts';
import { cfg, editDay, frozenDay, readDay, saveDay } from '../docs.ts';
import { blockMinutes } from '../plan.ts';
import { done, refuse, type Outcome } from './outcome.ts';
import { templateOn } from '../history.ts';
import { plansOn } from '../studyplans.ts';
import type { StudyType } from '../../../shared/model/studyplans.ts';
import { type PomLen, pomAt, pomMinutes, type Session } from '../studylog.ts';
import { logSession } from './study.ts';
import { MAX_HABIT_NUM } from '../../../shared/model/validate.ts';

/** A block of the plan in effect on the day (Phase I): a past day's own blocks, as they were then. */
const blockOn = (day: string, id: string): Block | undefined => templateOn(cfg(), day).find((x) => x.id === id);

/** Ticks or unticks a block from the weekly schedule. Returns whether it is now ticked (null if there is no such block). */
export function tick(day: string, id: string): boolean | null {
  const b = blockOn(day, id);
  if (!b) return null;
  const r = editDay(day);
  r.t ??= {};
  const now = !r.t[id];
  if (now) r.t[id] = { m: blockMinutes(b), k: b.kind, l: b.label };
  else delete r.t[id];
  saveDay(day);
  return now;
}
/** Ticks or unticks something added for this day only. Returns whether it is now done. */
export function tickExtra(day: string, id: string): boolean | null {
  const e = (editDay(day).extra ?? []).find((x) => x.id === id);
  if (!e) return null;
  e.done = !e.done;
  saveDay(day);
  return e.done;
}
export function removeExtra(day: string, id: string): void {
  const r = editDay(day);
  r.extra = (r.extra ?? []).filter((x) => x.id !== id);
  saveDay(day);
}
/** Puts a skipped or moved block back, and removes the copy from the day it was moved to. */
export function unskip(day: string, id: string): void {
  const r = editDay(day),
    sk = r.skip?.[id];
  if (!sk || !r.skip) return;
  if (sk.to) {
    const t = editDay(sk.to);
    t.extra = (t.extra ?? []).filter((x) => !(x.src === id && x.from === day));
    saveDay(sk.to);
  }
  delete r.skip[id];
  saveDay(day);
}
export function skipToday(day: string, id: string): void {
  const r = editDay(day);
  (r.skip ??= {})[id] = { to: '' };
  if (r.t) delete r.t[id];
  saveDay(day);
}
/** Moves a study block to another day (or just skips it when `to` is empty). Returns a message for a move. */
export function moveStudy(day: string, id: string, to: string): string | null {
  const b = blockOn(day, id);
  if (!b) return null;
  const r = editDay(day);
  (r.skip ??= {})[id] = { to };
  if (r.t) delete r.t[id];
  saveDay(day);
  if (!to) return null;
  (editDay(to).extra ??= []).push({
    id: uid(),
    label: b.label,
    mins: blockMinutes(b),
    kind: 'study',
    s: '',
    e: '',
    from: day,
    src: id,
  });
  saveDay(to);
  return `Moved to ${fmtD(to)}`;
}
/** Adds study to a day: planned for later (not done), or logged as done (study that already happened). */
export function addStudy(day: string, m: number, isDone = false): void {
  (editDay(day).extra ??= []).push({
    id: uid(),
    label: 'Extra study',
    mins: Math.round(m),
    kind: 'study',
    s: '',
    e: '',
    ...(isDone ? { done: true } : {}),
  });
  saveDay(day);
}
/** Corrects how long a ticked study block (or extra study added to the day) really took. Refuses anything that isn't
 *  ticked study, and any time outside 1 minute to 24 hours. Returns whether it changed. */
export function setStudyMinutes(day: string, id: string, m: number): boolean {
  if (!Number.isFinite(m) || m < 1 || m > 1440) return false;
  // Check before editing, so a refusal never leaves an empty day behind.
  const seen = readDay(day);
  if (!(seen.t?.[id]?.k === 'study' || (seen.extra ?? []).some((e) => e.id === id && e.kind === 'study'))) return false;
  const r = editDay(day),
    t = r.t?.[id],
    x = (r.extra ?? []).find((e) => e.id === id);
  if (t?.k === 'study') t.m = Math.round(m);
  else if (x) x.mins = Math.round(m);
  saveDay(day);
  return true;
}

export interface NewItem {
  label: string;
  s: string;
  e: string;
  kind: Kind;
  mins: number | null;
  /** Add to the weekly schedule (every week) rather than this day only. */
  weekly: boolean;
  /** Which weekday's schedule to add to, when adding from the schedule editor. */
  day?: number;
}
export function addItem(day: string, o: NewItem): Outcome {
  const label = o.label.trim();
  if (!label) return refuse('Give it a name');
  const m = mins(o.s, o.e) || o.mins || 0;
  if (o.kind === 'study' && !m) return refuse('Add times or minutes so the study hours count');
  // Every week (o.weekly or o.day) is a change to the weekday, made in actions.ts through weekplan.ts (Phase I).
  if (o.day != null || o.weekly) return refuse('Add it to every week from Your week');
  (editDay(day).extra ??= []).push({ id: uid(), label, kind: o.kind, mins: m, s: o.s, e: o.e });
  saveDay(day);
  return done;
}
export function saveExtra(day: string, id: string, o: { label: string; s: string; e: string }): Outcome {
  const label = o.label.trim();
  if (!label) return refuse('Give it a name');
  const x = (editDay(day).extra ?? []).find((e) => e.id === id);
  if (x) {
    // The length follows the times only when the times change, so a corrected study time survives a rename.
    const moved = x.s !== o.s || x.e !== o.e;
    x.label = label;
    x.s = o.s;
    x.e = o.e;
    const m = mins(o.s, o.e);
    if (m && moved) x.mins = m;
    saveDay(day);
  }
  return done;
}

export function setOff(day: string, v: Off | ''): void {
  const r = editDay(day);
  if (v) r.off = v;
  else delete r.off;
  saveDay(day);
}
export function togglePeriod(day: string): void {
  setPeriod(day, !readDay(day).period);
}
/** Marks or unmarks a period day (a day saved as it was is left alone). */
export function setPeriod(day: string, on: boolean): void {
  if (frozenDay(day) || !!readDay(day).period === on) return;
  const r = editDay(day);
  if (on) r.period = true;
  else delete r.period;
  saveDay(day);
}
/** Returns whether the habit is now ticked. */
export function toggleHabit(day: string, k: string): boolean {
  const r = editDay(day);
  r.hab ??= {};
  r.hab[k] = !r.hab[k];
  saveDay(day);
  return r.hab[k];
}
/** Ticks a habit for the day, or leaves it ticked (yoga batch A: finishing a routine never un-ticks). */
export function tickHabit(day: string, k: string): void {
  const r = editDay(day);
  if (r.hab?.[k]) return;
  r.hab ??= {};
  r.hab[k] = true;
  saveDay(day);
}
/** Sets a counted or timed habit's number for the day (blank or 0 clears it). */
export function setHabitNum(day: string, k: string, v: number | null): void {
  const r = editDay(day);
  const n = v != null && Number.isFinite(v) ? Math.round(Math.min(MAX_HABIT_NUM, Math.max(0, v))) : 0;
  if (n > 0) (r.habn ??= {})[k] = n;
  else if (r.habn) {
    delete r.habn[k];
    if (!Object.keys(r.habn).length) delete r.habn;
  }
  saveDay(day);
}
export function setBrisk(day: string, v: number | null): void {
  const r = editDay(day);
  if (v && v > 0) r.brisk = Math.round(v);
  else delete r.brisk;
  saveDay(day);
}
/** Weights outside 20 to 300 kg are treated as a typing mistake and clear the entry. */
export function setWeight(day: string, v: number | null): void {
  const r = editDay(day);
  if (v && v > 20 && v < 300) r.w = Math.round(v * 10) / 10;
  else delete r.w;
  saveDay(day);
}

/** "HH:MM" for a moment, in the phone's time zone. */
const hhmm = (ms: number): string => {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
/** The longest a single session counts for: a timer forgotten overnight doesn't log a whole night. */
export const RUN_MAX = 12 * 60;

/** Starts the study timer on a day, for a study block or extra (`id`) and a subject, unless one is already running.
 *  Phase L5: for a study plan (`p`), and in 25/5 mode (`pom`). Returns whether it started. */
export function startRun(
  day: string,
  now: number,
  id?: string,
  sub?: string,
  o: { p?: string; pom?: boolean; pl?: PomLen; ty?: StudyType; tp?: string } = {},
): boolean {
  if (readDay(day).run) return false;
  const run: NonNullable<ReturnType<typeof readDay>['run']> = { at: now };
  if (id) run.id = id;
  if (sub?.trim()) run.sub = sub.trim().slice(0, 40);
  if (o.p && plansOn(day).some((x) => x.id === o.p)) run.p = o.p;
  if (o.pom) run.pom = 1;
  if (o.pom && (o.pl === 15 || o.pl === 45)) run.pl = o.pl;
  if (o.ty) run.ty = o.ty;
  if (o.tp?.trim()) run.tp = o.tp.trim().slice(0, 40);
  // Started for study already logged (ticked, or done): the timer's time is added to it, never put in its place.
  const rec = readDay(day);
  if (id && (rec.t?.[id]?.k === 'study' || (rec.extra ?? []).some((x) => x.id === id && x.done))) run.had = 1;
  editDay(day).run = run;
  saveDay(day);
  return true;
}
/** Throws away a running timer without logging anything. */
export function discardRun(day: string): void {
  if (!readDay(day).run) return;
  delete editDay(day).run;
  saveDay(day);
}
/**
 * Stops the study timer on the day it started and logs the time, from 1 minute up to RUN_MAX, with when it really
 * started and finished (Phase L5, changes/study.ts logSession): on the study block or extra study it was started for
 * (if either was ticked while the timer ran, the timer's time replaces what was there, so nothing counts twice), else
 * on the planned study block of its plan it overlaps, else as a session of its own at the times it ran. In 25/5 mode
 * only the study parts count. Returns the minutes logged, or null if nothing ran or the day is too full to add a
 * session to (the timer then keeps running).
 */
export function stopRun(day: string, now: number): number | null {
  const run = readDay(day).run;
  if (!run) return null;
  const wall = Math.min(RUN_MAX * 60000, Math.max(0, now - run.at)),
    m = run.pom
      ? Math.max(1, pomMinutes(wall, run.pl ?? 25, run.plus))
      : Math.min(RUN_MAX, Math.max(1, Math.round((now - run.at) / 60000))),
    // At least the minutes logged (a 25/5 session stopped within its first minute still logs one).
    end = run.at + Math.max(run.pom ? wall : 0, m * 60000);
  const ses: Session = { s: hhmm(run.at), e: hhmm(end), m };
  if (run.id) ses.id = run.id;
  if (run.p) ses.p = run.p;
  if (run.sub) ses.sub = run.sub;
  if (run.had) ses.had = true;
  if (run.ty) ses.ty = run.ty;
  if (run.tp) ses.tp = run.tp;
  return logSession(day, ses, true) ? m : null;
}
/** "Add 5 minutes" (study round two): the running timer's study part under way at `now` is PLUS_MIN (5) minutes longer. Only
 *  with breaks on, in a study part, and up to 24 times a session. Returns whether it changed. */
export function addRunFive(day: string, now: number): boolean {
  const run = readDay(day).run;
  if (!run?.pom || (run.plus?.length ?? 0) >= 24) return false;
  const p = pomAt(now - run.at, run.pl ?? 25, run.plus);
  if (p.phase !== 'study') return false;
  const r = editDay(day).run;
  if (!r) return false;
  r.plus = [...(r.plus ?? []), p.part];
  saveDay(day);
  return true;
}
/** Changes the subject of the running timer ('' for none). */
export function setRunSub(day: string, sub: string): void {
  const run = editDay(day).run;
  if (!run) return;
  const v = sub.trim().slice(0, 40);
  if (v) run.sub = v;
  else delete run.sub;
  saveDay(day);
}
/** Marks a week's review as read, on that week's Sunday. */
export function markReviewed(sunday: string): void {
  editDay(sunday).rv = true;
  saveDay(sunday);
}
