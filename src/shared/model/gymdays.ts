// Set-up rework C5 (19 Dec): one place for gym days. The gym split's weekdays (exercise.ts SplitChoice.weekdays, in
// session order) are the gym days; the planner's gym blocks in the weekly schedule follow them. Every change to the
// days comes through applyGymDays, so the legs rules, the cardio week and Today read the same days. Pure: the app
// stores the result (app/lib/changes/exercise.ts setGymDays).
import { type CardioSession, isHard, isKey, loadsLegs, sessionName } from './cardio.ts';
import { clone, DN, dayFull, mins, uid } from './dates.ts';
import { exerciseOf, EXERCISE_READ_ONLY, type PlanChange } from './exerciseplan.ts';
import { type BuildOpts, buildSplit, legsPositions, type SplitKey } from './splits.ts';
import { planVersion } from './exercise.ts';
import { withHistory } from './history.ts';
import type { Block, Cfg } from './types.ts';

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
/** A block put into a day in time order: after waking, before bedtime. */
function insertTimed(day: Block[], b: Block): Block[] {
  const i = day.findIndex((x) => !isWake(x) && (isBed(x) || (!!x.s && x.s > b.s)));
  return i < 0 ? [...day, b] : [...day.slice(0, i), b, ...day.slice(i)];
}

/**
 * The weekly schedule with its gym blocks on `days` (C5): blocks on days no longer gym days move to the new ones
 * (each to the nearest, weekday to weekday and weekend to weekend where it can), keeping their id, time and length; a new day with none to take gets one at
 * the usual gym time (weekday or weekend) for the usual length; gym blocks left over go. A schedule with no gym block
 * at all (Your week not set up) is left as it is. Nothing but gym blocks changes.
 */
