// Phase L4, prebuilt gym splits for 2 to 6 days a week, from the app's exercise library (programmes.ts EXERCISES), so
// a lift done before keeps its history and the swaps keep working. Each split has its sessions, the weekdays they
// usually fall on, and every exercise's sets, reps and rest by its job in the session. The research brief
// (notes/research/phaseL-research.md §1) gives the numbers; the split structures themselves are a common approach
// (coaching convention), not a research finding. Pure: nothing here reads the store or changes what it is given.
// General guidance for healthy adults, not personal advice.
import { EXERCISES, type Level, type Place } from './programmes.ts';
import type { Exercise, Workout } from './types.ts';

/* ---------- muscles ---------- */
export type Muscle =
  | 'chest'
  | 'back'
  | 'shoulders'
  | 'quads'
  | 'hamstrings'
  | 'glutes'
  | 'biceps'
  | 'triceps'
  | 'calves'
  | 'core';
export const MUSCLES: readonly Muscle[] = [
  'chest',
  'back',
  'shoulders',
  'quads',
  'hamstrings',
  'glutes',
  'biceps',
  'triceps',
  'calves',
  'core',
];
/** The big muscle groups whose weekly sets every split must land in its range. Arms, calves and core only stay at or
 *  below the cap: they get plenty of work from the big lifts. */
export const MAJOR: readonly Muscle[] = ['chest', 'back', 'shoulders', 'quads', 'hamstrings', 'glutes'];
/** The most weekly sets the app suggests for any muscle: more gave no extra benefit (research [6]). */
export const MAX_WEEKLY_SETS = 20;

const M = (primary: Muscle[], secondary: Muscle[] = []) => ({ primary, secondary });
/** What each library exercise works: the muscles doing most of the work, and those helping. A common approach to
 *  counting sets: a helping muscle counts half a set. */
const WORKS: Record<string, { primary: Muscle[]; secondary: Muscle[] }> = {
  squat: M(['quads', 'glutes']),
  gobletsquat: M(['quads', 'glutes']),
  hegoblet: M(['quads']),
  legpress: M(['quads'], ['glutes']),
  legpresshigh: M(['glutes'], ['quads', 'hamstrings']),
  legext: M(['quads']),
  deadlift: M(['hamstrings', 'glutes'], ['back']),
  rdl: M(['hamstrings'], ['glutes']),
  dbrdl: M(['hamstrings'], ['glutes']),
  dbrdllight: M(['hamstrings'], ['glutes']),
  slrdl: M(['hamstrings', 'glutes']),
  goodmorning: M(['hamstrings'], ['glutes']),
  hipthrust: M(['glutes'], ['hamstrings']),
  dbhipthrust: M(['glutes'], ['hamstrings']),
  bhipthrust: M(['glutes'], ['hamstrings']),
  slhipthrust: M(['glutes'], ['hamstrings']),
  backext: M(['glutes'], ['hamstrings']),
  pullthrough: M(['glutes'], ['hamstrings']),
  abduction: M(['glutes']),
  sideabd: M(['glutes']),
  bulgarian: M(['quads', 'glutes']),
  splitsquat: M(['quads', 'glutes']),
  revlunge: M(['quads', 'glutes']),
  walklunge: M(['quads', 'glutes']),
  stepup: M(['quads', 'glutes']),
  legcurl: M(['hamstrings']),
  seatedlegcurl: M(['hamstrings']),
  towelcurl: M(['hamstrings']),
  calf: M(['calves']),
  slcalf: M(['calves']),
  bench: M(['chest'], ['triceps', 'shoulders']),
  dbbench: M(['chest'], ['triceps', 'shoulders']),
  inclinedb: M(['chest'], ['shoulders', 'triceps']),
  cgdbbench: M(['triceps'], ['chest']),
  dip: M(['chest', 'triceps']),
  fly: M(['chest']),
  dbfly: M(['chest']),
  ohp: M(['shoulders'], ['triceps']),
  shoulderpress: M(['shoulders'], ['triceps']),
  latraise: M(['shoulders']),
  facepull: M(['shoulders'], ['back']),
  reardelt: M(['shoulders'], ['back']),
  bbrow: M(['back'], ['biceps']),
  seatedrow: M(['back'], ['biceps']),
  dbrow: M(['back'], ['biceps']),
  csrow: M(['back'], ['biceps']),
  latpull: M(['back'], ['biceps']),
  pullup: M(['back'], ['biceps']),
  pullorpull: M(['back'], ['biceps']),
  curl: M(['biceps']),
  hammer: M(['biceps']),
  pushdown: M(['triceps']),
  ohext: M(['triceps']),
  plank: M(['core']),
  sideplank: M(['core']),
  deadbug: M(['core']),
};
/** What an exercise works (none for an exercise added by hand). */
export const worksOf = (id: string): { primary: Muscle[]; secondary: Muscle[] } => {
  const w = Object.hasOwn(WORKS, id) ? WORKS[id] : undefined;
  return w ? { primary: [...w.primary], secondary: [...w.secondary] } : { primary: [], secondary: [] };
};
/** Heavy lower-body lifts: a session with one of these is a legs day for the cardio rules (cardio.ts). */
const HEAVY_LEGS = new Set([
  'squat',
  'gobletsquat',
  'legpress',
  'legpresshigh',
  'deadlift',
  'rdl',
  'dbrdl',
  'hipthrust',
  'dbhipthrust',
  'bhipthrust',
  'bulgarian',
  'splitsquat',
  'revlunge',
  'walklunge',
  'stepup',
]);
/** Whether a session has heavy lower-body work: a squat, hinge, leg press or lunge pattern. */
export const heavyLegs = (items: readonly { id: string }[]): boolean => items.some((e) => HEAVY_LEGS.has(e.id));

