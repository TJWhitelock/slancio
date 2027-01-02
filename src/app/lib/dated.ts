// Drop-in, date-aware versions of the app's readers (owner's decision 8 Dec: past days and weeks are judged by the
// plan in effect then). Each has the signature of the one it replaces; the only change is that every read of the
// weekly schedule, the habits, the targets, the weigh-in days, the areas tracked and the rows shown goes through the
// plan in effect on the date (planOn), instead of the plan as it is now (cfg()). With no history they give exactly
// what the app's own give (test/data/dated.test.ts checks this day by day). A day's own things (schedule, habits, protein)
// use that day's plan; each of a week's number targets is the lower of those in effect on its first and last day, so
// a target raised mid-week never makes that week fall short, and a week already over keeps the targets it had. Days
// and weeks compacted into the history's ledger read their judged results from it (history.ts compactHistory).
//
// The app's readers in plan.ts, today.ts, week.ts, eat.ts, study.ts, stats.ts and habits.ts are these (they re-export
// them). test/legacy.ts keeps the readers as they were before, to check that old data counts exactly as it did.
//
// Names are not dated (the owner's decision, 10 Dec): a workout, the class, a phase or the exam renamed shows by its
// new name on days gone by too, and so may the workout a past day planned when the workouts' order changes. Counts and
// figures never change: those are what is dated here (and frozen in the ledger). Habit names are the one exception
// kept from Phase I: a frozen day lists its habits by the names they had (the ledger's `names`). The exam date and
// easing before it are dated (examOn, I-int r4 #1), as their fortnight changes a week's targets and sets.
import { EXAM_QUIET_DAYS } from '../../shared/model/goals.ts';
import { type Busy, clearOfWork, workBusy } from '../../shared/model/shiftfit.ts';
import { daysOffPlaced } from '../../shared/model/rotaweek.ts';
import { kcalInUse } from './kcalfloor.ts';
import { activityMins, briskDaily } from './activemins.ts';
import { habitDone, habitDue, habitOwed } from './habits.ts';
import { addD, diffD, dow, earlier, fmtD, mins, today, wkStart } from '../../shared/model/dates.ts';
import { ALL_SLOTS, CLASS_ID, eatsOf, MAC, type MacKey, slotsFor } from '../../shared/model/defaults.ts';
import type { EatingTimes } from '../../shared/recipes/rules.ts';
import {
  type Block,
  type Cfg,
  type Day,
  type DaySlot,
  type Extra,
  NUM_SETTINGS,
  type SetupArea,
  type Track,
} from '../../shared/model/types.ts';
import {
  allExams,
  dailyMins,
  nearestExam,
  placedMins,
  type StudyPlan,
  studyPlansOf,
  weeklyMins,
} from '../../shared/model/studyplans.ts';
import { allDays, cfg, readDay } from './docs.ts';
import { getVersion } from './events.ts';
import { macroBy } from './macroby.ts';
import { areaOn, needsSetup } from './areas.ts';
import { plannerBlock } from './setup.ts';
import {
  historyOf,
  type Judge,
  ledgerDay,
  ledgerExam,
  ledgerHabitName,
  ledgerMacro,
  ledgerTargets,
  ledgerWeek,
  viewOn,
} from './history.ts';
import {
  activeParts,
  blockMinutes,
  busyWeek,
  type Count,
  cap,
  classesNoun,
  type DayCounts,
  foodTotals,
  gymSettled,
  hiddenKind,
  isReminder,
  isTask,
  later30,
  liftDone,
  type NowItem,
  PROTEIN_OK,
  type PartKey,
  ringParts,
  taperWeek,
  totalsIn,
  type WeekDayState,
  type WeekStats,
} from './plan.ts';
import { studyOn } from './study.ts';
import type { Item } from './today.ts';
import {
  cleanShift,
  isBedNote,
  isWakeNote,
  isWorkBlock,
  readWork,
  type Shift,
  sleepOffShift,
  workBlocks,
  workOn,
} from '../../shared/model/work.ts';
import { DEFAULT_WINDOWS, mealKey, mealWindows, placeMeals } from './mealtimes.ts';
import { placeDay } from './planner.ts';
import { exerciseOf, exerciseOn, keepWeekFromBy } from '../../shared/model/exerciseplan.ts';
import { type FirstWeekGym, firstWeekGym, openOnStart, sameSplit, startedTime } from '../../shared/model/firstweek.ts';
import { lighterStep, racePhase } from '../../shared/model/goalplan.ts';
import type { Planned } from '../../shared/model/cardio.ts';
import { cardioPlannedOn, cardioWeekOf } from './exercise.ts';
import type { Target, WeekDay } from './week.ts';
import type { ProteinDay, ProteinWeek } from './eat.ts';

/** The plan in effect on a date. With no history (every plan before Phase I) it is the plan itself, without working
 *  anything out: the readers run for every day of a month, so this keeps them as quick as they were. */
export const planOn = (d: string): Cfg => {
  const c = cfg();
  return historyOf(c) ? viewOn(c, d) : c;
};
/** The exam date and whether training eases before it, as they were on a date (I-int r4 #1): frozen in the ledger, or
 *  the day's plan. Every reader of the exam fortnight and the exam line reads them here. */
export function examOn(d: string): { exam: string; taper: boolean } {
  // A day frozen before the ledger kept the exam (no ledger.exam yet) falls back to the day's plan, which may have
  // lost an exam change compacted away. That is safe only because no ledger without the exam ever shipped (K-int r2
  // #9): keep it so if the ledger's shape changes again.
  const f = ledgerExam(cfg(), d);
  if (f) return f;
  return examOfPlan(d);
}
/** examOn from the day's plan (not the ledger). Phase L5: the exam that matters across every study plan, the next on or
 *  after the day (or the latest gone by): with one exam, that exam, as before (studyplans.ts nearestExam). */
function examOfPlan(d: string): { exam: string; taper: boolean } {
  const s = planOn(d).settings;
  return { exam: nearestExam(studyPlansOf(s), d)?.exam.date ?? '', taper: s.taper };
}
/** Every exam date of every study plan on a date, in order (Phase L5), for the weeks eased for an exam (plan.ts
 *  taperWeek): frozen in the ledger, the one exam it kept. A paused plan's exams ease nothing (ranked list 7, owner
 *  18 Dec): they are left out, though they still show as exams. */
export function examDatesOn(d: string): string[] {
  const f = ledgerExam(cfg(), d);
  if (f) {
    // The ledger keeps each day's exam that mattered: the week's days together keep every exam whose fortnight can
    // ease the week (L5 r1 #4), so compaction never changes which weeks were eased.
    const ws = wkStart(d),
      out = new Set<string>();
    for (let i = 0; i < 7; i++) {
      const e = ledgerExam(cfg(), addD(ws, i))?.exam ?? (i === diffD(d, ws) ? f.exam : '');
      if (e) out.add(e);
    }
    return [...out].sort();
  }
  const s = planOn(d).settings,
    paused = s.pausedPlans ?? [];
  return allExams(studyPlansOf(s).filter((p) => !paused.includes(p.id))).map((x) => x.exam.date);
}
/** The plan in effect for a week: its last day's, with each number target the lowest in effect on any of its seven
 *  days (r4a #9, r5a #7). A target raised mid-week never makes that week fall short, a dip mid-week counts for the
 *  whole week, and a target raised for good takes effect from the next week. */
export function weekPlan(d: string): Cfg {
  if (!historyOf(cfg())) return cfg();
  const ws = wkStart(d),
    plans = Array.from({ length: 7 }, (_, i) => planOn(addD(ws, i))),
    last = plans[6] as Cfg;
  if (plans.every((p) => p === last)) return last;
  const settings = { ...last.settings },
    // Only from the release week (GYM_PLAN_FROM): a first week before it is counted as it was.
    made = ws >= GYM_PLAN_FROM ? madeOn() : '';
  for (const k of NUM_SETTINGS)
    settings[k] = Math.min(
      // A target not set yet on the days before the plan was made (readiness B1) leaves the first week at 0 otherwise.
      ...plans.filter((p, i) => !(addD(ws, i) < made && p.settings[k] === 0)).map((p) => p.settings[k]),
      last.settings[k],
    );
  return { ...last, settings };
}
/** The day a new plan was made, when that was after its first Monday: the first change in its history, when it falls
 *  in the plan's first week with nothing logged before it (a first run's split is dated from that day). '' otherwise. */
function madeOn(): string {
  const h = historyOf(cfg()),
    first = h?.ledger ? '' : (h?.changes[0]?.on ?? ''),
    start = cfg().settings.start;
  if (!first || !start || wkStart(first) !== wkStart(start)) return '';
  const logged = allDays()[0];
  return logged && logged < first ? '' : first;
}
/** The areas tracked, as the ledger keeps them. */
const trackBits = (t: Track): number =>
  (t.train ? 1 : 0) |
  (t.study ? 2 : 0) |
  (t.habits ? 4 : 0) |
  (t.weight ? 8 : 0) |
  (t.body ? 16 : 0) |
  (t.kcal ? 32 : 0) |
  (t.food === 'meals' ? 64 : t.food === 'mfp' ? 128 : t.food === 'aims' ? 256 : 0);
const fromBits = (n: number): Track => ({
  train: !!(n & 1),
  study: !!(n & 2),
  habits: !!(n & 4),
  food: n & 64 ? 'meals' : n & 128 ? 'mfp' : n & 256 ? 'aims' : 'off',
  weight: !!(n & 8),
  body: !!(n & 16),
  kcal: !!(n & 32),
});
type DayTargets = {
  protein: number;
  kcal: number;
  carbs: number;
  fat: number;
  fibre: number;
  track: Track;
  /** Macros tracked meal by meal that day (18 Dec; frozen in the ledger's own `macro` part). */
  byMeal: boolean;
  /** The weekly brisk minutes and whether Today shows the brisk figure (I-int r2 #1). */
  brisk: number;
  showBrisk: boolean;
  /** Period tracking switched on (29 Dec: Trends' period bands, period.ts periodOn). */
  showPeriod: boolean;
  /** The eating times (29 Dec): the day's meal rows and their names (daySlotsOf). */
  eats: EatingTimes;
  /** The areas still to set up that day (29 Dec), as bits (SETUP_BITS): the rows it hides (waitingOn). */
  waits: number;
};
/** A day's targets and areas tracked: frozen in the ledger, or the day's plan. Every figure shown for a day reads its
 *  targets here (Today's tiles, Eat's hero), never the plan as it is now. */
