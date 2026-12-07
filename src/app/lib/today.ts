// One Today: the whole day as one timeline. Schedule blocks, meals, MyFitnessPal totals and daily habits sit at
// their times; waking up, work and going to bed are markers. The items that can be ticked are exactly the ones the day
// ring counts (see dayCounts), so the two always agree. Pure reads of the store.
import { diffD, dow, today } from '../../shared/model/dates.ts';
import { SLOTS } from '../../shared/model/defaults.ts';
import type { Block, Extra, Slot } from '../../shared/model/types.ts';
import { cfg, readDay } from './docs.ts';
import { blocksFor, gymSettled, isReminder, isTask, totalsIn } from './plan.ts';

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
  if (!rec.off && tr.habits) {
    if (sh.weigh !== false && s.weighDays.includes(dow(d))) {
      const wake = timed.findIndex((x) => x.k === 'marker' && /^wake/i.test(x.label)),
        w: Item = { k: 'habit', key: 'weigh', t: wake >= 0 ? (timed[wake]?.t ?? '') : '', done: !!rec.w };
      if (wake >= 0) timed.splice(wake + 1, 0, w);
      else untimed.unshift(w);
    }
    for (const h of cfg().habits)
      if (sh[h.k] !== false) untimed.push({ k: 'habit', key: h.k, t: '', done: !!rec.hab?.[h.k] });
    if (sh.brisk !== false) untimed.push({ k: 'habit', key: 'brisk', t: '', done: !!rec.brisk });
  }
  // The MyFitnessPal item goes last among the untimed: totals are usually entered at the end of the day.
  untimed.sort((p, q) => (p.k === 'mfp' ? 1 : 0) - (q.k === 'mfp' ? 1 : 0));
  return [...timed, ...untimed];
}

/** Days until the exam (0 on the day), with its name; null without an exam date or once it has passed. */
export function examCountdown(): { days: number; name: string; date: string } | null {
  const s = cfg().settings;
  if (!s.exam) return null;
  const days = diffD(s.exam, today());
  return days < 0 ? null : { days, name: s.examName, date: s.exam };
}
