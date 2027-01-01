// The week at a glance: each day's parts (plan, training, food, move) and study, and the week's targets against what
// was done. Pure reads of the store.
import { addD, dow, hm, wkStart } from '../../shared/model/dates.ts';
import { firstWeekStats, planOn, trackingOn, weekScore } from './dated.ts';
import { cfg, readDay } from './docs.ts';
import { cap, classesNoun, classNoun, type Count, type PartKey, type WeekStats, weekStats } from './plan.ts';
import { busyEasesHabits } from './habits.ts';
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
/** The seven days of the week holding `d`, Monday first, with the parts switched on that week, and the week's targets
 *  against what's done (logs counted up to `upTo`): dated.ts's, by the plan in effect then (Phase I). */
export { weekDays, weekTargets } from './dated.ts';

export interface Target {
  k: string;
  label: string;
  done: number;
  of: number;
  /** How to write a number: plain, or minutes as hours. */
  unit: 'n' | 'min';
}
export interface Review {
  /** Monday of the week reviewed, and its Sunday (where "read" is kept). */
  ws: string;
  sunday: string;
  /** "Your week" on the Sunday itself, "Last week" on the Monday after. */
  title: string;
  /** The week's score (0 to 1) and whether it was a good week (dated.ts weekScore, the owner, 14 Dec). */
  pct: number;
  good: boolean;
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
  cardio: (x) =>
    x.done >= x.of
      ? x.of === 1
        ? 'Cardio session done.'
        : x.of === 2
          ? 'Both cardio sessions done.'
          : `All ${words(x.of)} cardio sessions done.`
      : `${cap(words(x.done))} of ${words(x.of)} cardio ${x.of === 1 ? 'session' : 'sessions'} done.`,
  study: (x) => `${hm(x.done)} of study banked.`,
  protein: (x) => `Protein on target on ${words(x.done)} ${x.done === 1 ? 'day' : 'days'}.`,
  brisk: (x) => `${x.done} activity minutes.`,
};
const TIP: Record<string, string> = {
  lifts: 'Pick the days for next week’s workouts now, so they have a slot.',
  class: 'Book next week’s class now, while you think of it.',
  study: 'Put a study block on next week’s quietest evening.',
  protein: 'Add a protein snack you like to your plan, for the days that fall short.',
  brisk: 'A 20-minute walk after lunch on two days covers most of it.',
};
/** The tip for target `k` after the week of `d`. Cardio's counts the week after's planned sessions (persona round 2,
 *  item 11): "a time" for one, "times for … three" for more, none when it has none. */
function tipFor(k: string, d: string): string | null {
  if (k !== 'cardio') return TIP[k] ?? null;
  const n = weekStats(addD(wkStart(d), 7)).cardioTarget;
  return n === 1
    ? 'Plan a time for next week’s cardio session now, so it has a slot.'
    : n > 1
      ? `Plan times for next week’s ${words(n)} cardio sessions now, so each has a slot.`
      : null;
}
/** Next week's advice for a week (combined review, 14 Dec): the tip for its weakest target that fell short, or null. */
export function nextWeekTip(d: string): string | null {
  const sc = weekScore(d);
  const worst = sc ? [...sc.parts].sort((a, b) => ratio(a) - ratio(b)).find((x) => ratio(x) < 1) : null;
  return worst ? tipFor(worst.k, d) : null;
}
/**
 * The week's review, shown on Today from Sunday at 5pm to the end of Monday, until it's marked read: the week's score,
 * one win (the best-kept target) and one tip (for the weakest, if any fell short). Null at other times, for a week
 * before the plan's first week, or when nothing had a target.
 */