/* ---------- how each exercise is prescribed ---------- */
/** An exercise's job in the session: the main lift (first, heaviest), a muscle-building lift, or an accessory. */
export type Role = 'main' | 'hyp' | 'acc';
export type Aim = 'strength' | 'muscle' | 'general';
export interface Scheme {
  sets: number;
  lo: number;
  hi: number;
  /** Rest between sets, in seconds. */
  rest: number;
}
/**
 * Sets, reps and rest for an exercise's job (research §1.2, ACSM [7]):
 * - main lift: strength 4 × 3–6, 3 min rest; otherwise 6–10 reps with 2.5 min (2–3 min on heavy squats and deadlifts,
 *   a common approach); new lifters 8–12 reps with 2 min.
 * - muscle-building lift: 8–12 reps (inside 6–12), 90 s rest.
 * - accessory: 10–15 reps, 75 s rest (60–90 s, a common approach); a hold 30–45 seconds.
 * `sets` is the session's own number (the splits use 2 or 3, so the weekly sets stay in range whatever the aim); new
 * lifters keep every exercise to 3 sets at most (2–3 × 8–12).
 */
export function scheme(role: Role, sets: number, aim: Aim, level: Level, hold = false): Scheme {
  const n = level === 'new' ? Math.min(3, sets) : sets;
  if (hold) return { sets: n, lo: 30, hi: 45, rest: 60 };
  if (role === 'main') {
    if (level === 'new') return { sets: n, lo: 8, hi: 12, rest: 120 };
    if (aim === 'strength') return { sets: n, lo: 3, hi: 6, rest: 180 };
    return { sets: n, lo: 6, hi: 10, rest: 150 };
  }
  if (role === 'hyp') return { sets: n, lo: 8, hi: 12, rest: 90 };
  return { sets: n, lo: 10, hi: 15, rest: 75 };
}

/* ---------- the splits ---------- */
export type SplitKey = 'fb2' | 'fb3' | 'ppl3' | 'ul4' | 'ulppl5' | 'ppl6';
export const SPLIT_KEYS: readonly SplitKey[] = ['fb2', 'fb3', 'ppl3', 'ul4', 'ulppl5', 'ppl6'];
/** One exercise in a session: [library id, job, sets, home version if not the library's usual]. */
type It = [string, Role, number, string?];
export interface SplitSession {
  key: string;
  name: string;
  /** Mostly lower body: the app's "legs yesterday" check (plan.ts suggestion) reads it, as for the programmes. */
  lower: boolean;
  items: readonly It[];
}
export interface SplitDef {
  id: SplitKey;
  name: string;
  /** Sessions a week. */
  days: number;
  /** The weekdays they usually fall on (0 Sunday to 6 Saturday), as the research's layouts. */
  weekdays: readonly number[];
  /** The sessions, in the order they come round. A week of `days` sessions takes them in turn, so with three days and
   *  two sessions (Full body 3) it is A, B, A one week and B, A, B the next. */
  sessions: readonly SplitSession[];
  /** Weekly sets for each big muscle group, from the research's figure for this split (§1.6). */
  range: readonly [number, number];
  /** Who it suits, in a few words. */
  suits: string;
  /** Not offered first to new lifters. */
  notNew?: true;
}
const S = (key: string, name: string, lower: boolean, items: It[]): SplitSession => ({ key, name, lower, items });

