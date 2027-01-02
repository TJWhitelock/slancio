import type { MonthName } from '../limits.ts';
import type { PhysioStore, PhysioTicks } from './physio.ts';
import type { RecipeMarks } from './recipemarks.ts';
import type { HomeKit, Level } from './library.ts';
import type { FoodPrefs } from './foodprefs.ts';
import type { LeaveOut } from './leaveout.ts';
import type { Diet, MealPrefs } from './prefs.ts';
import type { ExamPaces, Paper, StudyPlan, StudyType, Topics } from './studyplans.ts';
import type { Tint } from './tint.ts';

export type { DocName, MonthName } from '../limits.ts';
export type Kind = 'routine' | 'study' | 'gym' | 'optional' | 'note' | 'free';
export type Slot = 'breakfast' | 'lunch' | 'dinner' | 'snack';
/** The day's meal slots (eating times, 22 Dec): the four meal kinds (`snack` the afternoon snack, as logged days have
 *  it) and the morning and evening snacks of eating 5 or 6 times a day. A day logs by slot; anything about food rather
 *  than the day (recipes) goes by its kind (defaults.ts kindOf). */
export type DaySlot = Slot | 'amsnack' | 'evesnack';
/** How many times a day (eating times, 22 Dec): 3, 5 or 6 stored; absent, 4. */
export type Eats = 3 | 5 | 6;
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
  /** For a study block (Phase L5): the study plan it is for (its id). None: the day's first plan. */
  p?: string;
  /** A study block set-up placed (onboarding review, 20 Dec): only these follow Study's set-up. A gym block set-up wrote
   *  (F3 review): only these leave the week when weight training is taken off. None: the person's own. */
  by?: 'setup';
  /** A set-up study block that found no room on its day when it was placed at the study time (final walk N1; review of
   *  0f6f5f80): not planned that day. Marked when placed, so a study time set or cleared later never rewrites a day gone
   *  by. */
  noRoom?: true;
  /** A to-do added to several weekdays at once (batch O6): the same id on each of its blocks, so they can be deleted
   *  together. None: a block of its own. */
  g?: string;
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
  /** Workout extras (23 Dec): reps with a hold, the seconds each rep is held (2, 3, 5 or 10; never with `u: 'sec'`, so an
   *  older app reads it as plain reps), and done on each side. */
  hold?: number;
  side?: true;
  cue?: string;
  /** Rest between sets in seconds, when the exercise came with its own (the prebuilt splits, Phase L4). Without it the
   *  rest comes from the exercise library (defaults.ts restSeconds). */
  rest?: number;
  /** Agreed Q2 (batch G; physiosets.ts): the sets the app took off this lift of its own for the physio's entries, put
   *  back when they stop counting. A change by hand drops it (the person's numbers then). */
  px?: number;
  /** Re-review S1 (Tom, 29 Dec): its sets or reps changed by hand in the workout's editor: the person's lift, which the
   *  physio's entries never take sets from. */
  hand?: true;
}
export interface Workout {
  name: string;
  lower: boolean;
  mins: number;
  items: Exercise[];
}
/** How a habit is logged: ticked (the default), counted (steps), or in minutes. */
export type HabitType = 'tick' | 'count' | 'mins';
export interface Habit {
  k: string;
  label: string;
  /** Left out for a tick. */
  t?: 'count' | 'mins';
  /** For a count or minutes: the day's goal. Reaching it counts as done. */
  goal?: number;
  /** Habits (15 Dec): on chosen days (0 Sunday to 6 Saturday) or a number of times a week. Left out: every day. */
  when?: HabitWhen;
  /** Yoga batch A (19 Dec): a Yoga or Stretch habit made from the ready-made start, which offers the routines. Batch B
   *  (20 Dec): a Meditate one, which offers the techniques. */
  routine?: 'yoga' | 'stretch' | 'meditate';
  /** Habits set-up (28 Dec): the ready-made start it was made from, which sets the habit sheet's questions. Left out:
   *  one of the person's own. */
  start?: HabitStart;
  /** A tick's size in minutes (Read 5, 10 or 20; Meditate and Stretch 2, 5 or 10; an own tick's How long). Left out:
   *  no size. */
  size?: number;
  /** Water counted (30 Dec): the size of what the person drinks from, in ml, so litres can be worked out. Only on a
   *  counted Water habit, with its goal (how many a day). */
  ml?: number;
}
/** Chosen days, times a week, or (habits set-up, 28 Dec) how often not chosen: `open`, shown every day and never
 *  counted against one. Left out (`when` absent): every day. */
