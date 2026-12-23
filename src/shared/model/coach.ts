// Phase K, trainer suggestions. Pure functions over the logged sets (Day.gym.sets) and the plan, each returning zero
// or more cards: progression, stall, lighter week and swap an exercise. Nothing is ever applied by
// working out the cards: a card's accept() is a separate call that returns the new plan and coach store with an undo.
// A dismissed card stays away for its exercise until something changes (a new session, a new stall, the week it is
// overdue). The words are kind and in UK English, with no referral line (owner's rule, 19 Dec: running batch 3's
// rewrite). They never diagnose. General guidance for healthy adults, not personal advice.
import { addD, diffD, earlier, later, wkStart } from './dates.ts';
import { blockWeek, type Cadence, DEFAULT_CADENCE } from './cadence.ts';
import { allowedAt, EXERCISES, HOME_ORDER, type HomeKit, LADDERS, ladderOf, type Level } from './library.ts';
import type { Cfg, Day, Exercise, Settings } from './types.ts';
import { effective, legacyLighterWeeks, lighterDue, trainingPhase, type Goals } from './goals.ts';
import { alternatives, avoids, numWord, type Aim } from './trainer.ts';

/** Reads a stored day. The app's readDay fits. */
export type DayOf = (d: string) => Day | undefined;

/* ---------- the store ---------- */
/**
 * The coach's own small store. `dismissed`: card id → the signature it had when dismissed. `next`: weights accepted
 * for an exercise's next session (from a progression or a stall), with the day accepted. `lighter`: Mondays of weeks
 * accepted as lighter. `at`: when each lighter week ('lighter:<Monday>') or exercise's weight ('next:<id>') last
 * changed by an Accept or an Undo (stamp()), kept after an Undo took it away, so a merge with another device's older
 * copy never brings back what was undone (K-int r2 #5). Versioned; junk is tolerated.
 */
export interface CoachStore {
  v: 1;
  dismissed: Record<string, string>;
  next: Record<string, { w: number; on: string }>;
  lighter: string[];
  at?: Record<string, string>;
}
export const emptyStore = (): CoachStore => ({ v: 1, dismissed: {}, next: {}, lighter: [] });
const MAX_ENTRIES = 200;
const isDate = (s: unknown): s is string =>
  typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && addD(s, 0) === s && s >= '2020-01-01' && s <= '2100-12-31';
/** Keys an object can't safely take ("__proto__" would set its prototype). */
const UNSAFE = new Set(['__proto__', 'constructor', 'prototype']);
const okKey = (k: string): boolean => k.length > 0 && k.length <= 80 && !UNSAFE.has(k);
/** A stored coach store of a version this code can't read: kept exactly as it is. */
export type Unknown = { v: unknown } & Record<string, unknown>;
/** An object with a version other than 1 (a newer one, or anything unexpected such as "2"). */
const unknownVersion = (raw: unknown): raw is Unknown =>
  !!raw && typeof raw === 'object' && !Array.isArray(raw) && 'v' in raw && (raw as { v?: unknown }).v !== 1;
/** The weekly check's answers kept (ranked list 6, review): the latest few weeks only, so they never fill the store. */
const WEEK_KEPT = 12;
const WEEK_KEY = /^wk-(load|sleep):(\d{4}-\d{2}-\d{2})$/;
function keepRecentWeeks(entries: [string, unknown][]): [string, unknown][] {
  const weeks = entries
    .map(([k]) => WEEK_KEY.exec(k)?.[2])
    .filter((x): x is string => !!x)
    .sort()
    .reverse();
  const cut = [...new Set(weeks)][WEEK_KEPT / 2 - 1] ?? '';
  return entries.filter(([k]) => {
    const w = WEEK_KEY.exec(k)?.[2];
    return !w || w >= cut;
  });
}
/** The store with only good parts kept: short string keys, real dates, weights from above 0 to 1,000 kg, Mondays once
 *  each (the latest 60). Another version comes back untouched, never downgraded (validate.ts keeps it), as Phase I's
 *  cleanHistory does. */
export function cleanCoach(raw: Unknown): Unknown;
export function cleanCoach(raw: unknown): CoachStore | Unknown;
export function cleanCoach(raw: unknown): CoachStore | Unknown {
  if (unknownVersion(raw)) return raw;
  const out = emptyStore();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const r = raw as Record<string, unknown>;
  if (r.dismissed && typeof r.dismissed === 'object')
    for (const [k, v] of keepRecentWeeks(Object.entries(r.dismissed)).slice(0, MAX_ENTRIES))
      if (okKey(k) && typeof v === 'string' && v.length <= 200) out.dismissed[k] = v;
  if (r.next && typeof r.next === 'object')
    for (const [k, v] of Object.entries(r.next).slice(0, MAX_ENTRIES)) {
      const x = v as { w?: unknown; on?: unknown } | null;
      if (okKey(k) && x && typeof x.w === 'number' && x.w > 0 && x.w <= 1000 && isDate(x.on))
        out.next[k] = { w: x.w, on: x.on };
    }
  if (Array.isArray(r.lighter))
    out.lighter = [...new Set(r.lighter.filter(isDate).map((d) => wkStart(d)))].sort().slice(-60);
  if (r.at && typeof r.at === 'object' && !Array.isArray(r.at)) {
    const ok = Object.entries(r.at).filter(
      (e): e is [string, string] => okStampKey(e[0]) && typeof e[1] === 'string' && !!readStamp(e[1]),
    );
    // Every stamp of a week or weight still held, and the latest of those taken away (enough for any Undo still
    // waiting on another device).
    const held = (k: string): boolean =>
        k.startsWith('lighter:') ? out.lighter.includes(k.slice(8)) : Object.hasOwn(out.next, k.slice(5)),
      gone = ok
        .filter(([k]) => !held(k))
        .sort(([, a], [, b]) => cmpStamp(b, a))
        .slice(0, MAX_ENTRIES / 2);
    const at = Object.fromEntries([...ok.filter(([k]) => held(k)), ...gone]);
    if (Object.keys(at).length) out.at = at;
  }
  return out;
}
const isStore = (s: CoachStore | Unknown): s is CoachStore => s.v === 1;
/** The store from whatever was saved: junk or nothing gives an empty store; another version gives null, so don't
 *  save over it. */
export function loadCoach(raw: unknown): CoachStore | null {
  const s = cleanCoach(raw);
  return isStore(s) ? s : null;
}
export function saveCoach(s: CoachStore): CoachStore {
  const c = cleanCoach(structuredClone(s));
  return isStore(c) ? c : emptyStore();
}
/** The store with a migrated plan's lighter weeks added, up to the migration date, from the old plan stored in the
 *  goals (goals.ts legacyLighterWeeks), so the coach counts from the last one, as the old plan did. Goals that
 *  weren't migrated add nothing. Running it again, on any day, changes nothing more. */
export function seedLighter(store: CoachStore, goals: Goals): CoachStore {
  const next = structuredClone(store);
  next.lighter = [...new Set([...next.lighter, ...legacyLighterWeeks(goals)])].sort().slice(-60);
  return next;
}

/* ---------- stamps (K-int r2 #5) ---------- */
/** A stamp: 'YYYY-MM-DD#n', the day of an Accept or an Undo and a count for more changes to the same thing that day. */
function readStamp(s: string): [string, number] | null {
  const m = /^(\d{4}-\d{2}-\d{2})#(\d{1,6})$/.exec(s);
  return m?.[1] && isDate(m[1]) ? [m[1], Number(m[2])] : null;
}
/** Which stamp is later (above 0 when `a` is). No stamp comes before any stamp. */
function cmpStamp(a: string | undefined, b: string | undefined): number {
  const x = a ? readStamp(a) : null,
    y = b ? readStamp(b) : null;
  if (!x || !y) return (x ? 1 : 0) - (y ? 1 : 0);
  return x[0] !== y[0] ? (x[0] < y[0] ? -1 : 1) : x[1] - y[1];
}
const okStampKey = (k: string): boolean =>
  (k.startsWith('lighter:') && isDate(k.slice(8))) || (k.startsWith('next:') && okKey(k.slice(5)));
/** The keys of the lighter weeks and weights in a store. */
const keysOf = (s: CoachStore): string[] => [
  ...s.lighter.map((m) => `lighter:${m}`),
  ...Object.keys(s.next).map((id) => `next:${id}`),
];
/** A lighter week or a weight, as held in a store: undefined when not held. */
function heldAs(s: CoachStore, k: string): { w: number; on: string } | true | undefined {
  if (k.startsWith('lighter:')) return s.lighter.includes(k.slice(8)) || undefined;
  return Object.hasOwn(s.next, k.slice(5)) ? s.next[k.slice(5)] : undefined;
}
function setValue(s: CoachStore, k: string, v: { w: number; on: string } | true | undefined): void {
  if (k.startsWith('lighter:')) {
    const m = k.slice(8);
    s.lighter = s.lighter.filter((x) => x !== m);
    if (v) s.lighter = [...s.lighter, m].sort();
  } else if (v && v !== true) s.next[k.slice(5)] = { ...v };
  else delete s.next[k.slice(5)];
}
/**
 * The store after an Accept or an Undo (`next`, from `prev`), with every lighter week and weight that changed stamped
 * with today, after any stamp it had on either side: so the latest change to each wins a merge, and an Undo (a week or
 * weight taken away, or the weight before put back) beats the other device's copy from before it. The app stores
 * every Accept and Undo through here.
 */
