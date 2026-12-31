// Phase L3: work hours (the owner's decision, 9 Dec 22:31). Work is not fixed: the times vary by day and by week, and
// which days are worked can change from week to week. Three patterns:
// - "same": the same each week, with its own start and end on each weekday (or the day off);
// - "rota": a repeating rota, either a cycle of 2 to 4 weeks (each week its own days and times) or N days on and N days
//   off, from a start date;
// - "weekly": changes every week, set during Plan week; a week not set yet is pre-filled from the last week that was.
// Plus one-off changes for a single day: an extra or different shift, leave, or a day off.
//
// Stored as settings.work (validated here, Worker too), a DATED setting (history.ts DATED_SETTINGS): a change applies
// from today and days gone by keep the hours they had, so the past never changes. Absent (or null in a change's
// "before") means not stored yet: the plan's own "Work" blocks are its work, as before Phase L3. The first save stores
// the hours and takes the weekly "Work" blocks out of the plan from today (app/lib/changes/work.ts), so there is one
// place for work from then on. Work is a marker on the day, never ticked, so no figure counts it: it is only where the
// Planner fits the rest around.
//
// Days and weeks are counted by calendar date (dates.ts, noon-based), never by milliseconds, so a rota keeps its
// place across the clock changes in March and October.
import { addD, diffD, dow, wkStart } from './dates.ts';
import type { Block } from './types.ts';

/** One shift: start and end ("HH:MM"). An end at or before the start runs past midnight. */
export interface Shift {
  s: string;
  e: string;
}
/** A week of work: each weekday's shift or null for a day off, by weekday number (0 is Sunday, as Date counts). */
export type WorkWeek = (Shift | null)[];
/** A one-off day: a shift ('shift': an extra shift on a day off, or different hours), leave, or a day off. */
export type OneOff = { k: 'shift'; s: string; e: string } | { k: 'leave' } | { k: 'off' };
/** A named shift on a rota (G2, Tom, 30 Dec): "Night" 19:00–07:00. An end at or before the start runs past midnight,
 *  and the shift belongs to the day it starts. */
export interface ShiftType extends Shift {
  name: string;
}
/** A repeating rota from a start date: a cycle of 2 to 4 weeks (from the Monday of the start's week), or N days on and
 *  N days off (from the start day itself) with 1 to 4 named shifts, and each day on's shift by its place in `types`
 *  (G2: "2 days, 2 nights, 4 off" is types Day and Night, days [0, 0, 1, 1]). While the work editor is still being
 *  answered, a start, a count or a time not given yet is '' or 0, and a day on not given its shift yet is -1
 *  (blankOnOff); cleanRota never keeps one. */
export type Rota =
  | { kind: 'cycle'; from: string; weeks: WorkWeek[] }
  | { kind: 'onoff'; from: string; on: number; off: number; types: ShiftType[]; days: number[] };
export type OnOff = Extract<Rota, { kind: 'onoff' }>;
export type WorkMode = 'same' | 'rota' | 'weekly';
export interface WorkHours {
  v: 1;
  /** Not answered yet (G2: the Pattern starts unanswered): only while the editor is being answered; stored hours always
   *  have one. */
  mode?: WorkMode;
  /** "same": the week. "weekly": the week used until one has been set. Kept whatever the mode, so switching back
   *  brings it back. */
  week: WorkWeek;
  rota?: Rota;
  /** "weekly": each week set, by its Monday. */
  weeks?: Record<string, WorkWeek>;
  /** One-off days, by date. */
  once?: Record<string, OneOff>;
}

/** Limits: kept small, as the whole value is copied into the plan's history at each change. */
export const MAX_ONCE = 120,
  MAX_WEEKS = 60,
  MIN_CYCLE = 2,
  MAX_CYCLE = 4,
  MAX_RUN = 14,
  /** G2: shifts on a rota of days on and off, and the longest name. */
  MAX_TYPES = 4,
  MAX_NAME = 20;
