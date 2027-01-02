// Phase L4, cardio plans (owner's decision, 10 Dec 14:52): ongoing, with no end date. The person picks activities and
// sessions a week, and can fix sessions to days (a 10k long run every Saturday, intervals on Sunday); the app suggests
// the rest of the week. Defaults follow the research brief (notes/research/phaseL-research.md §2 and §7.2); where it
// marks something as convention the copy calls it "a common approach", never "proven". Suggestions only ever propose:
// the person accepts or keeps their own (cardiocards.ts turns clashes into the coach's cards). Cardio is logged by a
// tick with an optional time or distance, not timed in the app. Pure and deterministic: the same plan, week, legs days
// and longest recent session always give the same week, and nothing given is changed.
import { addD, dayFull, diffD, dow, hm, wkStart } from './dates.ts';
import { cleanWeekend, timeOnDay, weekAndWeekend, weekendDay } from './weektimes.ts';
import { blockWeek, type Cadence, DEFAULT_CADENCE, EASIER_VOLUME, isCadence } from './cadence.ts';
import type { CardioLog } from './types.ts';
import {
  aboutKm,
  cleanGoal,
  type Goal,
  GOAL_WORDS,
  goalAct,
  goalRuns,
  goalWeekAt,
  lighterRuns,
  lighterStep,
  byMetre,
  MIN_FROM,
  fourthOn,
  ratioOf,
  walksOn,
} from './goalplan.ts';
import {
  blockText,
  clampStage,
  cleanRunWalk,
  longestRun,
  type RunAnswer,
  type RunWalk,
  stageMins,
  stageName,
} from './runwalk.ts';
import { backWeeks, type Break, expFromPlan, type Hist, type Today } from './experience.ts';

export type Activity = 'run' | 'cycle' | 'swim' | 'row' | 'class' | 'walk' | 'other';
/** C8 (Fable's D4, M6): a walk, or something else ("Football"), kept outside the fixed list and its limits. */
export type ExtraAct = 'walk' | 'other';
export const ACTIVITIES: readonly Activity[] = ['run', 'cycle', 'swim', 'row', 'class', 'walk', 'other'];
/** Whether an activity is a walk or an Other (C8): never suggested, never a fixed session. */
export const isExtraAct = (a: unknown): a is ExtraAct => a === 'walk' || a === 'other';
/** The activities a week can be suggested in. */
export type Sport = 'run' | 'cycle' | 'swim' | 'row';
export const isSport = (a: unknown): a is Sport => a === 'run' || a === 'cycle' || a === 'swim' || a === 'row';
export type SessionType = 'easy' | 'long' | 'recovery' | 'tempo' | 'intervals' | 'hills';
export const SESSION_TYPES: readonly SessionType[] = ['easy', 'long', 'recovery', 'tempo', 'intervals', 'hills'];
export type ClassKind = 'spin' | 'hiit' | 'circuits' | 'yoga' | 'pilates' | 'other';
export const CLASS_KINDS: readonly ClassKind[] = ['spin', 'hiit', 'circuits', 'yoga', 'pilates', 'other'];
/** Classes that count as hard (research §2.7: spin, HIIT and circuits hard; yoga and pilates easy, a common approach).
 *  Any other class counts as easy. */
const HARD_CLASSES: readonly ClassKind[] = ['spin', 'hiit', 'circuits'];

/* ---------- intervals ---------- */
export type IntervalKey = 'i4x4' | 'i4x8' | 'i15' | 'i30' | 'i400' | 'i1k' | 'hills' | 'swim100';
interface Interval {
  /** Repeats in a build week. */
  reps: number;
  /** One repeat's work, in seconds (or its distance in metres, with `m`). */
  work: number;
  m?: number;
  /** Recovery between repeats, in seconds. */
  rest: number;
  /** How hard each repeat is, in a few words. */
  effort: string;
  /** Running only (distances on foot, hills); swimming only. */
  only?: 'run' | 'swim';
}
/** The interval library (research §2.6): after a warm-up, before a cool-down. */
export const INTERVALS: Readonly<Record<IntervalKey, Interval>> = {
  i4x4: { reps: 4, work: 240, rest: 180, effort: 'hard' },
  i4x8: { reps: 4, work: 480, rest: 120, effort: 'hard' },
  i15: { reps: 20, work: 15, rest: 15, effort: 'hard' },
  i30: { reps: 10, work: 30, rest: 30, effort: 'hard' },
  i400: { reps: 6, work: 110, m: 400, rest: 90, effort: '5 km effort', only: 'run' },
  i1k: { reps: 5, work: 270, m: 1000, rest: 120, effort: '10 km effort', only: 'run' },
  hills: { reps: 8, work: 45, rest: 90, effort: 'hard uphill', only: 'run' },
  swim100: { reps: 8, work: 120, m: 100, rest: 25, effort: 'hard', only: 'swim' },
};
/** Hard sessions start with 10 easy minutes (research §2.2, a common approach) and end with 5 easy minutes, optional
 *  (running batch 3: a cool-down changes little that can be measured; the 10 used twice overstated hard sessions). */
export const WARM_UP = 10;
export const COOL_DOWN = 5;
/** The formats each activity takes in turn, one per block, so the weeks vary. */
const ROTATION: Record<Sport, IntervalKey[]> = {
  run: ['i400', 'i4x4', 'i1k', 'i30'],
  cycle: ['i4x4', 'i30', 'i4x8', 'i15'],
  row: ['i4x4', 'i30', 'i4x8', 'i15'],
  swim: ['swim100'],
};
/** Repeats in an easier week: about a third fewer, at least two (the hard session kept but shortened, §2.5). */
const easierReps = (n: number): number => Math.max(2, Math.round(n * 0.67));
/** Minutes of an interval session with its warm-up and cool-down. */
export function intervalMins(k: IntervalKey, reps = INTERVALS[k].reps): number {
  const f = INTERVALS[k];
  return Math.ceil((reps * f.work + Math.max(0, reps - 1) * f.rest) / 60) + WARM_UP + COOL_DOWN;
}
/** "6 × 400 m, 90 s rest", "4 × 4 min, 3 min easy", "8 × 45 s uphill, walk or jog down". */
export function intervalText(k: IntervalKey, reps = INTERVALS[k].reps): string {
  const f = INTERVALS[k],
    t = (s: number): string => (s >= 60 && s % 60 === 0 ? `${s / 60} min` : `${s} s`);
  if (k === 'hills') return `${reps} × ${t(f.work)} uphill, walk or jog down`;
  if (f.m) return `${reps} × ${f.m >= 1000 ? `${f.m / 1000} km` : `${f.m} m`}, ${t(f.rest)} rest`;
  return `${reps} × ${t(f.work)}, ${t(f.rest)} easy`;
}

/** Batch G: a goal plan's fourth easy session (goalplan.ts fourthOn). */
export const FOURTH_ID = 'gx';
/** Batch G (the cross-training research, rule 3): a goal plan's session that can be done as a ride, swim or row: one
 *  of its easy sessions in the goal's own activity, never the long, hard or race session, a run/walk one or the fourth
 *  session picked. */
export const swappable = (g: Goal | undefined, s: Pick<Planned, 'id' | 'act' | 'type' | 'rw' | 'hard'>): boolean =>
  !!g && /^g\d$/.test(s.id) && s.type === 'easy' && !s.rw && !s.hard && s.act === goalAct(g.dist);
/* ---------- the plan ---------- */
export interface CardioSession {
  /** Fixed sessions: "c1", "c2" and so on. Suggested ones: "s" and their weekday ("s3" on Wednesday). */
  id: string;
  /** The weekday: 0 Sunday to 6 Saturday. */
  day: number;
  act: Activity;
  type: SessionType;
  /** For a class: which kind, which says how hard it is. */
  cls?: ClassKind;
  /** Planned minutes, in all. */
  mins?: number;
  /** Planned distance in km (a 10k long run). */
  km?: number;
  /** For intervals: the format. */
  fmt?: IntervalKey;
  /** A time of day ("07:00"), to keep it 3 hours from a legs session on the same day. */
  at?: string;
  /** Running batch 1 (owner, 18 Dec): any day of the week ("ride twice, whichever days"). `day` is then only the day
   *  it was first suggested on; each week places it by the rules. */
  any?: true;
  /** "Keep the same" (a habit such as 10 km every Saturday): never shortened by itself in an easier week, only
   *  offered shorter (Q5). Without it the session builds as the plan does. */
  keep?: true;
  /** Running batch 2: a run/walk session, at the plan's ladder stage (runwalk.ts). Runs only. */
  rw?: true;
  /** C8: an Other's name ("Football"); set-up audit W11 (1 Jan): a set session's own name ("Club swim"). */
  name?: string;
  /** Its kind picked by name, "Tempo" on the Cardio plan's sheet (re-check nit): named "Tempo run", not by its activity
   *  as a set session kept as tempo from "Hard effort" or "Hard work" is. */
  picked?: true;
}
/**
 * C8 (Fable's D4, M6, M16; owner, 19 Dec): a walk or an Other on one or more days ("Every day" at once). Outside the
 * fixed list: not one a day, not in the seven, not in sessions a week, the hard budget or the calorie band. A walk is
 * easy and never takes a day from a suggestion; an Other takes its days, Easy (suggested) or Hard ("tempo": a match, a
 * hard class), and a hard one counts in the hard count and the key and legs rules. Never suggested by the app.
 */
export interface CardioExtra {
  /** "e1", "e2" and so on ("x" ids are sessions logged that weren't planned). */
  id: string;
  act: ExtraAct;
  /** An Other's name. */
  name?: string;
  type: 'easy' | 'tempo';
  /** Its weekdays, 0 Sunday to 6 Saturday. */
  days: number[];
  mins?: number;
  at?: string;
}
export const MAX_EXTRA_SESSIONS = 10;
export const MAX_EXTRA_NAME = 40;
export interface CardioPlan {
  /** The Monday the build-and-easier cycle counts from. */
  from: string;
  /** What the person does: suggestions use these (classes only come from fixed sessions). */
  acts: Activity[];
  /** Sessions a week, fixed ones included: 1 to 7. */
  perWeek: number;
  /** Sessions on set days, kept as the person set them. At most one a day. */
  fixed: CardioSession[];
  /** A usual easy session, and the long one, in minutes; the long one can be a distance instead (runs). */
  easyMins: number;
  longMins: number;
  longKm?: number;
  /** Build weeks before each easier week. */
  cadence: Cadence;
  /** "No hard run the day before legs" (the owner's toggle), and the day after heavy legs too. On by default. */
  noHardBeforeLegs: boolean;
  noHardAfterLegs: boolean;
  /** Running batch 1 (owner, 18 Dec): "your own week", the sessions as listed and nothing suggested. Without it the
   *  app suggests a week ("Suggest a week for me": sessions a week and session lengths). */
  own?: true;
  /** Kept sessions accepted shorter in an easier week: "<Monday>:<session id>". */
  shorter?: string[];
  /** O5 (review, 30 Dec): saved on a day that already had a session ticked off, that day as it was then (its sessions,
   *  as the history's ledger keeps them): the plan starts the day after it (exerciseplan.ts cardioWeek). */
  keep?: { d: string; s: Kept[] };
  /** O5 (30 Dec): set sessions moved for one week only, "<Monday>:<session id>:<weekday>" (Move… just this week). The
   *  usual day stays as set; that week has it on the new day. */
  moved?: string[];
  /** The Monday of the block whose build step was taken (the card isn't offered again that block). */
  grown?: string;
  /** Running batch 2: the run/walk ladder, while the person is on it. */
  rw?: RunWalk;
  /** The answer to "How long can you run without stopping?" (Q4: one question when running is added). */
  runAns?: RunAnswer;
  /** Running batch 2: "Train for something" (goalplan.ts). While set, the week's runs come from it; your other
   *  sessions (rides, swims, classes) stay as listed. */
  goal?: Goal;
  /** C8: walks and Others, outside the fixed list (at most ten). */
  extra?: CardioExtra[];
  /** C9 (R9): the running level from the answers, and the day it was given (New: no hard session for six weeks). */
  runLevel?: RunLevel;
  runFrom?: string;
  /** Design B (1 Jan): the running history at your best and a break, as answered (experience.ts): a returner's easy
   *  weeks come from them, and Settings opens them again. */
  runHist?: Hist;
  runBreak?: Break;
  /** M7 (F2; design B, 1 Jan): the experience of rides, swims and rows, each answered in set-up: the answers, the level
   *  they give and the day they were given (New: no hard session for six weeks; back after a break: four). */
  ability?: Partial<Record<AbilityAct, Ability>>;
  /** C10 (Fable's D7): "Days you can train" for suggestions (absent: all seven). A fixed session's day is always on. */
  days?: number[];
  /** "Days you could do cardio" as set-up had them when this plan was saved (settings' cardioAvail isn't dated), so
   *  a week fitted round a rota (rotaweek.ts) keeps the days it had that week after the answer changes (re-check of
   *  R3). Absent in a plan saved before it: the plan's own days. */
  avail?: number[];
  /** C11 (Fable's D8): each activity's usual session, by time or by distance ("A run, usually 5 km"), in place of one
   *  session length for all. An activity without one uses `easyMins`. */
  usual?: Usual;
  /** Batch G (Tom's review item 7): with two or more of run, ride, swim and row picked, each one's sessions a week
   *  (set sessions apart), so the week holds that many of each. `perWeek` is then these added up with the set
   *  sessions. Absent: one count for all, the activities taking the easy sessions in turn. A suggested week only. */
  per?: Per;
  /** C15 (Fable's M14): new to running and lifting, the day running starts (two weeks after lifting, when asked):
   *  runs before it are left out of the week. */
  runStart?: string;
  /** Race plans 6b, G ("Steps in hard sessions" on the plan page): the easy start with pick-ups, and the easy minutes
   *  after, each shown on a hard session's sheet unless switched off. Never a gate. */
  steps?: HardSteps;
  /** Your week (27 Dec): the day the longer session is tried on first (0 Sunday, 6 Saturday), as set-up asks it. */
  longDay?: number;
  /** "A longer one on: None": no long session in a suggested week. */
  noLong?: true;
  /** "Cardio start time" (Tom's review, 28 Dec; batch D): the time planned cardio starts ("HH:MM"), as the gym has one.
   *  Taken by each planned session with no time of its own (takesCardioTime: a suggested week's suggestions, a goal
   *  plan's runs, your own week's sessions but classes); a session with its own time, a walk or an Other keeps its
   *  own. Absent: any time that day (point 7, 30 Dec: no time is made up). */
  at?: string;
  /** "Different time at weekends" (31 Dec, as the gym has it): the time those sessions start on a Saturday or Sunday,
   *  '' for any time those days (weektimes.ts). Absent: the weekends take `at`. */
  atWeekend?: string;
}
export interface HardSteps {
  noStart?: true;
  noAfter?: true;
}
export type Usual = Partial<Record<Sport, { mins?: number; km?: number }>>;
/** Batch G: sessions a week for each activity. */
export type Per = Partial<Record<Sport, number>>;
/** The order activities are named in, and the tie-break for the longer session (the chips' order). */
export const SPORT_ORDER: readonly Sport[] = ['run', 'cycle', 'swim', 'row'];
/** Each activity's sessions a week as kept (batch G): only activities picked, each 1 to 7, two or more of them and 7 at
 *  most in all; else none (one count for all). */
