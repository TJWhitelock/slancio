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
/** Minutes a session, when asked. */
export type Length = 30 | 45 | 60 | 75;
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
  | 'trunk'
  // Team and Racket sport (22 Dec, the team-racket plan Q2): side lunges, inner-thigh work and outward shoulder turns,
  // each a movement of its own, so a swap stays within it (a side lunge never stands in for a one-leg lift).
  | 'sideways'
  | 'adduct'
  | 'cuff';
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
  'sideways',
  'adduct',
  'cuff',
];
/** What a person has at home (home-kit plan, 20 Dec; owner's answer 1): resistance bands, a pull-up bar, dumbbells, a
 *  kettlebell, a bench, a sturdy chair or step, a rucksack that can be filled. None of them ("Nothing") is the floor and
 *  a wall only: nothing is assumed (agreed rule J). */
export type HomeKit = 'bands' | 'bar' | 'dumbbells' | 'kettlebell' | 'bench' | 'chair' | 'rucksack';
export const HOME_KITS: readonly HomeKit[] = ['bands', 'bar', 'dumbbells', 'kettlebell', 'bench', 'chair', 'rucksack'];
/** The kit as set-up and Settings list it, and as a row's value says it ("Chair or step, Rucksack"). */
export const KIT_WORDS: Readonly<Record<HomeKit, { l: string; short: string }>> = {
  bands: { l: 'Resistance bands', short: 'Bands' },
  bar: { l: 'Pull-up bar', short: 'Pull-up bar' },
  dumbbells: { l: 'Dumbbells', short: 'Dumbbells' },
  kettlebell: { l: 'Kettlebell', short: 'Kettlebell' },
  bench: { l: 'Bench', short: 'Bench' },
  chair: { l: 'Sturdy chair or step', short: 'Chair or step' },
  rucksack: { l: 'Rucksack you can fill', short: 'Rucksack' },
};
/** What a home plan built before the kit was asked used (owner's answer 9): dumbbells and a bench. */
export const OLD_HOME_KIT: readonly HomeKit[] = ['dumbbells', 'bench'];
/** The kit, cleaned: known keys, once each, in list order; undefined for anything that isn't a list (not asked). */
export function cleanKit(v: unknown): HomeKit[] | undefined {
  if (!Array.isArray(v)) return undefined;
  return HOME_KITS.filter((k) => v.includes(k));
}
/** "Dumbbells, Bench", or "Nothing". */
export const kitText = (kit: readonly HomeKit[]): string =>
  kit.length
    ? HOME_KITS.filter((k) => kit.includes(k))
        .map((k) => KIT_WORDS[k].short)
        .join(', ')
    : 'Nothing';
/** A need: one piece of kit, a weight (dumbbells or a kettlebell) or something to step on or sit on (a chair, a step
 *  or a bench). */
export type Need = HomeKit | 'weight' | 'step';
/** An exercise in the library: its name, the weight step for progression, seconds rather than reps, the version for
 *  home when it needs a gym, its kit and its movement pattern. Home-kit plan (20 Dec): what it needs at home (all of
 *  them; none is the floor), whether it needs a gym, whether it is done for reps with no weight to add (bodyweight,
 *  bands, a rucksack), and whether it is for home only (never offered at the gym, so gym plans stay as they are). */
