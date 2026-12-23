// Phase L4, "Your own" split (owner's decision, 9 Dec): it starts from a prebuilt split (splits.ts), then exercises and
// days are added, removed and reordered. Every exercise comes from the app's library (library.ts EXERCISES), so a
// lift keeps its history and the swaps keep working. Drag and drop and the move up and down buttons (the keyboard and
// screen-reader way) call the same functions here. Pure: each change hands back a new split or a refusal saying why,
// and never changes what it was given.
import { EXERCISES, type Level, type Place } from './library.ts';
import {
  atPlace,
  type Aim,
  type BuildOpts,
  buildSplit,
  type Muscle,
  MAJOR,
  MAX_WEEKLY_SETS,
  MUSCLES,
} from './splits.ts';
import { muscleName, type SplitKey, SPLIT_KEYS, SPLITS, scheme, weeklySets, worksOf } from './splits.ts';
import { type Exercise, HOLDS, type Workout } from './types.ts';

export interface OwnDay {
  /** The workout's key in the plan: "own1", "own2" and so on, never reused within a split. */
  key: string;
  name: string;
  /** Mostly lower body (the app's "legs yesterday" check). */
  lower: boolean;
  items: Exercise[];
}
export interface OwnSplit {
  /** The prebuilt split it started from. */
  base: SplitKey;
  place: Place;
  days: OwnDay[];
}
/** The limits: 1 to 6 days, up to 12 exercises a day (a saved plan keeps 40), each once a day. */
export const OWN_MAX_DAYS = 6;
export const OWN_MAX_ITEMS = 12;
export const OWN_MAX_SETS = 6;
const MAX_NAME = 40;

export type OwnReason =
  | 'no-day'
  | 'no-exercise'
  | 'not-in-library'
  | 'already-there'
  | 'too-many-exercises'
  | 'too-many-days'
  | 'last-day'
  | 'bad-position'
  | 'bad-numbers'
  | 'bad-name';
export type OwnChange = { ok: true; own: OwnSplit } | { ok: false; reason: OwnReason; problem: string };
const no = (reason: OwnReason, problem: string): OwnChange => ({ ok: false, reason, problem });
const ok = (own: OwnSplit): OwnChange => ({ ok: true, own });
const copy = <T>(o: T): T => structuredClone(o);

/** Your own split, started from a prebuilt one as it is built for the person (aim, experience, gym or home). */
export function fromSplit(id: SplitKey, o: BuildOpts = {}): OwnSplit {
  const b = buildSplit(id, o) ?? buildSplit('fb3', o);
  const place = o.place ?? 'gym',
    days = (b?.order ?? []).map((k, i): OwnDay => {
      const w = b?.workouts[k] as Workout;
      return { key: `own${i + 1}`, name: w.name, lower: w.lower, items: copy(w.items) };
    });
  return { base: Object.hasOwn(SPLITS, id) ? id : 'fb3', place, days };
}

const dayAt = (own: OwnSplit, key: string): number => own.days.findIndex((d) => d.key === key);
const isIndex = (i: number, n: number): boolean => Number.isInteger(i) && i >= 0 && i < n;

/** A library exercise with its usual prescription for its job: a lift that works a big muscle is a muscle-building
 *  lift (3 × 8–12, 90 s), anything else an accessory (2 × 10–15, 75 s); holds 2 × 30–45 seconds. */
export function libraryExercise(id: string, o: { aim?: Aim; level?: Level } = {}): Exercise | null {
  const e = Object.hasOwn(EXERCISES, id) ? EXERCISES[id] : undefined;
  if (!e) return null;
  const big = worksOf(id).primary.some((m) => MAJOR.includes(m)),
    sc = scheme(big ? 'hyp' : 'acc', big ? 3 : 2, o.aim ?? 'general', o.level ?? 'some', !!e.sec);
  return {
    id,
    n: e.n,
    sets: sc.sets,
    lo: sc.lo,
    hi: sc.hi,
    w: null,
    step: e.step,
    rest: sc.rest,
    ...(e.sec ? { u: 'sec' as const } : {}),
  };
}
/** The library as a picker shows it: every exercise that suits the place (at home, none that needs a gym), with the
 *  muscles it works. */
export function library(place: Place = 'gym'): { id: string; n: string; works: Muscle[] }[] {
  return (
    Object.keys(EXERCISES)
      // The home kit's own entries at home only (home-kit plan), so a split built from the kit can be edited in kind.
      .filter((id) => (place === 'gym' ? !EXERCISES[id]?.hk : atPlace(id, 'home') === id))
      .map((id) => ({ id, n: EXERCISES[id]?.n ?? id, works: worksOf(id).primary }))
      .sort((a, b) => a.n.localeCompare(b.n, 'en-GB'))
  );
}