export function dayTargets(d: string): DayTargets {
  const row = ledgerTargets(cfg(), d);
  if (row)
    return {
      protein: row[0] ?? 0,
      kcal: row[1] ?? 0,
      carbs: row[2] ?? 0,
      fat: row[3] ?? 0,
      fibre: row[4] ?? 0,
      track: fromBits(row[5] ?? 0),
      byMeal: ledgerMacro(cfg(), d) === true,
      brisk: row[6] ?? 0,
      showBrisk: row[7] === 1,
      showPeriod: row[8] === 1,
      eats: eatsOf(row[9]),
      waits: row[10] ?? 0,
    };
  const c = planOn(d),
    s = c.settings;
  return {
    protein: s.protein,
    // Calorie floors (17 Dec): a target under the floor (an older app, a file, a backup) is kept but not in use.
    kcal: kcalInUse(s.kcal, s.sex),
    carbs: s.carbs,
    fat: s.fat,
    fibre: s.fibre,
    track: s.track,
    byMeal: s.track.food === 'mfp' && s.macroBy === 'meal',
    brisk: s.brisk,
    showBrisk: s.show.brisk !== false,
    showPeriod: s.show.period === true,
    eats: eatsOf(s.eats),
    waits: (Object.entries(SETUP_BIT) as [SetupArea, number][]).reduce(
      (n, [a, bit]) => (waitedOn(a, d, c) ? n | bit : n),
      0,
    ),
  };
}
/** A week's targets and areas: frozen in the ledger (with whether it was good), or the week's plan (the targets are
 *  then worked out by weekStats). */
function weekTargetsOf(d: string): {
  lifts: number | null;
  classes: number | null;
  study: number | null;
  brisk: number | null;
  /** Planned cardio sessions (H4, 30 Dec). */
  cardio: number | null;
  protein: number;
  track: Track;
  /** Study hours a week as set (the week view's share of a day), as distinct from the week's judged target. */
  studyMin: number;
  /** A compacted week: `score` is its weekly score as frozen (null: nothing to score) when it was frozen under the
   *  weekly score (14 Dec); absent for a week frozen before, which is scored again (the owner chose to re-score). */
  frozen: { good: boolean; score?: number | null } | null;
} {
  const row = ledgerWeek(cfg(), d);
  if (row)
    return {
      lifts: row[0] ?? 0,
      classes: row[1] ?? 0,
      study: row[2] ?? 0,
      brisk: row[3] ?? 0,
      protein: row[4] ?? 0,
      track: fromBits(row[5] ?? 0),
      studyMin: row[7] ?? 0,
      cardio: row[8] ?? 0,
      frozen: frozenScore(row[6] ?? 0),
    };
  const s = weekPlan(d).settings;
  return {
    lifts: null,
    classes: null,
    study: null,
    brisk: null,
    cardio: null,
    protein: s.protein,
    track: s.track,
    studyMin: s.studyMin,
    frozen: null,
  };
}
/** A frozen day's mark: whether it was on plan (null: nothing planned) and whether it was before the plan's start. */
function frozenMark(d: string): { p: boolean | null; before: boolean } | null {
  const row = ledgerDay(cfg(), d);
  if (!row) return null;
  const m = row[8] ?? 2;
  return { p: m % 3 === 0 ? false : m % 3 === 1 ? true : null, before: m >= 3 };
}
/** Whether a day's results are frozen in the ledger (compacted, r5a #8). The UI shows such a day read-only, with the
 *  line "Saved as it was", and lists its rows from the record (recordTimeline), as its plan then is no longer kept. */
export const isFrozen = (d: string): boolean => ledgerDay(cfg(), d) !== null;
/** Whether a day is before the plan's start date (Tom, 30 Dec): its days don't count towards the targets, so Today shows
 *  its plan read-only and nothing is ticked, logged or started on it. Moving the start earlier makes them normal. A day
 *  saved as it was is never one: it keeps its own rules (isFrozen). */
export const beforeStart = (d: string): boolean => {
  const s = cfg().settings.start;
  return !!s && d < s && !isFrozen(d);
};
/** Whether a day can't be changed: saved as it was, or before the plan's start. */
export const dayLocked = (d: string): boolean => isFrozen(d) || beforeStart(d);
/** "Your plan starts Mon 4 Jan": what a day before the start says. */
export const startsLine = (): string => `Your plan starts ${fmtD(cfg().settings.start)}`;
/** "Last night" for a tick made the next morning, until midday (wind-down, yoga batch C): yesterday, while it can still
 *  change and its plan had the habit; else null. */
export function lastNightOf(k: string, now: Date = new Date()): string | null {
  if (now.getHours() >= 12) return null;
  const y = addD(today(), -1);
  return !dayLocked(y) && planOn(y).habits.some((h) => h.k === k) ? y : null;
}
/** Which areas were tracked on a date. */
export const trackingOn = (d: string): Track => dayTargets(d).track;
/** Whether a day shows protein and calories (owner, 18 Dec): only with macros. With "Tick meals" the day has
 *  no macros anywhere but recipes: meals are ticked, nothing is weighed against a target. */
export const macrosOnDay = (d: string): boolean => trackingOn(d).food === 'mfp';
/** What Today's figures measure a day against, as it was that day: the areas tracked, the protein target, and the
 *  brisk goal and whether it shows (frozen in the ledger, or the day's plan). */
export function figureTargets(d: string): { track: Track; protein: number; brisk: number; showBrisk: boolean } {
  // All from the ledger on a day saved as it was, so compaction never changes them (I-int r2 #1).
  const t = dayTargets(d);
  return { track: t.track, protein: t.protein, brisk: t.brisk, showBrisk: t.showBrisk };
}
/** The week view's study row for the week of `d`, as it was that week: whether study was tracked (its last day) and a
 *  day's share of the week's hours (frozen in the ledger, or the week's plan). */
export function weekStudy(d: string): { on: boolean; dayShare: number } {
  return {
    on: trackingOn(addD(wkStart(d), 6)).study,
    dayShare: (weekTargetsOf(d).studyMin * 60) / 7,
  };
}

/** When each meal is over, for the day the plan started (set-up audit M6): the main meals' windows (breakfast from
 *  waking), each snack before the next meal. */
const SNACK_END: Record<string, string> = { amsnack: '11:30', snack: '17:30', evesnack: '22:00' };
function goneAtStart(d: string, sl: DaySlot): boolean {
  if (d < SHIFT_FIT_FROM) return false;
  const at = startedTime(cfg(), d);
  if (!at) return false;
  const w = mealWindows(planOn(d).schedule[dow(d)] ?? []),
    end = sl === 'breakfast' || sl === 'lunch' || sl === 'dinner' ? w[sl].e : SNACK_END[sl];
  return !!end && end <= at;
}
/* ----- plan.ts ----- */
/** The first day an exam day proposes no study for its plan (ranked list 2, 17 Dec). Days before it keep the blocks
 *  they had, so no day gone by reads differently: the study stream took this gate away (final walk N2, beta); the
 *  merge put it back for the days before it only (2 Jan), as every date since is after it. */
export const EXAM_DAY_FROM = '2026-12-18';
/**
 * RELEASE DAY: must be the day these changes reach people (review S4). Set to the real release date in a one-line
 * commit just before the merge if it is later than this.
 *
 * The first day the study stream's figures apply (merge, 2 Jan: study gone at the start isn't owed, a subject stopped
 * at its exam isn't owed after it). Days before it keep what they had, so no study ticked, logged or counted then
 * reads differently.
 */
export const STUDY_WALK_FROM = '2027-01-03';
/** Day `d` is an exam's day or one of its quiet days after (EXAM_QUIET_DAYS). */
const examQuiet = (exam: string, d: string): boolean => {
  const n = diffD(d, exam);
  return n >= 0 && n <= EXAM_QUIET_DAYS;
};
/** Which of a day's planned study blocks are left off it on the exam day of their plan or its quiet days, and after
 *  the last exam of a plan that stops there (the block's own plan, else the day's first, as studyview.ts studyItems
 *  reads it), from EXAM_DAY_FROM; null when none can be. One already ticked that day stays, as it was done. */
function examDayFilter(d: string, c: Cfg, rec: Day): ((b: Block) => boolean) | null {
  // Days before EXAM_DAY_FROM keep the study they had, so nothing logged or counted then changes (merge check, 2 Jan).
  if (d < EXAM_DAY_FROM) return null;
  const plans = studyPlansOf(c.settings),
    // The exam day and its quiet days after (ranked list 11, 17 Dec); and after the last exam of a plan that stops at
    // it (set-up audit C13).
    on = new Set(
      plans
        .filter((p) => p.exams.some((e) => examQuiet(e.date, d)) || (!!stopsOn(p) && stopsOn(p) < d))
        .map((p) => p.id),
    ),
    first = plans[0]?.id;
  if (!on.size) return null;
  return (b) => b.kind === 'study' && !rec.t?.[b.id] && on.has((plans.some((p) => p.id === b.p) ? b.p : first) ?? '');
}
/** The study plans paused on day `d` (ranked list 7), by its own plan. */
export const pausedOn = (d: string): string[] => planOn(d).settings.pausedPlans ?? [];
/** A paused plan proposes no study (ranked list 7): its planned blocks are left off the day (the block's own plan,
 *  else the day's first, as studyview.ts reads it). One already ticked that day stays, as it was done. */
function pausedFilter(c: Cfg, rec: Day): ((b: Block) => boolean) | null {
  const paused = c.settings.pausedPlans ?? [];
  if (!paused.length) return null;
  const plans = studyPlansOf(c.settings),
    first = plans[0]?.id ?? '';
  return (b) =>
    b.kind === 'study' && !rec.t?.[b.id] && paused.includes(plans.some((p) => p.id === b.p) ? (b.p ?? '') : first);
}
/** Race plans 6a, C: the day before a goal plan's race has no gym session (upper body included), read with the goal as
 *  the day had it. */
let eveMemo: { c: Cfg; v: number; days: Map<string, boolean> } | null = null;
function raceEve(d: string): boolean {
  const c = cfg(),
    v = getVersion();
  if (eveMemo?.c !== c || eveMemo.v !== v) eveMemo = { c, v, days: new Map() };
  let on = eveMemo.days.get(d);
  if (on === undefined) {
    on = racePhase(exerciseOn(c, d)?.cardio?.goal, d) === 'noLift';
    eveMemo.days.set(d, on);
  }
  return on;
}
/** plan.ts blocksFor, with the day's own plan. */
/** The shift a day's plan gives it: its work hours, else the weekly plan's own "Work" block (before Phase L3). */
function shiftOn(d: string): Shift | null {
  const c = planOn(d),
    work = readWork(c.settings.work);
  if (work) return workOn(work, d).shift;
  const b = (c.schedule[dow(d)] ?? []).find(isWorkBlock);
  return b ? cleanShift(b) : null;
}
/** The first day nothing timed is planned inside work (set-up audit W5, 1 Jan). Days before it keep the times they
 *  had, so no day gone by reads differently. */
export const SHIFT_FIT_FROM = '2027-01-01';
/** What work keeps day `d` busy (its shift and last night's, shiftfit.ts), and its waking and bedtime as the week has
 *  them; null on a day with no work, or before SHIFT_FIT_FROM. */
export function workFitOn(d: string): { busy: Busy[]; day: { wake: number | null; bed: number | null } } | null {
  if (d < SHIFT_FIT_FROM) return null;
  const busy = workBusy(shiftOn(d), shiftOn(addD(d, -1)));
  if (!busy.length) return null;
  const own = planOn(d).schedule[dow(d)] ?? [],
    at = (f: (b: Block) => boolean): number | null => {
      const t = own.find((b) => f(b) && !!b.s)?.s;
      return t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : null;
    },
    wake = at(isWakeNote);
  let bed = at(isBedNote);
  if (bed != null && bed <= (wake ?? 12 * 60)) bed += 1440;
  return { busy, day: { wake, bed } };
}
/** A day's timed gym and study blocks clear of work (set-up audit W5): each moved to the nearest free time that day,
 *  or left off with no room. A time the person set for the day (Plan week), and one already done, stay as they are. */
