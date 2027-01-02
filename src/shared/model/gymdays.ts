// Set-up rework C5 (19 Dec): one place for gym days. The gym split's weekdays (exercise.ts SplitChoice.weekdays, in
// session order) are the gym days; the planner's gym blocks in the weekly schedule follow them. Every change to the
// days comes through applyGymDays, so the legs rules, the cardio week and Today read the same days. Pure: the app
// stores the result (app/lib/changes/exercise.ts setGymDays).
import { type CardioPlan, type CardioSession, extraSessions, isHard, isKey, loadsLegs, sessionName } from './cardio.ts';
import { addD, ageFrom, clone, DN, dayFull, dow, mins, uid } from './dates.ts';
import { chooseSplit, exerciseOf, legsOfPlan, type PlanChange, restoreSplit, saveCardio } from './exerciseplan.ts';
import { buildGoal, type Goal, type GoalGym, goalAct, goalRuns } from './goalplan.ts';
import { type BuildOpts, buildSplit, legsPositions, type SplitKey, SPLITS } from './splits.ts';
import type { ExercisePlan } from './exercise.ts';
import { withHistory } from './history.ts';
import type { Block, Cfg } from './types.ts';
import type { WeekTimes } from './weektimes.ts';

/** Monday first, as the week is shown. */
export const MON_FIRST = [1, 2, 3, 4, 5, 6, 0] as const;
const monPos = (d: number): number => (d + 6) % 7;
const weekend = (d: number): boolean => d === 0 || d === 6;

/**
 * Days picked (in any order) put in session order: the cyclic order the days already had, so a layout that starts on
 * Wednesday still does after a day is changed. The days are taken Monday first and turned to start on the first of
 * the old days still picked; with none of them, Monday first.
 */
export function inSessionOrder(days: readonly number[], was: readonly number[]): number[] {
  const sorted = [...new Set(days)].sort((a, b) => monPos(a) - monPos(b)),
    start = was.find((d) => sorted.includes(d));
  if (start == null) return sorted;
  const i = sorted.indexOf(start);
  return [...sorted.slice(i), ...sorted.slice(0, i)];
}

/** Whether days in session order are in the calendar's cyclic order (review of C5–C7): the rotation floats by the
 *  calendar, so the workouts come round in this order only when it is a turn of the days taken Monday first. */
export const isCyclic = (days: readonly number[]): boolean => inSessionOrder(days, days).join() === days.join();

/** The session the first week starts on (C5): the one whose weekday is `day` or the next to come. With more days than
 *  sessions (Full body 3), the first week takes them in turn, so position i is session i % sessions. */
export function firstSession(weekdays: readonly number[], sessions: number, day: number): number {
  if (!weekdays.length || sessions < 1) return 0;
  for (let k = 0; k < 7; k++) {
    const i = weekdays.indexOf((day + k) % 7);
    if (i >= 0) return i % sessions;
  }
  return 0;
}

/** F4, M5: the session each gym day from `from` to `to` gets (by date), walking the rotation forward day by day in
 *  calendar order: the first gym day takes the session firstSession gives for `from`, each one after it the next. With
 *  fewer sessions than days (Full body 3: A and B on three days) the weeks alternate, so a day's place in `weekdays`
 *  says its session only in the first week. `first`, when given, is the first gym day's session instead (a plan with
 *  workouts done: the one after them). */
export function sessionsAhead(
  weekdays: readonly number[],
  sessions: number,
  from: string,
  to: string,
  first?: number,
): Map<string, number> {
  const out = new Map<string, number>();
  if (!weekdays.length || sessions < 1) return out;
  let i =
    first != null && Number.isInteger(first) && first >= 0 && first < sessions
      ? first
      : firstSession(weekdays, sessions, dow(from));
  for (let d = from; d <= to; d = addD(d, 1))
    if (weekdays.includes(dow(d))) {
      out.set(d, i);
      i = (i + 1) % sessions;
    }
  return out;
}

/** A workout's name in one short word, for the gym-day chips: Push, Pull, Legs, Full, Upper, Lower. */
export function shortWord(name: string): string {
  return name.trim().split(/\s+/)[0] ?? '';
}

/** Your week's session length from the split (C5): the average session, rounded up to 45, 60, 75 or 90 minutes. */
export function lengthChoice(sessionMins: readonly number[]): 45 | 60 | 75 | 90 | null {
  const xs = sessionMins.filter((m) => Number.isFinite(m) && m > 0);
  if (!xs.length) return null;
  const avg = xs.reduce((a, b) => a + b, 0) / xs.length;
  return avg <= 45 ? 45 : avg <= 60 ? 60 : avg <= 75 ? 75 : 90;
}

const isWake = (b: Block): boolean => b.kind === 'note' && !b.e && b.label === 'Wake up';
const isBed = (b: Block): boolean => b.kind === 'note' && !b.e && b.label === 'Go to bed';
const addMins = (t: string, m: number): string => {
  const [h = 0, mm = 0] = t.split(':').map(Number);
  const total = Math.min(23 * 60 + 59, h * 60 + mm + m);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};