export function cleanPer(raw: unknown, acts: readonly Activity[]): Per | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>,
    out: Per = {};
  for (const a of SPORT_ORDER) {
    if (!acts.includes(a)) continue;
    const v = r[a];
    if (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 7) out[a] = v;
  }
  const n = Object.values(out).reduce((t, v) => t + v, 0);
  // A count for every activity picked (one missing: one count for all, as the plan was before).
  const all = SPORT_ORDER.filter((a) => acts.includes(a)).every((a) => out[a] != null);
  return Object.keys(out).length >= 2 && n <= 7 && all ? out : undefined;
}
/**
 * Review of batch G, M1: each activity's count for a suggested week of two or more of run, ride, swim and row that
 * has none: the plan's own count (sessions a week less the set sessions) shared out as evenly as it goes, the spare
 * ones to the earlier activities in the chips' order; each at least 1. Its own counts when it has them; null for one
 * activity, your own week or a goal plan.
 */
export function perOf(p: Pick<CardioPlan, 'acts' | 'per' | 'perWeek' | 'fixed' | 'own' | 'goal'>): Per | null {
  const sports = SPORT_ORDER.filter((a) => p.acts.includes(a));
  if (sports.length < 2 || p.own || p.goal) return null;
  const kept = cleanPer(p.per, p.acts);
  if (kept) return kept;
  const total = Math.max(1, Math.round(p.perWeek) - p.fixed.length);
  // Fewer sessions than activities (re-review, S4): no counts can say it; it stays one count for all.
  if (total < sports.length) return null;
  const each = Math.floor(total / sports.length),
    spare = total % sports.length,
    out: Per = {};
  sports.forEach((a, i) => {
    out[a] = Math.max(1, each + (i < spare ? 1 : 0));
  });
  return out;
}
/** The sessions a week the counts add up to. */
export const perTotal = (per: Per): number => Object.values(per).reduce((t, v) => t + (v ?? 0), 0);
/**
 * Which activity takes the week's longer session (batch G). The running reference's rule first (race plans 6a,
 * contradiction 16): with Run picked, the long session is a run. Otherwise the activity with the most sessions a week,
 * and of two with as many, the first in the chips' order (Cycle, Swim, Row). Without counts, the first picked (as
 * before). Null with none of the four picked.
 */
export function longActOf(p: Pick<CardioPlan, 'acts' | 'per'>): Sport | null {
  const sports = p.acts.filter(isSport);
  if (!sports.length) return null;
  if (sports.includes('run')) return 'run';
  const per = p.per;
  if (!per) return sports[0] ?? null;
  return mostOf(per, sports);
}
/** The activity with the most left, ties in the chips' order; null when none has any. */
function mostOf(left: Per, among: readonly Sport[]): Sport | null {
  let best: Sport | null = null;
  for (const a of SPORT_ORDER)
    if (among.includes(a) && (left[a] ?? 0) > 0 && (best == null || (left[a] ?? 0) > (left[best] ?? 0))) best = a;
  return best;
}
/** C11 (R3): the week's totals, one entry per activity in the order met, never added across activities: its
 *  distance, and minutes from the sessions with a time and no distance. */
export function totalsBy(
  sessions: readonly (Pick<CardioSession, 'act' | 'km' | 'mins'> &
    Partial<Pick<CardioSession, 'name' | 'cls' | 'rw'>> & { walkStage?: true })[],
): { act: Activity; km: number; mins: number; name?: string; cls?: ClassKind; rw?: true }[] {
  const out: { act: Activity; km: number; mins: number; name?: string; cls?: ClassKind; rw?: true }[] = [];
  // Review of C8–C11: each Other by its name and each class by its kind, never added together. F4, L2: run/walk
  // sessions on their own line, never added to runs.
  const same = (x: (typeof out)[number], s: (typeof sessions)[number]): boolean =>
    x.act === s.act &&
    !!x.rw === !!(s.rw && s.act === 'run') &&
    (s.act === 'other' ? (x.name ?? '') === (s.name ?? '') : s.act === 'class' ? x.cls === (s.cls ?? 'other') : true);
  for (const x of sessions) {
    // The walking stage's sessions count as walks (readiness R5).
    const s = x.walkStage ? { ...x, act: 'walk' as const } : x;
    let t = out.find((y) => same(y, s));
    if (!t) {
      t = {
        act: s.act,
        km: 0,
        mins: 0,
        ...(s.act === 'other' && s.name ? { name: s.name } : {}),
        ...(s.act === 'class' ? { cls: s.cls ?? 'other' } : {}),
        ...(s.rw && s.act === 'run' ? { rw: true as const } : {}),
      };
      out.push(t);
    }
    if (s.km) t.km = Math.round((t.km + s.km) * 100) / 100;
    else if (s.mins) t.mins += s.mins;
  }
  return out;
}
/** A usual session made safe: one of minutes (5 to 300) or km (0.1 to 100), distance first. */
export function cleanUsual(raw: unknown): Usual | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>,
    out: Usual = {};
  for (const a of ['run', 'cycle', 'swim', 'row'] as const) {
    const v = r[a];
    if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
    const o = v as Record<string, unknown>,
      km = num(o.km, 0.1, 100),
      mins = num(o.mins, 5, 300);
    // To 0.01 km, as a distance typed in miles is kept (kmFrom), so it reopens as the same choice.
    if (km != null) out[a] = { km: Math.round(km * 100) / 100 };
    else if (mins != null) out[a] = { mins: Math.round(mins) };
  }
  return Object.keys(out).length ? out : undefined;
}
/** The days a suggested week can use (C10): the days on, and every set-day fixed session's day. */
export function daysOn(p: Pick<CardioPlan, 'days' | 'fixed'>): number[] {
  const on = new Set(p.days ?? [0, 1, 2, 3, 4, 5, 6]);
  for (const s of p.fixed) if (!s.any) on.add(s.day);
  return [...on].sort();
}
/** C9 (R9): New (on the ladder, or under 3 months of regular running), Some (3 to 12 months), Lots (a year or more). */
export type RunLevel = 'new' | 'some' | 'lots';
/** M7 (F2): the activities besides running that ask about your experience (experience.ts). */
export type AbilityAct = 'cycle' | 'swim' | 'row';
export const ABILITY_ACTS: readonly AbilityAct[] = ['cycle', 'swim', 'row'];
/** A ride's, swim's or row's experience as kept (design B, 1 Jan): today's answer (under or over 30 minutes, a swim
 *  400 m), the history and a break, the level they give and the day they were given. */
export interface Ability {
  ans: Today;
  hist: Hist;
  brk?: Break;
  level: RunLevel;
  from: string;
}
/** EX: no hard session in a new runner's first six weeks. */
export const NEW_NO_HARD_DAYS = 42;
/** Still in the easy weeks (experience.ts): New less than six weeks since the answers, or back after a break inside
 *  its easy weeks (4 or 6, running.md §1.9.2; exercise.md row 45). */
const easyStill = (level: RunLevel | undefined, from: string | undefined, back: number, monday: string): boolean =>
  !!from &&
  ((level === 'new' && diffD(monday, from) < NEW_NO_HARD_DAYS) || (back > 0 && diffD(monday, from) < back * 7));
/** An activity besides running still in its easy weeks this week: the week has no hard session. */
export const newAtSomething = (p: Pick<CardioPlan, 'acts' | 'ability'>, monday: string): boolean =>
  ABILITY_ACTS.some((a) => {
    const x = p.ability?.[a];
    return (
      p.acts.includes(a) && !!x && easyStill(x.level, x.from, backWeeks(a, expFromPlan(p as CardioPlan, a)), monday)
    );
  });
/** Running still in its easy weeks this week (New, or back after a break): no hard run. */
export const runEasyNow = (
  p: Pick<CardioPlan, 'runLevel' | 'runFrom' | 'runHist' | 'runBreak' | 'runAns'>,
  monday: string,
): boolean => easyStill(p.runLevel, p.runFrom, backWeeks('run', expFromPlan(p as CardioPlan, 'run')), monday);
/** The easy weeks an activity has left from `monday` (0 when none: New's six, or a returner's four or six), which a
 *  goal plan keeps its hard sessions out of. */
export function easyWeeksFor(p: CardioPlan, act: Sport, monday: string): number {
  if (act === 'run') return runEasyWeeksFrom(p, monday);
  const x = p.ability?.[act];
  if (!x) return 0;
  const weeks = x.level === 'new' ? NEW_NO_HARD_DAYS / 7 : backWeeks(act, expFromPlan(p, act));
  return Math.max(0, Math.ceil((weeks * 7 - diffD(monday, x.from)) / 7));
}
/** The easy weeks a returner's running has left from `monday` (0 when none): a goal plan keeps its hard runs out of
 *  them. */
export function runEasyWeeksFrom(
  p: Pick<CardioPlan, 'runLevel' | 'runFrom' | 'runHist' | 'runBreak' | 'runAns'>,
  monday: string,
): number {
  if (!p.runFrom) return 0;
  const back = backWeeks('run', expFromPlan(p as CardioPlan, 'run')),
    weeks = p.runLevel === 'new' ? NEW_NO_HARD_DAYS / 7 : back;
  return Math.max(0, Math.ceil((weeks * 7 - diffD(monday, p.runFrom)) / 7));
}
export const MAX_FIXED = 7;
/** A new plan: running, three sessions a week, nothing fixed, a 30-minute easy session and a 45-minute long one. */
export function defaultCardio(today: string): CardioPlan {
  return {
    from: wkStart(today),
    acts: ['run'],
    perWeek: 3,
    fixed: [],
    easyMins: 30,
    longMins: 45,
    cadence: DEFAULT_CADENCE,
    noHardBeforeLegs: true,
    noHardAfterLegs: true,
  };
}

/** Hard: intervals, tempo, hills, or a hard class (counted against the weekly hard sessions, research §2.3). */
export const isHard = (s: Pick<CardioSession, 'act' | 'type' | 'cls'>): boolean =>
  s.act === 'class'
    ? HARD_CLASSES.includes(s.cls ?? 'other')
    : s.act === 'walk'
      ? false
      : s.type === 'tempo' || s.type === 'intervals' || s.type === 'hills';
/** A key session: a hard one or the long one. Two of these on days in a row are a clash (research §2.8). */
export const isKey = (s: Pick<CardioSession, 'act' | 'type' | 'cls'>): boolean =>
  isHard(s) || (s.act !== 'class' && !isExtraAct(s.act) && s.type === 'long');
/** Whether it loads the legs, for the legs rules: everything but swimming and easy classes. */
export const loadsLegs = (s: Pick<CardioSession, 'act' | 'type' | 'cls'>): boolean =>
  s.act === 'class' ? isHard(s) : s.act !== 'swim';
/** Hard sessions a week: one with two to four sessions, two with five or more, none with one (research §2.3). */
export const hardBudget = (perWeek: number): number => (perWeek <= 1 ? 0 : perWeek >= 5 ? 2 : 1);

/* ---------- the week ---------- */
/** A heavy legs day: its weekday, and the time it usually starts, if known. */
export interface LegsDay {
  day: number;
  at?: string;
}
/** The longest session logged in the 30 days before the week, in minutes and in km (each when known), and the same
 *  for each activity (running batch 1: each activity has its own step and longest). */
export interface Longest {
  mins?: number;
  km?: number;
  by?: Partial<Record<Activity, { mins?: number; km?: number }>>;
}
export interface WeekInput {
  plan: CardioPlan;
  /** Any day of the week to plan. */
  date: string;
  legs?: readonly LegsDay[];
  /** From the logs: nothing suggested goes past 1.1 × the longest session in the last 30 days (research §2.5 [17]). */
  longest?: Longest | null;
  /** Sessions already in the week from an earlier plan (the plan changed mid-week, L4 r1 #1): kept as they are and
   *  counted for every rule and the hard budget, but not returned. */
  locked?: readonly CardioSession[];
  /** Weekdays nothing new can go on (the days of the week before the plan changed). */
  closed?: readonly number[];
  /** Batch G (open point 3; G5): the days you could do cardio without weights, which a goal plan's fourth session may take
   *  (all seven when left out). */
  free?: readonly number[];
  /** Set-up audit W13 (1 Jan): a first week whose usual week has no hard session gets none either (no "Interval
   *  ride" on day one that Your week never showed). */
  noHard?: boolean;
}
export interface Planned extends CardioSession {
  date: string;
  fixed: boolean;
  hard: boolean;
  key: boolean;
  /** An easier week's shorter version. */
  easier: boolean;
  /** What to do, in a few words: "35 min, chatty pace", "6 × 400 m, 90 s rest". */
  desc: string;
  /** On the same day as heavy legs: keep 3 hours between them. */
  sameDayLegs?: true;
  /** A fixed session longer than the cap (capOf), and a smaller step to take this week. */
  over?: { mins?: number; km?: number };
  /** Running batch 1 (Q11): a run more than double the longest run in the last 30 days, that longest, and the usual
   *  next step (the 10% one). Size only: never a block. */
  double?: { longest: number; next: number; unit: 'km' | 'min' };
  /** A run/walk session on the walking stage (readiness R5): named and counted as a brisk walk. */
  walkStage?: true;
}
export interface CardioWeek {
  monday: string;
  block: number;
  week: number;
  easier: boolean;
  /** Monday to Sunday. */
  sessions: Planned[];
  hard: number;
  totals: { mins: number; km: number };
  /** Race plans 6a, E1: the activity the hard session went to because the long session is a run (ride, row, swim). */
  hardTo?: Sport;
  /** E2 (R10): runs left out of a suggested week, each on the day it would have taken: the run it would sit next to
   *  (or, with some running, the end of the two in a row), and a day turned off that would take it (null: none). */
  r10?: { day: number; next: number; add: number | null }[];
  /** Q5 (G5): a hard session made easy because the only day it fitted was a legs day: the easy session's day and
   *  activity, the hard type it was, and that legs day. Planned sessions only: your own are never changed. */
  legsEasy?: { day: number; act: Activity; was: SessionType; legs: number }[];
  /** Your own week's any-day sessions with no day left in a whole week (every day taken), said, never dropped
   *  quietly. */
  unplaced?: { id: string; act: Activity; type: SessionType; cls?: ClassKind }[];
}
/** The single-session cap: 10% more than the longest in the last 30 days, rounded down, or 5 minutes (a run 0.5 km)
 *  more where that is larger (running.md row 6; final review S2). */
export const SESSION_CAP = 1.1;
/** Whether an easier week shortens fixed sessions by itself. C14 (owner, R5; Fable's section 3): no. A fixed session
 *  with an amount is offered shorter on a card (cardiocards.ts) and shortened only for the week it was accepted. */
export const EASIER_SHORTENS_FIXED = false;
/** A session's cap from the longest: minutes 10% or 5 more, whichever is larger (to 5 minutes where used); a run's
 *  distance 10% or 0.5 km more, whichever is larger, to 0.1 km (never below the 10% figure, L1 review M1); other
 *  distances 10% to 0.1 km. Without an activity, as a run's. */
const capOf = (longest: Longest | null | undefined, act?: Activity): { mins: number; km: number } => ({
  mins: longest?.mins ? Math.max(Math.floor(longest.mins * SESSION_CAP), longest.mins + 5) : Number.POSITIVE_INFINITY,
  km: !longest?.km
    ? Number.POSITIVE_INFINITY
    : act && act !== 'run'
      ? Math.floor(longest.km * SESSION_CAP * 10) / 10
      : Math.floor(Math.max(longest.km * SESSION_CAP, longest.km + 0.5) * 10) / 10,
});
/** Mondays first: the order a week is shown and filled in. */
export const WEEK_ORDER: readonly number[] = [1, 2, 3, 4, 5, 6, 0];
const next = (d: number): number => (d + 1) % 7;
const prev = (d: number): number => (d + 6) % 7;
const round5 = (m: number): number => Math.max(5, Math.floor(m / 5) * 5);
/** The cap in whole minutes, to 5 minutes where it is at least that. */
const capMins = (c: number): number =>
  c === Number.POSITIVE_INFINITY ? c : c >= 5 ? Math.floor(c / 5) * 5 : Math.floor(c);
