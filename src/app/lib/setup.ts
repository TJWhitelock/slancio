// Builds a new person's plan from the answers in the setup screens.
// Workouts and meal ideas start from the general starter plan, and everything can be edited later.
import { addD, diffD, mins, wkStart, today, uid } from '../../shared/model/dates.ts';
import { defaultCfg } from '../../shared/model/defaults.ts';
import { cleanCfg } from '../../shared/model/validate.ts';
import type { Block, Cfg, Kind, Track } from '../../shared/model/types.ts';

export interface SetupAnswers {
  /** What to track. An area switched off adds nothing to the plan. */
  track: Track;
  goal: string;
  /** How long the plan runs (4 to 52 weeks). */
  weeks: number;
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
  protein: number;
  carbs: number;
  fat: number;
  fibre: number;
  steps: number;
  brisk: number;
  weighDays: number[];
}

export function defaultAnswers(): SetupAnswers {
  return {
    track: { train: true, study: true, habits: true, food: 'meals', weight: true, body: false, kcal: true },
    goal: '',
    weeks: 26,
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
    steps: 8000,
    brisk: 150,
    weighDays: [1, 3, 5],
  };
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
    const weekend = d === 0 || d === 6,
      day: Block[] = [B(a.wake, '', 'Wake up', 'note')];
    if (a.workDays.includes(d) && mins(a.workStart, a.workEnd) > 0) day.push(B(a.workStart, a.workEnd, 'Work', 'note'));
    if (tr.train && a.gymDays.includes(d)) {
      const s = weekend ? a.gymWeekend : a.gymWeekday;
      day.push(B(s, addMins(s, a.gymMins), 'Gym session', 'gym'));
    }
    if (studyEach && a.studyDays.includes(d))
      day.push(B(a.studyTime, addMins(a.studyTime, studyEach), 'Study', 'study'));
    day.push(B(a.bed, '', 'Go to bed', 'note'));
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
  };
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
 * Calories never go below the resting estimate. Protein is about 1.6 g per kg, fat about 30% of calories,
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
  const kcal = Math.max(r50(tdee * AIM[b.aim].x), Math.ceil(bmr / 50) * 50);
  const protein = r5(b.weight * 1.6),
    fat = r5((kcal * 0.3) / 9);
  const carbs = Math.max(0, r5((kcal - protein * 4 - fat * 9) / 4));
  return { bmr: Math.round(bmr), tdee: Math.round(tdee), kcal, protein, carbs, fat, fibre: 30 };
}
