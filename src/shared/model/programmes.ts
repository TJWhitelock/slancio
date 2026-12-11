// Training programmes to start from: evidence-based templates for 2 to 5 days a week, for general strength, muscle or a
// glute focus, at a gym or at home with dumbbells and a bench. Each session has three tiers (A, B, C): a 30-minute
// session does tier A, 45 minutes A and B, 60 minutes all three. Picking one writes ordinary workouts into the plan,
// which the person can then change like any other. General guidance for healthy adults, not personal medical advice.
import type { Exercise, Workout } from './types.ts';

export type Goal = 'general' | 'muscle' | 'glute';
export type Level = 'new' | 'some' | 'experienced';
export type Length = 30 | 45 | 60;
export type Place = 'gym' | 'home';

/** An exercise in the catalogue: its name, the weight step for progression, seconds rather than reps, and the
 *  version for home (dumbbells and a bench) when the gym version needs equipment. */
export interface Ex {
  n: string;
  step: number;
  sec?: boolean;
  home?: string;
}
// Names say "per leg" or "per side" where it applies, so the reps are clear.
const EX: Record<string, Ex> = {
  squat: { n: 'Back squat', step: 2.5, home: 'gobletsquat' },
  gobletsquat: { n: 'Goblet squat', step: 2 },
  bench: { n: 'Bench press', step: 2.5, home: 'dbbench' },
  dbbench: { n: 'Dumbbell bench press', step: 2 },
  seatedrow: { n: 'Seated cable row', step: 2.5, home: 'dbrow' },
  dbrow: { n: 'One-arm dumbbell row (per arm)', step: 2 },
  csrow: { n: 'Chest-supported dumbbell row', step: 2 },
  rdl: { n: 'Romanian deadlift', step: 2.5, home: 'dbrdl' },
  dbrdl: { n: 'Dumbbell Romanian deadlift', step: 2 },
  latraise: { n: 'Dumbbell lateral raise', step: 1 },
  deadbug: { n: 'Dead bug (per side)', step: 0 },
  curl: { n: 'Dumbbell biceps curl', step: 1 },
  hammer: { n: 'Dumbbell hammer curl', step: 1 },
  calf: { n: 'Standing calf raise', step: 2.5, home: 'slcalf' },
  slcalf: { n: 'Single-leg dumbbell calf raise (per leg)', step: 2 },
  legpress: { n: 'Leg press', step: 5, home: 'bulgarian' },
  bulgarian: { n: 'Dumbbell Bulgarian split squat (per leg)', step: 2 },
  latpull: { n: 'Lat pulldown', step: 2.5, home: 'csrow' },
  shoulderpress: { n: 'Seated dumbbell overhead press', step: 2 },
  hipthrust: { n: 'Hip thrust', step: 2.5, home: 'dbhipthrust' },
  dbhipthrust: { n: 'Dumbbell hip thrust', step: 2 },
  bhipthrust: { n: 'Hip thrust, B-stance', step: 2.5 },
  slhipthrust: { n: 'Single-leg dumbbell hip thrust (per leg)', step: 2 },
  dbrdllight: { n: 'Dumbbell Romanian deadlift, lighter', step: 2 },
  legcurl: { n: 'Lying leg curl', step: 2.5, home: 'towelcurl' },
  seatedlegcurl: { n: 'Seated leg curl', step: 2.5, home: 'slrdl' },
  towelcurl: { n: 'Sliding towel leg curl', step: 0 },
  slrdl: { n: 'Dumbbell single-leg Romanian deadlift (per leg)', step: 2 },
  plank: { n: 'Plank', step: 0, sec: true },
  sideplank: { n: 'Side plank (per side)', step: 0, sec: true },
  pushdown: { n: 'Triceps pushdown', step: 2.5, home: 'ohext' },
  ohext: { n: 'Dumbbell overhead triceps extension', step: 1 },
  facepull: { n: 'Face pull', step: 2.5, home: 'reardelt' },
  reardelt: { n: 'Dumbbell rear-delt fly', step: 1 },
  splitsquat: { n: 'Dumbbell split squat (per leg)', step: 2 },
  inclinedb: { n: 'Incline dumbbell press', step: 2 },
  pullup: { n: 'Pull-up or assisted pull-up', step: 0, home: 'dbrow' },
  pullorpull: { n: 'Pull-up or lat pulldown', step: 2.5, home: 'dbrow' },
  revlunge: { n: 'Dumbbell reverse lunge (per leg)', step: 2 },
  walklunge: { n: 'Dumbbell walking lunge (per leg)', step: 2 },
  stepup: { n: 'Dumbbell step-up (per leg)', step: 2 },
  legext: { n: 'Leg extension', step: 2.5, home: 'hegoblet' },
  hegoblet: { n: 'Heel-elevated goblet squat', step: 2 },
  abduction: { n: 'Seated hip abduction', step: 5, home: 'sideabd' },
  sideabd: { n: 'Side-lying hip abduction (per leg)', step: 0 },
  backext: { n: '45-degree back extension', step: 2.5, home: 'slhipthrust' },
  goodmorning: { n: 'Dumbbell good morning (light)', step: 2 },
  dip: { n: 'Assisted dip', step: 0, home: 'cgdbbench' },
  cgdbbench: { n: 'Close-grip dumbbell bench press', step: 2 },
  fly: { n: 'Cable fly', step: 2.5, home: 'dbfly' },
  dbfly: { n: 'Dumbbell fly', step: 1 },
  pullthrough: { n: 'Cable pull-through', step: 2.5, home: 'dbrdllight' },
  legpresshigh: { n: 'Leg press, feet high', step: 5, home: 'stepup' },
  // Phase L4: the few lifts the prebuilt splits (splits.ts) need that the programmes didn't use. The bent-over row keeps
  // the starter workouts' id, so its logged history and demo carry on.
  deadlift: { n: 'Deadlift', step: 2.5, home: 'dbrdl' },
  ohp: { n: 'Standing overhead press', step: 2.5, home: 'shoulderpress' },
  bbrow: { n: 'Bent-over row', step: 2.5, home: 'dbrow' },
};
/** The exercise library: every exercise a programme or a prebuilt split can use, by id (read-only). */
export const EXERCISES: Readonly<Record<string, Readonly<Ex>>> = EX;

