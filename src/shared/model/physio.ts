// "My physio's exercises" (owner, 21 Dec, simplified; physio ranked list Q1 and Q8, agreed rules). The person adds the
// exercises their physio gave them: picked from the library (its demo shows) or a typed name; reps, seconds or both;
// each side; times a day, days a week or with gym sessions; kit; a note. Each go is ticked off on the list in Exercise.
//
// Held exactly as given: nothing in the app changes, progresses, swaps, trims, caps or reorders an entry, and nothing
// that coaches or plans reads it (test/physio/physio-boundary.test.ts). The one exception is agreed Q2 (batch G,
// physiosets.ts): when an entry picked from the library and done with gym sessions is added or changed, it counts
// towards that muscle's weekly sets, and the app takes sets off its own accessory lifts, never the entry's. It lives in its own part of the plan
// (`physio`), so a change of split or "Suggest a week" never drops it. The ticks
// are on the day (`px`, a count of goes per entry), only ever for today, so a day gone by never changes.
//
// Private to the person: never in a share card, the feed, a CSV, a calendar file or a notification.

/** Reps, seconds, or reps with a hold. */
export type PxUnit = 'reps' | 'sec' | 'both';
/** Times a day, days a week, or with gym sessions (it shows in workouts instead of on the list's ticks). */
export type PxOften = { day: number } | { week: number } | 'gym';
export interface PhysioItem {
  id: string;
  /** The name as given (a library pick's name at the time, which the person can change). */
  n: string;
  /** The library exercise it was picked from, for its demo. */
  lib?: string;
  sets: number;
  u: PxUnit;
  /** Reps, for 'reps' and 'both'. */
  reps?: number;
  /** Seconds held, for 'sec' and 'both' (each rep's hold). */
  hold?: number;
  /** Done on each side. */
  side?: true;
  often: PxOften;
  kit?: string;
  note?: string;
  /** When it was last added or changed (ms), so of two phones' copies the one changed last wins (merge.ts). */
  at?: number;
}
export interface PhysioStore {
  v: 1;
  items: PhysioItem[];
  /** Entries removed, by id, with when (ms): another phone's older copy doesn't bring them back (the latest PX_GONE). */
  gone?: Record<string, number>;
  /** Batch G: the workouts' lifts (a short fingerprint) the last time the entries were counted against them, so a new
   *  set of workouts (a programme rebuilt, a split changed) is counted again, once. */
  seen?: string;
}
/** A day's ticks: how many goes of each entry, by its id. */
export type PhysioTicks = Record<string, number>;

/** Wide ranges, so a physio's sheet can be typed as given. */
export const PX_RANGE = {
  sets: [1, 10],
  reps: [1, 50],
  hold: [1, 300],
  day: [1, 12],
  week: [1, 7],
} as const;
/** The most entries kept. */
export const PX_MAX = 20;
export const PX_NAME = 60;
export const PX_KIT = 60;
export const PX_NOTE = 300;
/** The most removals remembered (the latest): an entry removed longer ago than that could come back from a phone
 *  that hasn't been opened since. */
export const PX_GONE = 50;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const BAD = new Set(['__proto__', 'constructor', 'prototype']);
const pxId = (v: unknown): string | null =>
  typeof v === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(v) && !BAD.has(v) ? v : null;
/** Text as given, without control characters, cut to `n` and trimmed. */
// biome-ignore lint/suspicious/noControlCharactersInRegex: removing control characters is the point of this line
const CONTROL = /[\u0000-\u001f\u007f]/g;
const text = (v: unknown, n: number): string =>
  typeof v === 'string' ? v.replace(CONTROL, ' ').slice(0, n).trim() : '';