export interface Ex {
  n: string;
  step: number;
  sec?: boolean;
  home?: string;
  kit: Kit;
  pattern: Pattern;
  needs?: readonly Need[];
  /** A barbell lift: a gym only (machines and cables are too). */
  gym?: true;
  /** Done for reps with no weight to add: bodyweight, bands, a rucksack (home-kit plan section 7's reps and rest). */
  bw?: true;
  /** Home only. */
  hk?: true;
}
/** A home-only entry done for reps with no weight to add (bodyweight, bands, a rucksack). */
function B(n: string, pattern: Pattern, needs: readonly Need[] = []): Ex {
  return { n, step: 0, kit: 'body', pattern, needs, bw: true, hk: true };
}
/** A home-only entry with a weight: dumbbells (2 kg a step) or a kettlebell (4 kg). */
function W(n: string, pattern: Pattern, kit: 'dumbbells' | 'kettlebell'): Ex {
  return { n, step: kit === 'kettlebell' ? 4 : 2, kit: 'free', pattern, needs: [kit], hk: true };
}
// Names say "per leg" or "per side" where it applies, so the reps are clear.
const EX: Record<string, Ex> = {
  squat: { n: 'Back squat', step: 2.5, gym: true, home: 'gobletsquat', kit: 'free', pattern: 'squat' },
  gobletsquat: { n: 'Goblet squat', step: 2, kit: 'free', pattern: 'squat', needs: ['weight'] },
  bench: { n: 'Bench press', step: 2.5, gym: true, home: 'dbbench', kit: 'free', pattern: 'hpush' },
  dbbench: { n: 'Dumbbell bench press', step: 2, kit: 'free', pattern: 'hpush', needs: ['dumbbells', 'bench'] },
  seatedrow: { n: 'Seated cable row', step: 2.5, home: 'dbrow', kit: 'machine', pattern: 'hpull' },
  dbrow: { n: 'One-arm dumbbell row (per arm)', step: 2, kit: 'free', pattern: 'hpull', needs: ['dumbbells', 'step'] },
  csrow: { n: 'Chest-supported dumbbell row', step: 2, kit: 'free', pattern: 'hpull', needs: ['dumbbells', 'bench'] },
  rdl: { n: 'Romanian deadlift', step: 2.5, gym: true, home: 'dbrdl', kit: 'free', pattern: 'hinge' },
  dbrdl: { n: 'Dumbbell Romanian deadlift', step: 2, kit: 'free', pattern: 'hinge', needs: ['dumbbells'] },
  latraise: { n: 'Dumbbell lateral raise', step: 1, kit: 'free', pattern: 'lateral', needs: ['dumbbells'] },
  deadbug: { n: 'Dead bug (per side)', step: 0, kit: 'body', pattern: 'trunk', needs: [] },
  curl: { n: 'Dumbbell biceps curl', step: 1, kit: 'free', pattern: 'biceps', needs: ['dumbbells'] },
  hammer: { n: 'Dumbbell hammer curl', step: 1, kit: 'free', pattern: 'biceps', needs: ['dumbbells'] },
  calf: { n: 'Standing calf raise', step: 2.5, home: 'slcalf', kit: 'machine', pattern: 'calf' },
  slcalf: {
    n: 'Single-leg dumbbell calf raise (per leg)',
    step: 2,
    kit: 'free',
    pattern: 'calf',
    needs: ['dumbbells'],
  },
  // The bent-knee calf raise (19 Dec, the strength-for-runners research: both straight- and bent-knee raises). A bent
  // knee trains the calf differently, so it has a pattern of its own and never stands in for a straight-knee raise.
  seatedcalf: { n: 'Seated calf raise', step: 5, home: 'bentcalf', kit: 'machine', pattern: 'calfbent' },
  bentcalf: {
    n: 'Seated dumbbell calf raise',
    step: 2,
    kit: 'free',
    pattern: 'calfbent',
    needs: ['dumbbells', 'step'],
  },
  legpress: { n: 'Leg press', step: 5, home: 'bulgarian', kit: 'machine', pattern: 'squat' },
  bulgarian: {
    n: 'Dumbbell Bulgarian split squat (per leg)',
    step: 2,
    kit: 'free',
    pattern: 'single',
    needs: ['dumbbells', 'step'],
  },
  latpull: { n: 'Lat pulldown', step: 2.5, home: 'csrow', kit: 'machine', pattern: 'vpull' },
  shoulderpress: {
    n: 'Seated dumbbell overhead press',
    step: 2,
    kit: 'free',
    pattern: 'vpush',
    needs: ['dumbbells', 'bench'],
  },
  hipthrust: { n: 'Hip thrust', step: 2.5, gym: true, home: 'dbhipthrust', kit: 'free', pattern: 'thrust' },
  dbhipthrust: { n: 'Dumbbell hip thrust', step: 2, kit: 'free', pattern: 'thrust', needs: ['dumbbells', 'bench'] },
  bhipthrust: { n: 'Hip thrust, B-stance', step: 2.5, gym: true, kit: 'free', pattern: 'thrust' },
  slhipthrust: {
    n: 'Single-leg dumbbell hip thrust (per leg)',
    step: 2,
    kit: 'free',
    pattern: 'thrust',
    needs: ['dumbbells', 'bench'],
  },
  dbrdllight: {
    n: 'Dumbbell Romanian deadlift, lighter',
    step: 2,
    kit: 'free',
    pattern: 'hinge',
    needs: ['dumbbells'],
  },
  legcurl: { n: 'Lying leg curl', step: 2.5, home: 'towelcurl', kit: 'machine', pattern: 'kneeflex' },
  seatedlegcurl: { n: 'Seated leg curl', step: 2.5, home: 'slrdl', kit: 'machine', pattern: 'kneeflex' },
  towelcurl: { n: 'Sliding towel leg curl', step: 0, kit: 'body', pattern: 'kneeflex', needs: [] },
  slrdl: {
    n: 'Dumbbell single-leg Romanian deadlift (per leg)',
    step: 2,
    kit: 'free',
    pattern: 'hinge',
    needs: ['dumbbells'],
  },
  plank: { n: 'Plank', step: 0, sec: true, kit: 'body', pattern: 'trunk', needs: [] },
  sideplank: { n: 'Side plank (per side)', step: 0, sec: true, kit: 'body', pattern: 'trunk', needs: [] },
  pushdown: { n: 'Triceps pushdown', step: 2.5, home: 'ohext', kit: 'machine', pattern: 'triceps' },
  ohext: { n: 'Dumbbell overhead triceps extension', step: 1, kit: 'free', pattern: 'triceps', needs: ['dumbbells'] },
  facepull: { n: 'Face pull', step: 2.5, home: 'reardelt', kit: 'machine', pattern: 'reardelt' },
  reardelt: { n: 'Dumbbell rear-delt fly', step: 1, kit: 'free', pattern: 'reardelt', needs: ['dumbbells'] },
  splitsquat: { n: 'Dumbbell split squat (per leg)', step: 2, kit: 'free', pattern: 'single', needs: ['dumbbells'] },
  inclinedb: { n: 'Incline dumbbell press', step: 2, kit: 'free', pattern: 'hpush', needs: ['dumbbells', 'bench'] },
  // Fix 14 (18 Dec): the two "or" entries are separate lifts, so history, weight steps and swaps are clean.
  pullup: { n: 'Pull-up', step: 0, home: 'dbrow', kit: 'body', pattern: 'vpull', needs: ['bar'] },
  asstpullup: { n: 'Assisted pull-up', step: 5, home: 'dbrow', kit: 'machine', pattern: 'vpull' },
  revlunge: { n: 'Dumbbell reverse lunge (per leg)', step: 2, kit: 'free', pattern: 'single', needs: ['dumbbells'] },
  walklunge: { n: 'Dumbbell walking lunge (per leg)', step: 2, kit: 'free', pattern: 'single', needs: ['dumbbells'] },
  stepup: { n: 'Dumbbell step-up (per leg)', step: 2, kit: 'free', pattern: 'single', needs: ['dumbbells', 'step'] },
  legext: { n: 'Leg extension', step: 2.5, home: 'hegoblet', kit: 'machine', pattern: 'kneeext' },
  hegoblet: { n: 'Heel-elevated goblet squat', step: 2, kit: 'free', pattern: 'squat', needs: ['weight'] },
  abduction: { n: 'Seated hip abduction', step: 5, home: 'sideabd', kit: 'machine', pattern: 'abduct' },
  sideabd: { n: 'Side-lying hip abduction (per leg)', step: 0, kit: 'body', pattern: 'abduct', needs: [] },
  backext: { n: '45-degree back extension', step: 2.5, home: 'slhipthrust', kit: 'machine', pattern: 'hinge' },
  goodmorning: { n: 'Dumbbell good morning (light)', step: 2, kit: 'free', pattern: 'hinge', needs: ['dumbbells'] },
  dip: { n: 'Assisted dip', step: 0, home: 'cgdbbench', kit: 'machine', pattern: 'hpush' },
  cgdbbench: {
    n: 'Close-grip dumbbell bench press',
    step: 2,
    kit: 'free',
    pattern: 'hpush',
    needs: ['dumbbells', 'bench'],
  },
  fly: { n: 'Cable fly', step: 2.5, home: 'dbfly', kit: 'machine', pattern: 'fly' },
  dbfly: { n: 'Dumbbell fly', step: 1, kit: 'free', pattern: 'fly', needs: ['dumbbells', 'bench'] },
  pullthrough: { n: 'Cable pull-through', step: 2.5, home: 'dbrdllight', kit: 'machine', pattern: 'hinge' },
  legpresshigh: { n: 'Leg press, feet high', step: 5, home: 'stepup', kit: 'machine', pattern: 'squat' },
  // Phase L4: the few lifts the prebuilt splits (splits.ts) need that the programmes didn't use. The bent-over row keeps
  // the starter workouts' id, so its logged history and demo carry on.
  deadlift: { n: 'Deadlift', step: 2.5, gym: true, home: 'dbrdl', kit: 'free', pattern: 'hinge' },
  ohp: { n: 'Standing overhead press', step: 2.5, gym: true, home: 'shoulderpress', kit: 'free', pattern: 'vpush' },
  bbrow: { n: 'Bent-over row', step: 2.5, gym: true, home: 'dbrow', kit: 'free', pattern: 'hpull' },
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
  // Home-kit plan (20 Dec), section 5: the bodyweight ladders, each rung its own entry (its own history and demo, as
  // fix 14 did for pull-ups), easiest first. Home only. "step" means a sturdy chair, a step or a bench.
  wallpush: B('Wall push-up', 'hpush'),
  inclinepush: B('Incline push-up', 'hpush', ['step']),
  kneepush: B('Knee push-up', 'hpush'),
  pushup: B('Push-up', 'hpush'),
  slowpush: B('Slow push-up', 'hpush'),
  feetpush: B('Feet-raised push-up', 'hpush', ['step']),
  archerpush: B('Archer push-up (per side)', 'hpush'),
  cgkneepush: B('Close-grip knee push-up', 'triceps'),
  cgpush: B('Close-grip push-up', 'triceps'),
  pikepush: B('Pike push-up', 'vpush'),
  feetpike: B('Feet-raised pike push-up', 'vpush', ['step']),
  sitstand: B('Sit-to-stand', 'squat', ['step']),
  bwsquat: B('Bodyweight squat', 'squat'),
  slowsquat: B('Slow squat', 'squat'),
  splitsup: B('Split squat, holding a support (per leg)', 'single'),
  bwsplit: B('Split squat (per leg)', 'single'),
  bwlunge: B('Reverse lunge (per leg)', 'single'),
  bwstepup: B('Step-up (per leg)', 'single', ['step']),
  bwbulgarian: B('Bulgarian split squat (per leg)', 'single', ['step']),
  shrimpwall: B('Shrimp squat, hand on a wall (per leg)', 'single'),
  shrimp: B('Shrimp squat (per leg)', 'single'),
  slsitstand: B('One-leg sit-to-stand (per leg)', 'single', ['step']),
  bridge: B('Glute bridge', 'thrust'),
  slbridge: B('One-leg glute bridge (per leg)', 'thrust'),
  bwhipthrust: B('Hip thrust, back on a bench', 'thrust', ['bench']),
  bwslhipthrust: B('One-leg hip thrust (per leg)', 'thrust', ['bench']),
  bwslrdl: B('One-leg Romanian deadlift (per leg)', 'hinge'),
  slowcurl: B('Slow-lowering sliding leg curl', 'kneeflex'),
  sltowelcurl: B('One-leg sliding leg curl (per leg)', 'kneeflex'),
  towelrow: { ...B('Towel row hold', 'hpull'), sec: true },
  hang: { ...B('Hang', 'vpull', ['bar']), sec: true },
  negpull: B('Slow-lowering pull-up', 'vpull', ['bar']),
  chinup: B('Chin-up', 'vpull', ['bar']),
  yraise: B('Floor Y raise', 'reardelt'),
  calf2sup: B('Two-leg calf raise, holding a support', 'calf'),
  calf2: B('Two-leg calf raise', 'calf'),
  calf1: B('One-leg calf raise (per leg)', 'calf'),
  slowcalf1: B('Slow one-leg calf raise (per leg)', 'calf'),
  bentcalf2: B('Bent-knee calf raise', 'calfbent'),
  bentcalf1: B('One-leg bent-knee calf raise (per leg)', 'calfbent'),
  hollow: { ...B('Hollow hold', 'trunk'), sec: true },
  hangknee: B('Hanging knee raise', 'trunk', ['bar']),
  // The second batch: weights without a bench, a kettlebell, a rucksack and bands. Bands only with no anchor (owner's
  // answer 4): round the feet, under the feet, across the back, pulled apart.
  floorpress: W('Dumbbell floor press', 'hpush', 'dumbbells'),
  standpress: W('Standing dumbbell overhead press', 'vpush', 'dumbbells'),
  dbbridge: W('Dumbbell glute bridge', 'thrust', 'dumbbells'),
  kbrdl: W('Kettlebell Romanian deadlift', 'hinge', 'kettlebell'),
  kbrow: W('One-arm kettlebell row (per arm)', 'hpull', 'kettlebell'),
  kbpress: W('One-arm kettlebell overhead press (per arm)', 'vpush', 'kettlebell'),
  rucksquat: B('Rucksack squat', 'squat', ['rucksack']),
  ruckrdl: B('Rucksack Romanian deadlift', 'hinge', ['rucksack']),
  ruckrow: B('Rucksack row', 'hpull', ['rucksack']),
  ruckcurl: B('Rucksack curl', 'biceps', ['rucksack']),
  bandrow: B('Seated band row', 'hpull', ['bands']),
  bandapart: B('Band pull-apart', 'reardelt', ['bands']),
  bandpush: B('Band push-up', 'hpush', ['bands']),
  bandpress: B('Band overhead press', 'vpush', ['bands']),
  bandrdl: B('Band Romanian deadlift', 'hinge', ['bands']),
  bandraise: B('Band lateral raise', 'lateral', ['bands']),
  bandcurl: B('Band curl', 'biceps', ['bands']),
  bandext: B('Band triceps extension', 'triceps', ['bands']),
  // Team and Racket sport (22 Dec, the team-racket plan's table; owner's answers all Recommended). The side lunge has a
  // gym version with a weight at the chest and a bodyweight one that the gym can swap to too; at home at 65 and over,
  // one holding a support. Hip adduction keeps the starter programme's id, so its demo, cue and history carry over.
  // The Pallof press takes the place of a plank (the side plank at home: a band one needs an anchor). Outward shoulder
  // turns: cable, side-lying with a dumbbell, or a band held in both hands (no anchor); none with nothing at home.
  gobletside: { n: 'Goblet side lunge (per leg)', step: 2, kit: 'free', pattern: 'sideways', needs: ['weight'] },
  bwside: { n: 'Side lunge (per leg)', step: 0, kit: 'body', pattern: 'sideways', needs: [] },
  sidesup: B('Side lunge, holding a support (per leg)', 'sideways'),
  adduction: { n: 'Seated hip adduction', step: 5, home: 'sideadd', kit: 'machine', pattern: 'adduct' },
  sideadd: { n: 'Side-lying inner-thigh raise (per leg)', step: 0, kit: 'body', pattern: 'adduct', needs: [] },
  pallof: { n: 'Cable Pallof press (per side)', step: 2.5, home: 'sideplank', kit: 'machine', pattern: 'trunk' },
  cableer: { n: 'Cable external rotation (per arm)', step: 2.5, home: 'dber', kit: 'machine', pattern: 'cuff' },
  dber: {
    n: 'Side-lying dumbbell external rotation (per arm)',
    step: 1,
    kit: 'free',
    pattern: 'cuff',
    needs: ['dumbbells'],
  },
  bander: B('Band external rotation, both arms', 'cuff', ['bands']),
};
/** The exercise library, by id (read-only). */
export const EXERCISES: Readonly<Record<string, Readonly<Ex>>> = EX;
/** Every library id. */
export const LIBRARY_IDS: readonly string[] = Object.keys(EX);
/** The first day Team and Racket sport's library entries count on a day (review, 22 Dec: past days never change). The
 *  starter programme's hip adduction had no entry before, so a day before this keeps it as it was: no home version (a
 *  home day with no kit asked keeps it, so its logged sets still show; one from the kit leaves it out) and not a leg
 *  lift for the race plans. New and re-run plans, and every day from this one, use the entry. Must not be before the
 *  day this version reaches people. */
