// What Phase J keeps for each person, in the plan (cfg.rewards), so it syncs and is cleaned like the rest of it:
//   weeks   the Logbook's banked good weeks (their Mondays). Once banked a week stays counted, so the total never
//           drops, even if a tick is taken off later.
//   advent  this December's opened Advent doors, tied to their year so last December's never show as opened.
//   kept    things earned for good: the Advent stamps ("advent-2026-robin") and the festive accent ("festive"). They
//           outlast the year's doors, so a stamp from last December is still in the Logbook after the next one starts.
// These helpers live here, not in the app, because validate.ts (which the Worker shares) cleans cfg.rewards with them.
// logbook.ts and seasons.ts hand the week and door helpers on to the app under their old names.
import { addD, today as todayNow, wkStart } from './dates.ts';

/* ---------- good weeks ---------- */

/** Weeks before this are never real (the app did not exist), so a saved list holding them is damaged. */
const FIRST_WEEK = '2020-01-01';
/** A generous cap: 30 years of weeks. */
const MAX_WEEKS = 1600;
/** What is saved for the good-weeks total: versioned, so a later shape can be told apart. */
/** A good week: its score (the average of each weekly target's share done) at or above this (the owner, 14 Dec). */
export const GOOD_WEEK = 0.75;

export interface SavedWeeks {
  v: 1;
  weeks: string[];
}
const isDate = (x: unknown): x is string => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) && addD(x, 0) === x;
/** Saved weeks made safe: real dates only, each moved to its Monday, from 2020 to the end of next year (later ones
 *  come from a wrong clock or damage), once each, oldest first. `today` is the app's today. */
export function cleanWeeks(raw: unknown, today: string): string[] {
  if (!Array.isArray(raw)) return [];
  const last = `${Number(today.slice(0, 4)) + 1}-12-31`,
    out = new Set<string>();
  for (const x of raw.slice(0, MAX_WEEKS * 2))
    if (isDate(x) && wkStart(x) >= FIRST_WEEK && wkStart(x) <= last) out.add(wkStart(x));
  return [...out].sort().slice(-MAX_WEEKS);
}
/** The saved good weeks, from whatever was stored: the current shape, the bare list kept before it, or nothing (junk
 *  and missing give []). Null for a newer version this code cannot read: don't save over it. */
export function loadWeeks(raw: unknown, today: string): string[] | null {
  if (Array.isArray(raw)) return cleanWeeks(raw, today);
  if (!raw || typeof raw !== 'object') return [];
  const v = (raw as { v?: unknown }).v;
  if (v === 1) return cleanWeeks((raw as { weeks?: unknown }).weeks, today);
  return typeof v === 'number' && v > 1 ? null : [];
}
/** What to store after working out good weeks: `saveWeeks(goodWeeks(src, saved).weeks, today)`. */
export const saveWeeks = (weeks: readonly string[], today: string): SavedWeeks => ({
  v: 1,
  weeks: cleanWeeks(weeks, today),
});

/* ---------- Advent doors ---------- */

export const DOORS = 25;
/** What is saved for the calendar: versioned, and tied to its year so last December's doors never show as opened. */
export interface SavedDoors {
  v: 1;
  year: number;
  doors: number[];
}
/** Saved doors made safe: whole numbers 1 to 25, once each, in order. Anything else is dropped. */
export function cleanDoors(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const ok = raw.slice(0, 100).filter((n): n is number => Number.isInteger(n) && n >= 1 && n <= DOORS);
  return [...new Set(ok)].sort((a, b) => a - b);
}
/** This December's opened doors, from whatever was stored: another year's, an unversioned list from before the
 *  versioned shape, junk or nothing all give []. Null for a newer version this code cannot read: don't save over it. */
export function loadDoors(raw: unknown, year: number): number[] | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const o = raw as { v?: unknown; year?: unknown; doors?: unknown };
  if (o.v === 1) return o.year === year ? cleanDoors(o.doors) : [];
  return typeof o.v === 'number' && o.v > 1 ? null : [];
}
/** What to store after opening a door: `saveDoors(year, openDoor(when, doors, n))`. */
export const saveDoors = (year: number, doors: readonly number[]): SavedDoors => ({
  v: 1,
  year,
  doors: cleanDoors(doors),
});

/* ---------- cfg.rewards ---------- */