// Full body A and B (research §1.6: squat, bench, row, a hinge, lateral raise / deadlift, overhead press, pulldown,
// lunges, arms). Each muscle twice a week on two days; Full body 3 takes the same two in turn (A, B, A then B, A, B).
// A leg curl stands in for A's Romanian deadlift, as B's deadlift is the week's hinge: with both, the glutes would get
// more than the range.
const FB_A = S('fba', 'Full body A', false, [
  ['squat', 'main', 3],
  ['bench', 'main', 3],
  ['seatedrow', 'hyp', 3],
  ['legcurl', 'acc', 3],
  ['latraise', 'acc', 2],
  ['plank', 'acc', 2],
]);
const FB_B = S('fbb', 'Full body B', false, [
  ['deadlift', 'main', 3],
  ['shoulderpress', 'hyp', 3],
  ['inclinedb', 'hyp', 3],
  ['latpull', 'hyp', 3, 'csrow'],
  ['revlunge', 'hyp', 3],
  ['curl', 'acc', 2],
  ['pushdown', 'acc', 2],
]);
// Push, pull, legs: each muscle once a week, so each session carries the whole week's work for its muscles (long
// sessions: the reason Full body 3 is suggested instead, research §1.6).
const PUSH = S('push', 'Push', false, [
  ['bench', 'main', 3],
  ['ohp', 'hyp', 3],
  ['inclinedb', 'hyp', 3],
  ['fly', 'acc', 3],
  ['dip', 'hyp', 2],
  ['latraise', 'acc', 3],
  ['pushdown', 'acc', 2],
]);
const PULL = S('pull', 'Pull', false, [
  ['bbrow', 'main', 3],
  ['pullorpull', 'hyp', 3, 'csrow'],
  ['seatedrow', 'hyp', 3],
  ['facepull', 'acc', 3],
  ['curl', 'acc', 3],
  ['hammer', 'acc', 2],
]);
const LEGS = S('legs', 'Legs', true, [
  ['squat', 'main', 3],
  ['rdl', 'hyp', 3],
  ['legpress', 'hyp', 3],
  ['legcurl', 'acc', 3],
  ['seatedlegcurl', 'acc', 3],
  ['walklunge', 'hyp', 2],
  ['hipthrust', 'hyp', 2],
  ['legext', 'acc', 2],
  ['calf', 'acc', 2],
]);
// Upper and lower, A and B (research §1.6).
const UP_A = S('upa', 'Upper A', false, [
  ['bench', 'main', 3],
  ['bbrow', 'hyp', 3],
  ['ohp', 'hyp', 3],
  ['latpull', 'hyp', 3, 'csrow'],
  ['fly', 'acc', 2],
  ['curl', 'acc', 2],
  ['pushdown', 'acc', 2],
]);
const LOW_A = S('lowa', 'Lower A', true, [
  ['squat', 'main', 3],
  ['rdl', 'hyp', 3],
  ['splitsquat', 'hyp', 2],
  ['legcurl', 'acc', 3],
  ['calf', 'acc', 3],
  ['plank', 'acc', 2],
]);
const UP_B = S('upb', 'Upper B', false, [
  ['inclinedb', 'main', 3],
  ['pullup', 'hyp', 3, 'dbrow'],
  ['shoulderpress', 'hyp', 3],
  ['seatedrow', 'hyp', 3, 'csrow'],
  ['dip', 'hyp', 2, 'dbbench'],
  ['latraise', 'acc', 3],
]);
const LOW_B = S('lowb', 'Lower B', true, [
  ['deadlift', 'main', 3],
  ['legpress', 'hyp', 3],
  ['walklunge', 'hyp', 2],
  ['seatedlegcurl', 'acc', 2],
  ['legext', 'acc', 2],
  ['calf', 'acc', 2],
]);
// The five-day mix: an upper and a lower day, then push, pull and legs (research §1.6).
const UP5 = S('up5', 'Upper', false, [
  ['bench', 'main', 3],
  ['bbrow', 'hyp', 3],
  ['shoulderpress', 'hyp', 2],
  ['latpull', 'hyp', 3, 'csrow'],
  ['fly', 'acc', 2],
  ['curl', 'acc', 2],
  ['pushdown', 'acc', 2],
]);
const LOW5 = S('low5', 'Lower', true, [
  ['squat', 'main', 3],
  ['rdl', 'hyp', 3],
  ['splitsquat', 'hyp', 2],
  ['legcurl', 'acc', 3],
  ['plank', 'acc', 2],
]);
const PUSH5 = S('push5', 'Push', false, [
  ['ohp', 'main', 3],
  ['inclinedb', 'hyp', 3],
  ['dip', 'hyp', 2, 'dbbench'],
  ['fly', 'acc', 2],
  ['latraise', 'acc', 3],
  ['ohext', 'acc', 2],
]);
const PULL5 = S('pull5', 'Pull', false, [
  ['pullorpull', 'main', 3],
  ['csrow', 'hyp', 3],
  ['facepull', 'acc', 3],
  ['hammer', 'acc', 2],
]);
const LEGS5 = S('legs5', 'Legs', true, [
  ['deadlift', 'main', 3],
  ['legpress', 'hyp', 3],
  ['walklunge', 'hyp', 2],
  ['seatedlegcurl', 'acc', 3],
  ['legext', 'acc', 2],
  ['calf', 'acc', 3],
]);
// Push, pull and legs twice a week: two versions of each, so the weeks vary.
const PUSH_A = S('pusha', 'Push A', false, [
  ['bench', 'main', 3],
  ['shoulderpress', 'hyp', 3],
  ['fly', 'acc', 2],
  ['latraise', 'acc', 2],
  ['pushdown', 'acc', 2],
]);
const PULL_A = S('pulla', 'Pull A', false, [
  ['bbrow', 'main', 3],
  ['latpull', 'hyp', 3, 'csrow'],
  ['facepull', 'acc', 2],
  ['curl', 'acc', 2],
]);
const LEGS_A = S('legsa', 'Legs A', true, [
  ['squat', 'main', 3],
  ['rdl', 'hyp', 3],
  ['legpress', 'hyp', 3],
  ['hipthrust', 'hyp', 3],
  ['legcurl', 'acc', 2],
  ['calf', 'acc', 2],
]);
const PUSH_B = S('pushb', 'Push B', false, [
  ['ohp', 'main', 3],
  ['inclinedb', 'hyp', 3],
  ['dip', 'hyp', 2, 'dbbench'],
  ['latraise', 'acc', 3],
  ['ohext', 'acc', 2],
]);
const PULL_B = S('pullb', 'Pull B', false, [
  ['pullorpull', 'main', 3],
  ['csrow', 'hyp', 3],
  ['reardelt', 'acc', 3],
  ['hammer', 'acc', 2],
]);
const LEGS_B = S('legsb', 'Legs B', true, [
  ['deadlift', 'main', 3],
  ['bulgarian', 'hyp', 3],
  ['seatedlegcurl', 'acc', 3],
  ['legext', 'acc', 2],
  ['calf', 'acc', 3],
]);