export const SPORT_EX_FROM = '2026-12-23';
/** Ids that were in a plan (the starter programme) before they had a library entry. */
const KNOWN_FROM: Readonly<Record<string, string>> = { adduction: SPORT_EX_FROM };
/** The library entry as a day saw it: undefined for an id that had no entry yet on day `d` (KNOWN_FROM). With no day,
 *  as it is now. */
export function libOn(id: string, d?: string): Readonly<Ex> | undefined {
  const from = Object.hasOwn(KNOWN_FROM, id) ? KNOWN_FROM[id] : undefined;
  if (d !== undefined && from !== undefined && d < from) return undefined;
  return Object.hasOwn(EX, id) ? EX[id] : undefined;
}
/** Exercises that need a gym: each has a home version. */
export const GYM_ONLY: readonly string[] = Object.keys(EX).filter((k) => EX[k]?.home);

/* ---------- home kit (home-kit plan, 20 Dec) ---------- */
/** Whether an exercise needs a gym: a machine, a cable or a barbell. */
export const needsGym = (e: Readonly<Ex>): boolean => e.kit === 'machine' || !!e.gym;
/** Whether the kit has what a need asks for: a bench counts as a step or a seat, and a weight is dumbbells or a
 *  kettlebell. */
export function hasNeed(kit: readonly HomeKit[], n: Need): boolean {
  if (n === 'step') return kit.includes('chair') || kit.includes('bench');
  if (n === 'weight') return kit.includes('dumbbells') || kit.includes('kettlebell');
  return kit.includes(n);
}
/** Whether an exercise can be done at home with this kit: no gym, and everything it needs. An exercise with no needs
 *  listed and no gym kit (one added later) is taken as needing the floor only. */