export type HabitWhen = { days: number[] } | { times: number } | { open: true };
/** The ready-made starts (habits set-up, 28 Dec), researched ones only (Tom's review, 28 Dec), in the order "Which
 *  habits?" lists them; Yoga is offered in Settings only. */
export const HABIT_STARTS = ['steps', 'water', 'stretch', 'meditate', 'read', 'yoga'] as const;
export type HabitStart = (typeof HABIT_STARTS)[number];
/** The daily starts (Tom's review, 28 Dec): every day, so no "How often" is kept for them; Steps alone keeps a count
 *  (its goal a day), the others are ticks. */
export const DAILY_STARTS: readonly HabitStart[] = ['steps', 'water', 'stretch', 'meditate', 'read'];

export const NUM_SETTINGS = [
  'kcal',
  'protein',
  'studyMin',
  'lifts',
  'pilates',
  'carbs',
  'fat',
  'fibre',
  'brisk',
] as const;
export type NumSetting = (typeof NUM_SETTINGS)[number];

/** How food is tracked (batch E, 29 Dec: app/lib/foodlog.ts has the four answers): the day's aims shown with nothing to
 *  log ('aims', "Just show my targets"), ticking meals, macros by the day or meal by meal ('mfp', with
 *  Settings.macroBy), or Nutrition off. */
export type FoodTrack = 'aims' | 'meals' | 'mfp' | 'off';
/** Which areas the person tracks. An area switched off is hidden and never counts; nothing in it is deleted. */
export interface Track {
  train: boolean;
  study: boolean;
  habits: boolean;
  food: FoodTrack;
  /** Weigh-ins, on their own switch (they used to come with the habits). */
  weight: boolean;
  /** Body measurements (waist, hips, chest, upper arm and thigh, every 4 weeks): reminders, the Body log's entries and
   *  the measurements on Progress. */
  body: boolean;
  /** Calories shown beside protein. Off is protein-only: no calorie numbers or target anywhere. */
  kcal: boolean;
}
/** Body weight in kg, stone and pounds or pounds; height in cm or feet and inches; distance in km or miles; body
 *  measurements in cm or inches. */
export interface Units {
  w: 'kg' | 'st' | 'lb';
  h: 'cm' | 'ft';
  d: 'km' | 'mi';
  m: 'cm' | 'in';
}
/** The calorie calculator's answers, as kept (17 Dec): the year of birth (not the date), height in cm, weight in kg
 *  when worked out, the day and sessions a week, the aim and its pace. */
