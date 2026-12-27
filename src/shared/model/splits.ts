// Phase L4, prebuilt gym splits for 2 to 6 days a week, from the app's exercise library (library.ts EXERCISES), so
// a lift done before keeps its history and the swaps keep working. Each split has its sessions, the weekdays they
// usually fall on, and every exercise's sets, reps and rest by its job in the session. The research brief
// (notes/research/phaseL-research.md §1) gives the numbers; the split structures themselves are a common approach
// (coaching convention), not a research finding. Pure: nothing here reads the store or changes what it is given.
// General guidance for healthy adults, not personal advice.
import {
  allowedAt,
  bandOf,
  EXERCISES,
  type Equip,
  type Ex,
  HOME_ORDER,
  HOME_STANDIN,
  type HomeKit,
  LADDERS,
  LIBRARY_IDS,
  ladderOf,
  type Level,
  type Pattern,
  type Place,
  STARTS,
} from './library.ts';
import type { Exercise, Workout } from './types.ts';

/* ---------- muscles ---------- */
export type Muscle =
  | 'chest'
  | 'back'
  | 'shoulders'
  | 'rear'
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
  'rear',
  'quads',
  'hamstrings',
  'glutes',
  'biceps',
  'triceps',
  'calves',
  'core',
];
/** A muscle in words, capitalised: "Chest", "Rear shoulders". */
export const muscleName = (m: Muscle): string =>
  m === 'rear' ? 'Rear shoulders' : m.charAt(0).toUpperCase() + m.slice(1);
/** The big muscle groups whose weekly sets every split must land in its range. Arms, rear shoulders, calves and core
 *  only stay at or below the cap. "Shoulders" is the front and sides; the rear shoulders are counted apart (fix 13,
 *  18 Dec: three jobs, and one count hid the gap at the back). */
export const MAJOR: readonly Muscle[] = ['chest', 'back', 'shoulders', 'quads', 'hamstrings', 'glutes'];
/** The most weekly sets the app suggests for any muscle: more gave no extra benefit (research [6]). */
export const MAX_WEEKLY_SETS = 20;

const M = (primary: Muscle[], secondary: Muscle[] = []) => ({ primary, secondary });
/** What each library exercise works: the muscles doing most of the work, and those helping. A common approach to
 *  counting sets: a helping muscle counts half a set. Squats and lunges count half a set for the glutes (fix 13, the
 *  workout audit: counted in full, glutes topped almost every split). */
const WORKS: Record<string, { primary: Muscle[]; secondary: Muscle[] }> = {
  squat: M(['quads'], ['glutes']),
  gobletsquat: M(['quads'], ['glutes']),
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
  bulgarian: M(['quads'], ['glutes']),
  splitsquat: M(['quads'], ['glutes']),
  revlunge: M(['quads'], ['glutes']),
  walklunge: M(['quads'], ['glutes']),
  stepup: M(['quads'], ['glutes']),
  legcurl: M(['hamstrings']),
  seatedlegcurl: M(['hamstrings']),
  towelcurl: M(['hamstrings']),
  calf: M(['calves']),
  slcalf: M(['calves']),
  seatedcalf: M(['calves']),
  bentcalf: M(['calves']),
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
  facepull: M(['rear'], ['back']),
  reardelt: M(['rear'], ['back']),
  bbrow: M(['back'], ['biceps']),
  seatedrow: M(['back'], ['biceps']),
  dbrow: M(['back'], ['biceps']),
  csrow: M(['back'], ['biceps']),
  latpull: M(['back'], ['biceps']),
  pullup: M(['back'], ['biceps']),
  asstpullup: M(['back'], ['biceps']),
  curl: M(['biceps']),
  hammer: M(['biceps']),
  pushdown: M(['triceps']),
  ohext: M(['triceps']),
  plank: M(['core']),
  sideplank: M(['core']),
  deadbug: M(['core']),
  // Fix 8 (18 Dec): the machine lifts.
  chestpress: M(['chest'], ['triceps', 'shoulders']),
  machinepress: M(['shoulders'], ['triceps']),
  hipthrustm: M(['glutes'], ['hamstrings']),
  smithsplit: M(['quads'], ['glutes']),
  machinelat: M(['shoulders']),
  preacher: M(['biceps']),
  pecdeck: M(['chest']),
  revpecdeck: M(['rear'], ['back']),
  machinerow: M(['back'], ['biceps']),
  hacksquat: M(['quads'], ['glutes']),
  // Home-kit plan (20 Dec): the bodyweight ladders and the home kit's weights, bands and rucksack.
  wallpush: M(['chest'], ['triceps', 'shoulders']),
  inclinepush: M(['chest'], ['triceps', 'shoulders']),
  kneepush: M(['chest'], ['triceps', 'shoulders']),
  pushup: M(['chest'], ['triceps', 'shoulders']),
  slowpush: M(['chest'], ['triceps', 'shoulders']),
  feetpush: M(['chest'], ['triceps', 'shoulders']),
  archerpush: M(['chest'], ['triceps', 'shoulders']),
  floorpress: M(['chest'], ['triceps', 'shoulders']),
  bandpush: M(['chest'], ['triceps', 'shoulders']),
  cgkneepush: M(['triceps'], ['chest']),
  cgpush: M(['triceps'], ['chest']),
  bandext: M(['triceps']),
  pikepush: M(['shoulders'], ['triceps']),
  feetpike: M(['shoulders'], ['triceps']),
  standpress: M(['shoulders'], ['triceps']),
  kbpress: M(['shoulders'], ['triceps']),
  bandpress: M(['shoulders'], ['triceps']),
  sitstand: M(['quads'], ['glutes']),
  bwsquat: M(['quads'], ['glutes']),
  slowsquat: M(['quads'], ['glutes']),
  rucksquat: M(['quads'], ['glutes']),
  splitsup: M(['quads'], ['glutes']),
  bwsplit: M(['quads'], ['glutes']),
  bwlunge: M(['quads'], ['glutes']),
  bwstepup: M(['quads'], ['glutes']),
  bwbulgarian: M(['quads'], ['glutes']),
  shrimpwall: M(['quads'], ['glutes']),
  shrimp: M(['quads'], ['glutes']),
  slsitstand: M(['quads'], ['glutes']),
  bridge: M(['glutes'], ['hamstrings']),
  slbridge: M(['glutes'], ['hamstrings']),
  bwhipthrust: M(['glutes'], ['hamstrings']),
  bwslhipthrust: M(['glutes'], ['hamstrings']),
  dbbridge: M(['glutes'], ['hamstrings']),
  bwslrdl: M(['hamstrings', 'glutes']),
  kbrdl: M(['hamstrings'], ['glutes']),
  ruckrdl: M(['hamstrings'], ['glutes']),
  bandrdl: M(['hamstrings'], ['glutes']),
  slowcurl: M(['hamstrings']),
  sltowelcurl: M(['hamstrings']),
  towelrow: M(['back'], ['biceps']),
  hang: M(['back'], ['biceps']),
  negpull: M(['back'], ['biceps']),
  chinup: M(['back'], ['biceps']),
  kbrow: M(['back'], ['biceps']),
  ruckrow: M(['back'], ['biceps']),
  bandrow: M(['back'], ['biceps']),
  yraise: M(['rear'], ['back']),
  bandapart: M(['rear'], ['back']),
  calf2sup: M(['calves']),
  calf2: M(['calves']),
  calf1: M(['calves']),
  slowcalf1: M(['calves']),
  bentcalf2: M(['calves']),
  bentcalf1: M(['calves']),
  hollow: M(['core']),
  hangknee: M(['core']),
  bandraise: M(['shoulders']),
  bandcurl: M(['biceps']),
  ruckcurl: M(['biceps']),
  // Team and Racket sport (22 Dec): side lunges as the other lunges; outward shoulder turns as the rear shoulders.
  gobletside: M(['quads'], ['glutes']),
  bwside: M(['quads'], ['glutes']),
  sidesup: M(['quads'], ['glutes']),
  pallof: M(['core']),
  cableer: M(['rear']),
  dber: M(['rear']),
  bander: M(['rear']),
};
/** Library exercises the weekly sets don't count (the team-racket plan Q8): the inner thighs, which no muscle in the
 *  list fits. They are left out of WORKS on purpose. */
