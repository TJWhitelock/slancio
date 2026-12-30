// Builds a new person's plan from the answers in the setup screens.
// Workouts start from the general starter plan, and everything can be edited later.
import { MODERATE_G_PER_KG } from '../../shared/model/foodprefs.ts';
import { kcalFloor } from './kcalfloor.ts';
import { addD, diffD, earlier, mins, wkStart, today, uid } from '../../shared/model/dates.ts';
import type { WorkHours } from '../../shared/model/work.ts';
import { defaultCfg } from '../../shared/model/defaults.ts';
import { defaultGoals, saveGoals, setDated, type Goals } from '../../shared/model/goals.ts';
import { buildSplit } from '../../shared/model/splits.ts';
import { DEFAULT_CADENCE } from '../../shared/model/cadence.ts';
import type { SplitChoice } from '../../shared/model/exercise.ts';
import type { Length } from '../../shared/model/library.ts';
import type { FoodPick } from './foodlog.ts';
import { cleanAnswers, type Answers, type SplitId } from '../../shared/model/trainer.ts';
import { cleanCfg, cleanName, SETUP_AREAS } from '../../shared/model/validate.ts';
import type { Block, CalcAnswers, Cfg, Kind, SetupArea, Track } from '../../shared/model/types.ts';
import { cleanDiet, type Diet } from '../../shared/model/diet.ts';

export interface SetupAnswers {
  /** Phase L2: what the person likes to be called ('' for none: You shows the account then). */
  name: string;
  /** The last name from About you (15 Dec). */
  lastName?: string;
  /** Sex from About you (15 Dec). */
  sex?: 'female' | 'male' | 'unsaid';
  /** Month and year of birth from About you, "YYYY-MM" (17 Dec). */
  born?: string;
  /** What to track. An area switched off adds nothing to the plan. */
  track: Track;
  /** Phase L2: the Planner area (the week's times). Off: no waking, bedtime or work on the schedule. */
  planner: boolean;
  goal: string;
  /** How long the plan runs (4 to 52 weeks), when training runs to a date (`dated`). */
  weeks: number;
  /** Training runs for `weeks` from the plan's start (a dated goal). Ongoing, with no end date, by default (Phase K). */
  dated: boolean;
  /** The personal trainer's answers and the split chosen, when the trainer was used on the training step. */
  trainer: Answers | null;
  split: SplitId | null;
  /** C5: the split's weekdays in session order, when set-up's gym-day chips give them; else the usual ones. */
  weekdays?: number[];
  /** Your week (D7): "Each workout lasts about", when set-up asked it; the workouts are built to fit. */
  length?: Length;
  /** The exam date and name, when there is one. */
  exam: string;
  examName: string;
  start: string;
  wake: string;
  bed: string;
  workDays: number[];
  workStart: string;
  workEnd: string;
  gymDays: number[];
  gymWeekday: string;
  gymWeekend: string;
  gymMins: number;
  lifts: number;
  className: string;
  classes: number;
  studyHours: number;
  studyDays: number[];
  studyTime: string;
  kcal: number;
  /** Calories under the lowest suggested, confirmed with "Use 1,300" (17 Dec): that number only. */
  kcalOk?: number;
  /** The calculator's answers to keep, from "Use these targets" (17 Dec): null keeps none; absent: not worked out. */
  calcKept?: CalcAnswers | null;
  protein: number;
  carbs: number;
  fat: number;
  fibre: number;
  brisk: number;
  weighDays: number[];
  /** Phase L6: the diet type (Vegetarian when not asked). */
  diet?: Diet;
  /** With macros (batch E): the day's totals or meal by meal. Left out: as it is. */
  macroBy?: 'day' | 'meal';
  /** Phase L2, Exercise's set-up: cardio sessions a week (0: no cardio plan), and the activity. */
  cardio?: number;
  cardioAct?: 'run' | 'cycle' | 'swim' | 'row';
  /** Phase L2, Study's set-up: the study plan's name, a daily or weekly target, and the minutes on each study day. */
  planName?: string;
  studyTarget?: 'daily' | 'weekly';
  dailyMins?: number;
  /** Phase L5: more exams for the plan beyond the first (`exam`, `examName`), e.g. "Part B". Blank dates are left out. */
  moreExams?: { name: string; date: string }[];
  /** First run phase 2 (15 Dec): a new plan from blankAnswers, with no exam taper (the starter workouts stay until
   *  Exercise's set-up chooses a split: a plan always has workouts). */
  clean?: true;
}

/** What Nutrition's set-up card is missing before Done (batch E review; Tom, 29 Dec): the diet and how food is
 *  tracked, each asked with nothing picked, and for Just show my targets a goal to show (set-up's rule: it has no
 *  "No goal"). */
