// Phase L3, the Planner: fitting the week's gym, cardio, classes and study around work, waking and bedtime. The owner's
// rules (10 Dec): plan = intention, log = what happened; nothing is moved by itself (no auto-rescheduling), so the
// Planner only points out a clash and offers a free time, which the person takes for that day only (Day.at). Meals
// have no clock time: a session is kept clear of a meal only where the person gave its time (fine comb 31 Dec, M4:
// breakfast at a waking time of their own), never a meal time assumed for them.
//
// The maths is pure (frames and spans in minutes from the day's midnight; bedtime after midnight counts on past 24:00).
// The readers below it take the day's plan from the store, through the dated readers, so days gone by read as they
// were.
import { addD, iso, pad } from '../../shared/model/dates.ts';
import { areaOn } from './areas.ts';
import { type Planned, sessionName } from '../../shared/model/cardio.ts';
import type { Block, Day, Extra } from '../../shared/model/types.ts';
import { cleanTime } from '../../shared/model/validate.ts';
import { blocksFor, planOn, withOwnSleep, workFitOn } from './dated.ts';
import { clearOfWork } from '../../shared/model/shiftfit.ts';
import { readDay } from './docs.ts';
import { cardioPlannedOn } from './exercise.ts';
import { givenMealTimes, type MainMeal, type MealWindow } from './mealtimes.ts';
import {
  fromBlocks,
  type OneOff,
  patternName,
  readWork,
  type Shift,
  type WorkMode,
  workOn,
} from '../../shared/model/work.ts';

