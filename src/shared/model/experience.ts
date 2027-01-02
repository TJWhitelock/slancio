// Cardio experience (Tom, 1 Jan 11:07, design B; research: running.md §1.4.4, §1.9, §1.10; exercise.md Agreed rows 33
// and 45, §2.8.4): for each activity, three answers. "Running experience" is your history at your best, on a scale
// from Beginner to Experienced. "Running at the moment?" (only where a break changes the plan) asks about a break and
// when it began. "How long can you run today" says where the plan starts, never above what you can do now. Together
// they give the level the plan's rules use (New, Some or Lots), the easy weeks a returner has before harder sessions,
// and the words on the "What this means for you" box. Pure: nothing here changes a plan by itself.
import type { AbilityAct, CardioPlan, RunLevel, Sport } from './cardio.ts';
import { blockText, type RunAnswer, stageFor, WALK_MINS } from './runwalk.ts';

/** Your history at your best: running has five steps, a ride, a swim or a row three (Some and Lots change nothing for
 *  those, review §4.4), so they have no "Experienced". */
export type Hist = 'beginner' | 'tried' | 'new' | 'regular' | 'lots';
/** When a break began: under 3 months ago, 3 to 12, or over a year. */
export type Break = 'lt3' | '3to12' | '1y';
/** A ride's, swim's or row's answer for today: under 30 minutes (a swim: 400 m), or that much or more. */
export type Today = 'under' | 'over';
/** The three answers for one activity, nothing picked until picked. */
export interface Exp {
  hist: Hist | null;
  /** "At the moment?": most weeks, or a break (with when it began). */
  now: 'yes' | 'break' | null;
  brk: Break | null;
  /** Running: how long you can run today (the run/walk stage, or ordinary runs). Else under or over 30 min / 400 m. */
  today: RunAnswer | Today | null;
}
export const NO_EXP: Exp = { hist: null, now: null, brk: null, today: null };

export const HIST_RUN: readonly Hist[] = ['beginner', 'tried', 'new', 'regular', 'lots'];
export const HIST_OTHER: readonly Hist[] = ['beginner', 'new', 'regular'];
export const histsOf = (a: Sport): readonly Hist[] => (a === 'run' ? HIST_RUN : HIST_OTHER);
const NOUN: Record<Sport, { ing: string; verb: string; one: string; ones: string }> = {
  run: { ing: 'Running', verb: 'run', one: 'run', ones: 'runs' },
  cycle: { ing: 'Cycling', verb: 'ride', one: 'ride', ones: 'rides' },
  swim: { ing: 'Swimming', verb: 'swim', one: 'swim', ones: 'swims' },
  row: { ing: 'Rowing', verb: 'row', one: 'row', ones: 'rows' },
};
/** The scale's name ("Running experience") and each step's name and line, as the box says them. */
export const expTitle = (a: Sport): string => `${NOUN[a].ing} experience`;
/** "running", "cycling": the activity's word in Next's messages. */
export const ingOf = (a: Sport): string => NOUN[a].ing.toLowerCase();
export const HIST_NAME: Record<Hist, string> = {
  beginner: 'Beginner',
  tried: 'Tried it',
  new: 'New runner',
  regular: 'Regular',
  lots: 'Experienced',
};
export const histName = (a: Sport, h: Hist): string => (h === 'new' && a !== 'run' ? 'New to it' : HIST_NAME[h]);
export function histLine(a: Sport, h: Hist): string {
  if (a !== 'run' && h === 'beginner') return 'Never regularly, or only now and then.';
  switch (h) {
    case 'beginner':
      return 'You’ve never run, or not for years.';
    case 'tried':
      return 'You’ve run now and then.';
    case 'new':
      return `You’ve ${past(a)} most weeks, for under 3 months.`;
    case 'regular':
      return a === 'run'
        ? 'You’ve run most weeks for 3–12 months.'
        : `You’ve ${past(a)} most weeks for 3 months or more.`;
    default:
      return 'You’ve run most weeks for a year or more.';
  }
}
const past = (a: Sport): string => ({ run: 'run', cycle: 'ridden', swim: 'swum', row: 'rowed' })[a];
/** "Running at the moment?" and its answers, and "When did you stop?". */
export const nowQ = (a: Sport): string => `${NOUN[a].ing} at the moment?`;
export const NOW_WORDS: readonly { v: 'yes' | 'break'; l: string }[] = [
  { v: 'yes', l: 'Yes, most weeks' },
  { v: 'break', l: 'Had a break' },
];
export const BREAK_Q = 'When did you stop?';
export const BREAK_WORDS: readonly { v: Break; l: string }[] = [
  { v: 'lt3', l: 'Under 3 months ago' },
  { v: '3to12', l: '3–12 months ago' },
  { v: '1y', l: 'Over a year ago' },
];
/** "How long can you run today, at a pace where you could chat?" and the other activities' own. */
export function todayQ(a: Sport): string {
  if (a === 'swim') return 'How far can you swim today without stopping, at an easy pace?';
  return `How long can you ${NOUN[a].verb} today, at a pace where you could chat?`;
}
export const RUN_TODAY: readonly { v: RunAnswer; l: string }[] = [
  { v: 'walk', l: 'Walk first' },
  { v: '1', l: 'A minute or two' },
  { v: '5', l: '5 to 10 minutes' },
  { v: '20', l: 'About 20 minutes' },
  { v: '30', l: '30 minutes or more' },
];
export function todayWords(a: Sport): readonly { v: RunAnswer | Today; l: string }[] {
  if (a === 'run') return RUN_TODAY;
  return a === 'swim'
    ? [
        { v: 'under', l: 'Under 400 m' },
        { v: 'over', l: '400 m or more' },
      ]
    : [
        { v: 'under', l: 'Under 30 minutes' },
        { v: 'over', l: '30 minutes or more' },
      ];
}