/** The label work blocks have (in the weekly plan before Phase L3, and on the day now). */
export const WORK_LABEL = 'Work';
/** The id of the day's work block, worked out from the hours (not stored in the weekly plan). */
export const WORK_ID = 'workday';
/** The id of a one-off day's "On leave" marker. */
export const LEAVE_ID = 'leaveday';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const time = (v: unknown): string => (typeof v === 'string' && TIME.test(v) ? v : '');
/** A real calendar date ("2026-02-30" is not one). */
const date = (v: unknown): string => (typeof v === 'string' && DATE.test(v) && addD(v, 0) === v ? v : '');
const int = (v: unknown, lo: number, hi: number): number | null =>
  typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi ? v : null;

/** A shift not answered yet (H6, 30 Dec: nothing assumed): no start, no end. */
export const blankShift = (): Shift => ({ s: '', e: '' });
/** Days on and off as the work editor starts them (H6, G2): no first day, no days on or off and no shifts. */
export const blankOnOff = (): OnOff => ({ kind: 'onoff', from: '', on: 0, off: 0, types: [], days: [] });
/** A new rota of a kind, nothing assumed (H6, 30 Dec): no first day, and no number of weeks or days on and off. */
export function newRota(kind: Rota['kind']): Rota {
  return kind === 'cycle' ? { kind: 'cycle', from: '', weeks: [] } : blankOnOff();
}

/** A shift with a start and an end that differ, or null. */
export function cleanShift(v: unknown): Shift | null {
  if (!isObj(v)) return null;
  const s = time(v.s),
    e = time(v.e);
  return s && e && s !== e ? { s, e } : null;
}
/** Seven days, each a shift or null. */
export function cleanWeek(v: unknown): WorkWeek {
  const a = Array.isArray(v) ? v : [];
  return Array.from({ length: 7 }, (_, i) => cleanShift(a[i]));
}
const cleanOnce = (v: unknown): OneOff | null => {
  if (!isObj(v)) return null;
  if (v.k === 'leave' || v.k === 'off') return { k: v.k };
  const sh = v.k === 'shift' ? cleanShift(v) : null;
  return sh ? { k: 'shift', ...sh } : null;
};
function cleanRota(v: unknown): Rota | null {
  if (!isObj(v)) return null;
  const from = date(v.from);
  if (!from) return null;
  if (v.kind === 'cycle') {
    const weeks = (Array.isArray(v.weeks) ? v.weeks.slice(0, MAX_CYCLE) : []).map(cleanWeek);
    return weeks.length >= MIN_CYCLE ? { kind: 'cycle', from: wkStart(from), weeks } : null;
  }
  if (v.kind === 'onoff') {
    const on = int(v.on, 1, MAX_RUN),
      off = int(v.off, 1, MAX_RUN),
      raw = Array.isArray(v.types) && v.types.length <= MAX_TYPES ? v.types : [],
      types = raw.map(cleanType).filter((t): t is ShiftType => !!t),
      names = new Set(types.map((t) => t.name.toLowerCase())),
      days = Array.isArray(v.days) ? v.days.map((i) => int(i, 0, types.length - 1)) : [];
    if (!on || !off || types.length !== raw.length || names.size !== types.length) return null;
    if (days.length !== on || days.some((i) => i === null)) return null;
    return { kind: 'onoff', from, on, off, types, days: days as number[] };
  }
  return null;
}
/** A shift on a rota: a name of 1 to 20 letters (trimmed) and a start and end that differ. */
function cleanType(v: unknown): ShiftType | null {
  const sh = cleanShift(v),
    name = isObj(v) && typeof v.name === 'string' ? v.name.trim() : '';
  return sh && name && name.length <= MAX_NAME ? { name, ...sh } : null;
}
/** Keeps the entries of a record by date with a clean key and value, the latest `max` of them. */
function byDate<T>(
  v: unknown,
  max: number,
  clean: (x: unknown) => T | null,
  key: (k: string) => string = date,
): Record<string, T> | null {
  if (!isObj(v)) return null;
  const out: [string, T][] = [];
  for (const k of Object.keys(v).slice(0, max * 4)) {
    const d = key(k),
      x = d && d === k ? clean(v[k]) : null;
    if (x) out.push([d, x]);
  }
  out.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const kept = out.slice(-max);
  return kept.length ? Object.fromEntries(kept) : null;
}

