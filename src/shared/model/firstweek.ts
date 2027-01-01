// The first week from a mid-week start (first-week fix, 31 Dec; Tom approved the batch at 22:51): the workouts go on the
// days you could lift that are still left from the start, by the spacing rules, and the week's target is what fits.
// The weeks after keep the usual days. One rule, read by the day's blocks (dated.ts blocksFor), the week's gym count and
// score (availIn, weekStats), the cardio week (exerciseplan.ts cardioWeek) and Your week's preview (flow.ts).
import { addD, dow, mins, wkStart } from './dates.ts';
import type { CardioPlan } from './cardio.ts';
import type { ExercisePlan } from './exercise.ts';
import { sessionLegs } from './exerciseplan.ts';
import { gymKept, gymTimeFor, judge, type KeyDay, planKeyDays, retimed } from './gymdays.ts';
import { heavyLegs } from './splits.ts';
import type { Block, Cfg } from './types.ts';
import { isBedNote } from './work.ts';

/** Monday 0 to Sunday 6. */
const pos = (d: number): number => (d + 6) % 7;
const weekend = (d: number): boolean => d === 0 || d === 6;
/** The most gym days in a row the usual week has (Sunday to Monday too). */
function longestRun(usual: readonly number[]): number {
  let best = 0;
  for (const d of usual) {
    let n = 1;
    while (n < 7 && usual.includes((d + n) % 7)) n++;
    best = Math.max(best, n);
  }
  return best;
}

export interface FirstWeekIn {
  /** The plan's first day (not a Monday). */
  start: string;
  /** The days you could lift (0 Sunday to 6 Saturday). */
  avail: readonly number[];
  /** The usual gym days, in session order: the weeks after the first have these. */
  usual: readonly number[];
  /** For each workout in the rotation's order, whether it is a heavy legs one. */
  legs: readonly boolean[];
  /** The key days (a long or hard session that loads the legs). */
  keys: readonly KeyDay[];
  /** "No hard session the day before legs" (on unless switched off). */
  afterHard: boolean;
  /** Whether the start day can still take a workout (its time not passed when the plan started: item 2). */
  startOpen: boolean;
}
/** Why a first week has no more workouts than it has (re-check of M2, for firstWeekLine): `left`, every day left took
 *  one; `rules`, more break this week's spacing rules; `row`, more make more gym days in a row than the usual week
 *  has (re-check nit); `carry`, more move the next week's legs onto a day the usual week
 *  keeps clear (next to `key`, or days in a row). */
export type FirstWeekLimit = { k: 'left' } | { k: 'rules' } | { k: 'row' } | { k: 'carry'; key?: KeyDay };
/** The first week's gym days and why there are no more (placeFirstWeek). */
export interface FirstWeekPlaced {
  dates: string[];
  /** The days you could lift that were left from the start. */
  left: number[];
  limit: FirstWeekLimit;
}
/** The legs days of the week after the first (Monday first), with the rotation moved on by `k` workouts: a day counts
 *  when any workout the rotation brings to it in the weeks after is legs (exerciseplan.ts legsDays with `from`). */
function legsAfter(o: FirstWeekIn, next: readonly number[], k: number): number[] {
  const m = o.legs.length,
    n = next.length;
  return next.filter((_, i) => {
    for (let w = 0; w < m; w++) if (o.legs[(w * n + i + k) % m]) return true;
    return false;
  });
}
/** The legs days that break a rule next to a key day (gymdays.ts judge's hard clash), each with the key. `soft`: the
 *  day after a long session too (its soft note), for the weeks after the first, which shouldn't gain one the usual
 *  week doesn't have. */