/** The shortest a hard session can be: two repeats of its format, or 10 minutes of tempo, with the warm-up and
 *  cool-down. A hard session that can't fit under the cap is suggested as an easy one instead. */
function shortest(s: Pick<CardioSession, 'type' | 'fmt'>): number {
  if (s.type === 'tempo') return 10 + WARM_UP + COOL_DOWN;
  return intervalMins(s.type === 'hills' ? 'hills' : (s.fmt ?? 'i4x4'), 2);
}
const roundKm = (k: number): number => Math.max(0.5, Math.floor(k * 2) / 2);
/** An easier week's distance: runs and rides to the half km, swims and rows to 50 m (running batch 1 review). */
const easierKm = (act: Activity, k: number): number =>
  act === 'swim' || act === 'row'
    ? Math.max(0.05, Math.floor(k * EASIER_VOLUME * 20) / 20)
    : roundKm(k * EASIER_VOLUME);

/** Preferred days for each slot (research §2.4): the hard session on Tuesday, a second hard one (tempo) on Thursday,
 *  the long one on Saturday, easy ones midweek. Tried in turn; the first that breaks no rule is used. */
const PREFER: Record<'hard1' | 'hard2' | 'long' | 'easy', readonly number[]> = {
  hard1: [2, 3, 4, 1, 5, 0, 6],
  hard2: [4, 3, 5, 2, 1, 0, 6],
  long: [6, 0, 5, 3, 4, 2, 1],
  easy: [4, 3, 1, 5, 2, 0, 6],
};

/** Whether a key session on `day` breaks a rule, with the sessions already in the week. `sameDay`: allow a legs day
 *  itself (stacking is acceptable 3 hours apart, research §2.8), only when nowhere else fits. `nextToLegs`: the day
 *  before or after legs is allowed whatever the legs switches say (the longer one on the day the person asked for). */
function keyAllowed(
  plan: CardioPlan,
  week: readonly Pick<CardioSession, 'day' | 'act' | 'type' | 'cls'>[],
  legs: ReadonlySet<number>,
  s: Pick<CardioSession, 'act' | 'type' | 'cls'>,
  day: number,
  sameDay: boolean,
  nextToLegs = false,
  /** Also keep a long session off the day before legs (tried first: Tom, 1 Jan, it is a soft note, not a rule). */
  strict = false,
): boolean {
  if (week.some((x) => x.day === day)) return false;
  if (week.some((x) => isKey(x) && (x.day === next(day) || x.day === prev(day)))) return false;
  if (loadsLegs(s)) {
    if (!nextToLegs && plan.noHardBeforeLegs && (strict || isHard(s)) && legs.has(next(day))) return false;
    if (!nextToLegs && plan.noHardAfterLegs && legs.has(prev(day))) return false;
    if (!sameDay && legs.has(day)) return false;
  }
  return true;
}
/** The rules a key session on a day breaks, as clashes (for fixed sessions, which are never moved by themselves). */
/** C7: 'legs-same-day' is a legs day on a fixed key day that loads the legs, whatever the times ('too-close', the
 *  same with both times under 3 hours apart, is no longer made; kept so an older card still reads). */
export type ClashKind = 'back-to-back' | 'before-legs' | 'after-legs' | 'too-close' | 'legs-same-day';
export interface Clash {
  kind: ClashKind;
  /** The session to change, and the other session or legs day it clashes with. */
  id: string;
  day: number;
  other: number;
  otherId?: string;
  /** A day it could move to that breaks no rule (midweek first), or null. */
  moveTo: number | null;
  /** Whether making it easy is offered (not for a class). */
  canEase: boolean;
}

/** The primary activity for suggestions: the first chosen that isn't a class. */
const primary = (plan: CardioPlan): Sport | null => plan.acts.find(isSport) ?? null;

/** A distance in a session's own unit: swims and rows in metres, runs and rides in km. */
export const distText = (act: Activity, km: number): string =>
  act === 'swim' || act === 'row' ? `${Math.round(km * 1000)} m` : `${km} km`;
/** A session's numbers and words for its week: an easier week shortens it, and a suggestion never goes past the cap. */
function detail(
  s: CardioSession,
  o: {
    easier: boolean;
    fixed: boolean;
    plan: CardioPlan;
    cap: { mins: number; km: number };
    own?: boolean;
    /** C14: a fixed session accepted shorter for this week. */
    taken?: boolean;
  },
): Pick<Planned, 'mins' | 'km' | 'fmt' | 'desc' | 'over' | 'walkStage'> {
  const { fixed, plan, cap } = o,
    easier = o.easier && (!fixed || EASIER_SHORTENS_FIXED || !!o.taken),
    out: Pick<Planned, 'mins' | 'km' | 'fmt' | 'desc' | 'over' | 'walkStage'> = { desc: '' };
  const scale = (m: number): number => (easier ? round5(m * EASIER_VOLUME) : m),
    scaleKm = (k: number): number => (easier ? easierKm(s.act, k) : k);
  if (s.act === 'class') {
    if (s.mins) out.mins = s.mins;
    out.desc = isHard(s) ? 'Hard class' : 'Easy class';
    return out;
  }
  // C8: a walk or an Other is as the person set it, never shortened in an easier week.
  if (isExtraAct(s.act)) {
    if (s.mins) out.mins = s.mins;
    out.desc = s.mins ? `${s.mins} min, ${isHard(s) ? 'hard' : 'easy'}` : isHard(s) ? 'Hard' : 'Easy';
    return out;
  }
  // A run/walk session: the ladder's stage, never cut in an easier week (it holds its stage instead).
  if (s.rw) {
    const st = plan.rw?.stage ?? 1;
    out.mins = stageMins(st);
    // Walkthrough M1: the length first, as Your week and Your first week say it ("Run/walk · 36 min, walks included"),
    // then the stage's run and walk minutes.
    out.desc =
      clampStage(st) === 0
        ? `${stageName(st)}: ${blockText(st)}`
        : `${hm(out.mins)}, walks included · ${stageName(st)}: ${blockText(st)}`;
    if (clampStage(st) === 0) out.walkStage = true;
    return out;
  }
  if (s.type === 'intervals' || s.type === 'hills') {
    const k: IntervalKey = s.type === 'hills' ? 'hills' : (s.fmt ?? 'i4x4');
    let reps = easier ? easierReps(INTERVALS[k].reps) : INTERVALS[k].reps;
    // Shorter until it fits the cap (a suggestion only), keeping at least two repeats.
    while (!fixed && reps > 2 && intervalMins(k, reps) > cap.mins) reps--;
    out.fmt = k;
    out.mins = intervalMins(k, reps);
    out.desc = intervalText(k, reps);
    return out;
  }
  // Your own week's hard effort is what it says (a tick stays a tick).
  if (s.type === 'tempo' && !o.own) {
    let t = easier ? 15 : 20;
    while (!fixed && t > 10 && t + WARM_UP + COOL_DOWN > cap.mins) t -= 5;
    out.mins = t + WARM_UP + COOL_DOWN;
    out.desc = `${t} min steady but hard, short phrases only`;
    return out;
  }
  // Your own week (running batch 1): only what the session says; a session with neither is just a tick. C11: a
  // suggested easy session is the activity's usual one, and the long one never shorter than it.
  const u = !fixed && isSport(s.act) ? plan.usual?.[s.act] : undefined,
    // Review of C8–C11: by distance too, the long session is never shorter than the usual one (none set before).
    longKm =
      s.type === 'long' && !fixed && ((s.act === 'run' && plan.longKm) || u?.km)
        ? Math.max(s.act === 'run' ? (plan.longKm ?? 0) : 0, u?.km ?? 0)
        : null,
    easyKm = s.type === 'easy' && u?.km ? u.km : null;
  const base = o.own
    ? s.mins
    : s.type === 'long'
      ? (s.mins ?? (s.km || longKm ? undefined : Math.max(plan.longMins, u?.mins ?? 0)))
      : s.type === 'recovery'
        ? (s.mins ?? Math.min(20, u?.mins ?? plan.easyMins))
        : (s.mins ?? (easyKm ? undefined : (u?.mins ?? plan.easyMins)));
  const km = o.own ? s.km : (s.km ?? longKm ?? easyKm ?? undefined);
  if (base != null) {
    const m = scale(base);
    out.mins = fixed ? m : Math.min(m, capMins(cap.mins));
    if (fixed && m > cap.mins) out.over = { mins: capMins(cap.mins) };
  }
  if (km != null) {
    const k = scaleKm(km);
    out.km = fixed ? k : Math.min(k, cap.km);
    if (fixed && k > cap.km) out.over = { ...out.over, km: cap.km };
  }
  const len =
    [out.km != null ? distText(s.act, out.km) : '', out.mins != null ? `${out.mins} min` : ''].filter(Boolean)[0] ?? '';
  const pace = s.type === 'recovery' ? 'very easy' : s.type === 'tempo' ? 'hard effort' : 'chatty pace';
  out.desc = len ? `${len}, ${pace}` : pace;
  return out;
}

/**
 * The week's sessions: the fixed ones as the person set them, and the rest suggested (research §2.3 to §2.5):
 * - about 80% easy: one hard session with two to four sessions a week, two with five or more (fixed ones count);
 * - one long session a week;
 * - no key sessions (hard or long) on days in a row, none the day before heavy legs (the toggle) or the day after them,
 *   and on a legs day itself only when nowhere else fits (3 hours apart). A slot that can't go anywhere without
 *   breaking a rule becomes an easy session; nothing suggested ever breaks one;
 * - 4 build weeks and 1 easier week by default (about a quarter less, the hard session shorter), repeating;
 * - nothing suggested longer than 1.1 × the longest session in the last 30 days.
 * Fixed sessions are never moved or changed (an easier week shortens them, as it does the rest); clashes() names what
 * they break, for the coach's cards.
 */
export function weekPlan(input: WeekInput): CardioWeek {
  const plan = input.plan,
    w = plan.goal ? goalWeek(input, plan.goal) : plan.own ? ownWeek(input) : suggestWeek(input);
  if (plan.at || plan.atWeekend)
    w.sessions = w.sessions.map((s) => {
      const at = cardioAtOn(plan, s.day);
      return at && takesCardioTime(plan, s) ? { ...s, at } : s;
    });
  return w;
}
/** The Cardio start time on a weekday: the weekend one on a Saturday or Sunday while it differs ('' any time), else
 *  `at` ('' none). */
export const cardioAtOn = (plan: Pick<CardioPlan, 'at' | 'atWeekend'>, day: number): string =>
  timeOnDay(plan.at, plan.atWeekend, day);
/**
 * Whether a session takes the plan's Cardio start time (batch D; its review, must-fix 1): only one with no time of its
 * own. In a suggested week, the sessions the plan suggests (set sessions keep theirs); in a goal plan, its runs (not
 * the race, nor your other sessions beside it); in your own week, every listed session but a class (a timetable's) —
 * walks and Others (a match) never.
 */
export function takesCardioTime(plan: CardioPlan, s: Planned): boolean {
  if (s.at || isExtraAct(s.act)) return false;
  if (plan.goal) return /^g\d$/.test(s.id) || s.id === FOURTH_ID;
  if (plan.own) return s.act !== 'class';
  return !s.fixed;
}
/**
 * Whether a session that takes the Cardio start time can land on a Saturday or Sunday (31 Dec, review: as study's
 * weekend time goes with its last weekend day). A goal plan: its run days, or any day with a fourth easy session picked;
 * your own week: a listed session that takes it on a weekend day or on any day; a suggested week: the days you could do
 * cardio (`avail`, settings' cardioAvail: Tom, 31 Dec, the switch follows them, not the days this week's sessions
 * landed on), else its days (none kept: all seven), with a weekday among them too (weekend days only: the start time
 * is the weekends' already).
 */
export function weekendStart(plan: CardioPlan, avail?: readonly number[]): boolean {
  if (plan.goal) return goalWeekend(plan.goal);
  // As takesCardioTime has it for your own week: no time of its own, not a class, walk or Other.
  if (plan.own)
    return plan.fixed.some((s) => !s.at && !isExtraAct(s.act) && s.act !== 'class' && (!!s.any || weekendDay(s.day)));
  return weekAndWeekend(avail ?? plan.days ?? [0, 1, 2, 3, 4, 5, 6]);
}
/** A goal plan's sessions that take the Cardio start time can land at a weekend: a Saturday or Sunday run day, or a
 *  fourth easy session picked (it takes any free day). */