// Weekdays: 0 Sunday … 6 Saturday.
export const SPLITS: Readonly<Record<SplitKey, SplitDef>> = {
  fb2: {
    id: 'fb2',
    name: 'Full body 2',
    days: 2,
    weekdays: [1, 4],
    sessions: [FB_A, FB_B],
    range: [6, 10],
    suits: 'New lifters and busy weeks',
  },
  fb3: {
    id: 'fb3',
    name: 'Full body 3',
    days: 3,
    weekdays: [1, 3, 5],
    sessions: [FB_A, FB_B],
    range: [9, 15],
    suits: 'New lifters and those with some experience',
  },
  ppl3: {
    id: 'ppl3',
    name: 'Push, pull, legs 3',
    days: 3,
    weekdays: [1, 3, 5],
    sessions: [PUSH, PULL, LEGS],
    range: [10, 20],
    suits: 'People who like focused sessions',
  },
  ul4: {
    id: 'ul4',
    name: 'Upper/lower 4',
    days: 4,
    weekdays: [1, 2, 4, 5],
    sessions: [UP_A, LOW_A, UP_B, LOW_B],
    range: [10, 16],
    suits: 'Some experience',
  },
  ulppl5: {
    id: 'ulppl5',
    name: 'Upper/lower and push, pull, legs',
    days: 5,
    weekdays: [1, 2, 4, 5, 6],
    sessions: [UP5, LOW5, PUSH5, PULL5, LEGS5],
    range: [12, 20],
    suits: 'Some experience and five days',
    notNew: true,
  },
  ppl6: {
    id: 'ppl6',
    name: 'Push, pull, legs 6',
    days: 6,
    weekdays: [1, 2, 3, 4, 5, 6],
    sessions: [PUSH_A, PULL_A, LEGS_A, PUSH_B, PULL_B, LEGS_B],
    range: [10, 20],
    suits: 'Experienced lifters with six days',
    notNew: true,
  },
};

