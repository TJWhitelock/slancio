// Plan logic: weeks and blocks, what to train next, weight targets, daily ticks, weekly totals.
// Pure reads of the store; nothing here changes data. The readers that judge a day or a week (blocksFor, dayCounts,
// onPlan, weekOnPlan, weekStats, liftPlan, sessionMinutes, freedStudy, nowItem) read the plan in effect on that date
// (Phase I, the dated plan history): they are in dated.ts and exported from here, so every screen uses them.
export { blocksFor, dayCounts, freedGym, freedStudy, liftPlan, nowItem, onPlan, sessionMinutes, weekOnPlan, weekStats };
import {
  beforeStart,
  blocksFor,
  dayCounts,
  freedGym,
  freedStudy,
  liftPlan,
  nowItem,
  examDatesOn,
  examOn,
  onPlan,
  sessionMinutes,
  spareGym,
  trackingOn,
  weekOnPlan,
  weekStats,
} from './dated.ts';
import { workoutOfBlock } from './weekplan.ts';
import { addD, diffD, dow, earlier, later, mins, pad, today, wkStart } from '../../shared/model/dates.ts';
import { ALL_SLOTS, CLASS_ID, type Shape } from '../../shared/model/defaults.ts';
import { allDays, body, cfg, readDay } from './docs.ts';
import { coachStore, goalShape, phaseOn } from './coaching.ts';
import { backSets } from './coach.ts';
import type { Block, Exercise, GymLog, Kind, Mfp, SetLog, Track } from '../../shared/model/types.ts';
import { easierOn, exerciseOn } from '../../shared/model/exerciseplan.ts';
import {
  eventWord,
  LEG_PATTERNS,
  legsOut,
  lighterStep,
  nearRace,
  racePhase,
  waitsForRace,
} from '../../shared/model/goalplan.ts';
import { EXERCISES, libOn } from '../../shared/model/library.ts';
import { getVersion } from './events.ts';
import { setAreaShown } from './ui.ts';
import { setsOn } from '../../shared/model/exercise.ts';
import { firstSession } from '../../shared/model/gymdays.ts';
import { asDone, type HomeFor } from '../../shared/model/swaps.ts';
import { cleanAnswers } from '../../shared/model/trainer.ts';
import { logsFood } from './foodlog.ts';

/** Protein counts as on target at 90% of the target or more. The one rule for every screen. */
export const PROTEIN_OK = 0.9;

export const classLabel = (): string => cfg().settings.className || 'Class';
/** "barre class" → "Barre class". */
export const cap = (x: string): string => x.charAt(0).toUpperCase() + x.slice(1);
/** The class's own name, or '' when it has none ('Class' is the name a plan gets when none was given). */
const className = (): string => {
  const n = cfg().settings.className;
  return n && n !== 'Class' ? n : '';
};
/** "Barre class", or "class" when it has no name: for "Log Barre class", "Log class". */
export const classNoun = (): string => (className() ? `${className()} class` : 'class');
/** "Barre classes", or "classes": for "1 of 2 classes". */
export const classesNoun = (): string => (className() ? `${className()} classes` : 'classes');
/** "Barre classes a week", or "Classes a week" when the class has no name. */
export const classesLabel = (): string => {
  const n = cfg().settings.className;
  return n && n !== 'Class' ? `${n} classes a week` : 'Classes a week';
};
export const blockMinutes = (b: Block): number => mins(b.s, b.e) || b.m || 0;
export const planStart = (): string => wkStart(cfg().settings.start || today());
export const weekNo = (d: string): number => Math.floor(diffD(d, planStart()) / 7) + 1;
/** The weeks each block covers, e.g. [[1, 9], [10, 18], [19, 26]], for training's dated goal (goalShape); none while
 *  training is ongoing. A short goal has fewer blocks; a long one more (a lighter week on its last week ends the last
 *  block there). */