/** A block put into a day in time order: after waking, before bedtime; one at no time after the timed ones. */
function insertTimed(day: Block[], b: Block): Block[] {
  const i = day.findIndex((x) => !isWake(x) && (isBed(x) || (!!b.s && !!x.s && x.s > b.s)));
  return i < 0 ? [...day, b] : [...day.slice(0, i), b, ...day.slice(i)];
}

/** A gym block's length in minutes: its start to its end, else its minutes (at no time), else an hour. */
const gymLen = (b: Block): number => (b.s && b.e && mins(b.s, b.e) > 0 ? mins(b.s, b.e) : b.m || 60);
/** A gym block at another start time, its length kept: `t` '' puts it at no time (any time that day, its minutes kept). */
export function retimed(b: Block, t: string): Block {
  const { m: _m, txt: _t, ...rest } = b,
    len = gymLen(b);
  return t ? { ...rest, s: t, e: addMins(t, len) } : { ...rest, s: '', e: '', m: len };
}
/** The gym times kept in set-up (31 Dec; review): the weekdays' (gymAt) and the weekends' (gymAtWeekend), each only
 *  while the weekends differ. */
export function gymKept(cfg: Cfg): WeekTimes {
  const st = cfg.settings.setup;
  return {
    ...(st?.gymAt === undefined ? {} : { wk: st.gymAt }),
    ...(st?.gymAtWeekend === undefined ? {} : { we: st.gymAtWeekend }),
  };
}
/** The time of the workouts already on one side of the week (weekends or weekdays), other than on `not`: the first one
 *  with a time, Monday first, else the first at no time (''); undefined with none there. */
function sideTime(schedule: Record<number, Block[]>, we: boolean, not: number): string | undefined {
  const gym = MON_FIRST.filter((d) => d !== not && weekend(d) === we).flatMap((d) =>
    (schedule[d] ?? []).filter((x) => x.kind === 'gym'),
  );
  return (gym.find((x) => !!x.s) ?? gym[0])?.s;
}
/** The time a gym block moved from `from` onto `day` takes (31 Dec; review): across to the other side of the week, the
 *  time of the workouts already on that side, else the time kept for it in set-up (gymKept); undefined to keep its own
 *  (the same side, or no time known for that side). */
export function gymTimeFor(
  schedule: Record<number, Block[]>,
  from: number,
  day: number,
  kept: WeekTimes,
): string | undefined {
  if (weekend(from) === weekend(day)) return undefined;
  return sideTime(schedule, weekend(day), from) ?? (weekend(day) ? kept.we : kept.wk);
}
/**
 * The weekly schedule with its gym blocks on `days` (C5): blocks on days no longer gym days move to the new ones
 * (each to the nearest, weekday to weekday and weekend to weekend where it can), keeping their id, time and length; a new day with none to take gets one at
 * the usual gym time (weekday or weekend) for the usual length, or at no time when the usual one has none; gym blocks
 * left over go. A schedule with no gym block at all (Your week not set up) is left as it is. Nothing but gym blocks
 * changes. A block moved across to the other side of the week takes that side's time (31 Dec; gymTimeFor: the workouts
 * there, else `kept`, set-up's gymKept), and so does a new day with no workout on its side yet.
 */
export function gymSchedule(
  schedule: Record<number, Block[]>,
  days: readonly number[],
  _was: readonly number[],
  newId: () => string = uid,
  kept: WeekTimes = {},
): Record<number, Block[]> {
  const has = (d: number): boolean => (schedule[d] ?? []).some((b) => b.kind === 'gym'),
    all = MON_FIRST.filter(has);
  if (!all.length) return schedule;
  const want = new Set(days),
    gone = all.filter((d) => !want.has(d)),
    to = MON_FIRST.filter((d) => want.has(d) && !has(d));
  // Review of C5–C7: each new day takes the block of the nearest dropped day, a weekday's for a weekday and a
  // weekend's for a weekend where it can (its time kept), paired closest first.
  const pairs = to
      .flatMap((t) => gone.map((g) => ({ t, g, cost: (weekend(t) === weekend(g) ? 0 : 10) + cyc(t, g) })))
      .sort((a, b) => a.cost - b.cost || monPos(a.t) - monPos(b.t) || monPos(a.g) - monPos(b.g)),
    srcOf = new Map<number, number>(),
    used = new Set<number>();
  for (const x of pairs)
    if (!srcOf.has(x.t) && !used.has(x.g)) {
      srcOf.set(x.t, x.g);
      used.add(x.g);
    }
  const from = gone;
  // A workout at no time (no Start time: point 3b, 30 Dec) gives a new day one at no time too, its
  // minutes kept (F3, H1: it made up 18:00 or 10:00).
  const usual = (we: boolean): Pick<Block, 's' | 'e' | 'm'> => {
    const pick = all.find((d) => weekend(d) === we) ?? all[0] ?? 1,
      gym = (schedule[pick] ?? []).filter((x) => x.kind === 'gym'),
      b = gym.find((x) => !!x.s);
    if (!b) return { s: '', e: '', m: gym[0]?.m || 60 };
    const len = b.e && mins(b.s, b.e) > 0 ? mins(b.s, b.e) : 60;
    return { s: b.s, e: addMins(b.s, len) };
  };
  const out: Record<number, Block[]> = clone(schedule);
  to.forEach((d) => {
    const src = srcOf.get(d);
    let day = (out[d] ?? []).slice();
    if (src != null) {
      const moving = (out[src] ?? []).filter((b) => b.kind === 'gym'),
        t = gymTimeFor(schedule, src, d, kept);
      out[src] = (out[src] ?? []).filter((b) => b.kind !== 'gym');
      for (const b of moving) day = insertTimed(day, t === undefined ? b : retimed(b, t));
    } else {
      const b: Block = { id: newId(), ...usual(weekend(d)), label: 'Gym session', kind: 'gym', by: 'setup' },
        // No workout on its side of the week to copy (usual takes one there when it can): the time kept for that side.
        t = all.some((x) => weekend(x) === weekend(d)) ? undefined : weekend(d) ? kept.we : kept.wk;
      day = insertTimed(day, t === undefined ? b : retimed(b, t));
    }
    out[d] = day;
  });
  for (const src of from.filter((g) => !used.has(g))) out[src] = (out[src] ?? []).filter((b) => b.kind !== 'gym');
  return out;
}
/** The week with a gym block on each of `days`, at no time (any time that day), `m` minutes long (F3, H1: Just the
 *  days chosen straight away had no workout on its day). Only for a week with no gym block at all; one that has them
 *  moves them with the days (gymSchedule). Nothing else changes. */
