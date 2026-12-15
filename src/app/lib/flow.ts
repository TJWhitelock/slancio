// First run phase 1 (owner's decisions, 15 Dec 16:29; Fable's first-run review): straight after About you, one set-up
// flow through the areas chosen, in the order Exercise → Nutrition → Study → Your week, then a last look at the week.
// There is no Later. Every question starts unanswered (a draft held here, never written to the plan) and Next says
// what is missing; each area is saved on Next through the change Settings makes, and the flow carries on at the first
// area still to set up, so closing the app part-way resumes there. Only new plans go through it (areas still to set
// up, marked by the first run): an import, a plan already in use, or an area switched on later never does.
import type { Allergen } from '../../shared/model/meals.ts';
import type { Diet } from '../../shared/model/prefs.ts';
import { cleanAnswers, type Answers } from '../../shared/model/trainer.ts';
import { type SplitKey, splitsForDays } from '../../shared/model/splits.ts';
import type { SetupArea } from '../../shared/model/types.ts';
import { cleanWork, fromBlocks, workProblem, type WorkHours } from '../../shared/model/work.ts';
import * as A from './actions.ts';
import { areaOn, needsSetup, setupOf } from './areas.ts';
import * as plan from './changes/plan.ts';
import { answersNow, setUpDiet, setUpExercise, setUpPlanner, setUpStudy } from './changes/setup.ts';
import { commit } from './changes/dated.ts';
import type { Outcome } from './changes/outcome.ts';
import { cfg, snapshot } from './docs.ts';
import { emit } from './events.ts';
import { freshIdeas } from './ideas.ts';
import { IDEAS_READ_ONLY, loadIdeaPrefs, saveIdeaPrefs } from './mealweek.ts';
import { type Activity, type Aim, type Suggested, suggestTargets } from './setup.ts';
import { go } from './ui.ts';

/** The order the areas are set up in: the order of About you and the tabs, with Your week last, as it places what
 *  the areas before it chose. */
export const FLOW: readonly SetupArea[] = ['exercise', 'diet', 'study', 'planner'];
/** The areas chosen, in the flow's order. */
export const flowAreas = (): SetupArea[] => FLOW.filter((a) => areaOn(a));
/** A new plan still being set up by its first run: an area chosen and not set up yet. An area switched on later is
 *  set up with its card instead (`flow` is only set by a first run). */
export const inFlow = (): boolean => !!setupOf().flow && FLOW.some((a) => needsSetup(a));
/** Every area set up (or dropped): the flow is over, and the plan stops being a first run's. */
function settle(): void {
  if (setupOf().flow && !FLOW.some((a) => needsSetup(a))) {
    plan.endFlow();
    if (started) last = true;
  }
}
/** The first area still to set up, or null. */
export const flowAt = (): SetupArea | null => FLOW.find((a) => needsSetup(a)) ?? null;

/* ---------- where the flow is ---------- */
// An area opened again from Back or from the last look, and whether the last look is showing. In memory only: after a
// reload the flow carries on at the first area still to set up, or Today once all are.
let editing: SetupArea | null = null,
  last = false,
  started = false;
/** What the flow shows now: an area, the last look, or nothing (Today). */
export function flowView(): SetupArea | 'last' | null {
  if (editing && areaOn(editing)) return editing;
  if (inFlow()) {
    started = true;
    return flowAt();
  }
  return last ? 'last' : null;
}
/** The area before the one shown, for Back (never About you: the Friends profile is already saved). */
export function backFrom(area: SetupArea): SetupArea | null {
  const all = flowAreas(),
    i = all.indexOf(area),
    prev = i > 0 ? (all[i - 1] ?? null) : null;
  // Only to an area answered since the app opened: its answers are still here to change (review: after a reload, an
  // empty form for an area already saved would have to be answered again).
  return prev && drafts[prev] ? prev : null;
}
export function openArea(area: SetupArea): void {
  editing = area;
  emit();
}
/** The last look's "Go to Today". */
export function finishFlow(): void {
  editing = null;
  last = false;
  started = false;
  go('today');
  emit();
}
export function _resetFlowForTest(): void {
  editing = null;
  last = false;
  started = false;
  drafts = {};
}