export const goalWeekend = (g: Goal): boolean => g.days.some(weekendDay) || (!!g.fourth && g.fourth !== 'none');
/** A suggested week (weekPlan without a goal or your own week). */
function suggestWeek(input: WeekInput): CardioWeek {
  const plan = input.plan,
    bw = blockWeek(plan.from, input.date, plan.cadence),
    monday = bw.monday,
    easier = bw.easier,
    legs = new Set((input.legs ?? []).map((l) => l.day)),
    cap = capOf(input.longest),
    // O5: the set sessions on the days this week has them (Move… just this week), for everything below.
    wk = { ...plan, fixed: weekFixed(plan, monday) },
    // Batch G: each activity's own count (set sessions on top), when there are counts.
    per = cleanPer(plan.per, plan.acts),
    // C10: never more sessions than days that can take one (R14: never two in a day).
    n = Math.min(
      7,
      Math.max(1, Math.round(per ? perTotal(per) + plan.fixed.slice(0, MAX_FIXED).length : plan.perWeek)),
      daysOn(wk).length,
    ),
    closed = new Set(input.closed ?? []),
    // C10: days turned off take no suggestion (fixed sessions keep theirs).
    off = new Set([0, 1, 2, 3, 4, 5, 6].filter((d) => !daysOn(wk).includes(d))),
    // A fixed session on a closed day wasn't in place that day.
    fixed = wk.fixed.slice(0, MAX_FIXED).filter((s) => !closed.has(s.day)),
    // C8: walks and Others, outside sessions a week; an Other takes its day, a walk never does.
    xs = extraSessions(plan.extra ?? []).filter((s) => !closed.has(s.day));
  const locked = (input.locked ?? []).map((s) => ({ ...s })),
    isLocked = new Set<CardioSession>(locked);
  const week: CardioSession[] = [...locked, ...fixed.map((s) => ({ ...s }))];
  const rules = (): CardioSession[] => ruleList(week, xs),
    open = (d: number): boolean => !closed.has(d) && !off.has(d) && !rules().some((x) => x.day === d);
  // Batch G: what each activity still has to place, with counts: less what the days before a mid-week change already
  // had of it (review, S3), so the week as a whole keeps the counts.
  const left: Per | null = per ? { ...per } : null;
  if (left)
    for (const s of locked)
      if (isSport(s.act) && !(s as Partial<Planned>).fixed && (left[s.act] ?? 0) > 0)
        left[s.act] = (left[s.act] ?? 0) - 1;
  const act = primary(plan),
    // C9 (R11, EX): on the run/walk start every suggested run is a run/walk session, with no long run and no hard
    // session; a new runner has no hard session for the first six weeks. Only for a week with runs.
    runs = plan.acts.includes('run'),
    onLadder = runs && !!plan.rw,
    newRunner = runs && runEasyNow(plan, monday);
  let hardTo: Sport | undefined;
  const r10: NonNullable<CardioWeek['r10']> = [];
  const legsEasy: NonNullable<CardioWeek['legsEasy']> = [];
  if (act) {
    let free = n - week.filter((x) => !isExtraAct(x.act)).length;
    // M7 (F2): new to riding, swimming or rowing holds hard sessions back the same way.
    const budget = input.noHard || onLadder || newRunner || newAtSomething(plan, monday) ? 0 : hardBudget(n),
      fixedHard = rules().filter(isHard).length,
      slots: ('hard1' | 'hard2' | 'long' | 'easy')[] = [];
    if (
      free > 0 &&
      n >= 2 &&
      !plan.noLong &&
      !(onLadder && act === 'run') &&
      !week.some((s) => s.act !== 'class' && s.type === 'long')
    )
      slots.push('long');
    for (let h = fixedHard; h < budget && slots.length < free; h++) slots.push(h === 0 ? 'hard1' : 'hard2');
    while (slots.length < free) slots.push('easy');
    // Race plans 6a, E1 (contradiction 16): with running picked, the long session is a run, and with a long run the
    // hard session goes to the first other activity picked, in a fixed order: ride, row, swim.
    // Batch G: with counts the long session goes by longActOf (a run with Run picked, else the activity with the most
    // sessions), and the hard one to the first of ride, row and swim with a session left, else the activity with the
    // most left.
    const longAct: Sport = runs ? 'run' : left ? (longActOf({ acts: plan.acts, per: left }) ?? act) : act,
      other =
        runs && slots.includes('long')
          ? HARD_ORDER.find((a) => plan.acts.includes(a) && (!left || (left[a] ?? 0) > 0))
          : undefined,
      hardAct = (): Sport =>
        left
          ? ((runs && slots.includes('long') ? HARD_ORDER.find((a) => (left[a] ?? 0) > 0) : undefined) ??
            mostOf(left, SPORT_ORDER) ??
            act)
          : (other ?? act);
    // E2 (R10): a new runner never has a suggested run next to a run; some running, never three run days in a row.
    const level = runs ? plan.runLevel : undefined,
      runOn = (d: number): boolean => rules().some((x) => x.day === d && x.act === 'run'),
      nextTo = (d: number): number | null => {
        if (level === 'new') return runOn(prev(d)) ? prev(d) : runOn(next(d)) ? next(d) : null;
        if (level === 'some') {
          if (runOn(prev(d)) && runOn(prev(prev(d)))) return prev(d);
          if (runOn(prev(d)) && runOn(next(d))) return next(d);
          if (runOn(next(d)) && runOn(next(next(d)))) return next(d);
        }
        return null;
      },
      runFits = (x: Pick<CardioSession, 'act'>, d: number): boolean => x.act !== 'run' || nextTo(d) == null;
    let easyNo = 0;
    for (const slot of slots) {
      if (free <= 0) break;
      // With counts, nothing past them: an activity whose sessions the days before a change already had gets no more
      // (review, S3), the long one included.
      if (left && (mostOf(left, SPORT_ORDER) == null || (slot === 'long' && (left[longAct] ?? 0) <= 0))) continue;
      const s: CardioSession =
        slot === 'long'
          ? { id: '', day: 0, act: longAct, type: 'long' }
          : slot === 'easy'
            ? {
                id: '',
                day: 0,
                act: left ? (mostOf(left, SPORT_ORDER) ?? act) : easyAct(plan, act, easyNo),
                type: 'easy',
              }
            : { id: '', day: 0, act: hardAct(), type: slot === 'hard1' ? 'intervals' : 'tempo' };
      let day: number | undefined;
      const easyDay = (): number | undefined => {
        // Batch G: with counts, the activity keeps its count; where it can't go (a run next to a run, R10), another
        // with a session left goes there instead, most left first, and the run waits for a day that takes it.
        if (left) {
          const me = s.act as Sport,
            cands = [
              me,
              ...SPORT_ORDER.filter((a) => a !== me && (left[a] ?? 0) > 0).sort(
                (a, b) => (left[b] ?? 0) - (left[a] ?? 0),
              ),
            ];
          for (const a of cands) {
            const d = PREFER.easy.find((x) => open(x) && runFits({ act: a }, x));
            if (d != null) {
              s.act = a;
              return d;
            }
          }
          if (cands.includes('run')) s.act = 'run';
          return undefined;
        }
        const d = PREFER.easy.find((x) => open(x) && runFits(s, x));
        if (d != null || s.act !== 'run') return d;
        // E2: a run that can't fit goes to another activity picked, if there is one.
        const alt = plan.acts.filter(isSport).find((a) => a !== 'run');
        if (alt) {
          s.act = alt;
          return PREFER.easy.find(open);
        }
        return undefined;
      };
      if (slot === 'easy') day = easyDay();
      else {
        const ok =
          (nextToLegs = false, strict = false) =>
          (d: number): boolean =>
            !closed.has(d) &&
            !off.has(d) &&
            keyAllowed(plan, rules(), legs, s, d, false, nextToLegs, strict) &&
            runFits(s, d);
        // The day picked for the longer session is tried first (Your week, 27 Dec). An answer the person gave, so the
        // legs switches (on by default, never chosen) don't move it off that day (F3, H3: the long run was dropped);
        // Your week says it is next to legs. Every other rule still holds there. Never on a legs day (G5, Q5: §2.8.6, a
        // leg session and a hard run or ride should not share a day): with nowhere else, an easy session (below).
        const asked = slot === 'long' ? plan.longDay : undefined,
          order = asked != null ? [asked, ...PREFER.long.filter((x) => x !== asked)] : PREFER[slot];
        day = (asked != null && ok(true)(asked) ? asked : undefined) ?? order.find(ok(false, true)) ?? order.find(ok());
        // Nowhere for it without breaking a rule: an easy session instead (batch G: of the same activity, with counts).
        if (day == null) {
          // A hard one kept only off a legs day (Q5): said, with the legs day it would have shared.
          const hard = slot !== 'long' ? s.type : null,
            onLegs =
              hard && isHard(s)
                ? order.find(
                    (d) =>
                      legs.has(d) &&
                      !closed.has(d) &&
                      !off.has(d) &&
                      keyAllowed(plan, rules(), legs, s, d, true) &&
                      runFits(s, d),
                  )
                : undefined;
          s.type = 'easy';
          if (!left) s.act = easyAct(plan, act, easyNo);
          day = easyDay();
          if (hard && onLegs != null && day != null) legsEasy.push({ day, act: s.act, was: hard, legs: onLegs });
        }
      }
      if (day == null) {
        // E2: a run left out says so on the day it would have taken, with a day turned off that would take it.
        const at = s.act === 'run' ? PREFER.easy.find(open) : undefined,
          by = at != null ? nextTo(at) : null;
        if (at != null && by != null) {
          if (!r10.some((x) => x.day === at))
            r10.push({
              day: at,
              next: by,
              add:
                PREFER.easy.find(
                  (x) => off.has(x) && !closed.has(x) && !rules().some((y) => y.day === x) && runFits(s, x),
                ) ?? null,
            });
          // The other slots may still fit (another activity, or a day the rule allows).
          continue;
        }
        break;
      }
      s.day = day;
      s.id = `s${day}`;
      if (s.type === 'intervals') s.fmt = formatFor(s.act, bw.block);
      // Too long for the cap even at its shortest: an easy session on the same day.
      if (isHard(s) && shortest(s) > cap.mins) {
        s.type = 'easy';
        if (!left) s.act = easyAct(plan, act, easyNo);
        delete s.fmt;
      }
      if (isHard(s) && other && s.act === other) hardTo = other;
      else if (left && isHard(s) && runs && slots.includes('long') && s.act !== 'run' && isSport(s.act)) hardTo = s.act;
      if (s.type === 'easy') easyNo++;
      if (onLadder && s.act === 'run') {
        s.type = 'easy';
        s.rw = true;
      }
      week.push(s);
      if (left && isSport(s.act)) left[s.act] = Math.max(0, (left[s.act] ?? 0) - 1);
      free--;
    }
    // With five or more sessions, the first suggested easy one after the long session is a recovery session (research
    // §2.4: Monday recovery after Saturday's long run).
    const long = week.find((x) => x.act !== 'class' && x.type === 'long');
    if (n >= 5 && long)
      for (let k = 1; k < 7; k++) {
        const s = week.find((x) => x.day === (long.day + k) % 7);
        if (s && !isLocked.has(s) && s.id.startsWith('s') && s.type === 'easy') {
          s.type = 'recovery';
          break;
        }
      }
  }
  const sessions = [...week, ...xs]
    .filter((s) => !isLocked.has(s))
    .map((s): Planned => {
      const isFixed = !s.id.startsWith('s'),
        d = addD(monday, (s.day + 6) % 7),
        // C14: a fixed session is shorter in an easier week only when that was accepted for the week.
        taken = isFixed && !!plan.shorter?.includes(`${monday}:${s.id}`),
        shorter = easier && (!isFixed || EASIER_SHORTENS_FIXED || taken),
        x: Planned = {
          ...s,
          date: d,
          fixed: isFixed,
          hard: isHard(s),
          key: isKey(s),
          easier: shorter,
          // Set-up audit W11 (1 Jan): a set session is the person's own, as your own week's are: only the length it was
          // given, no prescription ("Tempo swim · 35 min" for a club swim with no length).
          ...detail(s, { easier, fixed: isFixed, plan, cap, taken, ...(isFixed ? { own: true } : {}) }),
        };
      if (legs.has(s.day) && isKey(s) && loadsLegs(s)) x.sameDayLegs = true;
      return x;
    })
    .filter((x) => !beforeRuns(plan, x))
    .sort((a, b) => WEEK_ORDER.indexOf(a.day) - WEEK_ORDER.indexOf(b.day));
  const totals = sessions.reduce(
    (t, s) => ({ mins: t.mins + (s.mins ?? 0), km: Math.round((t.km + (s.km ?? 0)) * 10) / 10 }),
    { mins: 0, km: 0 },
  );
  return {
    monday,
    block: bw.block,
    week: bw.week,
    easier,
    sessions,
    hard: sessions.filter((s) => s.hard).length,
    totals,
    ...(hardTo && sessions.some((x) => x.hard && x.act === hardTo) ? { hardTo } : {}),
    ...(r10.length ? { r10 } : {}),
    ...(legsEasy.length ? { legsEasy } : {}),
  };
}
/** E1: the activity a suggested hard session goes to when the long session is a run: the first picked, in this order. */
const HARD_ORDER: readonly Sport[] = ['cycle', 'row', 'swim'];
/** "Start now" (review of C12–C16): running starts today after all; the six easy weeks count from today. */
export function startRunsNow(plan: CardioPlan, today: string): CardioPlan {
  const { runStart: _r, ...rest } = structuredClone(plan);
  // F4: a goal plan waiting for running to start starts this week instead.
  if (rest.goal && rest.goal.start > wkStart(today)) rest.goal = { ...rest.goal, start: wkStart(today) };
  return { ...rest, ...(plan.runFrom ? { runFrom: today } : {}) };
}
/** C15: a run before the plan's runStart, left out of the week. */
const beforeRuns = (plan: Pick<CardioPlan, 'runStart'>, x: Pick<Planned, 'act' | 'date'>): boolean =>
  !!plan.runStart && x.act === 'run' && x.date < plan.runStart;
/** A kept session's easier-week length, as "7.5 km" or "45 min" (running batch 1, Q5), or null with no amount. */
export function shorterText(s: Pick<CardioSession, 'act' | 'km' | 'mins'>): string | null {
  if (s.act === 'class') return null;
  if (s.km) return distText(s.act, easierKm(s.act, s.km));
  if (s.mins) return `${round5(s.mins * EASIER_VOLUME)} min`;
  return null;
}
/** The plan with a kept session shorter in one easier week (the accepted offer). Null when it isn't there. */
export function shorterIn(plan: CardioPlan, monday: string, id: string): CardioPlan | null {
  if (!plan.fixed.some((x) => x.id === id)) return null;
  const key = `${monday}:${id}`,
    out = structuredClone(plan);
  out.shorter = [...new Set([...(plan.shorter ?? []), key])].sort().slice(-20);
  return out;
}
/** O5: the weekdays set sessions are moved to in the week starting `monday` (Move… just this week), by id. */
function movedIn(plan: Pick<CardioPlan, 'moved'>, monday: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const k of plan.moved ?? []) {
    const [m, id, wd] = k.split(':');
    if (m === monday && id) out.set(id, Number(wd));
  }
  return out;
}
/**
 * O5: the plan's set sessions as the week starting `monday` has them: one moved just this week on its new day, before
 * any rule or clash check reads the week. Never two in a day: a move onto a day another set session holds that week,
 * or one of `taken` (another session already there, by id), is left on its usual day. Any-day sessions never move.
 */
export function weekFixed(
  plan: Pick<CardioPlan, 'fixed' | 'moved'>,
  monday: string,
  taken: readonly Pick<CardioSession, 'id' | 'day'>[] = [],
): CardioSession[] {
  const to = movedIn(plan, monday);
  if (!to.size) return plan.fixed;
  const day = new Map(plan.fixed.map((s) => [s, !s.any && to.has(s.id) ? (to.get(s.id) as number) : s.day]));
  // Back to the usual day while a move lands on a day held, until none does (each round puts one back, at most 7).
  for (let k = 0; k <= plan.fixed.length; k++) {
    const clash = plan.fixed.find(
      (s) =>
        day.get(s) !== s.day &&
        (plan.fixed.some((x) => x !== s && !x.any && day.get(x) === day.get(s)) ||
          taken.some((x) => x.id !== s.id && x.day === day.get(s))),
    );
    if (!clash) break;
    day.set(clash, clash.day);
  }
  return plan.fixed.map((s) => (day.get(s) === s.day ? s : { ...s, day: day.get(s) as number }));
}
/** O5: the plan with a set session moved to `day` in the week starting `monday` only, replacing any move it had that
 *  week; its usual day (or null) takes the move away ("Back to Friday"). Null when it isn't a set session or the day
 *  isn't a weekday. */
export function moveIn(plan: CardioPlan, monday: string, id: string, day: number | null): CardioPlan | null {
  const s = plan.fixed.find((x) => x.id === id && !x.any);
  if (!s || (day != null && !(Number.isInteger(day) && day >= 0 && day <= 6))) return null;
  const out = structuredClone(plan),
    rest = (plan.moved ?? []).filter((k) => !k.startsWith(`${monday}:${id}:`)),
    list = day == null || day === s.day ? rest : [...rest, `${monday}:${id}:${day}`].sort().slice(-20);
  if (list.length) out.moved = list;
  else delete out.moved;
  return out;
}
/** O5: the plan's moves (`moved`) kept only for sessions that are the same as in `was` (set-up saving its list: a
 *  session removed, or changed, or another added under its id, takes no move with it). */
export function keepMoves(was: Pick<CardioPlan, 'fixed'> | null, next: CardioPlan): CardioPlan {
  if (!next.moved) return next;
  const same = (id: string): boolean => {
      const a = was?.fixed.find((x) => x.id === id),
        b = next.fixed.find((x) => x.id === id);
      return !!a && !!b && JSON.stringify(cleanSession(a)) === JSON.stringify(cleanSession(b));
    },
    { moved: _m, ...rest } = next,
    mv = next.moved.filter((k) => same(k.split(':')[1] ?? ''));
  return mv.length ? { ...rest, moved: mv } : rest;
}
/** O5: why a day can't take a moved session (another session that day) or what rule it breaks (said, never refused). */
export type MoveNote = 'day-before' | 'day-after' | 'before-legs' | 'after-legs' | 'legs-same-day';
export interface MoveDay {
  date: string;
  /** The session already on that day (never two in a day). */
  taken?: Planned;
  /** A rule it breaks there, and the session it is next to for a back-to-back one. */
  note?: MoveNote;
  next?: Planned;
}
/**
 * O5, Move… just this week: the days session `s` could go to in its week, from today (never a day gone by) to Sunday,
 * its own day left out. A day with another session (a walk aside: walks never take a day) is shown with it, as taken.
 * For a key session, a day next to another key session, or next to or on heavy legs (the plan's own toggles), says so.
 */