export function stamp(prev: CoachStore, next: CoachStore, today: string): CoachStore {
  const out = structuredClone(next),
    at = { ...(prev.at ?? {}), ...(next.at ?? {}) };
  for (const k of new Set([...keysOf(prev), ...keysOf(next)])) {
    if (stable(heldAs(prev, k)) === stable(heldAs(next, k))) continue;
    const a = prev.at?.[k],
      b = next.at?.[k],
      last = readStamp((cmpStamp(a, b) >= 0 ? a : b) ?? '');
    at[k] = last && last[0] >= today ? `${last[0]}#${last[1] + 1}` : `${today}#0`;
  }
  if (Object.keys(at).length) out.at = at;
  return saveCoach(out);
}

/** Of two weights with the same stamp (or none), the one accepted on the later day, or on the same day the lower: so a
 *  merge comes out the same whichever device is "mine". */
const laterWeight = (a: { w: number; on: string }, b: { w: number; on: string }): { w: number; on: string } =>
  a.on !== b.on ? (a.on > b.on ? a : b) : a.w <= b.w ? a : b;
/**
 * Two devices' stores combined (sync's mergePlan, r1b #2), the same whichever is "mine" (K-int r2 #5). For each
 * lighter week and each exercise's weight, the side that changed it last (stamp()) wins, so an Undo is never brought
 * back by a copy from before it; when both changed it at the same stamp, an Undo (nothing held) wins. With no stamps
 * (stores from before them), every lighter week on either is kept and the weight accepted most recently. Every "Not
 * now" is kept; where both put off the same card at different times, the later signature (signatures start with a
 * date where they have one).
 */
export function mergeCoach(mine: CoachStore, theirs: CoachStore): CoachStore {
  const out = emptyStore(),
    at: Record<string, string> = {};
  for (const [k, v] of [...Object.entries(theirs.dismissed), ...Object.entries(mine.dismissed)]) {
    const o = out.dismissed[k];
    out.dismissed[k] = o !== undefined && o > v ? o : v;
  }
  const keys = new Set([
    ...keysOf(mine),
    ...keysOf(theirs),
    ...Object.keys(mine.at ?? {}),
    ...Object.keys(theirs.at ?? {}),
  ]);
  for (const k of keys) {
    const sm = mine.at?.[k],
      st = theirs.at?.[k],
      c = cmpStamp(sm, st),
      vm = heldAs(mine, k),
      vt = heldAs(theirs, k);
    let v: typeof vm;
    if (c !== 0) v = c > 0 ? vm : vt;
    // The same stamp on both: an Undo wins. No stamp on either: whichever holds it.
    else if (sm && (!vm || !vt)) v = undefined;
    else if (vm && vt) v = vm === true || vt === true ? true : laterWeight(vm, vt);
    else v = vm ?? vt;
    setValue(out, k, v);
    const s = c >= 0 ? sm : st;
    if (s) at[k] = s;
  }
  if (Object.keys(at).length) out.at = at;
  return saveCoach(out);
}

/* ---------- cards ---------- */
/** Phase L4 adds 'cardio': the cardio plan's suggestions (cardiocards.ts). */
export type Kind = 'progression' | 'stall' | 'lighter' | 'swap' | 'cardio' | 'sets';
/** What accept() works on: the plan and the store as they are when the person taps. */
export interface State {
  cfg: Cfg;
  store: CoachStore;
  today: string;
  /** Dates a plan change from today: Phase I's withHistory(prev, next, today) (history.ts). Required, so a change to
   *  the weekly target can't skip the dated history. */
  record: (prev: Cfg, next: Cfg, today: string) => Cfg;
}
/** The parts of the plan an accept changed, as whole values to put back. */
export interface Undo {
  cfg?: {
    workouts?: Cfg['workouts'];
    order?: string[];
    retired?: Cfg['retired'];
    settings?: Partial<Pick<Settings, 'lifts' | 'progPlace'>>;
    /** Phase I's cfg.history as it was, whole; null when there was none. */
    history?: unknown;
    /** Phase L4's exercise plan (cfg.exercise) as it was, whole; null when there was none. */
    exercise?: unknown;
    /** C7: the weekly schedule as it was (a gym-days change moves the planner's gym blocks too). */
    schedule?: Cfg['schedule'];
    /** C16: the trainer's answers as they were (a level change rebuilds the split); null when there were none. */
    trainer?: unknown;
  };
  store: CoachStore;
}
export interface Accepted {
  ok: true;
  cfg: Cfg;
  store: CoachStore;
  undo: Undo;
  /** What to save: the plan (cfg) and the coach store. */
  touches: { cfg: boolean; store: boolean };
}
export interface Refused {
  ok: false;
  reason: 'changed';
  problem: string;
}
export interface Card {
  id: string;
  kind: Kind;
  title: string;
  body: string;
  /** What the card was worked out from. Dismissing keeps it, and the card stays away while it is the same. */
  sig: string;
  accept: (s: State) => Accepted | Refused;
  /** Only a note: nothing to accept, so the card offers "Got it" (which puts it off as "Not now" does). */
  note?: boolean;
  /** Phase L4: the accept button's words when they say what it does ("Move to Wed"). */
  label?: string;
  /** Phase L4: a second way to accept ("Make it easy"), with its own words. "Not now" (dismiss) stays the way to keep
   *  things as they are. `done`: what the message says once it is done. */
  alt?: { label: string; accept: (s: State) => Accepted | Refused; done?: string };
  /** C7: keeping things as they are is a choice of its own, worded ("Keep it") and shown equal to the others, in place
   *  of "Not now"; it puts the card off as "Not now" does. */
  keep?: string;
  /** Leftovers batch 1 (AR "Plateau"): the least disruptive choice first, so the Keep choice shows before the others. */
  keepFirst?: true;
  /** What the message says once accepted, when the kind's usual words don't fit ("Gym days changed"). */
  done?: string;
  /** Home-kit plan (Move up · Stay here): the two ways are the only choices, shown equal, with no "Not now". */
  two?: true;
  /** Race plans 6a (A): a choice that opens a page instead of changing anything ("Train for something else" opens
   *  Train for something). A card with one shows every choice equal, with no "Not now"; it stays until it is answered.
   *  `mid`: shown second, after the first choice (else last). */
  link?: { label: string; open: 'goal'; mid?: true };
}
export interface CoachInput {
  cfg: Cfg;
  /** The days with a record (the app's allDays()), in any order. */
  days: readonly string[];
  dayOf: DayOf;
  today: string;
  store: CoachStore;
  /** The goals (goals.ts). A dated training goal with lighter weeks of its own needs none from the coach. */
  goals?: Goals;
  /** The trainer's answers, when known. Experience defaults to "some". */
  level?: Level;
  aim?: Aim;
  /** Things to avoid, from the trainer's answers. */
  avoid?: readonly string[];
  /** The exam date, whether training eased before it, and whether training was tracked, as they were on a date (the
   *  app's dated examOn, I-int r4 #1), so moving the exam later never re-judges sessions gone by (K-int r2 #4). Without
   *  it, the plan as it is now. */
  examOn?: (d: string) => { exam: string; taper: boolean; train: boolean; exams?: readonly string[] };
  /** Phase L4: whether the gym split in place on a day made its week an easier one (exercise.ts easierGymWeek, read
   *  through the dated plan). Those weeks count as the plan's own lighter weeks, so the coach never adds another. */
  easier?: (d: string) => boolean;
  /** The split in place today, the Monday its build-and-easier cycle counts from, and its cadence (exercise.ts
   *  SplitChoice), when there is one. */
  split?: { id: string; from: string; cadence?: Cadence };
  /** Where the plan in place today trains (settings.progPlace as dated); the live plan's when left out. */
  place?: 'gym' | 'home';
  /** What there is at home, for a home plan built from the kit (home-kit plan): swaps come from it, and its ladder
   *  cards. */
  kit?: readonly HomeKit[];
  /** The heaviest dumbbell (each), kg, when given: the "outgrown" card. */
  dbMax?: number;
}
const changed: Refused = { ok: false, reason: 'changed', problem: 'That has changed since. Have another look.' };
const show = (i: CoachInput, cards: Card[]): Card[] => cards.filter((c) => i.store.dismissed[c.id] !== c.sig);
const kg = (w: number): string => `${Math.round(w * 100) / 100} kg`;
const list = (xs: string[]): string =>
  xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;

/* ---------- reading the log ---------- */
interface Sess {
  d: string;
  /** Each set's weight and reps. */
  sets: { w: number; r: number }[];
  /** The working weight that day (workWeight), and the reps of all sets at it added up. */
  top: number;
  total: number;
  /** The effort tap said All out or Couldn't finish (23 Dec): it holds the weight back. */
  hard?: true;
}
/**
 * The weight a session was worked at: the heaviest weight with at least half the planned sets (rounded up), counting
 * only sets that reach the bottom of the rep range `lo` (unless none do). So top singles or doubles above it,
 * ramp-up sets below it and back-off sets after it don't change it. With no such weight, the weight with the most
 * sets (the heavier on a tie).
 */
