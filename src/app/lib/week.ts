// The week at a glance: each day's parts (plan, training, food, move) and study, and the week's targets against what
// was done. Pure reads of the store.
import { addD, dow, hm, today, wkStart } from '../../shared/model/dates.ts';
import { cfg, readDay } from './docs.ts';
import {
  activeParts,
  cap,
  classesNoun,
  classNoun,
  type Count,
  dayCounts,
  onPlan,
  type PartKey,
  ringParts,
  tracking,
  weekOnPlan,
  weekStats,
} from './plan.ts';
import { studyOn } from './study.ts';
import { words } from './words.ts';

export interface WeekDay {
  d: string;
  off: boolean;
  /** Before the plan started, or a day still to come. */
  before: boolean;
  future: boolean;
  parts: Partial<Record<PartKey, Count>>;
  study: number;
  on: boolean | null;
}
/** The seven days of the week holding `d`, Monday first, with the parts switched on. */
export function weekDays(d: string): { parts: PartKey[]; days: WeekDay[] } {
  const ws = wkStart(d),
    t = today(),
    start = cfg().settings.start || '',
    parts = activeParts();
  const days = Array.from({ length: 7 }, (_, i): WeekDay => {
    const x = addD(ws, i),
      rp = ringParts(dayCounts(x)),
      out: Partial<Record<PartKey, Count>> = {};
    for (const p of parts) out[p] = rp[p];
    return {
      d: x,
      off: !!readDay(x).off,
      before: !!start && x < start,
      future: x > t,
      parts: out,
      study: studyOn(x),
      on: x > t ? null : onPlan(x),
    };
  });
  return { parts, days };
}

export interface Target {
  k: string;
  label: string;
  done: number;
  of: number;
  /** How to write a number: plain, or minutes as hours. */
  unit: 'n' | 'min';
}
/** The week's targets against what's done so far, for the areas switched on. Days on plan count the days up to
 *  `now` (today by default): all of a past week, none of a week to come. */
export function weekTargets(d: string, now = today()): Target[] {
  const s = cfg().settings,
    tr = s.track,
    w = weekStats(d),
    wp = weekOnPlan(d, now),
    out: Target[] = [{ k: 'plan', label: 'Days on plan', done: wp.on, of: wp.of, unit: 'n' }];
  if (tr.train && w.liftTarget > 0)
    out.push({ k: 'lifts', label: 'Workouts', done: w.lifts, of: w.liftTarget, unit: 'n' });
  if (tr.train && w.classTarget > 0)
    out.push({ k: 'class', label: cap(classesNoun()), done: w.classes, of: w.classTarget, unit: 'n' });
  if (tr.study && w.studyTarget > 0)
    out.push({ k: 'study', label: 'Study', done: w.study, of: Math.round(w.studyTarget * 60), unit: 'min' });
  if (tr.food !== 'off' && s.protein > 0)
    out.push({ k: 'protein', label: 'Days at the protein target', done: w.prot, of: 7 - w.off, unit: 'n' });
  if (tr.habits && w.briskTarget > 0)
    out.push({ k: 'brisk', label: 'Brisk minutes', done: w.brisk, of: w.briskTarget, unit: 'n' });
  return out;
}

export interface Review {
  /** Monday of the week reviewed, and its Sunday (where "read" is kept). */
  ws: string;
  sunday: string;
  /** "Your week" on the Sunday itself, "Last week" on the Monday after. */
  title: string;
  on: number;
  of: number;
  win: string | null;
  tip: string | null;
}
const ratio = (x: Target): number => (x.of > 0 ? x.done / x.of : 0);
const WIN: Record<string, (x: Target) => string> = {
  lifts: (x) =>
    x.done >= x.of
      ? x.of === 1
        ? 'Workout done.'
        : x.of === 2
          ? 'Both workouts done.'
          : `All ${words(x.of)} workouts done.`
      : `${cap(words(x.done))} of ${words(x.of)} ${x.of === 1 ? 'workout' : 'workouts'} done.`,
  class: (x) => `${cap(words(x.done))} of ${words(x.of)} ${x.of === 1 ? classNoun() : classesNoun()} done.`,
  study: (x) => `${hm(x.done)} of study banked.`,
  protein: (x) => `Protein on target on ${words(x.done)} ${x.done === 1 ? 'day' : 'days'}.`,
  brisk: (x) => `${x.done} brisk minutes.`,
};
const TIP: Record<string, string> = {
  plan: 'Make next week a little lighter: switch off or remove what you keep skipping.',
  lifts: 'Pick the days for next week’s workouts now, so they have a slot.',
  class: 'Book next week’s class now, while you think of it.',
  study: 'Put a study block on next week’s quietest evening.',
  protein: 'Add a protein snack you like to your plan, for the days that fall short.',
  brisk: 'A 20-minute walk after lunch on two days covers most of it.',
};
/**
 * The week's review, shown on Today from Sunday at 5pm to the end of Monday, until it's marked read: days on plan,
 * one win (the best-kept target) and one tip (for the weakest, if any fell short). Null at other times, for a week
 * before the plan's first week, or when there was nothing planned.
 */
export function review(t: string, hour: number): Review | null {
  const dw = dow(t),
    sunday = dw === 0 && hour >= 17 ? t : dw === 1 ? addD(t, -1) : null;
  if (!sunday) return null;
  const ws = addD(sunday, -6),
    start = cfg().settings.start || '';
  if ((start && ws < wkStart(start)) || readDay(sunday).rv) return null;
  // On the Sunday itself, Sunday counts once on plan; read on Monday, all of it is past.
  const ts = weekTargets(sunday, t),
    plan = ts.find((x) => x.k === 'plan');
  if (!plan?.of) return null;
  // The win: the best-kept target other than days on plan (the heading already says that), at least half done. The
  // tip: the weakest that fell short. Ties go to the target listed first.
  const ranked = ts.filter((x) => x.of > 0 && x.k !== 'plan').sort((a, b) => ratio(b) - ratio(a)),
    best = ranked.find((x) => ratio(x) >= 0.5) ?? null,
    worst = [...ts.filter((x) => x.of > 0)].sort((a, b) => ratio(a) - ratio(b)).find((x) => ratio(x) < 1) ?? null;
  return {
    ws,
    sunday,
    title: sunday === t ? 'Your week' : 'Last week',
    on: plan.done,
    of: plan.of,
    win: best ? (WIN[best.k]?.(best) ?? null) : null,
    tip: worst && worst !== best ? (TIP[worst.k] ?? null) : null,
  };
}

/**
 * What busy and away mean for the week of `d`, said in the option itself (review L6): the week's own targets planned
 * as normal and as busy (from weekStats, so an exam week's lighter training and extra study show too).
 */
export function weekChoices(d: string): { v: 'normal' | 'busy' | 'away'; l: string; meta: string }[] {
  const tr = tracking(),
    lifts = (n: number): string => (tr.train ? `${n} ${n === 1 ? 'workout' : 'workouts'}` : ''),
    study = (m: number): string => (tr.study && m > 0 ? `${hm(m).replace(/ h (\d+) min$/, ' h $1')} study` : ''),
    both = (busy: boolean): string => {
      const st = weekStats(d, busy);
      return [lifts(st.liftTarget), study(st.studyTarget * 60)].filter(Boolean).join(' · ');
    };
  return [
    { v: 'normal', l: 'Normal', meta: both(false) || 'Your usual week' },
    { v: 'busy', l: 'Busy', meta: both(true) || 'A lighter week' },
    { v: 'away', l: 'Away', meta: 'Days off from today' },
  ];
}