/* ---------- drafts: the answers so far, kept while the app is open ---------- */
export type Place = 'gym' | 'home' | 'both';
export interface ExDraft {
  lifts: number | null;
  place: Place | null;
  level: Answers['level'] | null;
  split: SplitKey | 'own' | null;
  steps: 'yes' | 'no' | null;
  stepGoal: number | null;
}
export interface DietDraft {
  diet: Diet | null;
  /** null: not answered; []: None. */
  allergens: Allergen[] | null;
  food: 'meals' | 'mfp' | null;
  targets: 'calc' | 'own' | 'none' | null;
  age: number | null;
  height: number | null;
  weight: number | null;
  activity: Activity | null;
  aim: Aim | null;
  kcal: number | null;
  protein: number | null;
}
export interface StudyDraft {
  name: string;
  target: 'daily' | 'weekly' | null;
  hours: number | null;
  mins: number | null;
  days: number[];
  examName: string;
  exam: string;
}
export interface WeekDraft {
  wake: string;
  bed: string;
  works: boolean | null;
  work: WorkHours;
  gymDays: number[];
  gymTime: string;
  gymMins: number | null;
}
export const exDraft = (): ExDraft => ({
  lifts: null,
  place: null,
  level: null,
  split: null,
  steps: null,
  stepGoal: null,
});
export const dietDraft = (): DietDraft => ({
  diet: null,
  allergens: null,
  food: null,
  targets: null,
  age: null,
  height: null,
  weight: null,
  activity: null,
  aim: null,
  kcal: null,
  protein: null,
});
export const studyDraft = (): StudyDraft => ({
  name: '',
  target: null,
  hours: null,
  mins: null,
  days: [],
  examName: '',
  exam: '',
});
export const weekDraft = (): WeekDraft => ({
  wake: '',
  bed: '',
  works: null,
  work: fromBlocks({}),
  gymDays: [],
  gymTime: '',
  gymMins: null,
});
interface Drafts {
  exercise?: ExDraft;
  diet?: DietDraft;
  study?: StudyDraft;
  planner?: WeekDraft;
}
let drafts: Drafts = {};
export const draftOf = <K extends SetupArea>(k: K): NonNullable<Drafts[K]> =>
  (drafts[k] ??
    (k === 'exercise'
      ? exDraft()
      : k === 'diet'
        ? dietDraft()
        : k === 'study'
          ? studyDraft()
          : weekDraft())) as NonNullable<Drafts[K]>;
export function keepDraft<K extends SetupArea>(k: K, d: NonNullable<Drafts[K]>): void {
  drafts = { ...drafts, [k]: d };
}

/* ---------- Exercise ---------- */
const trainerOf = (d: ExDraft): Answers =>
  cleanAnswers({
    ...(cfg().trainer ?? {}),
    days: d.lifts ?? 3,
    level: d.level ?? 'some',
    // "Both" trains with the gym's equipment (the home versions are a swap away on each exercise).
    place: d.place === 'home' ? 'home' : 'gym',
  });
/** The split suggested for the answers so far (null until workouts, place and experience are answered, or for one
 *  workout a week, which has no ready-made split). */
export function suggested(d: ExDraft): SplitKey | null {
  if (!d.lifts || !d.place || !d.level || d.lifts < 2 || d.lifts > 6) return null;
  return splitsForDays(d.lifts, d.level)[0] ?? null;
}
export function exProblem(d: ExDraft): string | null {
  if (!d.lifts) return 'Choose how many workouts a week';
  if (!d.place) return 'Choose where you train';
  if (!d.level) return 'Choose your experience';
  if (!d.split || (d.split !== 'own' && d.split !== suggested(d)))
    return 'Choose the suggested split or build your own';
  if (d.steps === 'yes' && !d.stepGoal) return 'Choose a daily step goal';
  return null;
}
function saveExercise(d: ExDraft): Outcome {
  const base = answersNow(),
    split = d.split === 'own' ? null : d.split;
  return setUpExercise({
    ...base,
    lifts: d.lifts ?? 0,
    trainer: split ? trainerOf(d) : base.trainer,
    split,
    steps: d.steps === 'yes' ? (d.stepGoal ?? 0) : 0,
    className: '',
    classes: 0,
  });
}

/* ---------- Nutrition ---------- */
/** The calculator's result for the answers so far, from the sex given in About you; null until it can work it out. */
export function calcResult(d: DietDraft): Suggested | null {
  const sex = cfg().settings.sex;
  if (!sex || !d.age || !d.height || !d.weight || !d.activity || !d.aim) return null;
  return suggestTargets({ sex, age: d.age, height: d.height, weight: d.weight, activity: d.activity, aim: d.aim });
}
export function dietProblem(d: DietDraft): string | null {
  if (!d.diet) return 'Choose what you eat';
  if (!d.allergens) return 'Choose your allergies, or None';
  // Never skipped quietly: suggestions would offer what someone is allergic to.
  if (d.allergens.length && loadIdeaPrefs(cfg()).readOnly) return IDEAS_READ_ONLY;
  if (!d.food) return 'Choose how you log food';
  if (!d.targets) return 'Choose your daily targets';
  if (d.targets === 'own' && !(d.kcal && d.kcal > 0 && d.protein && d.protein > 0))
    return 'Enter your calories and protein';
  if (d.targets === 'calc') {
    if (!d.age || !d.height || !d.weight) return 'Enter your age, height and weight';
    if (d.age < 18) return 'The calculator is for adults. Enter your own numbers or choose No targets';
    if (d.age > 100) return 'Check your age';
    if (!d.activity) return 'Choose how active you are';
    if (!d.aim) return 'Choose your aim';
    if (!calcResult(d)) return 'Check your height and weight';
  }
  return null;
}
function saveDiet(d: DietDraft): Outcome {
  const base = answersNow(),
    r = d.targets === 'calc' ? calcResult(d) : null,
    t =
      d.targets === 'own'
        ? { kcal: d.kcal ?? 0, protein: d.protein ?? 0, carbs: 0, fat: 0, fibre: 0 }
        : r
          ? { kcal: r.kcal, protein: r.protein, carbs: r.carbs, fat: r.fat, fibre: r.fibre }
          : { kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0 };
  const o = setUpDiet({
    ...base,
    ...t,
    ...(d.diet ? { diet: d.diet } : {}),
    track: { ...base.track, food: d.food ?? 'meals', kcal: d.targets !== 'none' },
  });
  if (!o.ok) return o;
  // The allergies, as Meal preferences keeps them: suggestions never offer what has them.
  const { prefs, readOnly } = loadIdeaPrefs(cfg()),
    al = [...(d.allergens ?? [])];
  if (!readOnly && JSON.stringify(prefs.allergens) !== JSON.stringify(al)) {
    commit(saveIdeaPrefs(cfg(), { ...prefs, allergens: al }));
    freshIdeas();
  }
  return o;
}