export function workWeight(sets: readonly { w: number; r: number }[], planned: number, lo: number): number {
  const inRange = sets.filter((x) => x.r >= lo),
    use = inRange.length ? inRange : sets,
    count = new Map<number, number>();
  for (const x of use) count.set(x.w, (count.get(x.w) ?? 0) + 1);
  const need = Math.ceil(Math.max(1, planned) / 2),
    ws = [...count.keys()].sort((a, b) => b - a),
    enough = ws.find((w) => (count.get(w) ?? 0) >= need);
  if (enough != null) return enough;
  return ws.reduce((best, w) => ((count.get(w) ?? 0) > (count.get(best) ?? 0) ? w : best), ws[0] ?? 0);
}
/** Every session of an exercise up to today, oldest first, leaving out lighter weeks and the exam fortnight (they are
 *  meant to be easier, so they say nothing about progress). A set counts once it has reps. */
function sessions(i: CoachInput, e: Exercise): Sess[] {
  const out: Sess[] = [];
  for (const d of [...i.days].filter((x) => x <= i.today).sort()) {
    const done = (i.dayOf(d)?.gym?.sets?.[e.id] ?? [])
      .filter((x) => x && (x.r ?? 0) > 0)
      .map((x) => ({ w: x.w ?? 0, r: x.r ?? 0 }));
    // "Lighter today" (23 Dec) with fewer sets than planned is left out as a lighter week is.
    if (!done.length || heldOn(i, d) || (i.dayOf(d)?.gym?.lite && done.length < e.sets)) continue;
    const top = workWeight(done, e.sets, e.lo),
      eff = i.dayOf(d)?.gym?.eff?.[e.id];
    out.push({
      d,
      sets: done,
      top,
      total: done.filter((x) => x.w === top).reduce((n, x) => n + x.r, 0),
      ...(eff === 'all' || eff === 'fail' ? { hard: true as const } : {}),
    });
  }
  return out;
}
/** The plan's exercises, each once, in workout order. */
function exercises(c: Cfg): Exercise[] {
  const seen = new Map<string, Exercise>();
  const keys = [
    ...c.order.filter((k) => c.workouts[k]),
    ...Object.keys(c.workouts).filter((k) => !c.order.includes(k)),
  ];
  for (const k of keys) for (const e of c.workouts[k]?.items ?? []) if (!seen.has(e.id)) seen.set(e.id, e);
  return [...seen.values()];
}
const inPlan = (c: Cfg, id: string): boolean => Object.values(c.workouts).some((w) => w.items.some((e) => e.id === id));
/** Exercises that take a load: not timed holds, and not assisted ones (where more weight makes it easier). Exercises
 *  logged with no weight never get a card either (sessions at 0 kg are skipped by the cards). */
const loaded = (e: Exercise): boolean => e.u !== 'sec' && !/\bassisted\b/i.test(e.n);

/** Steps for exercises with none in the data (0 means bodyweight in the catalogue, so a weight logged on one needs a
 *  step from somewhere): the next dumbbell pair, the next kettlebell, one plate on a machine or cable stack, and the
 *  smallest plates on a barbell. */
export const DEFAULT_STEPS = { dumbbell: 2, kettlebell: 4, machine: 5, barbell: 2.5 } as const;
const DUMBBELL = /dumbbell/i;
const KETTLEBELL = /kettlebell/i;
const MACHINE =
  /machine|cable|pulldown|pushdown|leg press|leg curl|leg extension|abduction|face pull|pull-through|smith/i;
/** The smallest sensible step up: the exercise's own step when it has one (a 5 kg stack goes up 5 kg), otherwise
 *  DEFAULT_STEPS for its equipment. */
export function smallestStep(e: Exercise): number {
  if (Number.isFinite(e.step) && e.step > 0) return e.step;
  if (DUMBBELL.test(e.n) || e.id.startsWith('db')) return DEFAULT_STEPS.dumbbell;
  if (KETTLEBELL.test(e.n)) return DEFAULT_STEPS.kettlebell;
  if (MACHINE.test(e.n)) return DEFAULT_STEPS.machine;
  return DEFAULT_STEPS.barbell;
}
/** Whether the plan made a day lighter: goals.ts trainingPhase, which reads what was in place that day (the old plan
 *  before the migration, then each dated goal from the day it was set until the day it was put away). */
const plannedLighter = (i: CoachInput, d: string): boolean =>
  (!!i.goals && !!trainingPhase(i.goals, d).light) || !!i.easier?.(d);
/** The exam a day eased training for, as plan.ts easing reads it: the exam date as it was that day, with easing on and
 *  training tracked that day; '' when none. */
function easedFor(i: CoachInput, d: string): string {
  const s = i.cfg.settings,
    e = i.examOn ? i.examOn(d) : { exam: s.exam, taper: s.taper, train: s.track.train };
  return e.taper && e.train && isDate(e.exam) ? e.exam : '';
}
/** A week eased for the exam, as plan.ts taperWeek: at least four of its days in the exam fortnight, by the exam its
 *  last day had. It counts as a lighter week. */
function taperWeek(i: CoachInput, monday: string): boolean {
  const exam = easedFor(i, addD(monday, 6));
  if (!exam) return false;
  // Phase L5: any exam of any study plan that day (`exams`), as plan.ts taperWeek; without them, the one exam.
  return (i.examOn?.(addD(monday, 6)).exams ?? [exam]).some((x) => {
    const a = later(monday, addD(x, -13)),
      b = earlier(addD(monday, 6), x);
    return a <= b && diffD(b, a) + 1 >= 4;
  });
}
/** The plan holds weights on a day: the exam fortnight (as plan.ts examFortnight, by the day's own exam) or a lighter
 *  week, planned or accepted. */
function heldOn(i: CoachInput, d: string): boolean {
  const exam = easedFor(i, d);
  if (exam) {
    const n = diffD(exam, d);
    if (n >= 0 && n <= 13) return true;
  }
  return i.store.lighter.includes(wkStart(d)) || plannedLighter(i, d);
}
const holding = (i: CoachInput): boolean => heldOn(i, i.today);
/** A weight accepted after the last session, still waiting for the next one. */
const pending = (i: CoachInput, id: string, last: Sess): boolean => (i.store.next[id]?.on ?? '') >= last.d;

/** At least the planned sets at the working weight, every one of them at the top of the rep range: any set there that
 *  falls short blocks it. Warm-up, top-single and back-off sets (at other weights) neither block it nor count. */
function atTop(e: Exercise, s: Sess): boolean {
  const work = s.sets.filter((x) => x.w === s.top);
  return work.length >= e.sets && work.every((x) => x.r >= e.hi);
}
/** At the top, and not All out or Couldn't finish: a session that can count towards going up (the effort tap only
 *  ever holds a weight back). */
const upOk = (e: Exercise, s: Sess): boolean => atTop(e, s) && !s.hard;
function setNext(id: string, w: number): (s: State) => Accepted | Refused {
  return (st) => {
    if (!inPlan(st.cfg, id)) return changed;
    const store = structuredClone(st.store);
    store.next[id] = { w, on: st.today };
    return {
      ok: true,
      cfg: st.cfg,
      store,
      undo: { store: structuredClone(st.store) },
      touches: { cfg: false, store: true },
    };
  };
}

/* ---------- progression ---------- */
/** The top of the range to build to before a step over 10% (exercise reference 1-E's step check): reps at the weight
 *  now that match the bottom of the range at the next one, ⌊30 × (1 + step ÷ weight) × (1 + bottom ÷ 30) − 30⌋, at
 *  most 20 (25 for bodyweight). */
export function widerTop(e: Exercise, w: number, step: number): number {
  const top = Math.floor(30 * (1 + step / w) * (1 + e.lo / 30) - 30 + 1e-9);
  return Math.min(top, EXERCISES[e.id]?.bw ? 25 : 20);
}
/** Every set at the top of the range in the last two sessions, at the same weight, within 14 days of each other and
 *  the last within 14 days of today (the count starts again after that, 1-F): add the smallest step. A step over 10%
 *  widens the range first (1-E). */