function clashes(
  legs: readonly number[],
  keys: readonly KeyDay[],
  afterHard: boolean,
  soft = false,
): { day: number; key: KeyDay }[] {
  return legs.flatMap((d) => {
    const key =
      keys.find((x) => x.day === d || x.day === (d + 1) % 7) ??
      keys.find((x) => ((afterHard && !x.long) || (soft && x.long)) && x.day === (d + 6) % 7);
    return key ? [{ day: d, key }] : [];
  });
}
/**
 * The first week's gym days (dates, in calendar order), each taking the rotation's next workout from its first (A):
 * from the days still left, the most that keep the rules, never more than a usual week has. The rules: never legs on
 * a key day or the day before one (nor the day after a hard one with "No hard session the day before legs" on); never legs
 * on days in a row, Sunday to the next week's first day too; never more gym days in a row than the usual week has,
 * counted on into the next week. The rotation carries on from the first week's workouts, so the weeks after may have
 * their legs on other days than a usual week (the legs readers follow: legsDays with `from`); that is refused only
 * when it breaks a rule the usual week keeps: a clash with a key day, or legs days in a row (re-check of M2). Then the
 * fewest soft notes (legs the day after a long session), the fewest gym days in a row, the most usual days, the
 * earliest. Empty when no day is left or nothing fits.
 */
export function placeFirstWeek(o: FirstWeekIn): string[] {
  return placeFirstWeekWhy(o).dates;
}
export function placeFirstWeekWhy(o: FirstWeekIn): FirstWeekPlaced {
  const m = o.legs.length,
    n = o.usual.length;
  const left: number[] = [];
  for (let d = dow(o.start); ; d = (d + 1) % 7) {
    if (o.avail.includes(d) && (d !== dow(o.start) || o.startOpen)) left.push(d);
    if (d === 0) break;
  }
  if (!m || !n) return { dates: [], left, limit: { k: 'left' } };
  const cap = longestRun(o.usual),
    next = [...o.usual].sort((a, b) => pos(a) - pos(b)),
    usualLegs = legsAfter(o, next, 0),
    usualClash = new Set(clashes(usualLegs, o.keys, o.afterHard, true).map((x) => x.day)),
    inRow = (l: readonly number[]) => l.filter((d) => l.includes((d + 1) % 7)),
    usualRow = new Set(inRow(usualLegs)),
    // Set-up audit W8 (1 Jan): the first week keeps Your week's rules. Legs on days in a row are allowed when the usual
    // week has them too (Saturday and Sunday only), as its note says; still the last choice.
    rowOk = usualRow.size > 0;
  const sets = (k: number): number[][] => {
    const out: number[][] = [];
    const go = (i: number, cur: number[]): void => {
      if (cur.length === k) {
        out.push(cur);
        return;
      }
      for (let j = i; j < left.length; j++) go(j + 1, [...cur, left[j] as number]);
    };
    go(0, []);
    return out;
  };
  // Why no more: the reason the count above the one placed failed.
  let limit: FirstWeekLimit = { k: 'left' };
  for (let k = Math.min(n, left.length); k >= 1; k--) {
    // The weeks after, with the rotation moved on by k: refused only for a rule the usual week keeps (re-check of M2).
    const after = legsAfter(o, next, k),
      clash = clashes(after, o.keys, o.afterHard, true).find((x) => !usualClash.has(x.day));
    if (clash || inRow(after).some((d) => !usualRow.has(d))) {
      limit = clash ? { k: 'carry', key: clash.key } : { k: 'carry' };
      continue;
    }
    let best: { set: number[]; cost: number } | null = null,
      // A set that only the days-in-a-row cap kept out: that is the reason, said as such (re-check nit).
      rowOnly = false;
    for (const set of sets(k)) {
      const legs = set.map((_, i) => !!o.legs[i % m]),
        j = judge(legs, set, o.keys, o.afterHard);
      if (j.hard || (j.adj && !rowOk)) continue;
      // The days on one line: this week's (0 to 6), then the next week's (7 on), with whether each is legs.
      const line = new Map<number, boolean>([
        ...set.map((d, i): [number, boolean] => [pos(d), !!legs[i]]),
        ...next.map((d, i): [number, boolean] => [7 + pos(d), !!o.legs[(k + i) % m]]),
      ]);
      let legsRow = false,
        over = false,
        row = 0;
      for (const d of set) {
        const p = pos(d);
        if (line.get(p) && line.get(p + 1)) legsRow = true;
        if (line.has(p + 1)) row++;
        let a = p,
          b = p;
        while (line.has(a - 1)) a--;
        while (line.has(b + 1)) b++;
        if (b - a + 1 > cap) over = true;
      }
      if (over && !legsRow) rowOnly = true;
      if ((legsRow && !rowOk) || over) continue;
      const kept = set.filter((d) => o.usual.includes(d)).length,
        cost = j.adj * 1e5 + j.soft.length * 1e4 + row * 100 - kept * 10 + set.reduce((t, d) => t + pos(d), 0) * 0.1;
      if (!best || cost < best.cost) best = { set, cost };
    }
    if (best)
      return {
        dates: best.set.map((d) => addD(o.start, pos(d) - pos(dow(o.start)))),
        left,
        limit: k === left.length && k < n ? { k: 'left' } : limit,
      };
    limit = rowOnly ? { k: 'row' } : { k: 'rules' };
  }
  return { dates: [], left, limit: left.length ? limit : { k: 'left' } };
}