export function untimedGym(
  schedule: Record<number, Block[]>,
  days: readonly number[],
  m: number,
  newId: () => string = uid,
): Record<number, Block[]> {
  if (!days.length || Object.values(schedule).some((bs) => bs.some((b) => b.kind === 'gym'))) return schedule;
  const out: Record<number, Block[]> = clone(schedule);
  for (const d of days)
    out[d] = insertTimed(out[d] ?? [], {
      id: newId(),
      s: '',
      e: '',
      m,
      label: 'Gym session',
      kind: 'gym',
      by: 'setup',
    });
  return out;
}
/**
 * The gym days whose gym block overlaps another timed block that day, or the busy times given (work hours), for a
 * one-line note on Your week (review of C5–C7): a moved block keeps its time, so it may now meet something. Never
 * a block.
 */
export function gymOverlaps(
  schedule: Record<number, Block[]>,
  busy: (day: number) => readonly { s: string; e: string }[] = () => [],
): number[] {
  const toM = (t: string): number => {
    const [h = 0, m = 0] = t.split(':').map(Number);
    return h * 60 + m;
  };
  const meets = (a: { s: string; e: string }, b: { s: string; e: string }): boolean =>
    !!a.s && !!a.e && !!b.s && !!b.e && toM(a.s) < toM(b.e) && toM(b.s) < toM(a.e);
  return MON_FIRST.filter((d) => {
    const day = schedule[d] ?? [];
    return day
      .filter((b) => b.kind === 'gym' && b.s && b.e)
      .some(
        (g) =>
          day.some((o) => o !== g && o.kind !== 'gym' && o.kind !== 'note' && meets(g, o)) ||
          busy(d).some((w) => meets(g, w)),
      );
  });
}

/**
 * The gym days changed from today (C5): the split's weekdays set to `weekdays` (in session order; the workouts, and
 * so any swaps, kept, and the build-and-easier cycle carried on), and the planner's gym blocks moved to match, dated
 * through the history. The same plan back when nothing would change.
 */
export function applyGymDays(
  cfg: Cfg,
  weekdays: readonly number[],
  today: string,
  newId: () => string = uid,
): PlanChange {
  const { plan } = exerciseOf(cfg);
  const s = plan?.split;
  if (!plan || !s) return { ok: false, problem: 'Choose a split first.' };
  const n = s.weekdays.length;
  if (
    weekdays.length !== n ||
    new Set(weekdays).size !== n ||
    weekdays.some((d) => !Number.isInteger(d) || d < 0 || d > 6)
  )
    return { ok: false, problem: `Pick ${n} different days.` };
  // Review of C5–C7: an order the floating rotation can't keep would put workouts on other days than shown.
  if (!isCyclic(weekdays)) return { ok: false, problem: 'Those days are out of order.' };
  const schedule = gymSchedule(cfg.schedule, weekdays, s.weekdays, newId, gymKept(cfg)),
    sameDays = s.weekdays.join() === weekdays.join();
  if (sameDays && schedule === cfg.schedule) return { ok: true, cfg };
  if (sameDays && JSON.stringify(schedule) === JSON.stringify(cfg.schedule)) return { ok: true, cfg };
  const next = clone(cfg) as Cfg,
    p = clone(plan);
  if (p.split) p.split.weekdays = [...weekdays];
  next.exercise = p;
  next.schedule = schedule === cfg.schedule ? next.schedule : clone(schedule);
  return { ok: true, cfg: withHistory(cfg, next, today) };
}