/* ----- spans in minutes ----- */
export interface Span {
  s: number;
  e: number;
}
export const toMin = (t: string): number => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
/** Minutes as "HH:MM" (past midnight wraps round). */
export const toTime = (m: number): string => {
  const x = ((Math.round(m) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(x / 60))}:${pad(x % 60)}`;
};
/** A start and end as a span; an end at or before the start runs past midnight; no end: `len` minutes. */
export function spanOf(s: string, e: string, len = 30): Span {
  const a = toMin(s),
    b = cleanTime(e) ? toMin(e) : a + len;
  return { s: a, e: b > a ? b : b + 1440 };
}
const overlaps = (a: Span, b: Span): boolean => a.s < b.e && b.s < a.e;

/** What a day's plan is fitted around: waking and bedtime as the person gave them (bedtime past midnight counts on;
 *  null when the day has none: nothing is checked against a time assumed for them, 31 Dec), work (with the tail of
 *  last night's shift), and the meal times the person gave (M4: breakfast at their own waking time, or none). */
export interface Frame {
  wake: number | null;
  bed: number | null;
  work: Span[];
  meals: Partial<Record<MainMeal, MealWindow>>;
  /** The wind-down before bed, in minutes (from WIND_FROM; a day before it has none, and keeps the old rule). */
  wind?: number;
}
/** Why a planned time doesn't fit. */
export type Clash = 'work' | 'sleep' | 'winddown' | 'meal' | 'overlap';
export const CLASH_TEXT: Record<Clash, string> = {
  work: 'Clashes with work',
  sleep: 'Outside your day',
  winddown: 'In wind-down',
  meal: 'Too close to a meal',
  overlap: 'Clashes with something else',
};
/** How long after a meal a hard session should wait (the owner's example: not the gym straight after lunch). */
export const HARD_GAP = 60;
/** The wind-down (ranked list 3, 17 Dec; the sleep research's 60 minutes, NHS: relax for at least an hour before bed):
 *  the Planner proposes nothing in it, and something planned there says so, with a free time to move to. */
export const WIND_DOWN = 60;
/** A session the Planner places for you ends this long before bed, where the day allows (the sleep research). */
export const PLACED_HARD_GAP = 120;
/** The first day with a wind-down. Days before keep the old rule (a hard session ends an hour before bed, anything else
 *  may run up to it), so no week gone by reads differently. */
export const WIND_FROM = '2026-12-18';
/** Steps the Planner looks for a free time in. */
const STEP = 15;

/** How long a meal takes, as the Planner counts it. */
const MEAL_MINS = 30;
/**
 * Whether a session would start too soon after a meal whose time the person gave (M4: only those the frame holds). The
 * meal is taken as eaten at the start of its window (breakfast at waking), and a hard session waits until an hour after
 * it, anything else until it is eaten. A session starting at or before the meal is fine: the meal comes after it.
 */
function mealClash(x: Span, f: Frame, hard: boolean): boolean {
  const wait = MEAL_MINS + (hard ? HARD_GAP : 0);
  return Object.values(f.meals).some((w) => {
    const at = toMin(w.s);
    return x.s > at && x.s < at + wait;
  });
}
/**
 * The first reason a span doesn't fit the day: work, before waking or after bedtime, a meal (exercise only), or
 * something else already planned. Null when it fits.
 */
export function clashOf(
  x: Span,
  f: Frame,
  others: readonly Span[],
  o: { exercise: boolean; hard: boolean },
): Clash | null {
  if (f.work.some((w) => overlaps(x, w))) return 'work';
  // Only a waking or bedtime the person gave (31 Dec): a day without them isn't checked.
  const early = f.wake != null && x.s < f.wake;
  if (f.wind) {
    if (early || (f.bed != null && x.e > f.bed)) return 'sleep';
    // Nothing in the wind-down. A hard session you place later than 2 hours before bed gets no note (the research).
    if (f.bed != null && x.e > f.bed - f.wind) return 'winddown';
  } else if (early || (f.bed != null && x.e > f.bed - (o.hard ? HARD_GAP : 0))) return 'sleep';
  // Before WIND_FROM: a hard session ends at least an hour before bedtime, anything else may run up to it.
  if (o.exercise && mealClash(x, f, o.hard)) return 'meal';
  if (others.some((y) => overlaps(x, y))) return 'overlap';
  return null;
}
/** The free time of `len` minutes nearest to `near` (earlier on a tie) that clashes with nothing, or null. */
export function freeSlot(
  len: number,
  f: Frame,
  others: readonly Span[],
  o: { exercise: boolean; hard: boolean; near: number; from?: number },
): Span | null {
  // A hard session the Planner places ends 2 hours before bed where the day allows (from WIND_FROM). Without a bedtime
  // given, it offers times up to OFFER_TO (only an offer: nothing is checked against it).
  return (
    (f.wind && o.hard && f.bed != null ? slotBy(len, f, others, o, f.bed - PLACED_HARD_GAP) : null) ??
    slotBy(len, f, others, o, f.bed ?? OFFER_TO)
  );
}
function slotBy(
  len: number,
  f: Frame,
  others: readonly Span[],
  o: { exercise: boolean; hard: boolean; near: number; from?: number },
  end: number,
): Span | null {
  let best: Span | null = null;
  // From waking (OFFER_FROM without one given), on the quarter hour; or from `from` (today: now) when that is later.
  const from = f.wake ?? OFFER_FROM,
    first = o.from != null && o.from > from ? o.from : Math.ceil(from / STEP) * STEP;
  for (let s = first; s + len <= end; s += STEP) {
    const x = { s, e: s + len };
    if (clashOf(x, f, others, o)) continue;
    if (!best || Math.abs(s - o.near) < Math.abs(best.s - o.near)) best = x;
  }
  return best;
}

/* ----- a day, from the store ----- */
const isWake = (b: Block): boolean => !b.e && /^wake/i.test(b.label.trim()) && !!cleanTime(b.s);
const isBed = (b: Block): boolean => !b.e && /bed/i.test(b.label) && !!cleanTime(b.s);
/** Where the Planner looks for a free time to offer on a day with no waking or bedtime given: 07:00 to 23:00. Only an
 *  offer, which the person takes or not; no planned time is checked against these (31 Dec). */
const OFFER_FROM = 7 * 60,
  OFFER_TO = 23 * 60;
const isWork = (b: Block): boolean => b.kind === 'note' && !!b.e && b.label.trim() === 'Work';
/** The frame of a day, from its plan (the dated readers): its waking and bedtime markers, its work (and last night's
 *  shift running past midnight) and the meal times the person gave. With Your day off, as inbed.ts reads it, the waking
 *  and bedtime it hides (and breakfast, eaten at waking) frame nothing. */
export function frameOf(d: string): Frame {
  // M6: a wake or bed note left off a night-shift day still frames it, as the week has it.
  const base = withOwnSleep(d, blocksFor(d).base),
    day = areaOn('planner'),
    wake = day ? base.find(isWake)?.s : undefined,
    bedAt = day ? base.find(isBed)?.s : undefined,
    w = wake ? toMin(wake) : null;
  let bed = bedAt ? toMin(bedAt) : null;
  // A bedtime at or before waking (before noon with no waking given) is after midnight.
  if (bed != null && bed <= (w ?? 12 * 60)) bed += 1440;
  const work = base.filter(isWork).map((b) => spanOf(b.s, b.e)),
    // Last night's shift, if it ran past midnight, takes the start of this day.
    tail = blocksFor(addD(d, -1))
      .base.filter(isWork)
      .map((b) => spanOf(b.s, b.e))
      .filter((x) => x.e > 1440)
      .map((x) => ({ s: 0, e: x.e - 1440 }));
  return {
    wake: w,
    bed,
    work: [...work, ...tail],
    // Breakfast is eaten at waking (M4): none from a waking time Your day hides.
    meals: day ? givenMealTimes(base) : {},
    ...(d >= WIND_FROM ? { wind: WIND_DOWN } : {}),
  };
}

/** Something the Planner places on a day: a gym or study block, something added to the day, or a cardio session. */
export interface Placed {
  /** Unique within the day: "b<id>" (a weekly block), "x<id>" (added to the day), "c<id>" (a cardio session). */
  key: string;
  /** The key of a one-day time change (Day.at): the block's id, or "cardio-<id>". Extras have none (their own times
   *  change instead). */
  at: string | null;
  label: string;
  kind: 'gym' | 'study' | 'cardio';
  /** When it is planned ("HH:MM"); '' for any time that day (point 7, 30 Dec: none is made up). */
  s: string;
  e: string;
  /** How long it takes, in minutes (a time added for the day ends this long after it starts). */
  mins: number;
  hard: boolean;
  done: boolean;
  clash: Clash | null;
  /** A free time that fits, when it clashes. */
  fix: { s: string; e: string } | null;
  /** The cardio session itself. */
  cardio?: Planned;
}
/** A cardio session's length in minutes: its own, else from its distance (6 minutes a km), else 30. */
export function cardioMins(p: Pick<Planned, 'mins' | 'km'>): number {
  if (p.mins && p.mins > 0) return p.mins;
  if (p.km && p.km > 0) return Math.max(15, Math.round((p.km * 6) / 5) * 5);
  return 30;
}
/** The key a cardio session's one-day time has in Day.at. */
export const cardioAt = (id: string): string => `cardio-${id}`;
const doneGym = (rec: Day): boolean => !!rec.gym?.done || rec.gym?.choice === 'none';
const exerciseKinds = new Set(['gym', 'cardio']);

/**
 * What a day has planned that needs a time, each with its time and, where it doesn't fit, why and a free time that
 * does. Gym and study blocks keep their own times, and a cardio session its own (or the Cardio start time); with
 * none, it is any time that day (point 7, 30 Dec: no time is made up for it, so none is reminded), and a gym or study
 * block with none is listed too, so a time can be added for the day. Items with a time are
 * checked in time order, each against the ones before.
 */
export function placeDay(d: string): Placed[] {
  const rec = readDay(d);
  if (rec.off) return [];
  const f = frameOf(d),
    b = blocksFor(d),
    out: Placed[] = [];
  const block = (x: Block): Placed => ({
    key: `b${x.id}`,
    at: x.id,
    label: x.label,
    kind: x.kind === 'gym' ? 'gym' : 'study',
    s: x.s,
    e: x.e,
    mins: x.m || (x.s && x.e ? spanOf(x.s, x.e).e - spanOf(x.s, x.e).s : 60),
    hard: x.kind === 'gym',
    done: x.kind === 'gym' ? doneGym(rec) : !!rec.t?.[x.id],
    clash: null,
    fix: null,
  });
  const extra = (x: Extra): Placed => ({
    key: `x${x.id}`,
    at: null,
    label: x.label,
    kind: x.kind === 'gym' ? 'gym' : 'study',
    s: x.s,
    e: x.e,
    mins: x.mins || spanOf(x.s, x.e, 60).e - spanOf(x.s, x.e, 60).s,
    hard: x.kind === 'gym',
    done: x.kind === 'gym' ? doneGym(rec) : !!x.done,
    clash: null,
    fix: null,
  });
  for (const x of b.base) if ((x.kind === 'gym' || x.kind === 'study') && !b.skip[x.id]) out.push(block(x));
  for (const x of b.extra) if ((x.kind === 'gym' || x.kind === 'study') && x.s) out.push(extra(x));
  // Each cardio session at its own time (a time for the day, its own, or the Cardio start time), or none.
  // Clear of work (set-up audit W5): a session's own time in a shift moves to the nearest free time that day, or with
  // no room it is any time that day. A time the person set for the day stays.
  const fit = workFitOn(d),
    taken = out.filter((p) => p.s).map((p) => spanOf(p.s, p.e, 60));
  for (const s of cardioPlannedOn(d)) {
    const len = cardioMins(s),
      own = rec.at?.[cardioAt(s.id)],
      planned = cleanTime(s.at) ? { s: s.at as string, e: toTime(toMin(s.at as string) + len) } : { s: '', e: '' },
      f = !own && fit && planned.s ? clearOfWork(planned.s, len, fit.busy, fit.day, taken) : null,
      at = own ?? (f?.k === 'moved' ? { s: f.s, e: f.e } : f?.k === 'off' ? { s: '', e: '' } : planned);
    if (at.s) taken.push(spanOf(at.s, at.e, 60));
    out.push({
      key: `c${s.id}`,
      at: cardioAt(s.id),
      label: sessionName(s),
      kind: 'cardio',
      s: at.s,
      // A set session given no length shows its start alone (walkthrough W11: no end it wasn't given, "19:00–19:30");
      // its length still keeps others clear of it. Knowingly (review nit): with no length given, the clash check below
      // and `taken` use the default span cardioMins gives it, so nothing is planned on top of it either.
      e: s.fixed && !/^(s|g)/.test(s.id) && s.id !== 'race' && !s.mins && !s.km && !own ? '' : at.e,
      mins: len,
      hard: s.hard,
      done: !!rec.cardio?.some((l) => l.id === s.id),
      clash: null,
      fix: null,
      cardio: s,
    });
  }
  // Any time that day first, then in time order.
  out.sort((p, q) => p.s.localeCompare(q.s));
  const timed = out.filter((p) => p.s);
  // Each checked against the ones before it (so of two that overlap, the later is the one to move).
  timed.forEach((p, i) => {
    const x = spanOf(p.s, p.e, 60),
      before = timed.slice(0, i).map((q) => spanOf(q.s, q.e, 60)),
      o = { exercise: exerciseKinds.has(p.kind), hard: p.hard };
    p.clash = clashOf(x, f, before, o);
    if (p.clash && !p.done) {
      const all = timed.filter((q) => q !== p).map((q) => spanOf(q.s, q.e, 60)),
        slot = freeSlot(x.e - x.s, f, all, { ...o, near: x.s });
      p.fix = slot ? { s: toTime(slot.s), e: toTime(slot.e) } : null;
    }
  });
  return out;
}
/** A free time on day `d` for something planned any time that day (Plan week's "Add a time"): the one nearest after
 *  the day's work (half an hour to get there), or mid-morning on a day without it; today, only from now on (to the
 *  next 5 minutes). Only offered: nothing is saved until it is picked. Null when the day has no room. */
export function freeTimeFor(d: string, p: Placed, nowMs: number = Date.now()): { s: string; e: string } | null {
  const now = new Date(nowMs),
    from = d === iso(now) ? Math.ceil((now.getHours() * 60 + now.getMinutes()) / 5) * 5 : undefined,
    f = frameOf(d),
    others = placeDay(d)
      .filter((q) => q.key !== p.key && q.s)
      .map((q) => spanOf(q.s, q.e, 60)),
    ends = f.work.filter((w) => w.s > 0 && w.e <= 1440).map((w) => w.e),
    near = ends.length ? Math.max(...ends) + 30 : 9 * 60,
    slot = freeSlot(p.mins, f, others, {
      exercise: exerciseKinds.has(p.kind),
      hard: p.hard,
      near,
      ...(from != null ? { from } : {}),
    });
  return slot ? { s: toTime(slot.s), e: toTime(slot.e) } : null;
}
/** The start and end being picked: the end follows the start (as long after as it takes, `mins`) until it is changed
 *  by hand (`own`), so moving the start never leaves an end before it. */
export function endFollows(
  t: { s: string; e: string; own: boolean },
  ch: { s?: string; e?: string },
  mins: number,
): { s: string; e: string; own: boolean } {
  if (ch.e != null) return { ...t, e: ch.e, own: true };
  const s = ch.s ?? t.s;
  return { s, e: !t.own && s ? toTime(toMin(s) + mins) : t.e, own: t.own };
}
/** A day's work as that day's plan has it: the shift (null: not working), a one-off change, the pattern's usual
 *  shift, the rota shift's name (G2), and the pattern (`blocks`: not stored yet, the weekly plan's own "Work" blocks,
 *  the same each week; stored hours always have one). */
export function workDay(d: string): {
  shift: Shift | null;
  once: OneOff | null;
  usual: Shift | null;
  name: string | null;
  /** The pattern's shift's name, one-off changes aside (the day sheet's Usual hours). */
  usualName: string | null;
  mode: WorkMode | 'blocks' | undefined;
  stored: boolean;
} {
  const c = planOn(d),
    w = readWork(c.settings.work);
  if (w) return { ...workOn(w, d), usualName: patternName(w, d), mode: w.mode, stored: true };
  const x = workOn(fromBlocks(c.schedule), d);
  return { ...x, usualName: null, mode: 'blocks', stored: false };
}
