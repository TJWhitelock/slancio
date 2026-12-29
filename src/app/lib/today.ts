// One Today: the whole day as one timeline. Schedule blocks, meals, MyFitnessPal totals and daily habits sit at
// their times; waking up, work and going to bed are markers. The items that can be ticked are exactly the ones the day
// ring counts (see dayCounts), so the two always agree. Pure reads of the store.
import { addD, diffD, hm, today } from '../../shared/model/dates.ts';
import type { Block, CardioLog, DaySlot, Extra } from '../../shared/model/types.ts';
import type { Planned } from '../../shared/model/cardio.ts';
import { readDay } from './docs.ts';
import { blocksFor, gymSettled, isReminder, later30, planStart } from './plan.ts';
import { examOn, examTitleOn, trackingOn } from './dated.ts';
import { studyOn } from './study.ts';
import { words } from './words.ts';

/** When each meal sits on the timeline. */
export const SLOT_TIME: Record<DaySlot, string> = {
  breakfast: '08:00',
  amsnack: '10:30',
  lunch: '12:30',
  snack: '16:00',
  dinner: '19:00',
  evesnack: '21:00',
};

export type Item =
  /** A block from the weekly plan; `skip` when it was moved or skipped for this day; `opt` for "nice to do". */
  | { k: 'block'; b: Block; t: string; done: boolean; skip?: { to: string }; opt?: boolean }
  /** Something added to this day only; `opt` for "nice to do". */
  | { k: 'extra'; x: Extra; t: string; done: boolean; opt?: boolean }
  /** A reminder or free time: shown, never ticked. Waking up, work and going to bed are these. `extra` when it was
   *  added to this day only. */
  | { k: 'marker'; b: Block | Extra; label: string; t: string; extra?: boolean }
  | { k: 'meal'; slot: DaySlot; t: string; done: boolean }
  /** With the day’s totals, the day's totals. */
  | { k: 'mfp'; t: string; done: boolean }
  /** A daily habit: one of the person's habits, brisk minutes, or the weigh-in. */
  | { k: 'habit'; key: string; t: string; done: boolean }
  /** Phase L3: a cardio session (a tick): planned (`session`, at its time or the Planner's, `e` its end), or done
   *  without being planned. `log` once ticked. */
  | {
      k: 'cardio';
      id: string;
      label: string;
      t: string;
      e: string;
      done: boolean;
      session?: Planned;
      log?: CardioLog;
    };

/** Whether an item counts towards the day: not markers or moved blocks, and "nice to do" only once done. */
export const countable = (x: Item): boolean =>
  x.k !== 'marker' && !(x.k === 'block' && x.skip) && !((x.k === 'block' || x.k === 'extra') && x.opt && !x.done);

/** The day's items in time order, by the plan in effect that day (Phase I): dated.ts's timeline. */
export { timeline } from './dated.ts';

/**
 * Today's list in two parts: the schedule (everything with a time, then what has none, such as the MyFitnessPal
 * totals) and the daily habits that have no time of their own. A weigh-in placed after waking up stays in the schedule.
 */
export function splitDay(items: Item[]): { schedule: Item[]; habits: Item[] } {
  const loose = (x: Item): boolean => x.k === 'habit' && !x.t;
  return { schedule: items.filter((x) => !loose(x)), habits: items.filter(loose) };
}

/**
 * Where the "now" line goes in the schedule: under everything that has started by `hhmm` and above the first thing
 * still to come. Items with no time come last, so the line never goes below them.
 */
export function nowAt(items: Item[], hhmm: string): number {
  const i = items.findIndex((x) => !x.t || x.t > hhmm);
  return i < 0 ? items.length : i;
}

/** Days until the exam (0 on the day), with its name; null without an exam date or once it has passed. */
export function examCountdown(): { days: number; name: string; date: string } | null {
  // Today's exam (I-int r4 #1: the date is dated, and a change from a later week isn't in effect yet). Phase L5: the
  // next exam of any study plan, called by its plan's name (L5 r1 #2).
  const t = today(),
    exam = examOn(t).exam;
  if (!exam) return null;
  const days = diffD(exam, t);
  return days < 0 ? null : { days, name: examTitleOn(t), date: exam };
}

export interface OpenItem {
  kind: 'base' | 'extra';
  id: string;
  label: string;
  s: string;
  blockKind: Block['kind'];
}
/**
 * Timed things whose time has passed today but that are not done: what the evening should be about. Markers and
 * notes, skipped or moved blocks, settled gym sessions and days off are left out. Earliest first.
 */
export function stillOpen(d: string, hhmm: string): OpenItem[] {
  const rec = readDay(d),
    b = blocksFor(d);
  if (rec.off) return [];
  const out: OpenItem[] = [];
  // Over once its end has passed: no end time counts as 30 minutes; an end before the start runs past midnight, so it
  // is not over until the day is.
  const over = (s: string, e: string): boolean => (!e ? later30(s) : e > s ? e : '24:00') <= hhmm;
  for (const x of b.base) {
    if (b.skip[x.id] || !x.s || isReminder(x.kind) || x.kind === 'optional') continue;
    const done = x.kind === 'gym' ? gymSettled(rec.gym) : !!rec.t?.[x.id];
    if (!done && over(x.s, x.e)) out.push({ kind: 'base', id: x.id, label: x.label, s: x.s, blockKind: x.kind });
  }
  // A workout moved or kept here is done when the day's workout is (Phase I), not by a tick of its own.
  for (const x of b.extra)
    if (
      !(x.kind === 'gym' ? gymSettled(rec.gym) : x.done) &&
      x.s &&
      !isReminder(x.kind) &&
      x.kind !== 'optional' &&
      over(x.s, x.e)
    )
      out.push({ kind: 'extra', id: x.id, label: x.label, s: x.s, blockKind: x.kind });
  return out.sort((p, q) => p.s.localeCompare(q.s));
}

/** "Practice Exam in 42 days · 1 h studied so far", for the top of Today. Null without an exam date, once it has passed, or
 *  when study is switched off. Study counts from the start of the plan to `d`. */
export function examLine(d: string): string | null {
  // The exam as the day's plan had it (I-int r4 #1): a moved or cleared exam never changes a day gone by. Its name is
  // not dated: names show as they are now (the owner's rule, dated.ts).
  // Phase L5: the next exam of any study plan, called by its plan's name (L5 r1 #2).
  const exam = examOn(d).exam;
  // Whether the day tracked study (I-int r3), not whether the plan does now.
  if (!exam || !trackingOn(d).study) return null;
  const days = diffD(exam, d);
  if (days < 0) return null;
  let m = 0;
  for (let x = planStart(); x <= d; x = addD(x, 1)) m += studyOn(x);
  const name = examTitleOn(d);
  const when =
    days === 0
      ? `${name || 'Your exam'} is today`
      : days === 1
        ? `${name || 'Your exam'} is tomorrow`
        : `${name || 'Your exam'} in ${words(days)} days`;
  return m > 0 ? `${when} · ${hm(m)} studied so far` : when;
}