export function progression(i: CoachInput): Card[] {
  if (holding(i)) return [];
  const out: Card[] = [];
  for (const e of exercises(i.cfg)) {
    if (!loaded(e)) continue;
    const ss = sessions(i, e),
      a = ss[ss.length - 2],
      b = ss[ss.length - 1];
    if (!a || !b || b.top <= 0 || a.top !== b.top || !upOk(e, a) || !upOk(e, b) || pending(i, e.id, b)) continue;
    if (diffD(b.d, a.d) > RESET_DAYS || diffD(i.today, b.d) > RESET_DAYS) continue;
    const step = smallestStep(e),
      next = Math.round((b.top + step) * 100) / 100,
      big = step / b.top > 0.1;
    // Home-kit plan: past the heaviest dumbbell there is, the "outgrown" card says what to do instead.
    if (outgrown(i, e, next)) continue;
    // A step over a quarter of the weight (one set by hand, say 20 kg on 40 kg) is too big to suggest (r1a #9): more
    // work at the same weight first, and no weight to accept.
    if (step / b.top > 0.25) {
      out.push({
        id: `progression:${e.id}`,
        kind: 'progression',
        title: `Ready for more on ${e.n}`,
        body:
          `You did ${numWord(e.hi)} reps on every set at ${kg(b.top)} two sessions running. Your next step, ` +
          `${kg(step)}, is a big jump from there, so first add a set, two or three more reps, or a slow ` +
          'three-second lowering.',
        sig: `${b.d}:${b.top}`,
        accept: () => changed,
        note: true,
      });
      continue;
    }
    const wide = big ? widerTop(e, b.top, step) : 0;
    if (wide > e.hi) {
      out.push({
        id: `progression:${e.id}`,
        kind: 'progression',
        title: `Ready for more on ${e.n}`,
        body: `The next weight, ${kg(next)}, is a big jump. Build to ${numWord(wide)} reps first, then move up.`,
        sig: `${b.d}:${b.top}:${e.hi}`,
        done: 'Rep range changed',
        accept: stayHere(e.id, wide),
      });
      continue;
    }
    out.push({
      id: `progression:${e.id}`,
      kind: 'progression',
      title: `Time to go up on ${e.n}`,
      body:
        `You did ${numWord(e.hi)} reps on every set at ${kg(b.top)} two sessions running. Next time, try ${kg(next)} ` +
        `and build the reps back up from ${numWord(e.lo)}. Fewer reps at the new weight is normal.`,
      sig: `${b.d}:${b.top}`,
      accept: setNext(e.id, next),
    });
  }
  return show(i, out);
}

/* ---------- moving up a version (home-kit plan, section 6) ---------- */
/** A dumbbell lift whose next weight is past the heaviest dumbbell there is. */
const outgrown = (i: CoachInput, e: Exercise, next: number): boolean =>
  !!i.dbMax &&
  !!i.kit?.includes('dumbbells') &&
  (EXERCISES[e.id]?.needs ?? []).some((n) => n === 'dumbbells' || n === 'weight') &&
  next > i.dbMax;
/** One-limb or harder versions that keep a lift challenging once the dumbbells are outgrown (agreed rule J). */
const OUTGROWN: Readonly<Record<string, readonly string[]>> = {
  gobletsquat: ['bulgarian', 'bwbulgarian', 'shrimpwall'],
  splitsquat: ['bulgarian', 'bwbulgarian', 'shrimpwall'],
  revlunge: ['bulgarian', 'bwbulgarian', 'shrimpwall'],
  dbrdl: ['slrdl'],
  dbhipthrust: ['slhipthrust'],
  dbbridge: ['slbridge'],
  slcalf: ['slowcalf1'],
};
/** The ladder's next rung the kit allows (no chair: push-up, slow push-up, archer), or null at the top. */
function nextRung(id: string, kit: readonly HomeKit[]): string | null {
  const l = LADDERS[ladderOf(id) ?? ''] ?? [];
  return l.slice(l.indexOf(id) + 1).find((x) => allowedAt(x, kit)) ?? null;
}
/** A weighted version of the movement in the kit (a rucksack counts), for the top of a ladder. */
function loadedFor(id: string, kit: readonly HomeKit[], taken: ReadonlySet<string>): string | null {
  const p = EXERCISES[id]?.pattern;
  return (
    (p ? (HOME_ORDER[p] ?? []) : []).find(
      (x) =>
        !x.startsWith('@') &&
        !taken.has(x) &&
        allowedAt(x, kit) &&
        (EXERCISES[x]?.needs ?? []).some((n) => ['dumbbells', 'kettlebell', 'weight', 'rucksack'].includes(n)),
    ) ?? null
  );
}
/** The top of a bodyweight range a version starts at, after any "Stay here". */
const topOf = (id: string): number =>
  EXERCISES[id]?.sec ? 45 : /\(per (leg|arm|side)\)/.test(EXERCISES[id]?.n ?? '') ? 15 : 20;
/** An exercise as another version, its sets, bottom of range and rest kept; the top as the version starts. */
function versionOf(e: Exercise, to: string): Exercise {
  const x = EXERCISES[to];
  return {
    id: to,
    n: x?.n ?? to,
    sets: e.sets,
    lo: e.lo,
    hi: x?.sec ? 45 : Math.min(e.hi, topOf(to)),
    w: null,
    step: x?.step ?? 0,
    ...(e.rest ? { rest: e.rest } : {}),
    ...(x?.sec ? { u: 'sec' as const } : {}),
  };
}
/** Swaps to another version in every workout, with its range and rest; `mark` keeps "moved up from" in the store. */
function toVersion(e: Exercise, to: string, mark?: string): (s: State) => Accepted | Refused {
  return (st) => {
    const v = versionOf(e, to),
      r = swapIn(e.id, v)(st);
    if (!r.ok) return r;
    for (const w of Object.values(r.cfg.workouts))
      for (const x of w.items)
        if (x.id === to) {
          x.hi = v.hi;
          if (v.rest) x.rest = v.rest;
        }
    if (!mark) return r;
    const store = structuredClone(st.store);
    store.dismissed[`up:${to}`] = mark;
    return { ...r, store, undo: { ...r.undo, store: structuredClone(st.store) }, touches: { cfg: true, store: true } };
  };
}
/** Change version by hand (home-kit plan section 6, mockup 7): another rung of the ladder from now on, as a card's
 *  change, so it has the same Undo. */
export function versionChange(e: Exercise, to: string): Card {
  const n = (EXERCISES[to]?.n ?? to).replace(/ \(per (leg|arm|side)\)$/, '');
  return {
    id: `version:${e.id}`,
    kind: 'swap',
    title: `Change to ${n}`,
    body: '',
    sig: to,
    accept: toVersion(e, to),
    done: `${n} from now on`,
  };
}
/** "Stay here": the exercise's top of range up by 5, to 30 at most, in every workout. */
function stayHere(id: string, hi: number): (s: State) => Accepted | Refused {
  return (st) => {
    if (!inPlan(st.cfg, id)) return changed;
    const cfg = structuredClone(st.cfg);
    for (const w of Object.values(cfg.workouts)) for (const x of w.items) if (x.id === id) x.hi = hi;
    return {
      ok: true,
      cfg,
      store: st.store,
      undo: { cfg: { workouts: structuredClone(st.cfg.workouts) }, store: st.store },
      touches: { cfg: true, store: false },
    };
  };
}
/** Days without an exercise after which its count starts again (the agreed rule F). */
const RESET_DAYS = 14;
const nameIn = (n: string): string => n.replace(/ \(per (leg|arm|side)\)$/, '');
/**
 * Home-kit plan section 6 (owner's answer 3), for a home plan from the kit. The agreed rule: every set at the top of
 * the range, two sessions running, with no more than 14 days between them or since; none while the plan holds weights
 * (an easier week, the exam fortnight); nothing changes without a tap.
 * - A rung of a ladder: "Move up to {next}" or "Stay here" (the top of the range up by 5, to 30; at 30 the card comes
 *   once more, then never again for that version). At the top of a ladder a note, or with a weight in the kit the
 *   weighted version.
 * - Back a version: the first set under the bottom of the range two sessions running after moving up.
 * - Bands: a note to move to the next band. Dumbbells past the heaviest one there is: the "outgrown" card.
 */
