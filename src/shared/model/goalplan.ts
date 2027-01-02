// Running batch 2, items 14–18 (owner 18 Dec, recommended answers): "Train for something". A goal (5k, 10k, half or
// marathon), a race day or none, the days you can run and your longest run in the last 30 days give a plan that counts
// back from the day: long runs step up by the agreed rule (at most 10% on the longest of the last 30 days, 5 minutes
// always allowed), an easier week after every four, then a taper (marathon three weeks by default, Q7) and an easy
// period after. "No date" builds to the distance and holds there. When the date is too close it says what it can
// reach and offers four equal choices; far too close, it won't build that plan (Q6). Newer runners (under six months)
// keep long runs to an hour (Q8). Reference: running.md §2.4–2.15. Plans are in minutes: people log by hand.
// Pure and deterministic: the same goal and week always give the same week.
import { addD, diffD, dow, wkStart } from './dates.ts';
import { cleanChoice, type SplitChoice } from './exercise.ts';
import type { Workout } from './types.ts';
import { cleanWorkouts } from './validate.ts';

/** Runs (running batch 2), and race plans 6b's ride and pool-swim goals (one grouped "What for" list); a 2 km row
 *  (cardio extras, 23 Dec: running list #29, race plan Q10 "row later"). */
export type RunDist = '5k' | '10k' | 'half' | 'marathon';
export type RideDist = 'ride50' | 'ride100' | 'ride160';
export type SwimDist = 'swim1500' | 'swim3800';
export type RowDist = 'row2000';
export type GoalDist = RunDist | RideDist | SwimDist | RowDist;
export const RUN_DISTS: readonly GoalDist[] = ['5k', '10k', 'half', 'marathon'];
export const RIDE_DISTS: readonly GoalDist[] = ['ride50', 'ride100', 'ride160'];
export const SWIM_DISTS: readonly GoalDist[] = ['swim1500', 'swim3800'];
export const ROW_DISTS: readonly GoalDist[] = ['row2000'];
export const GOAL_DISTS: readonly GoalDist[] = [...RUN_DISTS, ...RIDE_DISTS, ...SWIM_DISTS, ...ROW_DISTS];
export const GOAL_WORDS: Readonly<Record<GoalDist, string>> = {
  '5k': '5k',
  '10k': '10k',
  half: 'Half marathon',
  marathon: 'Marathon',
  ride50: '50 km ride',
  ride100: '100 km ride',
  ride160: '160 km ride',
  swim1500: '1500 m swim',
  swim3800: '3.8 km swim',
  row2000: '2 km row',
};
/** The race's distance in km. */
export const GOAL_KM: Readonly<Record<GoalDist, number>> = {
  '5k': 5,
  '10k': 10,
  half: 21.1,
  marathon: 42.2,
  ride50: 50,
  ride100: 100,
  ride160: 160,
  swim1500: 1.5,
  swim3800: 3.8,
  row2000: 2,
};
/** 6b: the activity a goal is in. A swim goal's long session and `from` are in metres (pool distance only), and a
 *  row goal's (cardio extras: rows by the metre); runs and rides are in minutes. */
export type GoalAct = 'run' | 'cycle' | 'swim' | 'row';
export const goalAct = (d: GoalDist): GoalAct =>
  d.startsWith('ride') ? 'cycle' : d.startsWith('swim') ? 'swim' : d.startsWith('row') ? 'row' : 'run';
/** Whether a goal's sessions are in metres (swims and rows). */
export const byMetre = (a: GoalAct): boolean => a === 'swim' || a === 'row';
/** 6b (F2): walk breaks in long runs, run and walk minutes. */
export type WalkRatio = readonly [number, number];
export const WALK_RATIOS: readonly WalkRatio[] = [
  [9, 1],
  [5, 1],
  [4, 1],
  [3, 1],
];
/** 6b (F3): a recent time for a distance and when it was run. (Its course question was cut, owner 22 Dec: it changed
 *  no figure; a course stored before is read and dropped.) */
export interface RecentTime {
  d: '5k' | '10k' | 'half';
  mins: number;
  on: string;
}
export interface Goal {
  dist: GoalDist;
  /** Race day. Without one the plan builds to the distance and holds there. */
  date?: string;
  /** The days you can run, 0 Sunday to 6 Saturday (Q4: which days, never "how many"). */
  days: number[];
  /** The long run's day: one of `days`. */
  longDay: number;
  /** Your longest run in the last 30 days, in minutes, when the plan was built. */
  from: number;
  /** The Monday the plan was built from (it's rebuilt from your runs after a gap, from that week). */
  start: string;
  /** Running for under six months: long runs stay at an hour or under (Q8). */
  newer?: true;
  /** A finish plan with planned walk breaks: long runs as run 9 minutes, walk 1 (and no hard session). Kept as it is
   *  for older apps. */
  walk?: true;
  /** Race plans 6b, F2 ("Walk breaks in long runs", a switch on any run plan): the long run's run and walk minutes, 9
   *  and 1 to start. A plan with `walk` has walk breaks too, at `wr` or 9 and 1. */
  wr?: WalkRatio;
  /** Review of 6b: a walk-break finish plan (`walk`) with "Walk breaks in long runs" switched off. Its long runs have
   *  no walk breaks, and it still has no hard session: the plan was built walk-first. Only with `walk`. */
  wrOff?: true;
  /** F3: a recent time, on 10k and half plans only ("Add a recent time"): read back as an "about" line, never
   *  compared. */
  recent?: RecentTime;
  /** F1: the long run a marathon plan made from 6b on aims for: 210 minutes, or less where about 32 km at the person's
   *  own logged pace comes first. Plans made before keep 195 (owner Q2: new goals only). */
  top?: number;
  /** Marathon taper: two weeks on request (three by default, Q7). */
  taper2?: true;
  /** Pick-ups (Q9): in a plan with no hard session, only when you switch them on. */
  pickups?: true;
  /** Race plans 6a, B3 ("Gym days during this plan"): the gym days picked when the plan started, 1, 2 or 3, or 0 for
   *  "Keep my split" (the workouts turned round on the same days). `was`: the split before, when the plan switched it
   *  (1 or 2 days use full-body workouts), offered back when the plan ends. */
  gym?: GoalGym;
  /** D1: the gym's easier weeks lined up with the plan's ("Line up your gym easier weeks with the plan's?" Yes). */
  lineUp?: true;
  /** C (Q8): leg exercises added "after the race", as "<workout key>:<exercise id>": left out until the day after
   *  race day. */
  later?: string[];
  /** D2: the weeks made lighter, by Monday, with the step of the ladder reached (1 to 5). Dated by week, so a week gone
   *  by keeps what it had. */
  lighter?: Record<string, number>;
  /** Cardio goal build (Tom, 1 Jan): "Get quicker" over the distance. Only then has the plan a harder session most
   *  build weeks (Go further, the default, is a finish plan: exercise.md §4.5.7). No target time, pace or predicted
   *  time, ever (running.md §6.5.2, §6.12). Needs Some or Lots in the goal's activity (goaldraft.ts aimOpen). */
  aim?: 'quicker';
  /** Weeks from `start` with no hard session: the easy weeks a new or returning runner still has (experience.ts;
   *  running.md §1.9.2, exercise.md row 45), so a quicker plan's first hard week waits for them. */
  easyWks?: number;
  /** Batch G (running row 20; the cross-training research, change 5): on a three-run half or marathon plan whose long
   *  run passes two hours, the fourth easy session picked ("A fourth easy session fits here"): a run, a ride, a swim or
   *  a row in the weeks the long run passes two hours, or none. Absent: not answered (nothing is assumed). */
  fourth?: Fourth;
}
export type Fourth = 'run' | 'cycle' | 'swim' | 'row' | 'none';
export const FOURTHS: readonly Fourth[] = ['run', 'cycle', 'swim', 'row', 'none'];
/* ---------- cross-training (batch G; the cross-training research of 28 Dec, sections 5.1 to 5.4) ---------- */
/** What an easy session of the goal's own activity can be done as: a ride, a swim or a row, the goal's own left out.
 *  Never a run inside a ride, swim or row plan (rule 8: the app never proposes one). */