/**
 * Work hours as stored, cleaned (the app, the Worker, the history and backups all pass through here). Null for
 * none (not stored yet) or junk. Another (later) version is kept as it is (`other`): this version can't read it, and
 * must never save over it, so it reads as no hours and isn't offered for editing.
 */
export function cleanWork(v: unknown): WorkHours | null {
  if (!isObj(v)) return null;
  if (typeof v.v === 'number' && Number.isInteger(v.v) && v.v > 1) {
    try {
      return JSON.stringify(v).length <= 20_000 ? (JSON.parse(JSON.stringify(v)) as WorkHours) : null;
    } catch {
      return null;
    }
  }
  if (v.v !== 1) return null;
  // G2: no pattern (not answered), or a rota pattern without a whole rota, is no hours: never the week left from
  // another pattern.
  if (v.mode !== 'same' && v.mode !== 'rota' && v.mode !== 'weekly') return null;
  const mode: WorkMode = v.mode,
    rota = cleanRota(v.rota);
  if (mode === 'rota' && !rota) return null;
  const out: WorkHours = { v: 1, mode, week: cleanWeek(v.week) },
    weeks = byDate(
      v.weeks,
      MAX_WEEKS,
      (x) => cleanWeek(x),
      (k) => (date(k) && wkStart(k) === k ? k : ''),
    ),
    once = byDate(v.once, MAX_ONCE, cleanOnce);
  if (rota) out.rota = rota;
  if (weeks) out.weeks = weeks;
  if (once) out.once = once;
  return out;
}
/** Hours this version can read (v 1), or null. */
export const readWork = (v: unknown): WorkHours | null => (isObj(v) && v.v === 1 ? (v as unknown as WorkHours) : null);

/* ----- what a day's work is ----- */
/** Which week of a cycle a date falls in (0-based), counted by Mondays from the start's week, before it too. */
export function cycleWeek(r: { from: string; weeks: readonly unknown[] }, d: string): number {
  const n = r.weeks.length,
    i = Math.floor(diffD(wkStart(d), wkStart(r.from)) / 7);
  return ((i % n) + n) % n;
}
/** A date's place in an N-on N-off rota's cycle (0 is the first day on), counted from its start day, before it too. */
export function onPos(r: { from: string; on: number; off: number }, d: string): number {
  const n = r.on + r.off,
    i = diffD(d, r.from);
  return ((i % n) + n) % n;
}
/** Whether a date is a working day of an N-on N-off rota. */
export const onDay = (r: { from: string; on: number; off: number }, d: string): boolean => onPos(r, d) < r.on;
/** The named shift of an N-on N-off rota on a date, or null on a day off. */
function onShift(r: OnOff, d: string): ShiftType | null {
  const i = onPos(r, d);
  return i < r.on ? (r.types[r.days[i] ?? -1] ?? null) : null;
}
/** A rota's shift on a date. */
export function rotaShift(r: Rota, d: string): Shift | null {
  if (r.kind === 'onoff') {
    const t = onShift(r, d);
    return t ? { s: t.s, e: t.e } : null;
  }
  return r.weeks[cycleWeek(r, d)]?.[dow(d)] ?? null;
}
/** A "weekly" week as planned: its own when set, else the last week set before it (pre-filled from last week), else
 *  the week the hours started with. */
