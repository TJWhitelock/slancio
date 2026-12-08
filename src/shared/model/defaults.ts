import { today, wkStart } from './dates.ts';
import { DEFAULT_PREFS } from './prefs.ts';
import type { Block, Cfg, Exercise, Kind, Look, Slot } from './types.ts';

/** A plan's shape. The standard plan is 26 weeks in three blocks: the first two weeks settle in, and the last week of
 *  blocks 1 and 2 is lighter. Lighter weeks belong to the block they end. */
export interface Shape {
  weeks: number;
  settleIn: number;
  lighter: number[];
}
/** A plan of any length (4 to 52 weeks), scaled from the standard one: two lighter weeks (so three blocks) from 12
 *  weeks, one lighter week halfway (two blocks) from 8, and none below that. */
export function shapeFor(weeks: number): Shape {
  if (weeks >= 12)
    return { weeks, settleIn: 2, lighter: [Math.round((weeks * 9) / 26), Math.round((weeks * 18) / 26)] };
  if (weeks >= 8) return { weeks, settleIn: 2, lighter: [Math.round(weeks / 2)] };
  return { weeks, settleIn: 1, lighter: [] };
}
/** Which block a week is in: each block ends on its lighter week. */
export function blockIn(week: number, s: Shape): 1 | 2 | 3 {
  const [a, b] = s.lighter;
  return a == null || week <= a ? 1 : b == null || week <= b ? 2 : 3;
}
export const lighterIn = (week: number, s: Shape): boolean => s.lighter.includes(week);
/** The stored id for the person's class (Pilates, say) when it stands in for a gym session. Kept as "pilates"
 *  because that is what existing saved days use; the name shown comes from settings.className. */
export const CLASS_ID = 'pilates';

export const SLOTS: readonly Slot[] = ['breakfast', 'lunch', 'dinner', 'snack'];
export const SLOTN: Record<Slot, string> = {
  breakfast: 'Breakfast or brunch',
  lunch: 'Lunch',
  dinner: 'Dinner',
  snack: 'Snack',
};
export const KINDS: Record<Kind, string> = {
  routine: 'To do',
  study: 'Study (counts towards hours)',
  gym: 'Gym',
  optional: 'Nice to do',
  note: 'Just a reminder',
  free: 'Free time',
};
export const OFFS = ['Holiday', 'Social event', 'Sick day'] as const;
/** The most things one day can hold under "added for today". */
export const MAX_EXTRA = 30;
export const MAC = {
  p: ['Protein', 'protein', ' g'],
  kcal: ['Calories', 'kcal', ' kcal'],
  c: ['Carbs', 'carbs', ' g'],
  f: ['Fat', 'fat', ' g'],
  fi: ['Fibre', 'fibre', ' g'],
} as const;
export type MacKey = keyof typeof MAC;