type Tier = 'A' | 'B' | 'C';
/** One exercise in a session: [catalogue id, sets, low reps (or seconds), high, tier, home version if not the usual]. */
type It = [string, number, number, number, Tier, string?];
interface Session {
  key: string;
  name: string;
  lower: boolean;
  items: It[];
}

const S = (key: string, name: string, lower: boolean, items: It[]): Session => ({ key, name, lower, items });

// T1. Two-day full body.
const FB2_A = S('fb2a', 'Full Body A', false, [
  ['squat', 3, 6, 10, 'A'],
  ['bench', 3, 6, 10, 'A'],
  ['seatedrow', 3, 8, 12, 'A'],
  ['rdl', 2, 8, 12, 'B'],
  ['latraise', 2, 12, 20, 'B'],
  ['deadbug', 2, 8, 8, 'B'],
  ['curl', 2, 10, 15, 'C'],
  ['calf', 2, 10, 15, 'C'],
]);
const FB2_B = S('fb2b', 'Full Body B', false, [
  ['legpress', 3, 8, 12, 'A'],
  ['latpull', 3, 8, 12, 'A'],
  ['shoulderpress', 3, 8, 12, 'A'],
  ['hipthrust', 2, 8, 12, 'B'],
  ['legcurl', 2, 10, 15, 'B'],
  ['plank', 2, 30, 45, 'B'],
  ['pushdown', 2, 10, 15, 'C'],
  ['facepull', 2, 12, 20, 'C'],
]);
// T2. Three-day full body.
const FB3_A = S('fb3a', 'Day A: squat', false, [
  ['squat', 3, 6, 10, 'A'],
  ['bench', 3, 6, 10, 'A'],
  ['latpull', 3, 8, 12, 'A'],
  ['legcurl', 2, 10, 15, 'B'],
  ['latraise', 2, 12, 20, 'B'],
  ['deadbug', 2, 8, 8, 'B'],
  ['curl', 2, 10, 15, 'C'],
  ['calf', 2, 10, 15, 'C'],
]);
const FB3_B = S('fb3b', 'Day B: hinge', false, [
  ['rdl', 3, 8, 10, 'A'],
  ['shoulderpress', 3, 8, 12, 'A'],
  ['seatedrow', 3, 8, 12, 'A'],
  ['splitsquat', 2, 8, 12, 'B'],
  ['inclinedb', 2, 8, 12, 'B'],
  ['plank', 2, 30, 45, 'B'],
  ['pushdown', 2, 10, 15, 'C'],
  ['facepull', 2, 12, 20, 'C'],
]);
const FB3_C = S('fb3c', 'Day C: single leg', false, [
  ['legpress', 3, 8, 12, 'A'],
  ['inclinedb', 3, 8, 12, 'A'],
  ['pullup', 3, 6, 12, 'A'],
  ['hipthrust', 2, 8, 12, 'B'],
  ['latraise', 2, 12, 20, 'B'],
  ['sideplank', 2, 20, 30, 'B'],
  ['hammer', 2, 10, 15, 'C'],
  ['ohext', 2, 10, 15, 'C'],
]);
// T3. Upper, lower, full body.
const ULF3_U = S('ulf3u', 'Upper', false, [
  ['bench', 3, 6, 10, 'A'],
  ['latpull', 3, 8, 12, 'A'],
  ['seatedrow', 3, 8, 12, 'A'],
  ['shoulderpress', 2, 8, 12, 'B'],
  ['latraise', 2, 12, 20, 'B'],
  ['facepull', 2, 12, 20, 'B'],
  ['curl', 2, 10, 15, 'C'],
  ['pushdown', 2, 10, 15, 'C'],
]);
const ULF3_L = S('ulf3l', 'Lower', true, [
  ['squat', 3, 6, 10, 'A'],
  ['rdl', 3, 8, 10, 'A'],
  ['revlunge', 2, 8, 12, 'A'],
  ['legcurl', 2, 10, 15, 'B'],
  ['calf', 3, 10, 15, 'B'],
  ['deadbug', 2, 8, 8, 'B'],
  ['hipthrust', 2, 10, 15, 'C'],
  ['legext', 2, 12, 15, 'C'],
]);
// Leg press and hip thrust make this a lower-body day for the "legs yesterday" check, like the glute full-body days.
const ULF3_F = S('ulf3f', 'Full Body', true, [
  ['legpress', 3, 8, 12, 'A'],
  ['inclinedb', 3, 8, 12, 'A'],
  ['pullup', 3, 6, 12, 'A', 'csrow'],
  ['hipthrust', 2, 8, 12, 'B'],
  ['latraise', 2, 12, 20, 'B'],
  ['plank', 2, 30, 45, 'B'],
  ['hammer', 2, 10, 15, 'C'],
  ['ohext', 2, 10, 15, 'C'],
]);
// T4. Glute-focus full body.
const GFB_A = S('gfba', 'Glutes A', true, [
  ['hipthrust', 3, 8, 12, 'A'],
  ['squat', 3, 8, 12, 'A'],
  ['bench', 2, 8, 12, 'A'],
  ['latpull', 2, 8, 12, 'A'],
  ['abduction', 2, 12, 20, 'B'],
  ['deadbug', 2, 8, 8, 'B'],
  ['dbrow', 2, 8, 12, 'B'],
  ['latraise', 2, 12, 20, 'C'],
  ['calf', 2, 10, 15, 'C'],
]);
const GFB_B = S('gfbb', 'Glutes B', true, [
  ['rdl', 3, 8, 10, 'A'],
  ['bulgarian', 3, 8, 12, 'A'],
  ['shoulderpress', 2, 8, 12, 'A'],
  ['seatedrow', 2, 8, 12, 'A'],
  ['backext', 2, 10, 15, 'B'],
  ['plank', 2, 30, 45, 'B'],
  ['legcurl', 2, 10, 15, 'B'],
  ['curl', 2, 10, 15, 'C'],
  ['ohext', 2, 10, 15, 'C'],
]);
const GFB_C = S('gfbc', 'Glutes C', true, [
  ['bhipthrust', 3, 10, 15, 'A', 'dbhipthrust'],
  ['legpresshigh', 3, 8, 12, 'A'],
  ['inclinedb', 2, 8, 12, 'A'],
  ['pullup', 2, 6, 12, 'A'],
  ['abduction', 2, 12, 20, 'B'],
  ['revlunge', 2, 8, 12, 'B'],
  ['sideplank', 2, 20, 30, 'B'],
  ['latraise', 2, 12, 20, 'C'],
  ['facepull', 2, 12, 20, 'C'],
]);
// T5. Four-day upper and lower.
const UL4_UA = S('ul4ua', 'Upper A', false, [
  ['bench', 3, 6, 10, 'A'],
  ['seatedrow', 3, 8, 12, 'A', 'csrow'],
  ['latpull', 3, 8, 12, 'A', 'dbrow'],
  ['shoulderpress', 2, 8, 12, 'B'],
  ['latraise', 2, 12, 20, 'B'],
  ['facepull', 2, 12, 20, 'B'],
  ['curl', 2, 10, 15, 'C'],
  ['pushdown', 2, 10, 15, 'C'],
]);
const UL4_LA = S('ul4la', 'Lower A', true, [
  ['squat', 3, 6, 10, 'A'],
  ['rdl', 3, 8, 10, 'A'],
  ['legcurl', 3, 10, 15, 'A'],
  ['calf', 3, 10, 15, 'B'],
  ['deadbug', 2, 8, 8, 'B'],
  ['revlunge', 2, 8, 12, 'C'],
  ['abduction', 2, 12, 20, 'C'],
]);
const UL4_UB = S('ul4ub', 'Upper B', false, [
  ['shoulderpress', 3, 8, 12, 'A'],
  ['pullup', 3, 6, 12, 'A', 'csrow'],
  ['inclinedb', 3, 8, 12, 'A'],
  ['dbrow', 2, 8, 12, 'B'],
  ['latraise', 2, 12, 20, 'B'],
  ['plank', 2, 30, 45, 'B'],
  ['hammer', 2, 10, 15, 'C'],
  ['ohext', 2, 10, 15, 'C'],
]);
const UL4_LB = S('ul4lb', 'Lower B', true, [
  ['legpress', 3, 8, 12, 'A'],
  ['hipthrust', 3, 8, 12, 'A'],
  ['seatedlegcurl', 3, 10, 15, 'A'],
  ['calf', 3, 10, 15, 'B'],
  ['sideplank', 2, 20, 30, 'B'],
  ['legext', 2, 12, 15, 'C'],
  ['backext', 2, 10, 15, 'C', 'goodmorning'],
]);
// T6. Glute-focus upper and lower, with an optional fifth day.
const GUL_LA = S('gulla', 'Lower A: hinge and glutes', true, [
  ['hipthrust', 3, 8, 12, 'A'],
  ['rdl', 3, 8, 10, 'A'],
  ['bulgarian', 3, 8, 12, 'A'],
  ['abduction', 3, 12, 20, 'B'],
  ['backext', 2, 10, 15, 'B'],
  ['legcurl', 2, 10, 15, 'C'],
  ['calf', 2, 10, 15, 'C'],
]);
const GUL_UA = S('gulua', 'Upper A', false, [
  ['bench', 3, 6, 10, 'A'],
  ['latpull', 3, 8, 12, 'A'],
  ['shoulderpress', 3, 8, 12, 'A'],
  ['seatedrow', 2, 8, 12, 'B'],
  ['latraise', 2, 12, 20, 'B'],
  ['curl', 2, 10, 15, 'C'],
  ['ohext', 2, 10, 15, 'C'],
]);
const GUL_LB = S('gullb', 'Lower B: squat and glutes', true, [
  ['squat', 3, 6, 10, 'A'],
  ['bhipthrust', 3, 12, 15, 'A', 'slhipthrust'],
  ['stepup', 3, 8, 12, 'A'],
  ['abduction', 2, 12, 20, 'B'],
  ['deadbug', 2, 8, 8, 'B'],
  ['slrdl', 2, 8, 12, 'B'],
  ['seatedlegcurl', 2, 10, 15, 'C', 'towelcurl'],
]);
const GUL_UB = S('gulub', 'Upper B', false, [
  ['inclinedb', 3, 8, 12, 'A'],
  ['pullup', 3, 6, 12, 'A', 'csrow'],
  ['dbrow', 3, 8, 12, 'A'],
  ['latraise', 2, 12, 20, 'B'],
  ['facepull', 2, 12, 20, 'B'],
  ['plank', 2, 30, 45, 'C'],
  ['hammer', 2, 10, 15, 'C'],
]);
const GUL_G = S('gulg', 'Glutes and core', true, [
  ['hipthrust', 3, 12, 15, 'A'],
  ['pullthrough', 3, 10, 15, 'A'],
  ['abduction', 3, 15, 20, 'A'],
  ['deadbug', 2, 8, 8, 'B'],
  ['sideplank', 2, 20, 30, 'B'],
]);
// T7. Upper, lower, push, pull, legs.
const PPL_PUSH = S('push', 'Push', false, [
  ['inclinedb', 3, 8, 12, 'A'],
  ['shoulderpress', 3, 8, 12, 'A'],
  ['dip', 3, 8, 12, 'A'],
  ['latraise', 3, 12, 20, 'B'],
  ['pushdown', 2, 10, 15, 'B'],
  ['fly', 2, 12, 15, 'C'],
  ['plank', 2, 30, 45, 'C'],
]);
const PPL_PULL = S('pull', 'Pull', false, [
  ['pullorpull', 3, 6, 12, 'A'],
  ['csrow', 3, 8, 12, 'A'],
  ['facepull', 3, 12, 20, 'A'],
  ['curl', 3, 10, 15, 'B'],
  ['backext', 2, 10, 15, 'B', 'goodmorning'],
  ['hammer', 2, 10, 15, 'C'],
  ['sideplank', 2, 20, 30, 'C'],
]);
const PPL_LEGS = S('legs', 'Legs', true, [
  ['legpress', 3, 10, 15, 'A'],
  ['hipthrust', 3, 8, 12, 'A'],
  ['seatedlegcurl', 3, 10, 15, 'A'],
  ['walklunge', 2, 10, 10, 'B'],
  ['calf', 3, 10, 15, 'B'],
  ['legext', 2, 12, 15, 'C'],
  ['deadbug', 2, 8, 8, 'C'],
]);

