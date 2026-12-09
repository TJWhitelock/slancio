import type { MonthName } from '../limits.ts';
import type { MealPrefs } from './prefs.ts';

export type { DocName, MonthName } from '../limits.ts';
export type Kind = 'routine' | 'study' | 'gym' | 'optional' | 'note' | 'free';
export type Slot = 'breakfast' | 'lunch' | 'dinner' | 'snack';
/** Colour palettes: two light (Berry, Sage) and two dark (Night, Ocean). */
export type Look = 'berry' | 'night' | 'sage' | 'ocean';
export type Off = 'Holiday' | 'Social event' | 'Sick day';

export interface Block {
  id: string;
  s: string;
  e: string;
  label: string;
  kind: Kind;
  txt?: string;
  m?: number;
}
export interface Exercise {
  id: string;
  n: string;
  sets: number;
  lo: number;
  hi: number;
  w: number | null;
  step: number;
  blk?: number[];
  u?: 'sec';
  cue?: string;
}
export interface Workout {
  name: string;
  lower: boolean;
  mins: number;
  items: Exercise[];
}
export interface MealOpt {
  id: string;
  n: string;
  kcal: number;
  p: number;
}
/** How a habit is logged: ticked (the default), counted (glasses of water), or in minutes (reading). */
export type HabitType = 'tick' | 'count' | 'mins';
export interface Habit {
  k: string;
  label: string;
  sub: string;
  /** Left out for a tick. */
  t?: 'count' | 'mins';
  /** For a count or minutes: the day's goal. Reaching it counts as done. */
  goal?: number;
}
export interface Pair {
  t: string;
  b: string;
}
export interface Card {
  k: string;
  from: number;
  to: number;
  title: string;
  text: string;
  list: string[];
  go: '' | 'progress' | 'body';
}

export const NUM_SETTINGS = [
  'kcal',
  'protein',
  'studyMin',
  'steps',
  'lifts',
  'pilates',
  'carbs',
  'fat',
  'fibre',
  'brisk',
] as const;
export type NumSetting = (typeof NUM_SETTINGS)[number];

/** How food is tracked: ticking meals, entering the day's MyFitnessPal totals, or not at all. */
export type FoodTrack = 'meals' | 'mfp' | 'off';
/** Which areas the person tracks. An area switched off is hidden and never counts; nothing in it is deleted. */
export interface Track {
  train: boolean;
  study: boolean;
  habits: boolean;
  food: FoodTrack;
  /** Weigh-ins, on their own switch (they used to come with the habits). */
  weight: boolean;
  /** Body measurements (waist, hips) and progress photos: reminders, and the measurements on Progress. */
  body: boolean;
  /** Calories shown beside protein. Off is protein-only: no calorie numbers or target anywhere. */
  kcal: boolean;
}
export interface Settings extends Record<NumSetting, number> {
  start: string;
  exam: string;
  /** What the exam is called, e.g. "Practice Exam". */
  examName: string;
  /** How long the plan runs, in weeks (4 to 52). */
  weeks: number;
  weighDays: number[];
  look: Look;
  /** When on, a light palette turns into its dark partner while the phone is in dark mode. */
  matchPhone: boolean;
  /** The programme the workouts came from (its id), or '' for the person's own, and the answers it was built with. */
  prog: string;
  progLen: 30 | 45 | 60;
  progPlace: 'gym' | 'home';
  /** Ease training in the two weeks before the exam: a session fewer, a set fewer, the same weights, more study. */
  taper: boolean;
  show: Record<string, boolean>;
  track: Track;
  goal: string;
  className: string;
  /** What the person studies, for tagging study sessions (e.g. "Subject A"). Up to 12. */
  subjects: string[];
  /** The answers used to suggest weeks of meals: diet, budget, cooking time, foods to avoid and allergens. */
  mealPrefs: MealPrefs;
}
export interface Copy {
  rules: Pair[];
  guide: Pair[];
  foodTips: string[];
  tipsTitle: string;
  kcalNote: string;
  classNote: string;
}
export interface Cfg {
  v: 4;
  settings: Settings;
  schedule: Record<number, Block[]>;
  order: string[];
  workouts: Record<string, Workout>;
  meals: Record<Slot, MealOpt[]>;
  picks: Record<number, Partial<Record<Slot, string>>>;
  habits: Habit[];
  flags: { bloods: boolean };
  copy: Copy;
  cards: Card[];
  /** Exercises no longer in any workout (after a programme replaced them), kept so their history still has names. */
  retired: Record<string, { n: string; u?: 'sec' }>;
  /** Weeks planned as busy (their Mondays): a workout fewer and half the study target. */
  busy: string[];
}

export interface Meas {
  d: string;
  waist: number | null;
  hips: number | null;
}
export interface Blood {
  d: string;
  f: number | null;
  h: number | null;
  b: number | null;
  v: number | null;
  n: string;
}
export interface Body {
  meas: Meas[];
  photos: string[];
  bloods: Blood[];
  checks: Record<string, string>;
}

export interface MealLog {
  id: string;
  n: string;
  kcal: number;
  p: number;
  done: boolean;
  c?: number;
  f?: number;
  fi?: number;
  out?: boolean;
  own?: boolean;
  nomac?: boolean;
}
export interface Extra {
  id: string;
  label: string;
  kind: Kind;
  mins: number;
  s: string;
  e: string;
  done?: boolean;
  from?: string;
  src?: string;
  /** The study subject, for study. */
  sub?: string;
}
export interface SetLog {
  w?: number | null;
  r?: number;
  pr?: number | null;
  /** The weight was set for this set itself (typed, or last time's tapped in), so it doesn't follow earlier sets. */
  t?: 1;
}
/** How a workout felt, asked on the finished screen. */
export type Feel = 'easy' | 'right' | 'hard';
export interface GymLog {
  choice: string;
  done?: boolean;
  feel?: Feel;
  sets?: Record<string, SetLog[]>;
}
export interface Mfp {
  kcal: number | null;
  p: number | null;
  c: number | null;
  f: number | null;
  fi: number | null;
}
export interface Food {
  n: string;
  kcal: number;
  p: number;
}
export interface Tick {
  m: number;
  k: Kind;
  l: string;
  /** The study subject, when a study block was ticked by the timer with one chosen. */
  sub?: string;
}
/** A study session timer that is running: when it started (ms since 1970), the study block it is for, the subject. */
export interface Run {
  at: number;
  id?: string;
  sub?: string;
}
export interface Day {
  t?: Record<string, Tick>;
  meals?: Partial<Record<Slot, MealLog>>;
  pick?: Partial<Record<Slot, string>>;
  extra?: Extra[];
  skip?: Record<string, { to: string }>;
  off?: Off;
  period?: boolean;
  /** On a Sunday: that week's review has been read. */
  rv?: boolean;
  w?: number;
  brisk?: number;
  hab?: Record<string, boolean>;
  /** Counts and minutes for habits that are counted or timed, by habit. */
  habn?: Record<string, number>;
  gym?: GymLog;
  food?: Food[];
  mfp?: Mfp;
  run?: Run;
}
export type Month = Record<string, Day>;

export interface Stored<T> {
  t: number;
  data: T;
}
export interface Docs {
  cfg?: Stored<Cfg>;
  body?: Stored<Body>;
  [month: MonthName]: Stored<Month> | undefined;
}
/** Any one saved document. */
export type AnyStored = Stored<Cfg> | Stored<Body> | Stored<Month>;