export const swapActs = (g: Pick<Goal, 'dist'>): ('cycle' | 'swim' | 'row')[] =>
  (['cycle', 'swim', 'row'] as const).filter((a) => a !== goalAct(g.dist));
/** Two-hour long runs (running row 20). */
const TWO_HOURS = 120;
/** "A fourth easy session fits here" is asked: a half or marathon plan on three run days whose long run passes two
 *  hours at some point. */
export function fourthFits(g: Goal): boolean {
  return (
    (g.dist === 'half' || g.dist === 'marathon') &&
    g.days.length === 3 &&
    buildGoal(g).weeks.some((w) => (w.long ?? 0) > TWO_HOURS)
  );
}
/** The fourth easy session's minutes: the plan's easy runs in its first week with a long run past two hours. */
export function fourthMins(g: Goal): number {
  return buildGoal(g).weeks.find((w) => (w.long ?? 0) > TWO_HOURS)?.easy ?? 30;
}
/** The days the fourth session can take (open point 3): the days you could do cardio (G5; all, before they are asked)
 *  less the gym days and the plan's own run days. None: it isn't offered. */
export function fourthDays(
  g: Pick<Goal, 'days'>,
  cardioDays: readonly number[] | null | undefined,
  gym: readonly number[],
): number[] {
  return (cardioDays ?? [0, 1, 2, 3, 4, 5, 6])
    .filter((d) => !gym.includes(d) && !g.days.includes(d))
    .sort((a, b) => a - b);
}
/** The week has the fourth session picked: a build or hold week whose long run passes two hours. Null otherwise. */
export function fourthOn(g: Goal, date: string): { act: Exclude<Fourth, 'none'>; mins: number } | null {
  if (!g.fourth || g.fourth === 'none' || !fourthFits(g)) return null;
  const w = goalWeekAt(g, date);
  if (!w || (w.kind !== 'build' && w.kind !== 'hold') || (w.long ?? 0) <= TWO_HOURS) return null;
  return { act: g.fourth, mins: w.easy };
}
export interface GoalGym {
  n: 0 | 1 | 2 | 3;
  was?: { id: string; weekdays: number[]; kept?: KeptSplit };
}
/** Review: the split a goal plan switched from, as it was (its choice with the Monday its easier-week cycle counts
 *  from, and its workouts with the person's swaps and edits), so "Switch back" puts it back exactly. */
export interface KeptSplit {
  split: SplitChoice;
  workouts: Record<string, Workout>;
  order: string[];
  lifts: number;
}

/** The long run each plan aims for, and the lower end of its band (§2.6.2; minutes). 6b: a ride's long ride reaches
 *  about 80% of the event's expected time two weeks out (§5.5.4; past 3 hours in an event plan only, owner Q5), in
 *  minutes; a swim's long swim is the full distance without stopping, in metres (§5.6.4). */
export const TARGET: Readonly<Record<GoalDist, number>> = {
  '5k': 45,
  '10k': 65,
  half: 120,
  marathon: 195,
  ride50: 150,
  ride100: 240,
  ride160: 360,
  swim1500: 1500,
  swim3800: 3800,
  // Cardio extras: a row's long row to the full 2000 m (§5.7.4).
  row2000: 2000,
};
export const LOW: Readonly<Record<GoalDist, number>> = {
  '5k': 40,
  '10k': 60,
  half: 120,
  marathon: 180,
  ride50: 120,
  ride100: 200,
  ride160: 300,
  swim1500: 1200,
  swim3800: 3000,
  row2000: 1600,
};
/** Below these the plan isn't built (§2.13): the long run's top, and the weeks to go. */
export const FLOOR: Readonly<Record<GoalDist, number>> = {
  '5k': 0,
  '10k': 40,
  half: 80,
  marathon: 135,
  ride50: 60,
  ride100: 120,
  ride160: 180,
  swim1500: 800,
  swim3800: 2000,
  row2000: 1000,
};
export const MIN_WEEKS: Readonly<Record<GoalDist, number>> = {
  '5k': 0,
  '10k': 0,
  half: 6,
  marathon: 10,
  ride50: 0,
  ride100: 6,
  ride160: 8,
  swim1500: 0,
  swim3800: 6,
  row2000: 0,
};
/** The fewest runs a week each plan is built on (§2.5); rides, swims and rows 2 (§5.5.4, §5.6.4, §5.7.4). */
export const MIN_RUNS: Readonly<Record<GoalDist, number>> = {
  '5k': 2,
  '10k': 2,
  half: 3,
  marathon: 3,
  ride50: 2,
  ride100: 2,
  ride160: 2,
  swim1500: 2,
  swim3800: 2,
  row2000: 2,
};
/** F1 (owner Q2, Recommended): a marathon plan made from now on aims for 210 minutes. */
export const MARATHON_TOP = 210;
/** F1: or about 32 km at the person's own logged pace, whichever comes first. */
export const MARATHON_KM = 32;
/** Newer runners' long run (Q8: an hour in the first six months). */
export const NEWER_CAP = 60;
/** The shortest long run a plan starts from: less than this, the run/walk start comes first. */
export const MIN_FROM = 20;
/** 6b: the longest session a plan starts from, by activity (minutes; a swim in metres, from 400 m without stopping,
 *  §5.6.2), and the most. */