/* ---------- Study ---------- */
export function studyProblem(d: StudyDraft): string | null {
  if (!d.name.trim()) return 'Enter what you are studying for';
  if (!d.target) return 'Choose a daily or weekly target';
  if (d.target === 'weekly' && !(d.hours && d.hours > 0)) return 'Enter your hours a week';
  if (d.target === 'daily') {
    if (!(d.mins && d.mins > 0)) return 'Enter your minutes a study day';
    if (!d.days.length) return 'Choose the days you study';
  }
  return null;
}
function saveStudy(d: StudyDraft): Outcome {
  const base = answersNow();
  return setUpStudy({
    ...base,
    planName: d.name,
    studyTarget: d.target ?? 'weekly',
    studyHours: d.hours ?? 0,
    dailyMins: d.mins ?? 0,
    studyDays: d.days,
    exam: d.exam,
    examName: d.exam ? d.examName : '',
    moreExams: [],
  });
}

/* ---------- Your week ---------- */
export function weekProblem(d: WeekDraft, gym: boolean): string | null {
  if (!d.wake) return 'Choose when you wake up';
  if (!d.bed) return 'Choose when you go to bed';
  if (d.works === null) return 'Choose whether you work set hours';
  if (d.works) {
    const w = cleanWork(d.work);
    if (!w || (w.mode === 'same' && !w.week.some(Boolean))) return 'Add your work hours';
    const p = workProblem(w);
    if (p) return p;
  }
  if (gym) {
    if (!d.gymDays.length) return 'Choose the days you could go to the gym';
    if (!d.gymTime) return 'Choose your gym times';
    if (!d.gymMins) return 'Choose how long a session is';
  }
  return null;
}
function saveWeek(d: WeekDraft): Outcome {
  return setUpPlanner({
    wake: d.wake,
    bed: d.bed,
    workDays: [],
    workStart: '',
    workEnd: '',
    gymDays: d.gymDays,
    gymWeekday: d.gymTime,
    gymWeekend: d.gymTime,
    gymMins: d.gymMins ?? 0,
    work: d.works ? d.work : fromBlocks({}),
  });
}

/* ---------- Next and Don't plan ---------- */
type AnyDraft = ExDraft | DietDraft | StudyDraft | WeekDraft;
/** What is missing from an area's answers, or null when Next can save them. */
export function problemOf(area: SetupArea, d: AnyDraft): string | null {
  if (area === 'exercise') return exProblem(d as ExDraft);
  if (area === 'diet') return dietProblem(d as DietDraft);
  if (area === 'study') return studyProblem(d as StudyDraft);
  return weekProblem(d as WeekDraft, areaOn('exercise'));
}
/** Next: saves an area's answers (all of it, or none if a part is refused) and moves on. Returns what is missing or
 *  why it couldn't be saved, or null. */
export function saveArea(area: SetupArea, d: AnyDraft): string | null {
  const bad = problemOf(area, d);
  if (bad) return bad;
  const back = snapshot(['cfg']),
    o =
      area === 'exercise'
        ? saveExercise(d as ExDraft)
        : area === 'diet'
          ? saveDiet(d as DietDraft)
          : area === 'study'
            ? saveStudy(d as StudyDraft)
            : saveWeek(d as WeekDraft);
  if (!o.ok) {
    back();
    return o.problem;
  }
  keepDraft(area, d as never);
  if (editing === area) editing = null;
  // The last area saved: the last look, before Today.
  settle();
  if (started && !inFlow()) last = true;
  emit();
  return null;
}
/** More than one area is left: one can be dropped (at least one stays). */
export const canDrop = (): boolean => flowAreas().length > 1;
/** "Don't plan {area}": the area is switched off (as in Settings, where it can come back) and the flow moves on. */
export function dropArea(area: SetupArea): void {
  if (!canDrop()) return;
  A.setArea(area, false);
  if (editing === area) editing = null;
  settle();
  emit();
}
