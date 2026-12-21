// Phase L4, the exercise plan's own small store (cfg.exercise): the gym split chosen (a prebuilt one or "Your own"),
// "Your own" split itself, and the cardio plan. Phase I's dated history keeps it as a dated part of the plan
// (history.ts), so each change applies from the day it is made and past days keep the plan they had. Versioned: a newer
// version is kept exactly as it is and never saved over, as the goals and the coach's store are. Cleaned here for
// validate.ts (which the Worker shares), so nothing in this file reads the store.
import { type Cadence, DEFAULT_CADENCE, easierSets, isCadence, blockWeek } from './cadence.ts';
import { addD, dow } from './dates.ts';
import { type CardioPlan, cleanCardio } from './cardio.ts';
import { lineUpOn } from './goalplan.ts';
import { cleanOwn, type OwnSplit } from './ownsplit.ts';
import { cleanKit, type Equip, type HomeKit, type Level, type Place } from './library.ts';
import { type Aim, type AimSport, type SplitKey, SPLIT_KEYS, storedSport, V2_SPLITS } from './splits.ts';

export interface SplitChoice {
  /** A prebuilt split, or "own" for the person's own (kept in `own`). */
  id: SplitKey | 'own';
  aim: Aim;
  /** "Help with a sport": which sport, with the sport aim only; left out for Running (splits.ts storedSport). */
  sport?: Exclude<AimSport, 'run'>;
  level: Level;
  place: Place;
  /** The kit wanted at the gym (a mix when left out). */
  equip?: Equip;
  /** What there was at home when it was built (home-kit plan): [] is Nothing. Left out at home: built before the kit
   *  was asked (dumbbells and a bench, owner's answer 9). */
  kit?: HomeKit[];
  /** The weekdays the sessions usually fall on (0 Sunday to 6 Saturday), in the order the sessions come round. */
  weekdays: number[];
  /** The Monday the build-and-easier cycle counts from. */
  from: string;
  /** Build weeks before each easier week (4 + 1 by default, the agreed rule). */
  cadence: Cadence;
}
export interface ExercisePlan {
  /** 1, or 2 when the split is one added later (V2_SPLITS): an older app then keeps it read-only. */
  v: 1 | 2;
  split?: SplitChoice;
  own?: OwnSplit;
  cardio?: CardioPlan;
}
/** A stored plan of a version this code can't read: kept exactly as it is. */
export type Unknown = { v: unknown } & Record<string, unknown>;
/** The most a stored plan of another version may be before it is dropped rather than carried on every save. */
const MAX_UNKNOWN = 60_000;

/** A real "YYYY-MM-DD" date (not 29 February in a common year). */
const isDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && addD(s, 0) === s;
const isMonday = (s: string): boolean => dow(s) === 1;
/** The split chosen, made safe (also the split a goal plan switched from: goalplan.ts). */
export function cleanChoice(raw: unknown): SplitChoice | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>,
    id = r.id === 'own' || (SPLIT_KEYS as readonly unknown[]).includes(r.id) ? (r.id as SplitKey | 'own') : null;
  if (!id || !isDate(r.from) || !isMonday(r.from)) return undefined;
  const weekdays = Array.isArray(r.weekdays)
    ? [
        ...new Set(
          r.weekdays.filter((d): d is number => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 6),
        ),
      ]
    : [];
  return {
    id,
    aim: r.aim === 'strength' || r.aim === 'muscle' || r.aim === 'run' ? r.aim : 'general',
    ...(storedSport(r.aim, r.sport) ? { sport: storedSport(r.aim, r.sport) } : {}),
    level: r.level === 'new' || r.level === 'back' || r.level === 'experienced' ? r.level : 'some',
    place: r.place === 'home' ? 'home' : 'gym',
    ...(r.equip === 'free' || r.equip === 'machine' ? { equip: r.equip } : {}),
    ...(r.place === 'home' && cleanKit(r.kit) ? { kit: cleanKit(r.kit) as HomeKit[] } : {}),
    weekdays,
    from: r.from,
    cadence: isCadence(r.cadence) ? r.cadence : DEFAULT_CADENCE,
  };
}
/** The store from anywhere, made safe, part by part (a bad part is dropped). Another version comes back untouched,
 *  never downgraded, up to a size no plan of this app's would reach; null (no plan) and junk give undefined. */
export function cleanExercise(raw: unknown): ExercisePlan | Unknown | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const v = (raw as { v?: unknown }).v;
  // Only a whole number above 2 is a newer version (L4 r1 #2); "1", 0, 1.5 and the like are junk.
  if (v !== 1 && v !== 2)
    return typeof v === 'number' && Number.isInteger(v) && v > 2 && JSON.stringify(raw).length <= MAX_UNKNOWN
      ? (raw as Unknown)
      : undefined;
  const r = raw as Record<string, unknown>,
    out: ExercisePlan = { v: 1 };
  const split = cleanChoice(r.split),
    own = cleanOwn(r.own),
    cardio = cleanCardio(r.cardio);
  if (split) out.split = split;
  if (own) out.own = own;
  if (cardio) out.cardio = cardio;
  out.v = planVersion(out);
  return out;
}
/** The version a plan is saved as: 2 when its split is one an older app doesn't know, else 1 (Fable's review). Extra
 *  glute work (once a reason for 2) was removed on 18 Dec: a stored flag is dropped on reading. */