/* ---------- C6: gym days placed round a fixed long or hard session ---------- */
/** A fixed key day that loads the legs (C6): a set-day long or hard run, ride or row, or a hard class. */
export interface KeyDay {
  day: number;
  /** A long session or a hard Other (legs the day after it is a soft note); any other hard one counts nothing the day
   *  after. */
  long: boolean;
  /** "long run", "spin class", "intervals". */
  name: string;
}
/** The key days a cardio plan's fixed sessions make. Any-day sessions are placed by the rules each week, so only set-day
 *  ones count; a swim or an easy class loads no legs. */
export function keyDays(fixed: readonly CardioSession[]): KeyDay[] {
  return (
    fixed
      .filter((s) => !s.any && isKey(s) && loadsLegs(s))
      // A hard Other (a match, say) notes legs the day after as a long session does (sport-aim research Q7): a soft note,
      // never a block.
      .map((s) => ({ day: s.day, long: !isHard(s) || s.act === 'other', name: sessionName(s).toLowerCase() }))
  );
}
/** Which days of a split, in session order over `n` days, are legs days, as built for the person (its aim and
 *  experience too). `own`: "Your own" started from it, one day a session (no sessions taking turns). */
export function splitLegs(k: SplitKey, o: BuildOpts, n: number, own = false): boolean[] {
  const b = buildSplit(k, o);
  if (!b) return Array.from({ length: n }, () => false);
  const sessions = b.order.map((x) => b.workouts[x]?.items ?? []);
  return own
    ? legsPositions(
        Array.from({ length: n }, (_, i) => sessions[i % sessions.length] ?? []),
        n,
      )
    : legsPositions(sessions, n);
}