/** Whether "At the moment?" is asked: only where a break changes the plan (Regular or Experienced; a new runner with a
 *  break gets a new runner's plan, so it isn't asked then). */
export const asksNow = (h: Hist | null): boolean => h === 'regular' || h === 'lots';
/** The answers as they count: "At the moment?" and its break only where asked, a run's today only a run answer. */
export function expOf(a: Sport, e: Partial<Exp> | null | undefined): Exp {
  const hist = e?.hist && histsOf(a).includes(e.hist) ? e.hist : null,
    now = asksNow(hist) && (e?.now === 'yes' || e?.now === 'break') ? e.now : null,
    brk = now === 'break' && e?.brk && BREAK_WORDS.some((x) => x.v === e.brk) ? e.brk : null,
    ok = todayWords(a).some((x) => x.v === e?.today);
  return { hist, now, brk, today: ok ? (e?.today as RunAnswer | Today) : null };
}
/** What is still to answer, in order, or null when complete. */
export function expGap(a: Sport, e: Partial<Exp> | null | undefined): 'hist' | 'now' | 'brk' | 'today' | null {
  const x = expOf(a, e);
  if (!x.hist) return 'hist';
  if (asksNow(x.hist) && !x.now) return 'now';
  if (x.now === 'break' && !x.brk) return 'brk';
  if (!x.today) return 'today';
  return null;
}
/** Every question still to answer that the card shows (set-up audit M2, 1 Jan: "N left" counts them all), in order;
 *  with no history yet, only the history (the rest shows once it is given). */
export function expGaps(a: Sport, e: Partial<Exp> | null | undefined): ('hist' | 'now' | 'brk' | 'today')[] {
  const x = expOf(a, e);
  if (!x.hist) return ['hist'];
  return [
    ...(asksNow(x.hist) && !x.now ? (['now'] as const) : []),
    ...(x.now === 'break' && !x.brk ? (['brk'] as const) : []),
    ...(!x.today ? (['today'] as const) : []),
  ];
}
/** Over the starting line today: a run of 30 minutes or more, or 30 minutes / 400 m for the others. */
const overToday = (a: Sport, x: Exp): boolean => (a === 'run' ? x.today === '30' : x.today === 'over');