function clearOfShift(d: string, base: Block[], rec: Day): Block[] {
  const fit = workFitOn(d);
  if (!fit) return base;
  const taken: Busy[] = [],
    out: Block[] = [];
  for (const b of base) {
    const timed = (b.kind === 'gym' || b.kind === 'study') && !!b.s,
      own = !!rec.at?.[b.id],
      done = b.kind === 'gym' ? !!rec.gym?.done : !!rec.t?.[b.id];
    if (!timed || own || done) {
      out.push(b);
      continue;
    }
    const len = b.e ? (mins(b.s, b.e) > 0 ? mins(b.s, b.e) : mins(b.s, b.e) + 1440) : b.m || 60,
      f = clearOfWork(b.s, len, fit.busy, fit.day, taken);
    if (f.k === 'off') continue;
    const x = f.k === 'moved' ? { ...b, s: f.s, e: b.e ? f.e : b.e } : b,
      s0 = Number(x.s.slice(0, 2)) * 60 + Number(x.s.slice(3, 5));
    taken.push({ s: s0, e: s0 + len });
    out.push(x);
  }
  return out.sort((a, b) => (a.s || '').localeCompare(b.s || ''));
}
/** M6: a day's blocks with the week's own wake and bed put back where a shift left them off, for what reads only their
 *  times (the Planner's frame, where meals sit), so they read as the week has it. */
export function withOwnSleep(d: string, base: readonly Block[]): Block[] {
  const own = planOn(d).schedule[dow(d)] ?? [];
  return [...base, ...own.filter((b) => (isWakeNote(b) || isBedNote(b)) && !base.some((x) => x.id === b.id))];
}
/** The first week from a mid-week start (first-week fix, 31 Dec; firstweek.ts): its gym days for the plan in effect on
 *  `d`, or null when `d` is in no such week. Worked out once per day while nothing changes (blocksFor asks often). */
export function firstWeekOn(d: string): FirstWeekGym | null {
  const c = cfg(),
    v = getVersion();
  if (fwMemo?.c !== c || fwMemo.v !== v) fwMemo = { c, v, days: new Map() };
  let got = fwMemo.days.get(d);
  if (got === undefined) {
    const p = planOn(d),
      start = cfg().settings.start,
      // A programme changed during the first week (review S1): the usual weeks, the old one's before the change and the
      // new one's from it (the inputs placing a first week, such as the days you could lift, aren't dated).
      same = !start || sameSplit(exerciseOf(cfg()).plan?.split, exerciseOf(planOn(start)).plan?.split);
    got = same ? firstWeekGym(p, exerciseOf(p).plan, d) : null;
    fwMemo.days.set(d, got);
  }
  return got;
}
let fwMemo: { c: Cfg; v: number; days: Map<string, FirstWeekGym | null> } | null = null;
// The legs readers' first-week count is kept the same way, until the next change (re-check nit).
keepWeekFromBy(getVersion);
const FULL_DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const dayWords = (ds: readonly number[]): string => {
  const w = ds.map((x) => FULL_DAY[x] ?? '');
  return w.length > 1 ? `${w.slice(0, -1).join(', ')} and ${w.at(-1)}` : (w[0] ?? '');
};
/** Why the first week from a mid-week start has fewer workouts than a usual week, or none (persona round 2, item 2),
 *  in one line for Your first week, Exercise and Plan week: "No weights this first week: Friday and Sunday are next
 *  to your long run on Saturday." Null in any other week, or with as many as usual. */
export function firstWeekLine(d: string): string | null {
  const start = cfg().settings.start;
  if (!start || wkStart(d) !== wkStart(start)) return null;
  const fw = firstWeekOn(start);
  if (!fw || fw.days.length >= fw.usual) return null;
  const k = fw.days.length,
    head = k ? `${k} ${k === 1 ? 'workout' : 'workouts'} this first week` : 'No weights this first week',
    lim = fw.why.limit,
    gone = fw.why.startGone ? `${FULL_DAY[dow(start)]}’s workout time had gone` : '',
    key = fw.why.nextTo[0]?.key,
    near = key ? fw.why.nextTo.filter((x) => x.key === key).map((x) => x.day) : [],
    left = fw.why.left,
    // The reason there are no more (re-check of M2): the one that stopped the next workout, never a guess.
    why =
      lim.k === 'carry'
        ? `${k ? 'another' : 'a'} workout would move next week’s legs ${lim.key ? `next to your ${lim.key.name} on ${FULL_DAY[lim.key.day]}` : 'onto days in a row'}`
        : lim.k === 'row'
          ? `${k ? 'another' : 'a'} workout would mean more days in a row than your usual week has`
          : lim.k === 'left'
            ? left.length
              ? `only ${dayWords(left)} ${left.length === 1 ? 'is' : 'are'} left this week`
              : ''
            : key
              ? `${dayWords(near)} ${near.length === 1 ? 'is' : 'are'} next to your ${key.name} on ${FULL_DAY[key.day]}`
              : 'the days left keep a rest day between workouts',
    parts = [gone, why].filter(Boolean);
  // Set-up audit W1 (1 Jan): no lifting day left from the start (a Sunday start with Monday, Wednesday and Friday) is
  // expected, and there's no reason to give: no line, never "No weights this first week: .".
  if (!parts.length) return null;
  return `${head}: ${parts.join(', and ')}.`;
}
/** A day's weekly blocks with its gym block as the plan's start has it (first-week fix, 31 Dec): none on a day before
 *  the start; in the first week from a mid-week start, the first week's (firstWeekOn); else the week's own. */
function gymTemplate(d: string, day: readonly Block[]): Block[] {
  // "My days off" (set-up audit C19): the week's workouts on that week's days off.
  if (exerciseOf(planOn(d)).plan?.split?.daysOff) {
    const rest = day.filter((b) => b.kind !== 'gym'),
      gym = beforeStart(d) ? null : daysOffGym(d);
    return gym ? [...rest, gym] : rest;
  }
  const fw = beforeStart(d) ? null : firstWeekOn(d);
  // The day set-up was run again after the start (review S3): a workout whose time had gone then isn't planned.
  if (!beforeStart(d) && !fw)
    return day.filter(
      (b) => b.kind !== 'gym' || openOnStart(cfg(), d, b.s, b.s && b.e ? mins(b.s, b.e) || 60 : b.m || 60),
    );
  const rest = day.filter((b) => b.kind !== 'gym'),
    gym = fw?.days.find((x) => x.date === d)?.block;
  return gym ? [...rest, gym] : rest;
}
/** "My days off" (set-up audit C19): the workout on day `d`, or null. Each week's usual workouts, in session order
 *  (Monday first), go on that week's days off (no shift that day), spread out when there are more days off than
 *  workouts; with fewer, the later workouts have no day that week. Days before the plan's start take none. */
let offMemo: { c: Cfg; v: number; weeks: Map<string, Map<string, Block>> } | null = null;
function daysOffGym(d: string): Block | null {
  const c = cfg(),
    v = getVersion();
  if (offMemo?.c !== c || offMemo.v !== v) offMemo = { c, v, weeks: new Map() };
  const ws = wkStart(d);
  let week = offMemo.weeks.get(ws);
  if (!week) {
    week = new Map();
    // In parts (rotaweek.ts daysOffPlaced; re-check of R3): a change to the hours or the workouts mid-week never moves
    // a workout on a day before it, and the week is the same whichever day is read first.
    for (const x of daysOffPlaced(c, ws, undefined, beforeStart)) {
      const sch = planOn(x.asOf).schedule,
        b = [1, 2, 3, 4, 5, 6, 0].flatMap((w) => (sch[w] ?? []).filter((y) => y.kind === 'gym'))[x.i];
      if (b) week.set(x.date, b);
    }
    offMemo.weeks.set(ws, week);
  }
  return week.get(d) ?? null;
}
/** The week from Monday `ws`'s days off, for "My days off": no shift that day and not before the plan's start. */
export const daysOffIn = (ws: string): string[] =>
  [0, 1, 2, 3, 4, 5, 6].map((i) => addD(ws, i)).filter((x) => !beforeStart(x) && !shiftOn(x));
/** The time day `d`'s workout was asked for, before work moved it (review R3: Your first week says so), or ''. */
export const gymAskedOn = (d: string): string =>
  gymTemplate(d, planOn(d).schedule[dow(d)] ?? []).find((b) => b.kind === 'gym')?.s ?? '';
/** Whether a day has a gym block in its plan, as gymTemplate gives it. */
const gymInPlan = (d: string): boolean =>
  gymTemplate(d, planOn(d).schedule[dow(d)] ?? []).some((b) => b.kind === 'gym');
export function blocksFor(d: string): { base: Block[]; extra: Extra[]; skip: Record<string, { to: string }> } {
  const rec = readDay(d),
    c = planOn(d),
    t = c.settings.track,
    // Phase L3: with work hours stored, the day's work comes from them (that day's hours, as the plan had them then),
    // in place of the weekly plan's own "Work" blocks.
    work = readWork(c.settings.work),
    // Set-up audit W10 (1 Jan): on the day the plan started, study whose time had gone then isn't planned either, as
    // a workout isn't (gymTemplate), unless it was ticked.
    template = gymTemplate(d, c.schedule[dow(d)] ?? []).filter(
      (b) =>
        b.kind !== 'study' ||
        !!rec.t?.[b.id] ||
        // Final walk N1: set-up's study that found no room that day when it was placed (marked then, review of
        // 0f6f5f80) isn't planned, unless it was ticked.
        (openOnStart(cfg(), d, b.s, blockMinutes(b) || 60) && !(b.noRoom && !b.s)),
    ),
    at = rec.at,
    exam = examDayFilter(d, c, rec),
    off = pausedFilter(c, rec),
    // The day before the race: its gym session is left off, unless it was done.
    eve = raceEve(d) && !rec.gym?.done;
  const day = work ? [...template.filter((b) => !isWorkBlock(b)), ...workBlocks(work, d)] : template;
  // M6: no "Go to bed" mid-shift, and no "Wake up" while still at work from last night's shift.
  const base = sleepOffShift(day, shiftOn(d), shiftOn(addD(d, -1)))
    .filter((b) => !hiddenKind(b.kind, t) && !exam?.(b) && !off?.(b) && !(eve && b.kind === 'gym'))
    // Phase L3: planned at another time on this day only (Plan week).
    .map((b) => (at?.[b.id] ? { ...b, s: at[b.id]?.s ?? b.s, e: at[b.id]?.e ?? b.e } : b))
    .sort((a, b) => (a.s || '').localeCompare(b.s || ''));
  const fitted = clearOfShift(d, base, rec);
  // Study added to the day for a paused plan isn't proposed either (review), unless it was done.
  const paused = c.settings.pausedPlans ?? [],
    ids = studyPlansOf(c.settings).map((p) => p.id),
    offExtra = (x: Extra): boolean =>
      !!paused.length &&
      x.kind === 'study' &&
      !x.done &&
      paused.includes(x.p && ids.includes(x.p) ? x.p : (ids[0] ?? ''));
  return {
    base: fitted,
    extra: (rec.extra ?? []).filter((x) => !hiddenKind(x.kind, t) && !offExtra(x)),
    skip: rec.skip ?? {},
  };
}
/** The study minutes planned on a day (its study blocks not skipped, and study added to it), for Today's study figure.
 *  A day frozen in the ledger reads the minutes it had then (I-int r3 #1), as its plan is no longer kept. */