export function ladderCards(i: CoachInput): Card[] {
  const kit = i.kit;
  if (!kit || holding(i)) return [];
  const out: Card[] = [],
    taken = new Set(exercises(i.cfg).map((e) => e.id)),
    recent = (s: Sess | undefined): boolean => !!s && diffD(i.today, s.d) <= RESET_DAYS;
  for (const e of exercises(i.cfg)) {
    const ss = sessions(i, e),
      a = ss[ss.length - 2],
      b = ss[ss.length - 1],
      unit = e.u === 'sec' ? 'seconds' : 'reps',
      did = e.u === 'sec' ? `You held ${e.hi} seconds` : `You did ${e.hi} reps`,
      two = !!a && !!b && recent(b) && diffD(b.d, a.d) <= RESET_DAYS && upOk(e, a) && upOk(e, b),
      x = EXERCISES[e.id];
    // Back a version: moved up, and the first set short of the range two sessions running since.
    const up = i.store.dismissed[`up:${e.id}`]?.split(' ');
    if (up?.[0] && up[1] && taken.has(e.id)) {
      const since = ss.filter((s) => s.d > (up[0] as string)),
        short = since.slice(-2),
        prev = EXERCISES[up[1]];
      if (prev && short.length === 2 && short.every((s) => (s.sets[0]?.r ?? 0) < e.lo) && !taken.has(up[1])) {
        out.push({
          id: `back:${e.id}`,
          kind: 'swap',
          title: `Back to ${prev.n}?`,
          body: `Your first set of ${nameIn(e.n)} was under ${e.lo} ${unit} two sessions running. That’s normal.`,
          sig: `${short[1]?.d}`,
          label: `Back to ${prev.n}`,
          keep: 'Stay here',
          accept: toVersion(e, up[1]),
          done: `${nameIn(prev.n)} from now on`,
        });
        continue;
      }
    }
    if (!two || !b) continue;
    if (ladderOf(e.id) && (x?.bw || ladderOf(e.id))) {
      const next = nextRung(e.id, kit);
      if (next) {
        // A hold's top isn't raised: Stay here keeps it until the next two sessions at the top. A rep exercise at 30
        // has the card once more, then never again.
        const nx = EXERCISES[next],
          hold = e.u === 'sec',
          atMax = !hold && e.hi >= 30;
        out.push({
          id: `ladder:${e.id}`,
          kind: 'progression',
          title: `Ready for the next version of ${nameIn(e.n)}`,
          body: `${did} on every set two sessions running. The next version is ${nameIn(nx?.n ?? next)}. Start it at ${e.lo} ${unit}.`,
          sig: atMax ? 'top' : b.d,
          label: `Move up to ${nameIn(nx?.n ?? next)}`,
          two: true,
          alt: atMax
            ? { label: 'Stay here', accept: stayPut(`ladder:${e.id}`, 'top'), done: 'Kept as it is' }
            : hold
              ? { label: 'Stay here', accept: stayPut(`ladder:${e.id}`, b.d), done: 'Kept as it is' }
              : {
                  label: 'Stay here',
                  accept: stayHere(e.id, Math.min(30, e.hi + 5)),
                  done: `${nameIn(e.n)}: build to ${Math.min(30, e.hi + 5)} ${unit}.`,
                },
          accept: toVersion(e, next, `${i.today} ${e.id}`),
          done: `${nameIn(nx?.n ?? next)} from now on`,
        });
        continue;
      }
      const heavy = loadedFor(e.id, kit, taken),
        body =
          'This is the hardest version in the app. More reps, up to 30, or a slower lowering keeps it challenging.';
      out.push(
        heavy
          ? {
              id: `ladder:${e.id}`,
              kind: 'progression',
              title: nameIn(e.n),
              body,
              sig: b.d,
              label: `Move to ${EXERCISES[heavy]?.n ?? heavy}`,
              keep: 'Stay here',
              accept: toVersion(e, heavy),
              done: `${nameIn(EXERCISES[heavy]?.n ?? heavy)} from now on`,
            }
          : {
              id: `ladder:${e.id}`,
              kind: 'progression',
              title: nameIn(e.n),
              body,
              sig: 'top',
              accept: () => changed,
              note: true,
            },
      );
      continue;
    }
    if ((x?.needs ?? []).includes('bands'))
      out.push({
        id: `band:${e.id}`,
        kind: 'progression',
        title: e.n,
        body: 'Top of the range twice. Move to the next band, or shorten this one.',
        sig: b.d,
        accept: () => changed,
        note: true,
      });
    else if (outgrown(i, e, b.top + smallestStep(e)) && b.top > 0) {
      const alt = (OUTGROWN[e.id] ?? []).find((y) => allowedAt(y, kit) && !taken.has(y)),
        an = alt ? (EXERCISES[alt]?.n ?? alt) : '';
      out.push(
        alt
          ? {
              id: `outgrown:${e.id}`,
              kind: 'swap',
              title: `Heaviest dumbbell reached on ${nameIn(e.n)}`,
              body: `You’ve outgrown these weights for ${nameIn(e.n)}. ${nameIn(an)} will keep it challenging.`,
              sig: b.d,
              label: `Swap to ${nameIn(an)}`,
              keep: 'Stay here',
              accept: toVersion(e, alt),
            }
          : {
              id: `outgrown:${e.id}`,
              kind: 'swap',
              title: `Heaviest dumbbell reached on ${nameIn(e.n)}`,
              body: `You’ve outgrown these weights for ${nameIn(e.n)}. More reps, up to 20, or a slow three-second lowering keeps it challenging.`,
              sig: b.d,
              accept: () => changed,
              note: true,
            },
      );
    }
  }
  return show(i, out);
}
/** "Stay here" once the top of the range is 30: the card goes for good for that version. */
function stayPut(id: string, sig: string): (s: State) => Accepted | Refused {
  return (st) => {
    const store = structuredClone(st.store);
    store.dismissed[id] = sig;
    return {
      ok: true,
      cfg: st.cfg,
      store,
      undo: { store: structuredClone(st.store) },
      touches: { cfg: false, store: true },
    };
  };
}

/* ---------- stall ---------- */
/** Sessions with no improvement in reps or load that make a stall (AR "Plateau": 4), each measured against the one
 *  before: so a stall needs a session to measure from and 4 more. */
export const STALL_SESSIONS = 4;
/** The same for lots of experience (AR: 6 to 8; the low end). */
export const STALL_SESSIONS_LOTS = 6;
/** Of the planned sessions in a stall's span, the share that must have been done for it to count (AR "Plateau"). */
const STALL_DONE_SHARE = 2 / 3;
interface Stalled {
  e: Exercise;
  last: Sess;
  w: number;
  /** The weight to go to: about 10% lighter, or the same weight when one step down would be much more than 10%. */
  drop: number;
}
/** About 10% under `w`, to a weight the step allows; `w` itself when 10% is less than one step. */
function tenPercentDown(e: Exercise, w: number): number {
  const step = smallestStep(e);
  if (step > w * 0.1) return w;
  let drop = Math.round((w * 0.9) / step) * step;
  if (drop >= w) drop = w - step;
  return Math.round(drop * 100) / 100;
}
/** The last day of the latest lighter week (taken or planned) or exam (with the taper on) before today, or ''. A stall
 *  is only counted from sessions after it, so a lift coming back from a lighter week starts a fresh count. */
function lastBreak(i: CoachInput): string {
  const thisMon = wkStart(i.today);
  let out = '';
  for (const m of [...i.store.lighter, ...plannedMondays(i).past])
    if (m < thisMon && addD(m, 6) > out) out = addD(m, 6);
  // The latest exam taken: a day before today that was itself the exam, as that day had it (moved since or not). Only
  // days after the last lighter week and from the first session on can matter.
  const first = [...i.days].sort()[0];
  if (!first) return out;
  for (let d = addD(i.today, -1); d > out && d >= first; d = addD(d, -1)) if (easedFor(i, d) === d) return d;
  return out;
}
/** An exercise's sessions that can make a stall or a hold: after a weight was last accepted and the last lighter week,
 *  and only the run at the current working weight. Nothing at the top of the range (that is progression). */
function flatRun(i: CoachInput, e: Exercise, brk: string): Sess[] {
  const accepted = i.store.next[e.id]?.on ?? '',
    since = later(accepted, brk),
    all = sessions(i, e).filter((s) => s.d > since),
    last = all[all.length - 1];
  if (!last || last.top <= 0 || atTop(e, last)) return [];
  let k = all.length;
  while (k > 0 && all[k - 1]?.top === last.top) k--;
  return all.slice(k);
}
/** At least two-thirds of the planned sessions done from the first to the last day of a run (AR "Plateau"): days with
 *  any lifting against the weekly target over those days. */
function doneEnough(i: CoachInput, from: string, to: string): boolean {
  const planned = (i.cfg.settings.lifts * (diffD(to, from) + 1)) / 7;
  if (!(planned > 0)) return true;
  const done = i.days.filter((d) => d >= from && d <= to && liftedOn(i, d)).length;
  return done >= planned * STALL_DONE_SHARE;
}
/**
 * Lifts with no improvement in reps or load for 4 sessions (6 for lots of experience): a session, then 4 more at the
 * same working weight, none of which beats the best before it on total reps, with two-thirds of the planned sessions
 * done over them. Only sessions after a weight was last accepted and after the last lighter week count, and only the
 * run at the current weight, so a lift building back up after a drop or a lighter week isn't stalled. Not when the top
 * of the range is reached (that is progression), nothing while the plan holds weights, and nothing while the
 * return-after-a-break card is offered.
 */
function stalled(i: CoachInput): Stalled[] {
  if (holding(i) || backFrom(i) || deficit(i)) return [];
  const out: Stalled[] = [],
    brk = lastBreak(i),
    n = i.level === 'experienced' ? STALL_SESSIONS_LOTS : STALL_SESSIONS;
  for (const e of exercises(i.cfg)) {
    if (!loaded(e)) continue;
    const run = flatRun(i, e, brk),
      last = run[run.length - 1];
    if (!last || run.length < n + 1) continue;
    const [first, ...rest] = run.slice(-(n + 1)) as [Sess, ...Sess[]];
    let best = first.total,
      better = false;
    for (const s of rest)
      if (s.total > best) {
        better = true;
        best = s.total;
      }
    if (better || !doneEnough(i, first.d, last.d)) continue;
    const w = last.top,
      drop = tenPercentDown(e, w);
    if (drop > 0) out.push({ e, last, w, drop });
  }
  return out;
}
/** A planned calorie deficit: the calculator's aim, as the person set it, is to lose weight. Holding steady is the
 *  aim then, so no stall or hold card (AR "Plateau"). The illness part of that rule needs a health answer, which the
 *  app no longer asks for (22 Dec), so it isn't applied. */
