import { today, wkStart } from './dates.ts';
import { DEFAULT_PREFS } from './prefs.ts';
import type { EatingTimes } from '../recipes/rules.ts';
import type { Block, Cfg, DaySlot, Eats, Exercise, Kind, Look, Slot } from './types.ts';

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

/** The four meal kinds (the plan's own options and picks, and the meal ideas, go by these). Not the day's rows: a day's
 *  meals are slotsFor(eats) (and ALL_SLOTS for reading or cleaning everything a day may hold). */
export const SLOTS: readonly Slot[] = ['breakfast', 'lunch', 'dinner', 'snack'];
/** Every slot a day may hold, in the day's order. */
export const ALL_SLOTS: readonly DaySlot[] = ['breakfast', 'amsnack', 'lunch', 'snack', 'dinner', 'evesnack'];
export const isDaySlot = (v: unknown): v is DaySlot =>
  typeof v === 'string' && (ALL_SLOTS as readonly string[]).includes(v);
export const EATS_CHOICES: readonly EatingTimes[] = [3, 4, 5, 6];
/** The stored value read: 3, 5 or 6; anything else is 4. */
export const eatsOf = (v: unknown): EatingTimes => (v === 3 || v === 5 || v === 6 ? v : 4);
/** As stored: 3, 5 or 6, or nothing for 4. */
export const storedEats = (t: EatingTimes): Eats | undefined => (t === 4 ? undefined : t);
/** The day's meal slots for a number of eating times, in the day's order (owner, 22 Dec): 3 has no snack; the second
 *  snack at 5 is in the morning (Q18); 6 adds one in the evening. */
const SLOTS_FOR: Record<EatingTimes, readonly DaySlot[]> = {
  3: ['breakfast', 'lunch', 'dinner'],
  4: ['breakfast', 'lunch', 'snack', 'dinner'],
  5: ['breakfast', 'amsnack', 'lunch', 'snack', 'dinner'],
  6: ['breakfast', 'amsnack', 'lunch', 'snack', 'dinner', 'evesnack'],
};
export const slotsFor = (t: EatingTimes): readonly DaySlot[] => SLOTS_FOR[t];
/** A slot's meal kind: every snack is a snack (its recipes, ideas and own options are the snack's). */
export const kindOf = (s: DaySlot): Slot => (s === 'amsnack' || s === 'evesnack' ? 'snack' : s);
/** A slot's name on its own (the afternoon snack is plain "Snack": slotName says "Afternoon snack" beside others). */
export const SLOTN: Record<DaySlot, string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  dinner: 'Dinner',
  snack: 'Snack',
  amsnack: 'Morning snack',
  evesnack: 'Evening snack',
};
/** A slot's name among a day's slots (Q17): the afternoon snack is "Afternoon snack" when the day has another snack,
 *  plain "Snack" when it is the only one. */
export const slotName = (s: DaySlot, day: readonly DaySlot[]): string =>
  s === 'snack' && day.some((x) => x === 'amsnack' || x === 'evesnack') ? 'Afternoon snack' : SLOTN[s];