export function allowedAt(id: string, kit: readonly HomeKit[]): boolean {
  const e = libEx(id);
  return !!e && !needsGym(e) && (e.needs ?? []).every((n) => hasNeed(kit, n));
}
/** The ladders (section 5): each an ordered list of rungs, easiest first. */
export const LADDERS: Readonly<Record<string, readonly string[]>> = {
  push: ['wallpush', 'inclinepush', 'kneepush', 'pushup', 'slowpush', 'feetpush', 'archerpush'],
  cgpush: ['cgkneepush', 'cgpush'],
  pike: ['pikepush', 'feetpike'],
  squat: ['sitstand', 'bwsquat', 'slowsquat'],
  single: ['splitsup', 'bwsplit', 'bwlunge', 'bwstepup', 'bwbulgarian', 'shrimpwall', 'shrimp', 'slsitstand'],
  bridge: ['bridge', 'slbridge', 'bwhipthrust', 'bwslhipthrust'],
  hinge: ['bwslrdl'],
  curl: ['towelcurl', 'slowcurl', 'sltowelcurl'],
  bar: ['hang', 'negpull', 'chinup', 'pullup'],
  calf: ['calf2sup', 'calf2', 'calf1', 'slowcalf1'],
  bentcalf: ['bentcalf2', 'bentcalf1'],
  side: ['sidesup', 'bwside'],
};
/** The ladder an exercise is a rung of, if any. */
export function ladderOf(id: string): string | undefined {
  return Object.keys(LADDERS).find((k) => LADDERS[k]?.includes(id));
}
/** Where each level starts on a ladder, the first the kit allows (section 5's "Starts at", section 9): 65 and over,
 *  New or Back, Some, Lots. Empty: not used at that level (no pike, shrimp squat, hollow hold or bar work at 65 and
 *  over; no two-leg bodyweight squat for Some and Lots, who take a one-leg exercise instead). */
