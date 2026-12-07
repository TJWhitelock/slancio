import type { MonthName } from '../limits.ts';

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
export interface Habit {
  k: string;
  label: string;
  sub: string;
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
}
export interface Settings extends Record<NumSetting, number> {
  start: string;
  exam: string;
  /** What the exam is called, e.g. "SQE1". */
  examName: string;
  /** How long the plan runs, in weeks (4 to 52). */
  weeks: number;
  weighDays: number[];
  look: Look;
  /** When on, a light palette turns into its dark partner while the phone is in dark mode. */
  matchPhone: boolean;
  show: Record<string, boolean>;
  track: Track;
  goal: string;
  className: string;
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
  v: 3;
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
}
export interface SetLog {
  w?: number | null;
  r?: number;
  pr?: number | null;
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
}
export interface Day {
  t?: Record<string, Tick>;
  meals?: Partial<Record<Slot, MealLog>>;
  pick?: Partial<Record<Slot, string>>;
  extra?: Extra[];
  skip?: Record<string, { to: string }>;
  off?: Off;
  period?: boolean;
  w?: number;
  brisk?: number;
  hab?: Record<string, boolean>;
  gym?: GymLog;
  food?: Food[];
  mfp?: Mfp;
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