/**
 * The level the answers give (running.md §1.10). Beginner, Tried it and New runner: New. Regular: Some, Experienced:
 * Lots, each after a break too, except Regular stopped over a year ago (under a year of running and a long gap: "not
 * a blank beginner unless the gap is long", §1.9.1), which is New. A ride, swim or row under 30 minutes (400 m) today
 * is New whatever the history, as before.
 */
export function expLevel(a: Sport, e: Partial<Exp> | null | undefined): RunLevel | null {
  const x = expOf(a, e);
  if (expGap(a, x)) return null;
  if (a !== 'run' && !overToday(a, x)) return 'new';
  if (x.hist === 'lots') return a === 'run' ? 'lots' : 'some';
  if (x.hist === 'regular') return x.brk === '1y' ? 'new' : 'some';
  return 'new';
}
/**
 * A returner's easy weeks before harder sessions (running.md §1.9.2 "Over 8 weeks": none for 4–6 weeks; exercise.md
 * row 45 and §2.8.4): 4 for someone who ran a year or more and stopped under a year ago, otherwise 6 (Tom's call,
 * 1 Jan). A ride, swim or row back after a break: 4 (row 33: already training, new to it again). 0 for no break, and
 * for New (which has its own six weeks).
 */
export function backWeeks(a: Sport, e: Partial<Exp> | null | undefined): number {
  const x = expOf(a, e),
    lvl = expLevel(a, x);
  if (x.now !== 'break' || !x.brk || !lvl || lvl === 'new') return 0;
  if (a !== 'run') return 4;
  return x.hist === 'lots' && x.brk !== '1y' ? 4 : 6;
}
/** Running for under six months, as the goal plan's 60-minute long run reads it (running row 20), where the history
 *  says it: true for Beginner to New runner, false for Experienced; null for Regular (3–12 months: asked). */
export function newerOf(e: Partial<Exp> | null | undefined): boolean | null {
  const h = expOf('run', e).hist;
  return h === 'beginner' || h === 'tried' || h === 'new' ? true : h === 'lots' ? false : null;
}

/** The plan with a run's answers: the level, its day, the history and break, and the run/walk ladder for an answer
 *  under 30 minutes. The same answers keep the day first given and the stage reached. */
export function withRunExp(p: CardioPlan, e: Exp, t: string): CardioPlan {
  const x = expOf('run', e),
    lvl = expLevel('run', x),
    ans = x.today as RunAnswer | null;
  if (!lvl || !ans || !x.hist) return p;
  const st = stageFor(ans),
    same = p.runAns === ans && p.runLevel === lvl && p.runHist === x.hist && (p.runBreak ?? null) === x.brk,
    { rw: _r, runLevel: _l, runFrom: _f, runHist: _h, runBreak: _b, ...rest } = structuredClone(p);
  return {
    ...rest,
    runAns: ans,
    runLevel: lvl,
    runFrom: same && p.runFrom ? p.runFrom : t,
    runHist: x.hist,
    ...(x.brk ? { runBreak: x.brk } : {}),
    ...(st != null ? { rw: same && p.rw ? structuredClone(p.rw) : { stage: st, since: t } } : {}),
  };
}
/** A ride's, swim's or row's answers as the plan keeps them, with the day first given while they stay the same. */
export function abilityFrom(
  a: AbilityAct,
  e: Exp,
  was: NonNullable<CardioPlan['ability']>[AbilityAct] | undefined,
  t: string,
): NonNullable<CardioPlan['ability']>[AbilityAct] | undefined {
  const x = expOf(a, e),
    level = expLevel(a, x);
  if (!level || !x.hist || !x.today) return undefined;
  const same = !!was && was.ans === x.today && was.hist === x.hist && (was.brk ?? null) === x.brk;
  return {
    ans: x.today as Today,
    hist: x.hist,
    ...(x.brk ? { brk: x.brk } : {}),
    level,
    from: same && was ? was.from : t,
  };
}
/** The plan with an activity's answers kept (a run's or the others'). */
export function withExp(p: CardioPlan, a: Sport, e: Exp, t: string): CardioPlan {
  if (a === 'run') return withRunExp(p, e, t);
  const ab = abilityFrom(a, e, p.ability?.[a], t);
  return ab ? { ...p, ability: { ...p.ability, [a]: ab } } : p;
}
/** The answers a saved plan holds for an activity, to open them again (Settings, a re-run of set-up). */
export function expFromPlan(p: CardioPlan | null | undefined, a: Sport): Exp {
  if (!p) return NO_EXP;
  if (a === 'run') {
    if (!p.runHist || !p.runAns) return NO_EXP;
    return expOf('run', {
      hist: p.runHist,
      now: asksNow(p.runHist) ? (p.runBreak ? 'break' : 'yes') : null,
      brk: p.runBreak ?? null,
      today: p.runAns,
    });
  }
  const x = p.ability?.[a];
  if (!x) return NO_EXP;
  return expOf(a, {
    hist: x.hist,
    now: asksNow(x.hist) ? (x.brk ? 'break' : 'yes') : null,
    brk: x.brk ?? null,
    today: x.ans,
  });
}

