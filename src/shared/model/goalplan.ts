// Running batch 2, items 14–18 (owner 18 Dec, recommended answers): "Train for something". A goal (5k, 10k, half or
// marathon), a race day or none, the days you can run and your longest run in the last 30 days give a plan that counts
// back from the day: long runs step up by the agreed rule (at most 10% on the longest of the last 30 days, 5 minutes
// always allowed), an easier week after every four, then a taper (marathon three weeks by default, Q7) and an easy
// period after. "No date" builds to the distance and holds there. When the date is too close it says what it can
// reach and offers four equal choices; far too close, it won't build that plan (Q6). Newer runners (under six months)
// keep long runs to an hour (Q8). Reference: running.md §2.4–2.15. Plans are in minutes: people log by hand.
// Pure and deterministic: the same goal and week always give the same week.
import { addD, diffD, dow, wkStart } from './dates.ts';

export type GoalDist = '5k' | '10k' | 'half' | 'marathon';
export const GOAL_DISTS: readonly GoalDist[] = ['5k', '10k', 'half', 'marathon'];
export const GOAL_WORDS: Readonly<Record<GoalDist, string>> = {
  '5k': '5k',
  '10k': '10k',
  half: 'Half marathon',
  marathon: 'Marathon',
};
/** The race's distance in km. */
export const GOAL_KM: Readonly<Record<GoalDist, number>> = { '5k': 5, '10k': 10, half: 21.1, marathon: 42.2 };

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
  /** A finish plan with planned walk breaks: long runs as run 9 minutes, walk 1. */
  walk?: true;
  /** Marathon taper: two weeks on request (three by default, Q7). */
  taper2?: true;
  /** Pick-ups (Q9): in a plan with no hard session, only when you switch them on. */
  pickups?: true;
}

/** The long run each plan aims for, and the lower end of its band (§2.6.2; minutes). */
export const TARGET: Readonly<Record<GoalDist, number>> = { '5k': 45, '10k': 65, half: 120, marathon: 195 };
export const LOW: Readonly<Record<GoalDist, number>> = { '5k': 40, '10k': 60, half: 120, marathon: 180 };
/** Below these the plan isn't built (§2.13): the long run's top, and the weeks to go. */
export const FLOOR: Readonly<Record<GoalDist, number>> = { '5k': 0, '10k': 40, half: 80, marathon: 135 };
export const MIN_WEEKS: Readonly<Record<GoalDist, number>> = { '5k': 0, '10k': 0, half: 6, marathon: 10 };
/** The fewest runs a week each plan is built on (§2.5). */
export const MIN_RUNS: Readonly<Record<GoalDist, number>> = { '5k': 2, '10k': 2, half: 3, marathon: 3 };
/** Newer runners' long run (Q8: an hour in the first six months). */
export const NEWER_CAP = 60;
/** The shortest long run a plan starts from: less than this, the run/walk start comes first. */
export const MIN_FROM = 20;
/** Easy runs' minutes (§2.15.1: 30–50 on a 5k or 10k plan, 40–60 on a half or marathon). */
const EASY: Readonly<Record<GoalDist, number>> = { '5k': 30, '10k': 30, half: 40, marathon: 40 };
/** Easy weeks after the race before the plan asks what next (§2.12.2). */
const AFTER: Readonly<Record<GoalDist, number>> = { '5k': 0, '10k': 1, half: 2, marathon: 3 };
/** Build weeks before each easier week (4+1, the agreed default). */
const CADENCE = 4;

const round5 = (m: number): number => Math.max(5, Math.round(m / 5) * 5);
const floor5 = (m: number): number => Math.floor(m / 5) * 5;
/** The taper's weeks, race week included. */
export const taperWeeks = (g: Pick<Goal, 'dist' | 'taper2'>): number =>
  g.dist === 'marathon' ? (g.taper2 ? 2 : 3) : g.dist === 'half' ? 2 : 1;
/** The long run this goal aims for, for this runner. */
export const targetOf = (g: Pick<Goal, 'dist' | 'newer'>): number =>
  g.newer ? Math.min(TARGET[g.dist], NEWER_CAP) : TARGET[g.dist];