export function moveDays(
  plan: Pick<CardioPlan, 'noHardBeforeLegs' | 'noHardAfterLegs'>,
  week: readonly Planned[],
  s: Planned,
  legs: readonly LegsDay[],
  today: string,
): MoveDay[] {
  const monday = wkStart(s.date),
    legSet = new Set(legs.map((l) => l.day)),
    others = week.filter((x) => x.id !== s.id && x.act !== 'walk'),
    out: MoveDay[] = [];
  for (let i = 0; i < 7; i++) {
    const date = addD(monday, i),
      d = dow(date);
    if (date < today || date === s.date) continue;
    const taken = others.find((x) => x.date === date);
    if (taken) {
      out.push({ date, taken });
      continue;
    }
    // Only set sessions, a goal plan's runs and your own week's set-day ones: the plan moves its suggestions and any-day
    // sessions round anyway.
    const fixedKey = (x: Planned): boolean => x.fixed && !x.any && isKey(x),
      before = isKey(s) ? others.find((x) => fixedKey(x) && x.day === next(d)) : undefined,
      after = isKey(s) ? others.find((x) => fixedKey(x) && x.day === prev(d)) : undefined,
      legsToo = isKey(s) && loadsLegs(s),
      note: MoveNote | undefined = before
        ? 'day-before'
        : after
          ? 'day-after'
          : legsToo && isHard(s) && plan.noHardBeforeLegs && legSet.has(next(d))
            ? 'before-legs'
            : legsToo && plan.noHardAfterLegs && legSet.has(prev(d))
              ? 'after-legs'
              : legsToo && legSet.has(d)
                ? 'legs-same-day'
                : undefined;
    out.push({ date, ...(note ? { note } : {}), ...((before ?? after) ? { next: before ?? after } : {}) });
  }
  return out;
}
/** The plan with a session's distance or time set to a smaller step (the "more than double" card's button). */
export function stepDown(plan: CardioPlan, id: string, to: { km?: number; mins?: number }): CardioPlan | null {
  const s = plan.fixed.find((x) => x.id === id);
  if (!s) return null;
  const next: CardioSession = { ...structuredClone(s) };
  if (to.km != null) next.km = to.km;
  if (to.mins != null) next.mins = to.mins;
  return { ...structuredClone(plan), fixed: plan.fixed.map((x) => (x.id === id ? next : structuredClone(x))) };
}
/**
 * "Build" sessions in your own week (running batch 1, item 7): in the first week of each new block, about 10% more
 * for each one with a time or distance, never past 1.1 × that activity's longest in the last 30 days (none without a
 * log to check against). Kept sessions never grow by themselves. Each step, or nothing.
 */
export function buildSteps(
  plan: CardioPlan,
  date: string,
  longest: Longest | null | undefined,
): { id: string; km?: number; mins?: number }[] {
  const bw = blockWeek(plan.from, date, plan.cadence);
  if (!plan.own || bw.block < 2 || bw.week !== 1 || !longest || plan.grown === bw.monday) return [];
  const out: { id: string; km?: number; mins?: number }[] = [];
  for (const s of plan.fixed) {
    if (s.keep || s.act === 'class') continue;
    // Only against that activity's own log: none, no step.
    const mine = longest.by ? longest.by[s.act] : longest;
    if (!mine?.km && !mine?.mins) continue;
    const cap = capFor(longest, s.act);
    if (s.km) {
      // A run: 10% or 0.5 km more, whichever is larger (running.md row 6); others 10%. Never past the cap.
      const step = Math.floor(s.km * 11) / 10,
        want = Math.min(s.act === 'run' ? Math.max(step, s.km + 0.5) : step, cap.km);
      if (want > s.km) out.push({ id: s.id, km: Math.floor(want * 10) / 10 });
    } else if (s.mins) {
      // 10% more, down to the 5, or 5 minutes more, whichever is larger (running.md row 6, as goal plans step; L1
      // review S2 and re-review). Never past the cap.
      const want = Math.min(Math.max(round5(s.mins * 1.1), s.mins + 5), capMins(cap.mins));
      if (want > s.mins) out.push({ id: s.id, mins: want });
    }
  }
  return out;
}
/** The cap for one activity: its own longest when known (running batch 1), else the longest of any. */
const capFor = (longest: Longest | null | undefined, act: Activity) =>
  capOf(longest?.by ? (longest.by[act] ?? null) : longest, act);
/** Running batch 1, Q11: a run more than double its longest in the last 30 days (size only, with the usual step). */
function doubleOf(
  p: Pick<Planned, 'act' | 'km' | 'mins'>,
  longest: Longest | null | undefined,
): Planned['double'] | undefined {
  if (p.act !== 'run') return undefined;
  const l = longest?.by ? longest.by.run : longest;
  // The usual next step is the cap (capOf), so the card and the cap agree.
  if (p.km != null && l?.km && p.km > 2 * l.km) return { longest: l.km, next: capOf(l, 'run').km, unit: 'km' };
  if (p.km == null && p.mins != null && l?.mins && p.mins > 2 * l.mins)
    return { longest: l.mins, next: capMins(capOf(l, 'run').mins), unit: 'min' };
  return undefined;
}
/**
 * "Your own week" (running batch 1, owner 18 Dec): the listed sessions and nothing added. Set-day sessions keep their
 * day; any-day ones are placed by the rules each week, key sessions first, each on the first day that breaks none (its
 * usual day tried first), else the first free day. Build sessions follow the easier week; kept ones only when they were
 * accepted shorter for that week (Q5). Each activity is checked against its own longest.
 */
function ownWeek(input: WeekInput): CardioWeek {
  const plan = input.plan,
    bw = blockWeek(plan.from, input.date, plan.cadence),
    monday = bw.monday,
    legs = new Set((input.legs ?? []).map((l) => l.day)),
    closed = new Set(input.closed ?? []),
    // O5: a set session moved just this week is on its new day (a goal plan's run there keeps it on its usual day),
    // before any rule reads the week; one on a closed day wasn't in place. Only days still open count as taken: a day
    // before a change is closed, and the session there (under another id, after Make your own week) is already in
    // the week, so the move must not send this one back to its usual day as well (review, 30 Dec).
    listed = weekFixed(
      plan,
      monday,
      (input.locked ?? []).filter((x) => x.act !== 'walk' && !closed.has(x.day)),
    )
      .slice(0, MAX_FIXED)
      .filter((s) => s.any || !closed.has(s.day)),
    xs = extraSessions(plan.extra ?? []).filter((s) => !closed.has(s.day));
  const locked = (input.locked ?? []).map((s) => ({ ...s })),
    isLocked = new Set<CardioSession>(locked),
    week: CardioSession[] = [...locked, ...listed.filter((s) => !s.any).map((s) => ({ ...s }))],
    rules = (): CardioSession[] => ruleList(week, xs),
    open = (d: number): boolean => !closed.has(d) && !rules().some((x) => x.day === d);
  const unplaced: NonNullable<CardioWeek['unplaced']> = [];
  // An any-day session already in the week from before a mid-week change (locked) isn't placed a second time
  // (review of batch G, M2).
  const lockedIds = new Set(locked.filter((s) => s.any).map((s) => s.id)),
    anys = listed
      .filter((s) => s.any && !lockedIds.has(s.id))
      .map((s) => ({ ...s }))
      .sort((a, b) => Number(isKey(b)) - Number(isKey(a)));
  for (const s of anys) {
    const pref = isHard(s) ? PREFER.hard1 : s.act !== 'class' && s.type === 'long' ? PREFER.long : PREFER.easy,
      order = [s.day, ...pref.filter((d) => d !== s.day)];
    let day = isKey(s)
      ? (order.find((d) => !closed.has(d) && keyAllowed(plan, rules(), legs, s, d, false, false, true)) ??
        order.find((d) => !closed.has(d) && keyAllowed(plan, rules(), legs, s, d, false)) ??
        order.find((d) => !closed.has(d) && keyAllowed(plan, rules(), legs, s, d, true)))
      : undefined;
    day ??= order.find(open);
    if (day == null) {
      // Every day of a whole week taken: left out, said (unplaced), never dropped quietly. Not in a week changed part-way
      // (a closed day): the session may be in its days before the change.
      if (!closed.size) unplaced.push({ id: s.id, act: s.act, type: s.type, ...(s.cls ? { cls: s.cls } : {}) });
      continue;
    }
    s.day = day;
    week.push(s);
  }
  const sessions = [...week, ...xs]
    .filter((s) => !isLocked.has(s))
    .map((s): Planned => {
      const easier =
          bw.easier && !s.rw && !isExtraAct(s.act) && (!s.keep || !!plan.shorter?.includes(`${monday}:${s.id}`)),
        x: Planned = {
          ...s,
          date: addD(monday, (s.day + 6) % 7),
          fixed: true,
          hard: isHard(s),
          key: isKey(s),
          easier,
          // Its own rule above says which sessions an easier week shortens (C14: not by EASIER_SHORTENS_FIXED).
          ...detail(s, { easier, fixed: true, plan, cap: capFor(input.longest, s.act), own: true, taken: easier }),
        };
      const dbl = doubleOf(x, input.longest);
      if (dbl) x.double = dbl;
      if (legs.has(s.day) && isKey(s) && loadsLegs(s)) x.sameDayLegs = true;
      return x;
    })
    .filter((x) => !beforeRuns(plan, x))
    .sort((a, b) => WEEK_ORDER.indexOf(a.day) - WEEK_ORDER.indexOf(b.day));
  const totals = sessions.reduce(
    (t, s) => ({ mins: t.mins + (s.mins ?? 0), km: Math.round((t.km + (s.km ?? 0)) * 10) / 10 }),
    { mins: 0, km: 0 },
  );
  return {
    monday,
    block: bw.block,
    week: bw.week,
    easier: bw.easier,
    sessions,
    hard: sessions.filter((s) => s.hard).length,
    totals,
    ...(unplaced.length ? { unplaced } : {}),
  };
}
/**
 * A goal plan's week (running batch 2): the plan's runs on your run days (goalplan.ts), and your other sessions as
 * your own week places them round the runs. Runs are "g" and their weekday ("g6" on Saturday); the race is "race".
 */
function goalWeek(input: WeekInput, g: Goal): CardioWeek {
  const plan = input.plan,
    gw = goalWeekAt(g, input.date),
    monday = wkStart(input.date),
    closed = new Set(input.closed ?? []),
    lockedDays = new Set((input.locked ?? []).map((s) => s.day)),
    easier = gw?.kind === 'easier' || gw?.kind === 'taper',
    act = goalAct(g.dist),
    hm = (m: number): string => `${m} min`,
    [run, walk] = ratioOf(g),
    // F1: a marathon long run capped at about 32 km at the person's own pace says so.
    about = (m: number): string => (aboutKm(g, m) ? ` (about ${aboutKm(g, m)} km)` : '');
  // Race plans 6a, D2: a week made lighter (steps 3 to 5) has fewer or shorter runs, as the week's plan says.
  const runs: Planned[] = lighterRuns(goalRuns(g, input.date), lighterStep(g, input.date))
    .filter((r) => !closed.has(r.day) && !lockedDays.has(r.day))
    .map((r): Planned => {
      const base = {
        id: r.kind === 'race' ? 'race' : `g${r.day}`,
        day: r.day,
        act,
        date: addD(monday, (r.day + 6) % 7),
        fixed: true,
        easier,
      };
      if (r.kind === 'race')
        return {
          ...base,
          type: 'long',
          km: r.km,
          hard: true,
          key: true,
          // 6b: a ride or a swim is an event, not a race.
          desc: act === 'run' ? `Race day: ${distText('run', r.km ?? 0)}` : `Event day: ${GOAL_WORDS[g.dist]}`,
        };
      if (r.kind === 'hard') {
        const fmt = r.hard === 'intervals' ? formatFor(act, Math.max(1, Math.ceil((gw?.no ?? 1) / 5))) : undefined,
          // D2 step 4: half the repeats (at least two), or half the tempo minutes.
          reps = fmt ? (r.half ? Math.max(2, Math.floor(INTERVALS[fmt].reps / 2)) : INTERVALS[fmt].reps) : 0,
          tempo = r.half ? 10 : 20;
        return fmt
          ? {
              ...base,
              type: 'intervals',
              fmt,
              mins: intervalMins(fmt, reps),
              hard: true,
              key: true,
              desc: intervalText(fmt, reps),
            }
          : {
              ...base,
              type: 'tempo',
              mins: tempo + WARM_UP + COOL_DOWN,
              hard: true,
              key: true,
              desc: `${tempo} min steady but hard, short phrases only`,
            };
      }
      const m = r.mins ?? 30;
      // 6b: a swim's sessions are in metres (pool distance only); cardio extras, a row's too.
      if (byMetre(act))
        return {
          ...base,
          type: r.kind === 'long' ? 'long' : 'easy',
          km: m / 1000,
          hard: false,
          key: r.kind === 'long',
          desc:
            r.kind === 'long'
              ? `${distText(act, m / 1000)} without stopping, easy`
              : `${distText(act, m / 1000)}, easy`,
        };
      return r.kind === 'long'
        ? {
            ...base,
            type: 'long',
            mins: m,
            hard: false,
            key: true,
            // F2: walk breaks in long runs, at the plan's run and walk minutes.
            desc:
              act === 'run' && walksOn(g)
                ? `${hm(m)}${about(m)}: run ${run} min, walk ${walk} min, chatty pace`
                : `${hm(m)}${about(m)}, chatty pace`,
          }
        : {
            ...base,
            type: 'easy',
            mins: m,
            hard: false,
            key: false,
            desc: `${hm(m)}, chatty pace${r.pickups ? ', then 3 × 20 s pick-ups' : ''}`,
          };
    })
    // F4: with running starting later ("Start running in two weeks"), the runs before that day are left out.
    .filter((x) => !beforeRuns(plan, x));
  // Batch G (running row 20): the fourth easy session picked, in the weeks the long run passes two hours; placed as an
  // any-day session of your own week is, round the runs.
  // Your other sessions, placed round the runs as your own week does (6b: round a ride or swim plan's sessions).
  const others = plan.fixed.filter((s) => s.act !== act),
    placedWeek =
      others.length || plan.extra?.length
        ? ownWeek({
            ...input,
            plan: { ...plan, goal: undefined, own: true, fixed: others },
            locked: [...(input.locked ?? []), ...runs],
          })
        : null,
    placed = placedWeek?.sessions ?? [];
  // Batch G (running row 20; open point 3): the fourth easy session picked, in the weeks the long run passes two hours,
  // on the first day in the easy order that you could do cardio without weights (`free`), with no run or other session
  // of yours, and not closed; none that week when no day is left. Once in the week before a change, never again.
  const four = fourthOn(g, input.date),
    taken = new Set([...(input.locked ?? []), ...runs, ...placed].filter((x) => x.act !== 'walk').map((x) => x.day)),
    free = new Set(input.free ?? [0, 1, 2, 3, 4, 5, 6]),
    day =
      four && !(input.locked ?? []).some((x) => x.id === FOURTH_ID)
        ? PREFER.easy.find((d) => free.has(d) && !taken.has(d) && !closed.has(d))
        : undefined,
    fourth =
      four && day != null
        ? ownWeek({
            ...input,
            plan: {
              ...plan,
              goal: undefined,
              own: true,
              extra: [],
              // The goal plan's weeks set its length (its easy runs'), not your own week's easier weeks; by minutes,
              // a swim or row too (the research's rule 4: a swim may be set in minutes).
              fixed: [{ id: FOURTH_ID, day, act: four.act, type: 'easy', keep: true, mins: four.mins }],
            },
            locked: [...(input.locked ?? []), ...runs, ...placed],
          }).sessions
        : [],
    rest = [...placed, ...fourth];
  const sessions = [...runs, ...rest].sort((a, b) => WEEK_ORDER.indexOf(a.day) - WEEK_ORDER.indexOf(b.day));
  return {
    monday,
    block: gw ? Math.ceil(gw.no / 5) : 0,
    week: gw?.no ?? 0,
    easier,
    sessions,
    hard: sessions.filter((s) => s.hard).length,
    totals: sessions.reduce(
      (t, s) => ({ mins: t.mins + (s.mins ?? 0), km: Math.round((t.km + (s.km ?? 0)) * 10) / 10 }),
      { mins: 0, km: 0 },
    ),
    // Your other sessions with no day left, said as your own week says them.
    ...(placedWeek?.unplaced ? { unplaced: placedWeek.unplaced } : {}),
  };
}
/** C8: a plan's walks and Others as sessions, one for each of their days (their id on every one). */
export function extraSessions(extra: readonly CardioExtra[]): CardioSession[] {
  return extra.flatMap((x) =>
    x.days.map(
      (day): CardioSession => ({
        id: x.id,
        day,
        act: x.act,
        type: x.type,
        ...(x.name ? { name: x.name } : {}),
        ...(x.mins ? { mins: x.mins } : {}),
        ...(x.at ? { at: x.at } : {}),
      }),
    ),
  );
}
/** The sessions the rules read (C8): the week's, less any walk (walks never take a day and are never hard), and each
 *  Other on its day (it takes the day; a hard one counts as hard and key). */