export function gymSchedule(
  schedule: Record<number, Block[]>,
  days: readonly number[],
  _was: readonly number[],
  newId: () => string = uid,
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
  const usual = (we: boolean): { s: string; len: number } => {
    const pick = all.find((d) => weekend(d) === we) ?? all[0] ?? 1,
      b = (schedule[pick] ?? []).find((x) => x.kind === 'gym' && !!x.s);
    const len = b?.s && b.e && mins(b.s, b.e) > 0 ? mins(b.s, b.e) : 60;
    return { s: b?.s || (we ? '10:00' : '18:00'), len };
  };
  const out: Record<number, Block[]> = clone(schedule);
  to.forEach((d) => {
    const src = srcOf.get(d);
    let day = (out[d] ?? []).slice();
    if (src != null) {
      const moving = (out[src] ?? []).filter((b) => b.kind === 'gym');
      out[src] = (out[src] ?? []).filter((b) => b.kind !== 'gym');
      for (const b of moving) day = insertTimed(day, b);
    } else {
      const u = usual(weekend(d));
      day = insertTimed(day, { id: newId(), s: u.s, e: addMins(u.s, u.len), label: 'Gym session', kind: 'gym' });
    }
    out[d] = day;
  });
  for (const src of from.filter((g) => !used.has(g))) out[src] = (out[src] ?? []).filter((b) => b.kind !== 'gym');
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
  const { plan, readOnly } = exerciseOf(cfg);
  if (readOnly) return { ok: false, problem: EXERCISE_READ_ONLY };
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
  const schedule = gymSchedule(cfg.schedule, weekdays, s.weekdays, newId),
    sameDays = s.weekdays.join() === weekdays.join();
  if (sameDays && schedule === cfg.schedule) return { ok: true, cfg };
  if (sameDays && JSON.stringify(schedule) === JSON.stringify(cfg.schedule)) return { ok: true, cfg };
  const next = clone(cfg) as Cfg,
    p = clone(plan);
  if (p.split) p.split.weekdays = [...weekdays];
  p.v = planVersion(p);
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
interface Judged {
  days: number[];
  legs: number[];
  hard: boolean;
  soft: number[];
  adj: number;
}
/** `afterHard` (owner, 19 Dec): with "No hard session the day before legs" on, legs the day after a fixed hard or long
 *  session breaks the person's setting, so it counts as a clash (a long run counts as a key session for it; the soft
 *  note, and the research's preferred slot after a hard one, only when it's off). */
function judge(legs: readonly boolean[], days: readonly number[], keys: readonly KeyDay[], afterHard = false): Judged {
  const l = days.filter((_, i) => legs[i]),
    hard = l.some(
      (d) =>
        keys.some((k) => k.day === d || k.day === (d + 1) % 7) ||
        // Owner, 19 Dec: the setting wins, and a long run counts as a key session for it.
        (afterHard && keys.some((k) => k.day === (d + 6) % 7)),
    ),
    soft = l.filter((d) => keys.some((k) => k.long && k.day === (d + 6) % 7)),
    adj = l.filter((d) => l.includes((d + 1) % 7)).length;
  return { days: [...days], legs: l, hard, soft, adj };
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
  /** The person's "No hard session the day before legs" (owner, 19 Dec: it wins while it is on). */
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
  const soft = turns.filter((j) => !j.hard).sort((a, b) => a.soft.length - b.soft.length || a.adj - b.adj)[0];
  if (soft) return out(soft, soft === turns[0] ? 'none' : 'rotated');
  return out(start, 'none');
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
      const before = afterHard ? keys.find((k) => k.day === (d + 6) % 7) : undefined;
      if (before) return `Legs on ${dayFull(d)}, the day after your ${before.name}`;
    }
  }
  const d = j.soft[0];
  if (d == null) return null;
  const k = keys.find((x) => x.long && x.day === (d + 6) % 7);
  return `${dayFull(d)} follows the ${k?.name ?? 'long session'}`;
}
export interface GymOffer {
  key: 'ppl3' | 'fb3' | 'fb2';
  split: SplitKey;
  /** In session order. */
  days: number[];
  title: string;
  line: string;
}
const listDays = (days: readonly number[]): string => {
  const ds = [...days].sort((a, b) => a - b).map((d) => DN[d] ?? '');
  return ds.length === 2 ? `${ds[0]} and ${ds[1]}` : ds.join(', ');
};
/**
 * When three gym days can't be placed (C6; owner, 19 Dec: Push, pull, legs only, then the two full-body layouts), the
 * layouts offered as equal choices, none picked: Push, pull, legs placed round the key days (legs Monday with a
 * Saturday long run); Full body on three days with no legs days in a row, the fewest soft notes; and two full-body
 * days placed. Each only when it keeps the rules.
 */
export function nothingFitsOffers(
  keys: readonly KeyDay[],
  legsOf: (k: SplitKey, n: number) => boolean[],
  afterHard = false,
): GymOffer[] {
  const out: GymOffer[] = [];
  const ppl = placeGym(legsOf('ppl3', 3), [1, 3, 5], keys, false, afterHard);
  if (ppl.fits && !ppl.soft.length) {
    const legs = ppl.days.filter((_, i) => legsOf('ppl3', 3)[i]);
    out.push({
      key: 'ppl3',
      split: 'ppl3',
      days: ppl.days,
      title: 'Push, pull, legs',
      line: `${listDays(ppl.days)} · legs on ${and(legs.map(dayFull))}`,
    });
  }
  const fl = legsOf('fb3', 3);
  let fb: Judged | null = null;
  for (const set of subsets(3)) {
    const j = judge(fl, inSessionOrder(set, [0, 1, 2, 3, 4, 5, 6]), keys, afterHard);
    if (j.hard || j.adj) continue;
    if (!fb || j.soft.length < fb.soft.length) fb = j;
  }
  if (fb) {
    const note = noteOf(fb, keys, fl, false, afterHard);
    out.push({
      key: 'fb3',
      split: 'fb3',
      days: fb.days,
      title: 'Full body',
      line: `${listDays(fb.days)}${note ? ` · ${note}` : ''}`,
    });
  }
  const two = placeGym(legsOf('fb2', 2), [1, 4], keys, false, afterHard);
  if (two.fits && !two.soft.length)
    out.push({ key: 'fb2', split: 'fb2', days: two.days, title: 'Full body 2 days', line: listDays(two.days) });
  return out;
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