export function weekFor(w: WorkHours, ws: string): { week: WorkWeek; set: boolean; from: string | null } {
  const own = w.weeks?.[ws];
  if (own) return { week: own, set: true, from: ws };
  const before = Object.keys(w.weeks ?? {})
    .filter((k) => k < ws)
    .sort()
    .at(-1);
  return before
    ? { week: w.weeks?.[before] ?? w.week, set: false, from: before }
    : { week: w.week, set: false, from: null };
}
/** The pattern's shift on a date, before any one-off change. */
export function patternShift(w: WorkHours, d: string): Shift | null {
  if (w.mode === 'rota' && w.rota) return rotaShift(w.rota, d);
  if (w.mode === 'weekly') return weekFor(w, wkStart(d)).week[dow(d)] ?? null;
  return w.week[dow(d)] ?? null;
}
/** The rota shift's name on a date by the pattern (G2), one-off changes aside: null for any other pattern. */
export const patternName = (w: WorkHours, d: string): string | null =>
  w.mode === 'rota' && w.rota?.kind === 'onoff' ? (onShift(w.rota, d)?.name ?? null) : null;
/** A date's work: the shift (null: not working), the one-off change if there is one, the pattern's shift, and (G2) the
 *  rota shift's name, on a day with no one-off change. */
export function workOn(
  w: WorkHours,
  d: string,
): { shift: Shift | null; once: OneOff | null; usual: Shift | null; name: string | null } {
  const usual = patternShift(w, d),
    once = w.once?.[d] ?? null;
  if (once) return { shift: once.k === 'shift' ? { s: once.s, e: once.e } : null, once, usual, name: null };
  return { shift: usual, once: null, usual, name: patternName(w, d) };
}
/** A shift's minutes, past midnight included. */
export function shiftMins(sh: Shift): number {
  const t = (x: string): number => Number(x.slice(0, 2)) * 60 + Number(x.slice(3, 5));
  const m = t(sh.e) - t(sh.s);
  return m > 0 ? m : m + 1440;
}
const minOf = (t: string): number => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
/** The plan's own "Wake up" and "Go to bed" notes (as set-up writes them). */
export const isWakeNote = (b: Pick<Block, 'e' | 'label' | 'kind'>): boolean =>
  b.kind === 'note' && !b.e && b.label === 'Wake up';
export const isBedNote = (b: Pick<Block, 'e' | 'label' | 'kind'>): boolean =>
  b.kind === 'note' && !b.e && b.label === 'Go to bed';
/**
 * M6 (owner, 30 Dec): a day's "Wake up" and "Go to bed" left off where work covers them, so a night shift never shows
 * bedtime mid-shift, or waking the next morning while still at work. Work is the day's own shift (past midnight too)
 * and the day before's where it runs past midnight. Waking counts as covered when work runs up to it (waking as a
 * shift ends, but not as one starts); bedtime when work runs on from it (going to bed as a shift starts, but not as one
 * ends). A bedtime at or before waking (before noon on a day with no waking) is after midnight, that night. Nothing
 * else on the day changes.
 */
export function sleepOffShift<T extends Pick<Block, 's' | 'e' | 'label' | 'kind'>>(
  list: readonly T[],
  today: Shift | null,
  before: Shift | null,
): T[] {
  const spans: [number, number][] = [];
  if (today) spans.push([minOf(today.s), minOf(today.s) + shiftMins(today)]);
  if (before) {
    const end = minOf(before.s) + shiftMins(before);
    if (end > 1440) spans.push([minOf(before.s) - 1440, end - 1440]);
  }
  if (!spans.length) return [...list];
  const up = list.find((b) => isWakeNote(b) && time(b.s)),
    w = up ? minOf(up.s) : null;
  return list.filter((b) => {
    if (!time(b.s)) return true;
    if (isWakeNote(b)) {
      const t = minOf(b.s);
      return !spans.some(([s, e]) => s < t && t <= e);
    }
    if (isBedNote(b)) {
      const t = minOf(b.s) + ((w !== null ? minOf(b.s) <= w : minOf(b.s) < 720) ? 1440 : 0);
      return !spans.some(([s, e]) => s <= t && t < e);
    }
    return true;
  });
}
/** The day's work as blocks on the timeline: a "Work" marker from start to end, or "On leave" on a day of leave. */
export function workBlocks(w: WorkHours, d: string): Block[] {
  const x = workOn(w, d);
  if (x.shift) return [{ id: WORK_ID, s: x.shift.s, e: x.shift.e, label: WORK_LABEL, kind: 'note' }];
  if (x.once?.k === 'leave') return [{ id: LEAVE_ID, s: '', e: '', label: 'On leave', kind: 'note' }];
  return [];
}
/** A block that is the weekly plan's own work (before Phase L3): "Work", a note with an end. */
export const isWorkBlock = (b: Block): boolean => b.kind === 'note' && !!b.e && b.label.trim() === WORK_LABEL;

