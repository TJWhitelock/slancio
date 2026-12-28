// Saved recipes and Logged before (batch H, 28 Dec 2026: the Recipes page as the list). A part of the plan (`recipes`),
// so both go with the account to every phone, as the rest of the plan does:
//  * saved: one list, no folders, the latest first: each recipe's code, its meal (so the Saved chip sends only the
//    meal's codes) and when it was saved. Taken off again by the same button; when, kept in `gone`, so a merge with
//    another device never brings back one taken off after it was saved there;
//  * logged: each recipe logged with Log it, its meal and the day it was last logged, the latest first. No counts or
//    tallies: only the last day.
// Codes only, never a recipe's name or anything about its content. Recent (the recipes opened lately) stays on the
// phone (lib/recipes.ts): it also orders the search, and is never synced.
import type { Meal } from '../recipes/types.ts';
import { MEALS } from '../recipes/types.ts';

export interface SavedMark {
  c: string;
  m: Meal;
  /** When it was saved (ms). */
  at: number;
}
export interface LoggedMark {
  c: string;
  m: Meal;
  /** The day it was last logged (YYYY-MM-DD). */
  d: string;
}
export interface RecipeMarks {
  v: 1;
  saved: SavedMark[];
  /** Taken off Saved: code → when (ms), the latest GONE_MAX. */
  gone?: Record<string, number>;
  logged: LoggedMark[];
}
/** The most saved recipes kept (and that the Saved chip sends: the Worker's CODES_MAX). */
export const SAVED_MAX = 200;
/** The most recipes Logged before keeps. */
export const LOGGED_MAX = 200;
/** The most taken-off codes kept for merging. */
export const GONE_MAX = 200;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
/** A recipe code as the import writes them (16 characters or fewer: letters, digits, - and _). */
export const isRecipeCode = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{1,16}$/.test(v);
const isMeal = (v: unknown): v is Meal => MEALS.includes(v as Meal);
const isAt = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

export const emptyMarks = (): RecipeMarks => ({ v: 1, saved: [], logged: [] });

/** The latest GONE_MAX taken-off codes. */
function trimGone(g: Record<string, number>): Record<string, number> | undefined {
  const list = Object.entries(g)
    .sort((a, b) => b[1] - a[1])
    .slice(0, GONE_MAX);
  return list.length ? Object.fromEntries(list) : undefined;
}
/** Saved latest first, each code once (its latest), within SAVED_MAX; Logged before likewise by day. */
function tidy(saved: SavedMark[], logged: LoggedMark[], gone: Record<string, number> | undefined): RecipeMarks {
  const s = new Map<string, SavedMark>();
  for (const x of saved) {
    const had = s.get(x.c);
    if (!had || x.at > had.at) s.set(x.c, x);
  }
  const l = new Map<string, LoggedMark>();
  for (const x of logged) {
    const had = l.get(x.c);
    if (!had || x.d > had.d) l.set(x.c, x);
  }
  const g = gone ? trimGone(gone) : undefined;
  const out: RecipeMarks = {
    v: 1,
    saved: [...s.values()].sort((a, b) => b.at - a.at).slice(0, SAVED_MAX),
    logged: [...l.values()].sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0)).slice(0, LOGGED_MAX),
  };
  if (g) out.gone = g;
  return out;
}

/** The part as stored: anything it can't read is dropped. Another version is kept as it is (never downgraded);
 *  nothing there: undefined. */
export function cleanMarks(v: unknown): RecipeMarks | undefined {
  if (!isObj(v)) return undefined;
  if (typeof v.v === 'number' && v.v !== 1) return v as unknown as RecipeMarks;
  const saved: SavedMark[] = [];
  for (const x of Array.isArray(v.saved) ? v.saved.slice(0, SAVED_MAX * 2) : [])
    if (isObj(x) && isRecipeCode(x.c) && isMeal(x.m) && isAt(x.at)) saved.push({ c: x.c, m: x.m, at: x.at });
  const logged: LoggedMark[] = [];
  for (const x of Array.isArray(v.logged) ? v.logged.slice(0, LOGGED_MAX * 2) : [])
    if (isObj(x) && isRecipeCode(x.c) && isMeal(x.m) && isDay(x.d)) logged.push({ c: x.c, m: x.m, d: x.d });
  const gone: Record<string, number> = {};
  if (isObj(v.gone))
    for (const [c, at] of Object.entries(v.gone).slice(0, GONE_MAX * 2)) if (isRecipeCode(c) && isAt(at)) gone[c] = at;
  return tidy(saved, logged, gone);
}

/** Whether a recipe is saved. */
export const isSavedIn = (m: RecipeMarks | undefined, code: string): boolean => !!m?.saved.some((x) => x.c === code);
/** Saved, or taken off Saved, at `at`. */
export function withSaved(m: RecipeMarks | undefined, code: string, meal: Meal, on: boolean, at: number): RecipeMarks {
  const base = m && m.v === 1 ? m : emptyMarks(),
    rest = base.saved.filter((x) => x.c !== code),
    gone = { ...(base.gone ?? {}) };
  if (on) delete gone[code];
  else gone[code] = at;
  return tidy(on ? [{ c: code, m: meal, at }, ...rest] : rest, base.logged, gone);
}
/** The meal's saved codes, the latest first. */
export const savedOf = (m: RecipeMarks | undefined, meal: Meal): string[] =>
  (m?.saved ?? []).filter((x) => x.m === meal).map((x) => x.c);

/** Logged with Log it on day `d`: first in Logged before, with that day. */
export function withLogged(m: RecipeMarks | undefined, code: string, meal: Meal, d: string): RecipeMarks {
  const base = m && m.v === 1 ? m : emptyMarks();
  return tidy(base.saved, [{ c: code, m: meal, d }, ...base.logged.filter((x) => x.c !== code)], base.gone);
}
/** Log it undone: the recipe's entry as it was before (`was`: none, or the earlier day). */
export function withLoggedBack(m: RecipeMarks | undefined, code: string, was: LoggedMark | null): RecipeMarks {
  const base = m && m.v === 1 ? m : emptyMarks();
  return tidy(base.saved, [...base.logged.filter((x) => x.c !== code), ...(was ? [was] : [])], base.gone);
}
/** The meal's Logged before, the latest first. */
export const loggedOf = (m: RecipeMarks | undefined, meal: Meal): LoggedMark[] =>
  (m?.logged ?? []).filter((x) => x.m === meal);

/** Two phones' marks as one: every recipe saved on either, unless taken off on either after it was saved; each logged
 *  recipe with its latest day. */
export function mergeMarks(mine: RecipeMarks, theirs: RecipeMarks): RecipeMarks {
  const gone: Record<string, number> = { ...(theirs.gone ?? {}) };
  for (const [c, at] of Object.entries(mine.gone ?? {})) gone[c] = Math.max(at, gone[c] ?? 0);
  const saved = [...mine.saved, ...theirs.saved].filter((x) => !(gone[x.c] !== undefined && (gone[x.c] ?? 0) >= x.at));
  return tidy(saved, [...mine.logged, ...theirs.logged], gone);
}