// Colour palettes. Each sets every colour the app uses; plan, train, eat and move are the day ring's four parts.
// Plain #rrggbb only (test/look.test.ts checks this and the 4.5:1 contrast of text and buttons).
const LIGHT_STATUS = {
  good: '#1f7a4d',
  'on-good': '#ffffff',
  'good-soft': '#dff1e7',
  warn: '#8f5200',
  'warn-soft': '#fbecd2',
  bad: '#b3261e',
  s1: '#2a78d6',
  s2: '#eb6834',
};
const DARK_STATUS = {
  good: '#5fce94',
  'on-good': '#0b2a1a',
  'good-soft': '#1d3a2b',
  warn: '#f0b354',
  'warn-soft': '#40301a',
  bad: '#ffb4ab',
  s1: '#3987e5',
  s2: '#d95926',
};
export const LOOKS: Record<Look, { name: string; dark: boolean; partner: Look; tokens: Record<string, string> }> = {
  berry: {
    name: 'Berry',
    dark: false,
    partner: 'night',
    tokens: {
      bg: '#f5f3ee',
      card: '#ffffff',
      ink: '#15141a',
      ink2: '#5e5a66',
      line: '#e7e3db',
      accent: '#b0275f',
      'accent-ink': '#ffffff',
      'accent-soft': '#f3dce6',
      ...LIGHT_STATUS,
      plan: '#b0275f',
      train: '#e0662f',
      eat: '#2e8a6b',
      move: '#3866d6',
      study: '#6a4fc7',
    },
  },
  night: {
    name: 'Night',
    dark: true,
    partner: 'berry',
    tokens: {
      bg: '#0f0e12',
      card: '#1b1920',
      ink: '#f4f2f7',
      ink2: '#b3aebd',
      line: '#2a2730',
      accent: '#e66a9b',
      'accent-ink': '#14060c',
      'accent-soft': '#3a1f2c',
      ...DARK_STATUS,
      plan: '#e66a9b',
      train: '#f08a5d',
      eat: '#4cc29a',
      move: '#6f95f2',
      study: '#a993f5',
    },
  },
  sage: {
    name: 'Sage',
    dark: false,
    partner: 'ocean',
    tokens: {
      bg: '#f1f3ee',
      card: '#ffffff',
      ink: '#141a16',
      ink2: '#55605a',
      line: '#dfe4dc',
      accent: '#2f6b4f',
      'accent-ink': '#ffffff',
      'accent-soft': '#dcebe2',
      ...LIGHT_STATUS,
      plan: '#2f6b4f',
      train: '#b86d22',
      eat: '#9c7a22',
      move: '#4a73c9',
      study: '#7254b8',
    },
  },
  ocean: {
    name: 'Ocean',
    dark: true,
    partner: 'sage',
    tokens: {
      bg: '#0b1220',
      card: '#131c2e',
      ink: '#eef3fa',
      ink2: '#a9b5c8',
      line: '#1f2a40',
      accent: '#4fa3f7',
      'accent-ink': '#06121f',
      'accent-soft': '#16304d',
      ...DARK_STATUS,
      plan: '#4fa3f7',
      train: '#f4a259',
      eat: '#5fd3a5',
      move: '#b49cff',
      study: '#f08cbc',
    },
  },
};
/** The palette to show: a light palette turns into its dark partner when Match my phone is on and the phone is dark. */
export function effectiveLook(look: Look, matchPhone: boolean, phoneDark: boolean): Look {
  return matchPhone && phoneDark && !LOOKS[look].dark ? LOOKS[look].partner : look;
}