export function review(t: string, hour: number): Review | null {
  const dw = dow(t),
    sunday = dw === 0 && hour >= 17 ? t : dw === 1 ? addD(t, -1) : null;
  if (!sunday) return null;
  const ws = addD(sunday, -6),
    start = cfg().settings.start || '';
  if ((start && ws < wkStart(start)) || readDay(sunday).rv) return null;
  const sc = weekScore(sunday, t);
  if (!sc) return null;
  // The win: the best-kept target, at least half done. The tip: the weakest that fell short, so the advice is about the
  // area that needs it (the owner, 14 Dec). Ties go to the target listed first.
  const ts = sc.parts,
    best = [...ts].sort((a, b) => ratio(b) - ratio(a)).find((x) => ratio(x) >= 0.5) ?? null,
    worst = [...ts].sort((a, b) => ratio(a) - ratio(b)).find((x) => ratio(x) < 1) ?? null;
  return {
    ws,
    sunday,
    title: sunday === t ? 'Your week' : 'Last week',
    pct: sc.pct,
    good: sc.good,
    win: best ? (WIN[best.k]?.(best) ?? null) : null,
    tip: worst && worst !== best ? tipFor(worst.k, sunday) : null,
  };
}

/** What Busy would ease in the week of `d` against a normal week (M3, 31 Dec): a workout fewer, half the study target,
 *  habits optional. Planned cardio stays as it is in a Busy week. The first week from a mid-week start as its score
 *  counts it. */
function busyEases(d: string): { normal: WeekStats; busy: WeekStats; habits: boolean; any: boolean } {
  // The areas the week tracked (its last day's, as the week view's study row reads them), not the plan as it is now.
  const ws = wkStart(d),
    tr = trackingOn(addD(ws, 6)),
    normal = firstWeekStats(weekStats(d, false)),
    busy = firstWeekStats(weekStats(d, true)),
    // The habits as the week has them (its last day's plan, as `tr`), not as the plan is now.
    habits = tr.habits && busyEasesHabits(ws, planOn(addD(ws, 6)).habits),
    any =
      (tr.train && busy.liftTarget < normal.liftTarget) ||
      (tr.study && busy.studyTarget < normal.studyTarget) ||
      habits;
  return { normal, busy, habits, any };
}
/** Whether planning the week of `d` as Busy changes anything: Plan week offers Busy only then (M3, 31 Dec). */
export const busyChanges = (d: string): boolean => busyEases(d).any;

/**
 * What busy and away mean for the week of `d`, said in the option itself (review L6): the week's own targets planned
 * as normal and as busy (from weekStats, so an exam week's lighter training and extra study show too). Planned cardio
 * is counted as Exercise counts it (M3, 31 Dec). Busy is offered only when it changes something, or when the week is
 * Busy already.
 */
export function weekChoices(d: string): { v: 'normal' | 'busy' | 'away'; l: string; meta: string }[] {
  const ws = wkStart(d),
    tr = trackingOn(addD(ws, 6)),
    e = busyEases(d),
    lifts = (n: number): string => (tr.train && n > 0 ? `${n} ${n === 1 ? 'workout' : 'workouts'}` : ''),
    cardio = (n: number): string => (tr.train && n > 0 ? `${n} cardio ${n === 1 ? 'session' : 'sessions'}` : ''),
    study = (m: number): string => (tr.study && m > 0 ? `${hm(m).replace(/ h (\d+) min$/, ' h $1')} study` : ''),
    line = (st: WeekStats, b: boolean): string =>
      cap(
        [
          lifts(st.liftTarget),
          cardio(st.cardioTarget),
          study(st.studyTarget * 60),
          b && e.habits ? 'habits optional' : '',
        ]
          .filter(Boolean)
          .join(' · '),
      );
  return [
    { v: 'normal', l: 'Normal', meta: line(e.normal, false) || 'Your usual week' },
    ...(e.any || cfg().busy.includes(ws)
      ? [{ v: 'busy' as const, l: 'Busy', meta: line(e.busy, true) || 'A lighter week' }]
      : []),
    { v: 'away', l: 'Away', meta: 'Days off from today' },
  ];
}