/* ---------- exercises ---------- */
/** Adds a library exercise to a day, at a position (the end by default). */
export function addExercise(own: OwnSplit, day: string, id: string, at?: number, o: { aim?: Aim; level?: Level } = {}) {
  const d = dayAt(own, day);
  if (d < 0) return no('no-day', 'That day is no longer in your split.');
  const e = libraryExercise(id, o);
  if (!e) return no('not-in-library', 'Pick an exercise from the list.');
  if (own.place === 'home' && atPlace(id, 'home') !== id) return no('not-in-library', 'That one needs a gym.');
  const items = own.days[d]?.items ?? [];
  if (items.some((x) => x.id === id)) return no('already-there', 'That exercise is already in this day.');
  if (items.length >= OWN_MAX_ITEMS)
    return no('too-many-exercises', `A day can have up to ${OWN_MAX_ITEMS} exercises.`);
  const pos = at ?? items.length;
  if (!Number.isInteger(pos) || pos < 0 || pos > items.length) return no('bad-position', 'Pick a place in the list.');
  const next = copy(own);
  next.days[d]?.items.splice(pos, 0, e);
  return ok(next);
}
/** Takes an exercise out of a day. A day can be left empty while editing; check() says so before saving. */
export function removeExercise(own: OwnSplit, day: string, index: number): OwnChange {
  const d = dayAt(own, day);
  if (d < 0) return no('no-day', 'That day is no longer in your split.');
  if (!isIndex(index, own.days[d]?.items.length ?? 0)) return no('no-exercise', 'That exercise is no longer there.');
  const next = copy(own);
  next.days[d]?.items.splice(index, 1);
  return ok(next);
}
/** Moves an exercise to a position in its day (drag and drop). */
export function moveExercise(own: OwnSplit, day: string, from: number, to: number): OwnChange {
  return moveExerciseTo(own, day, from, day, to);
}
/** Moves an exercise up or down one place: the buttons for the keyboard and screen readers. */
export const moveExerciseUp = (own: OwnSplit, day: string, i: number): OwnChange => moveExercise(own, day, i, i - 1);
export const moveExerciseDown = (own: OwnSplit, day: string, i: number): OwnChange => moveExercise(own, day, i, i + 1);
/** Moves an exercise to a position in another day (dragged out of one day and into another), or within its own. */
export function moveExerciseTo(own: OwnSplit, fromDay: string, from: number, toDay: string, to: number): OwnChange {
  const a = dayAt(own, fromDay),
    b = dayAt(own, toDay);
  if (a < 0 || b < 0) return no('no-day', 'That day is no longer in your split.');
  const src = own.days[a]?.items ?? [],
    dst = own.days[b]?.items ?? [];
  if (!isIndex(from, src.length)) return no('no-exercise', 'That exercise is no longer there.');
  const e = src[from] as Exercise;
  if (a === b) {
    if (!isIndex(to, src.length)) return no('bad-position', 'It is already at the end.');
  } else {
    if (!Number.isInteger(to) || to < 0 || to > dst.length) return no('bad-position', 'Pick a place in the list.');
    if (dst.some((x) => x.id === e.id)) return no('already-there', 'That exercise is already in that day.');
    if (dst.length >= OWN_MAX_ITEMS)
      return no('too-many-exercises', `A day can have up to ${OWN_MAX_ITEMS} exercises.`);
  }
  const next = copy(own),
    moved = next.days[a]?.items.splice(from, 1)[0] as Exercise;
  next.days[b]?.items.splice(to, 0, moved);
  return ok(next);
}
/** Changes an exercise's sets, reps or rest: sets 1 to 6, reps 1 to 30 (holds 5 to 120 seconds), the low end at most
 *  the high end, rest 15 seconds to 10 minutes. */
export function setNumbers(
  own: OwnSplit,
  day: string,
  index: number,
  n: Partial<Pick<Exercise, 'sets' | 'lo' | 'hi' | 'rest'>>,
): OwnChange {
  const d = dayAt(own, day);
  if (d < 0) return no('no-day', 'That day is no longer in your split.');
  const e = own.days[d]?.items[index];
  if (!e) return no('no-exercise', 'That exercise is no longer there.');
  const x = { ...e, ...n },
    maxReps = e.u === 'sec' ? 120 : 30,
    minReps = e.u === 'sec' ? 5 : 1;
  const whole = (v: unknown, lo: number, hi: number): boolean =>
    typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;
  if (
    !whole(x.sets, 1, OWN_MAX_SETS) ||
    !whole(x.lo, minReps, maxReps) ||
    !whole(x.hi, minReps, maxReps) ||
    x.lo > x.hi ||
    (x.rest != null && !whole(x.rest, 15, 600))
  )
    return no('bad-numbers', 'Check the sets, reps and rest.');
  const next = copy(own);
  (next.days[d] as OwnDay).items[index] = x;
  return ok(next);
}

