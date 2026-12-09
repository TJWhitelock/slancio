// One Today: the whole day as one timeline. Schedule blocks, meals, MyFitnessPal totals and daily habits sit at
// their times; waking up, work and going to bed are markers. The items that can be ticked are exactly the ones the day
// ring counts (see dayCounts), so the two always agree. Pure reads of the store.
import { habitDone } from './habits.ts';
import { addD, diffD, dow, hm, today } from '../../shared/model/dates.ts';
import { SLOTS } from '../../shared/model/defaults.ts';
import type { Block, Extra, Slot } from '../../shared/model/types.ts';
import { cfg, readDay } from './docs.ts';
import { blocksFor, gymSettled, isReminder, isTask, later30, planStart, totalsIn, tracking } from './plan.ts';
import { studyOn } from './study.ts';
import { words } from './words.ts';

/** When each meal sits on the timeline. */
export const SLOT_TIME: Record<Slot, string> = { breakfast: '08:00', lunch: '12:30', snack: '16:00', dinner: '19:00' };

export type Item =
  /** A block from the weekly plan; `skip` when it was moved or skipped for this day; `opt` for "nice to do". */
  | { k: 'block'; b: Block; t: string; done: boolean; skip?: { to: string }; opt?: boolean }
  /** Something added to this day only; `opt` for "nice to do". */
  | { k: 'extra'; x: Extra; t: string; done: boolean; opt?: boolean }
  /** A reminder or free time: shown, never ticked. Waking up, work and going to bed are these. `extra` when it was
   *  added to this day only. */
  | { k: 'marker'; b: Block | Extra; label: string; t: string; extra?: boolean }
  | { k: 'meal'; slot: Slot; t: string; done: boolean }
  /** In MyFitnessPal mode, the day's totals. */
  | { k: 'mfp'; t: string; done: boolean }
  /** A daily habit: one of the person's habits, brisk minutes, or the weigh-in. */
  | { k: 'habit'; key: string; t: string; done: boolean };

/** Whether an item counts towards the day: not markers or moved blocks, and "nice to do" only once done. */
export const countable = (x: Item): boolean =>
  x.k !== 'marker' && !(x.k === 'block' && x.skip) && !((x.k === 'block' || x.k === 'extra') && x.opt && !x.done);

export function timeline(d: string): Item[] {
  const rec = readDay(d),
    b = blocksFor(d),
    s = cfg().settings,
    sh = s.show,
    tr = s.track;
  const timed: Item[] = [],
    untimed: Item[] = [];
  const put = (x: Item): void => {
    (x.t ? timed : untimed).push(x);
  };
  if (!rec.off) {
    for (const x of b.base) {
      const skip = b.skip[x.id];
      if (skip) put({ k: 'block', b: x, t: x.s, done: false, skip });
      else if (isReminder(x.kind)) put({ k: 'marker', b: x, label: x.label, t: x.s });
      else if (x.kind === 'gym') put({ k: 'block', b: x, t: x.s, done: gymSettled(rec.gym) });
      else if (isTask(x.kind)) put({ k: 'block', b: x, t: x.s, done: !!rec.t?.[x.id] });
      // "Nice to do" blocks are shown so they can be ticked, and count (as in the ring) only once done.
      else if (x.kind === 'optional') put({ k: 'block', b: x, t: x.s, done: !!rec.t?.[x.id], opt: true });
    }
    for (const x of b.extra) {
      if (isReminder(x.kind)) put({ k: 'marker', b: x, label: x.label, t: x.s, extra: true });
      else put({ k: 'extra', x, t: x.s, done: !!x.done, ...(x.kind === 'optional' ? { opt: true } : {}) });
    }
  }
  // Food: each meal (on a day off, only those had), or one item for the day's MyFitnessPal totals.
  if (tr.food === 'meals')
    for (const sl of SLOTS) {
      const had = !!rec.meals?.[sl]?.done;
      if (!rec.off || had) put({ k: 'meal', slot: sl, t: SLOT_TIME[sl], done: had });
    }
  else if (tr.food === 'mfp') {
    const inn = totalsIn(rec.mfp);
    if (!rec.off || inn) put({ k: 'mfp', t: '', done: inn });
  }
  timed.sort((p, q) => p.t.localeCompare(q.t));
  // Habits: the weigh-in straight after waking up (or first thing), the rest at the end.
  if (!rec.off && tr.weight && sh.weigh !== false && s.weighDays.includes(dow(d))) {
    const wake = timed.findIndex((x) => x.k === 'marker' && /^wake/i.test(x.label)),
      w: Item = { k: 'habit', key: 'weigh', t: wake >= 0 ? (timed[wake]?.t ?? '') : '', done: !!rec.w };
    if (wake >= 0) timed.splice(wake + 1, 0, w);
    else untimed.unshift(w);
  }
  if (!rec.off && tr.habits) {
    for (const h of cfg().habits)
      if (sh[h.k] !== false) untimed.push({ k: 'habit', key: h.k, t: '', done: habitDone(h, rec) });
    if (sh.brisk !== false) untimed.push({ k: 'habit', key: 'brisk', t: '', done: !!rec.brisk });
  }
  // The MyFitnessPal item goes last among the untimed: totals are usually entered at the end of the day.
  untimed.sort((p, q) => (p.k === 'mfp' ? 1 : 0) - (q.k === 'mfp' ? 1 : 0));
  return [...timed, ...untimed];
}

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
  const s = cfg().settings;
  if (!s.exam) return null;
  const days = diffD(s.exam, today());
  return days < 0 ? null : { days, name: s.examName, date: s.exam };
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
  for (const x of b.extra)
    if (!x.done && x.s && !isReminder(x.kind) && x.kind !== 'optional' && over(x.s, x.e))
      out.push({ kind: 'extra', id: x.id, label: x.label, s: x.s, blockKind: x.kind });
  return out.sort((p, q) => p.s.localeCompare(q.s));
}

/** "Practice Exam in 42 days · 1 h studied so far", for the top of Today. Null without an exam date, once it has passed, or
 *  when study is switched off. Study counts from the start of the plan to `d`. */
export function examLine(d: string): string | null {
  const s = cfg().settings;
  if (!s.exam || !tracking().study) return null;
  const days = diffD(s.exam, d);
  if (days < 0) return null;
  let m = 0;
  for (let x = planStart(); x <= d; x = addD(x, 1)) m += studyOn(x);
  const name = s.examName.trim();
  const when =
    days === 0
      ? `${name || 'Your exam'} is today`
      : days === 1
        ? `${name || 'Your exam'} is tomorrow`
        : `${name || 'Your exam'} in ${words(days)} days`;
  return m > 0 ? `${when} · ${hm(m)} studied so far` : when;
}