export function studyPlanned(d: string): number {
  const row = ledgerDay(cfg(), d);
  if (row) return row[10] ?? 0;
  const b = blocksFor(d);
  return (
    b.base.filter((x) => x.kind === 'study' && !b.skip[x.id]).reduce((n, x) => n + blockMinutes(x), 0) +
    b.extra.filter((x) => x.kind === 'study').reduce((n, x) => n + (x.mins || mins(x.s, x.e)), 0)
  );
}
/** A daily habit's name as a day had it: from the day's plan, or kept in the ledger once the day is frozen (I-int r3).
 *  Null for a habit the day's plan doesn't have. */
export function habitLabel(d: string, k: string): string | null {
  if (isFrozen(d)) return ledgerHabitName(cfg(), d, k);
  const h = planOn(d).habits.find((x) => x.k === k);
  return h ? h.label : null;
}
/** habits.ts anyHabit, with the habits of the day's plan: frozen in the ledger once its plan is no longer kept (I-int
 *  r3: a day with only a habit done counts as active on Progress, back into the days compacted). */
export function anyHabit(rec: Day, d: string): boolean {
  const row = ledgerDay(cfg(), d);
  if (row) return row[11] === 1;
  return planOn(d).habits.some((h) => (h.t ? (rec.habn?.[h.k] ?? 0) > 0 : !!rec.hab?.[h.k]));
}
/** The first day the set-up is dated (follow-ups, 14 Dec). A plan's history holds no set-up before it, so earlier days
 *  keep the rules they had then: every row counted, and an area still to set up hidden only from today on. Without
 *  this, a plan with an area waiting when this version arrives would lose those rows from days gone by (review M1). */
export const SETUP_DATED_FROM = '2026-12-16';
/** Whether a day counts an area as still to set up (follow-ups, 14 Dec): read from the day's own plan (the set-up is
 *  dated), so a day keeps its figure once the area is set up, and the days it was set up keep theirs if it is switched
 *  on again. Never before SETUP_DATED_FROM. */
const waitedOn = (area: SetupArea, d: string, c: Cfg): boolean => d >= SETUP_DATED_FROM && needsSetup(area, c);
/** The areas still to set up as the ledger keeps them (dayTargets' `waits`): every area has its bit. */
const SETUP_BIT: Record<SetupArea, number> = { exercise: 1, study: 2, diet: 4, planner: 8 };
/** Whether a day hides an area's made-up rows (a workout, study, meals, waking, work and bedtime): the days it waited
 *  (waitedOn; frozen in the ledger once the day is compacted, 29 Dec), whose rows aren't counted either, and from today
 *  on while it is still to set up. */
export const waitingOn = (area: SetupArea, d: string): boolean =>
  (dayTargets(d).waits & SETUP_BIT[area]) !== 0 || (d >= today() && needsSetup(area));
/** plan.ts dayCounts, with the day's own plan. The rows of an area still to set up that day aren't counted, as they
 *  aren't shown (waitedOn). */
export function dayCounts(d: string): DayCounts {
  const row = ledgerDay(cfg(), d);
  if (row) {
    const n = (i: number): number => row[i] ?? 0,
      sched = { done: n(0), total: n(1) },
      train = { done: n(2), total: n(3) },
      meals = { done: n(4), total: n(5) },
      habits = { done: n(6), total: n(7) };
    return {
      sched,
      train,
      meals,
      habits,
      done: sched.done + meals.done + habits.done,
      total: sched.total + meals.total + habits.total,
      // Macros logged meal by meal that day, as frozen (18 Dec), for how the day's food reads.
      ...(dayTargets(d).byMeal && !readDay(d).mfp ? { byMeal: true } : {}),
    };
  }
  const rec = readDay(d),
    b = blocksFor(d),
    c = planOn(d),
    s = c.settings,
    sh = s.show,
    tr = s.track,
    wait = (a: SetupArea): boolean => waitedOn(a, d, c);
  const sched = { done: 0, total: 0 },
    train = { done: 0, total: 0 },
    meals = { done: 0, total: 0 },
    habits = { done: 0, total: 0 };
  if (!rec.off) {
    // A Busy week's workout left over once its targets are met is optional (M4): not counted unless done.
    const spare = spareGym(d);
    for (const x of b.base) {
      if (b.skip[x.id]) continue;
      if ((x.kind === 'gym' && wait('exercise')) || (x.kind === 'study' && wait('study'))) continue;
      if (x.kind === 'gym' && spare) continue;
      if (x.kind === 'gym') {
        sched.total++;
        train.total++;
        if (gymSettled(rec.gym)) {
          sched.done++;
          train.done++;
        }
      } else if (isTask(x.kind)) {
        sched.total++;
        if (rec.t?.[x.id]) sched.done++;
      } else if (x.kind === 'optional' && rec.t?.[x.id]) {
        sched.total++;
        sched.done++;
      }
    }
    for (const x of b.extra) {
      if (x.kind === 'optional') {
        if (x.done) {
          sched.total++;
          sched.done++;
        }
        continue;
      }
      if (isReminder(x.kind)) continue;
      // A workout moved here, or kept here as a one-off, is the day's workout: settled as the weekly block is, by the
      // day's gym log (finishing it on Train, or "Not training today"), never by a tick of its own.
      if (x.kind === 'gym') {
        if (spare) continue;
        sched.total++;
        train.total++;
        if (gymSettled(rec.gym)) {
          sched.done++;
          train.done++;
        }
        continue;
      }
      sched.total++;
      if (x.done) sched.done++;
    }
    // Phase L3: cardio sessions are ticks (the owner's rule), so they count as the day's other ticks do: each one
    // planned, and one done that wasn't planned once it is done (as "nice to do"). They are exercise, so they count
    // under Exercise, as the workout does (fine-comb audit 30 Dec, H4: a run sat in the ring's Plan part).
    if (tr.train) {
      const planned = cardioSessionsOn(d, c);
      for (const x of planned) {
        sched.total++;
        train.total++;
        if (rec.cardio?.some((l) => l.id === x.id)) {
          sched.done++;
          train.done++;
        }
      }
      for (const l of rec.cardio ?? [])
        if (!planned.some((x) => x.id === l.id)) {
          sched.total++;
          sched.done++;
          train.total++;
          train.done++;
        }
    }
    for (const h of tr.habits ? c.habits : []) {
      if (sh[h.k] === false) continue;
      // Habits (15 Dec): one not due that day (a chosen-days habit off its days, a times-a-week one) only adds when
      // done, as optional rows do; it never counts against the day. A habit with no `when` counts as it always did.
      const ok = habitDone(h, rec);
      if (!habitOwed(h, d) && !ok) continue;
      habits.total++;
      if (ok) habits.done++;
    }
    // From 14 Dec brisk minutes are weekly activity minutes, not one of the day's habits (activity.ts).
    if (tr.habits && sh.brisk !== false && briskDaily(d)) {
      habits.total++;
      if (rec.brisk) habits.done++;
    }
    if (tr.weight && sh.weigh !== false && s.weighDays.includes(dow(d))) {
      habits.total++;
      if (rec.w) habits.done++;
    }
  }
  // Tracking macros meal by meal (18 Dec) counts the meals, as ticking them does.
  const byMeal = tr.food === 'mfp' && macroBy(d) === 'meal';
  if (tr.food === 'mfp' && !byMeal) {
    const inn = totalsIn(rec.mfp);
    if (!rec.off || inn) meals.total++;
    if (inn) meals.done++;
  } else if ((tr.food === 'meals' || byMeal) && !wait('diet'))
    // The day's eating times' meals (dated, 22 Dec), and any other meal logged that day.
    for (const sl of daySlotsOf(d, s.eats)) {
      // The day the plan started (set-up audit M6): a meal whose time had gone by then isn't counted, unless ticked.
      if (goneAtStart(d, sl) && !rec.meals?.[sl]?.done) continue;
      if (!rec.off) meals.total++;
      if (rec.meals?.[sl]?.done) {
        meals.done++;
        if (rec.off) meals.total++;
      }
    }
  return {
    sched,
    train,
    meals,
    habits,
    done: sched.done + meals.done + habits.done,
    total: sched.total + meals.total + habits.total,
    ...(byMeal ? { byMeal: true } : {}),
  };
}
/** A day's meal rows (eating times, 22 Dec): its eating times' slots, from that day's plan (`eats`; frozen in the
 *  ledger once the day is compacted, 29 Dec), in the day's order, and any other slot logged that day (a snack logged
 *  before switching down still shows and counts). */
export function daySlotsOf(d: string, eats: unknown = dayTargets(d).eats): DaySlot[] {
  const want = slotsFor(eatsOf(eats)),
    m = readDay(d).meals;
  return ALL_SLOTS.filter((sl) => want.includes(sl) || !!m?.[sl]?.done);
}
/** plan.ts onPlan (frozen in the ledger for a compacted day). */
export function onPlan(d: string): boolean | null {
  const f = frozenMark(d);
  if (f) return f.p;
  if (readDay(d).off) return true;
  const c = dayCounts(d);
  return c.total ? c.done / c.total >= 0.8 : null;
}
/** plan.ts weekOnPlan. */
export function weekOnPlan(
  d: string,
  now = d,
): { on: number; of: number; days: { d: string; f: number; state: WeekDayState }[] } {
  const start = cfg().settings.start || '';
  let on = 0,
    of = 0;
  const days = Array.from({ length: 7 }, (_, i) => {
    const x = addD(wkStart(d), i),
      c = dayCounts(x),
      f = readDay(x).off ? 1 : c.total ? c.done / c.total : 0,
      before = frozenMark(x)?.before ?? (!!start && x < start);
    let state: WeekDayState;
    if (x > now) state = 'future';
    else if (before) state = 'before';
    else {
      const p = onPlan(x);
      if (x === now) state = p ? 'on' : 'today';
      else state = p ? 'on' : 'missed';
      if (p !== null && (x < now || p)) of++;
      if (p) on++;
    }
    return { d: x, f: Math.min(1, f), state };
  });
  return { on, of, days };
}
/**
 * The ledger's "good" cell (a week row's 7th). Before 14 Dec it held 1 or 0 by days on plan. Since, it holds 100 plus
 * the weekly score as a whole percentage (100 to 200), or 99 for a week with nothing to score: every value an older app
 * reads as "not good", and the row keeps its length, so older apps still read the rest (validate.ts rows()).
 */