const ruleList = (week: readonly CardioSession[], xs: readonly CardioSession[]): CardioSession[] => [
  ...week.filter((x) => x.act !== 'walk'),
  ...xs.filter((x) => x.act === 'other'),
];
/** Easy sessions take the chosen activities in turn (classes aside), for variety. */
function easyAct(plan: CardioPlan, act: Sport, i: number): Sport {
  const list = plan.acts.filter(isSport);
  return list.length ? (list[i % list.length] ?? act) : act;
}
/** The interval format for an activity in a block: each block the next in its list. */
export function formatFor(act: Activity, block: number): IntervalKey {
  const list = isSport(act) ? ROTATION[act] : ROTATION.run;
  return list[Math.max(0, block - 1) % list.length] ?? 'i4x4';
}

/* ---------- clashes ---------- */
/** Midweek first, for moving a hard session (the research's worked example moves Sunday's intervals to Wednesday). */
const MOVE_ORDER: readonly number[] = [3, 2, 4, 1, 5, 6, 0];
/**
 * What the fixed sessions break, one clash for each session to change: two key sessions on days in a row (the one to
 * change is the one that isn't the long session, else the later), a key session the day before heavy legs (with the
 * toggle on) or the day after them, and one on a legs day less than 3 hours from it. Each offers a day to move to
 * that breaks nothing, when there is one, and making it easy. The person decides; nothing changes by itself.
 */
export function clashes(plan: CardioPlan, legs: readonly LegsDay[] = []): Clash[] {
  // Any-day sessions are placed by the rules each week, so only set-day ones can clash (running batch 1). A hard
  // Other (C8: a match) counts too, on each of its days; it is the person's and is never moved or eased.
  const fixed = plan.fixed.slice(0, MAX_FIXED).filter((s) => !s.any),
    others = extraSessions(plan.extra ?? []).filter((x) => x.act === 'other' && isHard(x)),
    all = [...fixed, ...others],
    legSet = new Set(legs.map((l) => l.day)),
    out: Clash[] = [],
    seen = new Set<string>();
  const add = (s: CardioSession, kind: ClashKind, other: number, otherId?: string): void => {
    if (seen.has(s.id)) return;
    seen.add(s.id);
    // Review of C12–C16: the rest of the week includes the Others (a match takes its day and is hard), and a move
    // keeps to the days you can train.
    const other_ = s.act === 'other',
      rest = all.filter((x) => x !== s && x.id !== s.id),
      moveTo = other_
        ? null
        : (MOVE_ORDER.find(
            (d) => (!plan.days || plan.days.includes(d)) && keyAllowed(plan, rest, legSet, s, d, false, false, true),
          ) ??
          MOVE_ORDER.find(
            (d) => (!plan.days || plan.days.includes(d)) && keyAllowed(plan, rest, legSet, s, d, false),
          ) ??
          null);
    out.push({
      kind,
      id: s.id,
      day: s.day,
      other,
      ...(otherId ? { otherId } : {}),
      moveTo,
      canEase: s.act !== 'class' && !other_,
    });
  };
  const on = (d: number): CardioSession[] => all.filter((x) => x.day === d && isKey(x));
  for (const d of WEEK_ORDER)
    for (const s of on(d))
      for (const after of on(next(d))) {
        // The one to change: the hard one rather than the long one; with two of a kind, the later; a session of the
        // plan rather than an Other.
        let change = isHard(after) || !isHard(s) ? after : s,
          keep = change === after ? s : after;
        if (change.act === 'other' && keep.act !== 'other' && isHard(keep)) [change, keep] = [keep, change];
        add(change, 'back-to-back', keep.day, keep.id);
      }
  for (const d of WEEK_ORDER)
    for (const s of on(d)) {
      if (!loadsLegs(s)) continue;
      // A long one the day before legs is only a soft note (Tom, 1 Jan): no clash for it.
      if (isHard(s) && plan.noHardBeforeLegs && legSet.has(next(d))) add(s, 'before-legs', next(d));
      else if (plan.noHardAfterLegs && legSet.has(prev(d))) add(s, 'after-legs', prev(d));
      // C7 (Fable's D3): legs and a leg-heavy key session on one day, whatever the times.
      else if (legSet.has(d)) add(s, 'legs-same-day', d);
    }
  return out;
}
/** A session's name: "Intervals", "Long run", "Easy ride", "Spin class", "Run/walk" (F4, L2: a run/walk session by
 *  the name Your week gives it, wherever it is shown). */
export function sessionName(
  s: Pick<CardioSession, 'act' | 'type' | 'cls'> & {
    name?: string;
    walkStage?: true;
    rw?: true;
    fixed?: boolean;
    id?: string;
    picked?: true;
  },
): string {
  if (s.walkStage) return 'Brisk walk';
  if (s.rw && s.act === 'run') return 'Run/walk';
  // Set-up audit W11 (1 Jan): a set session's own name ("Club swim"); with none given, its activity ("Swim",
  // walkthrough W11: never a kind the person didn't name, such as "Tempo swim").
  if (s.name) return s.name;
  if (mineHard(s) && isSport(s.act)) return { run: 'Run', cycle: 'Ride', swim: 'Swim', row: 'Row' }[s.act];
  if (s.act === 'walk') return 'Walk';
  if (s.act === 'other') return s.name || 'Other';
  if (s.act === 'class') {
    const k = s.cls ?? 'other';
    return k === 'hiit' ? 'HIIT class' : k === 'other' ? 'Class' : `${k.charAt(0).toUpperCase()}${k.slice(1)} class`;
  }
  const noun = { run: 'run', cycle: 'ride', swim: 'swim', row: 'row' }[s.act];
  if (s.type === 'intervals') return s.act === 'run' ? 'Intervals' : `Interval ${noun}`;
  if (s.type === 'hills') return 'Hill repeats';
  if (s.type === 'tempo') return `Tempo ${noun}`;
  return `${s.type.charAt(0).toUpperCase()}${s.type.slice(1)} ${noun}`;
}
/** A hard session the person set themselves, with no name (walkthrough W11): "Hard effort" or "Hard work" keeps it as
 *  a tempo session, so it is named by its activity, never "Tempo swim". Intervals and Hills are only ever picked by
 *  name (the Cardio plan's sheet), so they keep it (review W11), and so does Tempo picked there (`picked`, re-check
 *  nit). Not the plan's own (suggested "s…", a goal's "g…", the race). */
export const mineHard = (s: { fixed?: boolean; id?: string; type: CardioSession['type']; picked?: true }): boolean =>
  !!s.id &&
  // Placed in a week (`fixed`), or as the plan keeps it (its "c1" id, nextFixedId; review W11: Settings' rows and
  // Your first week's Times name it too).
  (!!s.fixed || /^c\d+$/.test(s.id)) &&
  !/^(s|g)/.test(s.id) &&
  s.id !== 'race' &&
  s.type === 'tempo' &&
  !s.picked;
/**
 * What a cardio week says about itself (Q5, G5; 31 Dec loose ends): a hard session made easy because the only day it
 * fitted was a legs day, on that session's day, and a session of your own with no day free that week, on no day. One
 * source for Your week's preview, the Cardio plan's This week and Train on the day. `view`: the weekday a day's page
 * shows (Train) and whether it is today, so its own legs day reads "legs today" or "legs this day", as Timeline says
 * "today" or "this day"; any other legs day keeps its name.
 */
export function cardioNotes(
  w: Pick<CardioWeek, 'legsEasy' | 'unplaced'> | null | undefined,
  view?: { on: number; today: boolean },
): { day: number | null; text: string }[] {
  const legsDay = (d: number): string =>
    view && view.on === d ? (view.today ? 'today' : 'this day') : `on ${dayFull(d)}`;
  return [
    ...(w?.legsEasy ?? []).map((x) => ({
      day: x.day,
      text: `${sessionName({ act: x.act, type: 'easy' })}, not ${x.was}: legs ${legsDay(x.legs)}.`,
    })),
    ...(w?.unplaced ?? []).map((x) => ({
      day: null,
      text: `${sessionName({ act: x.act, type: x.type, ...(x.cls ? { cls: x.cls } : {}) })} left out: no day free.`,
    })),
  ];
}

/* ---------- changes the cards make ---------- */
/** The plan with a fixed session moved to another day (it keeps everything else). Null when it isn't there or the day
 *  has a session. */
export function moveFixed(plan: CardioPlan, id: string, day: number): CardioPlan | null {
  const s = plan.fixed.find((x) => x.id === id);
  if (!s || !Number.isInteger(day) || day < 0 || day > 6 || plan.fixed.some((x) => x.day === day && x.id !== id))
    return null;
  return {
    ...structuredClone(plan),
    fixed: plan.fixed.map((x) => (x.id === id ? { ...structuredClone(x), day } : structuredClone(x))),
  };
}
/** The plan with a fixed session made an easy one of the same activity: only the intervals' format and the hard type
 *  go; its distance, minutes and time of day stay (19 Dec: an eased 8 km is still 8 km). */
export function easeFixed(plan: CardioPlan, id: string): CardioPlan | null {
  const s = plan.fixed.find((x) => x.id === id);
  if (!s || s.act === 'class') return null;
  const { fmt: _fmt, ...rest } = structuredClone(s),
    eased: CardioSession = { ...rest, type: 'easy' };
  return { ...structuredClone(plan), fixed: plan.fixed.map((x) => (x.id === id ? eased : structuredClone(x))) };
}
/** The next free fixed-session id. */
export const nextFixedId = (plan: CardioPlan): string =>
  `c${Math.max(0, ...plan.fixed.map((x) => Number(x.id.slice(1)) || 0)) + 1}`;
export type CardioRefusal = 'day-taken' | 'too-many' | 'bad-session' | 'not-found';
/** Adds or replaces a fixed session (one a day). */
export function setFixed(
  plan: CardioPlan,
  s: Omit<CardioSession, 'id'> & { id?: string },
): { ok: true; plan: CardioPlan } | { ok: false; reason: CardioRefusal } {
  const clean = cleanSession({ ...s, id: s.id ?? nextFixedId(plan) });
  if (!clean) return { ok: false, reason: 'bad-session' };
  if (!clean.any && plan.fixed.some((x) => !x.any && x.day === clean.day && x.id !== clean.id))
    return { ok: false, reason: 'day-taken' };
  const has = plan.fixed.some((x) => x.id === clean.id);
  if (!has && plan.fixed.length >= MAX_FIXED) return { ok: false, reason: 'too-many' };
  const fixed = has
    ? plan.fixed.map((x) => (x.id === clean.id ? clean : structuredClone(x)))
    : [...structuredClone(plan.fixed), clean];
  return {
    ok: true,
    plan: {
      ...structuredClone(plan),
      fixed,
      // Your own week is the list itself.
      perWeek: plan.own ? Math.max(1, fixed.length) : Math.max(plan.perWeek, fixed.length),
    },
  };
}
export function removeFixed(plan: CardioPlan, id: string): CardioPlan | null {
  if (!plan.fixed.some((x) => x.id === id)) return null;
  const out: CardioPlan = {
    ...structuredClone(plan),
    fixed: plan.fixed.filter((x) => x.id !== id).map((x) => structuredClone(x)),
  };
  // Its id may be used again: an accepted "shorter" for it mustn't carry over.
  const sh = (plan.shorter ?? []).filter((k) => !k.endsWith(`:${id}`));
  if (sh.length) out.shorter = sh;
  else delete out.shorter;
  // Nor a move just this week (O5).
  const mv = (plan.moved ?? []).filter((k) => k.split(':')[1] !== id);
  if (mv.length) out.moved = mv;
  else delete out.moved;
  return out;
}
/** On the run/walk start: a ladder, with runs that are its sessions (your own week's run/walk sessions, or a suggested
 *  week's runs). */
export const onRunWalk = (c: CardioPlan): boolean =>
  !!c.rw && (c.fixed.some((x) => x.rw) || (!c.own && c.acts.includes('run')));
/** H2 (audit, 30 Dec): on the run/walk start at a stage whose longest run is under the goal plan's start (MIN_FROM),
 *  so Train for something, which would refuse it, isn't offered. */
export const runWalkStarter = (c: CardioPlan | null | undefined): boolean =>
  !!c?.rw && !c.goal && onRunWalk(c) && longestRun(c.rw.stage) < MIN_FROM;
/** A ride, pool swim or row in the plan (your own week's sessions, or a suggested week's activities and set sessions):
 *  something else Train for something plans. */
export const plansOtherEvent = (c: CardioPlan): boolean =>
  (c.own ? c.fixed.map((x) => x.act) : [...c.acts, ...c.fixed.map((x) => x.act)]).some(
    (a) => a === 'cycle' || a === 'swim' || a === 'row',
  );
/** Review of H2: a run/walk starter with nothing else Train for something plans, so it isn't offered until the
 *  ladder reaches MIN_FROM (with a ride, swim or row it is, without the run distances). */
export const eventsLater = (c: CardioPlan | null | undefined): boolean =>
  !!c && runWalkStarter(c) && !plansOtherEvent(c);
/** The next free id for a walk or an Other (C8): "e1", "e2"… */
export const nextExtraSessionId = (plan: CardioPlan): string =>
  `e${Math.max(0, ...(plan.extra ?? []).map((x) => Number(x.id.slice(1)) || 0)) + 1}`;