const deficit = (i: CoachInput): boolean => i.cfg.settings.calc?.aim === 'lose';
/** The reps of a session's first set at its working weight. */
const firstReps = (s: Sess): number => s.sets.find((x) => x.w === s.top)?.r ?? 0;
/** AR "Plateau": first-set reps down by 2 or more at the same weight two sessions running, against the session before
 *  them. A lift with a stall card gets that card instead. */
function dropping(i: CoachInput, stuck: ReadonlySet<string>): Stalled[] {
  if (holding(i) || backFrom(i) || deficit(i)) return [];
  const out: Stalled[] = [],
    brk = lastBreak(i);
  for (const e of exercises(i.cfg)) {
    if (!loaded(e) || stuck.has(e.id)) continue;
    const run = flatRun(i, e, brk);
    if (run.length < 3) continue;
    const [a, b, c] = run.slice(-3) as [Sess, Sess, Sess];
    if (firstReps(b) > firstReps(a) - 2 || firstReps(c) > firstReps(a) - 2) continue;
    const w = c.top,
      drop = tenPercentDown(e, w);
    // With no weight a step under it, keeping it is the only choice: no card.
    if (drop > 0 && drop < w) out.push({ e, last: c, w, drop });
  }
  return out;
}
/** No improvement for 4 sessions: keep the weight, start the reps again, or drop about 10%, in that order (the least
 *  disruptive first). A first set 2 or more reps down two sessions running: keep or ease. */
export function stall(i: CoachInput): Card[] {
  const st = stalled(i),
    n = i.level === 'experienced' ? STALL_SESSIONS_LOTS : STALL_SESSIONS;
  const stalls: Card[] = st.map(({ e, last, w, drop }) => ({
    id: `stall:${e.id}`,
    kind: 'stall' as const,
    title: `${e.n} at ${kg(w)}`,
    body: `No added reps or weight for your last ${numWord(n)} sessions.`,
    sig: `${last.d}:${w}`,
    keep: `Keep ${kg(w)}`,
    keepFirst: true as const,
    label: 'Start the reps again',
    done: 'Next time: reps start again',
    accept: setNext(e.id, w),
    ...(drop < w ? { alt: { label: `Drop to ${kg(drop)}`, accept: setNext(e.id, drop) } } : {}),
  }));
  const holds: Card[] = dropping(i, new Set(st.map((s) => s.e.id))).map(({ e, last, w, drop }) => ({
    id: `hold:${e.id}`,
    kind: 'stall' as const,
    title: `Keep or ease ${e.n}?`,
    body: `Your first set at ${kg(w)} has been two or more reps down for two sessions running.`,
    sig: `${last.d}:${w}`,
    keep: `Keep ${kg(w)}`,
    keepFirst: true as const,
    label: `Ease to ${kg(drop)}`,
    accept: setNext(e.id, drop),
  }));
  return show(i, [...stalls, ...holds]);
}

/* ---------- return after a break, lifting (AR line 44; leftovers batch 1) ---------- */
/** The store's entries for weeks of fewer sets after a break, kept with the weights (`next`) so they merge and undo as
 *  they do: one per break, under `back:<the day accepted>`, so a later break never changes an earlier week's days. `w`
 *  is 1 for one set fewer, 2 for about half the sets; `on` the day accepted, the first of its 7 days. */
export const BACK_PREFIX = 'back:';
/** Days away from which the card is offered (AR: 8–14 days, 15–28 days, then 29 days to 12 weeks). Over 12 weeks the
 *  "Back after 3 months or more" level covers it. */
const BACK_FROM = 8;
const BACK_MID = 15;
const BACK_LONG = 29;
const BACK_TO = 84;
/** Days since the last day with lifting before today; 0 with none. */
function daysAway(i: CoachInput): { last: string; days: number } {
  let last = '';
  for (const d of i.days) if (d < i.today && d > last && liftedOn(i, d)) last = d;
  return { last, days: last ? diffD(i.today, last) : 0 };
}
/** Back from a break (the return card's days): a stall or hold card would read the sessions from before it. */
const backFrom = (i: CoachInput): boolean => daysAway(i).days >= BACK_FROM;
/** The week of fewer sets after a break on a day, from the store: 0 none, 1 one set fewer, 2 about half the sets. */
export function backSets(store: CoachStore, d: string): 0 | 1 | 2 {
  let out: 0 | 1 | 2 = 0;
  for (const [k, b] of Object.entries(store.next))
    if (k.startsWith(BACK_PREFIX) && d >= b.on && d <= addD(b.on, 6) && out < 2) out = b.w === 2 ? 2 : 1;
  return out;
}
/** The day of the latest "Start lighter", or ''. */
const lastBack = (store: CoachStore): string =>
  Object.entries(store.next).reduce((m, [k, b]) => (k.startsWith(BACK_PREFIX) && b.on > m ? b.on : m), '');
/** "Back after 3 weeks": one card on the first session back after 8 days to 12 weeks with no lifting, offered once
 *  and only until anything is lifted that day.
 *  Start lighter sets each lift's next weight about 10% lighter (25% after 4 weeks), in whole steps rounded down
 *  and at least one (a lift whose step is more than twice that keeps its weight), and one set fewer (about half after 4 weeks) for 7 days from today. Keep my
 *  weights changes nothing. After 8 to 14 days the weights stay and only the sets change. Never applied without a tap. */
export function returnCard(i: CoachInput): Card[] {
  const { last, days } = daysAway(i);
  // Once today has any lifting logged the first session back is done: nothing to cut or lighten in it.
  if (days < BACK_FROM || days > BACK_TO || lastBack(i.store) > last || liftedOn(i, i.today)) return [];
  const long = days >= BACK_LONG,
    cut = long ? 0.25 : days >= BACK_MID ? 0.1 : 0,
    fewer: 1 | 2 = long ? 2 : 1,
    weights: [string, number][] = [];
  for (const e of cut ? exercises(i.cfg) : []) {
    if (!loaded(e)) continue;
    const w = sessions(i, e)
      .filter((x) => x.d < i.today)
      .at(-1)?.top;
    if (!w || w <= 0) continue;
    // The cut in whole steps, rounded down, and at least one; a lift whose one step is more than twice the cut keeps
    // its weight, so no lift ends up much lighter than the card says.
    const step = smallestStep(e),
      steps = Math.max(1, Math.floor((w * cut) / step + 1e-9)),
      to = Math.round((w - steps * step) * 100) / 100;
    if (step <= w * cut * 2 && to > 0) weights.push([e.id, to]);
  }
  const weeks = Math.floor(days / 7);
  const card: Card = {
    id: 'back:return',
    kind: 'sets',
    title: `Back after ${weeks === 1 ? 'one week' : `${numWord(weeks)} weeks`}`,
    // 8 to 14 days: the same weights (AR), so only the sets change.
    body: cut
      ? `Start about ${Math.round(cut * 100)}% lighter, with ${long ? 'half the sets' : 'one set fewer'}, for a week?`
      : 'Same weights, with one set fewer, for a week?',
    sig: last,
    label: cut ? 'Start lighter' : 'One set fewer',
    keep: cut ? 'Keep my weights' : 'Keep as planned',
    done: 'Lighter start planned',
    accept: (st) => {
      const store = structuredClone(st.store);
      for (const [id, w] of weights) if (inPlan(st.cfg, id)) store.next[id] = { w, on: st.today };
      store.next[`${BACK_PREFIX}${st.today}`] = { w: fewer, on: st.today };
      return {
        ok: true,
        cfg: st.cfg,
        store,
        undo: { store: structuredClone(st.store) },
        touches: { cfg: false, store: true },
      };
    },
  };
  return show(i, [card]);
}

/* ---------- lighter week ---------- */
/** Weeks of training after which a lighter week is due (every 6 to 8 weeks). */
export const LIGHTER_AFTER_WEEKS = 6;
/** Weeks after which it is overdue: a dismissed card comes back once. */
export const LIGHTER_LATE_WEEKS = 8;
/** Lifts stalling together that bring a lighter week early. */
export const STALLS_FOR_LIGHTER = 2;
/** Weeks since the last lighter week before stalls can bring another. */
export const STALL_LIGHTER_GAP_WEEKS = 3;
const liftedOn = (i: CoachInput, d: string): boolean =>
  Object.values(i.dayOf(d)?.gym?.sets ?? {}).some((l) => l.some((x) => x && (x.r ?? 0) > 0));

/** The Mondays of the dated plan's lighter weeks: past ones (they happened, even if the goal has finished since) and,
 *  while the goal is dated, the ones to come. */