export const FROM_RANGE: Readonly<Record<GoalAct, readonly [number, number]>> = {
  run: [MIN_FROM, 240],
  cycle: [MIN_FROM, 480],
  swim: [400, 5000],
  // Cardio extras: a row's longest without stopping, in metres.
  row: [500, 5000],
};
/** Easy runs' minutes (§2.15.1: 30–50 on a 5k or 10k plan, 40–60 on a half or marathon); easy rides 45. A swim's easy
 *  swims are worked out from its long swim (easySwim). */
const EASY: Readonly<Record<GoalDist, number>> = {
  '5k': 30,
  '10k': 30,
  half: 40,
  marathon: 40,
  ride50: 45,
  ride100: 45,
  ride160: 45,
  swim1500: 0,
  swim3800: 0,
  row2000: 0,
};
/** Easy weeks after the race before the plan asks what next (§2.12.2). */
const AFTER: Readonly<Record<GoalDist, number>> = {
  '5k': 0,
  '10k': 1,
  half: 2,
  marathon: 3,
  ride50: 1,
  ride100: 1,
  ride160: 2,
  swim1500: 0,
  swim3800: 1,
  row2000: 0,
};
/** Build weeks before each easier week (4+1, the agreed default). */
const CADENCE = 4;
/** The shortest easy session a plan suggests, in minutes (the long run starts from MIN_FROM, 20). */
const MIN_EASY = 20;

const round5 = (m: number): number => Math.max(5, Math.round(m / 5) * 5);
const floor5 = (m: number): number => Math.floor(m / 5) * 5;
const round50 = (m: number): number => Math.max(50, Math.round(m / 50) * 50);
const floor50 = (m: number): number => Math.floor(m / 50) * 50;
/** 6b: events over about 3 hours (the 100 and 160 km rides) take a 14-day taper (§2.10, agreed row 25). */
export const LONG_EVENT: ReadonlySet<GoalDist> = new Set(['ride100', 'ride160']);
/** The taper's weeks, race week included. */
export const taperWeeks = (g: Pick<Goal, 'dist' | 'taper2'>): number =>
  g.dist === 'marathon' ? (g.taper2 ? 2 : 3) : g.dist === 'half' || LONG_EVENT.has(g.dist) ? 2 : 1;
/** The long run this goal aims for, for this runner: a marathon made from 6b on its own `top`. */
export const targetOf = (g: Pick<Goal, 'dist' | 'newer' | 'top'>): number => {
  const t = g.dist === 'marathon' && g.top ? g.top : TARGET[g.dist];
  return g.newer && goalAct(g.dist) === 'run' ? Math.min(t, NEWER_CAP) : t;
};
/** F1: a new marathon plan's long run: 210 minutes, or about 32 km at the person's logged pace (minutes a km) when
 *  that comes first, to 5 minutes; never under the band's low end's floor (FLOOR). */
export const marathonTop = (pace: number | null): number =>
  pace && pace > 0 ? Math.max(FLOOR.marathon, Math.min(MARATHON_TOP, floor5(MARATHON_KM * pace))) : MARATHON_TOP;
/** F4 (C15): a run plan made while running waits ("Start running in two weeks") starts the week running starts; a
 *  ride or swim plan starts this week (review of 6b). */
export const goalStart = (today: string, runStart: string | undefined, dist: GoalDist): string =>
  wkStart(runStart && runStart > today && goalAct(dist) === 'run' ? runStart : today);
/** F3 (mockup 6, Recommended): a recent time read back as an "about" line for the plan's distance (the Riegel formula
 *  with 1.07, calibrated for 10k and half: Vickers 2016), never compared with anything: "About 63 minutes for 10k." */
export function recentWords(r: RecentTime, dist: GoalDist): string {
  const km = { '5k': 5, '10k': 10, half: 21.1 }[r.d],
    m = Math.round(r.mins * (GOAL_KM[dist] / km) ** 1.07),
    t = m < 120 ? `${m} minutes` : goalHm(m),
    d = dist === 'half' ? 'a half marathon' : GOAL_WORDS[dist];
  return `About ${t} for ${d}.`;
}
/** F3: the plans a recent time is offered on (Q7: none for a marathon). */
export const recentOk = (g: Pick<Goal, 'dist'>): boolean => g.dist === '10k' || g.dist === 'half';
/** F1 (owner Q2: new goals only): the long run a marathon goal being saved aims for. A new marathon plan (or one
 *  changed from another distance, or made after a finished one: race day before `today`) gets 210 minutes or about
 *  32 km at the logged pace; a marathon plan being changed keeps what it had (195 for one made before). */
export const goalTop = (
  cur: Pick<Goal, 'dist' | 'top' | 'date'> | undefined,
  dist: GoalDist,
  pace: number | null,
  today: string,
): number | undefined =>
  dist !== 'marathon'
    ? undefined
    : cur?.dist === 'marathon' && !(cur.date && cur.date < today)
      ? cur.top
      : marathonTop(pace);
/** F1: "about 32 km" beside a marathon long run that reaches the plan's own top when 32 km came first. */
export const aboutKm = (g: Pick<Goal, 'dist' | 'top'>, long: number | undefined): number | null =>
  g.dist === 'marathon' && g.top && g.top < MARATHON_TOP && long === g.top ? MARATHON_KM : null;
/** A goal's long session in words: "1 h 35 min", or for a swim or a row "1200 m". */
export const goalAmt = (g: Pick<Goal, 'dist'>, n: number): string => (byMetre(goalAct(g.dist)) ? `${n} m` : goalHm(n));
/** The long session's name: "long run", "long ride", "long swim", "long row". */
export const longWord = (g: Pick<Goal, 'dist'>): string =>
  ({ run: 'long run', cycle: 'long ride', swim: 'long swim', row: 'long row' })[goalAct(g.dist)];
/** F2: whether long runs have walk breaks, and their run and walk minutes. */
export const walksOn = (g: Pick<Goal, 'walk' | 'wr' | 'wrOff'>): boolean => !g.wrOff && (!!g.walk || !!g.wr);
export const ratioOf = (g: Pick<Goal, 'wr'>): WalkRatio => g.wr ?? [9, 1];
/** F2: "Walk breaks in long runs" switched. On: at 9 and 1. Off: none; a walk-break finish plan keeps `walk`, so it
 *  stays without hard sessions (review of 6b), with `wrOff` saying its breaks are off. */
export function walkFlip(g: Goal): Goal {
  const { walk: _w, wr: _r, wrOff: _o, ...rest } = g;
  if (walksOn(g)) return g.walk ? { ...rest, walk: true, wrOff: true } : rest;
  return { ...rest, ...(g.walk ? { walk: true as const } : {}), wr: [9, 1] };
}
/** "Finish with planned walk breaks" (review of 6b): picked on the sheet, walk breaks are on, even on a plan that had
 *  them switched off (the plan being changed carries `wrOff`); saved again untouched, they stay as they were. */