export interface Placed {
  /** The layout: the days in session order. */
  days: number[];
  /** Every rule holds: no legs the day before or on a key day. */
  fits: boolean;
  /** What changed: nothing, which workout falls on which day, or a day. */
  changed: 'none' | 'rotated' | 'moved';
  /** Legs days the day after a long session (the soft note). */
  soft: number[];
  /** The reason line when something changed: "Legs moved to Monday: long run on Saturday". */
  reason: string | null;
  /** What still breaks a rule, or the soft note; null when nothing does. */
  note: string | null;
}
const and = (xs: readonly string[]): string =>
  xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1) ?? ''}`;
const NUM = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'];
export interface Judged {
  days: number[];
  legs: number[];
  hard: boolean;
  /** How badly the hard rules break, for choosing among layouts that all break them (review, 27 Dec): each legs day
   *  on or the day before a key day counts 3, each the day after one (the setting) 2. */
  hardN: number;
  soft: number[];
  adj: number;
}
/** `afterHard`: with "No hard session the day before legs" on, legs the day after a fixed hard session breaks the
 *  person's setting, so it counts as a clash. A long session the day before legs is only the soft note, switch on or
 *  off (Tom, 1 Jan, changing his 19 Dec rule: exercise.md rows 35 and 38). */
export function judge(
  legs: readonly boolean[],
  days: readonly number[],
  keys: readonly KeyDay[],
  afterHard = false,
): Judged {
  const l = days.filter((_, i) => legs[i]),
    hard = l.some(
      (d) =>
        keys.some((k) => k.day === d || k.day === (d + 1) % 7) ||
        // The setting wins for a hard session (Tom, 1 Jan: a long one is the soft note below).
        (afterHard && keys.some((k) => !k.long && k.day === (d + 6) % 7)),
    ),
    soft = l.filter((d) => keys.some((k) => k.long && k.day === (d + 6) % 7)),
    adj = l.filter((d) => l.includes((d + 1) % 7)).length,
    hardN = l.reduce(
      (n, d) =>
        n +
        (keys.some((k) => k.day === d || k.day === (d + 1) % 7) ? 3 : 0) +
        (afterHard && keys.some((k) => !k.long && k.day === (d + 6) % 7) ? 2 : 0),
      0,
    );
  return { days: [...days], legs: l, hard, hardN, soft, adj };
}
const rotations = (days: readonly number[]): number[][] => days.map((_, k) => [...days.slice(k), ...days.slice(0, k)]);
const clean = (j: Judged): boolean => !j.hard && !j.soft.length && !j.adj;
/** Every set of `n` days of the week. */
function subsets(n: number): number[][] {
  const out: number[][] = [];
  const go = (from: number, cur: number[]): void => {
    if (cur.length === n) {
      out.push(cur);
      return;
    }
    for (let d = from; d < 7; d++) go(d + 1, [...cur, d]);
  };
  go(0, []);
  return out;
}
const cyc = (a: number, b: number): number => Math.min((a - b + 7) % 7, (b - a + 7) % 7);

/**
 * The gym days placed round the fixed key days (C6, Fable's D1 rule): never legs the day before a key day or on it.
 * First the workouts are turned round on the days they have (the order kept, starting on another workout; as they are
 * first). Only when the person didn't choose the days, then the fewest days move, with no legs days in a row (Sunday
 * to Monday too) and no soft note. Then a turn that leaves only the soft note (legs the day after a long session). If
 * nothing keeps the rules, the days stay as they are, with a note: never a silent change.
 */
export function placeGym(
  legs: readonly boolean[],
  days: readonly number[],
  keys: readonly KeyDay[],
  chosen: boolean,
  /** The person's "No hard session the day before legs" (owner, 19 Dec: it wins while it is on, for hard sessions). */
  afterHard = false,
): Placed {
  const judged = (d: readonly number[]): Judged => judge(legs, d, keys, afterHard),
    start = judged(days);
  const out = (j: Judged, changed: Placed['changed']): Placed => {
    const moved = j.legs.filter((d) => !start.legs.includes(d)).sort((a, b) => monPos(a) - monPos(b)),
      causes = keys
        .filter((k) =>
          start.legs.some(
            (d) => k.day === d || k.day === (d + 1) % 7 || ((k.long || afterHard) && k.day === (d + 6) % 7),
          ),
        )
        .map((k) => `${k.name} on ${dayFull(k.day)}`),
      reason =
        changed === 'none' || !moved.length || !causes.length
          ? null
          : `Legs moved to ${and(moved.map(dayFull))}: ${and(causes)}`;
    return {
      days: j.days,
      fits: !j.hard,
      changed,
      soft: j.soft,
      reason,
      note: noteOf(j, keys, legs, chosen, afterHard),
    };
  };
  // Nothing to place round, or nothing the key days break: as it is.
  if (!keys.length || days.length !== legs.length || !days.length || (!start.hard && !start.soft.length))
    return out(start, 'none');
  const turns = rotations(days).map((r) => judged(r));
  const first = turns.find(clean);
  if (first) return out(first, first === turns[0] ? 'none' : 'rotated');
  if (!chosen) {
    const was = new Set(days);
    let best: { j: Judged; cost: number } | null = null;
    for (const set of subsets(days.length)) {
      const kept = set.filter((d) => was.has(d)).length,
        added = set.filter((d) => !was.has(d)),
        gone = days.filter((d) => !set.includes(d));
      if (!added.length) continue;
      const order = inSessionOrder(set, days);
      rotations(order).forEach((r, k) => {
        const j = judged(r);
        if (!clean(j)) return;
        // Fewest days moved; then moved the least far; then nearer midweek; then the order as it was.
        const cost =
          (days.length - kept) * 1000 +
          added.reduce((t, d) => t + Math.min(...gone.map((g) => cyc(d, g))), 0) * 10 +
          added.reduce((t, d) => t + Math.abs(monPos(d) - 2), 0) +
          k * 0.01;
        if (!best || cost < best.cost) best = { j, cost };
      });
    }
    const b = best as { j: Judged; cost: number } | null;
    if (b) return out(b.j, 'moved');
  }
  // Legs in a row before the soft note (first-week fix, item 4): the same muscles again within 48 hours breaks the
  // research's default (exercise.md, row 39), legs the day after a long session is only a soft warning (rows 35, 38).
  const soft = turns.filter((j) => !j.hard).sort((a, b) => a.adj - b.adj || a.soft.length - b.soft.length)[0];
  if (soft) return out(soft, soft === turns[0] ? 'none' : 'rotated');
  return out(start, 'none');
}
/**
 * The slim set-up (23 Dec): the gym days picked from the days someone could lift, `n` of them, by the same rules as
 * placeGym (judge: never legs the day before a key day or on it; with "No hard session the day before legs" on, never
 * the day after a hard one; no legs days in a row; then no soft note, which costs less: item 4, 31 Dec), then as many of the split's usual days as are free,
 * then a rest day between gym days where the days allow, then the days spread evenly round the week, then nearer
 * midweek. In session order, starting from the split's usual
 * order. With fewer days than `n`, all of them. `spare` (G5, 31 Dec): the days cardio can go on and how many it needs;
 * each one short once the gym days are placed costs more than the split's usual days, less than any legs rule.
 */
export function placeInDays(
  legs: readonly boolean[],
  avail: readonly number[],
  usual: readonly number[],
  keys: readonly KeyDay[],
  afterHard = false,
  spare?: { days: readonly number[]; need: number },
): number[] {
  const free = [...new Set(avail)].filter((d) => d >= 0 && d <= 6),
    n = legs.length;
  if (!n || !free.length) return [];
  // Fewer days than workouts: all of them. As many: still turned below, so legs never fall on days in a row.
  if (free.length < n) return inSessionOrder(free, usual);
  const pick = (set: number[]): { days: number[]; cost: number } => {
      let best: { days: number[]; cost: number } | null = null;
      for (const r of rotations(inSessionOrder(set, usual))) {
        const j = judge(legs, r, keys, afterHard),
          inRow = r.filter((d) => r.includes((d + 1) % 7)).length,
          // How evenly the days spread round the week (Tom, 1 Jan: no bunching at the start of it): the squares of
          // the gaps between them, smallest when even.
          even = [...r]
            .sort((a, b) => monPos(a) - monPos(b))
            .reduce(
              (t, d, i, xs) => t + ((monPos(xs[(i + 1) % xs.length] as number) - monPos(d) + 7) % 7 || 7) ** 2,
              0,
            ),
          kept = r.filter((d) => usual.includes(d)).length,
          short = spare ? Math.max(0, spare.need - spare.days.filter((d) => !r.includes(d)).length) : 0,
          cost =
            j.hardN * 1e6 +
            j.adj * 1e4 +
            j.soft.length * 1e3 +
            short * 500 +
            (r.length - kept) * 100 +
            inRow * 10 +
            even +
            set.reduce((t, d) => t + Math.abs(monPos(d) - 2), 0) * 0.1;
        if (!best || cost < best.cost) best = { days: r, cost };
      }
      return (best as { days: number[]; cost: number } | null) ?? { days: set, cost: 1e9 };
    },
    sets: number[][] = [];
  const go = (from: number, cur: number[]): void => {
    if (cur.length === n) {
      sets.push(cur);
      return;
    }
    for (let i = from; i < free.length; i++) go(i + 1, [...cur, free[i] as number]);
  };
  go(0, []);
  let best: { days: number[]; cost: number } | null = null;
  for (const s of sets) {
    const p = pick(s);
    if (!best || p.cost < best.cost) best = p;
  }
  return (best as { days: number[]; cost: number } | null)?.days ?? [];
}
/** What still breaks a rule on a layout, or its soft note, in one line. */
function noteOf(
  j: Judged,
  keys: readonly KeyDay[],
  legs: readonly boolean[],
  chosen = false,
  afterHard = false,
): string | null {
  if (j.hard) {
    // Days the person chose: what falls where (M5); else why no layout of the split keeps the rules.
    if (!chosen && legs.length > 1 && legs.every(Boolean)) {
      const k = keys.find((x) => j.legs.some((d) => x.day === d || x.day === (d + 1) % 7)) ?? keys[0];
      return `${NUM[legs.length] ?? legs.length} full-body days leave no clear day before your ${k?.name ?? 'session'}.`;
    }
    for (const d of j.legs) {
      const same = keys.find((k) => k.day === d);
      if (same) return `Legs on ${dayFull(d)}, the same day as your ${same.name}`;
      const next = keys.find((k) => k.day === (d + 1) % 7);
      if (next) return `Legs on ${dayFull(d)}, ${next.name} on ${dayFull(next.day)}`;
      const before = afterHard ? keys.find((k) => !k.long && k.day === (d + 6) % 7) : undefined;
      if (before) return `Legs on ${dayFull(d)}, the day after your ${before.name}`;
    }
  }
  const d = j.soft[0];
  if (d == null) return null;
  const k = keys.find((x) => x.long && x.day === (d + 6) % 7);
  return `${dayFull(d)} follows the ${k?.name ?? 'long session'}`;
}
/* ---------- C7: the legs clash cards' choices ---------- */
/** For a legs clash card (C7): the workouts turned round on the days they have so `clear` is no legs day and no rule
 *  breaks (the fewest soft notes first, then as near the order as it was). Null when no turn does. */
export function swapFor(
  legs: readonly boolean[],
  days: readonly number[],
  keys: readonly KeyDay[],
  clear: number,
  afterHard = false,
): number[] | null {
  if (days.length !== legs.length || days.length < 2) return null;
  const ok = rotations(days)
    .slice(1)
    .map((r) => judge(legs, r, keys, afterHard))
    .filter((j) => !j.hard && !j.legs.includes(clear))
    .sort((a, b) => a.soft.length - b.soft.length || a.adj - b.adj);
  return ok[0]?.days ?? null;
}
/**
 * For a legs clash card (C7): a day free of the gym that the workout on `from` can move to so `clear` is no legs day
 * and every rule holds (no soft note, no legs days in a row): the nearest, the day before first. Null when none.
 * Review of C5–C7: only a move that keeps the workouts' order round the week (the rotation floats by the calendar, so
 * an order out of turn puts another workout on the day), and only to a day with no set-day cardio session and inside
 * the days you can train (`blocked` lists the rest).
 */
export function moveFor(
  legs: readonly boolean[],
  days: readonly number[],
  keys: readonly KeyDay[],
  from: number,
  clear: number,
  blocked: readonly number[] = [],
  afterHard = false,
): number | null {
  const i = days.indexOf(from);
  if (i < 0 || days.length !== legs.length) return null;
  const free = [0, 1, 2, 3, 4, 5, 6]
    .filter((d) => !days.includes(d) && !blocked.includes(d))
    .sort((a, b) => cyc(a, from) - cyc(b, from) || ((from - a + 7) % 7) - ((from - b + 7) % 7));
  for (const d of free) {
    const next = days.map((x, j) => (j === i ? d : x));
    if (!isCyclic(next)) continue;
    const j = judge(legs, next, keys, afterHard);
    if (!j.hard && !j.soft.length && !j.adj && !j.legs.includes(clear)) return d;
  }
  return null;
}

/* ---------- Race plans 6a, B1: one set of key days ---------- */
/** B1: a goal plan's key runs as key days: its long run, and its hard session when the plan has one, as a build week
 *  lays them out (the same days every week; race week aside, when leg lifts are left out anyway). */
export function goalKeyDays(g: Goal): KeyDay[] {
  // 6b: a ride or swim plan's key sessions by their own name ("long ride").
  const noun = { run: 'run', cycle: 'ride', swim: 'swim', row: 'row' }[goalAct(g.dist)],
    weeks = buildGoal(g).weeks,
    w = weeks.find((x) => x.hard) ?? weeks.find((x) => x.kind === 'build') ?? weeks[0];
  if (!w) return [];
  return goalRuns(g, w.monday)
    .filter((r) => r.kind === 'long' || r.kind === 'hard')
    .map((r) => ({ day: r.day, long: r.kind === 'long', name: `${r.kind === 'long' ? 'long' : 'hard'} ${noun}` }));
}
/** B1: the key days a cardio plan makes, the one place the goal sheet, set-up and the cards read them from: a goal
 *  plan's key runs with its other set-day sessions (rides, classes, a match), else the set-day sessions'. */
export function planKeyDays(c: Pick<CardioPlan, 'fixed' | 'extra' | 'goal'>): KeyDay[] {
  const xs = extraSessions(c.extra ?? []);
  if (!c.goal) return keyDays([...c.fixed, ...xs]);
  const mine = goalKeyDays(c.goal);
  return [
    ...mine,
    ...keyDays([...c.fixed.filter((x) => x.act !== goalAct(c.goal?.dist ?? '5k')), ...xs]).filter(
      (k) => !mine.some((m) => m.day === k.day),
    ),
  ];
}

/* ---------- Race plans 6a, B3: "Gym days during this plan" ---------- */
/** About 60 and over (owner, 21 Dec): one gym day a week isn't offered. */
export const ONE_DAY_UNDER = 60;
export interface GymDaysOption {
  /** 1, 2 or 3 days, or 0 for "Keep my split". */
  n: 0 | 1 | 2 | 3;
  /** The split the plan uses: the person's, or full body for fewer days. */
  split: SplitKey | 'own';
  /** In session order. */
  days: number[];
  /** "Thu Full" or "Mon Push · Wed Pull · Thu Legs", Monday first. */
  meta: string;
  /** "Fits: …", or what still breaks a rule. */
  line: string;
  fits: boolean;
}
/** The split's workouts' short words in session order, for `n` days (position i takes session i % sessions). */
function wordsOf(plan: ExercisePlan, cfg: Cfg, k: SplitKey | 'own', n: number): string[] {
  let names: string[] = [];
  if (k === plan.split?.id) names = cfg.order.map((x) => cfg.workouts[x]?.name ?? '');
  else if (k !== 'own') {
    const s = plan.split,
      b = buildSplit(
        k,
        s ? { aim: s.aim, level: s.level, place: s.place, ...(s.sport ? { sport: s.sport } : {}) } : {},
      );
    names = b ? b.order.map((x) => b.workouts[x]?.name ?? '') : [];
  }
  return Array.from({ length: n }, (_, i) => shortWord(names[i % Math.max(1, names.length)] ?? ''));
}
const metaOf = (days: readonly number[], words: readonly string[]): string =>
  days
    .map((d, i) => ({ d, w: words[i] ?? '' }))
    .sort((a, b) => monPos(a.d) - monPos(b.d))
    .map((x) => `${DN[x.d] ?? ''} ${x.w}`.trim())
    .join(' · ');
/** A split's name without its days ("Push, pull, legs"), for the line under the step. */
export const splitWord = (k: string): string =>
  k === 'own' ? 'Your own split' : (SPLITS[k as SplitKey]?.name ?? '').replace(/, \d days?$/, '');
/**
 * B3 (owner, 21 Dec, Recommended: Q1, Q2): the choices in "Gym days during this plan", none picked: 1, 2 or 3 days the
 * app lays out round the plan's key runs (placeGym; 1 or 2 days, or 3 from a split of more, use full-body workouts),
 * and "Keep my split", which only turns the workouts round on the days they have. 1 day isn't offered at about 60
 * and over. Each with its days and a fits/reason line. Empty without a split.
 */
export function gymDayOptions(cfg: Cfg, goal: Goal, today: string): GymDaysOption[] {
  const { plan } = exerciseOf(cfg),
    s = plan?.split;
  if (!plan || !s?.weekdays.length) return [];
  const keys = planKeyDays({
      fixed: plan.cardio?.fixed ?? [],
      ...(plan.cardio?.extra ? { extra: plan.cardio.extra } : {}),
      goal,
    }),
    afterHard = plan.cardio?.noHardBeforeLegs ?? true,
    have = s.weekdays.length,
    older = !!cfg.settings.born && ageFrom(cfg.settings.born, today) >= ONE_DAY_UNDER,
    built = (): BuildOpts =>
      ({ aim: s.aim, level: s.level, place: s.place, ...(s.sport ? { sport: s.sport } : {}) }) as BuildOpts,
    out: GymDaysOption[] = [],
    // Review of 6b: a ride or swim plan's key days can be the person's runs too, so its lines speak of sessions.
    run = goalAct(goal.dist) === 'run',
    round = run ? 'your runs' : 'your sessions';
  const option = (n: GymDaysOption['n'], k: SplitKey | 'own', start: number[], legs: boolean[], chosen: boolean) => {
    const p = placeGym(legs, start, keys, chosen, afterHard),
      words = wordsOf(plan, cfg, k, p.days.length),
      line = !p.fits
        ? (p.note ?? '')
        : n === 0
          ? p.changed === 'rotated'
            ? `Your days, turned round to fit round ${round}.`
            : `Your days as they are: they fit round ${round}.`
          : `Fits: no legs on or the day before a hard or long ${run ? 'run' : 'session'}.`;
    out.push({ n, split: k, days: p.days, meta: metaOf(p.days, words), line, fits: p.fits });
  };
  for (const n of [1, 2, 3] as const) {
    if (n === 1 && older) continue;
    if (n === have) option(n, s.id, [...s.weekdays], legsOfPlan(plan), false);
    else {
      const k: SplitKey = n === 1 ? 'fb1' : n === 2 ? 'fb2' : 'fb3';
      option(n, k, [...SPLITS[k].weekdays], splitLegs(k, built(), n), false);
    }
  }
  option(0, s.id, [...s.weekdays], legsOfPlan(plan), true);
  return out;
}
/**
 * B3: a goal plan started, in one dated change: the cardio plan with the goal, and when a gym-days choice was made,
 * the gym days through applyGymDays (the split's days and the planner's gym blocks together), or the split switched
 * for the plan (1 or 2 days, or 3 from a split of more) with its days and blocks, remembering the split before so the
 * end card can offer it back. Nothing picked: the gym stays as it is.
 */
export function startGoal(
  cfg: Cfg,
  cardio: CardioPlan,
  pick: GymDaysOption | null,
  today: string,
  newId: () => string = uid,
): PlanChange {
  const goal = cardio.goal;
  if (!goal) return saveCardio(cfg, cardio, today);
  const { plan } = exerciseOf(cfg);
  const s = plan?.split;
  let c = cfg,
    gym: GoalGym | undefined;
  if (pick && s) {
    if (pick.split === s.id && pick.days.length === s.weekdays.length) {
      const r = applyGymDays(c, pick.days, today, newId);
      if (!r.ok) return r;
      c = r.cfg;
      gym = { n: pick.n, ...(goal.gym?.was ? { was: goal.gym.was } : {}) };
    } else {
      const r = chooseSplit(c, { id: pick.split, weekdays: [...pick.days] }, today);
      if (!r.ok) return r;
      const next = clone(r.cfg) as Cfg;
      next.schedule = gymSchedule(r.cfg.schedule, pick.days, s.weekdays, newId, gymKept(cfg));
      c = withHistory(r.cfg, next, today);
      // The split before the plan: the first one, when the plan is changed again. Its workouts (with the person's
      // swaps and edits) and its easier-week cycle are kept, so Switch back puts it back exactly (review).
      gym = {
        n: pick.n,
        was: goal.gym?.was ?? {
          id: s.id,
          weekdays: [...s.weekdays],
          kept: { split: clone(s), workouts: clone(cfg.workouts), order: [...cfg.order], lifts: cfg.settings.lifts },
        },
      };
    }
  } else if (goal.gym) gym = goal.gym;
  const { gym: _g, ...rest } = goal;
  return saveCardio(c, { ...cardio, goal: { ...rest, ...(gym ? { gym } : {}) } }, today);
}
/**
 * B3: "Switch back": the split a goal plan switched from, on its old days with the planner's gym blocks moved with
 * them. Kept exactly (its workouts and easier-week cycle, review), or rebuilt for a goal saved before it was kept.
 * `record` writes the schedule's move into the same dated change.
 */
export function switchBack(
  cfg: Cfg,
  was: NonNullable<GoalGym['was']>,
  today: string,
  record: (before: Cfg, after: Cfg, today: string) => Cfg = withHistory,
): PlanChange {
  const now = exerciseOf(cfg).plan?.split;
  if (!now) return { ok: false, problem: 'Choose a split first.' };
  const r = was.kept
    ? restoreSplit(cfg, was.kept, today)
    : chooseSplit(cfg, { id: was.id as SplitKey | 'own', weekdays: [...was.weekdays] }, today);
  if (!r.ok) return r;
  const next = clone(r.cfg) as Cfg;
  next.schedule = gymSchedule(r.cfg.schedule, was.weekdays, now.weekdays, uid, gymKept(cfg));
  return { ok: true, cfg: record(r.cfg, next, today) };
}
/**
 * Review: "Stop training for this" with the split the plan switched from still to offer back: the plan stopped (the
 * cardio plan without its goal) and, with `back`, the old split put back (switchBack), in one dated change.
 */
export function stopGoal(cfg: Cfg, cardio: CardioPlan, back: boolean, today: string): PlanChange {
  const was = exerciseOf(cfg).plan?.cardio?.goal?.gym?.was;
  let c = cfg;
  if (back && was) {
    const r = switchBack(c, was, today);
    if (!r.ok) return r;
    c = r.cfg;
  }
  return saveCardio(c, cardio, today);
}