function plannedMondays(i: CoachInput): { past: string[]; next: string | null } {
  const thisMon = wkStart(i.today),
    goals = i.goals;
  if (!goals && !i.easier) return { past: [], next: null };
  const t = goals?.training ?? { kind: 'ongoing' as const },
    starts = [
      goals?.legacy?.start,
      ...(goals?.before?.training ?? []).map((g) => g.start),
      t.kind === 'dated' ? t.start : undefined,
      // Phase L4: a split's easier weeks can be on any week with a session, from the first one logged.
      ...(i.easier ? [[...i.days].sort()[0]] : []),
    ].filter((x): x is string => !!x),
    from = starts.length ? wkStart(starts.reduce(earlier)) : thisMon,
    past: string[] = [];
  // Past weeks the plan made lighter, as trainingPhase reads them: a week counts when any of its days was lighter.
  for (let m = from; m < thisMon; m = addD(m, 7))
    for (let k = 0; k < 7; k++)
      if (plannedLighter(i, addD(m, k))) {
        past.push(m);
        break;
      }
  let next: string | null = null;
  // Phase L4 (r1 #8): the split's next easier week, when there is one in the next eight weeks.
  if (i.easier)
    for (let m = thisMon, k = 0; k <= LIGHTER_LATE_WEEKS && !next; k++, m = addD(m, 7)) if (i.easier(m)) next = m;
  if (!next && t.kind === 'dated' && t.phases && effective(t, i.today).kind === 'dated') {
    // Weeks from this one on: the goal was set on or before today, so they all come after it was set.
    const first = wkStart(t.start);
    next = t.phases.lighter.map((w) => addD(first, (w - 1) * 7)).find((m) => m >= thisMon) ?? null;
  }
  return { past, next };
}
/** A lighter week: due every 6 to 8 weeks of training (not by time for new lifters), or when several lifts stall
 *  together. The count starts again after a week with no training or a lighter week, planned or taken. When the
 *  plan's own next lighter week comes within 8 weeks of that, the coach leaves it to the plan. */
export function lighterWeek(i: CoachInput): Card[] {
  const lifts = [...i.days].filter((d) => d <= i.today && liftedOn(i, d)).sort();
  const first = lifts[0];
  if (!first) return [];
  const thisMon = wkStart(i.today),
    started = lifts.some((d) => d >= thisMon),
    target = started ? addD(thisMon, 7) : thisMon;
  const g = i.goals ? effective(i.goals.training, i.today) : null;
  if (i.store.lighter.includes(thisMon) || i.store.lighter.includes(target)) return [];
  if (g && (lighterDue(g, i.today) || lighterDue(g, target))) return [];
  if (i.easier?.(i.today) || i.easier?.(target)) return [];
  if (holding(i)) return [];
  // When the count starts: the first week trained, the week after a week with no training, or after a lighter week
  // (accepted from the coach, or the plan's own).
  let anchor = wkStart(first);
  const weeks = new Set(lifts.map((d) => wkStart(d))),
    planned = plannedMondays(i);
  for (let m = anchor; m < thisMon; m = addD(m, 7)) if (!weeks.has(m)) anchor = addD(m, 7);
  // The exam taper counts as a lighter week too.
  const taper: string[] = [];
  for (let m = anchor; m < thisMon; m = addD(m, 7)) if (taperWeek(i, m)) taper.push(m);
  for (const m of [...i.store.lighter, ...planned.past, ...taper])
    if (m < thisMon && addD(m, 7) > anchor) anchor = addD(m, 7);
  const since = Math.floor(diffD(thisMon, anchor) / 7),
    planCovers = planned.next != null && diffD(planned.next, anchor) / 7 <= LIGHTER_LATE_WEEKS,
    byTime = i.level !== 'new' && !planCovers && since >= LIGHTER_AFTER_WEEKS,
    stuck = stalled(i).map((s) => s.e.n);
  // Stalls bring a lighter week early, but never within three weeks of the last one.
  if (!byTime && (stuck.length < STALLS_FOR_LIGHTER || since < STALL_LIGHTER_GAP_WEEKS)) return [];
  // Phase L4 (r1 #8): the split's own easier week comes within two weeks of it: that one does the job.
  if (i.easier && planned.next != null && planned.next > target && diffD(planned.next, target) <= 14) return [];
  const when = target === thisMon ? 'this week' : 'next week',
    how = 'same exercises and weights, half the sets, and stop each set with three or more reps to spare.';
  const why = byTime
    ? `You've trained for ${numWord(since)} weeks since your last lighter week or break. The lighter week: ${how}`
    : `${list(stuck)} have stalled together. The lighter week: ${how}`;
  const card: Card = {
    id: 'lighter',
    kind: 'lighter',
    title: `Make ${when} a lighter week`,
    body: `${why} It isn't a step back.`,
    sig: `${anchor}:${byTime ? (since >= LIGHTER_LATE_WEEKS ? 'late' : 'due') : 'stalls'}:${[...stuck].sort().join(',')}`,
    accept: (st) => {
      const store = structuredClone(st.store);
      store.lighter = [...new Set([...store.lighter, target])].sort().slice(-60);
      return {
        ok: true,
        cfg: st.cfg,
        store,
        undo: { store: structuredClone(st.store) },
        touches: { cfg: false, store: true },
      };
    },
  };
  return show(i, [card]);
}

/* ---------- swap an exercise ---------- */
/** Replaces (or, with no alternative, leaves out) an exercise in every workout, keeping its sets and reps; its name is
 *  kept in `retired` so its history still has one, as Pick a programme does. */
function swapIn(id: string, alt: Exercise | null): (s: State) => Accepted | Refused {
  return (st) => {
    if (!inPlan(st.cfg, id)) return changed;
    const cfg = structuredClone(st.cfg);
    let old: Exercise | undefined;
    for (const w of Object.values(cfg.workouts))
      w.items = w.items.flatMap((e) => {
        if (e.id !== id) return [e];
        old ??= e;
        if (!alt || w.items.some((x) => x.id === alt.id)) return [];
        const { blk, cue } = e;
        return [
          {
            id: alt.id,
            n: alt.n,
            sets: e.sets,
            lo: e.lo,
            hi: e.hi,
            w: null,
            step: alt.step,
            ...(alt.u ? { u: alt.u } : {}),
            ...(blk ? { blk } : {}),
            ...(cue ? { cue } : {}),
          },
        ];
      });
    if (alt) delete cfg.retired[alt.id];
    if (old && (cfg.retired[id] || Object.keys(cfg.retired).length < 120))
      cfg.retired[id] = old.u === 'sec' ? { n: old.n, u: 'sec' } : { n: old.n };
    return {
      ok: true,
      cfg,
      store: st.store,
      undo: {
        cfg: { workouts: structuredClone(st.cfg.workouts), retired: structuredClone(st.cfg.retired) },
        store: st.store,
      },
      touches: { cfg: true, store: false },
    };
  };
}
/** Swapping an exercise "From now on" (owner, 18 Dec 23:08): the swap card's change, for an exercise the person
 *  picked to swap in a session. Null when the one to swap in isn't in the library. */
export function swapFromNow(id: string, to: string): Card | null {
  const x = EXERCISES[to];
  if (!x) return null;
  const alt: Exercise = {
    id: to,
    n: x.n,
    sets: 3,
    lo: 8,
    hi: 12,
    w: null,
    step: x.step,
    ...(x.sec ? { u: 'sec' } : {}),
  };
  return {
    id: `swap:${id}`,
    kind: 'swap',
    title: `Swap for ${x.n}`,
    body: '',
    sig: `pick:${to}`,
    accept: swapIn(id, alt),
  };
}
/** Swaps: for an exercise the person would rather avoid, only when there is an alternative. Alternatives work the same
 *  muscles (trainer.ts alternatives). A dismissed card stored from the old "This hurts" (signature `hurt:…`) never
 *  matches these signatures, so it is simply ignored. */
export function swaps(i: CoachInput): Card[] {
  const avoid = i.avoid ?? [],
    place = i.cfg.settings.progPlace === 'home' ? 'home' : 'gym',
    out: Card[] = [];
  for (const e of exercises(i.cfg)) {
    if (!avoids(e.n, avoid)) continue;
    const alt = alternatives(e.id, place, i.kit).find((x) => !inPlan(i.cfg, x.id) && !avoids(x.n, avoid)) ?? null;
    const altEx: Exercise | null = alt
      ? {
          id: alt.id,
          n: alt.n,
          sets: e.sets,
          lo: e.lo,
          hi: e.hi,
          w: null,
          step: alt.step,
          ...(alt.u ? { u: alt.u } : {}),
        }
      : null;
    if (!altEx) continue;
    // Exercises paired only by filling the same slot work similar muscles, not the same ones.
    const muscles = alt?.similar ? 'similar muscles' : 'the same muscles';
    // No "(Undo brings it back)" before anything is done: the Undo comes with the change (r1a #3).
    out.push({
      id: `swap:${e.id}`,
      kind: 'swap',
      title: `Swap ${e.n}?`,
      body: `You said you'd rather avoid this one. Swap it for ${altEx.n} from now on; it works ${muscles}.`,
      sig: `avoid:${altEx.id}`,
      accept: swapIn(e.id, altEx),
    });
  }
  return show(i, out);
}

/* ---------- a third set ---------- */
/** About how long a set takes with its rest, in minutes (splits.ts sessionMins). */
const SET_MINS = 2.75;
/**
 * Fix 4 (18 Dec, the workout audit; the owner chose the card): new lifters on Full body, 1 day start at 2 sets an
 * exercise, under the weekly floor. After two weeks of sessions on the split, one card offers a third set on the
 * session's first four lifts (the squat, press, hinge and pull). Nothing changes unless it's taken. "Not now" puts it
 * off for about a month; once each of the four has 3 sets or more, it doesn't come again.
 */
