// Builds a new person's plan from the answers in the setup screens.
// Workouts and meal ideas start from the general starter plan, and everything can be edited later.
import { kcalFloor } from './kcalfloor.ts';
import { addD, diffD, earlier, mins, wkStart, today, uid } from '../../shared/model/dates.ts';
import type { WorkHours } from '../../shared/model/work.ts';
import { defaultCfg } from '../../shared/model/defaults.ts';
import { defaultGoals, saveGoals, setDated, type Goals } from '../../shared/model/goals.ts';
import { buildSplit } from '../../shared/model/splits.ts';
import { DEFAULT_CADENCE } from '../../shared/model/cadence.ts';
import { planVersion, type SplitChoice } from '../../shared/model/exercise.ts';
import { cleanAnswers, type Answers, type SplitId } from '../../shared/model/trainer.ts';
import { cleanCfg, cleanName, SETUP_AREAS } from '../../shared/model/validate.ts';
import type { Block, Cfg, Kind, SetupArea, Track } from '../../shared/model/types.ts';
import { cleanDiet, type Diet } from '../../shared/model/diet.ts';

export interface SetupAnswers {
  /** Phase L2: what the person likes to be called ('' for none: You shows the account then). */
  name: string;
  /** The last name from About you (15 Dec). */
  lastName?: string;
  /** Sex from About you (15 Dec). */
  sex?: 'female' | 'male' | 'unsaid';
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
  protein: number;
  carbs: number;
  fat: number;
  fibre: number;
  steps: number;
  brisk: number;
  weighDays: number[];
  /** Phase L6: the diet type (Vegetarian when not asked) and whether meal suggestions show (on when not asked). */
  diet?: Diet;
  mealIdeas?: boolean;
  /** Phase L2, Exercise's set-up: cardio sessions a week (0: no cardio plan), and the activity. */
  cardio?: number;
  cardioAct?: 'run' | 'cycle' | 'swim' | 'row';
  /** Phase L2, Study's set-up: the study plan's name, a daily or weekly target, and the minutes on each study day. */
  planName?: string;
  studyTarget?: 'daily' | 'weekly';
  dailyMins?: number;
  /** Phase L5: more exams for the plan beyond the first (`exam`, `examName`), e.g. "Part B". Blank dates are left out. */
  moreExams?: { name: string; date: string }[];
  /** First run phase 2 (15 Dec): a new plan from blankAnswers, with none of the starter plan's meals, meal rotation or
   *  exam taper (the starter workouts stay until Exercise's set-up chooses a split: a plan always has workouts). */
  clean?: true;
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
    // Phase L2 (owner, 10 Dec): new plans start at 7,000 steps a day. Plans from before keep theirs.
    steps: 7000,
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
    steps: 0,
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

const addMins = (t: string, m: number): string => {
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
    steps: a.steps,
    brisk: a.brisk,
    lifts: a.lifts,
    pilates: cls ? a.classes : 0,
    className: cls || 'Class',
    studyMin: studyHours,
    weighDays: a.weighDays,
    show: { steps: a.steps > 0, brisk: a.brisk > 0, weigh: a.weighDays.length > 0, period: false },
    track: { ...tr },
    weeks: a.weeks,
    exam: tr.study ? a.exam : '',
    examName: tr.study ? a.examName.trim() : '',
    // Phase L2: the name, and each area chosen still to set up on its own tab (Planner on Plan week).
    name: cleanName(a.name),
    ...(a.lastName ? { lastName: cleanName(a.lastName) } : {}),
    ...(a.sex ? { sex: a.sex } : {}),
    setup: { todo: chosenAreas(a), planner: a.planner, nudge: true, flow: true },
  };
  // Phase L6: the diet type asked in set-up (the answers' diet follows it), and meal suggestions off when asked.
  const diet = cleanDiet(a.diet) ?? c.settings.diet;
  c.settings.diet = diet;
  c.settings.mealPrefs = { ...c.settings.mealPrefs, diet };
  if (a.mealIdeas === false) c.settings.show.mealIdeas = false;
  // The trainer's split, when a prebuilt one was chosen (Phase L4: splits.ts): its workouts, and the split itself from
  // this week, as Exercise's split picker writes them (exerciseplan.ts chooseSplit).
  const tra = a.trainer ? cleanAnswers(a.trainer) : null,
    built = tr.train && tra && a.split && a.split !== 'own' ? buildSplit(a.split, tra) : null;
  if (tra && a.split && a.split !== 'own' && built) {
    c.workouts = built.workouts;
    c.order = built.order;
    c.settings.lifts = built.lifts;
    c.settings.prog = '';
    c.settings.progPlace = tra.place;
    const split: SplitChoice = {
      id: a.split,
      aim: tra.aim,
      level: tra.level,
      place: tra.place,
      weekdays: built.weekdays,
      from: wkStart(today()),
      cadence: DEFAULT_CADENCE,
      ...(tra.glutes ? { glutes: true as const } : {}),
    };
    // Version 2 for Full body 1 or Extra glute work, as exerciseplan.ts saves (an older app keeps it read-only).
    c.exercise = { v: planVersion({ split }), split };
  }
  if (a.trainer) c.trainer = cleanAnswers(a.trainer);
  if (a.clean) {
    c.meals = { breakfast: [], lunch: [], dinner: [], snack: [] };
    c.picks = {};
    c.settings.taper = false;
  }
  c.goals = setupGoals(a);
  c.habits =
    a.steps > 0
      ? [
          {
            k: 'steps',
            label: `${a.steps.toLocaleString('en-GB')} steps`,
            sub: 'Check your phone at the end of the day',
          },
        ]
      : [];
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
/** For the calorie formula only: '' until chosen; 'unsaid' uses the middle of the two formulas. */
export type Sex = 'female' | 'male' | 'unsaid' | '';
export type Activity = 'low' | 'light' | 'moderate' | 'high';
export type Aim = 'lose' | 'keep' | 'gain';
export interface BodyIn {
  sex: Sex;
  age: number;
  height: number;
  weight: number;
  activity: Activity;
  aim: Aim;
}
export interface Suggested {
  bmr: number;
  tdee: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fibre: number;
}

/** Common multipliers for how active a typical week is, applied to resting energy. */
export const ACTIVITY: Record<Activity, { x: number; l: string }> = {
  low: { x: 1.2, l: 'Mostly sitting, little exercise' },
  light: { x: 1.375, l: 'Some walking, exercise one to three days' },
  moderate: { x: 1.55, l: 'On your feet a lot, or exercise three to five days' },
  high: { x: 1.725, l: 'Physical job, or hard exercise most days' },
};
export const AIM: Record<Aim, { x: number; l: string }> = {
  lose: { x: 0.85, l: 'Lose fat slowly' },
  keep: { x: 1, l: 'Stay about the same' },
  gain: { x: 1.1, l: 'Build muscle, gain slowly' },
};

/**
 * Starting targets from the Mifflin-St Jeor estimate of resting energy, times activity, adjusted for the aim.
 * Calories never go below the resting estimate; to lose, never more than 600 under maintenance nor under 1,400
 * (women) / 1,900 (men, and Prefer not to say), unless maintenance itself is lower. Protein is about 1.6 g per kg, fat about 30% of calories,
 * carbs the rest, fibre 30 g (the UK guideline for adults). Returns null if the numbers are out of range.
 */
export function suggestTargets(b: BodyIn): Suggested | null {
  if (
    !b.sex ||
    !(b.age >= 18 && b.age <= 100 && b.height >= 120 && b.height <= 230 && b.weight >= 35 && b.weight <= 300)
  )
    return null;
  // Mifflin–St Jeor adds 5 for men and takes 161 for women; "Prefer not to say" uses the middle of the two.
  const bmr = 10 * b.weight + 6.25 * b.height - 5 * b.age + (b.sex === 'male' ? 5 : b.sex === 'female' ? -161 : -78);
  const tdee = bmr * ACTIVITY[b.activity].x;
  const r50 = (n: number) => Math.round(n / 50) * 50,
    r5 = (n: number) => Math.round(n / 5) * 5;
  // Never below resting energy. Losing: never more than 600 kcal under maintenance, nor under the default floor
  // (nutrition reference, agreed rules: 1,400 for women, 1,900 for men and "Prefer not to say"; design choices built
  // on the NHS 12-week plan), which itself never goes above maintenance (review, 15 Dec: a floor is no surplus).
  const up50 = (n: number) => Math.ceil(n / 50) * 50;
  const floor = Math.min(b.sex === 'female' ? 1400 : 1900, up50(tdee));
  // Never under the hard floor either (calorie floors, 17 Dec: 1,200 women, 1,500 men and "Prefer not to say"), so
  // the calculator's own answer is never one Slancio refuses.
  const stop = kcalFloor(b.sex).stop,
    kcal =
      b.aim === 'lose'
        ? Math.max(r50(tdee * AIM.lose.x), up50(bmr), up50(tdee - 600), floor, stop)
        : Math.max(r50(tdee * AIM[b.aim].x), up50(bmr), stop);
  const protein = r5(b.weight * 1.6),
    fat = r5((kcal * 0.3) / 9);
  const carbs = Math.max(0, r5((kcal - protein * 4 - fat * 9) / 4));
  return { bmr: Math.round(bmr), tdee: Math.round(tdee), kcal, protein, carbs, fat, fibre: 30 };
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
}
const isWake = (b: Block): boolean => b.kind === 'note' && !b.e && b.label === 'Wake up';
const isBed = (b: Block): boolean => b.kind === 'note' && !b.e && b.label === 'Go to bed';
const isWork = (b: Block): boolean => b.kind === 'note' && !!b.e && b.label === 'Work';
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
    gym = gymWk ?? gymWe,
    gymDays = MON_FIRST.filter((d) => (schedule[d] ?? []).some((b) => b.kind === 'gym'));
  return {
    wake: first(isWake)?.s || d0.wake,
    bed: first(isBed)?.s || d0.bed,
    workDays: work ? MON_FIRST.filter((d) => (schedule[d] ?? []).some(isWork)) : d0.workDays,
    workStart: work?.s || d0.workStart,
    workEnd: work?.e || d0.workEnd,
    gymDays: gymDays.length ? gymDays : d0.gymDays,
    gymWeekday: gymWk?.s || d0.gymWeekday,
    gymWeekend: gymWe?.s || d0.gymWeekend,
    gymMins: gym?.s && gym.e && mins(gym.s, gym.e) > 0 ? mins(gym.s, gym.e) : d0.gymMins,
  };
}