/** The split suggested for the days a week someone has (research §1.6): 2 Full body 2, 3 Full body 3 (Push, pull,
 *  legs 3 as the alternative), 4 Upper/lower 4, 5 the five-day mix, 6 Push, pull, legs 6. New lifters keep Full body 3
 *  above three days (ACSM: two to three days for novices [7]). */
export function splitForDays(days: number, level: Level = 'some'): SplitKey {
  const d = Math.min(6, Math.max(2, Math.round(Number.isFinite(days) ? days : 3)));
  if (d === 2) return 'fb2';
  if (d === 3 || level === 'new') return 'fb3';
  return d === 4 ? 'ul4' : d === 5 ? 'ulppl5' : 'ppl6';
}
/** Every split that fits a number of days: the suggestion first, then the alternatives with the same days. */
export function splitsForDays(days: number, level: Level = 'some'): SplitKey[] {
  const pick = splitForDays(days, level),
    d = Math.min(6, Math.max(2, Math.round(Number.isFinite(days) ? days : 3)));
  return [pick, ...SPLIT_KEYS.filter((k) => k !== pick && SPLITS[k].days === d)];
}

/** The library exercise at a place: its home version at home, when the library has one. */
export function atPlace(id: string, place: Place, home?: string): string {
  return place === 'home' ? (home ?? EXERCISES[id]?.home ?? id) : id;
}
export interface BuildOpts {
  aim?: Aim;
  level?: Level;
  place?: Place;
}
/** A session's workout: library names and weight steps, sets, reps and rest from each exercise's job. */
export function sessionWorkout(s: SplitSession, o: BuildOpts = {}): Workout {
  const aim = o.aim ?? 'general',
    level = o.level ?? 'some',
    place = o.place ?? 'gym';
  const seen = new Set<string>();
  const items = s.items.flatMap(([id, role, sets, home]): Exercise[] => {
    const use = atPlace(id, place, home);
    // At home two gym lifts can share a home version (two rows become one-arm rows): it is done once, as the logged
    // sets are kept by exercise.
    if (seen.has(use)) return [];
    seen.add(use);
    const e = EXERCISES[use] ?? EXERCISES[id],
      hold = !!e?.sec,
      sc = scheme(role, sets, aim, level, hold);
    return [
      {
        id: use,
        n: e?.n ?? use,
        sets: sc.sets,
        lo: sc.lo,
        hi: sc.hi,
        w: null,
        step: e?.step ?? 2.5,
        rest: sc.rest,
        ...(hold ? { u: 'sec' as const } : {}),
      },
    ];
  });
  // About two minutes a set with its rest, rounded to 5 minutes, at least 30 (only a guide for the planner).
  const sets = items.reduce((n, e) => n + e.sets, 0),
    mins = Math.max(30, Math.round((sets * 2.2) / 5) * 5);
  return { name: s.name, lower: s.lower, mins, items };
}
export interface BuiltSplit {
  workouts: Record<string, Workout>;
  order: string[];
  /** Workouts a week (settings.lifts). */
  lifts: number;
  /** The usual weekdays. */
  weekdays: number[];
}
/** The workouts a split writes into the plan, in the shape Pick a programme writes them. */
export function buildSplit(id: SplitKey, o: BuildOpts = {}): BuiltSplit | null {
  const def = Object.hasOwn(SPLITS, id) ? SPLITS[id] : undefined;
  if (!def) return null;
  const workouts: Record<string, Workout> = {};
  for (const s of def.sessions) workouts[s.key] = sessionWorkout(s, o);
  return { workouts, order: def.sessions.map((s) => s.key), lifts: def.days, weekdays: [...def.weekdays] };
}