export type Band = 'older' | 'new' | 'some' | 'lots';
export const STARTS: Readonly<Record<string, Readonly<Record<Band, readonly string[]>>>> = {
  push: { older: ['wallpush'], new: ['kneepush'], some: ['pushup'], lots: ['slowpush'] },
  cgpush: { older: [], new: ['cgkneepush'], some: ['cgpush'], lots: ['cgpush'] },
  pike: { older: [], new: [], some: ['pikepush'], lots: ['pikepush'] },
  squat: { older: ['sitstand'], new: ['bwsquat'], some: [], lots: [] },
  single: { older: ['splitsup'], new: ['bwsplit'], some: ['bwbulgarian', 'bwlunge'], lots: ['shrimpwall'] },
  bridge: { older: ['bridge'], new: ['bridge'], some: ['slbridge'], lots: ['slbridge'] },
  hinge: { older: [], new: ['bwslrdl'], some: ['bwslrdl'], lots: ['bwslrdl'] },
  curl: { older: [], new: ['towelcurl'], some: ['towelcurl'], lots: ['slowcurl'] },
  bar: { older: [], new: ['hang'], some: ['negpull'], lots: ['chinup'] },
  calf: { older: ['calf2sup'], new: ['calf2'], some: ['calf1'], lots: ['slowcalf1'] },
  bentcalf: { older: ['bentcalf2'], new: ['bentcalf2'], some: ['bentcalf1'], lots: ['bentcalf1'] },
  side: { older: ['sidesup'], new: ['bwside'], some: ['bwside'], lots: ['bwside'] },
};
/** The level's band: 65 and over first, then New or Back, Some, Lots. */
export const bandOf = (level: Level, older = false): Band =>
  older ? 'older' : level === 'new' || level === 'back' ? 'new' : level === 'some' ? 'some' : 'lots';