/** Which of the Planner's parts stay on each day exactly as they are (their answers left as the card started). */
export interface PlannerKeep {
  wake?: boolean;
  bed?: boolean;
  work?: boolean;
  gym?: boolean;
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
        old = was.filter((b) => b.kind === 'gym');
      // The first gym block of the day moves to the new time; any others on the day stay as they were.
      const [head, ...rest] = old;
      middle.push(
        head
          ? { ...head, s, e: addMins(s, p.gymMins) }
          : { id: newId(), s, e: addMins(s, p.gymMins), label: 'Gym session', kind: 'gym' },
        ...rest,
      );
    }
    // In time order, with anything at no set time after; waking first and bedtime last (bedtime can be after
    // midnight, so it is never sorted by its time).
    const timed = middle.filter((b) => b.s).sort((a, b) => (a.s < b.s ? -1 : a.s > b.s ? 1 : 0)),
      untimed = middle.filter((b) => !b.s);
    out[d] = [
      ...(keep.wake
        ? was.filter(isWake)
        : [{ id: keepId(isWake), s: p.wake, e: '', label: 'Wake up', kind: 'note' } as Block]),
      ...timed,
      ...untimed,
      ...(keep.bed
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
  if (keep.wake && keep.bed && keep.work && (keep.gym || !gym)) return schedule;
  return plannerSchedule(schedule, p, gym, newId, keep);
}