/** A whole number inside [lo, hi], or `d` when there is none. */
const whole = (v: unknown, [lo, hi]: readonly [number, number], d: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : d;

function cleanOften(v: unknown): PxOften {
  if (v === 'gym') return 'gym';
  if (isObj(v) && typeof v.week === 'number') return { week: whole(v.week, PX_RANGE.week, 3) };
  if (isObj(v) && typeof v.day === 'number') return { day: whole(v.day, PX_RANGE.day, 1) };
  return { day: 1 };
}
/** One entry as kept, or null when it has no id or name. Numbers come back inside the ranges; fields its kind doesn't
 *  use go. */
export function cleanItem(v: unknown): PhysioItem | null {
  if (!isObj(v)) return null;
  const id = pxId(v.id),
    n = text(v.n, PX_NAME);
  if (!id || !n) return null;
  const u: PxUnit = v.u === 'sec' || v.u === 'both' ? v.u : 'reps';
  const out: PhysioItem = { id, n, sets: whole(v.sets, PX_RANGE.sets, 3), u, often: { day: 1 } };
  const lib = pxId(v.lib);
  if (lib) out.lib = lib;
  if (u !== 'sec') out.reps = whole(v.reps, PX_RANGE.reps, 10);
  if (u !== 'reps') out.hold = whole(v.hold, PX_RANGE.hold, 30);
  if (v.side === true) out.side = true;
  out.often = cleanOften(v.often);
  const kit = text(v.kit, PX_KIT),
    note = text(v.note, PX_NOTE);
  if (kit) out.kit = kit;
  if (note) out.note = note;
  const at = when(v.at);
  if (at) out.at = at;
  return out;
}
/** A time in ms, or 0 when there is none. */
const when = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= 8.64e15 ? Math.round(v) : 0;
/** The removals as kept: a time for each id, the latest PX_GONE. None for none. */
function cleanGone(v: unknown): Record<string, number> | undefined {
  if (!isObj(v)) return undefined;
  const all: [string, number][] = [];
  for (const k of Object.keys(v)) {
    const id = pxId(k),
      at = when(v[k]);
    if (id && at) all.push([id, at]);
  }
  return keepGone(all);
}
/** The latest PX_GONE removals, or none. */
function keepGone(all: [string, number][]): Record<string, number> | undefined {
  if (!all.length) return undefined;
  const out: Record<string, number> = {};
  for (const [id, at] of [...all].sort((a, b) => b[1] - a[1]).slice(0, PX_GONE)) out[id] = at;
  return out;
}
/** The store as kept: none for none; another version (a newer app's) as it is, never cut down. */
export function cleanPhysio(v: unknown): PhysioStore | undefined {
  if (!isObj(v)) return undefined;
  if (typeof v.v === 'number' && v.v !== 1) return v as unknown as PhysioStore;
  const seen = new Set<string>(),
    items: PhysioItem[] = [];
  for (const x of Array.isArray(v.items) ? v.items : []) {
    const it = cleanItem(x);
    if (!it || seen.has(it.id)) continue;
    seen.add(it.id);
    items.push(it);
    if (items.length >= PX_MAX) break;
  }
  const gone = cleanGone(v.gone),
    fp = typeof v.seen === 'string' && /^[a-z0-9]{1,16}$/.test(v.seen) ? v.seen : undefined;
  return { v: 1, items, ...(gone ? { gone } : {}), ...(fp ? { seen: fp } : {}) };
}
/** Two phones' lists as one (review, 21 Dec): every entry on either is kept (this phone's first, in its order, then the
 *  other's new ones); of an entry on both, the one changed last; an entry removed on either stays removed unless it was
 *  changed after (Undo brings one back as changed then), and both phones' removals are kept, the latest for each. */
export function mergePhysio(mine: PhysioStore, theirs: PhysioStore): PhysioStore {
  const gone = new Map<string, number>();
  for (const g of [mine.gone, theirs.gone])
    for (const [id, at] of Object.entries(g ?? {})) gone.set(id, Math.max(at, gone.get(id) ?? 0));
  const byId = new Map<string, PhysioItem>();
  for (const x of mine.items) byId.set(x.id, x);
  for (const x of theirs.items) {
    const m = byId.get(x.id);
    if (!m || (x.at ?? 0) > (m.at ?? 0)) byId.set(x.id, x);
  }
  const items: PhysioItem[] = [];
  for (const x of byId.values()) {
    const g = gone.get(x.id);
    if (g !== undefined && g >= (x.at ?? 0)) continue;
    gone.delete(x.id);
    if (items.length < PX_MAX) items.push(JSON.parse(JSON.stringify(x)) as PhysioItem);
  }
  const kept = keepGone([...gone]),
    seen = mine.seen ?? theirs.seen;
  return { v: 1, items, ...(kept ? { gone: kept } : {}), ...(seen ? { seen } : {}) };
}
/** The entries of a plan (none for none, or for another version this app can't read). */
export function physioOf(c: { physio?: unknown }): PhysioItem[] {
  const s = c.physio;
  return isObj(s) && s.v === 1 && Array.isArray(s.items) ? (s.items as PhysioItem[]) : [];
}
/** A day's ticks as kept: a count of goes, 1 to 12, by entry id. None for none. */
export function cleanPhysioTicks(v: unknown): PhysioTicks | undefined {
  if (!isObj(v)) return undefined;
  const out: PhysioTicks = {};
  for (const k of Object.keys(v).slice(0, PX_MAX * 3)) {
    const id = pxId(k),
      x = v[k];
    if (!id || typeof x !== 'number' || !Number.isFinite(x)) continue;
    const n = Math.min(PX_RANGE.day[1], Math.round(x));
    if (n >= 1) out[id] = n;
  }
  return Object.keys(out).length ? out : undefined;
}
/** How many goes a day has a tick: times a day gives that many; days a week and gym sessions one. */
export const goesOf = (x: PhysioItem): number => (typeof x.often === 'object' && 'day' in x.often ? x.often.day : 1);
/** The entry is done with gym sessions: it shows in workouts, not with ticks on the list. */
export const withGym = (x: PhysioItem): boolean => x.often === 'gym';
/** It has a hold to time. */
export const timed = (x: PhysioItem): boolean => x.u !== 'reps';

const timesADay = (n: number): string => (n === 1 ? 'once a day' : n === 2 ? 'twice a day' : `${n} times a day`);
const daysAWeek = (n: number): string => (n >= 7 ? 'every day' : `${n} ${n === 1 ? 'day' : 'days'} a week`);
/** How often, in words: "twice a day", "3 days a week", "with gym sessions". */
export function oftenWords(o: PxOften): string {
  if (o === 'gym') return 'with gym sessions';
  return 'day' in o ? timesADay(o.day) : daysAWeek(o.week);
}
const secs = (n: number): string => `${n} ${n === 1 ? 'second' : 'seconds'}`;
/** The whole instruction in one sentence, read back before saving: "Single-leg stand: 3 × 30 seconds each side,
 *  twice a day." */
export function readBack(x: PhysioItem): string {
  const each = x.side ? ' each side' : '',
    dose =
      x.u === 'sec'
        ? `${x.sets} × ${secs(x.hold ?? 0)}${each}`
        : x.u === 'both'
          ? `${x.sets} × ${x.reps ?? 0}${each} with a ${x.hold ?? 0}-second hold`
          : `${x.sets} × ${x.reps ?? 0}${each}`;
  return `${x.n}: ${dose}, ${oftenWords(x.often)}.`;
}
/** The dose alone, short: "3 × 30 s each side", "3 × 10 · 5 s hold". */
export function doseLine(x: PhysioItem): string {
  const each = x.side ? ' each side' : '';
  if (x.u === 'sec') return `${x.sets} × ${x.hold ?? 0} s${each}`;
  if (x.u === 'both') return `${x.sets} × ${x.reps ?? 0}${each} · ${x.hold ?? 0} s hold`;
  return `${x.sets} × ${x.reps ?? 0}${each}`;
}
/** The list row's line: "3 × 30 s each side · twice a day". */
export const rowLine = (x: PhysioItem): string => `${doseLine(x)} · ${oftenWords(x.often)}`;

/* ----- the timer for a hold (mockup 3) ----- */
/** The get-ready count before each hold. */
export const READY = 3;
/** One set (on one side): its hold, and for reps with a hold, how many reps are each held. */
export interface HoldStep {
  set: number;
  side?: 'left' | 'right';
  reps?: number;
  secs: number;
}
/** Where the timer is: the step, the rep in it, getting ready or holding (or the end), the seconds left, paused, and
 *  how many holds have ended (each gives a cue, when the player's switches are on). */
export interface HoldState {
  i: number;
  r: number;
  phase: 'ready' | 'hold' | 'end';
  left: number;
  paused: boolean;
  cued: number;
}
/** Each set in turn, left then right for an entry done on each side. */
export function holdSteps(x: PhysioItem): HoldStep[] {
  const secs = x.hold ?? 0,
    out: HoldStep[] = [];
  for (let set = 1; set <= x.sets; set++)
    for (const side of x.side ? (['left', 'right'] as const) : [undefined]) {
      const st: HoldStep = { set, secs };
      if (side) st.side = side;
      if (x.u === 'both') st.reps = x.reps ?? 1;
      out.push(st);
    }
  return out;
}
export const holdStart = (): HoldState => ({ i: 0, r: 0, phase: 'ready', left: READY, paused: false, cued: 0 });
/** `n` seconds on (one by default; more when the phone was slow to say so). Paused or at the end, nothing moves. */
export function stepHold(s: HoldState, steps: readonly HoldStep[], n = 1): HoldState {
  let x = s;
  for (let k = 0; k < n; k++) x = stepOne(x, steps);
  return x;
}
/** The page has gone out of view (the phone locked, say): paused, so "Carry on" is there on return. */
export const holdAway = (s: HoldState): HoldState => (s.paused || s.phase === 'end' ? s : { ...s, paused: true });
function stepOne(s: HoldState, steps: readonly HoldStep[]): HoldState {
  if (s.paused || s.phase === 'end') return s;
  if (s.left > 1) return { ...s, left: s.left - 1 };
  const st = steps[s.i];
  if (!st) return { ...s, phase: 'end', left: 0 };
  if (s.phase === 'ready') return { ...s, phase: 'hold', left: st.secs };
  const cued = s.cued + 1;
  if (st.reps && s.r + 1 < st.reps) return { ...s, r: s.r + 1, phase: 'ready', left: READY, cued };
  if (s.i + 1 < steps.length) return { ...s, i: s.i + 1, r: 0, phase: 'ready', left: READY, cued };
  return { ...s, phase: 'end', left: 0, cued };
}