export interface Programme {
  id: string;
  name: string;
  /** Who it suits, in a sentence. */
  who: string;
  sessions: Session[];
  /** Not offered to new lifters. */
  notNew?: boolean;
  /** Rotate the sessions across more days, each kept to about 30 minutes (tier A and the first tier B exercise). */
  rotate?: boolean;
}
export const PROGRAMMES: Record<string, Programme> = {
  fb2: {
    id: 'fb2',
    name: 'Two-day full body',
    who: 'Two sessions a week that work everything. Good for new lifters and busy spells.',
    sessions: [FB2_A, FB2_B],
  },
  fb3: {
    id: 'fb3',
    name: 'Three-day full body',
    who: 'The classic start: three full-body sessions on days apart, for general strength and fitness.',
    sessions: [FB3_A, FB3_B, FB3_C],
  },
  ulf3: {
    id: 'ulf3',
    name: 'Upper, lower, full body',
    who: 'Three days with more work for each area, for building muscle once you know the lifts.',
    sessions: [ULF3_U, ULF3_L, ULF3_F],
  },
  gfb2: {
    id: 'gfb2',
    name: 'Glute focus, two days',
    who: 'Hip thrusts, squats and hinges for the glutes, with the upper body still trained.',
    sessions: [GFB_A, GFB_B],
  },
  gfb3: {
    id: 'gfb3',
    name: 'Glute focus, three days',
    who: 'Hip thrusts, squats and hinges for the glutes, with the upper body still trained.',
    sessions: [GFB_A, GFB_B, GFB_C],
  },
  ul4: {
    id: 'ul4',
    name: 'Upper and lower, four days',
    who: 'A well-proven split for strength or muscle once you have some experience.',
    sessions: [UL4_UA, UL4_LA, UL4_UB, UL4_LB],
  },
  gul4: {
    id: 'gul4',
    name: 'Glute-focus upper and lower, four days',
    who: 'Two glute-led lower days and two upper days.',
    sessions: [GUL_LA, GUL_UA, GUL_LB, GUL_UB],
  },
  gul5: {
    id: 'gul5',
    name: 'Glute-focus upper and lower, five days',
    who: 'Two glute-led lower days, two upper days and a short glutes and core day.',
    sessions: [GUL_LA, GUL_UA, GUL_G, GUL_UB, GUL_LB],
  },
  ulppl5: {
    id: 'ulppl5',
    name: 'Upper, lower, push, pull, legs',
    who: 'The most demanding option, for experienced lifters building muscle.',
    sessions: [UL4_UA, UL4_LA, PPL_PUSH, PPL_PULL, PPL_LEGS],
    notNew: true,
  },
  rfb: {
    id: 'rfb',
    name: 'Rotating full body, short sessions',
    who: 'For training often but briefly: the three full-body days in turn, about 30 minutes each.',
    sessions: [FB3_A, FB3_B, FB3_C],
    notNew: true,
    rotate: true,
  },
};

