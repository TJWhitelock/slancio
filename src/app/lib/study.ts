// Study: the month's target and hours, and how far behind the month is so far.
// Pure reads of the store.
import { addD } from '../../shared/model/dates.ts';
import type { Paper, StudyType } from '../../shared/model/studyplans.ts';
import { allDays, cfg, readDay } from './docs.ts';
import { examOn, studyDueOn } from './dated.ts';
import { planEnd, planStart } from './plan.ts';

/** Study minutes done on a day: ticked study blocks (at the time recorded) and extra study marked done. */
export function studyOn(d: string): number {
  const r = readDay(d);
  let m = 0;
  for (const t of Object.values(r.t ?? {})) if (t.k === 'study') m += t.m || 0;
  for (const e of r.extra ?? []) if (e.done && e.kind === 'study') m += e.mins || 0;
  return m;
}

/** How much study each day is due, in minutes: the week's target shared over the plan in effect on each day (Phase I,
 *  dated.ts studyDueOn), so a later change to the plan never moves a day already gone. */
const dueOn = (d: string): number => studyDueOn(d);

/** The month that holds `d`: minutes done, and the month's target in minutes (each day's due study, less days off and
 *  days before the plan started). Study never says how far behind you are, so neither does this. */
export function monthStudy(d: string): { done: number; target: number; from: string; to: string } {
  const s = cfg().settings,
    from = `${d.slice(0, 7)}-01`;
  let to = from;
  while (addD(to, 1).slice(0, 7) === from.slice(0, 7)) to = addD(to, 1);
  let done = 0,
    target = 0;
  for (let x = from; x <= to; x = addD(x, 1)) {
    done += studyOn(x);
    if ((s.start && x < s.start) || readDay(x).off) continue;
    target += dueOn(x);
  }
  return { done, target: Math.round(target), from, to };
}

/**
 * Study banked up to the exam (or the old plan length's end if there is no exam): minutes done so far, minutes that were
 * due before `d`, and the minutes due in all. Days off and days before the plan don't count. The end is the exam as
 * the plan has it on `d` (I-int r4 #1), wherever the old length ended, as the length no longer ends anything (Phase K,
 * r1a #5). (Only the banked line uses it; it never says "behind".)
 */
export function banked(d: string): { done: number; due: number; total: number; to: string } {
  // Phase L5: the exam that matters on `d` across the study plans (L5 r1 #2), as the exam fortnight reads it.
  const exam = examOn(d).exam,
    from = planStart(),
    end = planEnd(),
    to = exam && exam >= from ? exam : end;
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
  return { done, due: Math.round(due), total: Math.round(total), to };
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
  /** Phase L5: the study plan it is for, and 25/5 mode (only the study parts count). */
  p?: string;
  pom?: 1;
  /** Study round two: the preset (absent: 25) and the parts lengthened by "Add 5 minutes". */
  pl?: 15 | 45;
  plus?: number[];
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

/** Study round two (AR 46): how many sessions of each kind from `from` to `to`, counting only those with a type. A
 *  block ticked by more than one session counts once, as the type it holds. */
export function typeCounts(from: string, to: string): Partial<Record<StudyType, number>> {
  const out: Partial<Record<StudyType, number>> = {},
    add = (ty: StudyType | undefined): void => {
      if (ty) out[ty] = (out[ty] ?? 0) + 1;
    };
  for (let x = from; x <= to; x = addD(x, 1)) {
    const r = readDay(x);
    for (const t of Object.values(r.t ?? {})) if (t.k === 'study') add(t.ty);
    for (const e of r.extra ?? []) if (e.done && e.kind === 'study') add(e.ty);
  }
  return out;
}
/** Every practice paper logged (AR 45), newest first: a plain list, with no trend and no verdict. */
export function papers(): (Paper & { day: string })[] {
  const out: (Paper & { day: string })[] = [];
  for (const d of [...allDays()].sort().reverse()) for (const p of readDay(d).pp ?? []) out.push({ ...p, day: d });
  return out;
}