/** "What this means for you": the name, where the plan starts, and the plan, each from the rules above. */
export interface Means {
  name: string;
  start: string;
  plan: string;
}
const ABOUT: Record<RunAnswer, string> = {
  walk: '',
  '1': 'a minute or two',
  '5': '5 to 10 minutes',
  '20': 'about 20 minutes',
  '30': '30 minutes or more',
};
const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];
export function expMeans(a: Sport, e: Partial<Exp> | null | undefined): Means | null {
  const x = expOf(a, e),
    lvl = expLevel(a, x);
  if (!lvl || !x.hist) return null;
  const n = backWeeks(a, x),
    back = x.now === 'break',
    name = `${histName(a, x.hist)}${back ? ', returning' : ''}`,
    w = NOUN[a],
    weeks = (k: number): string => `${NUM[k] ?? k} weeks`;
  if (a === 'run') {
    const ans = x.today as RunAnswer,
      st = stageFor(ans),
      start =
        st === 0
          ? `Your plan starts with brisk walks, up to ${WALK_MINS} minutes, then run/walk.`
          : st != null
            ? `Your runs start from ${ABOUT[ans]}, where you are today: ${blockText(st)}.`
            : 'Your runs start as ordinary runs, where you are today.',
      ladder = st != null ? 'Run/walk stages up to 30 minutes, with no long or harder runs until they’re done. ' : '',
      then = lvl === 'lots' ? 'as for an experienced runner' : 'as for a regular runner',
      rest =
        n > 0
          ? `Easy runs only for your first ${weeks(n)} back, then harder runs where your week has room, ${then}.`
          : lvl === 'new'
            ? `Easy runs for your first ${weeks(6)}, with a day between runs.`
            : lvl === 'some'
              ? 'Harder runs where your week has room, never three run days in a row.'
              : 'Harder runs where your week has room; runs can go on days in a row.';
    return { name, start, plan: `${ladder}${rest}` };
  }
  const over = overToday(a, x),
    start =
      a === 'swim'
        ? over
          ? 'Your swims start from 400 m or more, where you are today.'
          : 'Your swims start under 400 m, where you are today. Distance plans start from 400 m.'
        : over
          ? `Your ${w.ones} start from 30 minutes or more, where you are today.`
          : `Your ${w.ones} start under 30 minutes, where you are today.`,
    plan =
      n > 0
        ? `Easy ${w.ones} only for your first ${weeks(n)} back, then harder ${w.ones} where your week has room.`
        : lvl === 'new'
          ? `No harder ${w.ones} for your first ${weeks(6)}.`
          : `Harder ${w.ones} where your week has room.`;
  return { name, start, plan };
}