export function walkFinish(g: Goal, picked: boolean): Goal {
  if (!picked) return { ...g, walk: true };
  const { wrOff: _o, ...rest } = g;
  return { ...rest, walk: true };
}
/** 6b: a race word for the goal: a run plan's race, a ride's or swim's event (review). */
export const eventWord = (g: Pick<Goal, 'dist'> | null | undefined): 'race' | 'event' =>
  !g || goalAct(g.dist) === 'run' ? 'race' : 'event';
/** Train for something (review of 6b): the longest-session box when a distance is picked. Kept while the activity
 *  stays the same (nothing picked yet reads as a run, as its label does); another activity asks its own, the plan's
 *  when it is in that activity, or from its logs, or blank. */
export function fromOnPick(
  prev: GoalDist | null,
  next: GoalDist,
  from: string,
  cur: Pick<Goal, 'dist' | 'from'> | undefined,
  logged: (a: GoalAct) => number | null,
): string {
  const a = goalAct(next);
  if (a === (prev ? goalAct(prev) : 'run')) return from;
  if (cur && goalAct(cur.dist) === a) return String(cur.from);
  const l = logged(a);
  return l ? String(l) : '';
}
/** Train for something: what a goal being changed keeps for the new one. Running's own parts go only to a run plan;
 *  the gym days and leg exercises for after the race stay; lighter weeks (the heavy-week ladder, a run plan's) only
 *  while the activity stays the same (review of 6b). */
export function goalCarry(
  cur: Goal | undefined,
  dist: GoalDist,
): Partial<Pick<Goal, 'pickups' | 'wr' | 'wrOff' | 'recent' | 'gym' | 'later' | 'lighter'>> {
  if (!cur) return {};
  const run = goalAct(dist) === 'run',
    same = goalAct(cur.dist) === goalAct(dist);
  return {
    ...(run && cur.pickups ? { pickups: true as const } : {}),
    ...(run && cur.wr ? { wr: cur.wr } : {}),
    ...(run && cur.wrOff ? { wrOff: true as const } : {}),
    ...(run && cur.recent ? { recent: cur.recent } : {}),
    ...(cur.gym ? { gym: cur.gym } : {}),
    ...(cur.later ? { later: [...cur.later] } : {}),
    ...(same && cur.lighter ? { lighter: { ...cur.lighter } } : {}),
  };
}

export interface Step {
  long: number;
  easier?: true;
}
/**
 * The long runs from where you are to the target (§2.6.1): each at most 10% longer than the longest so far, rounded
 * down to 5 minutes, with 5 minutes always allowed; an easier week (two-thirds) after every four. 30 → 60 gives 35,
 * 40, 45, 50, (35), 55, 60. An easier week doesn't cost a step: the 30-day window still holds the last long run.
 */
export function longSteps(from: number, target: number, act: GoalAct = 'run'): Step[] {
  const out: Step[] = [];
  let cur = Math.max(0, from),
    n = 0;
  while (cur < target && out.length < 60) {
    if (n === CADENCE) {
      out.push({ long: byMetre(act) ? round50((cur * 2) / 3) : round5((cur * 2) / 3), easier: true });
      n = 0;
      continue;
    }
    cur = Math.min(target, cur + stepOf(act, cur));
    out.push({ long: cur });
    n++;
  }
  return out;
}
/** One long-session step (agreed row 6): runs 10% or 5 minutes; 6b (owner Q5), rides 20% or 15 minutes, with a date
 *  or without (owner, 22 Dec); swims and rows 10% or 100 m (200 m once past 1000 m), to 50 m (a row loads the back, so
 *  not the ride's 20%: §5.7.4). */
function stepOf(act: GoalAct, cur: number): number {
  if (act === 'cycle') return Math.max(15, floor5(cur * 0.2));
  if (byMetre(act)) return Math.max(cur >= 1000 ? 200 : 100, floor50(cur * 0.1));
  return Math.max(5, floor5(cur * 0.1));
}
/** A goal's long-session steps. */
const stepsOf = (g: Goal): Step[] => longSteps(g.from, targetOf(g), goalAct(g.dist));

export type WeekKind = 'base' | 'build' | 'easier' | 'hold' | 'taper' | 'race' | 'after';
export interface GoalWeek {
  monday: string;
  kind: WeekKind;
  /** The long run's minutes; none in race week and the weeks after. */
  long?: number;
  /** Each easy run's minutes. */
  easy: number;
  /** One hard session this week (some experience, three runs or more, build and hold weeks only; §2.7). */
  hard?: 'tempo' | 'intervals';
  /** Week n of the plan (from 1), and how many there are to race day. */
  no: number;
  of?: number;
}
export type Fit = 'ok' | 'little' | 'short' | 'far';
export interface Built {
  /** The weeks from the start to race week; with no date, the build and the first hold week. */
  weeks: GoalWeek[];
  /** The longest run the plan reaches, and how well the date fits (§2.13). */
  reach: number;
  fit: Fit;
  /** Weeks to race week (counting both), and weeks the whole plan would take. */
  have?: number;
  need: number;
  /** Weeks of easy running before the steps start (spare weeks go to the base). */
  spare: number;
}

/** Weeks from the start's Monday to race day's Monday, both counted. */
export const weeksTo = (start: string, date: string): number =>
  Math.floor(diffD(wkStart(date), wkStart(start)) / 7) + 1;
/** The earliest race day the whole plan fits: the race-day weekday, that many weeks on. */
export function earliestDate(g: Goal): string {
  const need = Math.max(stepsOf(g).length + taperWeeks(g), MIN_WEEKS[g.dist]),
    wd = g.date ? dow(g.date) : g.longDay;
  return addD(wkStart(g.start), (need - 1) * 7 + ((wd + 6) % 7));
}
/** The earliest later race day whose plan fits (review: a "later date" must build), or null (a newer runner's half
 *  or marathon fits no date yet). */