/** A newer shape of one part, written by a later version of the app: kept as it is, never rewritten here. */
export interface Newer {
  v: number;
}
export interface Rewards {
  weeks?: SavedWeeks | Newer;
  advent?: SavedDoors | Newer;
  kept?: string[];
}
/** Kept ids: short lower-case words and dashes ("festive", "advent-2026-robin"). */
const KEPT_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
const MAX_KEPT = 400;
/** A newer version's part is kept only up to this size: anything bigger can't be one this app would have written. */
const MAX_NEWER_BYTES = 16_384;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const newer = (v: unknown): Newer | undefined =>
  isObj(v) && typeof v.v === 'number' && v.v > 1 && JSON.stringify(v).length <= MAX_NEWER_BYTES
    ? (v as unknown as Newer)
    : undefined;
const isV1 = <T>(v: T | Newer | undefined): v is T => !!v && (v as Newer).v === 1;

export function cleanKept(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out = new Set<string>();
  for (const x of raw.slice(0, MAX_KEPT * 2)) if (typeof x === 'string' && KEPT_ID.test(x)) out.add(x);
  return [...out].sort().slice(0, MAX_KEPT);
}
/** cfg.rewards made safe, or undefined when nothing in it is worth keeping. A newer version of a part is kept untouched;
 *  a December outside 2020 to next year is dropped. `today` bounds the weeks and the year (the app's or the server's). */
export function cleanRewards(raw: unknown, today = todayNow()): Rewards | undefined {
  if (!isObj(raw)) return undefined;
  const out: Rewards = {};
  const w = newer(raw.weeks);
  if (w) out.weeks = w;
  else {
    const weeks = loadWeeks(raw.weeks, today);
    if (weeks?.length) out.weeks = saveWeeks(weeks, today);
  }
  const a = newer(raw.advent);
  if (a) out.advent = a;
  else if (isObj(raw.advent) && raw.advent.v === 1) {
    const y = raw.advent.year;
    if (typeof y === 'number' && Number.isInteger(y) && y >= 2020 && y <= Number(today.slice(0, 4)) + 1)
      out.advent = saveDoors(y, cleanDoors(raw.advent.doors));
  }
  const kept = cleanKept(raw.kept);
  if (kept.length) out.kept = kept;
  return Object.keys(out).length ? out : undefined;
}

/** A part's version: 1 for this app's shape, a newer app's number, or 0 when there is none. */
const versionOf = (p: { v: number } | undefined): number => p?.v ?? 0;
/** Of two parts, the one to keep when they can't be combined: the higher version, and between two of the same newer
 *  version (which this app can't read), the same one whichever device asks (the larger as text), so the order of a
 *  merge never matters. */
function keepOne<T extends { v: number }>(a: T | undefined, b: T | undefined): T | undefined {
  const va = versionOf(a),
    vb = versionOf(b);
  if (va !== vb) return va > vb ? a : b;
  return JSON.stringify(a) >= JSON.stringify(b) ? a : b;
}
/**
 * Two devices' rewards combined (merge.ts): every banked week, every door opened this December on either and every
 * kept id survives. Different Decembers: the later one's doors. For each part, the side with the higher version wins
 * whole (J-int r1b #3): a newer app's part is never replaced by this app's older shape, on whichever device, so the
 * result is the same in either order. Both sides are cleaned first, so anything stored badly is safe here too.
 */
export function mergeRewards(mine: unknown, theirs: unknown): Rewards {
  const m = cleanRewards(mine) ?? {},
    t = cleanRewards(theirs) ?? {},
    out: Rewards = {};
  const mw = m.weeks,
    tw = t.weeks;
  const weeks =
    isV1<SavedWeeks>(mw) && isV1<SavedWeeks>(tw)
      ? { v: 1 as const, weeks: [...new Set([...mw.weeks, ...tw.weeks])].sort() }
      : keepOne(mw, tw);
  if (weeks) out.weeks = weeks;
  const ma = m.advent,
    ta = t.advent;
  const advent =
    isV1<SavedDoors>(ma) && isV1<SavedDoors>(ta)
      ? ma.year === ta.year
        ? saveDoors(ma.year, [...ma.doors, ...ta.doors])
        : ma.year > ta.year
          ? ma
          : ta
      : keepOne(ma, ta);
  if (advent) out.advent = advent;
  const kept = cleanKept([...(m.kept ?? []), ...(t.kept ?? [])]);
  if (kept.length) out.kept = kept;
  return out;
}