export interface CalcAnswers {
  born: number;
  height: number;
  weight: number;
  day: 'sit' | 'feet' | 'manual';
  sessions: 0 | 1 | 2 | 3;
  /** 'recomp': lose fat, build muscle (batch O3), with no pace; offered only while lifting, without Moderate protein. */
  aim: 'lose' | 'keep' | 'gain' | 'recomp';
  pace?: 'gentle' | 'standard' | 'slow' | 'faster';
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
  /** Units the app shows and asks in (16 Dec: Settings → Units). Data stays in kg, cm and km; left out is metric. */
  units?: Units;
  /** Where the gym workouts are done: a gym, or at home. */
  progPlace: 'gym' | 'home';
  /** What there is at home (home-kit plan, 20 Dec): [] is Nothing; left out, not asked. One source for set-up,
   *  Settings and "Home workout today"; a home plan keeps its own copy as built (exercise.ts SplitChoice.kit). */
  homeKit?: HomeKit[];
  /** The heaviest dumbbell (each), kg, when given: only for the "outgrown" card. */
  homeDbMax?: number;
  /** "Days you could lift" from Exercise's set-up (G5, 31 Dec), 0 Sunday to 6 Saturday, sorted: the days the gym days
   *  are placed in. An input only (not dated): left out, not asked. */
  liftAvail?: number[];
  /** "Days you could do cardio" (G5): the only days cardio is placed on (a weights day among them only when the others
   *  are taken). An input only (not dated): left out, not asked. */
  cardioAvail?: number[];
  /** When the plan started, or set-up was run again ("YYYY-MM-DDTHH:MM", local; first-week fix, 31 Dec; review S3):
   *  kept when set-up ends and on Start, so nothing at a time already gone that day is planned (firstweek.ts). Counts
   *  only on its own date. An input only (not dated). */
  startedAt?: string;
  /** Ease training in the two weeks before the exam: a session fewer, a set fewer, the same weights. Weeks before
   *  21 Dec 2026 also added the freed time to study (dated.ts FREED_STUDY_UNTIL); since then it's an offer (taperoffer.ts). */
  taper: boolean;
  show: Record<string, boolean>;
  track: Track;
  goal: string;
  className: string;
  /** What the person studies, for tagging study sessions (e.g. "Subject A"). Up to 12. */
  subjects: string[];
  /** The meal preferences: the diet and allergens. Its diet is kept the same as `diet` (validate.ts), so readers of
   *  the answers follow the diet type. */
  mealPrefs: MealPrefs;
  /** Phase L5: the study plans (studyplans.ts), dated. Absent on plans from before (and null in the history for "not
   *  stored yet"): one plan is then worked out from studyMin, exam and examName. */
  studyPlans?: StudyPlan[] | null;
  /** Ranked list 7 (17 Dec): the ids of study plans paused from the day this was saved (dated, as the plans are). A
   *  paused plan has no target, pace or reminders and proposes no study; its history and exams are kept. */
  pausedPlans?: string[];
  /** A monthly study target (owner, 18 Dec), by plan id: minutes a month. Such a plan is stored as a weekly one with its
   *  weekly share (studyplans.ts monthShare), so an older app plans it the same; it counts as monthly only while its
   *  weekly figure is still that share (dated, as the plans are). */
  studyMonth?: Record<string, number>;
  /** Macros, day to day (owner, 18 Dec): 'meal' logs meal by meal; absent, the day's total. Dated, so a switch
   *  applies from today and a day gone by keeps how it was logged. */
  macroBy?: 'meal';
  /** Eating times (owner, 22 Dec): how many times a day, 3, 5 or 6 (absent: 4). Dated, so a change applies from the
   *  day it is made and a day gone by keeps its meal rows and count. The day's meal rows, their aims and reminders
   *  follow it (defaults.ts slotsFor). */
  eats?: Eats;
  /** Phase L5: the study timer starts in 25/5 mode (25 minutes of study, 5 of break) when on. */
  pom?: true;
  /** Study round two (23 Dec): the timer's preset with breaks, 15 or 45 minutes of study (absent: 25), and
   *  "Hide the clock" while it runs. Not dated: they change no figure. */
  pomLen?: 15 | 45;
  hideClock?: true;
  /** Study round two: each exam's hours needed and extra time, by plan and exam (studyplans.ts ExamPace).
   *  Not dated: only today's pace sentence reads them. */
  examPace?: ExamPaces;
  /** Study round two: each plan's topics, by plan id (studyplans.ts Topics). Not dated. */
  topics?: Topics;
  /** Phase L6: the diet type (Vegetarian, Vegan, Pescatarian, Anything). Dated: a change applies from today. */
  diet: Diet;
  /** Phase L2: what the person likes to be called, shown on You in place of the account's email. '' when not given. */
  name?: string;
  /** The last name given on About you (15 Dec), shown with `name` in Settings and on You. '' when not given. */
  lastName?: string;
  /** Your own colour (15 Dec): a preset (Blue, Violet, Rose, Graphite) or a hue; none for Berry and Sage,
   *  which `look` holds. `look` stays the nearest palette for older apps. */
  tint?: Tint;
  /** Sex from About you (15 Dec): used by the calorie calculator and its floors (and, planned, whether the period
   *  option is offered). Never assumed; plans from before it was asked set it in Settings. */
  sex?: 'female' | 'male' | 'unsaid';
  /** Month and year of birth, "YYYY-MM" (owner, 17 Dec): asked once in About you, or by the calculator for a plan made
   *  before it was asked; set once. The age comes from it (the calorie formula, adults only, protein from 65). */
  born?: string;
  /** Yoga batch A (19 Dec): the kinds of position to leave out of routines (Q4: positions, never conditions). */
  leaveOut?: ('headdown' | 'back' | 'front' | 'wrists' | 'kneeling' | 'balance')[];
  /** Yoga batch B (review): "Not for me right now" has been offered after a Stop, so it isn't offered there again. */
  pauseOffered?: true;
  /** Yoga batch C (19 Dec, Q9): "Stretch at the end of sessions?" No (0), 5 or 10 minutes. Absent: not answered, which
   *  is no stretch step. */
  stretchEnd?: 0 | 5 | 10;
  /** Yoga batch C (Q10): the answer to "Tick Stretch for today too?" after a session's stretch step: always, or keep
   *  them separate. Absent: asked (the next time a session's stretch is finished with a Stretch habit). */
  stretchTick?: 'always' | 'never';
  /** Cardio extras (23 Dec, running list #30): saved routes, a name and a distance in km, newest first, offered when
   *  logging a run, ride or walk. No map, no location. */
  routes?: { n: string; km: number }[];
  /** The calorie calculator's answers (17 Dec), kept while "Keep these answers" is on, so the targets can be worked
   *  out again as weight changes. Private to the person: never shared, never in a notification. */
  calc?: CalcAnswers;
  /** The weight aim (and pace) Slancio worked the targets out for (set-up audit C6, 1 Jan), kept whether or not height
   *  and weight are: Fine-tune opens on "Work them out for me" and Settings › Nutrition shows the aim. */
  worked?: Pick<CalcAnswers, 'aim' | 'pace'>;
  /** Meal preferences for recipes (21 Dec; shared/model/foodprefs.ts): Lower saturated fat, Less salt, Moderate protein
   *  and eating 3 times a day, only where they differ from the defaults. Not dated. No reason is ever asked. */
  foodPrefs?: FoodPrefs;
  /** "Also leave out" (23 Dec; shared/model/leaveout.ts): pork, beef, alcohol in cooking, onion and garlic, left out
   *  of the recipes on top of the diet and allergies. Only when something is ticked. Not dated. */
  foodLeaveOut?: LeaveOut[];
  /** Festive mode (15 Dec): only read in December; absent means on. */
  festive?: boolean;
  /** "Hide numbers" (ranked list 10, 17 Dec, the habits research): hides the weekly score and its "Good week" label,
   *  wins with a number in them, habit counts and goals, and kg totals. Absent: off. */
  hideNumbers?: boolean;
  /** The effort tap after an exercise's last set (23 Dec), Settings › Exercise. Absent: off. */
  effortTap?: true;
  /** Phase L2: the short set-up (setup.ts in the app). Always set by this version; a plan saved before it reads as
   *  fully set up, with Planner on. */
  setup?: Setup;
  /** Phase L3: work hours (shared/model/work.ts WorkHours: the same each week, a rota, or set each week, with one-off
   *  days), dated. Absent (null in the history) until first saved: the weekly plan's own "Work" blocks are the work. */
  work?: unknown;
}
/** Phase L2: the four areas a person chooses at the start. Exercise, Study and Diet are tabs (and switched on and off by
 *  `track`); Planner is the week's times (work, waking, bedtime, when to train), with no tab of its own. */