/** Workout extras (23 Dec): a hold on each rep (2, 3, 5 or 10 seconds, reps exercises only; null takes it off) and
 *  each side (false takes it off). The unit stays the library's. */
export function setForm(
  own: OwnSplit,
  day: string,
  index: number,
  o: { hold?: number | null; side?: boolean },
): OwnChange {
  const d = dayAt(own, day);
  if (d < 0) return no('no-day', 'That day is no longer in your split.');
  const e = own.days[d]?.items[index];
  if (!e) return no('no-exercise', 'That exercise is no longer there.');
  if (o.hold != null && (e.u === 'sec' || !HOLDS.includes(o.hold))) return no('bad-numbers', 'Check the hold.');
  const x = { ...e };
  if (o.hold !== undefined) {
    if (o.hold == null) delete x.hold;
    else x.hold = o.hold;
  }
  if (o.side !== undefined) {
    if (o.side) x.side = true;
    else delete x.side;
  }
  const next = copy(own);
  (next.days[d] as OwnDay).items[index] = x;
  return ok(next);
}

/* ---------- days ---------- */
/** The next free day key: one more than the highest used, so a removed day's key isn't given to a new one. */
const nextKey = (own: OwnSplit): string => `own${Math.max(0, ...own.days.map((d) => Number(d.key.slice(3)) || 0)) + 1}`;
/** Adds an empty day, at a position (the end by default). */
export function addDay(own: OwnSplit, name = 'New day', at?: number): OwnChange {
  if (own.days.length >= OWN_MAX_DAYS) return no('too-many-days', `A split can have up to ${OWN_MAX_DAYS} days.`);
  const n = cleanName(name);
  if (!n) return no('bad-name', 'Give the day a name.');
  const pos = at ?? own.days.length;
  if (!Number.isInteger(pos) || pos < 0 || pos > own.days.length)
    return no('bad-position', 'Pick a place in the list.');
  const next = copy(own);
  next.days.splice(pos, 0, { key: nextKey(own), name: n, lower: false, items: [] });
  return ok(next);
}
/** Takes a day out. The last day stays: a split needs one. */
export function removeDay(own: OwnSplit, day: string): OwnChange {
  const d = dayAt(own, day);
  if (d < 0) return no('no-day', 'That day is no longer in your split.');
  if (own.days.length <= 1) return no('last-day', 'A split needs at least one day.');
  const next = copy(own);
  next.days.splice(d, 1);
  return ok(next);
}
/** Moves a day to a position (drag and drop), or up or down one place. */
export function moveDay(own: OwnSplit, day: string, to: number): OwnChange {
  const d = dayAt(own, day);
  if (d < 0) return no('no-day', 'That day is no longer in your split.');
  if (!isIndex(to, own.days.length)) return no('bad-position', 'It is already at the end.');
  const next = copy(own),
    [moved] = next.days.splice(d, 1);
  next.days.splice(to, 0, moved as OwnDay);
  return ok(next);
}
export const moveDayUp = (own: OwnSplit, day: string): OwnChange => moveDay(own, day, dayAt(own, day) - 1);
export const moveDayDown = (own: OwnSplit, day: string): OwnChange => moveDay(own, day, dayAt(own, day) + 1);
/** Renames a day, and says whether it is mostly lower body. */
export function setDay(own: OwnSplit, day: string, o: { name?: string; lower?: boolean }): OwnChange {
  const d = dayAt(own, day);
  if (d < 0) return no('no-day', 'That day is no longer in your split.');
  const next = copy(own),
    x = next.days[d] as OwnDay;
  if (o.name != null) {
    const n = cleanName(o.name);
    if (!n) return no('bad-name', 'Give the day a name.');
    x.name = n;
  }
  if (o.lower != null) x.lower = o.lower === true;
  return ok(next);
}

/* ---------- checking and using it ---------- */
/** What stops the split being saved: a day with no exercises. Null when it can be saved. */
export function check(own: OwnSplit): string | null {
  const empty = own.days.find((d) => !d.items.length);
  return empty ? `${empty.name} has no exercises yet.` : null;
}
/** Notes on the weekly sets, at the number of sessions a week: big muscles under 4 sets (or none at all) and any
 *  muscle over 20 (exercise reference 1-A, D: about 4 starts gains, returns flatten by about 20). Kind words, not rules:
 *  it is the person's plan. */