// The general starter plan used by the setup screens. A personal plan arrives in a profile file.
export function defaultCfg(): Cfg {
  const B = (id: string, s: string, e: string, label: string, kind: Kind): Block => ({ id, s, e, label, kind });
  const wd = (p: string, gym: boolean, study: boolean): Block[] => [
    B(`${p}wake`, '07:00', '', 'Wake up', 'note'),
    B(`${p}work`, '09:00', '17:30', 'Work', 'note'),
    ...(gym ? [B(`${p}gym`, '18:00', '19:00', 'Gym session', 'gym')] : []),
    ...(study ? [B(`${p}study`, '19:30', '20:30', 'Study', 'study')] : []),
    B(`${p}bed`, '22:30', '', 'Go to bed', 'note'),
  ];
  const we = (p: string, gym: boolean): Block[] => [
    B(`${p}wake`, '08:00', '', 'Wake up', 'note'),
    ...(gym ? [B(`${p}gym`, '10:00', '11:00', 'Gym session', 'gym')] : []),
    B(`${p}free`, '14:00', '16:00', 'Free time', 'free'),
    B(`${p}bed`, '22:30', '', 'Go to bed', 'note'),
  ];
  const E = (
    id: string,
    n: string,
    sets: number,
    lo: number,
    hi: number,
    step: number,
    o: Partial<Exercise> = {},
  ): Exercise => ({ id, n, sets, lo, hi, w: null, step, ...o });
  return {
    v: 4,
    settings: {
      start: wkStart(today()),
      kcal: 2000,
      protein: 100,
      studyMin: 5,
      steps: 8000,
      lifts: 3,
      pilates: 1,
      exam: '',
      examName: '',
      subjects: [],
      mealPrefs: { ...DEFAULT_PREFS, allergens: [] },
      weeks: 26,
      weighDays: [1, 3, 5],
      carbs: 250,
      fat: 70,
      fibre: 30,
      brisk: 150,
      look: 'berry',
      matchPhone: true,
      taper: true,
      prog: '',
      progLen: 45,
      progPlace: 'gym',
      show: { steps: true, brisk: true, weigh: true, period: false },
      track: { train: true, study: true, habits: true, food: 'meals', weight: true, body: false, kcal: true },
      goal: '',
      className: 'Class',
    },
    schedule: {
      1: wd('mon-', true, true),
      2: wd('tue-', false, true),
      3: wd('wed-', true, true),
      4: wd('thu-', false, true),
      5: wd('fri-', true, true),
      6: we('sat-', true),
      0: we('sun-', true),
    },
    order: ['lowerA', 'upper', 'lowerB'],
    workouts: {
      lowerA: {
        name: 'Lower A',
        lower: true,
        mins: 60,
        items: [
          E('hipthrust', 'Hip thrust', 3, 8, 12, 2.5),
          E('rdl', 'Romanian deadlift', 3, 8, 10, 2.5),
          E('legpress', 'Leg press', 3, 8, 12, 5),
          E('abduction', 'Hip abduction', 3, 10, 15, 5),
          E('kickback', 'Cable kickback (per leg)', 3, 10, 12, 2.5),
          E('facepull', 'Face pulls', 2, 12, 15, 2.5),
        ],
      },
      lowerB: {
        name: 'Lower B',
        lower: true,
        mins: 60,
        items: [
          E('squat', 'Squat', 3, 8, 10, 2.5),
          E('bulgarian', 'Bulgarian split squat (per leg)', 3, 8, 10, 1),
          E('hipthrustlight', 'Hip thrust, lighter', 2, 12, 15, 2.5),
          E('adduction', 'Hip adduction', 2, 10, 15, 5),
          E('facepull', 'Face pulls', 2, 12, 15, 2.5),
        ],
      },
      upper: {
        name: 'Upper',
        lower: false,
        mins: 60,
        items: [
          E('latpull', 'Lat pulldown', 3, 8, 12, 2.5),
          E('bbrow', 'Bent-over row', 3, 8, 10, 2.5),
          E('seatedrow', 'Seated row', 3, 10, 12, 2.5),
          E('shoulderpress', 'Shoulder press', 3, 8, 10, 1),
          E('chestpress', 'Chest press', 2, 8, 12, 1),
          E('latraise', 'Lateral raise', 2, 10, 15, 1),
          E('curl', 'Bicep curl', 2, 8, 12, 1),
          E('plank', 'Plank', 2, 20, 40, 0, { u: 'sec' }),
        ],
      },
    },
    meals: {
      breakfast: [
        { id: 'b1', n: 'Greek yoghurt, fruit and granola', kcal: 300, p: 20 },
        { id: 'b2', n: 'Eggs on toast', kcal: 300, p: 18 },
        { id: 'b3', n: 'Porridge with milk and nuts', kcal: 350, p: 14 },
      ],
      lunch: [
        { id: 'l1', n: 'Chicken or tofu salad wrap', kcal: 450, p: 30 },
        { id: 'l2', n: 'Jacket potato with beans and cheese', kcal: 480, p: 22 },
        { id: 'l3', n: 'Soup and a sandwich', kcal: 450, p: 20 },
      ],
      dinner: [
        { id: 'd1', n: 'Stir-fry with rice', kcal: 550, p: 30 },
        { id: 'd2', n: 'Pasta with a protein and vegetables', kcal: 600, p: 30 },
        { id: 'd3', n: 'Curry with rice', kcal: 600, p: 30 },
      ],
      snack: [
        { id: 's1', n: 'Protein shake and a piece of fruit', kcal: 190, p: 25 },
        { id: 's2', n: 'Yoghurt with fruit', kcal: 150, p: 15 },
      ],
    },
    picks: {
      1: { breakfast: 'b1', lunch: 'l1', dinner: 'd1', snack: 's1' },
      2: { breakfast: 'b2', lunch: 'l2', dinner: 'd2', snack: 's2' },
      3: { breakfast: 'b3', lunch: 'l3', dinner: 'd3', snack: 's1' },
      4: { breakfast: 'b1', lunch: 'l1', dinner: 'd1', snack: 's2' },
      5: { breakfast: 'b2', lunch: 'l2', dinner: 'd2', snack: 's1' },
      6: { breakfast: 'b3', lunch: 'l3', dinner: 'd3', snack: 's2' },
      0: { breakfast: 'b1', lunch: 'l1', dinner: 'out', snack: 's1' },
    },
    habits: [{ k: 'steps', label: 'Daily steps', sub: 'Check your phone at the end of the day' }],
    flags: { bloods: false },
    copy: { rules: [], guide: [], foodTips: [], tipsTitle: '', kcalNote: '', classNote: '' },
    cards: [],
    retired: {},
    busy: [],
  };
}