/* ----- changes (pure: each returns new hours) ----- */
/** Hours from the weekly plan's own "Work" blocks: the same each week. With none, the Pattern is not answered (G2). */
export function fromBlocks(schedule: Record<number, readonly Block[]>): WorkHours {
  const week: WorkWeek = Array.from({ length: 7 }, (_, d) => {
    const b = (schedule[d] ?? []).find(isWorkBlock);
    return b ? cleanShift(b) : null;
  });
  return week.some(Boolean) ? { v: 1, mode: 'same', week } : { v: 1, week };
}
/** No work: the same each week, every day off (Your week's "Do you work set hours?" answered No). */
export const noWork = (): WorkHours => ({ v: 1, mode: 'same', week: Array(7).fill(null) });

/* ----- G2: the rota editor's steps (pure: each returns a new rota) ----- */
/** With one shift, every day on is that shift (the only answer); with none, no day on has one. */
const fill = (r: OnOff): OnOff =>
  r.types.length === 1
    ? { ...r, days: r.days.map(() => 0) }
    : r.types.length
      ? r
      : { ...r, days: r.days.map(() => -1) };
/** Days on changed: the shifts already chosen stay, new days have none yet, fewer drops the days at the end. */
export const withOn = (r: OnOff, on: number): OnOff =>
  fill({ ...r, on, days: Array.from({ length: on }, (_, i) => r.days[i] ?? -1) });
/** A shift added. With one shift every day on is it; the second asks each day again (it was never chosen). */
export function withType(r: OnOff, t: ShiftType): OnOff {
  const types = [...r.types, { ...t }];
  return fill({ ...r, types, days: types.length === 2 ? r.days.map(() => -1) : [...r.days] });
}
/** A shift taken away: the days that had it have none, and the others keep theirs. */
export const withoutType = (r: OnOff, i: number): OnOff =>
  fill({
    ...r,
    types: r.types.filter((_, j) => j !== i),
    days: r.days.map((x) => (x === i ? -1 : x > i ? x - 1 : x)),
  });
/** One day on's shift (by its place in `types`). */
export const setDay = (r: OnOff, i: number, t: number): OnOff => ({
  ...r,
  days: r.days.map((x, j) => (j === i ? t : x)),
});
/** One day's one-off change (null: back to the usual). */
export function withOnce(w: WorkHours, d: string, o: OneOff | null): WorkHours {
  const once = { ...(w.once ?? {}) };
  if (o) once[d] = structuredClone(o);
  else delete once[d];
  const out: WorkHours = { ...structuredClone(w) };
  if (Object.keys(once).length) out.once = once;
  else delete out.once;
  return out;
}
/** A "weekly" week's hours (by its Monday). */
export function withWeek(w: WorkHours, ws: string, week: WorkWeek): WorkHours {
  return { ...structuredClone(w), weeks: { ...(w.weeks ?? {}), [ws]: cleanWeek(week) } };
}
/**
 * Hours with what no longer matters dropped (one-off days and weeks long gone; days gone by keep theirs, as the plan's
 * history holds the hours as they were), and the newest kept within the limits. The last week set always stays, as the
 * pre-fill for the weeks after it, and so does the latest week set before the weeks kept, which fills in the unset
 * weeks from there on (this week included).
 */