export function blockRanges(s: Shape | null = goalShape()): [number, number][] {
  if (!s) return [];
  const ends = [...new Set([...s.lighter.filter((l) => l < s.weeks), s.weeks])];
  return ends.map((e, i) => [i ? (ends[i - 1] ?? 0) + 1 : 1, e]);
}
/** "weeks 1–9", or "week 4" for a block of one week. */
export const weeksText = ([a, b]: [number, number]): string => (a === b ? `week ${a}` : `weeks ${a}–${b}`);
/** "1", "1 and 3", "1, 3 and 5". */
const andList = (xs: (string | number)[]): string =>
  xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}` : String(xs[0] ?? '');
/** The choices for which weeks an exercise runs in, named by the blocks training's dated goal has (after block 3 they
 *  alternate: exFor runs 1-and-3 exercises in blocks 5, 7… and block-2 ones in 4, 6…). Block 2 only is off (but still
 *  listed) when the goal is too short to have a block 2, or while training is ongoing (every week is block 1). */
export function blkChoices(s: Shape | null = goalShape()): { v: '' | '1,3' | '2'; l: string; off: boolean }[] {
  if (!s)
    return [
      { v: '', l: 'Every week', off: false },
      { v: '1,3', l: 'Blocks 1 and 3 (every week while ongoing)', off: false },
      { v: '2', l: 'Block 2 only (needs a dated goal)', off: true },
    ];
  const br = blockRanges(s),
    of = (odd: boolean): number[] => br.map((_, i) => i + 1).filter((b) => b % 2 === (odd ? 1 : 0)),
    weeks = (bs: number[]): string =>
      andList(
        bs.map((b, i) => {
          const r = br[b - 1] as [number, number];
          return i ? (r[0] === r[1] ? `${r[0]}` : `${r[0]}–${r[1]}`) : weeksText(r);
        }),
      ),
    odd = of(true),
    even = of(false);
  return [
    { v: '', l: `All ${s.weeks} weeks`, off: false },
    { v: '1,3', l: `${odd.length > 1 ? 'Blocks' : 'Block'} ${andList(odd)} (${weeks(odd)})`, off: false },
    {
      v: '2',
      l: even.length
        ? `${even.length > 1 ? 'Blocks' : 'Block'} ${andList(even)} only (${weeks(even)})`
        : `Block 2 only (not in a ${s.weeks}-week plan)`,
      off: !even.length,
    },
  ];
}
/** "blocks 1 and 3", naming only the blocks training's goal has. */
export function blkText(blk: number[], s: Shape | null = goalShape()): string {
  if (!s)
    return blk.includes(1) || blk.includes(3)
      ? `${blk.length > 1 ? 'blocks' : 'block'} ${blk.join(' and ')}`
      : `block ${blk.join(' and ')} (needs a dated goal)`;
  const n = blockRanges(s).length,
    have = blk.filter((b) => b <= n);
  if (!have.length) return `block ${blk.join(' and ')} (not in this plan)`;
  return `${have.length > 1 ? 'blocks' : 'block'} ${have.join(' and ')}`;
}

export const timeOf = (b: { s?: string; e?: string; txt?: string }, fallback = 'Any time'): string =>
  b.txt || (b.s || '') + (b.e ? `–${b.e}` : '') || fallback;

/** Which areas the person tracks. */
export const tracking = (): Track => cfg().settings.track;
/** Whether a kind of block belongs to an area that is switched off (workouts with training, study with study). */
export function hiddenKind(k: Kind, t: Track = tracking()): boolean {
  return (k === 'gym' && !t.train) || (k === 'study' && !t.study);
}
/** Whether a tab is shown: Train only with training on, Eat only with food on, Study only with study on. */
export function tabShown(tab: string, t: Track = tracking()): boolean {
  return tab === 'gym' ? t.train : tab === 'food' ? t.food !== 'off' : tab === 'study' ? t.study : true;
}
// Track's segments are the areas shown (layout D).
setAreaShown((a) => tabShown(a));
/** MyFitnessPal totals count as entered once any one of the numbers is filled in. */
export const totalsIn = (m: Mfp | undefined): boolean => !!m && [m.kcal, m.p, m.c, m.f, m.fi].some((x) => x != null);

export interface Totals {
  kcal: number;
  p: number;
  c: number | null;
  f: number | null;
  fi: number | null;
  any: boolean;
  mfp: boolean;
  est: boolean;
  /** Phase L6: a meal's calories aren't known (MealLog.nokcal), so `kcal` is short: say "calories not known for one
   *  meal" rather than show it as complete. `est` is set too. */
  nokcal?: true;
}
export function foodTotals(d: string): Totals {
  const rec = readDay(d);
  if (rec.mfp) {
    const m = rec.mfp;
    return { kcal: m.kcal ?? 0, p: m.p ?? 0, c: m.c, f: m.f, fi: m.fi, any: true, mfp: true, est: false };
  }
  let kcal = 0,
    p = 0,
    any = false,
    est = false,
    nokcal = false;
  const x: { c: number | null; f: number | null; fi: number | null } = { c: null, f: null, fi: null };
  // Every slot the day holds (eating times, 22 Dec: up to six meals).
  for (const s of ALL_SLOTS) {
    const m = rec.meals?.[s];
    if (m?.done) {
      kcal += m.kcal || 0;
      p += m.p || 0;
      any = true;
      if (m.nomac || m.out) est = true;
      if (m.nokcal) {
        est = true;
        nokcal = true;
      }
      for (const k of ['c', 'f', 'fi'] as const) {
        const v = m[k];
        if (v != null) x[k] = (x[k] ?? 0) + v;
      }
    }
  }
  for (const f of rec.food ?? []) {
    kcal += f.kcal || 0;
    p += f.p || 0;
    any = true;
  }
  return { kcal, p, ...x, any, mfp: false, est, ...(nokcal ? { nokcal: true as const } : {}) };
}

/** Whether a workout record has anything logged: a set done or a weight typed in. Clearing it would lose these. */
export const setsIn = (g: GymLog | undefined): boolean =>
  Object.values(g?.sets ?? {}).some((a) => a.some((x) => !!x && ((x.r ?? 0) > 0 || x.w != null)));

/** A workout key: not the class, not "not training" (none), not nothing. */
export const isWorkout = (choice: string | undefined): boolean => !!choice && choice !== 'none' && choice !== CLASS_ID;

/** The day's gym record as Train and Today should show it: a workout started from one since replaced by a programme,
 *  with nothing logged yet, counts as not started, so the new programme's session is offered instead of an empty one. */
export function activeGym(d: string): GymLog | undefined {
  const g = readDay(d).gym;
  if (
    g &&
    !g.done &&
    isWorkout(g.choice) &&
    !cfg().workouts[g.choice] &&
    // The same test as setsLogged, so a typed weight is never dropped without asking.
    !setsIn(g)
  )
    return undefined;
  return g;
}
/** The day's workout while it is under way: chosen (a workout, not the class or a rest day) and not finished yet.
 *  This is what workout mode shows, and what the "Workout in progress" bar is about on today. Never on a day still
 *  to come: a workout starts only on its day (one chosen ahead by an older version is only planned). */
export function workoutUnderWay(d: string): GymLog | undefined {
  if (d > today()) return undefined;
  const g = activeGym(d);
  return g && !g.done && isWorkout(g.choice) ? g : undefined;
}
/** A workout was done that day: any finished session that isn't the class or a rest day, including one from
 *  workouts since replaced by a programme. */
export const liftDone = (d: string): boolean => {
  const g = readDay(d).gym;
  return !!g?.done && isWorkout(g.choice);
};

/* ----- the exam fortnight ----- */
/** Easing is on for a date: an exam date, the setting on, and training tracked that day, all as the plan had them that
 *  day (I-int r3, r4 #1: moving the exam, clearing it or switching easing later never changes a fortnight gone by). */
const easing = (d: string): boolean => {
  const s = examOn(d);
  return s.taper && !!s.exam && trackingOn(d).train;
};
/** The days from two weeks before the exam up to the exam itself, when easing is on: how many days to go (0 on exam
 *  day), or null outside them. The exam date is the day's own. */
export function examFortnight(d: string): number | null {
  if (!easing(d)) return null;
  // The next exam that can ease (a paused plan's can't, owner 18 Dec): as examOn's next on or after the day.
  const next = examDatesOn(d).find((x) => x >= d);
  const n = next ? diffD(next, d) : -1;
  return n >= 0 && n <= 13 ? n : null;
}
/** A week eased for the exam: at least four of its days are in the exam fortnight (the overlap of the week with the
 *  fourteen days up to the exam). Phase L5: any exam of any study plan in the week's last day's plan (with one exam,
 *  that exam, as before). */
export function taperWeek(d: string): boolean {
  const ws = wkStart(d);
  // The week's areas are its last day's, as for its targets (dated.ts weekPlan).
  if (!easing(addD(ws, 6))) return false;
  return examDatesOn(addD(ws, 6)).some((exam) => {
    const a = later(ws, addD(exam, -13)),
      b = earlier(addD(ws, 6), exam);
    return a <= b && diffD(b, a) + 1 >= 4;
  });
}
/** A week planned as busy: a workout fewer and half the study target. */
export const busyWeek = (d: string): boolean => cfg().busy.includes(wkStart(d));

export interface WeekStats {
  ws: string;
  study: number;
  studyTarget: number;
  off: number;
  lifts: number;
  liftTarget: number;
  classes: number;
  classTarget: number;
  prot: number;
  brisk: number;
  briskTarget: number;
  /** The week's cardio sessions logged, up to how many were planned, and how many were planned (dated.ts
   *  cardioWeekCount; H4, 30 Dec). */
  cardio: number;
  cardioTarget: number;
}
export function lastSets(exId: string, before: string): { d: string; sets: SetLog[] } | null {
  const ds = allDays();
  for (let i = ds.length - 1; i >= 0; i--) {
    const day = ds[i] as string;
    if (day >= before) continue;
    const g = readDay(day).gym,
      s = g?.sets?.[exId]?.filter((x) => x && (x.r ?? 0) > 0);
    // "Lighter today" with fewer sets than planned (23 Dec): the next session reads as if it hadn't happened.
    if (g?.lite && s && s.length < (cfg().workouts[g.choice]?.items.find((e) => e.id === exId)?.sets ?? 99)) continue;
    if (s?.length) return { d: day, sets: s };
  }
  return null;
}

/** A lifting workout planned for a day: its key and the day. */
type Prior = { choice: string; on: string };
/**
 * The workout for a day: today or a day gone by, the one after the last workout done (as before). F4, M5: a day to
 * come walks the rotation forward day by day in calendar order from today, each workout on the way taken as done (one
 * logged or under way as it is, one planned as the rotation gives it), so Tuesday, Wednesday and Thursday get A, B, A,
 * never A, A, B or B, B.
 */
export function suggestion(d: string): { choice: string; warn: string } {
  if (beforeStart(d)) return { choice: beforeStartWorkout(d), warn: '' };
  return pickFor(d, d <= today() ? null : priorBefore(d));
}
/** G1 (30 Dec): a day before the plan's start, read-only, uses up no workout and walks backwards from the start: the
 *  gym day just before it shows the workout before the first day's, the one before that the one before again, so no
 *  workout comes twice in a row across the start. A day naming its workout shows that one. */
function beforeStartWorkout(d: string): string {
  const W = cfg().workouts,
    order = cfg().order.filter((k) => W[k]),
    named = plannedWorkout(d),
    start = cfg().settings.start;
  if (named && (W[named] || named === CLASS_ID)) return named;
  if (!order.length) return '';
  let k = 0;
  for (let x = d; x < start; x = addD(x, 1)) if (gymDayAhead(x)) k++;
  const at = Math.max(0, order.indexOf(firstWorkout(start, order)));
  return order[(((at - k) % order.length) + order.length) % order.length] ?? '';
}
/** The plan's first workout (L1, 31 Dec): what Exercise names before the start, as the first gym day from it will have
 *  it. '' with no workouts. */
export function startWorkout(): string {
  const W = cfg().workouts,
    order = cfg().order.filter((k) => W[k]);
  return order.length ? firstWorkout(cfg().settings.start, order) : '';
}
/** G1 review: the plan's first workout, from its start: the first day from it with one logged or under way
 *  (activeGym), or the first gym day, by the workout its block names, else the rotation's there (nextUpAt). A day that
 *  holds no workout (a class, Not training, its block skipped or moved) is passed over for the next. */
function firstWorkout(start: string, order: readonly string[]): string {
  for (let i = 0; i < 7; i++) {
    const f = addD(start, i),
      g = activeGym(f);
    if (g?.choice) {
      if (order.includes(g.choice)) return g.choice;
      continue;
    }
    if (gymDayAhead(f)) {
      const named = plannedWorkout(f);
      if (named === CLASS_ID) continue;
      return named && order.includes(named) ? named : nextUpAt(f);
    }
  }
  return nextUpAt(start);
}
/** The walk so far (review of F4): from today, the workout planned before each day it has reached, and where it got
 *  to. Kept while the plan, the stored days (every save changes the version) and today stay the same, so the days
 *  ahead on one screen are walked once, not once each. */
let walkMemo: {
  c: object;
  v: number;
  t: string;
  next: string;
  prior: Prior | null;
  before: Map<string, Prior | null>;
} | null = null;
/** Days the walk has stepped over since the app started: tests only (the walk kept is never walked again). */
let walkSteps = 0;
export const _walkStepsForTest = (): number => walkSteps;
/** O7 × F4: days before the plan's start use up no workout (what they show walks back from the start: G1,
 *  beforeStartWorkout), so the plan's first day starts the rotation afresh: a workout from before it is no prior for a
 *  day from it. */
const fromStart = (p: Prior | null, d: string): Prior | null => (p && beforeStart(p.on) && !beforeStart(d) ? null : p);
/** The last lifting workout planned or logged from today up to the day before `d` (a day to come), walking on from
 *  where the walk got to. */
function priorBefore(d: string): Prior | null {
  const c = cfg(),
    v = getVersion(),
    t = today();
  if (walkMemo?.c !== c || walkMemo.v !== v || walkMemo.t !== t)
    walkMemo = { c, v, t, next: t, prior: null, before: new Map() };
  const m = walkMemo;
  while (m.next < d) {
    m.prior = fromStart(m.prior, m.next);
    const x = m.next,
      // A workout logged or under way counts as it is (activeGym: one started from workouts since replaced, with
      // nothing logged, doesn't); a gym day with none takes the rotation's next, unless it is optional (F1, spareGym:
      // the week's targets met on its other days), so a leftover not done goes to the next gym day.
      g = activeGym(x),
      choice: string = g?.choice ? g.choice : gymDayAhead(x) && !spareGym(x) ? pickFor(x, m.prior).choice : '';
    m.before.set(x, m.prior);
    if (isWorkout(choice)) m.prior = { choice, on: x };
    m.next = addD(x, 1);
    walkSteps++;
  }
  return fromStart(m.before.get(d) ?? (d === m.next ? m.prior : null), d);
}
/** M5: whether a day takes the next workout: a gym block or a workout moved to it, or (no gym block in the week at all:
 *  Your week not set up) one of the split's weekdays. A pure read of the plan and the day; exported for the tests. */
export function gymDayAhead(d: string): boolean {
  if (gymPlannedOn(d)) return true;
  const c = cfg();
  return (
    c.settings.track.train &&
    c.settings.lifts > 0 &&
    !Object.values(c.schedule).some((bs) => bs.some((b) => b.kind === 'gym')) &&
    !!exerciseOn(c, d)?.split?.weekdays.includes(dow(d))
  );
}
/** The workout for day `d`: after `prior` (the one planned on a day before it, from suggestion's walk) or, with none,
 *  after the last workout done before the day. */
function pickFor(d: string, prior: Prior | null): { choice: string; warn: string } {
  const st = weekStats(d),
    W = cfg().workouts,
    order = cfg().order.filter((k) => W[k]);
  // A workout day that names its workout (as "Add a workout day" writes it), or a workout moved here that does: that
  // one (Phase I). A plain "Gym session" is left to the rotation below.
  const named = plannedWorkout(d);
  if (named && (W[named] || named === CLASS_ID)) return { choice: named, warn: '' };
  if (st.lifts >= st.liftTarget && st.classes < st.classTarget) return { choice: CLASS_ID, warn: '' };
  let next = rotationAfter(d, prior);
  // Legs the day before: done, or (a day to come) planned there on the walk. Only a workout done says so.
  const y = readDay(addD(d, -1)).gym,
    yLegs = (y?.done && !!W[y.choice]?.lower) || (prior?.on === addD(d, -1) && !!W[prior.choice]?.lower);
  let warn = '';
  if (W[next]?.lower && yLegs) {
    const up = order.find((k) => !W[k]?.lower);
    if (up) {
      next = up;
      warn = y?.done ? 'You trained legs yesterday, so today is an upper day.' : '';
    }
  }
  return { choice: next, warn };
}

/** The rotation's next workout for day `d` (no named day, class or legs rule): the one after `prior` or, with none, after
 *  the last workout done before the day; nothing done since the split started, the session for the day's weekday. */
function rotationAfter(d: string, prior: Prior | null): string {
  const W = cfg().workouts,
    order = cfg().order.filter((k) => W[k]);
  let last: string | null = prior?.choice ?? null,
    lastOn = prior?.on ?? '';
  if (!prior) {
    const ds = allDays();
    for (let i = ds.length - 1; i >= 0; i--) {
      const x = ds[i] as string;
      if (x < d && liftDone(x)) {
        last = readDay(x).gym?.choice ?? null;
        lastOn = x;
        break;
      }
    }
  }
  const next = order[(order.indexOf(last ?? '') + 1) % order.length] ?? order[0] ?? '';
  // Set-up rework C5: nothing done since the split started, so its first week starts on the session whose weekday is
  // today or the next to come (the split's days are in session order). After that the workouts float as before.
  const split = exerciseOn(cfg(), d)?.split;
  return split?.weekdays.length && order.length && (!lastOn || lastOn < split.from)
    ? (order[firstSession(split.weekdays, order.length, dow(d))] ?? next)
    : next;
}
/** Review of F4: the workout up next at the start of day `d` (today or a day to come), as Today's walk has it: after
 *  the workouts logged or planned from today up to the day before (Not training, skips and moves counted), or after
 *  the last one done. Your week's preview starts its usual week there. Unlike suggestion, no legs-yesterday swap, on
 *  purpose: the usual week is the rotation's own order. */
export function nextUpAt(d: string): string {
  return rotationAfter(d, d <= today() ? null : priorBefore(d));
}

/** Race plans 6a, B4: whether a day has a gym session planned (its gym block, or a workout moved to it). */
export function gymPlannedOn(d: string): boolean {
  const b = blocksFor(d);
  return b.base.some((x) => x.kind === 'gym' && !b.skip[x.id]) || b.extra.some((x) => x.kind === 'gym');
}
/** The workout the day's gym block (or a workout moved to the day) names, if it names one. */
function plannedWorkout(d: string): string | null {
  const b = blocksFor(d),
    block = b.base.find((x) => x.kind === 'gym' && !b.skip[x.id]),
    moved = b.extra.find((x) => x.kind === 'gym');
  const item = block ?? (moved ? { id: moved.id, s: moved.s, e: moved.e, label: moved.label, kind: moved.kind } : null);
  return item ? workoutOfBlock(cfg(), item) : null;
}
/** exerciseplan.ts easierOn for the plan as it is, worked out once per day while nothing changes (workout screens ask
 *  for every exercise). Keyed by the plan and the change count, since some changes edit the plan in place. */
let easierMemo: { c: object; v: number; days: Map<string, boolean> } | null = null;
function easierWeek(d: string): boolean {
  const c = cfg(),
    v = getVersion();
  if (easierMemo?.c !== c || easierMemo.v !== v) easierMemo = { c, v, days: new Map() };
  let e = easierMemo.days.get(d);
  if (e === undefined) {
    e = easierOn(c, d);
    easierMemo.days.set(d, e);
  }
  return e;
}
/** A leg lift (#26): squats, hinges, hip thrusts, single-leg work, knee and hip machines, calves. `d`: the day, so an
 *  exercise with no library entry yet that day isn't one (libOn: the starter's hip adduction before Team and Racket
 *  sport, so its past race weeks read as they did). */
export const isLegLift = (id: string, d?: string): boolean => LEG_PATTERNS.has(libOn(id, d)?.pattern ?? '');
/** D2: a main lift (a squat, hinge, single-leg move, hip thrust, press, row or pull-down); the rest are accessories. */
const MAIN = new Set(['squat', 'hinge', 'single', 'thrust', 'hpush', 'vpush', 'hpull', 'vpull']);
export const isMainLift = (id: string): boolean => MAIN.has(EXERCISES[id as keyof typeof EXERCISES]?.pattern ?? '');
/** Race plans 6a, C: whether a day's workout leaves leg lifts out for the race (for the line on Next up). */
export function legsLeftOut(key: string, d: string): boolean {
  const goal = exerciseOn(cfg(), d)?.cardio?.goal;
  return legsOut(racePhase(goal, d)) && (cfg().workouts[key]?.items ?? []).some((e) => isLegLift(e.id, d));
}
/** The line on Next up when the race leaves leg lifts out of the day's workout; a ride or swim plan's event (review
 *  of 6b). Null when none are left out. */
export function legsOutLine(key: string, d: string): string | null {
  return legsLeftOut(key, d)
    ? `Leg lifts are left out until after your ${eventWord(exerciseOn(cfg(), d)?.cardio?.goal)}.`
    : null;
}
/** "Lighter today" would take sets off the workout that day (23 Dec): not for one-set exercises or an easier week's
 *  sets, where it would change nothing. */
export const liteCuts = (key: string, d: string): boolean =>
  exFor(key, d, true).reduce((n, e) => n + e.sets, 0) < exFor(key, d, false).reduce((n, e) => n + e.sets, 0);
export function exFor(key: string, d: string, asLite?: boolean): Exercise[] {
  const w = cfg().workouts[key];
  if (!w) return [];
  // Phase K: the phase comes from the goals (coaching.ts phaseOn): a dated goal's while it was in place, and none for
  // an ongoing goal (block 1). A lighter week accepted from the
  // coach's card is lighter too.
  // Phase L4: the gym split's easier week (4 + 1 by default) cuts sets by a third to a half at the same weights, as
  // its Monday planned it (exerciseplan.ts easierOn: dated, so a later change never alters a day gone by). It doesn't
  // stack with a lighter week: the bigger cut wins.
  const ph = phaseOn(d),
    cs = coachStore(),
    light = !!ph.light || cs.lighter.includes(wkStart(d)),
    easier = easierWeek(d),
    // Running batch 3 #26: in the last three weeks to a race, leg lifts at half the sets, the same weights.
    goal = exerciseOn(cfg(), d)?.cardio?.goal,
    race = nearRace(goal, d),
    // Race plans 6a, C: after the last leg session's day (3, 6 or 9 days out by distance), leg lifts are left out until
    // after the race; a leg exercise added "after the race" waits until then.
    noLegs = legsOut(racePhase(goal, d)),
    // D2: a week made lighter: accessories out and main lifts at 2 sets (from step 1).
    lighter = lighterStep(goal, d) >= 1,
    // Leftovers batch 1: the week after "Start lighter" on the return card (dated from the day it was accepted): one
    // set fewer, or about half after 4 weeks away. It doesn't stack with the cuts above: the bigger cut wins.
    back = backSets(cs, d),
    // The day's own swaps and "Home workout today" (18 Dec), for the workout chosen that day.
    g = readDay(d).gym,
    // "Lighter today" (23 Dec): half the sets at the same weights, as an easier week (the bigger cut wins).
    lite = asLite ?? (g?.choice === key && g.lite === true);
  return asDone(w.items, g?.choice === key ? g : null, homeForDay(g), d)
    .filter((e) => !e.blk || e.blk.includes(ph.blk))
    .filter((e) => !waitsForRace(goal, d, key, e.id) && !(noLegs && isLegLift(e.id, d)))
    .filter((e, _i, all) => !lighter || isMainLift(e.id) || !all.some((x) => isMainLift(x.id)))
    .map((e) => {
      const one = light || examFortnight(d) != null || back === 1 ? Math.max(1, e.sets - 1) : e.sets,
        legs = race && isLegLift(e.id, d);
      const sets = easier || legs || back === 2 || lite ? Math.min(one, setsOn(e.sets, true)) : one;
      return { ...e, sets: lighter ? Math.min(sets, 2) : sets };
    });
}

export interface Target {
  w: number | null;
  txt: string;
  /** The weight goes up today: only ever because a coach's card was accepted. */
  up: boolean;
  /** How much heavier than last time, when `up`. */
  by?: number;
  lt?: string;
  /** A weight accepted from a coach's card (going up, or a fresh run at it): the reps start again from the bottom. */
  coach?: boolean;
}
export function target(e: Exercise, d: string): Target {
  const last = lastSets(e.id, d);
  if (!last)
    return {
      w: e.w,
      // Home-kit plan: a bodyweight version from the kit has no weight to pick.
      txt:
        e.w != null
          ? `Start at ${e.w} kg`
          : EXERCISES[e.id]?.hk && EXERCISES[e.id]?.bw
            ? `Aim for ${e.lo} to ${e.hi} ${e.u === 'sec' ? 'seconds' : 'good reps'}`
            : `Pick a weight you can do for ${e.lo} good reps`,
      up: false,
    };
  const w = Math.max(...last.sets.map((s) => s.w || 0)) || null;
  const all = last.sets.length >= e.sets && last.sets.every((s) => (s.r ?? 0) >= e.hi);
  const lt = `Last time: ${last.sets.map((s) => (s.w ? `${s.w} kg × ` : '') + s.r).join(', ')}`;
  // In the exam fortnight the weights hold: keep what was lifted, no increases.
  if (examFortnight(d) != null)
    return {
      w,
      txt: w ? `Keep ${w} kg: exam fortnight, no increases` : 'Same as last time: exam fortnight',
      up: false,
      lt,
    };
  // Phase K: the weight never goes up by itself (nothing changes behind your back). A weight accepted from the
  // coach's progression or stall card after the last session is used; otherwise last time's, and the coach's card on
  // Train suggests going up once every set has reached the top of the range two sessions running.
  const nx = coachStore().next[e.id];
  if (nx && nx.on >= last.d && nx.on <= d) {
    const by = Math.round((nx.w - (w ?? 0)) * 100) / 100;
    return by > 0
      ? { w: nx.w, txt: `Try ${nx.w} kg today`, up: true, by, lt, coach: true }
      : { w: nx.w, txt: `${nx.w} kg today, then build back up`, up: false, lt, coach: true };
  }
  if (all) return { w, txt: w ? `Stay at ${w} kg` : 'Same as last time', up: false, lt };
  return { w, txt: `${w ? `Stay at ${w} kg and ` : ''}aim for more reps`, up: false, lt };
}

export function setVals(
  e: Exercise,
  i: number,
  tg: Target,
  g: GymLog,
  last: { sets: SetLog[] } | null,
): { w: number | null; r: number; done: boolean } {
  const sv = g.sets?.[e.id]?.[i] ?? {},
    done = (sv.r ?? 0) > 0;
  const w = sv.w != null ? sv.w : tg.w;
  const lr = last?.sets[i]?.r ?? null;
  // After a weight accepted from the coach the reps build up again from the bottom of the range; otherwise last time's.
  const r = done ? (sv.r ?? 0) : sv.pr != null ? sv.pr : tg.coach ? e.lo : lr || e.lo;
  return { w, r, done };
}
export const setsDone = (e: Exercise, g: GymLog): number => {
  const a = g.sets?.[e.id] ?? [];
  let n = 0;
  for (let i = 0; i < e.sets; i++) if ((a[i]?.r ?? 0) > 0) n++;
  return n;
};
export const exDone = (e: Exercise, g: GymLog): boolean => setsDone(e, g) >= e.sets;

/* The rules for what counts on a day, kept in one place. "Nice to do" (optional) is neither a task nor a reminder:
   it counts only once it is done. */
/** Must be done to finish the day: tasks, study and the gym session. */
export const isTask = (k: Kind): boolean => k === 'routine' || k === 'study' || k === 'gym';
/** Shown on the day but never ticked or counted: reminders and free time. */
export const isReminder = (k: Kind): k is 'note' | 'free' => k === 'note' || k === 'free';
/** The gym is settled for the day once the workout is done or a rest day is chosen. */
export const gymSettled = (g: GymLog | undefined): boolean => !!g && (g.choice === 'none' || !!g.done);
export interface Count {
  done: number;
  total: number;
}
export interface DayCounts {
  /** Everything on the schedule, the workout included. */
  sched: Count;
  /** The workout and the cardio sessions (part of sched). */
  train: Count;
  meals: Count;
  habits: Count;
  done: number;
  total: number;
  /** Macros tracked meal by meal that day (18 Dec): the meals are counted, not the day's totals. */
  byMeal?: boolean;
}

/** The day ring's four parts. They add up to the day's totals: Plan is the schedule without the workout and cardio,
 *  and Move (named Habits) is the daily habits and the weigh-in. */
export function ringParts(c: DayCounts): { plan: Count; train: Count; eat: Count; move: Count } {
  return {
    plan: { done: c.sched.done - c.train.done, total: c.sched.total - c.train.total },
    train: c.train,
    eat: c.meals,
    move: c.habits,
  };
}

/** The ring's parts that are switched on, in order. Plan (the schedule) is always there. */
export type PartKey = 'plan' | 'train' | 'eat' | 'move';
export function activeParts(t: Track = tracking()): PartKey[] {
  const out: PartKey[] = ['plan'];
  if (t.train) out.push('train');
  // Nutrition counts its meals or totals: none with Just show my targets (nothing to log).
  if (logsFood(t)) out.push('eat');
  // Move holds the habits and the weigh-in, so it shows when either is on.
  if (t.habits || t.weight) out.push('move');
  return out;
}

export type WeekDayState = 'on' | 'missed' | 'today' | 'future' | 'before';

export function weeklyAvg(from: string, to: string): { d: string; v: number; n: number }[] {
  const m: Record<string, number[]> = {};
  for (const d of allDays()) {
    if (d < from || d > to) continue;
    const w = readDay(d).w;
    if (!w) continue;
    (m[wkStart(d)] ??= []).push(w);
  }
  return Object.keys(m)
    .sort()
    .map((k) => {
      const a = m[k] ?? [];
      return { d: k, v: a.reduce((x, y) => x + y, 0) / a.length, n: a.length };
    });
}

/** The day of the latest measurements, for Today's reminder. */
export function lastMeasure(): string | null {
  const m = body().meas;
  return m.length ? (m[m.length - 1]?.d ?? null) : null;
}

/** The block happening now, or the next one today, for the Now card. Null when nothing is left. */
export interface NowItem {
  kind: 'base' | 'extra';
  id: string;
  label: string;
  s: string;
  e: string;
  blockKind: Kind;
  current: boolean;
}
/** "07:00" → "07:30" (never past "24:00"). */
export const later30 = (hhmm: string): string => {
  const m = Math.min(24 * 60, Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5)) + 30);
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
};
/** What "Home workout today" picks for (home-kit plan section 10): the trainer's level and aim. */
export function homeFor(): HomeFor {
  const t = cfg().trainer;
  if (!t) return {};
  const a = cleanAnswers(t);
  return { level: a.level, aim: a.aim };
}
/** What a day's "Home workout today" was picked for: as kept with the day, else as now. */
export const homeForDay = (g: Pick<GymLog, 'homeAs'> | undefined): HomeFor => g?.homeAs ?? homeFor();