/** One choice offered: a programme, how many sessions a week, and any extra day of walking or cardio. */
export interface Choice {
  id: string;
  lifts: number;
  /** Days of walking or cardio on top. */
  cardio?: number;
}
const C = (id: string, lifts: number, cardio = 0): Choice => (cardio ? { id, lifts, cardio } : { id, lifts });
/** The programmes that suit a number of days and a goal, best first (from the evidence summary's table). */
const TABLE: Record<number, Record<Goal, Choice[]>> = {
  2: {
    general: [C('fb2', 2), C('gfb2', 2)],
    muscle: [C('fb2', 2), C('gfb2', 2)],
    glute: [C('gfb2', 2), C('fb2', 2)],
  },
  3: {
    general: [C('fb3', 3), C('ulf3', 3), C('gfb3', 3)],
    muscle: [C('ulf3', 3), C('fb3', 3), C('gfb3', 3)],
    glute: [C('gfb3', 3), C('ulf3', 3), C('fb3', 3)],
  },
  4: {
    general: [C('ul4', 4), C('rfb', 4), C('fb3', 3, 1)],
    muscle: [C('ul4', 4), C('gul4', 4), C('rfb', 4)],
    glute: [C('gul4', 4), C('ul4', 4), C('gfb3', 3, 1)],
  },
  5: {
    general: [C('rfb', 5), C('ul4', 4, 1), C('ulppl5', 5)],
    muscle: [C('ulppl5', 5), C('ul4', 4, 1), C('rfb', 5)],
    glute: [C('gul5', 5), C('gul4', 4, 1), C('ulppl5', 5)],
  },
};