export const BIG = '2 to 3 min',
  SM = '60 to 90 sec';
const META: Record<string, { rest: string; warm?: boolean; cue: string }> = {
  hipthrust: {
    rest: BIG,
    warm: true,
    cue: 'Chin tucked, ribs down. Shins vertical at the top, and pause there for 1 second.',
  },
  rdl: {
    rest: BIG,
    warm: true,
    cue: 'Push your hips back with soft knees and keep the bar close to your legs. Stop when your hamstrings feel tight.',
  },
  legpress: {
    rest: BIG,
    cue: 'Feet high and shoulder-width. Lower until your knees reach about 90 degrees, with no bounce.',
  },
  abduction: { rest: SM, cue: 'Lean slightly forward, push out, and control the return.' },
  kickback: { rest: SM, cue: 'Hold the frame and lean forward a little. Kick back without arching your lower back.' },
  backext: {
    rest: SM,
    cue: 'Round your upper back slightly and squeeze your glutes to lift. Stop when your body is in a straight line.',
  },
  facepull: { rest: SM, cue: 'Pull to eye level with elbows high, and finish with your hands apart.' },
  pullapart: { rest: SM, cue: 'Arms straight at shoulder height. Squeeze your shoulder blades together.' },
  squat: {
    rest: BIG,
    warm: true,
    cue: 'Brace, sit down between your hips, and keep knees in line with toes. Go as deep as you can with a flat back.',
  },
  bulgarian: { rest: BIG, cue: 'Long stance, slight forward lean, and drive through the front heel.' },
  revlunge: {
    rest: BIG,
    cue: 'Step back far enough that your front shin stays vertical. Push through the front heel.',
  },
  hipthrustlight: { rest: SM, cue: 'Lower slowly for 2 seconds and pause at the top.' },
  adduction: { rest: SM, cue: 'Squeeze in and control the return. Do not let the weights slam.' },
  latpull: { rest: BIG, warm: true, cue: 'Chest up, pull your elbows down to your sides, bar to your upper chest.' },
  bbrow: { rest: BIG, cue: 'Hinge to about 45 degrees with a flat back. Pull the bar to your lower ribs.' },
  dbrow: { rest: BIG, cue: 'Hand and knee on the bench. Pull your elbow towards your hip without twisting.' },
  seatedrow: { rest: SM, cue: 'Sit tall, pull to your lower ribs, and squeeze your shoulder blades for 1 second.' },
  shoulderpress: { rest: SM, cue: 'Ribs down. Press up and slightly back without arching.' },
  chestpress: { rest: SM, cue: 'Shoulder blades back and down. Lower with control.' },
  latraise: { rest: SM, cue: 'Lead with your elbows up to shoulder height.' },
  curl: { rest: SM, cue: 'Elbows pinned to your sides. Lower slowly.' },
  deadbug: { rest: SM, cue: 'Press your lower back into the floor. Lower the opposite arm and leg slowly.' },
  plank: { rest: SM, cue: 'Elbows under shoulders, squeeze your glutes, and hold a straight line.' },
  // Exercises the programmes add.
  bench: {
    rest: BIG,
    warm: true,
    cue: 'Shoulder blades squeezed back, feet planted. Lower to mid-chest and press up.',
  },
  dbbench: {
    rest: BIG,
    warm: true,
    cue: 'Shoulder blades back. Lower the dumbbells to chest level with elbows at about 45 degrees.',
  },
  gobletsquat: {
    rest: BIG,
    warm: true,
    cue: 'Hold the dumbbell at your chest, elbows in. Sit down between your hips with a tall chest.',
  },
  dbrdl: {
    rest: BIG,
    warm: true,
    cue: 'Push your hips back with soft knees, dumbbells close to your legs, back flat.',
  },
  dbhipthrust: {
    rest: BIG,
    warm: true,
    cue: 'Dumbbell on your hips, chin tucked. Drive up until your body is straight and pause.',
  },
  bhipthrust: {
    rest: BIG,
    warm: true,
    cue: 'Most of the weight on the front leg; the back foot only steadies you. Pause at the top.',
  },
  slhipthrust: { rest: SM, cue: 'One foot down, the other knee up. Drive through the heel and keep the hips level.' },
  inclinedb: { rest: BIG, cue: 'Bench at a low incline. Lower with control to the upper chest and press up together.' },
  pullup: { rest: BIG, cue: 'Start from a dead hang, pull your chest towards the bar, and lower all the way.' },
  csrow: { rest: SM, cue: 'Chest on an incline bench. Pull your elbows back past your body and squeeze.' },
  dip: { rest: BIG, cue: 'Lean slightly forward and lower until your upper arms are level, then press up.' },
  cgdbbench: { rest: BIG, cue: 'Dumbbells touching and elbows tucked in. Lower to your chest and press up.' },
  legpresshigh: {
    rest: BIG,
    cue: 'Feet high on the platform. Lower until your hips start to tuck, then push through your heels.',
  },
  legcurl: { rest: SM, cue: 'Hips pressed down. Curl your heels towards you and lower slowly.' },
  seatedlegcurl: { rest: SM, cue: 'Pad just above your ankles. Curl down fully and control the way back.' },
  towelcurl: {
    rest: SM,
    cue: 'Hips up in a bridge. Slide your heels in on the towels without letting your hips drop.',
  },
  slrdl: { rest: SM, cue: 'Hinge on one leg with the other leg straight behind you. Keep your hips square.' },
  calf: { rest: SM, cue: 'Full stretch at the bottom, pause at the top, no bouncing.' },
  slcalf: { rest: SM, cue: 'On a step, one foot. Lower your heel all the way, then rise as high as you can.' },
  pushdown: { rest: SM, cue: 'Elbows at your sides. Push down until your arms are straight and control the return.' },
  ohext: { rest: SM, cue: 'Elbows pointing up and close in. Lower behind your head and extend.' },
  reardelt: { rest: SM, cue: 'Hinge forward with a flat back. Lift the dumbbells out to the sides with soft elbows.' },
  splitsquat: { rest: SM, cue: 'Split stance. Lower the back knee towards the floor and push through the front foot.' },
  hammer: { rest: SM, cue: 'Thumbs up and elbows at your sides. Lower slowly.' },
  sideplank: { rest: SM, cue: 'Elbow under your shoulder, hips lifted, body in a straight line.' },
  walklunge: { rest: SM, cue: 'Long steps, upright body. The back knee comes close to the floor each step.' },
  stepup: { rest: SM, cue: 'Whole foot on the box. Push through that heel and step down slowly.' },
  legext: { rest: SM, cue: 'Straighten your legs fully, pause, and lower with control.' },
  hegoblet: { rest: SM, cue: 'Heels on a small plate or wedge. Squat deep with your knees travelling forward.' },
  sideabd: { rest: SM, cue: 'Lying on your side, lift the top leg slightly back and up. Do not roll backwards.' },
  goodmorning: {
    rest: SM,
    cue: 'A light dumbbell at your chest. Hinge at the hips with a flat back, then stand tall.',
  },
  fly: { rest: SM, cue: 'Soft elbows. Bring your hands together in a wide arc and control the return.' },
  dbfly: { rest: SM, cue: 'Soft elbows. Open your arms wide until you feel a stretch, then bring them together.' },
  dbrdllight: {
    rest: SM,
    cue: 'A lighter dumbbell Romanian deadlift: hips back, soft knees, squeeze your glutes to stand.',
  },
  pullorpull: {
    rest: BIG,
    warm: true,
    cue: 'Pull your elbows down to your sides and your chest towards the bar. Lower all the way.',
  },
  pullthrough: { rest: SM, cue: 'Face away from the cable. Hinge back, then drive your hips forward and squeeze.' },
};
export function meta(e: Exercise): { rest: string; warm: boolean; cue: string } {
  const m = META[e.id];
  return { rest: m?.rest ?? SM, warm: !!m?.warm, cue: e.cue ?? m?.cue ?? '' };
}
export const restSeconds = (e: Exercise): number => (meta(e).rest === BIG ? 150 : 75);

export const RULES0 = [
  { t: 'Effort', b: 'Stop each set with 1 or 2 reps left.' },
  { t: 'Rest', b: '2 to 3 minutes on big lifts, 60 to 90 seconds on the rest.' },
  { t: 'Progress', b: 'When every set hits the top of the rep range, add the smallest weight jump next time.' },
];