export function dietCardProblem(
  pick: FoodPick | null,
  a: Pick<SetupAnswers, 'protein' | 'kcal' | 'diet'>,
): string | null {
  if (!a.diet) return 'Choose what you eat';
  if (!pick) return 'Choose how you’ll log food';
  if (pick === 'aims' && !(a.protein > 0) && !(a.kcal > 0))
    return 'Work out your targets, or set your own, to show them';
  return null;
}
/** A number typed in "Set my own numbers": the calculator's kept answers no longer match, so they go (review, 17 Dec). */
export function withOwn(o: SetupAnswers, k: 'kcal' | 'protein' | 'carbs' | 'fat' | 'fibre', v: number): SetupAnswers {
  return { ...o, [k]: v, calcKept: null };
}

export function defaultAnswers(): SetupAnswers {
  return {
    name: '',
    track: { train: true, study: true, habits: true, food: 'meals', weight: true, body: false, kcal: true },
    planner: true,
    goal: '',
    weeks: 26,
    dated: false,
    trainer: null,
    split: null,
    exam: '',
    examName: '',
    start: wkStart(today()),
    wake: '07:00',
    bed: '22:30',
    workDays: [1, 2, 3, 4, 5],
    workStart: '09:00',
    workEnd: '17:30',
    gymDays: [1, 3, 5, 6],
    gymWeekday: '18:00',
    gymWeekend: '10:00',
    gymMins: 60,
    lifts: 3,
    className: '',
    classes: 0,
    studyHours: 5,
    studyDays: [1, 2, 3, 4],
    studyTime: '19:30',
    kcal: 2000,
    protein: 100,
    carbs: 220,
    fat: 65,
    fibre: 30,
    brisk: 150,
    weighDays: [1, 3, 5],
  };
}

/** First run phase 1 (15 Dec): a new plan's answers before any are given. Nothing is assumed: no times, targets,
 *  steps, brisk walking, weigh-ins or diet restriction; each area's set-up asks for its own. */
export function blankAnswers(): SetupAnswers {
  const a = defaultAnswers();
  return {
    ...a,
    track: { ...a.track, kcal: false },
    wake: '',
    bed: '',
    workDays: [],
    gymDays: [],
    lifts: 0,
    studyHours: 0,
    studyDays: [],
    kcal: 0,
    protein: 0,
    carbs: 0,
    fat: 0,
    fibre: 0,
    brisk: 0,
    weighDays: [],
    diet: 'any',
    clean: true,
  };
}

/** Phase L2: the areas chosen at the start, in the order they are set up. */
export function chosenAreas(a: Pick<SetupAnswers, 'track' | 'planner'>): SetupArea[] {
  const on: Record<SetupArea, boolean> = {
    exercise: a.track.train,
    study: a.track.study,
    diet: a.track.food !== 'off',
    planner: a.planner,
  };
  return SETUP_AREAS.filter((x) => on[x]);
}

