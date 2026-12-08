// Study: the month's target and hours, and how far behind the month is so far.
// Pure reads of the store.
import { addD, dow, wkStart } from '../../shared/model/dates.ts';
import { cfg, readDay } from './docs.ts';
import { blockMinutes, busyWeek, freedStudy, planEnd, planStart } from './plan.ts';

/** Study minutes done on a day: ticked study blocks (at the time recorded) and extra study marked done. */
export function studyOn(d: string): number {
  const r = readDay(d);
  let m = 0;
  for (const t of Object.values(r.t ?? {})) if (t.k === 'study') m += t.m || 0;
  for (const e of r.extra ?? []) if (e.done && e.kind === 'study') m += e.mins || 0;
  return m;
}

/** How much study each day is due, in minutes, from the plan itself: each weekday gets its own planned study time,
 *  scaled so a week adds up to the weekly target. With no study in the plan, the target is spread evenly over 7 days.
 *  In an exam week, the time a dropped session frees is due on top, only on the days up to the exam that aren't off. */
function dueOn(d: string): number {
  const c = cfg(),
    s = c.settings;
  if (!(s.studyMin > 0)) return 0;
  // A busy week halves the ordinary target.
  const week = s.studyMin * 60 * (busyWeek(d) ? 0.5 : 1);
  const planned = (w: number): number =>
    (c.schedule[w] ?? []).filter((b) => b.kind === 'study').reduce((m, b) => m + blockMinutes(b), 0);
  const perWeek = [0, 1, 2, 3, 4, 5, 6].reduce((m, w) => m + planned(w), 0);
  const base = perWeek > 0 ? (planned(dow(d)) * week) / perWeek : week / 7;
  // An exam week's freed session time is due only on the days up to the exam, shared like the rest of the week's.
  const freed = freedStudy(d);
  if (!freed) return base;
  const ws = wkStart(d),
    last = s.exam && s.exam < addD(ws, 6) ? s.exam : addD(ws, 6);
  if (d > last) return base;
  let upTo = 0,
    days = 0;
  // Days off aren't due, so they don't take a share.
  if (readDay(d).off) return base;
  for (let x = ws; x <= last; x = addD(x, 1)) {
    if (readDay(x).off) continue;
    upTo += planned(dow(x));
    days++;
  }
  if (!days) return base;
  return base + (upTo > 0 ? (planned(dow(d)) * freed) / upTo : freed / days);
}

/** The month that holds `d`: minutes done, the month's target in minutes (each day's due study, less days off and days
 *  before the plan started), and how many minutes behind. "Behind" is fair: only days before `d` are due (today isn't
 *  over), and study done up to and including `d` counts. */
export function monthStudy(d: string): { done: number; target: number; behind: number; from: string; to: string } {
  const s = cfg().settings,
    from = `${d.slice(0, 7)}-01`;
  let to = from;
  while (addD(to, 1).slice(0, 7) === from.slice(0, 7)) to = addD(to, 1);
  let done = 0,
    doneSoFar = 0,
    target = 0,
    due = 0;
  for (let x = from; x <= to; x = addD(x, 1)) {
    const m = studyOn(x);
    done += m;
    if (x <= d) doneSoFar += m;
    if ((s.start && x < s.start) || readDay(x).off) continue;
    const share = dueOn(x);
    target += share;
    if (x < d) due += share;
  }
  return { done, target: Math.round(target), behind: Math.max(0, Math.round(due - doneSoFar)), from, to };
}

/**
 * Study banked over the whole plan, up to the exam (or the plan's end if there is no exam, or the exam is after it):
 * minutes done so far, minutes that were due before `d`, and the minutes due in all. Days off and days before the
 * plan don't count. `ahead` is done less due (negative when behind).
 */
export function banked(d: string): { done: number; due: number; total: number; ahead: number; to: string } {
  const s = cfg().settings,
    from = planStart(),
    end = planEnd(),
    to = s.exam && s.exam >= from && s.exam <= end ? s.exam : end;
  let done = 0,
    due = 0,
    total = 0;
  for (let x = from; x <= to; x = addD(x, 1)) {
    if (x <= d) done += studyOn(x);
    if (readDay(x).off) continue;
    const share = dueOn(x);
    total += share;
    if (x < d) due += share;
  }
  return { done, due: Math.round(due), total: Math.round(total), ahead: Math.round(done - due), to };
}

/** Study minutes by subject from `from` to `to`, most first. Study without a subject is grouped as "". */
export function bySubject(from: string, to: string): { sub: string; m: number }[] {
  const out = new Map<string, number>();
  const add = (sub: string | undefined, m: number): void => {
    if (m > 0) out.set(sub ?? '', (out.get(sub ?? '') ?? 0) + m);
  };
  for (let x = from; x <= to; x = addD(x, 1)) {
    const r = readDay(x);
    for (const t of Object.values(r.t ?? {})) if (t.k === 'study') add(t.sub, t.m || 0);
    for (const e of r.extra ?? []) if (e.done && e.kind === 'study') add(e.sub, e.mins || 0);
  }
  return [...out].map(([sub, m]) => ({ sub, m })).sort((a, b) => b.m - a.m);
}

export interface Running {
  day: string;
  at: number;
  id?: string;
  sub?: string;
}
/** Every study timer still running in the week up to `t`, latest first. Usually one; more only when one was left
 *  running and another started (on another phone, or after an Undo). */
export function runs(t: string): Running[] {
  const out: Running[] = [];
  for (let i = 0; i < 7; i++) {
    const day = addD(t, -i),
      r = readDay(day).run;
    if (r) out.push({ day, ...r });
  }
  return out.sort((a, b) => b.at - a.at);
}
/** The study timer running now: the latest one started, if any. */
export const running = (t: string): Running | null => runs(t)[0] ?? null;

/** The subject studied most recently (in the two weeks up to `t`) that is still on the list, to start the next session
 *  with; '' if none. Ticks and extras don't record times between each other, so within a day the last one wins. */
export function lastSubject(t: string): string {
  const list = cfg().settings.subjects;
  for (let i = 0; i < 14; i++) {
    const r = readDay(addD(t, -i));
    const subs = [
      ...Object.values(r.t ?? {})
        .filter((x) => x.k === 'study')
        .map((x) => x.sub),
      ...(r.extra ?? []).filter((e) => e.done && e.kind === 'study').map((e) => e.sub),
    ].filter((x): x is string => !!x && list.includes(x));
    const last = subs[subs.length - 1];
    if (last) return last;
  }
  return '';
}
