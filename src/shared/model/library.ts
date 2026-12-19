// The exercise library (fix 8, 18 Dec: the workout audit): every exercise a prebuilt split, your own split or a swap
// can use, by id. Each has its weight step, seconds rather than reps where it is held, its version for home (dumbbells
// and a bench) when it needs a gym, the kit it needs (free weights, a machine or cable, or the body), and its movement
// pattern, which is what a swap stays within. General guidance for healthy adults, not personal medical advice.

/** New to lifting, back after a break of three months or more (or 65 and over), some experience, or plenty. */
export type Level = 'new' | 'back' | 'some' | 'experienced';
export type Place = 'gym' | 'home';
/** The kit a person would rather use at the gym (owner, 18 Dec 23:08): free weights, machines and cables, or a mix
 *  (the split as built). */
export type Equip = 'free' | 'machine' | 'mix';
export const isEquip = (v: unknown): v is Equip => v === 'free' || v === 'machine' || v === 'mix';
/** Minutes a session, when asked. */
export type Length = 30 | 45 | 60;
/** Free weights (barbells, dumbbells, kettlebells), a machine or cable, or the body alone. */
export type Kit = 'free' | 'machine' | 'body';
/** The movement an exercise trains. A swap stays within one. */
export type Pattern =
  | 'squat'
  | 'hinge'
  | 'thrust'
  | 'single'
  | 'kneeext'
  | 'kneeflex'
  | 'abduct'
  | 'calf'
  | 'calfbent'
  | 'hpush'
  | 'fly'
  | 'vpush'
  | 'lateral'
  | 'reardelt'
  | 'hpull'
  | 'vpull'
  | 'biceps'
  | 'triceps'
  | 'trunk';
export const PATTERNS: readonly Pattern[] = [
  'squat',
  'hinge',
  'thrust',
  'single',
  'kneeext',
  'kneeflex',
  'abduct',
  'calf',
  'calfbent',
  'hpush',
  'fly',
  'vpush',
  'lateral',
  'reardelt',
  'hpull',
  'vpull',
  'biceps',
  'triceps',
  'trunk',
];
/** An exercise in the library: its name, the weight step for progression, seconds rather than reps, the version for
 *  home when it needs a gym, its kit and its movement pattern. */