/** Adds or replaces a walk or an Other (C8). Never limited to one a day or counted in the seven; at most ten. */
export function setExtra(
  plan: CardioPlan,
  x: Omit<CardioExtra, 'id'> & { id?: string },
): { ok: true; plan: CardioPlan } | { ok: false; reason: CardioRefusal } {
  const clean = cleanExtra({ ...x, id: x.id ?? nextExtraSessionId(plan) });
  if (!clean) return { ok: false, reason: 'bad-session' };
  const list = plan.extra ?? [],
    has = list.some((y) => y.id === clean.id);
  if (!has && list.length >= MAX_EXTRA_SESSIONS) return { ok: false, reason: 'too-many' };
  return {
    ok: true,
    plan: {
      ...structuredClone(plan),
      extra: has
        ? list.map((y) => (y.id === clean.id ? clean : structuredClone(y)))
        : [...structuredClone(list), clean],
    },
  };
}
/** The plan without a walk or an Other (C8); null when it isn't there. */
export function removeExtra(plan: CardioPlan, id: string): CardioPlan | null {
  if (!plan.extra?.some((x) => x.id === id)) return null;
  const out = structuredClone(plan),
    rest = (out.extra ?? []).filter((x) => x.id !== id);
  if (rest.length) out.extra = rest;
  else delete out.extra;
  return out;
}
/** Your own week to a suggested one (running batch 1): set-day sessions stay as fixed ones (a habit is still a
 *  habit), any-day ones go (the suggestions take their place), and "keep the same" goes with the list. */
export function toSuggested(plan: CardioPlan): CardioPlan {
  // The starting question's answer stays (asked once; review of batch 2), and the ladder too: a suggested week's runs
  // follow it (C9).
  const { own: _o, shorter: _s, grown: _g, goal: _go, ...rest } = structuredClone(plan),
    fixed = rest.fixed.filter((x) => !x.any && !x.rw).map(({ keep: _k, ...x }) => x);
  return { ...rest, fixed, perWeek: Math.max(rest.perWeek, fixed.length, 1) };
}

/**
 * A suggested week to your own week (C12, Fable's M10; owner, 19 Dec): this week's sessions become the list, each on
 * its day with its kind and its distance or time (a fixed session as it was set; run/walk sessions stay run/walk),
 * ready to change. Walks and Others stay as they are. In an easier week the build week before it is read, so the list
 * keeps the full lengths.
 */
export function toOwn(input: WeekInput): CardioPlan {
  const plan = input.plan;
  if (plan.own && !plan.goal) return structuredClone(plan);
  // Built as if running had started (review of C12–C16): in the weeks before runStart the week leaves its runs out,
  // and the list must keep them; runStart goes back on the result.
  // O5: built from the usual week on purpose (no move just this week), so every session in the list keeps its own
  // day; a move goes across to the new ids below.
  const { goal: _g0, runStart: _rs, moved: _mv, ...noGoal } = plan,
    at = { plan: noGoal, date: input.date, ...(input.legs ? { legs: input.legs } : {}) },
    first = weekPlan({ ...at, longest: input.longest ?? null }),
    w = first.easier ? weekPlan({ ...at, date: addD(first.monday, -7), longest: input.longest ?? null }) : first,
    extraIds = new Set((plan.extra ?? []).map((x) => x.id));
  let n = 0;
  // O5: a move just this week goes with its set session, under its new id.
  const ids = new Map<string, string>();
  const fixed = w.sessions
    .filter((s) => !extraIds.has(s.id))
    .slice(0, MAX_FIXED)
    .map((s): CardioSession => {
      const id = `c${++n}`,
        set = s.fixed ? plan.fixed.find((x) => x.id === s.id) : undefined;
      if (set) {
        const { any: _a, ...rest } = structuredClone(set);
        if (!set.any) ids.set(set.id, id);
        return { ...rest, id, day: s.day };
      }
      const hard = s.type === 'intervals' || s.type === 'hills';
      return {
        id,
        day: s.day,
        act: s.act,
        type: s.type,
        ...(s.cls ? { cls: s.cls } : {}),
        ...(s.rw
          ? { rw: true as const }
          : s.km != null
            ? { km: s.km }
            : s.mins != null && !hard
              ? { mins: s.mins }
              : {}),
        ...(s.fmt ? { fmt: s.fmt } : {}),
      };
    });
  // Walks and Others are never in the list: they stay in `extra`, outside its seven (one set-day session a day keeps
  // the list within seven, so nothing is cut).
  const { shorter: _s, grown: _g, goal: _go, own: _o, moved: _m, ...rest } = structuredClone(plan),
    moved = (plan.moved ?? []).flatMap((k) => {
      const [m, id, wd] = k.split(':'),
        to = ids.get(id ?? '');
      return to ? [`${m}:${to}:${wd}`] : [];
    });
  return {
    ...rest,
    ...(moved.length ? { moved: moved.sort() } : {}),
    own: true,
    fixed,
    perWeek: Math.max(1, fixed.length),
    acts: fixed.length ? [...new Set(fixed.map((x) => x.act))] : rest.acts,
  };
}

/* ---------- the long session growing (an accepted card) ---------- */
/**
 * After each block (the first week of a new one), a nudge for the long session: about 10% more, never past 1.1 × the
 * longest in the last 30 days, nor a ceiling the person set (then it holds, and the intervals keep rotating instead,
 * research §2.5). Null when nothing should change, or when nothing was logged to check the step against.
 */
export function longStep(
  plan: CardioPlan,
  date: string,
  longest: Longest | null | undefined,
  ceiling?: Longest,
): { longMins?: number; longKm?: number } | null {
  const bw = blockWeek(plan.from, date, plan.cadence);
  if (bw.block < 2 || bw.week !== 1 || !longest) return null;
  const cap = capOf(longest),
    out: { longMins?: number; longKm?: number } = {};
  if (plan.longKm != null && longest.km) {
    // 10% or 0.5 km more, whichever is larger (running.md row 6; L1 review S2), within the cap and any ceiling.
    const step = Math.max(Math.floor(plan.longKm * 11) / 10, plan.longKm + 0.5),
      want = Math.min(step, cap.km, ceiling?.km ?? Number.POSITIVE_INFINITY);
    if (want > plan.longKm) out.longKm = Math.floor(want * 10) / 10;
  } else if (plan.longKm == null && longest.mins) {
    // 10% (down to the 5) or 5 minutes more, whichever is larger, within the cap and any ceiling.
    const step = Math.max(round5(plan.longMins * 1.1), plan.longMins + 5),
      want = Math.min(step, round5(cap.mins), ceiling?.mins ?? Number.POSITIVE_INFINITY);
    if (want > plan.longMins) out.longMins = want;
  }
  return Object.keys(out).length ? out : null;
}

/* ---------- logging ---------- */
/** A session ticked off on a day (types.ts CardioLog, so a stored day can carry it): which one (a planned session's
 *  id, or one for a session not planned), what it was, and the time or distance if given. */
export type { CardioLog };
export const MAX_LOGS_A_DAY = 6;
/** The id for the next session logged that wasn't planned ("x1", "x2"…), or null once the day has as many as it can
 *  take. */
export function nextExtraId(logs: readonly { id: string }[] | undefined): string | null {
  const all = logs ?? [];
  if (all.length >= MAX_LOGS_A_DAY) return null;
  let n = 1;
  while (all.some((l) => l.id === `x${n}`)) n++;
  return `x${n}`;
}
/** The day's logs with a session ticked (or its time and distance changed): one entry per id. */
export function tickLog(
  logs: readonly CardioLog[] | undefined,
  s: { id: string; act: Activity; type?: SessionType },
  o: { mins?: number | null; km?: number | null; at?: string | null; work?: boolean; name?: string | null } = {},
): CardioLog[] | null {
  // Phase L3, "When did you go?": `at` left out keeps the time given before (changing the minutes keeps it). F4, L4:
  // so does something else's name.
  const was = logs?.find((x) => x.id === s.id),
    at = o.at === undefined ? was?.at : (o.at ?? undefined),
    name = o.name === undefined ? was?.name : (o.name ?? undefined),
    // Cardio extras: a ride to work is an easy ride.
    work = o.work && s.act === 'cycle',
    entry = cleanLog({
      id: s.id,
      act: s.act,
      type: work ? 'easy' : s.type,
      mins: o.mins ?? undefined,
      km: o.km ?? undefined,
      at,
      ...(work ? { work: true } : {}),
      ...(name ? { name } : {}),
    });
  if (!entry) return null;
  const rest = (logs ?? []).filter((x) => x.id !== entry.id);
  if (rest.length >= MAX_LOGS_A_DAY) return null;
  return [...rest.map((x) => ({ ...x })), entry];
}
/** The day's logs without a session. */
export const untickLog = (logs: readonly CardioLog[] | undefined, id: string): CardioLog[] =>
  (logs ?? []).filter((x) => x.id !== id).map((x) => ({ ...x }));
/** The longest session logged in the 30 days before a day (that day not included), in minutes and km. */
export function longestBefore(
  d: string,
  logsOn: (d: string) => readonly CardioLog[] | undefined,
  days = 30,
): Longest | null {
  let mins = 0,
    km = 0;
  const by: Partial<Record<Activity, { mins?: number; km?: number }>> = {};
  for (let i = 1; i <= days; i++)
    for (const l of logsOn(addD(d, -i)) ?? []) {
      // A race isn't your longest run (running batch 2 #18): the plan's after-race weeks govern instead. Nor is a
      // walk or an Other (C8).
      if (l.act === 'class' || isExtraAct(l.act) || l.id === 'race') continue;
      mins = Math.max(mins, l.mins ?? 0);
      km = Math.max(km, l.km ?? 0);
      const a = (by[l.act] ??= {});
      if (l.mins) a.mins = Math.max(a.mins ?? 0, l.mins);
      if (l.km) a.km = Math.max(a.km ?? 0, l.km);
    }
  return mins || km ? { ...(mins ? { mins } : {}), ...(km ? { km } : {}), by } : null;
}
/** Race plans 6b, F1: the person's own running pace in minutes a km, from runs logged with both a time and a distance
 *  (3 km or more, never a race) in the `days` before `d`, once they add up to 5 km; null until then. Shown only as
 *  "about". */
export function runPace(d: string, logsOn: (d: string) => readonly CardioLog[] | undefined, days = 60): number | null {
  let mins = 0,
    km = 0;
  for (let i = 1; i <= days; i++)
    for (const l of logsOn(addD(d, -i)) ?? [])
      if (l.act === 'run' && l.id !== 'race' && l.mins && l.km && l.km >= 3) {
        mins += l.mins;
        km += l.km;
      }
  return km >= 5 ? mins / km : null;
}

/* ---------- frozen weeks (history.ts ledger) ---------- */
/** A planned session as the history's ledger keeps it once its week is frozen (L4 r1 #4): [id, activity, type, class
 *  kind or '', minutes or 0, km or 0, interval format or '', flags (fixed 1, hard 2, key 4, easier 8, legs that day
 *  16), what to do, time of day or '']. Its place in the frozen week says the weekday (history.ts ex.cardioWeeks). */
export type Frozen = [string, Activity, SessionType, string, number, number, string, number, string, string, string?];
/** C8: an Other's name is kept as an 11th entry, only when it has one. */
export const freezeSession = (p: Planned): Frozen => [
  p.id,
  p.act,
  p.type,
  p.cls ?? '',
  p.mins ?? 0,
  p.km ?? 0,
  p.fmt ?? '',
  (p.fixed ? 1 : 0) |
    (p.hard ? 2 : 0) |
    (p.key ? 4 : 0) |
    (p.easier ? 8 : 0) |
    (p.sameDayLegs ? 16 : 0) |
    // "Tempo" picked by name (re-check nit), so a frozen day names it as it was shown.
    (p.picked ? 32 : 0),
  p.desc,
  p.at ?? '',
  ...((p.name ? [p.name] : []) as [string?]),
];
export function thawSession(f: Frozen, date: string): Planned {
  const [id, act, type, cls, mins, km, fmt, flags, desc, at, name] = f,
    out: Planned = {
      id,
      day: dow(date),
      act,
      type,
      date,
      fixed: (flags & 1) > 0,
      hard: (flags & 2) > 0,
      key: (flags & 4) > 0,
      easier: (flags & 8) > 0,
      desc,
    };
  if (cls) out.cls = cls as ClassKind;
  if (mins) out.mins = mins;
  if (km) out.km = km;
  if (fmt) out.fmt = fmt as IntervalKey;
  if (at) out.at = at;
  if (flags & 16) out.sameDayLegs = true;
  if (flags & 32) out.picked = true;
  if (name) out.name = name;
  return out;
}
/** O5 (review): a session of a day kept as it was (CardioPlan.keep): frozen as the ledger keeps it, with what the
 *  ledger leaves out that its sheet reads (run/walk, the walking stage, kept the same, any day). */
export interface Kept {
  f: Frozen;
  rw?: true;
  walkStage?: true;
  keep?: true;
  any?: true;
}
export const keepSession = (p: Planned): Kept => ({
  f: freezeSession(p),
  ...(p.rw ? { rw: true as const } : {}),
  ...(p.walkStage ? { walkStage: true as const } : {}),
  ...(p.keep ? { keep: true as const } : {}),
  ...(p.any ? { any: true as const } : {}),
});
export const thawKept = (k: Kept, date: string): Planned => ({
  ...thawSession(k.f, date),
  ...(k.rw ? { rw: true as const } : {}),
  ...(k.walkStage ? { walkStage: true as const } : {}),
  ...(k.keep ? { keep: true as const } : {}),
  ...(k.any ? { any: true as const } : {}),
});
/** A kept session from anywhere, or null. */
export function cleanKept(raw: unknown): Kept | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>,
    f = cleanFrozen(r.f);
  if (!f) return null;
  return {
    f,
    ...(r.rw === true ? { rw: true as const } : {}),
    ...(r.walkStage === true ? { walkStage: true as const } : {}),
    ...(r.keep === true ? { keep: true as const } : {}),
    ...(r.any === true ? { any: true as const } : {}),
  };
}
/** A frozen session from anywhere, or null. */
export function cleanFrozen(raw: unknown): Frozen | null {
  if (!Array.isArray(raw) || (raw.length !== 10 && raw.length !== 11)) return null;
  const [id, act, type, cls, mins, km, fmt, flags, desc, at, name] = raw as unknown[];
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(id) || !isAct(act) || !isType(type)) return null;
  if (cls !== '' && !(CLASS_KINDS as readonly unknown[]).includes(cls)) return null;
  if (fmt !== '' && !(typeof fmt === 'string' && Object.hasOwn(INTERVALS, fmt))) return null;
  const n = (v: unknown, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= hi;
  if (!n(mins, 1440) || !n(km, 1000) || !n(flags, 63) || !Number.isInteger(flags)) return null;
  if (typeof desc !== 'string' || desc.length > 80) return null;
  if (at !== '' && !(typeof at === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(at))) return null;
  if (raw.length === 11 && !(typeof name === 'string' && name.length > 0 && name.length <= MAX_EXTRA_NAME)) return null;
  return [
    id,
    act,
    type,
    cls as string,
    mins,
    km,
    fmt as string,
    flags,
    desc,
    at as string,
    ...((raw.length === 11 ? [name as string] : []) as [string?]),
  ];
}

/* ---------- storing ---------- */
const isAct = (v: unknown): v is Activity => typeof v === 'string' && (ACTIVITIES as readonly string[]).includes(v);
const isType = (v: unknown): v is SessionType =>
  typeof v === 'string' && (SESSION_TYPES as readonly string[]).includes(v);