function frozenScore(v: number): { good: boolean; score?: number | null } {
  if (v === 99) return { good: false, score: null };
  if (Number.isInteger(v) && v >= 100 && v <= 200)
    return { good: (v - 100) / 100 >= GOOD_WEEK, score: (v - 100) / 100 };
  return { good: v === 1 };
}
/** What the ledger keeps for a week's score (see frozenScore). */
export const scoreCell = (pct: number | null): number => (pct === null ? 99 : 100 + Math.round(pct * 100));
/** A good week: its score (the average of each weekly target's share done) at or above this (the owner, 14 Dec). */
export const GOOD_WEEK = 0.75;
/** A score as a whole percentage: "78%". */
export const pctText = (v: number): string => `${Math.round(v * 100)}%`;
export interface WeekScore {
  /** 0 to 1: the average of each target's share done, each capped at 1. */
  pct: number;
  good: boolean;
  /** The targets it averages (weekTargets'), in their order. */
  parts: Target[];
}
/**
 * The week's score (the owner, 14 Dec), in place of days on plan: the average of each target the week had (workouts,
 * classes, planned cardio, study, protein days, brisk minutes; each as it was that week), each counted up to 100%, so
 * doing more of one never makes up for another. Meals count only through the protein target, and unticked habits or
 * schedule rows don't pull it down. Days up to `now` count. Null when nothing in the week had a target. Past weeks are
 * scored the same way, compacted ones included (their targets are kept in the ledger; their logs never go).
 */
export function weekScore(d: string, now: string = today()): WeekScore | null {
  const ws = wkStart(d);
  // Nothing to count for a week still to come, or one over before the plan (or the first day logged) began.
  if (ws > now || addD(ws, 6) < firstDay()) return null;
  const parts = firstWeek(ws, weekTargets(d, now)).filter((x) => x.of > 0),
    fr = weekTargetsOf(d).frozen;
  // A week compacted under the weekly score keeps its score as it was then (a later tick never re-judges it), once
  // it is counted whole (part of a week is counted from its logs, for the day it became good).
  if (fr && fr.score !== undefined && now >= addD(ws, 6))
    return fr.score === null ? null : { pct: fr.score, good: fr.score >= GOOD_WEEK, parts };
  if (!parts.length) return null;
  // Whole percentages, so what is shown, what is kept in the ledger and whether it is good always agree (75% is good).
  const pct = Math.round((parts.reduce((a, x) => a + Math.min(1, x.done / x.of), 0) / parts.length) * 100) / 100;
  return { pct, good: pct >= GOOD_WEEK, parts };
}
/**
 * The first week's targets for the days from the plan's first day only (score review #1: a plan starting on a
 * Thursday is scored on Thursday to Sunday, so a perfect start is a good week). The week's pages show the same figures
 * (G3a, 31 Dec: firstWeekStats, firstWeekTargets); the targets kept for the past stay the week's.
 */
function firstWeek(ws: string, parts: Target[]): Target[] {
  return parts.map((x) => ({ ...x, of: firstWeekOf(ws, x.k, x.of, x.unit) }));
}
/** One of a week's targets (`k`, `of`) as the score counts it (firstWeek): in the week the plan begins mid-week, for
 *  the days from its first day; in any other week, as it is. */
export function firstWeekOf(ws: string, k: string, of: number, unit: Target['unit'] = 'n'): number {
  const first = firstDay();
  if (first <= ws || of <= 0) return of;
  const days = Array.from({ length: 7 }, (_, i) => addD(ws, i)).filter((x) => x >= first);
  if (k === 'protein') return Math.min(of, days.filter((x) => !readDay(x).off).length);
  // The cardio sessions planned from the first day (H4, 30 Dec), not a share of the week's; so are the workouts (G3a,
  // 31 Dec): the gym days planned from it, none when none are left that week (weekStats counts them so, Busy and all).
  if (k === 'cardio') return Math.min(of, cardioWeekCount(ws, undefined, first).of);
  if (k === 'lifts') return Math.min(of, availIn(ws, first));
  if (unit === 'min') return firstWeekMins(ws, of);
  return Math.max(1, Math.round((of * days.length) / 7));
}
/** A week's targets against what was done, as its pages show them (M1, 31 Dec): the first week's as the score counts
 *  them (firstWeek), so Week review's lines add up to its score. */
export const firstWeekTargets = (d: string, upTo?: string): Target[] =>
  firstWeek(wkStart(d), weekTargets(d, upTo)).filter((x) => x.of > 0);
/** weekStats with its targets as the week's pages show them (M1, 31 Dec): in the week the plan begins mid-week, the
 *  share the score counts (firstWeekOf), so Exercise, You, Plan week and Week review say one set of figures. Cardio
 *  done stays up to its target, as weekStats has it. */
export function firstWeekStats(st: WeekStats): WeekStats {
  const of = (k: string, n: number): number => firstWeekOf(st.ws, k, n),
    cardioTarget = of('cardio', st.cardioTarget);
  return {
    ...st,
    liftTarget: of('lifts', st.liftTarget),
    classTarget: of('class', st.classTarget),
    cardioTarget,
    cardio: Math.min(st.cardio, cardioTarget),
    studyTarget: firstWeekOf(st.ws, 'study', Math.round(st.studyTarget * 60), 'min') / 60,
    briskTarget: of('brisk', st.briskTarget),
  };
}
/** A week's minutes target (`m`) as the score counts it (firstWeek): the share of it for the days from the plan's first
 *  day, in the week the plan begins mid-week; the whole of it in any other week. Study's pace uses it too (O7). */
export function firstWeekMins(ws: string, m: number): number {
  const first = firstDay();
  if (first <= ws) return m;
  // The start day counts only for the study whose time hadn't gone when the plan started (final walk W10).
  const days = Array.from({ length: 7 }, (_, i) => addD(ws, i)).filter((x) => x >= first).length,
    share = (days - studyGoneAtStart(first)) / 7;
  return share > 0 ? Math.max(5, Math.round((m * share) / 5) * 5) : 0;
}
/**
 * On the plan's first day, started part way through it (settings.startedAt, first-week fix 31 Dec), the share (0 to
 * 1) of that day's study whose time had gone by then (final walk W10: Tom's 19:30 block at a 21:15 start). blocksFor
 * leaves that study off the day, so it isn't owed: not in the day's target, the week's, or the pace. A block ticked
 * anyway counts as not gone. `plan`: one plan's study only (a block with no plan is the first plan's). 0 on any other
 * day, or with no study planned that day.
 */
export function studyGoneAtStart(d: string, plan?: string): number {
  if (d < STUDY_WALK_FROM || d !== firstDay() || !startedTime(cfg(), d)) return 0;
  const c = planOn(d),
    rec = readDay(d),
    plans = studyPlansOf(c.settings),
    one = plans[0]?.id ?? '';
  let all = 0,
    gone = 0;
  for (const b of c.schedule[dow(d)] ?? []) {
    if (b.kind !== 'study' || (plan && (plans.some((p) => p.id === b.p) ? b.p : one) !== plan)) continue;
    const m = blockMinutes(b) || 60;
    all += m;
    if (!rec.t?.[b.id] && !openOnStart(cfg(), d, b.s, m)) gone += m;
  }
  return all ? gone / all : 0;
}
/** plan.ts sessionMinutes, now for a date: the average gym block in the plan in effect that week. */
export function sessionMinutes(d: string = today()): number {
  const ms = Object.values(weekPlan(d).schedule)
    .flat()
    .filter((b) => b.kind === 'gym')
    .map(blockMinutes)
    .filter((m) => m > 0);
  return ms.length ? Math.round(ms.reduce((a, b) => a + b, 0) / ms.length) : 60;
}
/** plan.ts liftPlan, with the week's workouts-a-week target. `busy` asks what it would be with the week planned as
 *  busy (or not), as plan.ts's does. */
export function liftPlan(
  d: string,
  avail: number,
  eased = taperWeek(d),
  busy = busyWeek(d),
): { lifts: number; freed: number } {
  const base = Math.min(weekPlan(d).settings.lifts, avail);
  // Race plans 6a, D2: a goal plan's week made lighter to step 2 or more has one gym session (the floor), as the goal
  // was on the day.
  if (base > 1 && lighterStep(exerciseOn(cfg(), d)?.cardio?.goal, d) >= 2) return { lifts: 1, freed: 0 };
  // A busy week also drops one (not a second one in an exam week), but its time isn't moved to study.
  if (!(eased || busy) || base <= 1) return { lifts: base, freed: 0 };
  return { lifts: base - 1, freed: eased ? sessionMinutes(d) : 0 };
}
/**
 * A session left over once the week's targets are met (fine-comb audit 30 Dec, M4; its review: any week whose target
 * was lowered, Busy, eased for an exam or a goal plan's lighter week): when the week's workouts and classes are done on
 * its other days, a day's workout not yet settled is optional, as "nice to do" rows are: it never counts against the
 * day, Today says so, and the hero doesn't push it. Done anyway, it counts as done. Only a day with a workout block,
 * and only a week with a workout or class target.
 */
export function spareGym(d: string): boolean {
  if (gymSettled(readDay(d).gym)) return false;
  const b = blocksFor(d);
  if (!b.base.some((x) => x.kind === 'gym' && !b.skip[x.id]) && !b.extra.some((x) => x.kind === 'gym')) return false;
  const days = Array.from({ length: 7 }, (_, i) => addD(wkStart(d), i)).filter((x) => x !== d),
    lifts = days.filter(liftDone).length,
    classes = days.filter((x) => {
      const g = readDay(x).gym;
      return !!g?.done && g.choice === CLASS_ID;
    }).length;
  // Nothing done on the other days can't meet a target: no need to work the week's targets out (compaction asks
  // every day).
  if (!lifts && !classes) return false;
  // The week's targets as its pages show them (a first week from a mid-week start: its share of the classes too).
  const st = firstWeekStats(weekStats(d));
  return st.liftTarget + st.classTarget > 0 && lifts >= st.liftTarget && classes >= st.classTarget;
}
/** The gym days a week has: each day's own plan, days off left out; from `from` on (a plan's first week, firstWeekOf). */
function availIn(ws: string, from = ''): number {
  let n = 0,
    open = 0;
  for (let i = 0; i < 7; i++) {
    const x = addD(ws, i);
    if (x < from || readDay(x).off || raceEve(x)) continue;
    open++;
    if (gymInPlan(x)) n++;
  }
  return gymDaysOf(ws, n, open);
}
/** The first week (readiness, 23 Dec) in which a plan with no gym block on its schedule (Exercise without Your week)
 *  takes its workouts a week from the plan: every day open to a session counts as a gym day; and in which a new plan's
 *  first week leaves out the days before it was made (weekPlan). Weeks before keep the figures they were counted
 *  with, so no week gone by reads differently. It must be the Monday of the week these changes
 *  are released: a week already gone by when they reach people would be counted again. */
export const GYM_PLAN_FROM = '2026-12-21';
/** A week's gym days: the days with a gym block, or from GYM_PLAN_FROM, with none on any day, the days open. */
function gymDaysOf(ws: string, blocks: number, open: number): number {
  if (blocks || ws < GYM_PLAN_FROM) return blocks;
  const none = Array.from({ length: 7 }, (_, i) => addD(ws, i)).every(
    (x) => !(planOn(x).schedule[dow(x)] ?? []).some((b) => b.kind === 'gym'),
  );
  return none ? open : 0;
}
/** The first week whose study gets nothing from a week eased for an exam (ranked list 1, 17 Dec; final walk W6: none
 *  now). Weeks before it add the freed gym time to study as they always did, so no week gone by recounts (put back by
 *  the merge, 2 Jan, for those weeks only). */