export type SetupArea = 'exercise' | 'study' | 'diet' | 'planner';
/** How far the plan is set up. A dated setting (follow-ups, 14 Dec: history.ts DATED_SETTINGS): a day neither shows nor
 *  counts the rows of an area still to set up that day (dated.ts waitingOn). */
export interface Setup {
  /** Areas chosen but not set up yet: each shows its "Set up …" card (on its tab; Planner on Plan week) until done. An
   *  area switched on again in Settings comes back here. Empty for anyone with a plan from before Phase L2. */
  todo: SetupArea[];
  /** The Planner area is on. Its Settings group, Plan week and its set-up show only then. */
  planner: boolean;
  /** Today's quiet "Finish setting up …" rows show (false once hidden). */
  nudge: boolean;
  /** How food was logged when Diet was last switched off in Settings, while it stays off, so on again it comes back as
   *  it was, even switched the same day (the dated history keeps only how the day started). It goes along with the
   *  dated set-up, but nothing reads it from a day gone by. */
  food?: Exclude<FoodTrack, 'off'>;
  /** First run (15 Dec): a new plan's set-up flow is under way. Only a first run goes through it; an area switched on
   *  later in Settings is set up with its card. Gone once every area is set up. */
  flow?: true;
  /** The study time chosen in set-up ("HH:MM"): each study day starts then, or after a workout. */
  studyAt?: string;
  /** Its "Different time at weekends" (31 Dec, as the gym's): the time Saturday's and Sunday's study starts, '' for any
   *  time those days (weektimes.ts). Absent: the weekends take `studyAt`. */
  studyAtWeekend?: string;
  /** The gym's "Different time at weekends" (31 Dec): the weekend start time, '' for any time those days, kept while a
   *  day you could lift is a Saturday or Sunday, so it waits for a workout that lands on one (a week with none has no
   *  weekend gym block to hold it). Absent: the weekends take the weekdays' time, as the week's gym blocks have it. */
  gymAtWeekend?: string;
  /** The gym's weekday start time ('' any time on weekdays), kept beside gymAtWeekend while that is kept (review, 31
   *  Dec): a week with every workout at the weekend has no weekday gym block to hold it. */
  gymAt?: string;
  /** The split picked with Change on the slim Your week (a ready-made split's key), so it stays the person's pick
   *  after a reload while the days allow it; absent when the split was the suggestion. */
  splitPick?: string;
  /** Habits set-up (28 Dec): Habits was ticked on "What should Slancio plan?" and its pages are not finished yet. */
  habits?: true;
  /** The diet was chosen by the person (set-up or Settings, 29 Dec), so Nutrition's card brings it back; a new plan's
   *  default diet is no choice, and the card starts with none picked. */
  dietChosen?: true;
}
export interface Cfg {
  v: 4;
  settings: Settings;
  schedule: Record<number, Block[]>;
  order: string[];
  workouts: Record<string, Workout>;
  habits: Habit[];
  /** Exercises no longer in any workout (after a programme replaced them), kept so their history still has names. */
  retired: Record<string, { n: string; u?: 'sec' }>;
  /** Weeks planned as busy (their Mondays): a workout fewer and half the study target. */
  busy: string[];
  /** Phase K: each area's goal, ongoing or dated (goals.ts Goals, cleaned by cleanGoals). Set-up stores them; absent,
   *  every area reads as ongoing. Another version is kept as it is and never saved over. */
  goals?: unknown;
  /** Phase K: the coach's store (coach.ts CoachStore): dismissed cards, accepted weights and lighter weeks. */
  coach?: unknown;
  /** Phase K: the personal trainer's answers (trainer.ts Answers), so the coach knows experience, aim and what to avoid. */
  trainer?: unknown;
  /** Phase L4: the exercise plan (exercise.ts ExercisePlan): the gym split chosen, "Your own" split and the cardio
   *  plan. A dated part of the plan (history.ts). Absent until one is chosen; another version is kept as it is. */
  exercise?: unknown;
  /** "My physio's exercises" (owner, 21 Dec; physio.ts PhysioStore): the person's physio's list, held exactly as given,
   *  in its own part of the plan so a change of split never drops it. Not dated. Private: never in a share card, the
   *  feed, a CSV, a calendar file or a notification. Absent: never used. */
  physio?: PhysioStore;
  /** Saved recipes and Logged before (batch H, 28 Dec; recipemarks.ts): recipe codes only, so they go with the
   *  account. Absent until a recipe is saved or logged with Log it; another version is kept as it is. */
  recipes?: RecipeMarks;
}