const num = (v: unknown, lo: number, hi: number): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : undefined;
const isDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && addD(s, 0) === s;
/** A session from anywhere, made safe: a known activity and type, a weekday, numbers in range. */
export function cleanSession(raw: unknown): CardioSession | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>,
    id = typeof r.id === 'string' && /^c[1-9]\d{0,2}$/.test(r.id) ? r.id : null,
    day = typeof r.day === 'number' && Number.isInteger(r.day) && r.day >= 0 && r.day <= 6 ? r.day : null;
  // C8: walks and Others live in the plan's extra list, never as fixed sessions.
  if (!id || day == null || !isAct(r.act) || isExtraAct(r.act)) return null;
  const s: CardioSession = { id, day, act: r.act, type: isType(r.type) ? r.type : 'easy' };
  if (s.act === 'class')
    s.cls = (CLASS_KINDS as readonly string[]).includes(r.cls as string) ? (r.cls as ClassKind) : 'other';
  const mins = num(r.mins, 5, 300),
    km = num(r.km, 0.1, 100);
  if (mins != null) s.mins = Math.round(mins);
  // Swims and rows to 10 metres (running batch 1), the rest to 100 metres.
  if (km != null) s.km = s.act === 'swim' || s.act === 'row' ? Math.round(km * 100) / 100 : Math.round(km * 10) / 10;
  if (typeof r.fmt === 'string' && Object.hasOwn(INTERVALS, r.fmt) && s.type === 'intervals') {
    const f = r.fmt as IntervalKey,
      only = INTERVALS[f].only;
    if (!only || only === s.act) s.fmt = f;
  }
  if (s.type === 'hills' && s.act !== 'run') s.type = 'intervals';
  if (typeof r.at === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(r.at)) s.at = r.at;
  if (r.any === true) s.any = true;
  if (r.keep === true) s.keep = true;
  // Set-up audit W11 (1 Jan): its own name, as the person gave it ("Club swim").
  const name = typeof r.name === 'string' ? r.name.trim().slice(0, MAX_EXTRA_NAME).trim() : '';
  if (name) s.name = name;
  if (r.picked === true) s.picked = true;
  if (r.rw === true && s.act === 'run') {
    s.rw = true;
    s.type = 'easy';
    delete s.km;
    delete s.mins;
  }
  return s;
}
/** A walk or an Other from anywhere, made safe (C8): an "e" id, its days (at least one, each once, in order), a name
 *  for an Other only (trimmed, up to 40 characters), Easy or Hard (an Other only), minutes and a time of day if given. */
export function cleanExtra(raw: unknown): CardioExtra | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>,
    id = typeof r.id === 'string' && /^e[1-9]\d{0,2}$/.test(r.id) ? r.id : null,
    days = Array.isArray(r.days)
      ? [
          ...new Set(
            r.days.filter((d): d is number => typeof d === 'number' && Number.isInteger(d) && d >= 0 && d <= 6),
          ),
        ].sort()
      : [];
  if (!id || !isExtraAct(r.act) || !days.length) return null;
  if (r.type != null && r.type !== 'easy' && r.type !== 'tempo') return null;
  const out: CardioExtra = { id, act: r.act, type: r.act === 'other' && r.type === 'tempo' ? 'tempo' : 'easy', days };
  const name = typeof r.name === 'string' ? r.name.trim().slice(0, MAX_EXTRA_NAME).trim() : '';
  if (r.act === 'other' && name) out.name = name;
  const mins = num(r.mins, 5, 600);
  if (mins != null) out.mins = Math.round(mins);
  if (typeof r.at === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(r.at)) out.at = r.at;
  // Keys in one order, so a stored plan reads back the same.
  return {
    id: out.id,
    act: out.act,
    ...(out.name ? { name: out.name } : {}),
    type: out.type,
    days: out.days,
    ...(out.mins ? { mins: out.mins } : {}),
    ...(out.at ? { at: out.at } : {}),
  };
}
/** M7 (F2; design B): each activity's answers, level and day, as stored; anything else is left out. */
function cleanAbility(v: unknown): CardioPlan['ability'] {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const out: NonNullable<CardioPlan['ability']> = {};
  for (const a of ABILITY_ACTS) {
    const x = (v as Record<string, unknown>)[a] as Record<string, unknown> | undefined;
    if (!x || typeof x !== 'object') continue;
    if ((x.ans !== 'under' && x.ans !== 'over') || !isDate(x.from)) continue;
    if (x.hist !== 'beginner' && x.hist !== 'new' && x.hist !== 'regular') continue;
    if (x.level !== 'new' && x.level !== 'some' && x.level !== 'lots') continue;
    out[a] = {
      ans: x.ans,
      hist: x.hist,
      ...(isBreak(x.brk) ? { brk: x.brk } : {}),
      level: x.level,
      from: x.from,
    };
  }
  return Object.keys(out).length ? out : undefined;
}
const isBreak = (v: unknown): v is Break => v === 'lt3' || v === '3to12' || v === '1y';
const RUN_HISTS: readonly unknown[] = ['beginner', 'tried', 'new', 'regular', 'lots'];
/** A stored plan from anywhere, made safe: anything missing or out of range takes the default; at most one fixed
 *  session a day (the first kept), each id once. Undefined for junk. */
export function cleanCardio(raw: unknown): CardioPlan | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>,
    from = isDate(r.from) ? wkStart(r.from) : null;
  if (!from) return undefined;
  const d = defaultCardio(from),
    acts = Array.isArray(r.acts) ? [...new Set(r.acts.filter((a): a is Activity => isAct(a) && !isExtraAct(a)))] : [];
  const fixed: CardioSession[] = [];
  for (const x of Array.isArray(r.fixed) ? r.fixed.slice(0, MAX_FIXED * 2) : []) {
    const s = cleanSession(x);
    if (s && fixed.length < MAX_FIXED && !fixed.some((y) => y.id === s.id || (!s.any && !y.any && y.day === s.day)))
      fixed.push(s);
  }
  const out: CardioPlan = {
    from,
    // Your own week keeps only what it has (a walker stores no run, review of the merge, 1 Jan); a suggested week
    // always has an activity.
    acts: acts.length || r.own === true ? acts : d.acts,
    perWeek: Math.max(fixed.length, Math.round(num(r.perWeek, 1, 7) ?? d.perWeek)),
    fixed,
    easyMins: Math.round(num(r.easyMins, 10, 180) ?? d.easyMins),
    longMins: Math.round(num(r.longMins, 15, 300) ?? d.longMins),
    cadence: isCadence(r.cadence) ? r.cadence : d.cadence,
    noHardBeforeLegs: r.noHardBeforeLegs !== false,
    noHardAfterLegs: r.noHardAfterLegs !== false,
  };
  const lk = num(r.longKm, 1, 100);
  if (lk != null) out.longKm = Math.round(lk * 10) / 10;
  if (r.own === true) {
    out.own = true;
    out.perWeek = Math.max(1, fixed.length);
    if (isDate(r.grown)) out.grown = wkStart(r.grown);
  }
  const rw = cleanRunWalk(r.rw);
  if (rw) out.rw = rw;
  if (['walk', '1', '5', '20', '30'].includes(r.runAns as string)) out.runAns = r.runAns as RunAnswer;
  if (r.runLevel === 'new' || r.runLevel === 'some' || r.runLevel === 'lots') out.runLevel = r.runLevel;
  if (isDate(r.runFrom)) out.runFrom = r.runFrom;
  if (RUN_HISTS.includes(r.runHist)) out.runHist = r.runHist as Hist;
  if (out.runHist && isBreak(r.runBreak)) out.runBreak = r.runBreak;
  const ab = cleanAbility(r.ability);
  if (ab) out.ability = ab;
  if (isDate(r.runStart)) out.runStart = r.runStart;
  if (r.steps && typeof r.steps === 'object' && !Array.isArray(r.steps)) {
    const st = r.steps as Record<string, unknown>,
      steps: HardSteps = {
        ...(st.noStart === true ? { noStart: true as const } : {}),
        ...(st.noAfter === true ? { noAfter: true as const } : {}),
      };
    if (steps.noStart || steps.noAfter) out.steps = steps;
  }
  const usual = cleanUsual(r.usual);
  if (usual) out.usual = usual;
  // Batch G: each activity's count, in a suggested week only, as saved; the total is then theirs with the set
  // sessions. Never made up here (re-review, N1): a plan with one count builds its weeks exactly as before, past ones
  // included; the screens share its count out to start from (perOf), and counts are kept once a change is saved.
  const per = out.own ? undefined : cleanPer(r.per, out.acts);
  if (per) {
    out.per = per;
    out.perWeek = Math.min(7, perTotal(per) + fixed.length);
  }
  if (Array.isArray(r.days)) {
    const days = [
      ...new Set(r.days.filter((d): d is number => typeof d === 'number' && Number.isInteger(d) && d >= 0 && d <= 6)),
    ].sort();
    if (days.length && days.length < 7) out.days = days;
  }
  if (Array.isArray(r.avail)) {
    const avail = [
      ...new Set(r.avail.filter((d): d is number => typeof d === 'number' && Number.isInteger(d) && d >= 0 && d <= 6)),
    ].sort();
    if (avail.length) out.avail = avail;
  }
  if (typeof r.at === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(r.at)) out.at = r.at;
  const atWeekend = cleanWeekend(r.atWeekend, out.at);
  if (atWeekend !== undefined) out.atWeekend = atWeekend;
  if (r.noLong === true) out.noLong = true;
  else if (typeof r.longDay === 'number' && Number.isInteger(r.longDay) && r.longDay >= 0 && r.longDay <= 6)
    out.longDay = r.longDay;
  const goal = cleanGoal(r.goal);
  if (goal) out.goal = goal;
  const extra: CardioExtra[] = [];
  for (const x of Array.isArray(r.extra) ? r.extra.slice(0, MAX_EXTRA_SESSIONS * 2) : []) {
    const e = cleanExtra(x);
    if (e && extra.length < MAX_EXTRA_SESSIONS && !extra.some((y) => y.id === e.id)) extra.push(e);
  }
  if (extra.length) out.extra = extra;
  if (Array.isArray(r.shorter)) {
    const ids = new Set(fixed.map((x) => x.id)),
      sh = [
        ...new Set(
          r.shorter.filter(
            (x): x is string =>
              typeof x === 'string' &&
              /^\d{4}-\d{2}-\d{2}:c\d{1,3}$/.test(x) &&
              isDate(x.slice(0, 10)) &&
              ids.has(x.slice(11)),
          ),
        ),
      ]
        .sort()
        .slice(-20);
    if (sh.length) out.shorter = sh;
  }
  // O5: "<Monday>:<set session's id>:<weekday 0 to 6>", one per session a week (the last given), as shorter keeps them.
  if (Array.isArray(r.moved)) {
    const set = new Set(fixed.filter((x) => !x.any).map((x) => x.id)),
      one = new Map<string, string>();
    for (const x of r.moved)
      if (
        typeof x === 'string' &&
        /^\d{4}-\d{2}-\d{2}:c\d{1,3}:[0-6]$/.test(x) &&
        isDate(x.slice(0, 10)) &&
        set.has(x.slice(11, -2))
      )
        one.set(x.slice(0, -2), x);
    const mv = [...one.values()].sort().slice(-20);
    if (mv.length) out.moved = mv;
  }
  // O5 (review): the day kept as it was, a real date on or after the plan's Monday, and its sessions (each made safe).
  if (r.keep && typeof r.keep === 'object' && !Array.isArray(r.keep)) {
    const k = r.keep as Record<string, unknown>;
    if (isDate(k.d) && k.d >= from)
      out.keep = {
        d: k.d,
        s: (Array.isArray(k.s) ? k.s.slice(0, MAX_LOGS_A_DAY * 2) : [])
          .map(cleanKept)
          .filter((x): x is Kept => x != null),
      };
  }
  return out;
}
/** A logged session from anywhere, made safe, or null. */
export function cleanLog(raw: unknown): CardioLog | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>,
    id =
      typeof r.id === 'string' &&
      /^[A-Za-z0-9_-]{1,40}$/.test(r.id) &&
      !['__proto__', 'constructor', 'prototype'].includes(r.id)
        ? r.id
        : null;
  if (!id || !isAct(r.act)) return null;
  const out: CardioLog = { id, act: r.act };
  if (isType(r.type)) out.type = r.type;
  const mins = num(r.mins, 1, 1440),
    km = num(r.km, 0.01, 1000);
  if (mins != null) out.mins = Math.round(mins);
  if (km != null) out.km = Math.round(km * 100) / 100;
  // Phase L3: when it was done ("When did you go?").
  if (typeof r.at === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(r.at)) out.at = r.at;
  // Cardio extras: a ride to work (rides only).
  if (r.work === true && out.act === 'cycle') out.work = true;
  // F4, L4: something else's name, as a set session's (cleanExtra).
  const name = out.act === 'other' && typeof r.name === 'string' ? r.name.trim().slice(0, MAX_EXTRA_NAME).trim() : '';
  if (name) out.name = name;
  return out;
}
/** A day's logs, made safe: up to six, each id once. */
export function cleanLogs(raw: unknown): CardioLog[] {
  const out: CardioLog[] = [];
  for (const x of Array.isArray(raw) ? raw.slice(0, MAX_LOGS_A_DAY * 2) : []) {
    const l = cleanLog(x);
    if (l && out.length < MAX_LOGS_A_DAY && !out.some((y) => y.id === l.id)) out.push(l);
  }
  return out;
}

/* ---------- cardio extras: saved routes ---------- */
/** Cardio extras (23 Dec, running list #30): saved routes kept, and the longest name. */
export const MAX_ROUTES = 12;
export const MAX_ROUTE_NAME = 40;
export interface Route {
  n: string;
  km: number;
}
/** Stored routes, made safe: a name (trimmed, 1 to 40 characters, each once in any case) and a distance in km from
 *  0.01 to 1000 (as a log's, review), to 10 m; at most 12. */
export function cleanRoutes(raw: unknown): Route[] {
  const out: Route[] = [];
  for (const x of Array.isArray(raw) ? raw.slice(0, MAX_ROUTES * 2) : []) {
    if (!x || typeof x !== 'object' || Array.isArray(x)) continue;
    const r = x as Record<string, unknown>,
      n = typeof r.n === 'string' ? r.n.trim() : '',
      km = num(r.km, 0.01, 1000);
    if (!n || n.length > MAX_ROUTE_NAME || km == null) continue;
    if (out.some((y) => y.n.toLowerCase() === n.toLowerCase())) continue;
    if (out.length < MAX_ROUTES) out.push({ n, km: Math.round(km * 100) / 100 });
  }
  return out;
}
/** Whether a route of this name is new and the list already holds 12 (review: none drops off to make room). */
export const routeFull = (list: readonly Route[] | undefined, name: string): boolean =>
  (list ?? []).length >= MAX_ROUTES && !(list ?? []).some((r) => r.n.toLowerCase() === name.trim().toLowerCase());
/** A route kept when logging: first in the list; the same name (any case) takes the new name and distance. A name or
 *  distance a route can't keep, or a new route on a full list, leaves the list as it was (review: saving never
 *  deletes a route). */
export function keepRoute(list: readonly Route[] | undefined, name: string, km: number): Route[] {
  const was = cleanRoutes(list),
    one = cleanRoutes([{ n: name, km }])[0];
  if (!one || routeFull(was, one.n)) return was;
  return cleanRoutes([one, ...was.filter((r) => r.n.toLowerCase() !== one.n.toLowerCase())]);
}