export const FREED_STUDY_UNTIL = '2026-12-21';
/** Whether an eased week adds its freed gym time to study: only a week before FREED_STUDY_UNTIL. */
export const freedToStudy = (d: string): boolean => wkStart(d) < FREED_STUDY_UNTIL;
/** plan.ts freedGym: the minutes of the gym session a week eased for an exam drops. */
export function freedGym(d: string): number {
  if (!taperWeek(d)) return 0;
  return liftPlan(d, availIn(wkStart(d)), true).freed;
}
/** plan.ts freedStudy: the freed time added to study, in weeks before FREED_STUDY_UNTIL only. */
export const freedStudy = (d: string): number => (freedToStudy(d) ? freedGym(d) : 0);
/**
 * The study plans added during the week of `d` (not in the plans of its Monday, in those of its Sunday), each with its
 * target that week: only the days from the day it was added count (a weekly plan: a seventh of its weekly minutes for
 * each of those days, a daily plan: its minutes on each), days off left out, half in a busy week, to the nearest 5
 * minutes. The plans there all week keep their own full weekly target (studyplans.ts planWeekTargets).
 */
export function addedStudy(d: string, busy = busyWeek(d)): Record<string, number> {
  const ws = wkStart(d),
    ids = (x: string): Set<string> => new Set(studyPlansOf(planOn(x).settings).map((p) => p.id)),
    monday = ids(ws),
    out: Record<string, number> = {};
  for (const p of studyPlansOf(planOn(addD(ws, 6)).settings)) {
    if (monday.has(p.id)) continue;
    let m = 0,
      on = false;
    for (let i = 1; i < 7; i++) {
      const x = addD(ws, i);
      on ||= ids(x).has(p.id);
      if (on && !readDay(x).off && !pausedOn(x).includes(p.id))
        m += p.target === 'daily' ? dailyMins(p, dow(x)) : weeklyMins(p) / 7;
    }
    out[p.id] = Math.round(((busy ? 0.5 : 1) * m) / 5) * 5;
  }
  return out;
}
/** The day a plan that stops at its exam ("Stop at the exam", set-up audit C13) stops: its last exam; '' for a plan
 *  that keeps going. From that day its study is neither proposed (examDayFilter) nor owed (final walk N7). */
export const stopsOn = (p: StudyPlan): string =>
  p.untilExam
    ? (p.exams
        .map((e) => e.date)
        .sort()
        .at(-1) ?? '')
    : '';
/** A plan's minutes on a day of the week (0 Sunday), as the week is shared: a daily plan's own, a weekly plan's share
 *  on the days it is placed on (placedMins), else a seventh of its week. */
const dayShareOf = (p: StudyPlan, w: number): number =>
  p.target === 'daily' ? dailyMins(p, w) : p.on?.length ? placedMins(p, w) : weeklyMins(p) / 7;
/**
 * The plans that stop at an exam on or before the last day of the week of `d` (final walk N7: after the exam the Study
 * tab still asked for 10 h), each with what it is still owed that week: its minutes on the days before the exam
 * (days off and paused days left out, half in a busy week), to the nearest 5 minutes; none in a week after it.
 * weekStats owes these in place of the plan's whole week, as it does for a plan added mid-week (addedStudy).
 */
export function stoppedStudy(
  d: string,
  busy = busyWeek(d),
  added: Record<string, number> = addedStudy(d, busy),
): Record<string, number> {
  const ws = wkStart(d),
    sun = addD(ws, 6),
    out: Record<string, number> = {};
  // A week wholly before STUDY_WALK_FROM is counted as it was (merge, 2 Jan).
  if (sun < STUDY_WALK_FROM) return out;
  for (const p of studyPlansOf(planOn(sun).settings)) {
    const end = stopsOn(p);
    // A plan that keeps going, stops after this week, or was added this week (addedStudy counts it) is left out.
    if (!end || end > sun || p.id in added) continue;
    let m = 0;
    // Owed on the days before the exam, and on days before STUDY_WALK_FROM as those days were.
    for (let x = ws; x <= sun; x = addD(x, 1))
      if ((x < end || x < STUDY_WALK_FROM) && !readDay(x).off && !pausedOn(x).includes(p.id))
        m += dayShareOf(p, dow(x));
    out[p.id] = Math.round(((busy ? 0.5 : 1) * m) / 5) * 5;
  }
  return out;
}
/** plan.ts weekStats: each day by its own plan (gym days, protein), the week's targets by the week's plan. `busy`
 *  asks what they would be with the week planned as busy (or not). The study target adds the plans added during the
 *  week, for the days they had (addedStudy). */
export function weekStats(d: string, busy = busyWeek(d), upTo?: string): WeekStats {
  const ws = wkStart(d),
    s = weekPlan(d).settings,
    // The exam as the week had it (its last day's, as taperWeek reads it; I-int r4 #1), for weeks before
    // FREED_STUDY_UNTIL.
    exam = examOn(addD(ws, 6)).exam;
  let study = 0,
    off = 0,
    lifts = 0,
    classes = 0,
    prot = 0,
    avail = 0,
    open = 0,
    brisk = 0,
    openToExam = 0;
  for (let i = 0; i < 7; i++) {
    const x = addD(ws, i),
      rec = readDay(x),
      p = dayTargets(x).protein;
    if (rec.off) off++;
    else {
      // The day before a race has no gym session (race plans 6a, C): the week's one-session floor never lands there.
      if (!exam || x <= exam) openToExam++;
      if (!raceEve(x)) open++;
      if (!raceEve(x) && gymInPlan(x)) avail++;
    }
    // Counting up to a day (weekScore's `now`): later days' logs left out.
    if (upTo && x > upTo) continue;
    for (const t of Object.values(rec.t ?? {})) if (t.k === 'study') study += t.m || 0;
    for (const e of rec.extra ?? []) if (e.done && e.kind === 'study') study += e.mins || 0;
    if (liftDone(x)) lifts++;
    if (rec.gym?.done && rec.gym.choice === CLASS_ID) classes++;
    if (p > 0 && foodTotals(x).p >= p * PROTEIN_OK) prot++;
    brisk += activityMins(rec, x);
  }
  // The week the plan begins mid-week (31 Dec loose ends): its workouts from the gym days from its first day, so Busy
  // (or an exam's easing) takes one off those, as off a whole week's. Kept so in the ledger, as the score counted it.
  const first = firstDay(),
    part = first > ws && first <= addD(ws, 6),
    lp = liftPlan(d, part ? availIn(ws, first) : gymDaysOf(ws, avail, open), taperWeek(d), busy),
    liftTarget = lp.lifts,
    classTarget = Math.min(s.pilates, Math.max(0, avail - Math.min(s.lifts, avail))),
    freedHours = s.studyMin > 0 && openToExam > 0 && freedToStudy(d) ? lp.freed / 60 : 0;
  // A plan that stops at an exam this week or before owes only its days before it (stoppedStudy, final walk N7).
  const addedNow = addedStudy(d, busy),
    stopped = stoppedStudy(d, busy, addedNow),
    stoppedWeek = studyPlansOf(s)
      .filter((p) => p.id in stopped && !(s.pausedPlans ?? []).includes(p.id))
      .reduce((a, p) => a + weeklyMins(p), 0),
    kept = Math.max(0, s.studyMin - stoppedWeek / 60),
    added = [...Object.values(addedNow), ...Object.values(stopped)].reduce((a, b) => a + b, 0),
    studyTarget = Math.round((((busy ? 0.5 : 1) * kept * (7 - off)) / 7 + freedHours) * 2) / 2 + added / 60;
  const briskTarget = Math.round((s.brisk * (7 - off)) / 7 / 5) * 5,
    cw = cardioWeekCount(d, upTo);
  // A week compacted into the ledger keeps the targets it was judged by.
  const w = weekTargetsOf(d);
  return {
    ws,
    study,
    studyTarget: w.study ?? studyTarget,
    off,
    lifts,
    liftTarget: w.lifts ?? liftTarget,
    classes,
    classTarget: w.classes ?? classTarget,
    prot,
    brisk,
    briskTarget: w.brisk ?? briskTarget,
    // Up to the target the week is judged by (a frozen week's, as kept), so compaction never moves the figure.
    cardio: Math.min(cw.logged, w.cardio ?? cw.of),
    cardioTarget: w.cardio ?? cw.of,
  };
}
/**
 * The week's planned cardio (fine-comb audit 30 Dec, H4): the sessions of its cardio week (exercise.ts cardioWeekOf,
 * as Exercise's "Cardio 1 of 2" counts them) on the days that tracked exercise and weren't days off, as Today lists
 * them; and the sessions logged that week (up to `upTo`), on any day and planned or not, as lifts count (Tom, review of
 * F1). weekStats counts them up to the week's target, a frozen week's as kept. `from` leaves the days before it out of
 * the planned (the plan's first week). Logs are never compacted.
 */
export function cardioWeekCount(d: string, upTo?: string, from = ''): { logged: number; of: number } {
  // Worked out once per week asked until anything changes (as raceEve): the cardio week reads the whole week's plans.
  const c = cfg(),
    v = getVersion(),
    key = `${wkStart(d)}|${upTo ?? ''}|${from}`;
  if (cardioMemo?.c !== c || cardioMemo.v !== v) cardioMemo = { c, v, weeks: new Map() };
  const got = cardioMemo.weeks.get(key);
  if (got) return { ...got };
  let logged = 0,
    of = 0;
  for (const x of cardioWeekOf(d)?.sessions ?? [])
    if (x.date >= from && !readDay(x.date).off && trackingOn(x.date).train) of++;
  for (let i = 0; i < 7; i++) {
    const x = addD(wkStart(d), i);
    if (!upTo || x <= upTo) logged += readDay(x).cardio?.length ?? 0;
  }
  const out = { logged, of };
  cardioMemo.weeks.set(key, out);
  return { ...out };
}
let cardioMemo: { c: Cfg; v: number; weeks: Map<string, { logged: number; of: number }> } | null = null;
/** plan.ts nowItem, with the day's plan, and a block past midnight counted as running until the end of the day
 *  (r2b #2: the app's compares the end as text, so a block ending after midnight was never "now"). */
export function nowItem(d: string, hhmm: string): NowItem | null {
  const rec = readDay(d),
    b = blocksFor(d);
  if (rec.off) return null;
  const items: NowItem[] = [];
  for (const x of b.base) {
    if (b.skip[x.id] || !x.s || isReminder(x.kind)) continue;
    const done = x.kind === 'gym' ? gymSettled(rec.gym) : !!rec.t?.[x.id];
    if (!done)
      items.push({ kind: 'base', id: x.id, label: x.label, s: x.s, e: x.e, blockKind: x.kind, current: false });
  }
  for (const x of b.extra)
    if (!(x.kind === 'gym' ? gymSettled(rec.gym) : x.done) && x.s && !isReminder(x.kind))
      items.push({ kind: 'extra', id: x.id, label: x.label, s: x.s, e: x.e, blockKind: x.kind, current: false });
  items.sort((p, q) => p.s.localeCompare(q.s));
  const end = (x: NowItem): string => (x.e ? (x.e > x.s ? x.e : '24:00') : later30(x.s));
  const cur = items.find((x) => x.s <= hhmm && hhmm < end(x));
  if (cur) return { ...cur, current: true };
  return items.find((x) => x.s >= hhmm) ?? null;
}