export function laterFit(g: Goal): string | null {
  if (!g.date) return null;
  const d = earliestDate(g),
    f = buildGoal({ ...g, date: d, walk: undefined }).fit;
  return d > g.date && d <= addD(wkStart(g.start), MAX_AHEAD) && (f === 'ok' || f === 'little') ? d : null;
}
/** Two years ahead at most (review: a far-off date would build thousands of weeks). */
export const MAX_AHEAD = 730;
/** Hours and minutes as the plan says them: "45 min", "1 hour", "1 h 35 min", "2 hours". */
export const goalHm = (m: number): string =>
  m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} hour${m === 60 ? '' : 's'}`;
/** The day the plan asks what next: after race week and its easy weeks (§2.12.2; review). */
export const finishedFrom = (g: Goal): string | null =>
  g.date ? addD(wkStart(g.date), 7 * (1 + AFTER[g.dist])) : null;

const built = new Map<string, Built>();
/** The plan laid out: long runs counted back from race day (taper, peak, steps, then spare weeks as the base).
 *  Kept for the last few goals asked about: every day of a week reads it. */
export function buildGoal(g: Goal): Built {
  const key = JSON.stringify(g),
    hit = built.get(key);
  if (hit) return hit;
  const out = layOut(g);
  if (built.size > 40) built.clear();
  built.set(key, out);
  return out;
}
/** 6b: a swim's easy swims (and a row's easy rows), from the week's long one (about 60%, at least 300 m); runs and
 *  rides by the plan. */
const easyOf = (g: Goal, long: number, f: number): number =>
  byMetre(goalAct(g.dist)) ? Math.max(300, round50(long * 0.6 * f)) : EASY[g.dist] * f;
/** A third off a long session (an easier week), to 5 minutes or 50 m. */
const two3 = (g: Goal, n: number): number => (byMetre(goalAct(g.dist)) ? round50((n * 2) / 3) : round5((n * 2) / 3));
/** 6b: whether a week has a hard session. Only a "Get quicker" plan (Tom, 1 Jan: Go further is a finish plan), with
 *  three sessions or more and past the easy weeks a new or returning person still has (easyWks). Runs: some
 *  experience, no walk-break finish plan, and a long run of 30 minutes or more (the base, running.md row 19). Rides,
 *  swims and rows: from week 5 (none in the first four weeks, §5.5.4, §5.6.4, §5.7.4). */
export const QUICK_BASE = 30;
const hardIn = (g: Goal, i: number, long: number | undefined): boolean =>
  g.aim === 'quicker' &&
  g.days.length >= 3 &&
  i >= (g.easyWks ?? 0) &&
  (goalAct(g.dist) === 'run' ? !g.newer && !g.walk && (long ?? g.from) >= QUICK_BASE : i >= 4);
function layOut(g: Goal): Built {
  const target = targetOf(g),
    seq = stepsOf(g),
    tw = taperWeeks(g),
    start = wkStart(g.start),
    need = seq.length + tw,
    swim = byMetre(goalAct(g.dist));
  const hardKind = hardOf(g);
  const wk = (i: number, kind: WeekKind, long: number | undefined, easy: number, of?: number): GoalWeek => ({
    monday: addD(start, i * 7),
    kind,
    ...(long != null ? { long } : {}),
    // Never an easy session longer than the week's long one (Tom, 1 Jan: never start above what you can do now).
    easy:
      long != null && long < easy
        ? swim
          ? Math.max(300, round50(long))
          : Math.max(MIN_EASY, round5(long))
        : swim
          ? Math.max(300, round50(easy))
          : Math.max(MIN_EASY, round5(easy)),
    ...(hardIn(g, i, long) && (kind === 'build' || kind === 'hold') ? { hard: hardKind } : {}),
    no: i + 1,
    ...(of != null ? { of } : {}),
  });
  if (!g.date) {
    // No date: build to the distance, then hold there (shown as its first week). A newer runner's half or marathon
    // isn't built, with or without a date (Q8).
    const weeks = seq.map((s, i) =>
        wk(i, s.easier ? 'easier' : 'build', s.long, easyOf(g, s.long, s.easier ? 0.7 : 1)),
      ),
      reach = Math.max(target, g.from),
      h = holdAt(g, seq, seq.length);
    weeks.push(wk(seq.length, h.kind, h.long, h.easy));
    return {
      weeks,
      reach,
      fit: g.newer && target < LOW[g.dist] ? 'far' : 'ok',
      need: seq.length,
      spare: 0,
    };
  }
  const have = weeksTo(start, g.date),
    room = Math.max(0, have - tw);
  let steps = seq.slice(0, room);
  // The week before the taper is the peak, never an easier week.
  while (steps.at(-1)?.easier) steps = steps.slice(0, -1);
  const spare = room - steps.length,
    reach = Math.max(g.from, ...steps.map((s) => s.long)),
    fit: Fit =
      have < MIN_WEEKS[g.dist] || (g.newer && target < LOW[g.dist])
        ? 'far'
        : reach >= Math.min(target, LOW[g.dist])
          ? steps.length === seq.length
            ? 'ok'
            : 'little'
          : reach < FLOOR[g.dist]
            ? 'far'
            : 'short';
  const weeks: GoalWeek[] = [];
  // Spare weeks first: easy running at your current long run, with the easier week in its place (never the week
  // before the taper).
  for (let i = 0; i < spare; i++)
    weeks.push(
      (i + 1) % (CADENCE + 1) === 0 && (steps.length || i < spare - 1)
        ? wk(i, 'easier', two3(g, g.from), easyOf(g, g.from, 0.7), have)
        : wk(i, 'base', g.from, easyOf(g, g.from, 1), have),
    );
  steps.forEach((s, j) => {
    weeks.push(wk(spare + j, s.easier ? 'easier' : 'build', s.long, easyOf(g, s.long, s.easier ? 0.7 : 1), have));
  });
  // The taper: each week lower than the one before, the number of runs kept (§2.10). 6b: events over about 3 hours
  // take 14 days, as the half's two weeks (§5.5.4).
  const peak = reach,
    e = (f: number): number => easyOf(g, peak, f),
    taper: { long?: number; easy: number }[] =
      g.dist === 'marathon'
        ? g.taper2
          ? [{ long: Math.min(120, round5((peak * 2) / 3)), easy: e(0.7) }, { easy: e(0.5) }]
          : [
              { long: Math.min(120, round5((peak * 2) / 3)), easy: e(0.8) },
              { long: Math.min(90, round5(peak / 2)), easy: e(0.6) },
              { easy: e(0.5) },
            ]
        : g.dist === 'half' || LONG_EVENT.has(g.dist)
          ? [{ long: round5(peak * 0.6), easy: e(0.8) }, { easy: e(0.5) }]
          : [{ easy: e(0.6) }];
  taper.slice(-Math.min(have, tw)).forEach((t, j, all) => {
    const i = spare + steps.length + j,
      race = j === all.length - 1;
    weeks.push(wk(i, race ? 'race' : 'taper', t.long, t.easy, have));
  });
  return { weeks, reach, fit, have, need, spare };
}

/** The plan's week for a Monday: its build week, the hold after a no-date build, or the easy weeks after the race
 *  (then easy runs until you choose what next). Null before the start. */
export function goalWeekAt(g: Goal, date: string): GoalWeek | null {
  const monday = wkStart(date),
    start = wkStart(g.start),
    i = Math.floor(diffD(monday, start) / 7);
  if (i < 0) return null;
  const b = buildGoal(g),
    w = b.weeks[i];
  if (w) return w;
  if (!g.date) {
    const h = holdAt(g, stepsOf(g), i),
      hard = b.weeks.find((x) => x.hard)?.hard ?? (hardIn(g, i, h.long) ? hardOf(g) : undefined);
    return { monday, ...h, no: i + 1, ...(h.kind === 'hold' && hard ? { hard } : {}) };
  }
  // After the race: short easy runs only (§2.12.2), the marathon's first week from the Thursday.
  const after = i - b.weeks.length,
    swim = byMetre(goalAct(g.dist)),
    first = goalAct(g.dist) === 'cycle' ? 30 : 20;
  return {
    monday,
    kind: 'after',
    easy: swim ? Math.max(300, round50(easyOf(g, g.from, 1))) : after < AFTER[g.dist] ? first : EASY[g.dist],
    no: i + 1,
  };
}

/** The hard session's kind: intervals for a 5k, a ride, a swim or a row; tempo for longer runs. */
const hardOf = (g: Goal): 'tempo' | 'intervals' =>
  g.dist === '5k' || goalAct(g.dist) !== 'run' ? 'intervals' : 'tempo';
/** A no-date plan's week `i` once the steps are done: the target, with an easier week after every four, counted on
 *  from the build weeks since the last easier one (review #7). */
function holdAt(g: Goal, seq: readonly Step[], i: number): { kind: 'hold' | 'easier'; long: number; easy: number } {
  const lastEasy = seq.map((s) => !!s.easier).lastIndexOf(true),
    since = seq.length - 1 - lastEasy,
    k = i - seq.length,
    long = Math.max(targetOf(g), g.from),
    swim = byMetre(goalAct(g.dist)),
    r = (n: number): number => (swim ? Math.max(300, round50(n)) : Math.max(20, round5(n)));
  return (since + k) % (CADENCE + 1) === CADENCE
    ? { kind: 'easier', long: two3(g, long), easy: r(easyOf(g, long, 0.7)) }
    : { kind: 'hold', long, easy: r(easyOf(g, long, 1)) };
}

export interface GoalRun {
  day: number;
  /** "long", "easy", "hard" or the race. */
  kind: 'long' | 'easy' | 'hard' | 'race';
  mins?: number;
  km?: number;
  hard?: 'tempo' | 'intervals';
  /** 3 relaxed pick-ups of about 20 seconds at the end (§2.7): not a hard session. */
  pickups?: true;
}
/** The runs of a week, Monday to Sunday: the long run on its day, easy runs on your other days, the hard session on
 *  the easy day furthest from the long run, the race on race day with nothing after it or the day before. */
export function goalRuns(g: Goal, date: string): GoalRun[] {
  const w = goalWeekAt(g, date);
  if (!w) return [];
  const days = [...new Set(g.days)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)),
    raceDay = g.date && wkStart(g.date) === w.monday ? dow(g.date) : null,
    ord = (d: number): number => (d + 6) % 7,
    afterFrom = w.kind === 'after' && g.date && Math.floor(diffD(w.monday, wkStart(g.date)) / 7) === 1 ? 3 : 0,
    // A Monday race: nothing the Sunday before (review #3).
    mondayRace = !!g.date && dow(g.date) === 1 && wkStart(g.date) === addD(w.monday, 7);
  const out: GoalRun[] = [];
  for (const d of days) {
    if (raceDay != null && ord(d) >= ord(raceDay) - 1) continue;
    if (mondayRace && d === 0) continue;
    if (w.kind === 'after' && g.dist === 'marathon' && ord(d) < afterFrom) continue;
    if (d === g.longDay && w.long != null) out.push({ day: d, kind: 'long', mins: w.long });
    else out.push({ day: d, kind: 'easy', mins: w.easy });
  }
  if (raceDay != null) out.push({ day: raceDay, kind: 'race', km: GOAL_KM[g.dist] });
  if (w.hard) {
    const far = (d: number): number => {
      const gap = Math.abs(ord(d) - ord(g.longDay));
      return Math.min(gap, 7 - gap);
    };
    const pick = out.filter((r) => r.kind === 'easy').sort((a, b) => far(b.day) - far(a.day))[0];
    if (pick && far(pick.day) >= 2) {
      pick.kind = 'hard';
      pick.hard = w.hard;
    }
  }
  // Pick-ups (§2.15.1 #7, Q9): on one easy run a week, in plans with a hard session or when switched on; never in
  // the weeks after the race. In race week, on the first easy run.
  // A plan with a hard session has them every week but base and after weeks (review: taper and race week too).
  // Runs only (6b: a ride or swim plan's hard sessions are its own).
  if (
    goalAct(g.dist) === 'run' &&
    (g.pickups || buildGoal(g).weeks.some((x) => x.hard)) &&
    w.kind !== 'after' &&
    w.kind !== 'base'
  ) {
    const easy = out.filter((r) => r.kind === 'easy').sort((a, b) => ord(a.day) - ord(b.day));
    const pick = w.kind === 'race' ? easy[0] : easy.at(-1);
    if (pick) pick.pickups = true;
  }
  return out.sort((a, b) => ord(a.day) - ord(b.day));
}
/* ---------- Race plans 6a, D2: the heavy-week ladder ---------- */
/** D2: the step a week was made lighter to (0: none). */
export const lighterStep = (g: Goal | undefined | null, d: string): number => g?.lighter?.[wkStart(d)] ?? 0;
/**
 * D2 (owner, 21 Dec, Recommended: one step at a time, in a fixed order): the steps that change something this week,
 * from 1 to 5: 1 gym accessories out and main lifts at 2 sets (with a split); 2 one gym session instead of two or more;
 * 3 the shortest easy run out (or, at two runs, easy runs a third shorter); 4 half the hard run's repeats; 5 the long
 * run up to a third shorter. Never below 2 runs and 1 gym session. Only in a plan's own weeks before the taper.
 */
export function ladderSteps(g: Goal, d: string, gym: { split: boolean; days: number }): number[] {
  const w = goalWeekAt(g, d);
  if (!w || w.kind === 'taper' || w.kind === 'race' || w.kind === 'after') return [];
  const runs = goalRuns(g, d),
    out: number[] = [];
  if (gym.split && gym.days >= 1) out.push(1);
  if (gym.split && gym.days >= 2) out.push(2);
  if (runs.some((r) => r.kind === 'easy')) out.push(3);
  if (runs.some((r) => r.kind === 'hard')) out.push(4);
  if (runs.some((r) => r.kind === 'long')) out.push(5);
  return out;
}
/**
 * D2: a week's runs made lighter to `step` (3 and up): the shortest easy run out while at least 2 runs stay (else easy
 * runs a third shorter), the hard run marked for half its repeats (4), and the long run a third shorter (5).
 */
export function lighterRuns(runs: readonly GoalRun[], step: number): (GoalRun & { half?: true })[] {
  let out: (GoalRun & { half?: true })[] = runs.map((r) => ({ ...r }));
  if (step >= 3) {
    const easy = out.filter((r) => r.kind === 'easy').sort((a, b) => (a.mins ?? 0) - (b.mins ?? 0) || b.day - a.day);
    const first = easy[0],
      left = out.filter((r) => r.kind !== 'race').length;
    if (first && left - 1 >= 2) out = out.filter((r) => r !== first);
    else for (const r of easy) r.mins = round5(((r.mins ?? 30) * 2) / 3);
  }
  if (step >= 4) for (const r of out) if (r.kind === 'hard') r.half = true;
  if (step >= 5) for (const r of out) if (r.kind === 'long' && r.mins) r.mins = round5((r.mins * 2) / 3);
  return out;
}

/** Race plans 6a, D1: the plan's easier weeks by number ("weeks 4, 8, 12 and 16"), as the preview names them. */
export const easierWeekNos = (g: Goal): number[] =>
  buildGoal(g)
    .weeks.filter((w) => w.kind === 'easier')
    .map((w) => w.no);
/** D1: with the gym's easier weeks lined up, whether a day's week is an easier one, from the plan's start to race
 *  week (no date: while the plan runs); null outside the plan, or when not lined up (the split's own cycle then). */
export function lineUpOn(g: Goal | undefined | null, d: string): boolean | null {
  if (!g?.lineUp) return null;
  const w = goalWeekAt(g, d);
  if (!w || w.kind === 'after') return null;
  return w.kind === 'easier';
}
/** The last three weeks to race day, race day included (#26: lifting near the race). */
export const nearRace = (g: Goal | undefined | null, d: string): boolean =>
  !!g?.date && d >= addD(g.date, -20) && d <= g.date;
/** Race plans 6a, C (#26, by distance): the last leg session falls at least this many days before race day (3, 6 or
 *  9); after it, leg lifts are left out until the day after the race. */
export const LEGS_OUT: Readonly<Record<GoalDist, number>> = {
  '5k': 3,
  '10k': 3,
  half: 6,
  marathon: 9,
  // 6b: rides by the event's length as the runs; a pool swim (and a 2 km row) as the shortest.
  ride50: 3,
  ride100: 6,
  ride160: 9,
  swim1500: 3,
  swim3800: 3,
  row2000: 3,
};
/** C: after race day, weight go-ups for the legs and new exercises wait this many days. */
export const AFTER_HOLD = 14;
/** C: where a day stands against the race: `eased` (the last three weeks, leg lifts at half the sets), `noLegs` (after
 *  the last leg session's day, leg lifts left out), `noLift` (the day before the race: no gym session), `afterHold` (two weeks after the race: leg go-ups and new exercises
 *  wait); null otherwise. Read with the goal as the day had it (exerciseOn), so a day gone by never changes. */
export type RacePhase = 'eased' | 'noLegs' | 'noLift' | 'afterHold';
export function racePhase(g: Goal | undefined | null, d: string): RacePhase | null {
  if (!g?.date) return null;
  if (d > g.date) return d <= addD(g.date, AFTER_HOLD) ? 'afterHold' : null;
  // The day before the race: no gym session at all, upper body included (`noLift`, leg lifts out as in noLegs).
  if (d === addD(g.date, -1)) return 'noLift';
  if (d > addD(g.date, -LEGS_OUT[g.dist])) return 'noLegs';
  return nearRace(g, d) ? 'eased' : null;
}
/** C: whether leg lifts are left out on a day (after the last leg session's day, the day before the race included). */
export const legsOut = (p: RacePhase | null): boolean => p === 'noLegs' || p === 'noLift';
/** C: the last leg session before the race: the latest of the split's legs weekdays at least LEGS_OUT days before race
 *  day; null with no date or no legs days. */
export function lastLegsDay(g: Goal | undefined | null, legsWeekdays: readonly number[]): string | null {
  if (!g?.date || !legsWeekdays.length) return null;
  for (let k = LEGS_OUT[g.dist]; k < LEGS_OUT[g.dist] + 7; k++) {
    const d = addD(g.date, -k);
    if (legsWeekdays.includes(dow(d))) return d;
  }
  return null;
}
/** C (Q8): a leg exercise waiting for the race ("Add after the race") is left out of its workout until race day has
 *  passed. */
export const waitsForRace = (g: Goal | undefined | null, d: string, workout: string, id: string): boolean =>
  !!g?.date && d <= g.date && !!g.later?.includes(`${workout}:${id}`);
/** Leg lifts (#26): squats, hinges, hip thrusts, single-leg work, knee and hip machines, calves (straight and bent
 *  knee), and Team and Racket sport's side lunges and inner-thigh work (22 Dec), so a leg cut-off before an event and
 *  the lighter weeks include them. */
export const LEG_PATTERNS: ReadonlySet<string> = new Set([
  'squat',
  'hinge',
  'thrust',
  'single',
  'kneeext',
  'kneeflex',
  'abduct',
  'calf',
  'calfbent',
  'sideways',
  'adduct',
]);

/** What the date check says (§2.13), and the choices when it's short (nothing picked). */
export function fitWords(g: Goal, b: Built): string | null {
  const hm = (n: number): string => goalAmt(g, n),
    noun = { run: 'run', cycle: 'ride', swim: 'swim', row: 'row' }[goalAct(g.dist)];
  if (b.fit === 'far' && g.newer && targetOf(g) < LOW[g.dist])
    return `Long runs stay at an hour in your first six months of running, so I can’t build a ${GOAL_WORDS[g.dist].toLowerCase()} plan yet. Here is what I can build.`;
  if (!g.date || b.have == null) return null;
  if (b.fit === 'ok')
    return b.spare
      ? `${b.have} weeks to go. Your plan takes ${b.need}; the first ${b.spare === 1 ? 'week is an easy week' : `${b.spare} are easy weeks`}.`
      : `${b.have} weeks to go.`;
  if (b.fit === 'little') return `Your longest ${noun} reaches ${hm(b.reach)} before the taper.`;
  if (b.fit === 'short')
    return `There are ${b.have} weeks to go. Stepping up from your ${hm(g.from)} ${noun} gets to about ${hm(b.reach)} by then.`;
  return `I can’t build a ${GOAL_WORDS[g.dist].toLowerCase()} plan for that date within the app’s limits. Here is what I can build.`;
}
/** The next shorter distance in the same activity whose plan fits the same date, if any. */
export function shorterFit(g: Goal): GoalDist | null {
  const list = sameAct(g.dist),
    i = list.indexOf(g.dist);
  for (let j = i - 1; j >= 0; j--) {
    const d = list[j] as GoalDist,
      f = buildGoal({ ...g, dist: d, walk: undefined }).fit;
    if (f === 'ok' || f === 'little') return d;
  }
  return null;
}
/** The distances in a goal's activity, shortest first. */
export const sameAct = (d: GoalDist): readonly GoalDist[] =>
  ({ run: RUN_DISTS, cycle: RIDE_DISTS, swim: SWIM_DISTS, row: ROW_DISTS })[goalAct(d)];

/** A stored goal, made safe, or undefined. */
export function cleanGoal(raw: unknown): Goal | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const isDate = (s: unknown): s is string =>
    typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && addD(s, 0) === s;
  if (!GOAL_DISTS.includes(r.dist as GoalDist) || !isDate(r.start)) return undefined;
  const days = Array.isArray(r.days)
    ? [...new Set(r.days.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))]
    : [];
  if (!days.length || !Number.isInteger(r.longDay) || !days.includes(r.longDay as number)) return undefined;
  if (typeof r.from !== 'number' || !Number.isFinite(r.from)) return undefined;
  const dist = r.dist as GoalDist,
    act = goalAct(dist),
    [lo, hi] = FROM_RANGE[act];
  const out: Goal = {
    dist,
    days: days.sort((a, b) => a - b),
    longDay: r.longDay as number,
    from: Math.min(hi, Math.max(lo, Math.round(r.from))),
    start: wkStart(r.start),
  };
  if (out.days.length < MIN_RUNS[out.dist]) return undefined;
  if (isDate(r.date) && r.date >= out.start && r.date <= addD(out.start, MAX_AHEAD + 7)) out.date = r.date;
  // Running's own parts (6b: a ride or swim plan has none of them).
  if (act === 'run') {
    if (r.newer === true) out.newer = true;
    if (r.walk === true) out.walk = true;
    if (r.pickups === true) out.pickups = true;
    const w = Array.isArray(r.wr) && r.wr.length === 2 ? (r.wr as unknown[]) : null,
      wr = w ? WALK_RATIOS.find((x) => x[0] === w[0] && x[1] === w[1]) : undefined;
    if (wr) out.wr = wr;
    if (r.wrOff === true && out.walk) out.wrOff = true;
    const rec = cleanRecent(r.recent);
    if (rec && (out.dist === '10k' || out.dist === 'half')) out.recent = rec;
  }
  if (r.taper2 === true && out.dist === 'marathon') out.taper2 = true;
  if (r.aim === 'quicker') out.aim = 'quicker';
  if (Number.isInteger(r.easyWks) && (r.easyWks as number) > 0 && (r.easyWks as number) <= 6)
    out.easyWks = r.easyWks as number;
  if (
    out.dist === 'marathon' &&
    typeof r.top === 'number' &&
    Number.isInteger(r.top) &&
    r.top % 5 === 0 &&
    r.top >= FLOOR.marathon &&
    r.top <= MARATHON_TOP
  )
    out.top = r.top;
  const gym = cleanGym(r.gym);
  if (gym) out.gym = gym;
  if (r.lineUp === true) out.lineUp = true;
  if (Array.isArray(r.later)) {
    const later = [
      ...new Set(
        r.later.filter(
          (x): x is string => typeof x === 'string' && /^[A-Za-z0-9_-]{1,24}:[A-Za-z0-9_-]{1,40}$/.test(x),
        ),
      ),
    ].slice(0, MAX_LATER);
    if (later.length) out.later = later;
  }
  // Batch G: the fourth session only where it is asked; the note's answer on a Monday.
  if (FOURTHS.includes(r.fourth as Fourth) && fourthFits(out)) out.fourth = r.fourth as Fourth;
  if (r.lighter && typeof r.lighter === 'object' && !Array.isArray(r.lighter)) {
    const kept = Object.entries(r.lighter as Record<string, unknown>)
      .filter(
        ([m, n]) => isDate(m) && dow(m) === 1 && Number.isInteger(n) && (n as number) >= 1 && (n as number) <= LADDER,
      )
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .slice(-MAX_LIGHTER);
    if (kept.length) out.lighter = Object.fromEntries(kept) as Record<string, number>;
  }
  return out;
}
/** F3: a stored recent time, made safe: a distance, whole minutes from 10 to 300 and a real day (a course stored
 *  before the question was cut is left behind). */
function cleanRecent(raw: unknown): RecentTime | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  if (r.d !== '5k' && r.d !== '10k' && r.d !== 'half') return undefined;
  if (typeof r.mins !== 'number' || !Number.isInteger(r.mins) || r.mins < 10 || r.mins > 300) return undefined;
  if (typeof r.on !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(r.on) || addD(r.on, 0) !== r.on) return undefined;
  return { d: r.d, mins: r.mins, on: r.on };
}
/** At most this many leg exercises waiting for the race, and lightened weeks kept. */
const MAX_LATER = 20,
  MAX_LIGHTER = 30;
/** The heavy-week ladder's steps (D2). */
export const LADDER = 5;
function cleanGym(raw: unknown): GoalGym | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  if (r.n !== 0 && r.n !== 1 && r.n !== 2 && r.n !== 3) return undefined;
  const out: GoalGym = { n: r.n };
  const w = r.was as Record<string, unknown> | undefined;
  if (
    w &&
    typeof w === 'object' &&
    typeof w.id === 'string' &&
    /^[a-z0-9]{1,12}$/.test(w.id) &&
    Array.isArray(w.weekdays)
  ) {
    const days = w.weekdays.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6);
    if (days.length && days.length <= 6 && new Set(days).size === days.length) {
      out.was = { id: w.id, weekdays: days };
      const kept = cleanKept(w.kept);
      if (kept && kept.split.id === w.id && kept.split.weekdays.join() === days.join()) out.was.kept = kept;
    }
  }
  return out;
}
function cleanKept(raw: unknown): KeptSplit | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>,
    split = cleanChoice(r.split),
    workouts = cleanWorkouts(r.workouts),
    keys = Object.keys(workouts),
    order = Array.isArray(r.order) ? r.order.filter((k): k is string => typeof k === 'string' && keys.includes(k)) : [];
  if (!split || !keys.length || !Number.isInteger(r.lifts) || (r.lifts as number) < 1 || (r.lifts as number) > 7)
    return undefined;
  for (const k of keys) if (!order.includes(k)) order.push(k);
  return { split, workouts, order: [...new Set(order)], lifts: r.lifts as number };
}