/** The time the plan started on `d` ("HH:MM"), from settings.startedAt: the start day, or the day set-up was run again
 *  (review S3); null on any other day. */
export function startedTime(cfg: Cfg, d: string): string | null {
  const at = cfg.settings.startedAt;
  return at && at.slice(0, 10) === d ? at.slice(11, 16) : null;
}
/** Bedtime on a weekday ("Go to bed"), '24:00' with none. */
const bedOn = (cfg: Cfg, day: number): string => (cfg.schedule[day] ?? []).find(isBedNote)?.s || '24:00';
/** Whether something at `at` ('' any time that day), `len` minutes long, can still happen on the day the plan started
 *  or set-up was run again, once it had (item 2, 31 Dec; review S3): a time after it, or with none, the plan started at least its length before
 *  bedtime. Always on any other day. */
export function openOnStart(cfg: Cfg, d: string, at: string, len: number): boolean {
  const t = startedTime(cfg, d);
  if (!t) return true;
  if (at) return at > t;
  const bed = mins('00:00', bedOn(cfg, dow(d)));
  // A bedtime before noon is after midnight, the same night (review S2).
  return mins('00:00', t) + len <= (bed < 720 ? bed + 1440 : bed);
}
/** The gym block for a weekday in the first week: its own, else a copy of the usual one nearest its side of the week
 *  (the first on the same side, else the first), at that side's time (#199: gymTimeFor, with set-up's kept times), so
 *  a Saturday takes the weekend time; null with none. */
function gymBlockFor(cfg: Cfg, day: number): Block | null {
  const own = (cfg.schedule[day] ?? []).find((b) => b.kind === 'gym');
  if (own) return own;
  const days = [1, 2, 3, 4, 5, 6, 0].filter((x) => (cfg.schedule[x] ?? []).some((b) => b.kind === 'gym')),
    from = days.find((x) => weekend(x) === weekend(day)) ?? days[0],
    src = from == null ? undefined : (cfg.schedule[from] ?? []).find((b) => b.kind === 'gym');
  if (from == null || !src) return null;
  const t = gymTimeFor(cfg.schedule, from, day, gymKept(cfg)),
    // Its own id (review nit), so a Skip, Move or time set on one copy leaves the others alone.
    copy = { ...src, id: `${src.id}-fw${day}` };
  return t === undefined ? copy : retimed(copy, t);
}
const blockLen = (b: Block): number => (b.s && b.e && mins(b.s, b.e) > 0 ? mins(b.s, b.e) : b.m || 60);
/** The key days the gym days keep clear of legs: the cardio plan's set-day ones (planKeyDays) and, for a suggested
 *  week, its long session's day, as set-up places the gym days (flow.ts fillExercise). */
export function firstWeekKeys(cardio: CardioPlan | undefined): KeyDay[] {
  if (!cardio) return [];
  const keys = planKeyDays(cardio),
    long =
      !cardio.own && !cardio.goal && !cardio.noLong && typeof cardio.longDay === 'number' && cardio.longDay >= 0
        ? cardio.longDay
        : null;
  const noun = cardio.acts.includes('run')
    ? 'run'
    : (({ cycle: 'ride', swim: 'swim', row: 'row' } as Record<string, string>)[cardio.acts[0] ?? ''] ?? 'session');
  return long == null || keys.some((k) => k.day === long)
    ? keys
    : [...keys, { day: long, long: true, name: `long ${noun}` }];
}
/** Whether a day's split is the one the plan started with (review S1): a programme changed in the first week takes
 *  its usual week from the change, so the first week's placement is only for the split it began with. */