export const NOT_COUNTED: ReadonlySet<string> = new Set(['adduction', 'sideadd']);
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
  'hacksquat',
  'smithsplit',
  'hipthrustm',
  // Home-kit plan, owner's answer 6: at home the squat, one-leg and hinge lifts count as legs whatever the load;
  // bridges, calf raises, sliding curls and abduction do not.
  'sitstand',
  'bwsquat',
  'slowsquat',
  'rucksquat',
  'splitsup',
  'bwsplit',
  'bwlunge',
  'bwstepup',
  'bwbulgarian',
  'shrimpwall',
  'shrimp',
  'slsitstand',
  'bwslrdl',
  'kbrdl',
  'ruckrdl',
  'bandrdl',
  // Team and Racket sport (22 Dec): the side lunges, with a weight or without, are leg work like the other lunges.
  'gobletside',
  'bwside',
  'sidesup',
]);
/** Whether a session has heavy lower-body work: a squat, hinge, leg press or lunge pattern. */
export const heavyLegs = (items: readonly { id: string }[]): boolean => items.some((e) => HEAVY_LEGS.has(e.id));
/** For each of `n` days in session order, whether its session can be a heavy legs one (C6, shared with legsDays). With
 *  fewer sessions than days (Full body 3), the sessions take turns, so over enough weeks each day takes every session
 *  the rotation brings to it, and a day counts when any of them is. */
export function legsPositions(sessions: readonly (readonly { id: string }[])[], n: number): boolean[] {
  const k = sessions.length;
  if (!k) return Array.from({ length: n }, () => false);
  return Array.from({ length: n }, (_, i) => {
    for (let w = 0; w < k; w++) if (heavyLegs(sessions[(w * n + i) % k] ?? [])) return true;
    return false;
  });
}

/* ---------- how each exercise is prescribed ---------- */
/** An exercise's job in the session: the main lift (first, heaviest), a muscle-building lift, or an accessory. */
export type Role = 'main' | 'hyp' | 'acc';
/** "run" (19 Dec, "Help my running"): general fitness reps and sets, with the runner check (runnerCheck). */
export type Aim = 'strength' | 'muscle' | 'general' | 'run';
/** "Help with a sport" (21 Dec): the aim stays 'run', with the sport asked after it. None stored is Running, so an
 *  answer from "Help my running" reads as Running and builds as it always did. */
export type AimSport = 'run' | 'cycle' | 'team' | 'racket' | 'other';
export const AIM_SPORTS: readonly AimSport[] = ['run', 'cycle', 'team', 'racket', 'other'];
/** A sport from anywhere: a known one, else undefined. */
export const cleanSport = (v: unknown): AimSport | undefined =>
  (AIM_SPORTS as readonly unknown[]).includes(v) ? (v as AimSport) : undefined;
/** A sport as stored with an aim: only with the sport aim, and Running (the default) as none. */
export const storedSport = (aim: unknown, v: unknown): Exclude<AimSport, 'run'> | undefined => {
  const s = cleanSport(v);
  return aim === 'run' && s && s !== 'run' ? s : undefined;
};
export interface Scheme {
  sets: number;
  lo: number;
  hi: number;
  /** Rest between sets, in seconds. */
  rest: number;
}
/**
 * Reps and rest for an exercise's job (exercise reference, Agreed rules "Rep ranges"; 16 Dec):
 * - main lift: strength 3–6 (new lifters 5–8), 3 min rest; muscle 6–10; general 8–12; 2.5 min (new lifters 2 min).
 * - muscle-building lift (multi-joint): strength 6–10, otherwise 8–12; 2 min rest.
 * - accessory (single-joint): 10–15, 1 min 30 s.
 * - a hold: 30–45 seconds, 1 min.
 * `sets` is the session's own number; the whole split is then tuned to the weekly sets for the person's level and aim
 * (tuneSets). New lifters keep every exercise to 3 sets at most.
 */
/** The barbell lifts that take strength reps (3–6) as a main lift (fix 6: the agreed rule says "on big lifts"; a
 *  dumbbell press or a pulldown as the session's first lift takes 6–10). */
const BARBELL = new Set(['squat', 'bench', 'deadlift', 'ohp', 'bbrow']);
export function scheme(role: Role, sets: number, aim: Aim, level: Level, hold = false, id = ''): Scheme {
  // New lifters, and those back after a break or 65 and over, take the moderate reps and at most 3 sets an exercise
  // (fix 12, 18 Dec).
  const easy = level === 'new' || level === 'back',
    n = easy ? Math.min(3, sets) : sets;
  if (hold) return { sets: n, lo: 30, hi: 45, rest: 60 };
  if (role === 'main' && aim === 'strength' && id && !BARBELL.has(id) && !easy)
    return { sets: n, lo: 6, hi: 10, rest: 150 };
  if (role === 'main') {
    if (aim === 'strength') return easy ? { sets: n, lo: 5, hi: 8, rest: 150 } : { sets: n, lo: 3, hi: 6, rest: 180 };
    const rest = easy ? 120 : 150;
    return aim === 'muscle' && !easy ? { sets: n, lo: 6, hi: 10, rest } : { sets: n, lo: 8, hi: 12, rest };
  }
  if (role === 'hyp')
    return {
      sets: n,
      lo: aim === 'strength' && !easy ? 6 : 8,
      hi: aim === 'strength' && !easy ? 10 : 12,
      rest: 120,
    };
  return { sets: n, lo: 10, hi: 15, rest: 90 };
}

/** Simpler versions of the barbell lifts for new lifters at the gym (research §1.7, §7.15: stable, easy to learn;
 *  the barbell lift is one swap away). Each swap keeps the same muscles and the same legs-day pattern. */
const NEW_SWAP: Readonly<Record<string, string>> = {
  squat: 'gobletsquat',
  deadlift: 'dbrdl',
  rdl: 'dbrdl',
  // Fix 10 (18 Dec, research §7.15's first rung): the chest press machine, the pulldown, a pushdown, the split squat
  // and the dumbbell hip thrust.
  bench: 'chestpress',
  bbrow: 'dbrow',
  ohp: 'shoulderpress',
  pullup: 'latpull',
  dip: 'pushdown',
  walklunge: 'splitsquat',
  hipthrust: 'dbhipthrust',
};

/** Weekly hard sets for each big muscle by experience (Agreed rules "Sets per muscle a week"): what the app aims for,
 *  and the most it ever proposes. New lifters stand at 2 sets an exercise (Fable's review: no silent step-up; more
 *  only through a card the person accepts). A muscle aim aims for the top of the usual band. */
export const SET_BANDS: Readonly<Record<Level, { aim: number; muscleAim: number; cap: number; perExercise: number }>> =
  {
    new: { aim: 6, muscleAim: 6, cap: 10, perExercise: 2 },
    // Back after three months or more off, or 65 and over (fix 12, the agreed rule): 6 to 8, at most 12.
    back: { aim: 6, muscleAim: 8, cap: 12, perExercise: 3 },
    some: { aim: 10, muscleAim: 12, cap: 16, perExercise: 4 },
    experienced: { aim: 12, muscleAim: 14, cap: 20, perExercise: 4 },
  };
/** From this age, "Some" and "Lots" plans start gentler (fix 12, the agreed rule). */
export const OLDER = 65;
/**
 * The level a plan is built at (owner, 19 Dec): at 65 and over, from the birth date set-up already has (never asked
 * again), "Some" and "Lots" use the gentler start, about 6–8 hard sets a muscle and at most 12. "New" is gentler
 * already. The person's own answer is kept as given.
 */
export function liftLevel(level: Level, age: number | null | undefined): Level {
  return age != null && age >= OLDER && (level === 'some' || level === 'experienced') ? 'back' : level;
}
/** The most hard sets in one session (research A: 12–20). */
export const SESSION_SET_CAP = 20;
/** About how long a session takes: 2.75 minutes a set with its rest, and 8 minutes to warm up (research A, §1.10),
 *  to the nearest 5 minutes. Home-kit plan section 7: a set done on each side in turn takes half a set's time more
 *  (`side`: the sets of per-side exercises, counted only in a plan built from the home kit). */