export function tidyWork(w: WorkHours, today: string): WorkHours {
  const out: WorkHours = structuredClone(w),
    keepFrom = addD(wkStart(today), -28);
  if (out.once) {
    const kept = Object.entries(out.once)
      .filter(([d]) => d >= keepFrom)
      .sort()
      .slice(-MAX_ONCE);
    if (kept.length) out.once = Object.fromEntries(kept);
    else delete out.once;
  }
  if (out.weeks) {
    const ks = Object.keys(out.weeks).sort(),
      last = ks.at(-1),
      fills = ks.filter((k) => k < keepFrom).at(-1),
      kept = ks.filter((k) => k >= keepFrom || k === last || k === fills).slice(-MAX_WEEKS);
    out.weeks = Object.fromEntries(kept.map((k) => [k, out.weeks?.[k] as WorkWeek]));
  }
  return out;
}
/** A week with a working day whose hours aren't both given (cleaning would quietly make it a day off). */
const halfWeek = (week: WorkWeek): boolean => week.some((x) => !!x && !cleanShift(x));
const HALF = 'Give each working day a start and an end.';
/** Problems with hours about to be saved, in plain words (null: fine). Check the hours as given, before cleaning. */
export function workProblem(w: WorkHours): string | null {
  if (!w.mode) return 'Choose your work pattern.';
  if (w.mode === 'rota') {
    const r = w.rota;
    if (!r) return 'Choose how your rota repeats.';
    if (r.kind === 'onoff') return onOffProblem(r);
    // H6: no start and no number of weeks until they are chosen.
    if (!r.weeks.length)
      return date(r.from)
        ? 'Choose how many weeks your rota has.'
        : 'Choose the day your rota starts and how many weeks it has.';
    if (!date(r.from)) return 'Choose the day your rota starts.';
    if (r.weeks.length < MIN_CYCLE || r.weeks.length > MAX_CYCLE) return 'A rota repeats every 2, 3 or 4 weeks.';
    if (r.weeks.some(halfWeek)) return HALF;
    return null;
  }
  return halfWeek(w.week) ? HALF : null;
}

/** G2: what is still to answer or wrong on a rota of days on and off, in the order the page asks it. */
function onOffProblem(r: OnOff): string | null {
  // H6: everything still to answer.
  const missing = [
    !date(r.from) && 'first day on',
    !r.on && 'days on',
    !r.off && 'days off',
    !r.types.length && 'shifts',
  ].filter((x): x is string => !!x);
  if (missing.length)
    return `Choose your ${missing.length > 1 ? `${missing.slice(0, -1).join(', ')} and ${missing.at(-1)}` : missing[0]}.`;
  if (!(r.on >= 1 && r.on <= MAX_RUN && r.off >= 1 && r.off <= MAX_RUN))
    return `Days on and days off are each 1 to ${MAX_RUN}.`;
  if (r.types.some((t) => !(time(t.s) && time(t.e)))) return 'Give each shift a start and an end.';
  if (r.types.some((t) => t.s === t.e)) return 'A shift can’t start and end at the same time.';
  const names = r.types.map((t) => t.name.trim().toLowerCase());
  if (names.some((n) => !n || n.length > MAX_NAME) || new Set(names).size !== names.length)
    return 'Give each shift its own name.';
  if (r.days.length !== r.on || r.days.some((i) => !r.types[i])) return 'Choose a shift for each day on.';
  // A shift running into the next day's (the days on follow on; after the last comes at least a day off).
  for (let i = 0; i + 1 < r.on; i++) {
    const a = r.types[r.days[i] ?? -1] as ShiftType,
      b = r.types[r.days[i + 1] ?? -1] as ShiftType;
    if (minOf(a.s) + shiftMins(a) > 1440 + minOf(b.s))
      return `Your ${a.name.trim()} shift runs into the next day’s ${b.name.trim()} shift.`;
  }
  return null;
}