export function thirdSet(i: CoachInput): Card[] {
  if (i.level !== 'new' || i.split?.id !== 'fb1') return [];
  const from = i.split.from,
    lifts = [...i.days].filter((d) => d >= from && d <= i.today && liftedOn(i, d)).sort(),
    first = lifts[0];
  if (!first || lifts.length < 2 || diffD(i.today, first) < 14) return [];
  const key = i.cfg.order.find((k) => i.cfg.workouts[k]?.items.length),
    four = (key ? (i.cfg.workouts[key]?.items ?? []) : []).slice(0, 4).filter((e) => e.u !== 'sec');
  if (four.length < 4 || !four.some((e) => e.sets < 3)) return [];
  const ids = four.map((e) => e.id),
    weeks = Math.floor(diffD(i.today, first) / 7),
    more = Math.max(5, Math.round((four.filter((e) => e.sets < 3).length * SET_MINS) / 5) * 5);
  const card: Card = {
    id: 'sets',
    kind: 'sets',
    title: 'Ready for a third set?',
    body: `You've done ${numWord(weeks)} weeks of Full body. A third set on the ${list(four.map((e) => e.n.charAt(0).toLowerCase() + e.n.slice(1)))} takes about ${numWord(more)} more minutes.`,
    sig: `${Math.floor(weeks / 4)}`,
    label: 'Add a set',
    accept: (st) => {
      if (!key || !st.cfg.workouts[key]) return changed;
      const cfg = structuredClone(st.cfg),
        w = cfg.workouts[key];
      if (!w || !ids.every((id) => w.items.some((e) => e.id === id))) return changed;
      for (const e of w.items) if (ids.includes(e.id) && e.sets < 3) e.sets = 3;
      return {
        ok: true,
        cfg,
        store: st.store,
        undo: { cfg: { workouts: structuredClone(st.cfg.workouts) }, store: st.store },
        touches: { cfg: true, store: false },
      };
    },
  };
  return show(i, [card]);
}

/* ---------- freshen up ---------- */
/** Movements whose lifts are accessories (owner, 18 Dec 23:08): the main lifts stay so progress can be measured. */
const ACCESSORY: ReadonlySet<string> = new Set([
  'lateral',
  'reardelt',
  'biceps',
  'triceps',
  'calf',
  'calfbent',
  'fly',
  'kneeext',
  'kneeflex',
  'abduct',
  'trunk',
]);
/**
 * Freshen up (owner, 18 Dec 23:08, the recommended answer): in the first week of a new block (after the easier week),
 * one card offers to swap each accessory lift for the next one with the same movement (trainer.ts alternatives), at
 * the gym or at home as the plan is. Main lifts are kept. Nothing changes unless it's taken; "Not now" puts it off
 * until the next block.
 */
export function freshenUp(i: CoachInput): Card[] {
  // Ready-made splits only: "Your own" lifts were picked by the person.
  if (!i.split || i.split.id === 'own') return [];
  const bw = blockWeek(i.split.from, i.today, i.split.cadence ?? DEFAULT_CADENCE);
  if (bw.block < 2 || bw.week !== 1) return [];
  const place = i.place ?? (i.cfg.settings.progPlace === 'home' ? 'home' : 'gym'),
    taken = new Set(exercises(i.cfg).map((e) => e.id)),
    pairs: { from: Exercise; to: Exercise }[] = [];
  for (const e of exercises(i.cfg)) {
    if (!ACCESSORY.has(EXERCISES[e.id]?.pattern ?? '')) continue;
    const me = EXERCISES[e.id]?.pattern,
      alt = alternatives(e.id, place, i.kit).find(
        (x) => !x.similar && !taken.has(x.id) && EXERCISES[x.id]?.pattern === me,
      );
    if (!alt) continue;
    taken.add(alt.id);
    pairs.push({
      from: e,
      to: {
        id: alt.id,
        n: alt.n,
        sets: e.sets,
        lo: e.lo,
        hi: e.hi,
        w: null,
        step: alt.step,
        ...(alt.u ? { u: alt.u } : {}),
      },
    });
  }
  if (!pairs.length) return [];
  const card: Card = {
    id: 'freshen',
    kind: 'swap',
    title: 'Freshen up your accessory lifts?',
    body: `A new block starts this week. Swap ${freshList(pairs)}. Your main lifts stay the same, so you can see your progress.`,
    sig: bw.monday,
    label: 'Freshen up',
    accept: (st) => {
      let cfg = st.cfg;
      for (const p of pairs) {
        const r = swapIn(p.from.id, p.to)({ ...st, cfg });
        if (!r.ok) return changed;
        cfg = r.cfg;
      }
      // Taken: not offered again this block (it would offer the old lifts back).
      const store = structuredClone(st.store);
      store.dismissed.freshen = bw.monday;
      return {
        ok: true,
        cfg,
        store,
        undo: {
          cfg: { workouts: structuredClone(st.cfg.workouts), retired: structuredClone(st.cfg.retired) },
          store: structuredClone(st.store),
        },
        touches: { cfg: true, store: true },
      };
    },
  };
  return show(i, [card]);
}
/** "lateral raise for machine lateral raise, curl for preacher curl and 3 more". */
function freshList(pairs: readonly { from: Exercise; to: Exercise }[]): string {
  const low = (n: string): string => `${n.charAt(0).toLowerCase()}${n.slice(1)}`,
    shown = pairs.slice(0, 3).map((p) => `${low(p.from.n)} for ${low(p.to.n)}`),
    more = pairs.length - shown.length;
  return more > 0 ? `${shown.join(', ')} and ${numWord(more)} more` : list(shown);
}

/* ---------- all of them, dismissing and undo ---------- */
/** Every card: back after a break first, then swaps, progression, stalls, a lighter week and a third set. */
export const suggestions = (i: CoachInput): Card[] => [
  ...returnCard(i),
  ...swaps(i),
  ...progression(i),
  ...ladderCards(i),
  ...stall(i),
  ...lighterWeek(i),
  ...thirdSet(i),
  ...freshenUp(i),
];
/** Dismisses a card: it stays away while its signature is the same. Returns the new store and the one to put back. */
export function dismiss(store: CoachStore, card: Card): { store: CoachStore; undo: CoachStore } {
  const next = structuredClone(store);
  next.dismissed[card.id] = card.sig;
  return { store: next, undo: structuredClone(store) };
}
/** The plan and store with an accept undone. Check undoKey first, as for Phase I's stateKey. */
export function undoAccept(s: { cfg: Cfg; store: CoachStore }, undo: Undo): { cfg: Cfg; store: CoachStore } {
  if (!undo.cfg) return { cfg: s.cfg, store: structuredClone(undo.store) };
  const cfg = structuredClone(s.cfg),
    u = undo.cfg;
  if (u.workouts) cfg.workouts = structuredClone(u.workouts);
  if (u.order) cfg.order = [...u.order];
  if (u.retired) cfg.retired = structuredClone(u.retired);
  if (u.settings) Object.assign(cfg.settings, structuredClone(u.settings));
  if (u.history !== undefined) {
    const h = cfg as Cfg & { history?: unknown };
    if (u.history === null) delete h.history;
    else h.history = structuredClone(u.history);
  }
  if (u.exercise !== undefined) {
    if (u.exercise === null) delete cfg.exercise;
    else cfg.exercise = structuredClone(u.exercise);
  }
  if (u.schedule) cfg.schedule = structuredClone(u.schedule);
  if (u.trainer !== undefined) {
    if (u.trainer === null) delete cfg.trainer;
    else cfg.trainer = structuredClone(u.trainer);
  }
  return { cfg, store: structuredClone(undo.store) };
}
/** JSON with object keys in a fixed order, so the same value always gives the same text however it was built (as
 *  Phase I's stable() in history.ts, which isn't in the repo yet). */
export function stable(v: unknown): string {
  return JSON.stringify(v, (_, x: unknown) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(
          Object.entries(x as Record<string, unknown>).sort(([p], [q]) => (p < q ? -1 : p > q ? 1 : 0)),
        )
      : x,
  );
}
/** The current state of exactly the parts an undo would put back, as text. Keep it right after storing an accept;
 *  undo only while it is still the same, otherwise a later change would be undone too. Key order doesn't matter. */
export function undoKey(cfg: Cfg, store: CoachStore, undo: Undo): string {
  const u = undo.cfg ?? {},
    s = cfg.settings as unknown as Record<string, unknown>;
  return stable([
    u.workouts ? cfg.workouts : null,
    u.order ? cfg.order : null,
    u.retired ? cfg.retired : null,
    Object.keys(u.settings ?? {})
      .sort()
      .map((k) => [k, s[k]]),
    'history' in u ? ((cfg as Cfg & { history?: unknown }).history ?? null) : null,
    store,
    // Phase L4, last so the earlier parts read as before.
    ...('exercise' in u ? [cfg.exercise ?? null] : []),
    ...(u.schedule ? [cfg.schedule] : []),
    ...('trainer' in u ? [cfg.trainer ?? null] : []),
  ]);
}