export const sessionMins = (sets: number, side = 0): number =>
  Math.max(20, Math.round((sets * 2.75 + side * 1.375 + 8) / 5) * 5);
/** An exercise done one side at a time ("(per leg)", "(per arm)", "(per side)"). */
export const perSide = (n: string): boolean => /\(per (leg|arm|side)\)/.test(n);

/* ---------- the splits ---------- */
export type SplitKey = 'fb1' | 'fb2' | 'fb3' | 'ulfb3' | 'ppl3' | 'ul4' | 'ulppl5' | 'ppl6';
export const SPLIT_KEYS: readonly SplitKey[] = ['fb1', 'fb2', 'fb3', 'ulfb3', 'ppl3', 'ul4', 'ulppl5', 'ppl6'];
/** One exercise in a session: [library id, job, sets, home version if not the library's usual]. */
type It = [string, Role, number, string?];
export interface SplitSession {
  key: string;
  name: string;
  /** Mostly lower body: the app's "legs yesterday" check (plan.ts suggestion) reads it. */
  lower: boolean;
  items: readonly It[];
  /** For a strength aim, where it differs (fix 6, 18 Dec): the session that brings each main lift round twice a week
   *  (research A: strength responds to frequency). */
  strength?: readonly It[];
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
const S = (key: string, name: string, lower: boolean, items: It[], strength?: It[]): SplitSession => ({
  key,
  name,
  lower,
  items,
  ...(strength ? { strength } : {}),
});

// Full body A and B (research §1.6: squat, bench, row, a hinge, lateral raise / deadlift, overhead press, pulldown,
// lunges, arms). Each muscle twice a week on two days; Full body 3 takes the same two in turn (A, B, A then B, A, B).
// A leg curl stands in for A's Romanian deadlift, as B's deadlift is the week's hinge: with both, the glutes would get
// more than the range.
// Fix 5 (18 Dec, the workout audit): B adds a chest-supported row and keeps the overhead press short, so the week
// pulls about as much as it presses and the chest still comes twice a week; A has a face pull for the rear shoulders.
const FB_A = S('fba', 'Full body A', false, [
  ['squat', 'main', 3],
  ['bench', 'main', 3],
  ['seatedrow', 'hyp', 3],
  ['legcurl', 'acc', 3],
  ['latraise', 'acc', 2],
  ['facepull', 'acc', 2],
  ['plank', 'acc', 2],
]);
const FB_B = S(
  'fbb',
  'Full body B',
  false,
  [
    ['deadlift', 'main', 3],
    ['inclinedb', 'hyp', 3],
    ['latpull', 'hyp', 3, 'dbrow'],
    ['revlunge', 'hyp', 3],
    ['csrow', 'hyp', 3],
    ['shoulderpress', 'hyp', 2],
    ['curl', 'acc', 2],
  ],
  // Strength: the squat on both days, a press on both (bench on A, overhead on B, with an incline press so the chest
  // still comes twice), the deadlift after the squat.
  [
    ['squat', 'main', 3],
    ['ohp', 'main', 3],
    ['deadlift', 'main', 2],
    ['latpull', 'hyp', 3, 'dbrow'],
    ['inclinedb', 'hyp', 2],
    ['facepull', 'acc', 2],
  ],
);
// Full body 1 (research §1.8, H; 16 Dec): one real session a week, which can hold strength; a squat, a hinge, a press,
// a pull and a row, then a little for the shoulders and trunk (15–18 sets).
const FB_1 = S('fb1s', 'Full body', false, [
  ['squat', 'main', 3],
  ['bench', 'main', 3],
  ['rdl', 'hyp', 3],
  ['latpull', 'hyp', 3, 'csrow'],
  ['shoulderpress', 'hyp', 2],
  ['seatedrow', 'hyp', 2],
  ['facepull', 'acc', 2],
  ['plank', 'acc', 2],
]);
// Upper, lower, full body (16 Dec): the programme of that name brought over as a split (splits review C), with a split
// id and session keys of its own, as Fable's review asked: the programme's "ulf3" and its workouts stay as they are for
// anyone on it. Upper and lower once a week, then a full-body day; the leg extension left out (research A: 5–8
// exercises a session), and a leg curl in place of the hammer curl on the full-body day, so every big muscle is
// trained twice a week (research [3]). Not offered first to new lifters: it was "once you know the lifts".
const ULF_U = S('ulfbu', 'Upper', false, [
  ['bench', 'main', 3],
  ['latpull', 'hyp', 3, 'csrow'],
  ['seatedrow', 'hyp', 3],
  ['shoulderpress', 'hyp', 2],
  ['latraise', 'acc', 2],
  ['facepull', 'acc', 2],
  ['curl', 'acc', 2],
  ['pushdown', 'acc', 2],
]);
const ULF_L = S('ulfbl', 'Lower', true, [
  ['squat', 'main', 3],
  ['rdl', 'hyp', 3],
  ['revlunge', 'hyp', 2],
  ['hipthrust', 'hyp', 2],
  ['legcurl', 'acc', 2],
  ['calf', 'acc', 3],
  ['deadbug', 'acc', 2],
]);
const ULF_F = S(
  'ulfbf',
  'Full body',
  false,
  [
    ['legpress', 'hyp', 3],
    ['inclinedb', 'hyp', 3],
    ['latpull', 'hyp', 3, 'csrow'],
    ['hipthrust', 'hyp', 2],
    ['legcurl', 'acc', 2],
    ['latraise', 'acc', 2],
    ['plank', 'acc', 2],
    ['ohext', 'acc', 2],
  ],
  // Strength: the squat and bench a second time.
  [
    ['squat', 'main', 3],
    ['bench', 'main', 3],
    ['latpull', 'hyp', 3, 'csrow'],
    ['hipthrust', 'hyp', 2],
    ['legcurl', 'acc', 2],
    ['plank', 'acc', 2],
  ],
);
// Push, pull, legs: each muscle once a week, so each session carries the whole week's work for its muscles (long
// sessions: the reason Full body 3 is suggested instead, research §1.6).
// Fix 11 (18 Dec): chest at 8 direct sets in the session (no fly; research A spreads above 8–10). Fix 9: a trunk
// exercise on Pull. Fix 14: multi-joint lifts before single-joint ones.
const PUSH = S('push', 'Push', false, [
  ['bench', 'main', 3],
  ['ohp', 'hyp', 3],
  ['inclinedb', 'hyp', 3],
  ['dip', 'hyp', 2],
  ['latraise', 'acc', 3],
  ['pushdown', 'acc', 2],
]);
const PULL = S('pull', 'Pull', false, [
  ['bbrow', 'main', 3],
  ['latpull', 'hyp', 3, 'csrow'],
  ['seatedrow', 'hyp', 3],
  ['facepull', 'acc', 3],
  ['curl', 'acc', 3],
  ['hammer', 'acc', 2],
  ['plank', 'acc', 2],
]);
// Seven exercises (research A: 5–8 a session); one leg curl, after the multi-joint lifts.
const LEGS = S('legs', 'Legs', true, [
  ['squat', 'main', 3],
  ['rdl', 'hyp', 3],
  ['legpress', 'hyp', 3],
  ['walklunge', 'hyp', 2],
  ['hipthrust', 'hyp', 2],
  ['legcurl', 'acc', 3],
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
// Fix 5: a face pull on Upper B. Fix 9: a trunk exercise on Lower B too.
const UP_B = S(
  'upb',
  'Upper B',
  false,
  [
    ['inclinedb', 'main', 3],
    ['pullup', 'hyp', 3, 'dbrow'],
    ['shoulderpress', 'hyp', 3],
    ['seatedrow', 'hyp', 3, 'csrow'],
    ['dip', 'hyp', 2, 'dbbench'],
    ['latraise', 'acc', 3],
    ['facepull', 'acc', 2],
  ],
  // Strength: the bench a second time, with the overhead press.
  [
    ['bench', 'main', 3],
    ['pullup', 'hyp', 3, 'dbrow'],
    ['ohp', 'main', 3],
    ['seatedrow', 'hyp', 3, 'csrow'],
    ['facepull', 'acc', 2],
  ],
);
const LOW_B = S(
  'lowb',
  'Lower B',
  true,
  [
    ['deadlift', 'main', 3],
    ['legpress', 'hyp', 3],
    ['walklunge', 'hyp', 2],
    ['seatedlegcurl', 'acc', 2],
    ['legext', 'acc', 2],
    ['calf', 'acc', 2],
    ['deadbug', 'acc', 2],
  ],
  // Strength: the squat a second time, then the deadlift.
  [
    ['squat', 'main', 3],
    ['deadlift', 'main', 2],
    ['walklunge', 'hyp', 2],
    ['seatedlegcurl', 'acc', 2],
    ['deadbug', 'acc', 2],
  ],
);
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
const PUSH5 = S(
  'push5',
  'Push',
  false,
  [
    ['ohp', 'main', 3],
    ['inclinedb', 'hyp', 3],
    ['dip', 'hyp', 2, 'dbbench'],
    ['fly', 'acc', 2],
    ['latraise', 'acc', 3],
    ['ohext', 'acc', 2],
  ],
  // Strength: the bench a second time.
  [
    ['bench', 'main', 3],
    ['ohp', 'main', 3],
    ['dip', 'hyp', 2],
    ['latraise', 'acc', 3],
  ],
);
const PULL5 = S('pull5', 'Pull', false, [
  ['latpull', 'main', 3, 'dbrow'],
  ['csrow', 'hyp', 3],
  ['facepull', 'acc', 3],
  ['curl', 'acc', 2],
  ['hammer', 'acc', 2],
]);
const LEGS5 = S(
  'legs5',
  'Legs',
  true,
  [
    ['deadlift', 'main', 3],
    ['legpress', 'hyp', 3],
    ['walklunge', 'hyp', 2],
    ['seatedlegcurl', 'acc', 3],
    ['legext', 'acc', 2],
    ['calf', 'acc', 3],
  ],
  // Strength: the squat a second time, then the deadlift.
  [
    ['squat', 'main', 3],
    ['deadlift', 'main', 2],
    ['walklunge', 'hyp', 2],
    ['seatedlegcurl', 'acc', 3],
    ['calf', 'acc', 3],
  ],
);
// Push, pull and legs twice a week: two versions of each, so the weeks vary.
const PUSH_A = S('pusha', 'Push A', false, [
  ['bench', 'main', 3],
  ['shoulderpress', 'hyp', 3],
  ['fly', 'acc', 2],
  ['latraise', 'acc', 2],
  ['pushdown', 'acc', 2],
]);
// Pull A's row is chest-supported: Legs A (squat and Romanian deadlift) comes the next day.
const PULL_A = S('pulla', 'Pull A', false, [
  ['csrow', 'main', 3],
  ['latpull', 'hyp', 3, 'dbrow'],
  ['facepull', 'acc', 2],
  ['curl', 'acc', 2],
  ['deadbug', 'acc', 2],
]);
const LEGS_A = S('legsa', 'Legs A', true, [
  ['squat', 'main', 3],
  ['rdl', 'hyp', 3],
  ['legpress', 'hyp', 3],
  ['hipthrust', 'hyp', 3],
  ['legcurl', 'acc', 2],
  ['calf', 'acc', 2],
]);
const PUSH_B = S(
  'pushb',
  'Push B',
  false,
  [
    ['ohp', 'main', 3],
    ['inclinedb', 'hyp', 3],
    ['dip', 'hyp', 2, 'dbbench'],
    ['latraise', 'acc', 3],
    ['ohext', 'acc', 2],
  ],
  // Strength: the bench a second time.
  [
    ['bench', 'main', 3],
    ['ohp', 'main', 3],
    ['dip', 'hyp', 2],
    ['latraise', 'acc', 3],
  ],
);
const PULL_B = S('pullb', 'Pull B', false, [
  ['latpull', 'main', 3, 'dbrow'],
  ['bbrow', 'hyp', 3],
  ['reardelt', 'acc', 3],
  ['hammer', 'acc', 2],
  ['plank', 'acc', 2],
]);
const LEGS_B = S(
  'legsb',
  'Legs B',
  true,
  [
    ['deadlift', 'main', 3],
    ['bulgarian', 'hyp', 3],
    ['seatedlegcurl', 'acc', 3],
    ['legext', 'acc', 2],
    ['calf', 'acc', 3],
  ],
  // Strength: the squat a second time, then the deadlift.
  [
    ['squat', 'main', 3],
    ['deadlift', 'main', 2],
    ['bulgarian', 'hyp', 3],
    ['seatedlegcurl', 'acc', 3],
  ],
);

// Weekdays: 0 Sunday … 6 Saturday.
export const SPLITS: Readonly<Record<SplitKey, SplitDef>> = {
  fb1: {
    id: 'fb1',
    name: 'Full body, 1 day',
    days: 1,
    weekdays: [6],
    sessions: [FB_1],
    range: [3, 8],
    suits: 'One day a week',
  },
  fb2: {
    id: 'fb2',
    name: 'Full body, 2 days',
    days: 2,
    weekdays: [1, 4],
    sessions: [FB_A, FB_B],
    range: [6, 10],
    suits: 'New lifters and busy weeks',
  },
  fb3: {
    id: 'fb3',
    name: 'Full body, 3 days',
    days: 3,
    weekdays: [1, 3, 5],
    sessions: [FB_A, FB_B],
    range: [9, 15],
    suits: 'New lifters and those with some experience',
  },
  ulfb3: {
    id: 'ulfb3',
    name: 'Upper, lower, full body',
    days: 3,
    weekdays: [1, 3, 5],
    sessions: [ULF_U, ULF_L, ULF_F],
    range: [10, 16],
    suits: 'Some experience and three days',
    notNew: true,
  },
  ppl3: {
    id: 'ppl3',
    name: 'Push, pull, legs, 3 days',
    days: 3,
    weekdays: [1, 3, 5],
    sessions: [PUSH, PULL, LEGS],
    range: [10, 20],
    suits: 'People who like focused sessions',
  },
  ul4: {
    id: 'ul4',
    name: 'Upper/lower, 4 days',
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
    name: 'Push, pull, legs, 6 days',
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
  const d = Math.min(6, Math.max(1, Math.round(Number.isFinite(days) ? days : 3)));
  if (d === 1) return 'fb1';
  if (d === 2) return 'fb2';
  if (d === 3 || level === 'new') return 'fb3';
  return d === 4 ? 'ul4' : d === 5 ? 'ulppl5' : 'ppl6';
}
/** Every split that fits a number of days: the suggestion first, then the alternatives with the same days. */
export function splitsForDays(days: number, level: Level = 'some'): SplitKey[] {
  const pick = splitForDays(days, level),
    d = Math.min(6, Math.max(1, Math.round(Number.isFinite(days) ? days : 3)));
  return [pick, ...SPLIT_KEYS.filter((k) => k !== pick && SPLITS[k].days === d)];
}

/** The library exercise at a place: its home version at home, when the library has one. A home plan built before the
 *  kit was asked keeps this (owner's answer 9); one built from the kit uses atHome. */
export function atPlace(id: string, place: Place, home?: string): string {
  return place === 'home' ? (home ?? EXERCISES[id]?.home ?? id) : id;
}
/** What atHome needs besides the kit: the level, 65 and over, and what the session already has. */
export interface HomeOpts {
  level: Level;
  older?: boolean;
  used?: ReadonlySet<string>;
  /** The slot's own home version (a split's fourth item), tried first. */
  home?: string;
}
/** The rung of a ladder a level starts on (STARTS), the first the kit allows and the session hasn't got; else the
 *  nearest allowed one, harder first and at most two rungs on (no chair: the bodyweight squat for sit-to-stand), then
 *  easier. Null when the level doesn't use the ladder. */
export function rungFor(ladder: string, kit: readonly HomeKit[], o: HomeOpts): string | null {
  const rungs = LADDERS[ladder] ?? [],
    prefs = STARTS[ladder]?.[bandOf(o.level, o.older)] ?? [],
    ok = (id: string): boolean => allowedAt(id, kit) && !o.used?.has(id);
  if (!prefs.length) return null;
  for (const p of prefs) if (ok(p)) return p;
  const at = rungs.indexOf(prefs[0] ?? '');
  for (let i = at + 1; i <= Math.min(rungs.length - 1, at + 2); i++) if (ok(rungs[i] ?? '')) return rungs[i] ?? null;
  for (let i = at - 1; i >= 0; i--) if (ok(rungs[i] ?? '')) return rungs[i] ?? null;
  return null;
}
/** Long whole-body holds a 65-and-over plan swaps for the dead bug (section 9: no hollow hold; the mockup's dead bug). */
const OLDER_HOLDS = new Set(['plank', 'sideplank', 'hollow']);
/**
 * Home-kit plan section 4: a split's slot at home, from the kit. The lift itself when the kit allows it (a rung of a
 * ladder picked for the level), else the slot's own home version or the lift's usual one, else the first in its movement's home order that the
 * kit allows, suits the level and the session hasn't got (loaded versions first), else the stand-in movement's (a row
 * for a pull-down with no bar). Null: the slot is left out (a gap line names it).
 */
export function atHome(id: string, kit: readonly HomeKit[], o: HomeOpts): string | null {
  const e = EXERCISES[id],
    ok = (x: string): boolean => allowedAt(x, kit) && !o.used?.has(x);
  if (!e) return null;
  // At 65 and over a hold, or an exercise whose home version is one (the Pallof press's side plank), is the dead bug.
  if (o.older && (OLDER_HOLDS.has(id) || OLDER_HOLDS.has(e.home ?? '')))
    return ok('deadbug') ? 'deadbug' : ok(id) && id !== 'hollow' ? id : null;
  // Trunk at Lots: the hollow hold for the plank (section 5's trunk starts).
  if (id === 'plank' && bandOf(o.level, o.older) === 'lots' && ok('hollow')) return 'hollow';
  const lad = ladderOf(id);
  if (lad && allowedAt(id, kit)) {
    const r = rungFor(lad, kit, o);
    if (r) return r;
    // A ladder the level uses, all taken: the lift itself. One it doesn't use (bar work at 65 and over): the rest of
    // the home order, else the stand-in.
    if (STARTS[lad]?.[bandOf(o.level, o.older)]?.length) return ok(id) ? id : null;
  } else if (ok(id)) return id;
  if (o.home && ok(o.home)) return o.home;
  // Its usual home version (dumbbells and a bench, as before the kit), when the kit has it.
  if (e.home && ok(e.home)) return e.home;
  const pick = (p: Pattern): string | null => {
    for (const c of HOME_ORDER[p] ?? []) {
      const r = c.startsWith('@') ? rungFor(c.slice(1), kit, o) : ok(c) ? c : null;
      if (r) return r;
    }
    return null;
  };
  const stand = HOME_STANDIN[e.pattern];
  return pick(e.pattern) ?? (stand ? pick(stand) : null);
}
/** Reps, sets and rest for a home exercise done with no weight to add (section 7, the agreed rules B to D): 8 to 20
 *  (6 to 15 for a strength aim), 8 to 15 a side (6 to 12), 30 to 45 seconds for a hold; 2 minutes for push-ups, squats,
 *  one-leg work, rows and pulls (2 min 30 s when the range tops out under 10), 1 min 30 s for bridges, curls, calves and
 *  raises, 1 minute for holds. New lifters, Back and 65 and over at most 3 sets. */
export function bwScheme(id: string, sets: number, aim: Aim, level: Level): Scheme {
  const e = EXERCISES[id],
    easy = level === 'new' || level === 'back',
    n = easy ? Math.min(3, sets) : sets;
  if (e?.sec) return { sets: n, lo: 30, hi: 45, rest: 60 };
  const side = perSide(e?.n ?? ''),
    strong = aim === 'strength',
    lo = strong ? 6 : 8,
    hi = side ? (strong ? 12 : 15) : strong ? 15 : 20,
    big = ['hpush', 'vpush', 'triceps', 'squat', 'single', 'hinge', 'hpull', 'vpull'].includes(e?.pattern ?? '');
  return { sets: n, lo, hi, rest: big ? (hi < 10 ? 150 : 120) : 90 };
}
/** Whether a home exercise carries a weight that can go up: dumbbells or a kettlebell. */
export const weighted = (id: string): boolean =>
  (EXERCISES[id]?.needs ?? []).some((n) => n === 'dumbbells' || n === 'kettlebell' || n === 'weight');
/**
 * The gym version of a lift in the kit the person would rather use (owner, 18 Dec 23:08): the first lift in the library
 * with the same movement pattern and that kit, one working the same main muscles first. Bodyweight lifts, lifts
 * already in that kit, a mix, and a pattern with nothing in that kit keep the lift as it is.
 */
export function inKit(
  id: string,
  equip: Equip | undefined,
  o: { avoid?: ReadonlySet<string>; used?: ReadonlySet<string> } = {},
): string {
  const me = EXERCISES[id];
  if (!me || !equip || equip === 'mix' || me.kit === 'body' || me.kit === equip) return id;
  const mine = worksOf(id).primary,
    same = (x: string): boolean => {
      const p = worksOf(x).primary;
      return p.length === mine.length && p.every((m) => mine.includes(m));
    },
    // Not one the session already has; then (new lifters) not a barbell lift; then the same main muscles.
    score = (x: string): number => (o.used?.has(x) ? 4 : 0) + (o.avoid?.has(x) ? 2 : 0) + (same(x) ? 0 : 1),
    pool = LIBRARY_IDS.filter(
      (x) => x !== id && !EXERCISES[x]?.hk && EXERCISES[x]?.pattern === me.pattern && EXERCISES[x]?.kit === equip,
    );
  return [...pool].sort((a, b) => score(a) - score(b))[0] ?? id;
}
export interface BuildOpts {
  aim?: Aim;
  /** With the sport aim: which sport (Running when left out). Only Running adds the bent-knee calf raise (Q9). */
  sport?: AimSport;
  level?: Level;
  place?: Place;
  /** The kit wanted at the gym (a mix when left out). */
  equip?: Equip;
  /** Minutes a session, when known: accessories come off the end until it fits (at least four exercises stay). */
  length?: number;
  /** What there is at home (home-kit plan): a home plan built from it (atHome). Left out at home: a plan from before
   *  the kit was asked, built as it always was (dumbbells and a bench, owner's answer 9). */
  kit?: readonly HomeKit[];
  /** 65 and over (from the birth date): the first column of the ladders' starts (section 9). */
  older?: boolean;
}
/** A session's workout: library names and weight steps, sets, reps and rest from each exercise's job. */
export function sessionWorkout(s: SplitSession, o: BuildOpts = {}, left?: Set<Pattern>): Workout {
  const aim = o.aim ?? 'general',
    level = o.level ?? 'some',
    place = o.place ?? 'gym',
    homeKit = place === 'home' ? o.kit : undefined;
  const seen = new Set<string>();
  // Strength (fix 6): the strength version of the session where there is one, and fewer accessories: the arm,
  // lateral-raise, fly, calf and isolation-leg ones go; the hamstring curl, trunk and rear shoulders stay.
  const full: readonly It[] = aim === 'strength' && s.strength ? s.strength : s.items,
    kept = aim === 'strength' ? full.filter((x) => x[1] !== 'acc' || keepForStrength(x[0])) : full;
  // The session's own lifts: a kit swap never takes one that comes later in it.
  const later = new Set(kept.map((x) => x[0]));
  const make = ([g0, role, s0, home]: It): Exercise | null => {
    // Fix 7 (18 Dec, common practice): the conventional deadlift for a strength aim only, at 2–3 sets; otherwise the
    // Romanian deadlift.
    const gid = g0 === 'deadlift' && aim !== 'strength' ? 'rdl' : g0,
      sets = g0 === 'deadlift' && aim === 'strength' ? Math.min(3, s0) : s0;
    const base = place === 'gym' && level === 'new' ? (NEW_SWAP[gid] ?? gid) : gid,
      kit =
        place === 'gym'
          ? inKit(base, o.equip, { used: new Set([...seen, ...later]), ...(level === 'new' ? { avoid: BARBELL } : {}) })
          : base,
      // A kit version the session already has keeps the lift as planned, so nothing is lost.
      id = (seen.has(kit) || (kit !== base && later.has(kit))) && !seen.has(base) ? base : kit,
      use = homeKit
        ? atHome(id, homeKit, {
            level,
            ...(o.older ? { older: true } : {}),
            used: seen,
            ...(home && id === gid ? { home } : {}),
          })
        : atPlace(id, place, id === gid ? home : undefined);
    // From the kit, nothing fits: left out, and named in a gap line.
    if (use == null) {
      const p = EXERCISES[id]?.pattern;
      if (p) left?.add(p);
      return null;
    }
    // At home two gym lifts can share a home version (two rows become one-arm rows): it is done once, as the logged
    // sets are kept by exercise.
    if (seen.has(use)) return null;
    seen.add(use);
    const e = EXERCISES[use] ?? EXERCISES[id],
      hold = !!e?.sec,
      sc =
        homeKit && (e?.bw || ladderOf(use))
          ? bwScheme(use, sets, aim, level)
          : scheme(role, sets, aim, level, hold, use);
    return {
      id: use,
      n: e?.n ?? use,
      sets: sc.sets,
      lo: sc.lo,
      hi: sc.hi,
      w: null,
      step: e?.step ?? 2.5,
      rest: sc.rest,
      ...(hold ? { u: 'sec' as const } : {}),
      ...{ role },
    };
  };
  const built = new Map<It, Exercise>();
  for (const x of kept) {
    const e = make(x);
    if (e) built.set(x, e);
  }
  // A session keeps at least four exercises: dropped accessories come back, in order, to make it up (after the home
  // versions have been merged, so a session at home is counted as it will be done).
  for (const x of full) {
    if (built.size >= 4) break;
    if (kept.includes(x)) continue;
    const e = make(x);
    if (e) built.set(x, e);
  }
  const items = full.flatMap((x) => {
    const e = built.get(x);
    return e ? [e] : [];
  });
  return { name: s.name, lower: s.lower, mins: minsOf(items, o), items };
}

/** A session's minutes: its sets (a set a side counted longer in a plan from the home kit). */
const minsOf = (items: readonly { sets: number; n: string }[], o: BuildOpts): number =>
  sessionMins(
    items.reduce((n, e) => n + e.sets, 0),
    o.place === 'home' && o.kit ? items.reduce((n, e) => n + (perSide(e.n) ? e.sets : 0), 0) : 0,
  );
/**
 * A session made to fit `length` minutes (Your week, 27 Dec, D7), each step only while it is still too long:
 * accessories down to 2 sets (from the end), then accessories out down to four exercises (a calf raise the runner
 * check added last, review of C4), then muscle-building and main lifts down to 2 sets, then an accessory or
 * muscle-building lift out down to three exercises. A main lift is never taken out.
 */
function fitTime(t: Tuned[], length: number, mins: (t: readonly Tuned[]) => number): void {
  const over = (): boolean => mins(t) > length,
    lower = (role: Role): boolean => {
      const e = [...t].reverse().find((x) => x.role === role && x.sets > 2);
      if (e) e.sets--;
      return !!e;
    },
    cut = (roles: readonly Role[], floor: number): boolean => {
      if (t.length <= floor) return false;
      const at = t.map((x) => !!x.role && roles.includes(x.role) && !x.run).lastIndexOf(true),
        calf = t.map((x) => !!x.run && /^calf/.test(EXERCISES[x.id]?.pattern ?? '')).lastIndexOf(true),
        i = at >= 0 ? at : calf;
      if (i < 0) return false;
      t.splice(i, 1);
      return true;
    };
  while (over() && lower('acc'));
  while (over() && cut(['acc'], 4));
  while (over() && lower('hyp'));
  while (over() && lower('main'));
  while (over() && cut(['acc', 'hyp'], 3));
}
/** The accessories a strength session keeps: the hamstring curl, trunk and rear shoulders. */
const keepForStrength = (id: string): boolean => {
  const p = EXERCISES[id]?.pattern;
  return p === 'trunk' || p === 'reardelt' || p === 'kneeflex';
};
/** An exercise while the split is tuned: its job, and whether the runner check added it (never taken out again). */
type Tuned = Exercise & { role?: Role; run?: true };
/**
 * The split's weekly sets, tuned to the person (Agreed rules "Sets per muscle a week"; 16 Dec): new lifters 2 sets an
 * exercise; others raised a set at a time towards their level's aim (main and muscle-building lifts first, at most
 * 4 sets an exercise and 20 hard sets a session), then any muscle over the level's cap is brought down (accessories
 * first, never below 2 sets). A session that runs past `length` loses accessories from the end. Changes nothing but
 * sets, and only in what is built for a new choice: plans keep their own copies.
 */
function tuneSets(workouts: Record<string, Workout>, order: string[], perWeek: number, o: BuildOpts): void {
  const level = o.level ?? 'some',
    band = SET_BANDS[level],
    target = o.aim === 'muscle' ? band.muscleAim : band.aim,
    items = (k: string): Tuned[] => (workouts[k]?.items ?? []) as Tuned[],
    week = (): Record<Muscle, number> => weeklySets(workouts, order, perWeek),
    sessionSets = (k: string): number => items(k).reduce((n, e) => n + e.sets, 0),
    // Raising sets reads a session without what the runner check added, so the week is raised as general fitness
    // raises it; a legs session it takes past the cap comes back down below.
    ownSets = (k: string): number => items(k).reduce((n, e) => n + (e.run ? 0 : e.sets), 0),
    // Each workout's share of the week: done perWeek ÷ workouts times.
    each = perWeek / Math.max(1, order.length);
  if (level === 'new') for (const k of order) for (const e of items(k)) e.sets = Math.min(e.sets, band.perExercise);
  if (level !== 'new')
    for (let guard = 0; guard < 200; guard++) {
      const w = week(),
        low = MAJOR.filter((m) => w[m] + each <= target).sort((a, b) => w[a] - w[b])[0];
      if (!low) break;
      let done = false;
      for (const role of ['main', 'hyp'] as const)
        for (const k of order) {
          if (done || ownSets(k) >= SESSION_SET_CAP) continue;
          const e = items(k).find(
            (x) => x.role === role && x.sets < band.perExercise && worksOf(x.id).primary.includes(low),
          );
          if (!e) continue;
          e.sets++;
          // Never past the cap for any muscle this exercise works.
          const after = week();
          if ([...worksOf(e.id).primary, ...worksOf(e.id).secondary].some((m) => after[m] > band.cap)) e.sets--;
          else done = true;
        }
      if (!done) break;
    }
  // A general aim aims from the floor to the default (fix 6, 18 Dec: the audit found back, shoulders and glutes well
  // over it on the 4 to 6 day splits): big muscles more than 2 sets over the aim come down a set at a time, never
  // below 2 sets an exercise. Nothing is removed for this. "Help my running" is general fitness here too.
  if (level !== 'new' && ((o.aim ?? 'general') === 'general' || o.aim === 'run'))
    for (let guard = 0; guard < 200; guard++) {
      const w = week(),
        over = MAJOR.filter((m) => w[m] > target + 2).sort((a, b) => w[b] - w[a])[0];
      if (!over) break;
      let done = false;
      for (const role of ['acc', 'hyp', 'main'] as const)
        for (const k of [...order].reverse()) {
          if (done) continue;
          const e = [...items(k)]
            .reverse()
            .find((x) => x.role === role && x.sets > 2 && worksOf(x.id).primary.includes(over));
          if (e) {
            e.sets--;
            done = true;
          }
        }
      if (!done) break;
    }
  for (let guard = 0; guard < 200; guard++) {
    const w = week(),
      over = MUSCLES.filter((m) => w[m] > band.cap).sort((a, b) => w[b] - w[a])[0];
    if (!over) break;
    let done = false;
    for (const role of ['acc', 'hyp', 'main'] as const)
      for (const k of order) {
        if (done) continue;
        const e = [...items(k)]
          .reverse()
          .find((x) => x.role === role && x.sets > 2 && worksOf(x.id).primary.includes(over));
        if (e) {
          e.sets--;
          done = true;
        }
      }
    // Every set already at 2: an accessory for that muscle comes out, then a muscle-building lift; never a main lift,
    // and a session keeps at least four exercises (three for new lifters).
    // Later sessions first, so the first session of the week keeps its pull for its press (fix 5).
    for (const role of ['acc', 'hyp'] as const)
      for (const k of [...order].reverse()) {
        const w = workouts[k];
        // New lifters' sessions may go down to three exercises: shorter suits them, and their cap is lower.
        if (done || !w || w.items.length <= (level === 'new' ? 3 : 4)) continue;
        const at = (w.items as Tuned[])
          .map((x) => x.role === role && !x.run && worksOf(x.id).primary.includes(over))
          .lastIndexOf(true);
        if (at >= 0) {
          w.items.splice(at, 1);
          done = true;
        }
      }
    if (!done) break;
  }
  // "Help my running": a legs session past 20 sets with what the runner check added loses sets from its biggest
  // muscle-building lifts, then its main lifts (never below 2), so the added lifts stay and the session keeps to the cap.
  // Only for that aim (review of C4): every other aim's splits stay exactly as they were.
  if (o.aim === 'run')
    for (const k of order)
      for (let guard = 0; guard < 40 && sessionSets(k) > SESSION_SET_CAP; guard++) {
        const pick = (role: Role): Tuned | undefined =>
            items(k)
              .filter((x) => !x.run && x.role === role && x.sets > 2)
              .reduce<Tuned | undefined>((m, x) => (!m || x.sets >= m.sets ? x : m), undefined),
          e = pick('hyp') ?? pick('main');
        if (!e) break;
        e.sets--;
      }
  // Your week (27 Dec, D7): 75 minutes keeps every accessory and lets the main and muscle-building lifts reach their
  // most sets (4), within the session cap, the level's weekly cap for every muscle, and the time.
  if (o.length && o.length >= 75 && level !== 'new')
    for (let guard = 0; guard < 200; guard++) {
      let done = false;
      for (const role of ['main', 'hyp'] as const)
        for (const k of order) {
          if (done || sessionSets(k) >= SESSION_SET_CAP || minsOf(items(k), o) >= o.length) continue;
          for (const e of items(k)) {
            if (done || e.role !== role || e.sets >= band.perExercise) continue;
            e.sets++;
            const after = week();
            if (
              minsOf(items(k), o) > o.length ||
              [...worksOf(e.id).primary, ...worksOf(e.id).secondary].some((m) => after[m] > band.cap)
            )
              e.sets--;
            else done = true;
          }
        }
      if (!done) break;
    }
  for (const k of order) {
    const w = workouts[k];
    if (!w) continue;
    if (o.length) fitTime(w.items as Tuned[], o.length, (t) => minsOf(t, o));
    w.mins = minsOf(w.items, o);
    for (const e of w.items) {
      delete (e as Tuned).role;
      delete (e as Tuned).run;
    }
  }
}
/**
 * "Help my running" (19 Dec; the strength-for-runners research S3 3.5.2, Fable's review D2): the same splits and
 * exercises, with a check that the week has a squat or leg press, a hinge, a single-leg lift, and calf raises with a
 * straight and with a bent knee. A missing one is added as an accessory to a session that already has heavy legs (the
 * one with the fewest sets), never past 20 sets a session, and never to a session without legs. For Some and Lots,
 * the main squat and hinge lifts (one or two) take heavier sets of 5 to 8 reps: the research's "the app can offer
 * this", which choosing the aim asks for. No jumps. "Help with a sport" (21 Dec): the same check for every sport, the
 * bent-knee calf raise for Running only (needsFor).
 */
/** One thing the check looks for: a movement and the lift that fills it when missing. `where`: a session with heavy
 *  legs (the default) or with a pull. `extra`: a sport's own work (Team and Racket sport), 2 sets of 10 to 15 as an
 *  accessory, and never on one day a week (the team-racket plan Q3: no room under 20 sets). `swap`: trunk work that
 *  takes the place of the week's first plank or dead bug (Q1), so it costs no sets. */
interface RunNeed {
  pattern: string;
  base: string;
  where?: 'legs' | 'pull';
  extra?: true;
  swap?: true;
}
const RUN_NEEDS: readonly RunNeed[] = [
  { pattern: 'squat', base: 'gobletsquat' },
  { pattern: 'hinge', base: 'dbrdl' },
  { pattern: 'single', base: 'splitsquat' },
  { pattern: 'calf', base: 'calf' },
  { pattern: 'calfbent', base: 'seatedcalf' },
];
/** Every sport's shared core: Running's without the bent-knee calf raise. */
const CORE = RUN_NEEDS.filter((n) => n.pattern !== 'calfbent');
const coreOf = (pattern: string): RunNeed => CORE.find((n) => n.pattern === pattern) as RunNeed;
/** Team and Racket sport (22 Dec, the team-racket plan 2.4; owner's answers all Recommended): the shared core, then a
 *  leg curl, side lunges and inner-thigh work on a legs day (Team), or side lunges, rear-shoulder work and outward
 *  shoulder turns on a pull day (Racket), and the week's first plank swapped for a side plank (Team) or a Pallof press
 *  (Racket; the side plank at home). */
const TEAM_NEEDS: readonly RunNeed[] = [
  coreOf('squat'),
  coreOf('hinge'),
  coreOf('single'),
  { pattern: 'kneeflex', base: 'legcurl', extra: true },
  coreOf('calf'),
  { pattern: 'sideways', base: 'gobletside', extra: true },
  { pattern: 'adduct', base: 'adduction', extra: true },
  { pattern: 'trunk', base: 'sideplank', swap: true },
];
const RACKET_NEEDS: readonly RunNeed[] = [
  ...CORE,
  { pattern: 'sideways', base: 'gobletside', extra: true },
  { pattern: 'reardelt', base: 'facepull', where: 'pull', extra: true },
  { pattern: 'cuff', base: 'cableer', where: 'pull', extra: true },
  { pattern: 'trunk', base: 'pallof', swap: true },
];
/** What the check looks for, by sport (the sport-aim research, Q1 and Q11): every sport shares Running's core of a
 *  squat or leg press, a hinge, a one-leg lift and a calf raise; only Running adds the bent-knee calf raise (Q9); Team
 *  and Racket sport add their own work (above). */
const needsFor = (sport: AimSport | undefined): readonly RunNeed[] =>
  !sport || sport === 'run' ? RUN_NEEDS : sport === 'team' ? TEAM_NEEDS : sport === 'racket' ? RACKET_NEEDS : CORE;
/** The trunk work the swap puts in (the week already having either is enough). */
const SWAP_TRUNK = new Set(['sideplank', 'pallof']);
/** `left`: a sport's own work the home kit has nothing for (outward shoulder turns with no dumbbells or bands), for the
 *  gap lines. */
function runnerCheck(
  workouts: Record<string, Workout>,
  order: readonly string[],
  o: BuildOpts,
  left?: Set<Pattern>,
): void {
  const level = o.level ?? 'some',
    place = o.place ?? 'gym',
    all = (): Tuned[] => order.flatMap((k) => (workouts[k]?.items ?? []) as Tuned[]),
    sets = (k: string): number => (workouts[k]?.items ?? []).reduce((n, e) => n + e.sets, 0),
    // Sets the session can give back: its muscle-building lifts down to 2 sets each (tuneSets takes them back so the
    // session keeps to the cap; the main lifts keep theirs).
    spare = (k: string): number =>
      ((workouts[k]?.items ?? []) as Tuned[]).reduce((n, e) => n + (e.role === 'hyp' ? Math.max(0, e.sets - 2) : 0), 0),
    legs = order.filter((k) => heavyLegs(workouts[k]?.items ?? [])),
    pulls = order.filter((k) =>
      (workouts[k]?.items ?? []).some((e) => ['hpull', 'vpull'].includes(EXERCISES[e.id]?.pattern ?? '')),
    );
  for (const need of needsFor(o.sport)) {
    const { pattern, base } = need;
    // One day a week has no room for a sport's own work (Q3): the shared core and the trunk swap only.
    if (need.extra && order.length === 1) continue;
    if (need.swap ? all().some((e) => SWAP_TRUNK.has(e.id)) : all().some((e) => EXERCISES[e.id]?.pattern === pattern))
      continue;
    // From the home kit with no load, Some and Lots squat on one leg (section 5): a one-leg lift is the squat.
    if (place === 'home' && o.kit && pattern === 'squat' && all().some((e) => EXERCISES[e.id]?.pattern === 'single'))
      continue;
    // From the home kit (section 8): the pattern filled by atHome, so the check passes with any kit.
    const hk = place === 'home' ? o.kit : undefined,
      id = hk
        ? atHome(base, hk, {
            level,
            ...(o.older ? { older: true } : {}),
            // A swap takes another's place, so what the week has doesn't rule its pick out.
            ...(need.swap ? {} : { used: new Set(all().map((x) => x.id)) }),
          })
        : atPlace(place === 'gym' ? inKit(base, o.equip) : base, place),
      e = id ? EXERCISES[id] : undefined;
    if (!id || !e) {
      if (hk && need.extra) left?.add(pattern as Pattern);
      continue;
    }
    // A sport's own work is 2 sets of 10 to 15 wherever it is done (Q11; outward turns light, said in the cue).
    const sc = need.extra
        ? scheme('acc', 2, 'run', level, false, id)
        : hk && (e.bw || ladderOf(id))
          ? bwScheme(id, 2, 'run', level)
          : scheme('acc', 2, 'run', level, !!e.sec, id),
      add: Tuned = { id, n: e.n, sets: sc.sets, lo: sc.lo, hi: sc.hi, w: null, step: e.step, rest: sc.rest };
    if (need.swap && swapTrunk(workouts, order, id, e, o)) continue;
    const k = (need.where === 'pull' ? pulls : legs)
        .filter((x) => sets(x) - spare(x) + sc.sets <= SESSION_SET_CAP && !workouts[x]?.items.some((y) => y.id === id))
        .sort((a, b) => sets(a) - sets(b))[0],
      w = k ? workouts[k] : undefined;
    if (!w) {
      // Running always has a calf raise (owner, 21 Dec): where none fits (one day a week), it takes the place of the
      // last accessory in a legs session, never past the cap. The bent-knee one isn't swapped in.
      if (pattern !== 'calf' || (o.sport && o.sport !== 'run')) continue;
      if (all().some((x) => /^calf/.test(EXERCISES[x.id]?.pattern ?? ''))) continue;
      for (const x of [...legs].sort((a, b) => sets(a) - sets(b))) {
        const t = (workouts[x]?.items ?? []) as Tuned[],
          at = t.map((y) => y.role === 'acc' && !y.run).lastIndexOf(true),
          out = t[at];
        if (!out || sets(x) - spare(x) - out.sets + sc.sets > SESSION_SET_CAP || t.some((y) => y.id === id)) continue;
        t.splice(at, 1);
        t.push({ ...add, role: 'acc', run: true } as Tuned);
        break;
      }
      continue;
    }
    w.items.push({ ...add, role: 'acc', run: true } as Tuned);
  }
  if (level !== 'some' && level !== 'experienced') return;
  // Only the legs sessions' lifts (review of C4): a session without heavy legs stays the general one.
  const inLegs = (): Tuned[] => legs.flatMap((k) => (workouts[k]?.items ?? []) as Tuned[]),
    heavy: string[] = [];
  const hk = place === 'home' ? o.kit : undefined;
  for (const p of ['squat', 'hinge']) {
    // From the home kit, Some and Lots take a one-leg lift in the squat's place.
    const e = inLegs().find(
      (x) =>
        x.role === 'main' &&
        (EXERCISES[x.id]?.pattern === p || (!!hk && p === 'squat' && EXERCISES[x.id]?.pattern === 'single')),
    );
    if (e && !heavy.includes(e.id)) heavy.push(e.id);
  }
  for (const e of inLegs())
    if (e.role === 'main' && heavy.includes(e.id)) {
      // From the home kit (section 8, owner's answer 7): heavier sets only on a dumbbell or kettlebell lift. Without
      // weights the squat's one-leg lift is the hardest version up to the shrimp squat with a hand on a wall, at 6 to 10;
      // a bodyweight hinge stays as it is (the gap line says it is light).
      if (hk && !weighted(e.id)) {
        if (EXERCISES[e.id]?.pattern !== 'single') continue;
        const to = ['shrimpwall', 'shrimp']
          .filter((x) => allowedAt(x, hk))
          .find((x) => x === e.id || !inLegs().some((y) => y.id === x));
        if (to && to !== e.id) Object.assign(e, { id: to, n: EXERCISES[to]?.n ?? to });
        e.lo = 6;
        e.hi = 10;
        e.rest = 150;
        continue;
      }
      e.lo = 5;
      e.hi = 8;
      // The rest the strength scheme gives its main lifts (review of C4), not the general one.
      e.rest = scheme('main', e.sets, 'strength', level, false, e.id).rest;
    }
}
/**
 * Team and Racket sport's trunk work (the team-racket plan Q1): the week's first plank or dead bug (or other trunk
 * exercise), in week order, becomes `id` in place: the same sets, the new one's reps or hold, kept by the time trim.
 * False when the week has no trunk exercise (the check then adds it), or the session already has `id`.
 */
function swapTrunk(
  workouts: Record<string, Workout>,
  order: readonly string[],
  id: string,
  e: Readonly<Ex>,
  o: BuildOpts,
): boolean {
  for (const k of order) {
    const items = (workouts[k]?.items ?? []) as Tuned[],
      i = items.findIndex((x) => EXERCISES[x.id]?.pattern === 'trunk');
    if (i < 0) continue;
    const was = items[i] as Tuned;
    if (was.id !== id && items.some((x) => x.id === id)) return true;
    const level = o.level ?? 'some',
      sc =
        o.place === 'home' && o.kit && (e.bw || ladderOf(id))
          ? bwScheme(id, was.sets, 'run', level)
          : scheme('acc', was.sets, 'run', level, !!e.sec, id),
      { u: _u, ...rest } = was;
    items[i] = {
      ...rest,
      id,
      n: e.n,
      sets: was.sets,
      lo: sc.lo,
      hi: sc.hi,
      step: e.step,
      rest: sc.rest,
      ...(e.sec ? { u: 'sec' as const } : {}),
      role: was.role ?? 'acc',
      run: true,
    } as Tuned;
    return true;
  }
  return false;
}
export interface BuiltSplit {
  workouts: Record<string, Workout>;
  order: string[];
  /** From the home kit: the movements left out (nothing in the kit for them), for the gap lines. */
  left?: Pattern[];
  /** Workouts a week (settings.lifts). */
  lifts: number;
  /** The usual weekdays. */
  weekdays: number[];
}
/** The workouts a split writes into the plan, in the shape Pick a programme writes them. */
export function buildSplit(id: SplitKey, o: BuildOpts = {}): BuiltSplit | null {
  const def = Object.hasOwn(SPLITS, id) ? SPLITS[id] : undefined;
  if (!def) return null;
  const workouts: Record<string, Workout> = {},
    left = new Set<Pattern>();
  for (const s of def.sessions) workouts[s.key] = sessionWorkout(s, o, left);
  const order = def.sessions.map((s) => s.key);
  if (o.aim === 'run') runnerCheck(workouts, order, o, left);
  tuneSets(workouts, order, def.days, o);
  // A movement left out in one session but done in another isn't missing from the week.
  const done = new Set(order.flatMap((k) => (workouts[k]?.items ?? []).map((e) => EXERCISES[e.id]?.pattern)));
  const gone = [...left].filter((p) => !done.has(p));
  return { workouts, order, lifts: def.days, weekdays: [...def.weekdays], ...(gone.length ? { left: gone } : {}) };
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
