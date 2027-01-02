// One goal builder for set-up's "Your cardio goal" and the Train for something sheet (Tom, 1 Jan: decision 4 and the
// review's section 7), so the two can never drift apart: the answers as given, the goal they make, the plan it builds,
// the date check's choices (running.md §2.13: four equal choices, nothing picked), and what is still missing. Pure.
import type { AbilityAct, CardioPlan } from './cardio.ts';
import { type Exp, expLevel, expOf, newerOf } from './experience.ts';
import {
  type Built,
  buildGoal,
  byMetre,
  FROM_RANGE,
  type Fourth,
  GOAL_WORDS,
  type Goal,
  goalAct,
  goalCarry,
  type GoalAct,
  type GoalDist,
  goalStart,
  goalTop,
  laterFit,
  MIN_FROM,
  MIN_RUNS,
  shorterFit,
  walkFinish,
} from './goalplan.ts';
import { longestRun, stageFor } from './runwalk.ts';

/** "What's your goal?" in set-up: General fitness (no goal plan), Go further or Get quicker. */
export type Aim = 'fitness' | 'further' | 'quicker';
/** The date check's four equal choices. */
export type Choice = 'later' | 'shorter' | 'walk' | 'keep';
export interface GoalAnswers {
  aim: Aim | null;
  dist: GoalDist | null;
  dated: 'date' | 'none' | null;
  date: string;
  /** The longest session in the last 30 days, as typed or picked (minutes; a swim or a row in metres). */
  from: string;
  /** Running for under six months (half or marathon: the 60-minute long run, running row 20), or not. */
  newer: 'newer' | 'longer' | null;
  days: readonly number[];
  longDay: number | null;
  taper2?: boolean;
  fourth?: Fourth | null;
  choice?: Choice | null;
  /** A choice tapped now, not the one a plan being changed came with (walkFinish). */
  picked?: boolean;
}
export const NO_GOAL: GoalAnswers = {
  aim: null,
  dist: null,
  dated: null,
  date: '',
  from: '',
  newer: null,
  days: [],
  longDay: null,
};
export interface GoalCtx {
  today: string;
  /** The day running starts, when it waits (C15). */
  runStart?: string | undefined;
  /** The logged pace, for a marathon's long run (F1). */
  pace: number | null;
  /** The goal being changed, if any. */
  cur?: Goal | undefined;
  /** Weeks from the start with no hard session (a new or returning person's easy weeks). */
  easyWks?: number;
}
export interface GoalMade {
  /** The goal the answers make, before the date check's choice; null until every answer is in. */
  goal: Goal | null;
  built: Built | null;
  /** The date is too close: the choices are offered. */
  short: boolean;
  later: string | null;
  shorter: GoalDist | null;
  /** What saving builds: the goal with the choice made, or null while a choice is still needed. */
  final: Goal | null;
}

/** Whether the plan asks how long the person has been running: a run plan only (set-up asks it only for a half or
 *  marathon, where it changes the long run; the sheet always, as before). */