/** The five body measurements (batch F, 28 Dec), in the order the sheet numbers them. */
export const MEAS_KEYS = ['waist', 'hips', 'chest', 'arm', 'thigh'] as const;
export type MeasKey = (typeof MEAS_KEYS)[number];
/** One day's measurements, each in cm (null: not taken that day). `arm` is the upper arm. */
export type Meas = { d: string } & Record<MeasKey, number | null>;
export interface Body {
  meas: Meas[];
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
  /** Phase L6: when it was ticked ("HH:MM", editable). Meals have no clock time of their own: one logged without
   *  this sits at its part of the day. */
  at?: string;
  /** Phase L6: its calories aren't known (a protein-rich food from the research): the day's calories are short of it,
   *  so totals say so rather than count it as 0. */
  nokcal?: true;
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
  /** For study (Phase L5): the study plan it counts for. None: the day's first plan. */
  p?: string;
  /** Study round two: what kind of study it was, and its plan's topics, if said (each session there adds
   *  its own, so a second topic never replaces the first). */
  ty?: StudyType;
  tp?: string[];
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
/** The optional effort tap after an exercise's last set (23 Dec): Easy, About right, All out, Couldn't finish. */
export type Effort = 'easy' | 'right' | 'all' | 'fail';
export const EFFORTS: readonly Effort[] = ['easy', 'right', 'all', 'fail'];
/** The holds a rep can have, in seconds (workout extras, 23 Dec). */
export const HOLDS: readonly number[] = [2, 3, 5, 10];
export interface GymLog {
  choice: string;
  done?: boolean;
  feel?: Feel;
  sets?: Record<string, SetLog[]>;
  /** Phase L3 (plan = intention, log = what happened): when the workout really started and finished ("HH:MM"), from
   *  starting and finishing it in the app, or "When did you go?" for the class or a workout ticked off. The finish only
   *  with a start; a finish before the start is past midnight. */
  s?: string;
  e?: string;
  /** This day only (owner, 18 Dec 23:08): exercises swapped for another, by id (planned id → the one done), and
   *  "Home workout today", the whole workout in its home version. The plan itself is unchanged. */
  swap?: Record<string, string>;
  home?: true;
  /** Home-kit plan (20 Dec): what there was at home that day, so the day keeps its home version; left out on a day
   *  from before the kit (dumbbells and a bench). */
  homeKit?: HomeKit[];
  /** The level and aim the home version was picked for that day (with homeKit), so a later change to the answers
   *  never alters it; left out, as they are now. */
  homeAs?: { level?: Level; aim?: 'strength' | 'muscle' | 'recomp' | 'general' | 'run' };
  /** "Lighter today" (23 Dec): half the sets at the same weights, this day only. The coach leaves the session out. */
  lite?: true;
  /** The effort tap, by exercise id (23 Dec): it only ever holds a weight back. Never counted or shared. */
  eff?: Record<string, Effort>;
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
  /** Phase L5, for study done with the timer or logged with a time: the study plan, and when it really started and
   *  finished (HH:MM; a finish earlier than the start is past midnight). A block is a window, not an amount: these are
   *  what happened inside it. */
  p?: string;
  s?: string;
  e?: string;
  /** Study round two: what kind of study it was, and its plan's topics, if said (each session there adds
   *  its own, so a second topic never replaces the first). */
  ty?: StudyType;
  tp?: string[];
}
/** A study session timer that is running: when it started (ms since 1970), the study block it is for, the subject. */
export interface Run {
  at: number;
  id?: string;
  sub?: string;
  /** Phase L5: the study plan the session is for, and 25/5 mode (only the study parts count). */
  p?: string;
  pom?: 1;
  /** Study round two: its preset (15 or 45; absent: 25) and the study parts lengthened by "Add 5 minutes"
   *  (a part's number once for each 5 minutes). */
  pl?: 15 | 45;
  plus?: number[];
  /** What kind of study the session is, and its topic, picked before it started. */
  ty?: StudyType;
  tp?: string;
  /** The block or extra it was started for already held study when it started (L5 r2 #4): it is added to, never
   *  replaced. */
  had?: 1;
}
export interface Day {
  t?: Record<string, Tick>;
  meals?: Partial<Record<DaySlot, MealLog>>;
  extra?: Extra[];
  /** A block skipped (to: '') or moved just this week (to: the day). `plan` marks a skip the plan made, not the person
   *  (Phase I): 'next', a new workout that starts next week; 'aside', a rest day's own workout set aside. */
  skip?: Record<string, { to: string; plan?: 'next' | 'aside' }>;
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
  /** Phase L4: cardio sessions ticked off (cardio.ts CardioLog), with the time or distance if given. */
  cardio?: CardioLog[];
  /** Phase L3: things planned at another time on this day only (Plan week's "Move to 19:30"), by the weekly block's id
   *  (or `cardio-<session id>` for a cardio session): the start and end that day. */
  at?: Record<string, { s: string; e: string }>;
  /** "My physio's exercises" (21 Dec): how many goes of each entry were ticked, by entry id (physio.ts PhysioTicks).
   *  Only ever today's; nothing that judges a day reads it. */
  px?: PhysioTicks;
  /** Study round two: practice papers done that day (AR 45), a plain log with no verdict. */
  pp?: Paper[];
}
/** A cardio session ticked off (cardio.ts cleans it): the planned session's id (or one for an unplanned session), the
 *  activity and kind of session, and the minutes or km if given. */
export interface CardioLog {
  id: string;
  act: 'run' | 'cycle' | 'swim' | 'row' | 'class' | 'walk' | 'other';
  type?: 'easy' | 'long' | 'recovery' | 'tempo' | 'intervals' | 'hills';
  mins?: number;
  km?: number;
  /** Phase L3: when it was done ("HH:MM", "When did you go?"). Without it the row keeps its planned time. */
  at?: string;
  /** Cardio extras (23 Dec, running list #30): a ride to work, logged as an easy ride. Rides only; never planned. */
  work?: true;
  /** F4, L4: what something else was ("Five-a-side"), as a set session of it is named. Something else only. */
  name?: string;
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