/* ---------- weekly sets ---------- */
/**
 * Hard sets a week for each muscle, from workouts in their order and the number done a week: the order comes round in
 * turn, so each workout is done days ÷ workouts times a week on average. A muscle doing most of the work counts a whole
 * set, a helping one half (a common approach). Timed holds count as sets.
 */
export function weeklySets(
  workouts: Readonly<Record<string, Workout>>,
  order: readonly string[],
  perWeek: number,
): Record<Muscle, number> {
  const out = Object.fromEntries(MUSCLES.map((m) => [m, 0])) as Record<Muscle, number>,
    keys = order.filter((k) => workouts[k]);
  if (!keys.length || perWeek <= 0) return out;
  const each = perWeek / keys.length;
  for (const k of keys)
    for (const e of workouts[k]?.items ?? []) {
      const w = worksOf(e.id);
      for (const m of w.primary) out[m] += e.sets * each;
      for (const m of w.secondary) out[m] += (e.sets * each) / 2;
    }
  for (const m of MUSCLES) out[m] = Math.round(out[m] * 10) / 10;
  return out;
}
/** Weekly sets for a split as built. */
export function splitSets(id: SplitKey, o: BuildOpts = {}): Record<Muscle, number> {
  const b = buildSplit(id, o);
  return b ? weeklySets(b.workouts, b.order, b.lifts) : weeklySets({}, [], 0);
}

/* ---------- progression ---------- */
export type Next =
  | { kind: 'up'; w: number; by: number }
  | { kind: 'reps'; w: number | null }
  | { kind: 'hold'; w: number | null; why: 'below' }
  | { kind: 'start' };
/**
 * Double progression (research §1.3, ACSM [7]): each exercise has a rep range. When every planned set reached the top of
 * the range, the next session goes up 2 to 10% (at least the exercise's weight step, rounded to it), and the reps start
 * again from the bottom. The app asks for that two sessions running (`need`, as the coach's card and the rules on Train
 * say), so one good day doesn't bring a jump. When the reps fell below the range two sessions running, keep the weight
 * (or go a step lighter): a common approach. Otherwise aim for more reps at the same weight. `sessions` are the latest
 * first; each is the sets logged that day (weight and reps). This only suggests: the coach's card (coach.ts) is how a
 * heavier weight gets into the plan.
 */
export function nextLoad(
  e: Exercise,
  sessions: readonly (readonly { w?: number | null; r?: number }[])[],
  need = 2,
): Next {
  const done = (s: readonly { w?: number | null; r?: number }[] | undefined) => (s ?? []).filter((x) => (x.r ?? 0) > 0),
    last = done(sessions[0]);
  if (!last.length) return { kind: 'start' };
  const w = Math.max(0, ...last.map((s) => s.w ?? 0)) || null;
  const below = (s: readonly { r?: number }[]): boolean => s.some((x) => (x.r ?? 0) < e.lo);
  if (below(last) && below(done(sessions[1])) && done(sessions[1]).length) return { kind: 'hold', w, why: 'below' };
  // At the top: every planned set at the top of the range, at the same weight, `need` sessions running.
  const top = (s: readonly { w?: number | null; r?: number }[]): boolean =>
    s.length >= e.sets && s.slice(0, e.sets).every((x) => (x.r ?? 0) >= e.hi && (x.w ?? 0) === (w ?? 0));
  const recent = sessions.slice(0, need).map(done);
  if (recent.length < need || !recent.every(top) || w == null || e.u === 'sec') return { kind: 'reps', w };
  const step = Math.max(e.step, 0);
  if (!step) return { kind: 'reps', w };
  // +2% to +10%, as a whole number of steps: at least one step, never more than 10% unless one step is more.
  const most = Math.max(step, Math.floor((w * 0.1) / step) * step),
    want = Math.min(most, Math.max(step, Math.ceil((w * 0.02) / step) * step)),
    up = Math.round((w + want) * 100) / 100;
  return { kind: 'up', w: up, by: Math.round(want * 100) / 100 };
}