export const KINDS: Record<Kind, string> = {
  routine: 'To do',
  study: 'Study (counts towards hours)',
  gym: 'Gym',
  optional: 'Nice to do',
  note: 'Note',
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
// Plain #rrggbb only (test/screens/look.test.ts checks this and the 4.5:1 contrast of text and buttons).
// Values are the design review's "Quiet Ledger" roles (section 3.2). Surfaces are told apart by colour steps, not
// outlines: bg (page) → surface (lists, tiles, sheets) → fill (inputs, tonal buttons) → fill-2 (pressed, tracks).
// card is kept as another name for surface so older rules keep working. ink-3 is for non-text marks only. bar is the
// tab bar and dock colour (the page colour; styles.css makes it see-through where the browser can). The old unused
// chart colours s1 and s2 are gone: --s1…--s12 are now the spacing steps.
const LIGHT_STATUS = {
  good: '#1f7a4d',
  'on-good': '#ffffff',
  'good-soft': '#e0f1e7',
  warn: '#8f5200',
  'warn-soft': '#fbeed6',
  bad: '#b3261e',
};
const DARK_STATUS = {
  good: '#5fce94',
  'on-good': '#0b2a1a',
  'good-soft': '#1b3628',
  warn: '#f0b354',
  'warn-soft': '#3b2c17',
  bad: '#ffb4ab',
};
const LIGHT = {
  bg: '#f6f4ef',
  surface: '#ffffff',
  card: '#ffffff',
  fill: '#efece5',
  'fill-2': '#e6e2d9',
  ink: '#17151a',
  ink2: '#5f5b66',
  'ink-3': '#86818c',
  line: '#e6e2d9',
  bar: '#f6f4ef',
  ...LIGHT_STATUS,
  // The day ring's plan part is fixed, not the accent (colours, 15 Dec): area colours never change with your colour.
  plan: '#a8235a',
  train: '#c9541f',
  eat: '#2a7f62',
  move: '#2f5bc7',
  study: '#5d45b8',
};
const DARK = {
  bg: '#0e0d10',
  surface: '#19171d',
  card: '#19171d',
  fill: '#24212a',
  'fill-2': '#2e2b35',
  ink: '#f4f2f7',
  ink2: '#b3aebd',
  'ink-3': '#7e7989',
  line: '#2a2730',
  bar: '#0e0d10',
  ...DARK_STATUS,
  plan: '#f07aa6',
  train: '#f08a5d',
  eat: '#4cc29a',
  move: '#6f95f2',
  study: '#a993f5',
};
// Two accents (Berry and Sage), each with a light and a dark palette over the same neutrals. The stored names are the
// old palette names: Night is Berry dark and Ocean is Sage dark (Settings → Appearance shows Theme and Accent).
export const LOOKS: Record<Look, { name: string; dark: boolean; partner: Look; tokens: Record<string, string> }> = {
  berry: {
    name: 'Berry',
    dark: false,
    partner: 'night',
    tokens: { ...LIGHT, accent: '#a8235a', 'accent-ink': '#ffffff', 'accent-soft': '#f6e3eb' },
  },
  night: {
    name: 'Night',
    dark: true,
    partner: 'berry',
    tokens: { ...DARK, accent: '#f07aa6', 'accent-ink': '#1a0710', 'accent-soft': '#3a1f2c' },
  },
  sage: {
    name: 'Sage',
    dark: false,
    partner: 'ocean',
    // Area colours are fixed in every palette since 15 Dec (the accent is no longer the ring's plan part), so Sage no
    // longer moves Exercise to red (it matched the error colour) or Nutrition to mustard.
    tokens: {
      ...LIGHT,
      accent: '#2f6b4f',
      'accent-ink': '#ffffff',
      'accent-soft': '#e1efe7',
      // Done is teal, not green, so a ticked row never looks like the green accent (F review r1a #5).
      good: '#0a6b7a',
      'good-soft': '#dcedf0',
    },
  },
  ocean: {
    name: 'Ocean',
    dark: true,
    partner: 'sage',
    // Sage dark (review 3.2), with the fixed area colours (15 Dec).
    tokens: {
      ...DARK,
      accent: '#6fcf9c',
      'accent-ink': '#0b2a1a',
      'accent-soft': '#1c3327',
      good: '#4cc9dc',
      'good-soft': '#13353b',
    },
  },
};
/** The palette to show: a light palette turns into its dark partner when Match my phone is on and the phone is dark. */
export function effectiveLook(look: Look, matchPhone: boolean, phoneDark: boolean): Look {
  return matchPhone && phoneDark && !LOOKS[look].dark ? LOOKS[look].partner : look;
}

/** Settings → Appearance: Auto follows the phone. */
export type Theme = 'auto' | 'light' | 'dark';
export type Accent = 'berry' | 'sage';
/**
 * The theme and accent a saved look stands for. A dark palette (Night, Ocean) was dark whatever the phone did, even
 * with Match my phone on, so it reads as Dark; a light one reads as Auto with Match my phone on, and Light without.
 */
export function appearanceOf(look: Look, matchPhone: boolean): { theme: Theme; accent: Accent } {
  return {
    theme: LOOKS[look].dark ? 'dark' : matchPhone ? 'auto' : 'light',
    accent: look === 'sage' || look === 'ocean' ? 'sage' : 'berry',
  };
}
/** What to save for a theme and accent: the same two fields as before, so older apps and backups read it too. */
export function lookFor(theme: Theme, accent: Accent): { look: Look; matchPhone: boolean } {
  const light: Look = accent === 'sage' ? 'sage' : 'berry';
  return theme === 'dark'
    ? { look: LOOKS[light].partner, matchPhone: false }
    : { look: light, matchPhone: theme === 'auto' };
}

// The general starter plan used by the setup screens.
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
      // Phase L6: a new plan is Vegetarian until set-up asks (the answers' diet follows the diet type).
      mealPrefs: { ...DEFAULT_PREFS, diet: 'vegetarian', allergens: [] },
      diet: 'vegetarian',
      mealTimes: { v: 1, remind: {}, rough: {} },
      // Phase L2: no name until set-up asks; a plan from before the short set-up counts as fully set up. Your week on
      // plans by days and times (Plan by, 26 Dec).
      name: '',
      setup: { todo: [], planner: true, nudge: true, planBy: 'times' },
      weeks: 26,
      weighDays: [1, 3, 5],
      carbs: 250,
      fat: 70,
      fibre: 30,
      brisk: 150,
      look: 'berry',
      matchPhone: true,
      taper: true,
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
  // More library exercises.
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
  seatedcalf: {
    rest: SM,
    cue: 'Pad snug on your thighs. Lower your heels all the way, then rise and pause at the top.',
  },
  bentcalf: {
    rest: SM,
    cue: 'Sit with your knees bent and dumbbells on your knees. Lower your heels fully, then rise as high as you can.',
  },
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
  asstpullup: {
    rest: SM,
    cue: 'Knees on the pad, start from straight arms. Pull your chest towards the bar and lower all the way.',
  },
  pullthrough: { rest: SM, cue: 'Face away from the cable. Hinge back, then drive your hips forward and squeeze.' },
  // Exercises the prebuilt splits add (Phase L4).
  deadlift: {
    rest: BIG,
    warm: true,
    cue: 'Bar over the middle of your feet. Brace, push the floor away and keep the bar close all the way up.',
  },
  ohp: {
    rest: BIG,
    warm: true,
    cue: 'Squeeze your glutes and keep your ribs down. Press up and finish with the bar over your head.',
  },
  // Fix 8 (18 Dec): the machine lifts. Set the seat so the handles or pads line up before the first set.
  machinepress: {
    rest: SM,
    cue: 'Seat set so the handles start at shoulder height. Press up without arching your back.',
  },
  hipthrustm: { rest: BIG, cue: 'Pad across your hips, chin tucked. Drive up and pause for 1 second at the top.' },
  smithsplit: {
    rest: SM,
    cue: 'Long stance, front shin near vertical. Lower straight down until your back knee nearly touches.',
  },
  machinelat: { rest: SM, cue: 'Pads on the outside of your elbows. Lift to shoulder height and lower slowly.' },
  preacher: { rest: SM, cue: 'Armpits snug on the pad. Curl up, then lower all the way with control.' },
  pecdeck: { rest: SM, cue: 'Handles at chest height. Bring them together in a wide arc and open slowly.' },
  revpecdeck: { rest: SM, cue: 'Face the pad, arms nearly straight. Open wide, squeezing your shoulder blades.' },
  machinerow: { rest: SM, cue: 'Chest on the pad. Pull your elbows back past your body and pause.' },
  hacksquat: {
    rest: BIG,
    warm: true,
    cue: 'Back flat on the pad, feet shoulder width. Lower under control, then push through your whole foot.',
  },
  // Home-kit plan (20 Dec): one line each, form only.
  wallpush: { rest: BIG, cue: 'Body in one line from head to heels. Chest to the wall, then press away.' },
  inclinepush: {
    rest: BIG,
    cue: 'Hands on a sturdy chair or step against a wall. Body in one line, chest to the edge, then press away.',
  },
  kneepush: { rest: BIG, cue: 'Body in one line from head to knees. Lower with control, then press away.' },
  pushup: { rest: BIG, cue: 'Body in one line from head to heels. Lower with control, then press away.' },
  slowpush: { rest: BIG, cue: 'Lower for 3 seconds, pause for 1 at the bottom, then press up.' },
  feetpush: { rest: BIG, cue: 'Feet on a sturdy chair or step against a wall, hands on the floor. Body in one line.' },
  archerpush: {
    rest: BIG,
    cue: 'Hands wide. Lower towards one hand with the other arm straight, then press up. Alternate sides.',
  },
  cgkneepush: { rest: SM, cue: 'Hands under your shoulders, elbows brushing your sides.' },
  cgpush: { rest: SM, cue: 'Hands under your shoulders, elbows brushing your sides.' },
  pikepush: { rest: BIG, cue: 'Hips high, head between your hands, elbows at about 45 degrees.' },
  feetpike: {
    rest: BIG,
    cue: 'Feet on a sturdy chair or step against a wall, hips high. Lower your head between your hands.',
  },
  sitstand: {
    rest: BIG,
    cue: 'Solid chair, no wheels or arms, back against a wall. Stand up without using your hands if you can. Sit back down slowly.',
  },
  bwsquat: { rest: BIG, cue: 'Feet shoulder-width. Sit down between your hips with a tall chest, then stand.' },
  slowsquat: { rest: BIG, cue: 'Lower for 3 seconds, pause for 2 at the bottom, then stand.' },
  splitsup: {
    rest: BIG,
    cue: 'A hand on a wall or worktop. Long stance, back knee towards the floor, push through the front foot.',
  },
  bwsplit: { rest: BIG, cue: 'Long stance, back knee towards the floor, push through the front foot.' },
  bwlunge: {
    rest: BIG,
    cue: 'Step back far enough that your front shin stays upright. Push through the front heel to come back.',
  },
  bwstepup: {
    rest: BIG,
    cue: 'Whole foot on a sturdy chair or step against a wall. Push through that heel and step down slowly.',
  },
  bwbulgarian: {
    rest: BIG,
    cue: 'Back foot on a sturdy chair or bench behind you. Lower the back knee and push through the front foot.',
  },
  shrimpwall: {
    rest: BIG,
    cue: 'A hand on a wall. Hold your back foot behind you, lower that knee towards the floor, then stand.',
  },
  shrimp: {
    rest: BIG,
    cue: 'Hold your back foot behind you, lower that knee towards the floor with control, then stand.',
  },
  slsitstand: {
    rest: BIG,
    cue: 'Solid chair, no wheels or arms, back against a wall. Stand up on one leg, then sit back down slowly.',
  },
  bridge: { rest: SM, cue: 'Feet flat, push through your heels until hips are level with knees and shoulders.' },
  slbridge: { rest: SM, cue: 'One foot down, the other knee up. Push through the heel until your hips are level.' },
  bwhipthrust: {
    rest: SM,
    cue: 'Upper back on the bench edge, feet flat. Push through your heels until you are flat from knees to shoulders.',
  },
  bwslhipthrust: {
    rest: SM,
    cue: 'Upper back on the bench edge, one foot down. Drive through the heel and keep your hips level.',
  },
  bwslrdl: { rest: BIG, cue: 'Hips back, back flat, a hand near a wall if you need it.' },
  slowcurl: { rest: SM, cue: 'Hips up throughout. Slide your heels out over 3 seconds, then pull them back in.' },
  sltowelcurl: { rest: SM, cue: 'Hips up, one heel on the towel. Slide it out slowly and pull it back in.' },
  towelrow: { rest: SM, cue: 'Stand on the middle of a towel, pull up with both hands and hold. Back flat.' },
  hang: {
    rest: SM,
    cue: 'Check the bar is firm before every session. Hang with straight arms, shoulders pulled down.',
  },
  negpull: {
    rest: BIG,
    cue: 'Check the bar is firm before every session. Step up to the top, then lower yourself over 3 to 5 seconds.',
  },
  chinup: {
    rest: BIG,
    cue: 'Check the bar is firm before every session. Palms facing you, pull your chest to the bar and lower all the way.',
  },
  yraise: { rest: SM, cue: 'Face down, thumbs up, lift your arms a few centimetres and lower slowly.' },
  calf2sup: { rest: SM, cue: 'A hand on a wall or worktop. Rise as high as you can, pause, lower slowly.' },
  calf2: { rest: SM, cue: 'Rise as high as you can, pause, lower slowly.' },
  calf1: { rest: SM, cue: 'On one foot, a hand on a wall. Rise as high as you can, pause, lower slowly.' },
  slowcalf1: { rest: SM, cue: 'On one foot, rise as high as you can, then lower over 3 seconds.' },
  bentcalf2: { rest: SM, cue: 'Knees bent and kept bent. Rise onto your toes and lower slowly.' },
  bentcalf1: { rest: SM, cue: 'On one foot, knee bent and kept bent. Rise onto your toes and lower slowly.' },
  hollow: { rest: SM, cue: 'Lower back pressed into the floor, arms and legs long and just off the floor.' },
  hangknee: {
    rest: SM,
    cue: 'Check the bar is firm before every session. Hang, then raise your knees towards your chest without swinging.',
  },
  floorpress: {
    rest: BIG,
    cue: 'Lying on the floor, elbows at about 45 degrees. Lower until your upper arms touch the floor, then press.',
  },
  standpress: { rest: SM, cue: 'Ribs down, glutes squeezed. Press up and slightly back without arching.' },
  dbbridge: { rest: SM, cue: 'Dumbbell on your hips, feet flat. Push through your heels until your hips are level.' },
  kbrdl: { rest: BIG, cue: 'Kettlebell between your feet. Push your hips back with a flat back, then stand tall.' },
  kbrow: { rest: BIG, cue: 'A hand on a sturdy chair or step. Pull your elbow towards your hip without twisting.' },
  kbpress: { rest: SM, cue: 'Ribs down. Press the kettlebell up from your shoulder until your arm is straight.' },
  rucksquat: {
    rest: BIG,
    cue: 'Rucksack hugged to your chest. Sit down between your hips with a tall chest, then stand.',
  },
  ruckrdl: {
    rest: BIG,
    cue: 'Rucksack held in front with both hands. Push your hips back with a flat back, then stand tall.',
  },
  ruckrow: { rest: BIG, cue: 'Hinge forward with a flat back, rucksack in both hands. Pull it to your lower ribs.' },
  ruckcurl: { rest: SM, cue: 'Rucksack by its top handle, elbows at your sides. Curl up and lower slowly.' },
  bandrow: {
    rest: BIG,
    cue: 'Sit with your legs straight and the band round your feet. Pull your elbows back past your body.',
  },
  bandapart: {
    rest: SM,
    cue: 'Arms straight at shoulder height. Pull the band apart and squeeze your shoulder blades.',
  },
  bandpush: {
    rest: BIG,
    cue: 'Band across your back, the ends under your hands. Body in one line, lower and press away.',
  },
  bandpress: { rest: SM, cue: 'Stand on the band, feet shoulder-width. Press up without arching.' },
  bandrdl: { rest: BIG, cue: 'Stand on the band. Push your hips back with a flat back, then stand tall.' },
  bandraise: { rest: SM, cue: 'Stand on the band. Lift your arms out to shoulder height and lower slowly.' },
  bandcurl: { rest: SM, cue: 'Stand on the band, elbows at your sides. Curl up and lower slowly.' },
  bandext: {
    rest: SM,
    cue: 'Stand on the band and lean forward a little, elbows by your sides. Straighten your arms back.',
  },
  // Team and Racket sport (22 Dec, the team-racket plan 2.2): how to do each, in a line, no claims.
  gobletside: { rest: SM, cue: 'Sit to one side, other leg straight. Push back up through the bent leg.' },
  bwside: { rest: SM, cue: 'Feet wide. Sit to one side, other leg straight, then push back to the middle.' },
  sidesup: { rest: SM, cue: 'Hold a sturdy chair or a wall. Sit to one side, other leg straight.' },
  sideadd: { rest: SM, cue: 'Lying on your side, top foot in front. Lift the bottom leg a little, lower slowly.' },
  pallof: { rest: SM, cue: 'Stand side-on to the cable, handle at your chest. Press out and back without turning.' },
  cableer: { rest: SM, cue: 'Elbow at your side, light weight. Turn out, come back slowly.' },
  dber: { rest: SM, cue: 'Lying on your side, elbow on your hip, light weight. Turn the forearm up, lower slowly.' },
  bander: { rest: SM, cue: 'Band in both hands, elbows at your sides. Turn the forearms out, come back slowly.' },
};
export function meta(e: Exercise): { rest: string; warm: boolean; cue: string } {
  const m = META[e.id];
  return { rest: m?.rest ?? SM, warm: !!m?.warm, cue: e.cue ?? m?.cue ?? '' };
}
export const restSeconds = (e: Exercise): number => e.rest ?? (meta(e).rest === BIG ? 150 : 75);

/** The effort line by level (AR "Effort", leftovers batch 1): new lifters and those back after 3 months or more stop
 *  each set with 2 to 4 reps left, others 2 or 3, and 3 or more in an easier or lighter week. */
export function effortLine(level: string | undefined, easier: boolean): string {
  if (easier) return 'Stop each set with 3 or more reps left.';
  return level === 'new' || level === 'back'
    ? 'Stop each set with 2 to 4 reps left.'
    : 'Stop each set with 2 or 3 reps left.';
}
export const RULES0 = [
  { t: 'Effort', b: effortLine(undefined, false) },
  { t: 'Rest', b: '2 to 3 minutes on big lifts, 60 to 90 seconds on the rest.' },
  // As the coach works (Phase K, r1a #4): two sessions at the top of the range, and only ever a suggestion.
  {
    t: 'Progress',
    b: 'When every set hits the top of the range two sessions running, your trainer suggests the smallest jump.',
  },
];