/** A clock time `m` minutes later, held at 23:59. */
export const addMins = (t: string, m: number): string => {
  const [h = 0, mm = 0] = t.split(':').map(Number);
  const total = Math.min(23 * 60 + 59, h * 60 + mm + m);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

/** Whole weeks from the start of the plan to an exam, inclusive. Null without a date, or when the exam is too soon
 *  or too far away for a plan of its own (under 4 or over 52 weeks), so a plan never quietly misses the exam. */
export function weeksUntil(start: string, exam: string): number | null {
  if (!exam || exam < start) return null;
  const w = Math.ceil((diffD(exam, start) + 1) / 7);
  return w >= 4 && w <= 52 ? w : null;
}

/** The last day of a plan starting in the week of `start` (this week when there is no date yet). */
export const planEndFrom = (start: string, weeks: number): string => addD(wkStart(start || today()), weeks * 7 - 1);

export function buildPlan(a: SetupAnswers): Cfg {
  const c = defaultCfg();
  const B = (s: string, e: string, label: string, kind: Kind): Block => ({ id: uid(), s, e, label, kind });
  const tr = a.track,
    studyHours = tr.study ? a.studyHours : 0;
  const studyEach =
    studyHours > 0 && a.studyDays.length ? Math.ceil((studyHours * 60) / a.studyDays.length / 15) * 15 : 0;
  for (let d = 0; d < 7; d++) {
    // Waking, work and bedtime are the Planner's (Phase L2): without it the schedule holds only what the areas plan.
    const weekend = d === 0 || d === 6,
      day: Block[] = a.planner && a.wake ? [B(a.wake, '', 'Wake up', 'note')] : [];
    if (a.planner && a.workDays.includes(d) && mins(a.workStart, a.workEnd) > 0)
      day.push(B(a.workStart, a.workEnd, 'Work', 'note'));
    if (tr.train && a.gymDays.includes(d) && (weekend ? a.gymWeekend : a.gymWeekday)) {
      const s = weekend ? a.gymWeekend : a.gymWeekday;
      day.push(B(s, addMins(s, a.gymMins), 'Gym session', 'gym'));
    }
    if (studyEach && a.studyDays.includes(d))
      day.push(B(a.studyTime, addMins(a.studyTime, studyEach), 'Study', 'study'));
    if (a.planner && a.bed) day.push(B(a.bed, '', 'Go to bed', 'note'));
    c.schedule[d] = day;
  }
  const cls = a.className.trim();
  c.settings = {
    ...c.settings,
    start: a.start,
    goal: a.goal.trim(),
    kcal: a.kcal,
    protein: a.protein,
    carbs: a.carbs,
    fat: a.fat,
    fibre: a.fibre,
    brisk: a.brisk,
    lifts: a.lifts,
    pilates: cls ? a.classes : 0,
    className: cls || 'Class',
    studyMin: studyHours,
    weighDays: a.weighDays,
    show: { brisk: a.brisk > 0, weigh: a.weighDays.length > 0, period: false },
    track: { ...tr },
    weeks: a.weeks,
    exam: tr.study ? a.exam : '',
    examName: tr.study ? a.examName.trim() : '',
    // Phase L2: the name, and each area chosen still to set up on its own tab (Planner on Plan week).
    name: cleanName(a.name),
    // Kept even when left out (optional from 20 Dec), so You and Settings never take one from the Friends name.
    ...(a.lastName !== undefined ? { lastName: cleanName(a.lastName) } : {}),
    ...(a.sex ? { sex: a.sex } : {}),
    ...(a.born ? { born: a.born } : {}),
    // Plan by (26 Dec) as Your week is: on plans by days and times (a first run's own answer replaces it).
    setup: {
      todo: chosenAreas(a),
      planner: a.planner,
      nudge: true,
      flow: true,
      planBy: a.planner ? 'times' : 'days',
      planChosen: a.planner ? 'times' : 'days',
    },
  };
  // Phase L6: the diet type asked in set-up (the answers' diet follows it).
  const diet = cleanDiet(a.diet) ?? c.settings.diet;
  c.settings.diet = diet;
  c.settings.mealPrefs = { ...c.settings.mealPrefs, diet };
  // The trainer's split, when a prebuilt one was chosen (Phase L4: splits.ts): its workouts, and the split itself from
  // this week, as Exercise's split picker writes them (exerciseplan.ts chooseSplit).
  const tra = a.trainer ? cleanAnswers(a.trainer) : null,
    built = tr.train && tra && a.split && a.split !== 'own' ? buildSplit(a.split, tra) : null;
  if (tra && a.split && a.split !== 'own' && built) {
    c.workouts = built.workouts;
    c.order = built.order;
    c.settings.lifts = built.lifts;
    c.settings.progPlace = tra.place;
    const split: SplitChoice = {
      id: a.split,
      aim: tra.aim,
      ...(tra.sport ? { sport: tra.sport } : {}),
      level: tra.level,
      place: tra.place,
      ...(tra.equip ? { equip: tra.equip } : {}),
      ...(tra.place === 'home' && tra.kit ? { kit: [...tra.kit] } : {}),
      weekdays: built.weekdays,
      from: wkStart(today()),
      cadence: DEFAULT_CADENCE,
    };
    c.exercise = { v: 1, split };
  }
  if (a.trainer) c.trainer = cleanAnswers(a.trainer);
  if (a.clean) c.settings.taper = false;
  c.goals = setupGoals(a);
  // Habits (Steps among them) are added on the habits pages or in Settings › Habits (28 Dec).
  c.habits = [];
  return cleanCfg(c);
}

/** A new plan's goals (Phase K): ongoing unless chosen. Training is dated when a length was picked; study runs to the
 *  exam when one was given (an exam is a date of its own). */
export function setupGoals(a: SetupAnswers, t = today()): Goals {
  let g = defaultGoals();
  if (a.track.train && a.dated) {
    const start = wkStart(a.start || t),
      r = setDated(g, 'training', { start, end: addD(start, a.weeks * 7 - 1) }, t, false);
    if (r.ok) g = r.goals;
  }
  if (a.track.study && a.exam && a.exam >= t) {
    const r = setDated(g, 'study', { start: earlier(wkStart(a.start || t), a.exam), end: a.exam }, t, false);
    if (r.ok) g = r.goals;
  }
  return saveGoals(g);
}

/* ---------- suggested food targets ---------- */
// The calorie calculator (owner, 17 Dec: the nutrition research's method, recommended option). Resting energy by
// Mifflin-St Jeor; activity as a physical activity level (PAL) from the person's day and their exercise sessions, asked
// apart (SACN 2011's values in place of the popular 1.2–1.725 multipliers, of unverified origin); a pace once an aim is
// chosen; the answer as a range with its method; protein by aim and body. Floors: never under resting energy, to lose
// never more than 600 under maintenance nor under 1,400 / 1,900 (unless maintenance is lower), and never under the hard
// floor of 1,200 / 1,500 (kcalfloor.ts). "Lose fat, build muscle" (recomposition, batch O3, 30 Dec): only while lifting
// and not with Moderate protein on (its 0.8 g per kg can't give the 1.6–2.2 the research needs), about 5% under
// maintenance and never more than 300 under, the same floors as losing, no pace (nutrition research 1.4.4: maintenance
// to a 10–15% deficit; exercise 4.3.3: deficits near 500 kcal stop lean-mass gain).

/** For the calorie formula only: '' until chosen; 'unsaid' uses the middle of the two formulas. */
export type Sex = 'female' | 'male' | 'unsaid' | '';
/** Your day, mostly. */
export type DayKind = 'sit' | 'feet' | 'manual';
/** Exercise sessions a week: none, 1–2, 3–4, 5 or more. */
export type Sessions = 0 | 1 | 2 | 3;
/** 'recomp': lose fat, build muscle (batch O3), offered only while lifting and not with Moderate protein on. */
export type Aim = 'lose' | 'keep' | 'gain' | 'recomp';
/** How fast: gentle or standard to lose; slow or faster to build. Holding steady has none. */
export type Pace = 'gentle' | 'standard' | 'slow' | 'faster';
export interface BodyIn {
  sex: Sex;
  age: number;
  height: number;
  weight: number;
  day: DayKind;
  sessions: Sessions;
  aim: Aim;
  /** Needed to lose or build; ignored when holding steady or for 'recomp'. */
  pace?: Pace | null;
  /** Lifts weights (protein 1.6, or 1.8 while losing or for 'recomp', which needs it). */
  lifts?: boolean;
  /** "No loss target" (app/lib/noloss.ts, passed in: under 18 or BMI under 18.5): Lose and 'recomp' are not offered, and
   *  nothing goes under 1,400 / 1,900. */
  hold?: boolean;
  /** Moderate protein is on (Meal preferences, 21 Dec): protein at 0.8 g per kg, and 'recomp' not offered. */
  moderate?: boolean;
}
export interface Suggested {
  bmr: number;
  tdee: number;
  kcal: number;
  /** The answer as a range, ±5%, to the nearest 50. */
  low: number;
  high: number;
  protein: number;
  /** Protein's grams per kg, and the weight they're of (the weight at BMI 25 from BMI 30). */
  perKg: number;
  refKg: number;
  /** About how many kg a week this changes weight by: negative to lose, 0 holding steady or losing fat and building
   *  muscle. */
  weekKg: number;
  carbs: number;
  fat: number;
  fibre: number;
}

/** Your day: the base activity level (SACN quartiles 1.49 / 1.63 / 1.78, rounded to the research's design bands). */
export const DAY: Record<DayKind, { pal: number; l: string }> = {
  sit: { pal: 1.45, l: 'Sitting' },
  feet: { pal: 1.6, l: 'On my feet' },
  manual: { pal: 1.8, l: 'Physical job' },
};
/** Exercise sessions a week: what they add (SACN: 30 min five days +0.15, an hour of sport five times +0.3). */
export const SESSIONS: { v: Sessions; add: number; l: string }[] = [
  { v: 0, add: 0, l: 'None' },
  { v: 1, add: 0.05, l: '1–2' },
  { v: 2, add: 0.15, l: '3–4' },
  { v: 3, add: 0.3, l: '5 or more' },
];
/** The nutrition aim, asked as "Your weight" (owner, 25 Dec: not the gym's "Build muscle"). The stored values stay. */
export const AIM: Record<Aim, { l: string }> = {
  lose: { l: 'Lose' },
  keep: { l: 'Keep steady' },
  gain: { l: 'Gain' },
  recomp: { l: 'Lose fat, build muscle' },
};
/** Lose fat, build muscle: the change to maintenance, and the most under it (batch O3). */
export const RECOMP = { x: 0.95, most: 300 } as const;
/** The line under the choice, in place of a pace: what it aims for (exercise research 4.3.3: judged by waist and lifts,
 *  the scale may not move). */
export const RECOMP_LINE = 'Your weight may hardly change. Watch your waist and your lifts over three months.';
/** Aims under maintenance: the losing floors apply, and neither is offered under "no loss target". */
export const losing = (aim: Aim | null): boolean => aim === 'lose' || aim === 'recomp';
/** Each pace: the change to maintenance, and its words. */
export const PACE: Record<Pace, { x: number; l: string }> = {
  gentle: { x: 0.9, l: 'Gentle' },
  standard: { x: 0.82, l: 'Standard' },
  slow: { x: 1.05, l: 'Slow' },
  faster: { x: 1.1, l: 'Faster' },
};
/** The paces offered for an aim. */
export const pacesFor = (aim: Aim | null): Pace[] =>
  aim === 'lose' ? ['gentle', 'standard'] : aim === 'gain' ? ['slow', 'faster'] : [];
/** The activity level for a day and sessions, at most 2.2 (research: values above are hard to sustain). */
export const palOf = (day: DayKind, sessions: Sessions): number =>
  Math.min(2.2, DAY[day].pal + (SESSIONS.find((x) => x.v === sessions)?.add ?? 0));

/** Protein's grams per kg (research 2.17.3): 1.0 generally, 1.4 losing without lifting, 1.6 lifting, 1.8 lifting while
 *  losing or losing fat and building muscle; at least 1.2 from 65. */
export function proteinPerKg(aim: Aim, lifts: boolean, age: number): number {
  const g = lifts ? (losing(aim) ? 1.8 : 1.6) : losing(aim) ? 1.4 : 1.0;
  return age >= 65 ? Math.max(1.2, g) : g;
}
/** The weight protein is worked from: the weight at BMI 25 from BMI 30, else the weight itself. */
export function proteinKg(weight: number, height: number): number {
  const m = height / 100,
    bmi = weight / (m * m);
  return bmi >= 30 ? Math.round(25 * m * m * 10) / 10 : weight;
}

/**
 * Starting targets, or null if a number is out of range or a pace is missing. Fat is about 30% of calories, carbs the
 * rest, fibre 30 g (the UK guideline for adults).
 */
export function suggestTargets(b: BodyIn): Suggested | null {
  if (
    !b.sex ||
    !(b.age >= 18 && b.age <= 100 && b.height >= 120 && b.height <= 230 && b.weight >= 35 && b.weight <= 300) ||
    (pacesFor(b.aim).length > 0 && !(b.pace && pacesFor(b.aim).includes(b.pace))) ||
    // Lose fat, build muscle only while lifting and not with Moderate protein on (batch O3): else the aim is asked again.
    (b.aim === 'recomp' && (!b.lifts || b.moderate)) ||
    (b.hold && losing(b.aim)) ||
    // No loss target under BMI 18.5, from the height and weight typed (review: before anything is kept).
    (losing(b.aim) && b.weight / (b.height / 100) ** 2 < 18.5)
  )
    return null;
  // Mifflin–St Jeor adds 5 for men and takes 161 for women; "Prefer not to say" uses the middle of the two.
  const bmr = 10 * b.weight + 6.25 * b.height - 5 * b.age + (b.sex === 'male' ? 5 : b.sex === 'female' ? -161 : -78);
  const tdee = bmr * palOf(b.day, b.sessions);
  const r50 = (n: number) => Math.round(n / 50) * 50,
    r5 = (n: number) => Math.round(n / 5) * 5,
    up50 = (n: number) => Math.ceil(n / 50) * 50;
  // Losing: never more than 600 under maintenance, nor under 1,400 / 1,900, which itself never goes above maintenance
  // (review, 15 Dec: a floor is no surplus). Never under resting energy, nor under the hard floor (17 Dec).
  const floor = Math.min(b.sex === 'female' ? 1400 : 1900, up50(tdee)),
    rule = { hold: !!b.hold },
    stop = kcalFloor(b.sex, rule).stop,
    x = b.aim === 'recomp' ? RECOMP.x : b.aim === 'keep' || !b.pace ? 1 : PACE[b.pace].x,
    // The lowest the calculator allows; the range shown never goes under it either (review, 17 Dec).
    least = losing(b.aim)
      ? Math.max(up50(bmr), up50(tdee - (b.aim === 'recomp' ? RECOMP.most : 600)), floor, stop)
      : Math.max(up50(bmr), stop),
    kcal = Math.max(r50(tdee * x), least);
  const refKg = proteinKg(b.weight, b.height),
    perKg = b.moderate ? MODERATE_G_PER_KG : proteinPerKg(b.aim, !!b.lifts, b.age),
    protein = r5(refKg * perKg),
    fat = r5((kcal * 0.3) / 9);
  const carbs = Math.max(0, r5((kcal - protein * 4 - fat * 9) / 4));
  // The likely pace: about 7,700 kcal a kg (research 1.11), to one decimal; holding steady is 0.
  // Lose fat, build muscle: 0, so no weekly change is ever shown for it (its line says the weight may hardly change).
  const weekKg = b.aim === 'keep' || b.aim === 'recomp' ? 0 : Math.round((((kcal - tdee) * 7) / 7700) * 10) / 10;
  return {
    bmr: Math.round(bmr),
    tdee: Math.round(tdee),
    kcal,
    low: Math.max(least, r50(kcal * 0.95)),
    high: r50(kcal * 1.05),
    protein,
    perKg,
    refKg,
    weekKg,
    carbs,
    fat,
    fibre: 30,
  };
}
/** Why protein is what it is, in a few words. */
export function proteinWhy(r: Suggested, b: Pick<BodyIn, 'aim' | 'lifts' | 'age' | 'weight' | 'moderate'>): string {
  const per = `${r.perKg} g per kg`,
    of = r.refKg !== b.weight ? ` of ${r.refKg} kg, the weight at BMI 25 for your height` : '';
  const why = b.moderate
    ? 'as Moderate protein is on'
    : b.lifts
      ? losing(b.aim)
        ? 'because you lift while losing fat'
        : 'because you lift'
      : b.aim === 'lose'
        ? 'to keep muscle while losing fat'
        : b.age >= 65
          ? 'as you’re 65 or over'
          : 'a general amount';
  return `${per}${of}, ${why}`;
}
/** The likely change a week, in words. */
export function paceWords(weekKg: number): string {
  if (weekKg === 0) return 'Your weight should stay about the same.';
  const kg = Math.max(0.1, Math.abs(weekKg));
  return `Likely about ${kg.toLocaleString('en-GB')} kg a week ${weekKg < 0 ? 'down' : 'up'}.`;
}

/** What the calculator's "Use these targets" hands back: the targets, and the answers to keep (null: keep none). */
export type Used = {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fibre: number;
  kept: CalcAnswers | null;
};
/** The answers to keep (17 Dec): the year of birth rather than the age, so the age stays right. */
export function keptOf(b: BodyIn, year = Number(today().slice(0, 4)), born?: string): CalcAnswers | null {
  const paced = pacesFor(b.aim).length > 0;
  if (paced && !b.pace) return null;
  return {
    // From the month and year of birth when there is one (17 Dec), so the two never disagree.
    born: born ? Number(born.slice(0, 4)) : year - b.age,
    height: b.height,
    weight: b.weight,
    day: b.day,
    sessions: b.sessions,
    aim: b.aim,
    ...(paced && b.pace ? { pace: b.pace } : {}),
  };
}
/** Kept answers back as the calculator's, with the latest weight when there is one (17 Dec: worked out again). */
export function bodyOf(k: CalcAnswers, sex: Sex, weight: number | null, year = Number(today().slice(0, 4))): BodyIn {
  // The age here is from the kept year; the calculator uses the month and year of birth over it when there is one.
  return {
    sex,
    age: year - k.born,
    height: k.height,
    weight: weight ?? k.weight,
    day: k.day,
    sessions: k.sessions,
    aim: k.aim,
    pace: k.pace ?? null,
  };
}
/** Exercise sessions a week from workouts and cardio a week, to start the question from (17 Dec). */
export function sessionsOf(n: number): Sessions {
  return n <= 0 ? 0 : n <= 2 ? 1 : n <= 4 ? 2 : 3;
}

/* ---------- Phase L2: the Planner's set-up ---------- */
/** The Planner's answers: waking and bedtime, work, and the days and times of the gym. Work here is the same each
 *  week; L3 brings rotas and weeks that change. */
export interface PlannerAnswers {
  wake: string;
  bed: string;
  workDays: number[];
  workStart: string;
  workEnd: string;
  gymDays: number[];
  gymWeekday: string;
  gymWeekend: string;
  gymMins: number;
  /** Phase L3: the work hours (work.ts), when the set-up's work editor gave them. Then they are stored from today and
   *  the weekly plan has no "Work" blocks of its own (workDays, workStart and workEnd are left aside). */
  work?: WorkHours;
  /** Your day's page setting it up (review of O2): a wake-up or bedtime left as the days have it keeps each day's own,
   *  and the days with none get it. */
  fillGaps?: boolean;
}
const isWake = (b: Block): boolean => b.kind === 'note' && !b.e && b.label === 'Wake up';
const isBed = (b: Block): boolean => b.kind === 'note' && !b.e && b.label === 'Go to bed';
const isWork = (b: Block): boolean => b.kind === 'note' && !!b.e && b.label === 'Work';
/** Whether the week has any Work blocks: without them no work is assumed (owner, 26 Dec), so plannerFrom's starting
 *  work days aren't written when only the gym or wake and bed change. */
export const hasWorkBlocks = (schedule: Record<number, Block[]>): boolean =>
  Object.values(schedule).some((day) => day.some(isWork));
/** The Planner's own blocks: waking, work and bedtime. Today hides them while Planner is off (L2 r1 #2); the schedule
 *  keeps them, so they come back when it is switched on again. */
export const plannerBlock = (b: Block): boolean => isWake(b) || isBed(b) || isWork(b);
/** A weekday's waking and bedtime from the Planner's blocks, where it has them (quiet hours read them: remind.ts). */
export function wakeBed(day: readonly Block[]): { wake?: string; bed?: string } {
  return { wake: day.find(isWake)?.s || undefined, bed: day.find(isBed)?.s || undefined };
}
/** Monday first, as the week is shown. */
const MON_FIRST = [1, 2, 3, 4, 5, 6, 0] as const;
const weekendDay = (d: number): boolean => d === 0 || d === 6;

/** The Planner's answers as the schedule has them now (pre-filled from what is already set up), with set-up's
 *  starting answers for anything it doesn't have. */
export function plannerFrom(schedule: Record<number, Block[]>, d0: SetupAnswers = defaultAnswers()): PlannerAnswers {
  const all = MON_FIRST.flatMap((d) => (schedule[d] ?? []).map((b) => ({ d, b }))),
    first = (f: (b: Block) => boolean, wk?: boolean) =>
      all.find((x) => f(x.b) && (wk === undefined || weekendDay(x.d) === !wk))?.b,
    work = first(isWork),
    gymWk = first((b) => b.kind === 'gym' && !!b.s, true),
    gymWe = first((b) => b.kind === 'gym' && !!b.s, false),
    // Days and times with no gym time (point 3b, 30 Dec): workouts at no time read as none, never the usual one.
    anyWk = first((b) => b.kind === 'gym', true),
    anyWe = first((b) => b.kind === 'gym', false),
    gym = gymWk ?? gymWe,
    loose = anyWk ?? anyWe,
    gymDays = MON_FIRST.filter((d) => (schedule[d] ?? []).some((b) => b.kind === 'gym'));
  return {
    wake: first(isWake)?.s || d0.wake,
    bed: first(isBed)?.s || d0.bed,
    workDays: work ? MON_FIRST.filter((d) => (schedule[d] ?? []).some(isWork)) : d0.workDays,
    workStart: work?.s || d0.workStart,
    workEnd: work?.e || d0.workEnd,
    gymDays: gymDays.length ? gymDays : d0.gymDays,
    gymWeekday: gymWk?.s || (anyWk ? '' : d0.gymWeekday),
    gymWeekend: gymWe?.s || (anyWe ? '' : d0.gymWeekend),
    gymMins: gym?.s && gym.e && mins(gym.s, gym.e) > 0 ? mins(gym.s, gym.e) : loose?.m || d0.gymMins,
  };
}

/** Your day's set-up card starts here (review of O2, 30 Dec): the times the week has, and blank for any it has none of
 *  (no wake-up or bedtime, no work days, workouts at no time), so Done with nothing touched writes no made-up time or
 *  work; wake-up and bedtime must be given (setUpPlanner). `gymMins`: the workouts' length, for a week with no gym
 *  block yet. */
export function plannerStart(schedule: Record<number, Block[]>, gymMins?: number | null): PlannerAnswers {
  const blank = blankAnswers();
  return plannerFrom(schedule, { ...blank, gymWeekday: '', gymWeekend: '', gymMins: gymMins || blank.gymMins });
}

/** Which of the Planner's parts stay on each day exactly as they are (their answers left as the card started). */
export interface PlannerKeep {
  wake?: boolean;
  bed?: boolean;
  work?: boolean;
  gym?: boolean;
  /** A kept wake-up or bedtime is still given to a day that has none (PlannerAnswers.fillGaps). */
  fill?: boolean;
}

/**
 * The weekly schedule with the Planner's answers: each day's waking, work and bedtime replaced, and (with Exercise on,
 * `gym`) a gym block on each gym day at its time, for its length. A gym block already there keeps its id, name and the
 * rest, so what is ticked today stays ticked; gym blocks on other days go. Nothing else on a day changes, nor does a
 * part named in `keep`. Pure: the caller dates it from today.
 */
export function plannerSchedule(
  schedule: Record<number, Block[]>,
  p: PlannerAnswers,
  gym: boolean,
  newId: () => string = uid,
  keep: PlannerKeep = {},
): Record<number, Block[]> {
  const out: Record<number, Block[]> = {},
    newGym = gym && !keep.gym;
  for (let d = 0; d < 7; d++) {
    const was = schedule[d] ?? [],
      keepId = (f: (b: Block) => boolean): string => was.find(f)?.id ?? newId(),
      middle: Block[] = was.filter(
        (b) => !isWake(b) && !isBed(b) && (keep.work || !isWork(b)) && !(newGym && b.kind === 'gym'),
      );
    if (!keep.work && p.workDays.includes(d) && mins(p.workStart, p.workEnd) > 0)
      middle.push({ id: keepId(isWork), s: p.workStart, e: p.workEnd, label: 'Work', kind: 'note' });
    if (newGym && p.gymDays.includes(d)) {
      const s = weekendDay(d) ? p.gymWeekend : p.gymWeekday,
        old = was.filter((b) => b.kind === 'gym'),
        // No time (point 3b, 30 Dec): any time that day, its length kept as minutes (as with Just the days).
        at: Pick<Block, 's' | 'e' | 'm'> = s ? { s, e: addMins(s, p.gymMins) } : { s: '', e: '', m: p.gymMins };
      // The first gym block of the day moves to the new time; any others on the day stay as they were.
      const [head, ...rest] = old;
      let moved: Block = { id: newId(), label: 'Gym session', kind: 'gym', by: 'setup', ...at };
      if (head) {
        const { m: _m, ...keep } = head;
        moved = { ...keep, ...at };
      }
      middle.push(moved, ...rest);
    }
    // In time order, with anything at no set time after; waking first and bedtime last (bedtime can be after
    // midnight, so it is never sorted by its time).
    const timed = middle.filter((b) => b.s).sort((a, b) => (a.s < b.s ? -1 : a.s > b.s ? 1 : 0)),
      untimed = middle.filter((b) => !b.s);
    // `keep.fill` (review of O2): a kept wake-up or bedtime stays as each day has it, and a day with none gets the answer.
    out[d] = [
      ...(keep.wake && (!keep.fill || was.some(isWake))
        ? was.filter(isWake)
        : [{ id: keepId(isWake), s: p.wake, e: '', label: 'Wake up', kind: 'note' } as Block]),
      ...timed,
      ...untimed,
      ...(keep.bed && (!keep.fill || was.some(isBed))
        ? was.filter(isBed)
        : [{ id: keepId(isBed), s: p.bed, e: '', label: 'Go to bed', kind: 'note' } as Block]),
    ];
  }
  return out;
}

/**
 * The schedule the Planner's set-up leaves (L2 r1 #1): only the parts whose answers changed, or that the schedule
 * has none of yet, are written, so each day keeps its own times for the rest. With nothing changed it is the same
 * schedule, and Done records no change.
 */
export function plannerNext(
  schedule: Record<number, Block[]>,
  p: PlannerAnswers,
  gym: boolean,
  newId: () => string = uid,
): Record<number, Block[]> {
  const was = plannerFrom(schedule),
    all = Object.values(schedule).flat(),
    has = (f: (b: Block) => boolean): boolean => all.some(f),
    days = (x: number[]): string => [...x].sort().join(),
    keep: PlannerKeep = {
      wake: p.wake === was.wake && has(isWake),
      bed: p.bed === was.bed && has(isBed),
      work:
        days(p.workDays) === days(was.workDays) &&
        p.workStart === was.workStart &&
        p.workEnd === was.workEnd &&
        has(isWork),
      gym:
        days(p.gymDays) === days(was.gymDays) &&
        p.gymWeekday === was.gymWeekday &&
        p.gymWeekend === was.gymWeekend &&
        p.gymMins === was.gymMins &&
        has((b) => b.kind === 'gym'),
    };
  // With `fillGaps`, a day without its wake-up or bedtime is a change to make.
  const every = (f: (b: Block) => boolean): boolean => [0, 1, 2, 3, 4, 5, 6].every((d) => (schedule[d] ?? []).some(f)),
    gaps = !!p.fillGaps && !(every(isWake) && every(isBed));
  if (keep.wake && keep.bed && keep.work && (keep.gym || !gym) && !gaps) return schedule;
  return plannerSchedule(schedule, p, gym, newId, { ...keep, fill: !!p.fillGaps });
}