export const planVersion = (p: Pick<ExercisePlan, 'split' | 'own'>): 1 | 2 =>
  (p.split && p.split.id !== 'own' && V2_SPLITS.includes(p.split.id)) ||
  // "Your own" built from one of them: an older app would turn its base into Full body 3 (review r1 #2).
  (p.own && V2_SPLITS.includes(p.own.base))
    ? 2
    : 1;
/** The parts of the plan, each kept and dated on its own (history.ts). */
export const EXERCISE_PARTS = ['split', 'own', 'cardio'] as const;
export type ExercisePart = (typeof EXERCISE_PARTS)[number];
/** One part from anywhere, made safe; undefined for junk. */
export function cleanPart(p: ExercisePart, raw: unknown): unknown {
  return p === 'split' ? cleanChoice(raw) : p === 'own' ? cleanOwn(raw) : cleanCardio(raw);
}
/** A part as the history keeps it: "Your own" without what the library gives back (names, weight steps, seconds,
 *  an empty weight), so a long run of edits stays small. cleanPart() fills them in again. */
export function packPart(p: ExercisePart, v: unknown): unknown {
  if (p !== 'own' || !v || typeof v !== 'object') return v;
  const o = v as OwnSplit;
  return {
    ...o,
    days: o.days.map((d) => ({
      ...d,
      items: d.items.map(({ n: _n, step: _s, u: _u, w, ...rest }) => (w == null ? rest : { ...rest, w })),
    })),
  };
}
/**
 * "Your own" as it was before an edit, compactly (r1 #4): the base, place and day order, and only the days that were
 * different (packed). Put back over the split as it is after the edit (applyOwnDelta), it gives the split before.
 */
export interface OwnDelta {
  delta: 1;
  base: string;
  place: string;
  order: string[];
  days: Record<string, unknown>;
}
const packDay = (d: OwnSplit['days'][number]): unknown => (packPart('own', { days: [d] }) as OwnSplit).days[0];
export function ownDelta(old: OwnSplit, cur: OwnSplit): OwnDelta {
  const now = new Map(cur.days.map((d) => [d.key, JSON.stringify(packDay(d))])),
    days: Record<string, unknown> = {};
  for (const d of old.days) {
    const p = packDay(d);
    if (now.get(d.key) !== JSON.stringify(p)) days[d.key] = p;
  }
  return { delta: 1, base: old.base, place: old.place, order: old.days.map((d) => d.key), days };
}
export const isOwnDelta = (v: unknown): v is OwnDelta =>
  !!v && typeof v === 'object' && (v as { delta?: unknown }).delta === 1;
/** The split before an edit, from the split after it and the edit's delta. Undefined when it can't be rebuilt. */
export function applyOwnDelta(cur: unknown, d: OwnDelta): OwnSplit | undefined {
  const now = isOwnDelta(cur) ? undefined : cleanOwn(cur);
  return cleanOwn({
    base: d.base,
    place: d.place,
    days: d.order.map((k) => d.days[k] ?? now?.days.find((x) => x.key === k)).filter(Boolean),
  });
}
/** A stored delta, made safe: known keys in order, each day cleaned as "Your own" cleans it. */
export function cleanOwnDelta(raw: unknown): OwnDelta | undefined {
  if (!isOwnDelta(raw)) return undefined;
  const r = raw as unknown as Record<string, unknown>,
    order = Array.isArray(r.order)
      ? [...new Set(r.order.filter((k): k is string => typeof k === 'string' && /^own[1-9]\d{0,3}$/.test(k)))].slice(
          0,
          6,
        )
      : [];
  if (!order.length) return undefined;
  const src = r.days && typeof r.days === 'object' && !Array.isArray(r.days) ? (r.days as Record<string, unknown>) : {},
    days: Record<string, unknown> = {};
  for (const k of order) {
    const day = src[k];
    if (!day || typeof day !== 'object') continue;
    const c = cleanOwn({ base: r.base, place: r.place, days: [{ ...(day as object), key: k }] })?.days[0];
    if (c) days[k] = packDay(c);
  }
  const head = cleanOwn({ base: r.base, place: r.place, days: [{ key: 'own1', name: 'x', items: [] }] });
  return { delta: 1, base: head?.base ?? 'fb3', place: head?.place ?? 'gym', order, days };
}
export const isPlan = (x: ExercisePlan | Unknown | undefined | null): x is ExercisePlan =>
  !!x && (x.v === 1 || x.v === 2);
/**
 * The exercise plan from whatever a plan stores: `plan` is null when there is none yet or it is another version, and
 * `readOnly` says it is another version (never save over it).
 */
export function loadExercise(raw: unknown): { plan: ExercisePlan | null; readOnly: boolean } {
  const c = cleanExercise(raw);
  return isPlan(c) ? { plan: c, readOnly: false } : { plan: null, readOnly: !!c };
}

/** Whether the gym split makes a day's week an easier one (4 + 1 by default, the agreed rule). No split chosen: never. */
export function easierGymWeek(plan: ExercisePlan | null | undefined, d: string): boolean {
  const s = plan?.split;
  if (!s) return false;
  // Race plans 6a, D1: lined up with a goal plan, the gym's easier weeks are the plan's, up to race week.
  const lined = lineUpOn(plan?.cardio?.goal, d);
  return lined ?? blockWeek(s.from, d, s.cadence).easier;
}
/** An exercise's sets on a day: fewer in the split's easier week, the load kept. */
export const setsOn = (sets: number, easier: boolean): number => (easier ? easierSets(sets) : sets);