/* ----- today.ts ----- */
/** Phase L3: the cardio sessions planned on a day (Phase L4's cardio plan, as the day's plan had it), while the day
 *  tracked exercise. Worked out only when that day's plan has a cardio plan (it reads the whole week). */
export function cardioSessionsOn(d: string, c: Cfg = planOn(d)): Planned[] {
  if (!c.settings.track.train || !exerciseOf(c).plan?.cardio) return [];
  return cardioPlannedOn(d);
}
/**
 * today.ts timeline, with the day's plan (blocks, rows shown, areas tracked, weigh-in days and habits).
 *
 * Phase L3 (the owner's rule: plan = intention, log = what happened): a workout started in the app sits at the time it
 * really started, and study done with the timer (or logged with a time) at the time it really began, so their rows
 * move there; something ticked by hand keeps its planned time until "When did you go?" gives it one. Cardio sessions
 * are ticks, at their planned time (the Planner's when they have none). Meals have no clock time: they sit by part of
 * the day (mealtimes.ts placeMeals), and once ticked at the time they were had.
 */
export function timeline(d: string): Item[] {
  const rec = readDay(d),
    b = blocksFor(d),
    c = planOn(d),
    s = c.settings,
    sh = s.show,
    tr = s.track;
  const timed: Item[] = [],
    untimed: Item[] = [];
  // Any time that day (point 8) stays with the untimed, in the plan's order, even once done at a time.
  const put = (x: Item): void => {
    (x.t && !('any' in x && x.any) ? timed : untimed).push(x);
  };
  // Planner off (L2 r1 #2): its waking, work and bedtime aren't shown, on any day; they are kept for when it is on.
  // Nor on a day before Your week was set up (first-run review and follow-ups, 14 Dec): no made-up waking, work or
  // bedtime.
  const planner = areaOn('planner') && !waitingOn('planner', d);
  // The workout's real start goes to the day's first workout row (there is one workout a day).
  const g = rec.gym,
    gymAt = g?.s && g.choice !== 'none' ? g.s : '';
  let gymRow = false;
  const gymT = (planned: string): string => {
    if (gymRow || !gymAt) return planned;
    gymRow = true;
    return gymAt;
  };
  const tickAt = (id: string, planned: string): string => rec.t?.[id]?.s || planned;
  // A workout or study planned at no time is any time that day (point 8, 30 Dec): Today shows it above the schedule,
  // and it stays there once done, whatever time it was done at.
  const anyOf = (x: { kind: Block['kind']; s: string }): { any?: true } =>
    (x.kind === 'gym' || x.kind === 'study') && !x.s ? { any: true } : {};
  // A Busy week's workout left over once its targets are met is "nice to do" (M4).
  const optGym = !rec.off && spareGym(d) ? { opt: true } : {};
  if (!rec.off) {
    for (const x of b.base) {
      if (!planner && plannerBlock(x)) continue;
      const skip = b.skip[x.id];
      if (skip) put({ k: 'block', b: x, t: x.s, done: false, skip, ...anyOf(x) });
      else if (isReminder(x.kind)) put({ k: 'marker', b: x, label: x.label, t: x.s });
      else if (x.kind === 'gym')
        put({ k: 'block', b: x, t: gymT(x.s), done: gymSettled(rec.gym), ...anyOf(x), ...optGym });
      else if (isTask(x.kind)) put({ k: 'block', b: x, t: tickAt(x.id, x.s), done: !!rec.t?.[x.id], ...anyOf(x) });
      else if (x.kind === 'optional') put({ k: 'block', b: x, t: tickAt(x.id, x.s), done: !!rec.t?.[x.id], opt: true });
    }
    for (const x of b.extra) {
      if (isReminder(x.kind)) put({ k: 'marker', b: x, label: x.label, t: x.s, extra: true });
      // A workout moved or kept here is done when the day's workout is (see dayCounts).
      else if (x.kind === 'gym')
        put({ k: 'extra', x, t: gymT(x.s), done: gymSettled(rec.gym), ...anyOf(x), ...optGym });
      else
        put({
          k: 'extra',
          x,
          t: x.s,
          done: !!x.done,
          ...(x.kind === 'optional' ? { opt: true } : {}),
          ...anyOf(x),
        });
    }
  }
  // Cardio: what was planned, and anything logged. On a day off nothing is planned, but a session logged is still
  // something done, so it shows (batch C review: added from + on a sick day, it was saved and never shown).
  if (tr.train) {
    const planned = rec.off ? [] : cardioSessionsOn(d, c),
      places = planned.length ? placeDay(d) : [];
    for (const x of planned) {
      const log = rec.cardio?.find((l) => l.id === x.id),
        p = places.find((y) => y.key === `c${x.id}`);
      put({
        k: 'cardio',
        id: x.id,
        label: p?.label ?? 'Cardio',
        // At its planned time; once logged, at the time it was done.
        t: log?.at || p?.s || '',
        e: p?.e ?? '',
        done: !!log,
        session: x,
        ...(log ? { log } : {}),
        // No planned time of its own: any time that day, done or not (point 8).
        ...(p?.s ? {} : { any: true as const }),
      });
    }
    // One done that wasn't planned (or on a day off): its own row, done; with no time given, with any time's.
    for (const l of rec.cardio ?? [])
      if (!planned.some((x) => x.id === l.id))
        put({
          k: 'cardio',
          id: l.id,
          label: '',
          t: l.at ?? '',
          e: '',
          done: true,
          log: l,
          ...(l.at ? {} : { any: true as const }),
        });
  }
  timed.sort((p, q) => p.t.localeCompare(q.t));
  let rows = timed;
  if (tr.food === 'meals' || (tr.food === 'mfp' && macroBy(d) === 'meal')) {
    // Meals by part of the day (Phase L3 with L6's windows): in order among the timed rows, never at a clock time
    // of their own; a meal ticked sits at the time it was had.
    const w = mealWindows(withOwnSleep(d, b.base)),
      meals: Item[] = [];
    for (const sl of daySlotsOf(d, s.eats)) {
      const log = rec.meals?.[sl],
        had = !!log?.done;
      if (!rec.off || had) meals.push({ k: 'meal', slot: sl, t: mealKey(sl, log, w), done: had });
    }
    rows = placeMeals(
      timed,
      (x) => x.t,
      meals,
      (x) => x.t,
    );
  } else if (tr.food === 'mfp') {
    const inn = totalsIn(rec.mfp);
    if (!rec.off || inn) untimed.push({ k: 'mfp', t: '', done: inn });
  }
  if (!rec.off && tr.weight && sh.weigh !== false && s.weighDays.includes(dow(d))) {
    const wake = rows.findIndex((x) => x.k === 'marker' && /^wake/i.test(x.label)),
      w: Item = { k: 'habit', key: 'weigh', t: wake >= 0 ? (rows[wake]?.t ?? '') : '', done: !!rec.w };
    if (wake >= 0) rows.splice(wake + 1, 0, w);
    else untimed.unshift(w);
  }
  if (!rec.off && tr.habits) {
    for (const h of c.habits) {
      if (sh[h.k] === false) continue;
      if (habitDue(h, d, rec)) untimed.push({ k: 'habit', key: h.k, t: '', done: habitDone(h, rec) });
    }
    if (sh.brisk !== false && briskDaily(d)) untimed.push({ k: 'habit', key: 'brisk', t: '', done: !!rec.brisk });
  }
  untimed.sort((p, q) => (p.k === 'mfp' ? 1 : 0) - (q.k === 'mfp' ? 1 : 0));
  return [...rows, ...untimed];
}

/**
 * A frozen day's rows, from what its record holds (r5a #8): the things ticked (by the name and kind they had then),
 * the workout logged, things added that day, the meals logged and the habits done, in time order where a time is
 * known. Nothing still to do is listed: the plan that day is no longer kept, and a frozen day can't be changed.
 */
export function recordTimeline(d: string): Item[] {
  const rec = readDay(d),
    timed: Item[] = [],
    untimed: Item[] = [];
  const put = (x: Item): void => {
    (x.t ? timed : untimed).push(x);
  };
  // At the time they really happened when the record kept it (Phase L3).
  for (const [id, tk] of Object.entries(rec.t ?? {}))
    put({ k: 'block', b: { id, s: '', e: '', label: tk.l, kind: tk.k }, t: tk.s ?? '', done: true });
  if (rec.gym && gymSettled(rec.gym))
    put({
      k: 'block',
      b: { id: 'gym', s: '', e: '', label: rec.gym.choice === 'none' ? 'Rest day' : 'Workout', kind: 'gym' },
      t: rec.gym.choice === 'none' ? '' : (rec.gym.s ?? ''),
      done: true,
    });
  for (const x of rec.extra ?? []) if (x.done) put({ k: 'extra', x, t: x.s, done: true });
  // Meals by part of the day (Phase L3), or the time they were had.
  for (const sl of ALL_SLOTS)
    if (rec.meals?.[sl]?.done) put({ k: 'meal', slot: sl, t: mealKey(sl, rec.meals[sl], DEFAULT_WINDOWS), done: true });
  // Cardio sessions done (Phase L3), at the time given.
  for (const l of rec.cardio ?? []) put({ k: 'cardio', id: l.id, label: '', t: l.at ?? '', e: '', done: true, log: l });
  if (rec.mfp && totalsIn(rec.mfp)) put({ k: 'mfp', t: '', done: true });
  if (rec.w) put({ k: 'habit', key: 'weigh', t: '', done: true });
  for (const [k, v] of Object.entries(rec.hab ?? {})) if (v) put({ k: 'habit', key: k, t: '', done: true });
  for (const [k, v] of Object.entries(rec.habn ?? {})) if (v > 0) put({ k: 'habit', key: k, t: '', done: true });
  if (rec.brisk && briskDaily(d)) put({ k: 'habit', key: 'brisk', t: '', done: true });
  timed.sort((p, q) => p.t.localeCompare(q.t));
  return [...timed, ...untimed];
}

/* ----- week.ts ----- */
/** week.ts weekDays, with the week's areas. */
export function weekDays(d: string): { parts: PartKey[]; days: WeekDay[] } {
  const ws = wkStart(d),
    t = today(),
    start = cfg().settings.start || '',
    parts = activeParts(weekTargetsOf(d).track);
  const days = Array.from({ length: 7 }, (_, i): WeekDay => {
    const x = addD(ws, i),
      rp = ringParts(dayCounts(x)),
      out: Partial<Record<PartKey, Count>> = {};
    for (const p of parts) out[p] = rp[p];
    return {
      d: x,
      off: !!readDay(x).off,
      before: frozenMark(x)?.before ?? (!!start && x < start),
      future: x > t,
      parts: out,
      study: studyOn(x),
      on: x > t ? null : onPlan(x),
    };
  });
  return { parts, days };
}
/** week.ts weekTargets, with the week's plan: its targets against what was done, counting logs up to `upTo` (all of
 *  the week's when not given). */