export function notes(own: OwnSplit, perWeek: number): string[] {
  const w = toWorkouts(own),
    sets = weeklySets(w.workouts, w.order, perWeek),
    out: string[] = [];
  const name = muscleName;
  for (const m of MAJOR)
    if (sets[m] === 0) out.push(`${name(m)}: not worked yet.`);
    else if (sets[m] < 4) out.push(`${name(m)}: under 4 sets a week; about 4 or more starts to build it.`);
  for (const m of MUSCLES)
    if (sets[m] > MAX_WEEKLY_SETS)
      out.push(`${name(m)}: about ${Math.round(sets[m])} sets a week; more than 20 adds little.`);
  return out;
}
/** The split as the plan's workouts: each day a workout, in order. */
export function toWorkouts(own: OwnSplit): { workouts: Record<string, Workout>; order: string[]; lifts: number } {
  const workouts: Record<string, Workout> = {};
  for (const d of own.days) {
    const sets = d.items.reduce((n, e) => n + e.sets, 0);
    workouts[d.key] = {
      name: d.name,
      lower: d.lower,
      mins: Math.max(30, Math.round((sets * 2.2) / 5) * 5),
      items: copy(d.items),
    };
  }
  return { workouts, order: own.days.map((d) => d.key), lifts: own.days.length };
}

/* ---------- storing ---------- */
function cleanName(v: unknown): string {
  if (typeof v !== 'string') return '';
  // Control characters become spaces, as validate.ts cleanText does.
  const plain = Array.from(v, (ch) => (ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 ? ' ' : ch)).join('');
  return plain.trim().slice(0, MAX_NAME);
}
const whole = (v: unknown, lo: number, hi: number): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : null;
/** One stored exercise: a library id, with its name and step from the library and its own numbers in range. */
function cleanItem(raw: unknown): Exercise | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>,
    id = typeof r.id === 'string' && Object.hasOwn(EXERCISES, r.id) ? r.id : null,
    lib = id ? EXERCISES[id] : undefined;
  if (!id || !lib) return null;
  const sec = !!lib.sec,
    lo = whole(r.lo, sec ? 5 : 1, sec ? 120 : 30) ?? (sec ? 30 : 8),
    hi = Math.max(lo, whole(r.hi, sec ? 5 : 1, sec ? 120 : 30) ?? lo),
    w = typeof r.w === 'number' && Number.isFinite(r.w) && r.w >= 0 && r.w <= 2000 ? r.w : null,
    rest = whole(r.rest, 15, 600);
  return {
    id,
    n: lib.n,
    sets: whole(r.sets, 1, OWN_MAX_SETS) ?? 3,
    lo,
    hi,
    w,
    step: lib.step,
    ...(rest != null ? { rest } : {}),
    ...(sec ? { u: 'sec' as const } : {}),
    ...(!sec && typeof r.hold === 'number' && HOLDS.includes(r.hold) ? { hold: r.hold } : {}),
    ...(r.side === true ? { side: true as const } : {}),
  };
}
/** A stored "Your own" split from anywhere, made safe: a known base split, up to 6 days with unique "ownN" keys and
 *  short names, up to 12 library exercises a day, each once. Undefined for junk or no days. */
export function cleanOwn(raw: unknown): OwnSplit | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>,
    base =
      typeof r.base === 'string' && (SPLIT_KEYS as readonly string[]).includes(r.base) ? (r.base as SplitKey) : 'fb3',
    place: Place = r.place === 'home' ? 'home' : 'gym',
    days: OwnDay[] = [],
    keys = new Set<string>();
  for (const d of Array.isArray(r.days) ? r.days.slice(0, OWN_MAX_DAYS) : []) {
    if (!d || typeof d !== 'object' || Array.isArray(d)) continue;
    const x = d as Record<string, unknown>,
      key = typeof x.key === 'string' && /^own[1-9]\d{0,3}$/.test(x.key) ? x.key : null;
    if (!key || keys.has(key)) continue;
    keys.add(key);
    const seen = new Set<string>(),
      items: Exercise[] = [];
    for (const it of Array.isArray(x.items) ? x.items.slice(0, OWN_MAX_ITEMS * 2) : []) {
      const e = cleanItem(it);
      if (e && !seen.has(e.id) && items.length < OWN_MAX_ITEMS) {
        seen.add(e.id);
        items.push(e);
      }
    }
    days.push({ key, name: cleanName(x.name) || 'Workout', lower: x.lower === true, items });
  }
  return days.length ? { base, place, days } : undefined;
}