/** What fills a movement at home, in order (section 4's table): loaded versions first (heavier loads build more
 *  strength), then a ladder ("@" and its name). A movement with nothing left is left out and named in a gap line. */
export const HOME_ORDER: Readonly<Partial<Record<Pattern, readonly string[]>>> = {
  hpush: ['dbbench', 'floorpress', 'bandpush', '@push'],
  vpush: ['shoulderpress', 'standpress', 'kbpress', 'bandpress', '@pike'],
  hpull: ['csrow', 'dbrow', 'kbrow', 'ruckrow', 'bandrow', 'towelrow'],
  vpull: ['@bar'],
  squat: ['gobletsquat', 'rucksquat', '@squat', '@single'],
  single: ['bulgarian', 'splitsquat', 'revlunge', '@single'],
  hinge: ['dbrdl', 'kbrdl', 'ruckrdl', 'bandrdl', '@hinge'],
  thrust: ['dbhipthrust', 'dbbridge', '@bridge'],
  kneeflex: ['@curl'],
  calf: ['slcalf', '@calf'],
  calfbent: ['bentcalf', '@bentcalf'],
  reardelt: ['reardelt', 'bandapart', 'yraise'],
  lateral: ['latraise', 'bandraise'],
  biceps: ['curl', 'ruckcurl', 'bandcurl'],
  triceps: ['ohext', 'bandext', '@cgpush'],
  kneeext: ['hegoblet'],
  fly: ['dbfly'],
  abduct: ['sideabd'],
  trunk: ['plank', 'deadbug'],
  sideways: ['gobletside', '@side'],
  adduct: ['sideadd'],
  cuff: ['dber', 'bander'],
};
/** A movement with nothing at home takes another's pick: no pull-down without a bar, so a row (section 4); no hinge
 *  at 65 and over with no weight (section 5), so the glute bridge (section 9's starts). */
export const HOME_STANDIN: Readonly<Partial<Record<Pattern, Pattern>>> = { vpull: 'hpull', hinge: 'thrust' };
/** A library exercise, or undefined for one added by hand. */
export const libEx = (id: string): Readonly<Ex> | undefined => (Object.hasOwn(EX, id) ? EX[id] : undefined);