export const newerAsked = (dist: GoalDist | null): boolean => !!dist && goalAct(dist) === 'run';
const fromRange = (dist: GoalDist | null): readonly [number, number] => FROM_RANGE[dist ? goalAct(dist) : 'run'];
export function fromOk(a: Pick<GoalAnswers, 'dist' | 'from'>): boolean {
  const [lo, hi] = fromRange(a.dist),
    n = Number(a.from);
  return a.from.trim() !== '' && Number.isFinite(n) && n >= lo && n <= hi;
}
/** The goal and its plan, from the answers. */
export function goalOf(a: GoalAnswers, ctx: GoalCtx): GoalMade {
  const none: GoalMade = { goal: null, built: null, short: false, later: null, shorter: null, final: null };
  const dist = a.dist,
    ld = a.longDay != null && a.days.includes(a.longDay) ? a.longDay : null;
  if (
    !dist ||
    (a.aim !== 'further' && a.aim !== 'quicker') ||
    !a.dated ||
    (a.dated === 'date' && !a.date) ||
    !fromOk(a) ||
    (newerAsked(dist) && a.newer == null) ||
    ld == null
  )
    return none;
  const run = goalAct(dist) === 'run',
    top = goalTop(ctx.cur, dist, dist === 'marathon' ? ctx.pace : null, ctx.today),
    goal: Goal = {
      dist,
      ...(a.dated === 'date' ? { date: a.date } : {}),
      days: [...a.days].sort((x, y) => x - y),
      longDay: ld,
      from: Math.round(Number(a.from)),
      // F4: built from this week, or (a run plan) from the week running starts while it waits.
      start: goalStart(ctx.today, ctx.runStart, dist),
      ...(run && a.newer === 'newer' ? { newer: true as const } : {}),
      ...(a.aim === 'quicker' ? { aim: 'quicker' as const } : {}),
      ...(ctx.easyWks ? { easyWks: Math.min(6, ctx.easyWks) } : {}),
      ...(dist === 'marathon' && a.taper2 ? { taper2: true as const } : {}),
      ...(top ? { top } : {}),
      // Kept from the plan being changed (cleanGoal keeps what fits).
      ...goalCarry(ctx.cur, dist),
      ...(a.fourth ? { fourth: a.fourth } : {}),
    },
    built = buildGoal(goal),
    short = built.fit === 'short' || built.fit === 'far',
    later = short ? laterFit(goal) : null,
    shorter = short ? shorterFit(goal) : null;
  let final: Goal | null = null;
  if (!short) final = goal;
  else if (a.choice === 'later' && later) final = { ...goal, date: later };
  else if (a.choice === 'shorter' && shorter) final = { ...goal, dist: shorter };
  else if (built.fit === 'short' && a.choice === 'walk' && run) final = walkFinish(goal, !!a.picked);
  else if (built.fit === 'short' && a.choice === 'keep') final = goal;
  return { goal, built, short, later, shorter, final };
}
/** What is still missing, as Save (and Next) names it. */
export function goalMissing(a: GoalAnswers): string[] {
  const noun = NOUN[a.dist ? goalAct(a.dist) : 'run'];
  return [
    !a.dist ? 'what you’re training for' : '',
    a.aim !== 'further' && a.aim !== 'quicker' ? 'Go further or Get quicker' : '',
    !a.dated || (a.dated === 'date' && !a.date) ? 'the date' : '',
    a.from.trim() === '' ? `your longest ${noun}` : '',
    newerAsked(a.dist) && a.newer == null ? 'how long you’ve been running' : '',
    !a.days.length ? `the days you could ${noun}` : '',
    a.longDay == null && a.days.length ? `the long ${noun}’s day` : '',
  ].filter(Boolean);
}
const NOUN: Record<GoalAct, string> = { run: 'run', cycle: 'ride', swim: 'swim', row: 'row' };
/** Why the answers can't make a plan, once none is missing (the longest session out of range, too few days). */
export function goalProblem(a: GoalAnswers): string | null {
  if (!a.dist) return null;
  const act = goalAct(a.dist),
    [lo, hi] = fromRange(a.dist),
    n = Number(a.from);
  if (!fromOk(a))
    return byMetre(act)
      ? n < lo
        ? `Distance plans start from ${lo} m without stopping.`
        : `Enter your longest ${NOUN[act]} in metres, up to ${hi}.`
      : act === 'cycle'
        ? `Enter your longest ride in minutes, from ${lo} to ${hi}.`
        : n < MIN_FROM
          ? 'Start with the run/walk start first: add a run to your week and pick how long you can run.'
          : 'Enter your longest run in minutes, up to 240.';
  if (a.days.length < MIN_RUNS[a.dist])
    return act === 'run'
      ? `A ${GOAL_WORDS[a.dist].toLowerCase()} plan needs ${MIN_RUNS[a.dist]} run days a week.${a.days.length >= MIN_RUNS['10k'] ? ` With ${a.days.length}, I can build a 10k plan.` : ''}`
      : `A ${GOAL_WORDS[a.dist].toLowerCase()} plan needs ${MIN_RUNS[a.dist]} days a week.`;
  return null;
}

/** The activity a goal's experience comes from, and its word ("run", "ridden"). */
const PAST: Record<GoalAct, string> = { run: 'run', cycle: 'ridden', swim: 'swum', row: 'rowed' };
/**
 * Get quicker, open or not (the review §4.3): it needs Some or Lots in that activity (Regular or Experienced, a
 * returner included, whose harder sessions wait for the easy weeks). Null when open, else the reason, said on the
 * greyed choice.
 */
export function aimReason(act: GoalAct, level: 'new' | 'some' | 'lots' | null | undefined): string | null {
  return level === 'some' || level === 'lots' ? null : `Opens once you’ve ${PAST[act]} most weeks for 3 months.`;
}
/** The level a saved plan has for an activity. */
export const levelIn = (p: CardioPlan | null | undefined, act: GoalAct): 'new' | 'some' | 'lots' | null =>
  !p ? null : act === 'run' ? (p.runLevel ?? null) : (p.ability?.[act as AbilityAct]?.level ?? null);
/** A harder session needs three days a week (goalplan.ts hardIn): said under Get quicker with fewer picked. */
export const quickDaysLine = (act: GoalAct): string => `A harder ${NOUN[act]} needs 3 ${NOUN[act]} days a week.`;

/** A run/walk starter (decision 6): today's answer under 20 minutes (the goal plan's start, MIN_FROM). Only "30
 *  minutes without stopping" (the run/walk stages themselves) is offered; the distances are greyed with the reason. */
export function starterOf(e: Partial<Exp> | null | undefined): boolean {
  const t = expOf('run', e).today;
  if (!t) return false;
  const st = stageFor(t as never);
  return st != null && longestRun(st) < MIN_FROM;
}
export const STARTER_WHY = `Opens once you can run ${MIN_FROM} minutes without stopping.`;
/** What set-up's answers give a new goal to start from (decision 5: "From your set-up"): the longest run from today's
 *  answer when it says one (about 20 minutes), and running for under six months from the history where it says it.
 *  Nothing else is filled in. */
export function fromSetUp(e: Partial<Exp> | null | undefined): { from: string; newer: 'newer' | 'longer' | null } {
  const x = expOf('run', e),
    n = newerOf(x);
  return {
    from: x.today === '20' ? String(MIN_FROM) : '',
    newer: n === true ? 'newer' : n === false ? 'longer' : null,
  };
}
/** The level set-up's answers give, for Get quicker. */
export const expLevelOf = (act: GoalAct, e: Partial<Exp> | null | undefined) => expLevel(act, e);