export interface Ex {
  n: string;
  step: number;
  sec?: boolean;
  home?: string;
  kit: Kit;
  pattern: Pattern;
}
// Names say "per leg" or "per side" where it applies, so the reps are clear.
const EX: Record<string, Ex> = {
  squat: { n: 'Back squat', step: 2.5, home: 'gobletsquat', kit: 'free', pattern: 'squat' },
  gobletsquat: { n: 'Goblet squat', step: 2, kit: 'free', pattern: 'squat' },
  bench: { n: 'Bench press', step: 2.5, home: 'dbbench', kit: 'free', pattern: 'hpush' },
  dbbench: { n: 'Dumbbell bench press', step: 2, kit: 'free', pattern: 'hpush' },
  seatedrow: { n: 'Seated cable row', step: 2.5, home: 'dbrow', kit: 'machine', pattern: 'hpull' },
  dbrow: { n: 'One-arm dumbbell row (per arm)', step: 2, kit: 'free', pattern: 'hpull' },
  csrow: { n: 'Chest-supported dumbbell row', step: 2, kit: 'free', pattern: 'hpull' },
  rdl: { n: 'Romanian deadlift', step: 2.5, home: 'dbrdl', kit: 'free', pattern: 'hinge' },
  dbrdl: { n: 'Dumbbell Romanian deadlift', step: 2, kit: 'free', pattern: 'hinge' },
  latraise: { n: 'Dumbbell lateral raise', step: 1, kit: 'free', pattern: 'lateral' },
  deadbug: { n: 'Dead bug (per side)', step: 0, kit: 'body', pattern: 'trunk' },
  curl: { n: 'Dumbbell biceps curl', step: 1, kit: 'free', pattern: 'biceps' },
  hammer: { n: 'Dumbbell hammer curl', step: 1, kit: 'free', pattern: 'biceps' },
  calf: { n: 'Standing calf raise', step: 2.5, home: 'slcalf', kit: 'machine', pattern: 'calf' },
  slcalf: { n: 'Single-leg dumbbell calf raise (per leg)', step: 2, kit: 'free', pattern: 'calf' },
  // The bent-knee calf raise (19 Dec, the strength-for-runners research: both straight- and bent-knee raises). A bent
  // knee trains the calf differently, so it has a pattern of its own and never stands in for a straight-knee raise.
  seatedcalf: { n: 'Seated calf raise', step: 5, home: 'bentcalf', kit: 'machine', pattern: 'calfbent' },
  bentcalf: { n: 'Seated dumbbell calf raise', step: 2, kit: 'free', pattern: 'calfbent' },
  legpress: { n: 'Leg press', step: 5, home: 'bulgarian', kit: 'machine', pattern: 'squat' },
  bulgarian: { n: 'Dumbbell Bulgarian split squat (per leg)', step: 2, kit: 'free', pattern: 'single' },
  latpull: { n: 'Lat pulldown', step: 2.5, home: 'csrow', kit: 'machine', pattern: 'vpull' },
  shoulderpress: { n: 'Seated dumbbell overhead press', step: 2, kit: 'free', pattern: 'vpush' },
  hipthrust: { n: 'Hip thrust', step: 2.5, home: 'dbhipthrust', kit: 'free', pattern: 'thrust' },
  dbhipthrust: { n: 'Dumbbell hip thrust', step: 2, kit: 'free', pattern: 'thrust' },
  bhipthrust: { n: 'Hip thrust, B-stance', step: 2.5, kit: 'free', pattern: 'thrust' },
  slhipthrust: { n: 'Single-leg dumbbell hip thrust (per leg)', step: 2, kit: 'free', pattern: 'thrust' },
  dbrdllight: { n: 'Dumbbell Romanian deadlift, lighter', step: 2, kit: 'free', pattern: 'hinge' },
  legcurl: { n: 'Lying leg curl', step: 2.5, home: 'towelcurl', kit: 'machine', pattern: 'kneeflex' },
  seatedlegcurl: { n: 'Seated leg curl', step: 2.5, home: 'slrdl', kit: 'machine', pattern: 'kneeflex' },
  towelcurl: { n: 'Sliding towel leg curl', step: 0, kit: 'body', pattern: 'kneeflex' },
  slrdl: { n: 'Dumbbell single-leg Romanian deadlift (per leg)', step: 2, kit: 'free', pattern: 'hinge' },
  plank: { n: 'Plank', step: 0, sec: true, kit: 'body', pattern: 'trunk' },
  sideplank: { n: 'Side plank (per side)', step: 0, sec: true, kit: 'body', pattern: 'trunk' },
  pushdown: { n: 'Triceps pushdown', step: 2.5, home: 'ohext', kit: 'machine', pattern: 'triceps' },
  ohext: { n: 'Dumbbell overhead triceps extension', step: 1, kit: 'free', pattern: 'triceps' },
  facepull: { n: 'Face pull', step: 2.5, home: 'reardelt', kit: 'machine', pattern: 'reardelt' },
  reardelt: { n: 'Dumbbell rear-delt fly', step: 1, kit: 'free', pattern: 'reardelt' },
  splitsquat: { n: 'Dumbbell split squat (per leg)', step: 2, kit: 'free', pattern: 'single' },
  inclinedb: { n: 'Incline dumbbell press', step: 2, kit: 'free', pattern: 'hpush' },
  // Fix 14 (18 Dec): the two "or" entries are separate lifts, so history, weight steps and swaps are clean.
  pullup: { n: 'Pull-up', step: 0, home: 'dbrow', kit: 'body', pattern: 'vpull' },
  asstpullup: { n: 'Assisted pull-up', step: 5, home: 'dbrow', kit: 'machine', pattern: 'vpull' },
  revlunge: { n: 'Dumbbell reverse lunge (per leg)', step: 2, kit: 'free', pattern: 'single' },
  walklunge: { n: 'Dumbbell walking lunge (per leg)', step: 2, kit: 'free', pattern: 'single' },
  stepup: { n: 'Dumbbell step-up (per leg)', step: 2, kit: 'free', pattern: 'single' },
  legext: { n: 'Leg extension', step: 2.5, home: 'hegoblet', kit: 'machine', pattern: 'kneeext' },
  hegoblet: { n: 'Heel-elevated goblet squat', step: 2, kit: 'free', pattern: 'squat' },
  abduction: { n: 'Seated hip abduction', step: 5, home: 'sideabd', kit: 'machine', pattern: 'abduct' },
  sideabd: { n: 'Side-lying hip abduction (per leg)', step: 0, kit: 'body', pattern: 'abduct' },
  backext: { n: '45-degree back extension', step: 2.5, home: 'slhipthrust', kit: 'machine', pattern: 'hinge' },
  goodmorning: { n: 'Dumbbell good morning (light)', step: 2, kit: 'free', pattern: 'hinge' },
  dip: { n: 'Assisted dip', step: 0, home: 'cgdbbench', kit: 'machine', pattern: 'hpush' },
  cgdbbench: { n: 'Close-grip dumbbell bench press', step: 2, kit: 'free', pattern: 'hpush' },
  fly: { n: 'Cable fly', step: 2.5, home: 'dbfly', kit: 'machine', pattern: 'fly' },
  dbfly: { n: 'Dumbbell fly', step: 1, kit: 'free', pattern: 'fly' },
  pullthrough: { n: 'Cable pull-through', step: 2.5, home: 'dbrdllight', kit: 'machine', pattern: 'hinge' },
  legpresshigh: { n: 'Leg press, feet high', step: 5, home: 'stepup', kit: 'machine', pattern: 'squat' },
  // Phase L4: the few lifts the prebuilt splits (splits.ts) need that the programmes didn't use. The bent-over row keeps
  // the starter workouts' id, so its logged history and demo carry on.
  deadlift: { n: 'Deadlift', step: 2.5, home: 'dbrdl', kit: 'free', pattern: 'hinge' },
  ohp: { n: 'Standing overhead press', step: 2.5, home: 'shoulderpress', kit: 'free', pattern: 'vpush' },
  bbrow: { n: 'Bent-over row', step: 2.5, home: 'dbrow', kit: 'free', pattern: 'hpull' },
  // Fix 8 (18 Dec, the workout audit): machine versions for the slots that had none, and four gym staples. Each one's
  // home version is its free-weight twin.
  chestpress: { n: 'Chest press machine', step: 5, home: 'dbbench', kit: 'machine', pattern: 'hpush' },
  machinepress: { n: 'Shoulder press machine', step: 5, home: 'shoulderpress', kit: 'machine', pattern: 'vpush' },
  hipthrustm: { n: 'Hip thrust machine', step: 5, home: 'dbhipthrust', kit: 'machine', pattern: 'thrust' },
  smithsplit: {
    n: 'Smith machine split squat (per leg)',
    step: 2.5,
    home: 'splitsquat',
    kit: 'machine',
    pattern: 'single',
  },
  machinelat: { n: 'Machine lateral raise', step: 2.5, home: 'latraise', kit: 'machine', pattern: 'lateral' },
  preacher: { n: 'Machine preacher curl', step: 2.5, home: 'curl', kit: 'machine', pattern: 'biceps' },
  pecdeck: { n: 'Pec deck', step: 5, home: 'dbfly', kit: 'machine', pattern: 'fly' },
  revpecdeck: { n: 'Reverse pec deck', step: 5, home: 'reardelt', kit: 'machine', pattern: 'reardelt' },
  machinerow: { n: 'Machine row', step: 5, home: 'dbrow', kit: 'machine', pattern: 'hpull' },
  hacksquat: { n: 'Hack squat', step: 5, home: 'gobletsquat', kit: 'machine', pattern: 'squat' },
};
/** The exercise library, by id (read-only). */
export const EXERCISES: Readonly<Record<string, Readonly<Ex>>> = EX;
/** Every library id. */
export const LIBRARY_IDS: readonly string[] = Object.keys(EX);
/** Exercises that need a gym: each has a home version. */
export const GYM_ONLY: readonly string[] = Object.keys(EX).filter((k) => EX[k]?.home);
/** A library exercise, or undefined for one added by hand. */
export const libEx = (id: string): Readonly<Ex> | undefined => (Object.hasOwn(EX, id) ? EX[id] : undefined);