/** What to offer for a number of days (2 to 5), a goal and experience. New lifters aren't offered the most demanding
 *  options, and with 4 or 5 days they're offered three full-body days plus walking or cardio first. */
export function choices(days: number, goal: Goal, level: Level): Choice[] {
  const d = Math.min(5, Math.max(2, Math.round(days)));
  let list = TABLE[d]?.[goal] ?? [];
  if (level === 'new') {
    list = list.filter((x) => !PROGRAMMES[x.id]?.notNew);
    if (d >= 4)
      list = [C(goal === 'glute' ? 'gfb3' : 'fb3', 3, d - 3), ...list.filter((x) => !(x.lifts === 3 && x.cardio))];
  }
  return list;
}

/** Warnings worth saying for a choice: fewer days or shorter sessions than the goal needs, and home pulling. */
export function notes(c: Choice, goal: Goal, length: Length, place: Place, level: Level = 'some'): string[] {
  const out: string[] = [];
  if (c.lifts === 2 && goal !== 'general')
    out.push('Progress is slower on two days than on three or four, but still worthwhile and within NHS guidance.');
  if (c.lifts === 2 && goal === 'muscle' && length < 60 && level !== 'new')
    out.push('Sixty-minute sessions suit this best, if you can.');
  if (length === 30 && goal === 'muscle' && !PROGRAMMES[c.id]?.rotate)
    out.push('Thirty-minute sessions may give fewer sets per muscle than building muscle needs.');
  if (place === 'home' && ['ulf3', 'ul4', 'gul4', 'gul5', 'ulppl5'].includes(c.id))
    out.push('A doorway pull-up bar makes the pulling exercises better at home.');
  if (c.cardio)
    out.push(`Plus ${['', 'one day', 'two days'][c.cardio] ?? `${c.cardio} days`} of brisk walking or cardio.`);
  return out;
}

