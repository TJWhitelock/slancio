import { today, wkStart } from './dates.ts';
import type { Accent, Block, Cfg, Exercise, Kind, Slot } from './types.ts';

/** The shape of every plan: 26 weeks in three blocks. The first two weeks settle in, and the last week of
 *  blocks 1 and 2 is lighter. Lighter weeks belong to the block they end. */
export const PLAN = { weeks: 26, settleIn: 2, lighter: [9, 18] } as const;
export const blockOf = (week: number): 1 | 2 | 3 => (week <= PLAN.lighter[0] ? 1 : week <= PLAN.lighter[1] ? 2 : 3);
export const isLighterWeek = (week: number): boolean => (PLAN.lighter as readonly number[]).includes(week);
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
export const MAC = {
  p: ['Protein', 'protein', ' g'],
  kcal: ['Calories', 'kcal', ' kcal'],
  c: ['Carbs', 'carbs', ' g'],
  f: ['Fat', 'fat', ' g'],
  fi: ['Fibre', 'fibre', ' g'],
} as const;
export type MacKey = keyof typeof MAC;

// Accent colours: [accent, soft, ink] for light and dark.
export const ACC: Record<Accent, { l: [string, string, string]; d: [string, string, string] }> = {
  plum: { l: ['#6b2d5c', '#f0e3ec', '#ffffff'], d: ['#e3a2cf', '#3a2536', '#2a1024'] },
  teal: { l: ['#0f6b6b', '#dcefee', '#ffffff'], d: ['#7fd6d2', '#16383a', '#062a2a'] },
  indigo: { l: ['#3b3fa8', '#e4e5f7', '#ffffff'], d: ['#aab0ff', '#262a52', '#0f1240'] },
  rust: { l: ['#a2401f', '#f8e4dc', '#ffffff'], d: ['#f2a587', '#46261a', '#3a1206'] },
};

// The general starter plan used by the setup screens. A personal plan arrives in a profile file.
export function defaultCfg(): Cfg {
  const B = (id: string, s: string, e: string, label: string, kind: Kind): Block => ({ id, s, e, label, kind });
  const wd = (p: string, gym: boolean, study: boolean): Block[] => [
    B(`${p}wake`, '07:00', '', 'Wake up', 'routine'),
    B(`${p}work`, '09:00', '17:30', 'Work', 'note'),
    ...(gym ? [B(`${p}gym`, '18:00', '19:00', 'Gym session', 'gym')] : []),
    ...(study ? [B(`${p}study`, '19:30', '20:30', 'Study', 'study')] : []),
    B(`${p}bed`, '22:30', '', 'Go to bed', 'routine'),
  ];
  const we = (p: string, gym: boolean): Block[] => [
    B(`${p}wake`, '08:00', '', 'Wake up', 'routine'),
    ...(gym ? [B(`${p}gym`, '10:00', '11:00', 'Gym session', 'gym')] : []),
    B(`${p}free`, '14:00', '16:00', 'Free time', 'free'),
    B(`${p}bed`, '22:30', '', 'Go to bed', 'routine'),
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
    v: 3,
    settings: {
      start: wkStart(today()),
      kcal: 2000,
      protein: 100,
      studyMin: 5,
      steps: 8000,
      lifts: 3,
      pilates: 1,
      exam: '',
      weighDays: [1, 3, 5],
      carbs: 250,
      fat: 70,
      fibre: 30,
      brisk: 150,
      accent: 'plum',
      show: { steps: true, brisk: true, weigh: true, period: false },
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