export interface Step {
  long: number;
  easier?: true;
}
/**
 * The long runs from where you are to the target (§2.6.1): each at most 10% longer than the longest so far, rounded
 * down to 5 minutes, with 5 minutes always allowed; an easier week (two-thirds) after every four. 30 → 60 gives 35,
 * 40, 45, 50, (35), 55, 60. An easier week doesn't cost a step: the 30-day window still holds the last long run.
 */
export function longSteps(from: number, target: number): Step[] {
  const out: Step[] = [];
  let cur = Math.max(0, from),
    n = 0;
  while (cur < target && out.length < 60) {
    if (n === CADENCE) {
      out.push({ long: round5((cur * 2) / 3), easier: true });
      n = 0;
      continue;
    }
    cur = Math.min(target, cur + Math.max(5, floor5(cur * 0.1)));
    out.push({ long: cur });
    n++;
  }
  return out;
}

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
  const need = longSteps(g.from, targetOf(g)).length + taperWeeks(g),
    wd = g.date ? dow(g.date) : g.longDay;
  return addD(wkStart(g.start), (need - 1) * 7 + ((wd + 6) % 7));
}

/** The plan laid out: long runs counted back from race day (taper, peak, steps, then spare weeks as the base). */
export function buildGoal(g: Goal): Built {
  const target = targetOf(g),
    seq = longSteps(g.from, target),
    tw = taperWeeks(g),
    start = wkStart(g.start),
    need = seq.length + tw;
  const hardOk = !g.newer && !g.walk && g.days.length >= 3,
    hardKind = g.dist === '5k' ? ('intervals' as const) : ('tempo' as const);
  const wk = (i: number, kind: WeekKind, long: number | undefined, easy: number, of?: number): GoalWeek => ({
    monday: addD(start, i * 7),
    kind,
    ...(long != null ? { long } : {}),
    easy: Math.max(20, round5(easy)),
    ...(hardOk && (kind === 'build' || kind === 'hold') ? { hard: hardKind } : {}),
    no: i + 1,
    ...(of != null ? { of } : {}),
  });
  const e = EASY[g.dist];
  if (!g.date) {
    // No date: build to the distance, then hold there.
    const weeks = seq.map((s, i) => wk(i, s.easier ? 'easier' : 'build', s.long, s.easier ? e * 0.7 : e));
    weeks.push(wk(seq.length, 'hold', Math.max(target, g.from), e));
    return { weeks, reach: Math.max(target, g.from), fit: 'ok', need: seq.length, spare: 0 };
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
  // Spare weeks first: easy running at your current long run, with the easier week in its place.
  for (let i = 0; i < spare; i++)
    weeks.push(
      (i + 1) % (CADENCE + 1) === 0
        ? wk(i, 'easier', round5((g.from * 2) / 3), e * 0.7, have)
        : wk(i, 'base', g.from, e, have),
    );
  steps.forEach((s, j) => {
    weeks.push(wk(spare + j, s.easier ? 'easier' : 'build', s.long, s.easier ? e * 0.7 : e, have));
  });
  // The taper: each week lower than the one before, the number of runs kept (§2.10).
  const peak = reach,
    taper: { long?: number; easy: number }[] =
      g.dist === 'marathon'
        ? g.taper2
          ? [{ long: Math.min(120, round5((peak * 2) / 3)), easy: e * 0.7 }, { easy: e * 0.5 }]
          : [
              { long: Math.min(120, round5((peak * 2) / 3)), easy: e * 0.8 },
              { long: Math.min(90, round5(peak / 2)), easy: e * 0.6 },
              { easy: e * 0.5 },
            ]
        : g.dist === 'half'
          ? [{ long: round5(peak * 0.6), easy: e * 0.8 }, { easy: e * 0.5 }]
          : [{ easy: e * 0.6 }];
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
  const e = EASY[g.dist];
  if (!g.date) {
    // Holding: the target long run, with the easier week in its place.
    const held = i - b.need,
      long = Math.max(targetOf(g), g.from);
    return held % (CADENCE + 1) === CADENCE
      ? { monday, kind: 'easier', long: round5((long * 2) / 3), easy: Math.max(20, round5(e * 0.7)), no: i + 1 }
      : {
          monday,
          kind: 'hold',
          long,
          easy: e,
          no: i + 1,
          ...(b.weeks.at(-1)?.hard ? { hard: b.weeks.at(-1)?.hard } : {}),
        };
  }
  // After the race: short easy runs only (§2.12.2), the marathon's first week from the Thursday.
  const after = i - b.weeks.length;
  return { monday, kind: 'after', easy: after < AFTER[g.dist] ? 20 : 30, no: i + 1 };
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
    afterFrom = w.kind === 'after' && g.date && Math.floor(diffD(w.monday, wkStart(g.date)) / 7) === 1 ? 3 : 0;
  const out: GoalRun[] = [];
  for (const d of days) {
    if (raceDay != null && ord(d) >= ord(raceDay) - 1) continue;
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
  if ((w.hard || g.pickups) && w.kind !== 'after' && w.kind !== 'base') {
    const easy = out.filter((r) => r.kind === 'easy').sort((a, b) => ord(a.day) - ord(b.day));
    const pick = w.kind === 'race' ? easy[0] : easy.at(-1);
    if (pick) pick.pickups = true;
  }
  return out.sort((a, b) => ord(a.day) - ord(b.day));
}
/** Heavy legs the day before the long run, the hard session or the race (#25): the days of those runs. */
export function legsBefore(g: Goal, date: string, legs: readonly number[]): number[] {
  const set = new Set(legs);
  return goalRuns(g, date)
    .filter((r) => r.kind !== 'easy' && set.has((r.day + 6) % 7))
    .map((r) => r.day);
}

/** What the date check says (§2.13), and the choices when it's short (nothing picked). */
export function fitWords(g: Goal, b: Built): string | null {
  const hm = (m: number): string =>
    m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} hour${m === 60 ? '' : 's'}`;
  if (!g.date || b.have == null) return null;
  if (b.fit === 'ok')
    return b.spare
      ? `${b.have} weeks to go. Your plan takes ${b.need}; the first ${b.spare === 1 ? 'week is an easy week' : `${b.spare} are easy weeks`}.`
      : `${b.have} weeks to go.`;
  if (b.fit === 'little') return `Your longest run reaches ${hm(b.reach)} before the taper.`;
  if (b.fit === 'short')
    return `There are ${b.have} weeks to go. Stepping up from your ${hm(g.from)} run gets to about ${hm(b.reach)} by then.`;
  return g.newer && targetOf(g) < LOW[g.dist]
    ? `Long runs stay at an hour in your first six months of running, so I can’t build a ${GOAL_WORDS[g.dist].toLowerCase()} plan yet. Here is what I can build.`
    : `I can’t build a ${GOAL_WORDS[g.dist].toLowerCase()} plan for that date within the app’s limits. Here is what I can build.`;
}
/** The next shorter distance whose plan fits the same date, if any. */
export function shorterFit(g: Goal): GoalDist | null {
  const i = GOAL_DISTS.indexOf(g.dist);
  for (let j = i - 1; j >= 0; j--) {
    const d = GOAL_DISTS[j] as GoalDist,
      f = buildGoal({ ...g, dist: d, walk: undefined }).fit;
    if (f === 'ok' || f === 'little') return d;
  }
  return null;
}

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
  const out: Goal = {
    dist: r.dist as GoalDist,
    days: days.sort((a, b) => a - b),
    longDay: r.longDay as number,
    from: Math.min(240, Math.max(MIN_FROM, Math.round(r.from))),
    start: wkStart(r.start),
  };
  if (isDate(r.date) && r.date >= out.start) out.date = r.date;
  if (r.newer === true) out.newer = true;
  if (r.walk === true) out.walk = true;
  if (r.taper2 === true && out.dist === 'marathon') out.taper2 = true;
  if (r.pickups === true) out.pickups = true;
  return out;
}