const TIERS: Record<Length, Tier[]> = { 30: ['A'], 45: ['A', 'B'], 60: ['A', 'B', 'C'] };

/** The workouts a choice writes into the plan: names, the order to do them in, and how many a week. Exercise ids
 *  are the catalogue's, so a lift done before (a hip thrust, say) keeps its history. */
export function buildProgramme(
  c: Choice,
  length: Length,
  place: Place,
): { workouts: Record<string, Workout>; order: string[]; lifts: number } | null {
  const p = PROGRAMMES[c.id];
  if (!p) return null;
  const workouts: Record<string, Workout> = {};
  for (const s of p.sessions) {
    let items = s.items;
    if (p.rotate) {
      // Rotating: tier A and the first tier B exercise, about 30 minutes.
      const b = items.find((x) => x[4] === 'B');
      items = [...items.filter((x) => x[4] === 'A'), ...(b ? [b] : [])];
    } else items = items.filter((x) => TIERS[length].includes(x[4]));
    workouts[s.key] = {
      name: s.name,
      lower: s.lower,
      // A short glutes and core day stays short (30 to 45 minutes) whatever the other days' length.
      mins: p.rotate ? 30 : s.key === 'gulg' ? Math.min(45, length) : length,
      items: items.map(([id, sets, lo, hi, , homeId]): Exercise => {
        const useId = place === 'home' ? (homeId ?? EX[id]?.home ?? id) : id,
          e = EX[useId] ?? EX[id];
        return {
          id: useId,
          n: e?.n ?? useId,
          sets,
          lo,
          hi,
          w: null,
          step: e?.step ?? 2.5,
          ...(e?.sec ? { u: 'sec' as const } : {}),
        };
      }),
    };
  }
  return { workouts, order: p.sessions.map((s) => s.key), lifts: c.lifts };
}

/** Every exercise id a programme can use, for checks. */
export const PROGRAMME_EXERCISES: readonly string[] = Object.keys(EX);
/** Exercises that need a gym (they have a home version), for checks. */
export const GYM_ONLY: readonly string[] = Object.keys(EX).filter((k) => EX[k]?.home);
/** New lifters keep sessions to 45 minutes for their first weeks. */
export const lengthFor = (level: Level, length: Length): Length => (level === 'new' && length === 60 ? 45 : length);