export const sameSplit = (a: ExercisePlan['split'] | undefined, b: ExercisePlan['split'] | undefined): boolean =>
  (a?.id ?? '') === (b?.id ?? '') && (a?.weekdays ?? []).join() === (b?.weekdays ?? []).join();
export interface FirstWeekGym {
  /** The plan's first day. */
  start: string;
  /** Workouts a usual week has. */
  usual: number;
  /** Why days you could lift that were left took none (persona round 2, item 2): the ones next to a key session (the
   *  day before it, or after it with "No hard session the day before legs" on), each with it; and whether the start
   *  day's time had gone. */
  why: {
    nextTo: { day: number; key: KeyDay }[];
    startGone: boolean;
    /** Why no more (re-check of M2): the days left all taken, this week's rules, or the next week's legs. */
    limit: FirstWeekLimit;
    /** The days you could lift that were left from the start. */
    left: number[];
  };
  /** The first week's gym days, each with its block (the usual one for its weekday, or one at its side's time) and
   *  whether its workout is a heavy legs one. */
  days: { date: string; block: Block; legs: boolean }[];
}
/**
 * The first week's gym days for the plan `cfg` (the plan in effect on `d`) and its exercise plan: null when `d` isn't
 * in the week the plan starts in, the plan starts on a Monday with its workout still ahead (or none that day), or it
 * has no split with workouts.
 */
export function firstWeekGym(cfg: Cfg, plan: ExercisePlan | null, d: string): FirstWeekGym | null {
  const s = cfg.settings,
    start = s.start,
    split = plan?.split;
  if (!start || wkStart(d) !== wkStart(start)) return null;
  if (!split?.weekdays.length || !s.track.train || s.lifts <= 0) return null;
  const order = cfg.order.filter((k) => cfg.workouts[k]);
  if (!order.length) return null;
  const first = gymBlockFor(cfg, dow(start)),
    startOpen = !first || openOnStart(cfg, start, first.s, blockLen(first));
  // A Monday start is a whole usual week, unless its own workout had gone when the plan started (review M1): then the
  // week is placed from Tuesday by the same rules.
  if (dow(start) === 1 && (startOpen || !split.weekdays.includes(1))) return null;
  const built = sessionLegs(plan),
    legs = built.length ? built : order.map((k) => heavyLegs(cfg.workouts[k]?.items ?? [])),
    placed = placeFirstWeekWhy({
      start,
      avail: s.liftAvail?.length ? s.liftAvail : split.weekdays,
      usual: split.weekdays,
      legs,
      keys: firstWeekKeys(plan?.cardio),
      afterHard: plan?.cardio?.noHardBeforeLegs ?? true,
      startOpen,
    }),
    dates = placed.dates;
  const keys = firstWeekKeys(plan?.cardio),
    afterHard = plan?.cardio?.noHardBeforeLegs ?? true,
    avail = s.liftAvail?.length ? s.liftAvail : split.weekdays,
    taken = dates.map((x) => dow(x)),
    nextTo: { day: number; key: KeyDay }[] = [];
  for (let x = dow(start); ; x = (x + 1) % 7) {
    // A key day itself holds its session: only the days next to it are said.
    if (avail.includes(x) && !taken.includes(x) && (x !== dow(start) || startOpen) && !keys.some((k) => k.day === x)) {
      const key =
        keys.find((k) => k.day === (x + 1) % 7 || k.day === x) ??
        (afterHard ? keys.find((k) => !k.long && k.day === (x + 6) % 7) : undefined);
      if (key) nextTo.push({ day: x, key });
    }
    if (x === 0) break;
  }
  return {
    start,
    usual: split.weekdays.length,
    why: { nextTo, startGone: !startOpen && avail.includes(dow(start)), limit: placed.limit, left: placed.left },
    days: dates.flatMap((x, i) => {
      const b = gymBlockFor(cfg, dow(x));
      return b ? [{ date: x, block: b, legs: !!legs[i % legs.length] }] : [];
    }),
  };
}