export function weekTargets(d: string, upTo?: string): Target[] {
  const s = weekTargetsOf(d),
    tr = s.track,
    w = weekStats(d, busyWeek(d), upTo),
    out: Target[] = [];
  if (tr.train && w.liftTarget > 0)
    out.push({ k: 'lifts', label: 'Workouts', done: w.lifts, of: w.liftTarget, unit: 'n' });
  if (tr.train && w.classTarget > 0)
    out.push({ k: 'class', label: cap(classesNoun()), done: w.classes, of: w.classTarget, unit: 'n' });
  // Planned cardio (H4, 30 Dec): the sessions the cardio plan gave the week, as Exercise's This week counts them.
  if (tr.train && w.cardioTarget > 0)
    out.push({ k: 'cardio', label: 'Cardio', done: w.cardio, of: w.cardioTarget, unit: 'n' });
  if (tr.study && w.studyTarget > 0)
    out.push({ k: 'study', label: 'Study', done: w.study, of: Math.round(w.studyTarget * 60), unit: 'min' });
  // Only with macros (18 Dec): with "Tick meals" there is no protein target to count.
  if (tr.food === 'mfp' && s.protein > 0)
    out.push({
      k: 'protein',
      label: 'Days at the protein target',
      done: w.prot,
      of: 7 - w.off,
      unit: 'n',
    });
  // From 14 Dec: activity minutes (brisk walking and cardio), with Exercise or the daily habits on (activity.ts).
  // From 14 Dec with Exercise or the daily habits on; the card always shows then (activityShown), so a week can always
  // reach its full score (review r1 #6). A target of 0 leaves activity minutes out.
  if (briskDaily(w.ws) ? tr.habits && w.briskTarget > 0 : (tr.habits || tr.train) && w.briskTarget > 0)
    out.push({
      k: 'brisk',
      label: briskDaily(w.ws) ? 'Brisk minutes' : 'Activity minutes',
      done: w.brisk,
      of: w.briskTarget,
      unit: 'n',
    });
  return out;
}

/* ----- eat.ts ----- */
const r1 = (v: number): number => Math.round(v * 10) / 10;
function proteinOn(d: string): number | null {
  const m = readDay(d).mfp;
  if (m) return m.p == null ? null : r1(m.p);
  const f = foodTotals(d);
  return f.any ? r1(f.p) : null;
}
/** eat.ts proteinWeek: each day against its own day's target; `target` is the week's. */
export function proteinWeek(d: string, now: string = today()): ProteinWeek {
  const target = weekTargetsOf(d).protein;
  let on = 0,
    of = 0;
  const days = Array.from({ length: 7 }, (_, i): ProteinDay => {
    const x = addD(wkStart(d), i),
      state = x < now ? 'past' : x === now ? 'today' : 'future',
      t = dayTargets(x).protein;
    const v = state === 'future' ? null : proteinOn(x),
      ok = v != null && t > 0 && v >= t * PROTEIN_OK;
    if (t > 0 && v != null && (state === 'past' || ok)) of++;
    if (ok) on++;
    return { d: x, v, ok, state };
  });
  return { target, on, of, days };
}
const TARGET: Record<MacKey, 'protein' | 'kcal' | 'carbs' | 'fat' | 'fibre'> = {
  p: 'protein',
  kcal: 'kcal',
  c: 'carbs',
  f: 'fat',
  fi: 'fibre',
};
/** eat.ts macroRows, against the day's own targets. */
export function macroRows(d: string): { k: MacKey; label: string; v: number | null; t: number | null; unit: string }[] {
  const m = readDay(d).mfp,
    f = foodTotals(d),
    s = dayTargets(d);
  return (['p', 'kcal', 'c', 'f', 'fi'] as const).map((k) => {
    const raw = m ? m[k] : !f.any ? null : k === 'p' ? f.p : k === 'kcal' ? f.kcal : f[k],
      t = s[TARGET[k]];
    return { k, label: MAC[k][0], v: raw == null ? null : r1(raw), t: t > 0 ? t : null, unit: MAC[k][2] };
  });
}
/** stats.ts totals' protein-day rule for one day: logged food at 90% of that day's own target or more. */
export function proteinDay(d: string): boolean {
  const p = dayTargets(d).protein,
    f = foodTotals(d);
  return f.any && p > 0 && f.p >= p * PROTEIN_OK;
}

/* ----- study.ts ----- */
/** The study due on a date, by the week's target spread over the plan in effect on each day. */
export function studyDueOn(d: string): number {
  const frozen = ledgerDay(cfg(), d);
  if (frozen) return frozen[9] ?? 0;
  const s = weekPlan(d).settings;
  if (!(s.studyMin > 0)) return 0;
  const week = s.studyMin * 60 * (busyWeek(d) ? 0.5 : 1);
  // The week's study, shared out day by day (r6 #2, r7 #1): each day keeps the share it had on its own day, and takes
  // its part of what is left for the rest of the week by the plan in effect that day. So a later change never moves a
  // day already gone, and the week's shares add up to the week's target, never more. With one plan all week it is the
  // same as sharing the target by the planned study minutes (or evenly when none is planned).
  const ws = wkStart(d),
    pd = planOn(d),
    // Each plan's study minutes by day of the week (0 is Monday here), worked out once per plan, and the days counted by
    // number, not by date: with no history every day has the same plan, so the sharing costs little more than one pass
    // over the week (I-int r1b #8). The sums are the same, added in the same order.
    perPlan = new Map<Cfg, number[]>(),
    row = (p: Cfg): number[] => {
      let r = perPlan.get(p);
      if (!r) {
        r = [1, 2, 3, 4, 5, 6, 0].map((w) =>
          (p.schedule[w] ?? []).filter((b) => b.kind === 'study').reduce((m, b) => m + blockMinutes(b), 0),
        );
        perPlan.set(p, r);
      }
      return r;
    },
    di = diffD(d, ws);
  let left = week,
    base = 0;
  for (let xi = 0; xi <= di; xi++) {
    const r = row(xi === di ? pd : planOn(addD(ws, xi)));
    let rest = 0,
      days = 0;
    for (let zi = xi; zi <= 6; zi++) {
      rest += r[zi] ?? 0;
      days++;
    }
    const share = rest > 0 ? (left * (r[xi] ?? 0)) / rest : left / days;
    if (xi === di) base = share;
    else left = Math.max(0, left - share);
  }
  // Freed time in a taper week before FREED_STUDY_UNTIL (as freedStudy, with `d`'s plan), so those weeks' days keep
  // what they were due (put back by the merge, 2 Jan).
  if (!taperWeek(d) || !freedToStudy(d)) return base;
  const plannedOn = (x: string): number => row(pd)[(dow(x) + 6) % 7] ?? 0;
  let avail = 0;
  for (let i = 0; i < 7; i++) {
    const x = addD(ws, i);
    if (!readDay(x).off && (pd.schedule[dow(x)] ?? []).some((b) => b.kind === 'gym')) avail++;
  }
  const freed = liftPlan(d, avail, true).freed;
  if (!freed) return base;
  const exam = examOn(addD(ws, 6)).exam,
    last = exam && exam < addD(ws, 6) ? exam : addD(ws, 6);
  if (d > last) return base;
  if (readDay(d).off) return base;
  let upTo = 0,
    days = 0;
  for (let x = ws; x <= last; x = addD(x, 1)) {
    if (readDay(x).off) continue;
    upTo += plannedOn(x);
    days++;
  }
  if (!days) return base;
  return base + (upTo > 0 ? (plannedOn(d) * freed) / upTo : freed / days);
}

/* ----- the ledger ----- */
/** How the app judges a past day and week now, for history.ts compactHistory() (the rows are described at Ledger
 *  there). Reads the store, so call it with the plan just saved, before compacting. `now` is today. */
export function ledgerJudge(now: string = today()): Judge {
  const start = cfg().settings.start || '';
  return {
    day(d: string): number[] {
      const c = dayCounts(d),
        t = dayTargets(d),
        p = onPlan(d),
        before = frozenMark(d)?.before ?? (!!start && d < start);
      return [
        c.sched.done,
        c.sched.total,
        c.train.done,
        c.train.total,
        c.meals.done,
        c.meals.total,
        c.habits.done,
        c.habits.total,
        (p === false ? 0 : p ? 1 : 2) + (before ? 3 : 0),
        studyDueOn(d),
        studyPlanned(d),
        anyHabit(readDay(d), d) ? 1 : 0,
        t.protein,
        t.kcal,
        t.carbs,
        t.fat,
        t.fibre,
        trackBits(t.track),
        t.brisk,
        t.showBrisk ? 1 : 0,
        t.showPeriod ? 1 : 0,
        t.eats,
        t.waits,
      ];
    },
    habits: (d: string) => planOn(d).habits,
    exam: (d: string): [string, number] => {
      const e = examOfPlan(d);
      return [e.exam, e.taper ? 1 : 0];
    },
    macro: (d: string) => (dayTargets(d).byMeal ? 1 : 0),
    // Which plan a day's study counts for, and the plan's name (30 Dec: studyplans.ts planOfTick, History's names).
    study: (d: string) => {
      const c = planOn(d);
      return {
        plans: studyPlansOf(c.settings).map((p) => ({ id: p.id, name: p.name })),
        blocks: (c.schedule[dow(d)] ?? []).flatMap((b) => (b.p ? [{ id: b.id, p: b.p }] : [])),
      };
    },
    week(ws: string): number[] {
      const w = weekStats(ws),
        t = weekTargetsOf(ws);
      return [
        w.liftTarget,
        w.classTarget,
        w.studyTarget,
        w.briskTarget,
        t.protein,
        trackBits(t.track),
        scoreCell(weekScore(ws, now)?.pct ?? null),
        t.studyMin,
        w.cardioTarget,
      ];
    },
  };
}

/** The plan's first day: its start, or the first day anything (but a practice paper) was logged when that is earlier (a start moved later
 *  keeps the days logged before it). */
/** What a day can hold and still not have been logged in the plan (firstDay). */
const NOT_LOGGED = new Set(['pp', 'w', 'period']);
export function firstDay(): string {
  const start = cfg().settings.start || today(),
    logged = firstLogged();
  return earlier(logged ?? start, start);
}
/** The first day with anything logged that counts. A day holding only practice papers (study round two) doesn't count:
 *  a paper can be dated long before the plan. Nor does one holding only the Body log's weigh-in or period mark: a
 *  starting weight can be logged before day 1 (O7 review, 30 Dec), and it never makes a week before the plan scored or
 *  asked about. */
export const firstLogged = (): string | undefined =>
  allDays().find((d) => Object.keys(readDay(d)).some((k) => !NOT_LOGGED.has(k)));
/** Whether a day page (Exercise or Diet on a day other than today) shows: a day the plan covers, that tracked its
 *  area or tracks it now; Diet only for a day gone by, as food is logged on the day or after it (L1 r2 #1). Today is
 *  the tab itself (ui.ts followHash). */
export function dayPageShown(tab: 'gym' | 'food', d: string): boolean {
  if (d < firstDay() || (tab === 'food' && d > today())) return false;
  const on = (t: Track): boolean => (tab === 'gym' ? t.train : t.food !== 'off');
  return on(cfg().settings.track) || on(trackingOn(d));
}
