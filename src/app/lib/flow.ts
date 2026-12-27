// First run phase 1 (owner's decisions, 15 Dec 16:29; Fable's first-run review): straight after About you, one set-up
// flow through the areas chosen, in the order Exercise → Nutrition → Study → Your week, then a last look at the week.
// There is no Later. Every question starts unanswered (a draft held here, never written to the plan) and Next says
// what is missing; each area is saved on Next through the change Settings makes, and the flow carries on at the first
// area still to set up, so closing the app part-way resumes there. Only new plans go through it (areas still to set
// up, marked by the first run): an import, a plan already in use, or an area switched on later never does.
import { goalAct } from '../../shared/model/goalplan.ts';
import { kcalCheck, kcalCheckText, kcalStopText } from './kcalfloor.ts';
import { kcalRuleNow, noLossFor, noLossNow } from './noloss.ts';
import { moderateOn } from './foodprefs.ts';
import { fmtDist, kmFrom, unitsNow } from './units.ts';
import { type Allergen, ALLERGENS } from '../../shared/model/meals.ts';
import type { Diet } from '../../shared/model/prefs.ts';
import { cleanAnswers, type Answers } from '../../shared/model/trainer.ts';
import { cleanKit, type Equip, type HomeKit, type Length, OLD_HOME_KIT } from '../../shared/model/library.ts';
import {
  AIM_SPORTS,
  type AimSport,
  liftLevel,
  SPLIT_KEYS,
  splitForDays,
  SPLITS,
  type SplitKey,
  splitsForDays,
} from '../../shared/model/splits.ts';
import {
  type GymOffer,
  planKeyDays,
  lengthChoice,
  nothingFitsOffers,
  type Placed,
  moveFor,
  inSessionOrder,
  placeGym,
  placeInDays,
  shortWord,
  splitLegs,
  swapFor,
} from '../../shared/model/gymdays.ts';
import type { SetupArea } from '../../shared/model/types.ts';
import { cleanWork, fromBlocks, workProblem, type WorkHours } from '../../shared/model/work.ts';
import type { OwnDay } from '../../shared/model/ownsplit.ts';
import * as exCh from './changes/exercise.ts';
import * as A from './actions.ts';
import { areaOn, liftsNow as liftsOn, needsSetup, setupOf, timesMode } from './areas.ts';
import * as plan from './changes/plan.ts';
import { chooseSplit, exerciseOf } from '../../shared/model/exerciseplan.ts';
import {
  answersNow,
  setStepGoal as setUpSteps,
  setUpDiet,
  setUpExercise,
  setUpPlanner,
  setUpSubjects,
  usualTimes,
} from './changes/setup.ts';
import { commit } from './changes/dated.ts';
import { done, type Outcome } from './changes/outcome.ts';
import { cfg, snapshot } from './docs.ts';
import { emit } from './events.ts';
import { freshIdeas } from './ideas.ts';
import { IDEAS_READ_ONLY, loadIdeaPrefs, saveIdeaPrefs } from './mealweek.ts';
import {
  AIM,
  type Aim,
  DAY,
  type DayKind,
  keptOf,
  PACE,
  type Pace,
  pacesFor,
  hasWorkBlocks,
  plannerFrom,
  SESSIONS,
  type Sessions,
  sessionsOf,
  type Suggested,
  suggestTargets,
} from './setup.ts';
import { go, openSheet } from './ui.ts';
import { lsDel, lsGet, lsPut, SETUP_DRAFT, SETUP_QUICK } from './storage.ts';
import { ageFrom, ageNow } from './born.ts';
import { addD, DN, dayFull, fmtD, today as todayNow } from '../../shared/model/dates.ts';
import {
  type Activity,
  type CardioExtra,
  type CardioPlan,
  type CardioSession,
  clashes,
  cleanCardio,
  cleanExtra,
  cleanSession,
  cleanUsual,
  defaultCardio,
  daysOn,
  extraSessions,
  isHard,
  isSport,
  type LegsDay,
  MAX_EXTRA_SESSIONS,
  missingActs,
  runsLine,
  sessionName,
  type Sport,
  totalsBy,
  type Usual,
  weekPlan,
  runForOf,
  runLevelFor,
  setRunAnswer,
  toOwn,
  toSuggested,
  withRunAnswer,
} from '../../shared/model/cardio.ts';
import {
  RUN_ANSWERS,
  RUN_FOR,
  RUN_QUESTION,
  type RunAnswer,
  type RunFor,
  stageFor,
} from '../../shared/model/runwalk.ts';
import { daysFor, type WeighFreq, weighFreq } from './weighins.ts';
import { workNow } from './workplan.ts';
import { longestFor } from './exercise.ts';
import { durWords } from './durwords.ts';
import { previewText, totalsLines } from './cardiowords.ts';
import { buildSplit, OLDER } from '../../shared/model/splits.ts';
export { durOf, durWords } from './durwords.ts';
import { studyPlans } from './studyplans.ts';
import { areaGaps, ctxNow, pageGaps, pagesOf, registryOf } from './pages.ts';
import { MAX_PLANS, monthOf } from '../../shared/model/studyplans.ts';

/** The order the areas are set up in: the order of About you and the tabs, with Your week last, as it places what
 *  the areas before it chose. */
export const FLOW: readonly SetupArea[] = ['exercise', 'diet', 'study', 'planner'];
/** The areas chosen, in the flow's order. */
/** The areas this first run sets up, in order. Not Your week when "Days and times" (26 Dec) switched it on with its
 *  usual times: set-up never shows its page. */
export const flowAreas = (): SetupArea[] => FLOW.filter((a) => areaOn(a) && (a !== 'planner' || !setupOf().times));
/** A new plan still being set up by its first run: an area chosen and not set up yet. An area switched on later is
 *  set up with its card instead (`flow` is only set by a first run). */
export const inFlow = (): boolean => !!setupOf().flow && FLOW.some((a) => needsSetup(a));
/** Every area set up (or dropped): the flow is over, and the plan stops being a first run's. */
function settle(): void {
  if (setupOf().flow && !FLOW.some((a) => needsSetup(a))) {
    plan.endFlow();
    if (started) {
      last = true;
      // Habits (owner, 17 Dec): a short step before the last look, once. Not in the slim first run (23 Dec): habits
      // are added later, from Settings › Habits.
      habitsAsk = !quickMarked();
    }
    endQuick();
  }
}

/* ---------- the slim first run (owner, 23 Dec: "plan first, fine-tune later") ---------- */
// A new plan's first run shows a few combined pages (lib/pages.ts, `quick`); everything it doesn't ask comes from the
// rules the full pages use (quickFill, quickDiet). Your week stays as picked: off in a new plan, so Today is as it
// would have been for the same picks; it can be switched on in Settings. The full pages stay as Fine-tune: Your first week's
// Change links and the areas' Settings pages open them (openArea, fineTune). Only a first run started on this phone as
// the slim one shows it (the marker below): one part-way through the full first run carries on as it was.
/** "Workouts a week, at most" before it is changed. */
export const QUICK_MOST = 3;
const quickMarked = (): boolean => lsGet(SETUP_QUICK) === '1';
/** About you's Create my plan: the first run about to start is the slim one. */
export function startQuick(): void {
  lsPut(SETUP_QUICK, '1');
}
export function endQuick(): void {
  lsDel(SETUP_QUICK);
}
/** The slim first run is under way: its pages show in place of the full ones. */
export const quickNow = (): boolean => quickMarked() && inFlow();
/** The first area still to set up, or null. */
export const flowAt = (): SetupArea | null => FLOW.find((a) => needsSetup(a)) ?? null;

/* ---------- where the flow is ---------- */
// An area opened again from Back or from the last look, and whether the last look is showing. In memory only: after a
// reload the flow carries on at the first area still to set up, or Today once all are.
let editing: SetupArea | null = null,
  /** Fine-tune opened from an area's Settings page: Back on its first page, and saving, go back there. */
  fineFromSettings = false,
  last = false,
  started = false,
  habitsAsk = false;
/** What the flow shows now: an area, the last look, or nothing (Today). */
export function flowView(): SetupArea | 'habits' | 'last' | null {
  if (editing && areaOn(editing)) return editing;
  if (inFlow()) {
    started = true;
    return flowAt();
  }
  if (habitsAsk) return 'habits';
  return last ? 'last' : null;
}
/** The area before the one shown, for Back (never About you: the Friends profile is already saved). */
export function backFrom(area: SetupArea): SetupArea | null {
  const all = flowAreas(),
    i = all.indexOf(area),
    prev = i > 0 ? (all[i - 1] ?? null) : null;
  // Always the step before (owner, 18 Dec: "I can't go back once on the Study tab"): one saved opens with its answers,
  // after a reload too (savedDraft).
  return prev;
}
/** An area opened again: at a page (`at`, a key, or 'last' from the next area's Back), else its first page. */
export function openArea(area: SetupArea, at: string = FIRST): void {
  // Fine-tune after a slim first run: the full pages open from what was saved, not from the short pages' answers.
  if (!inFlow() && quickKept.has(area)) {
    delete drafts[area];
    delete snaps[area];
    quickKept.delete(area);
  }
  editing = area;
  pageAt[area] = at;
  emit();
}
/** Fine-tune from an area's Settings page (23 Dec): the area's full pages, from what is saved; Back on the first page
 *  and saving go back to Settings. */
export function fineTune(area: SetupArea): void {
  if (!areaOn(area) || needsSetup(area)) return;
  fineFromSettings = true;
  fineStart = null;
  replaceOk = false;
  openArea(area);
}
/** Settings › Exercise (Your week, D8: no Fine-tune for Exercise): each row opens Exercise's pages at its own page,
 *  from what is saved; Back on that page goes back to Settings, and Save (on any page) saves from there. */
export function editExercise(at: ExPage): void {
  if (!areaOn('exercise') || needsSetup('exercise')) return;
  delete drafts.exercise;
  delete snaps.exercise;
  quickKept.delete('exercise');
  fineFromSettings = true;
  fineStart = at;
  replaceOk = false;
  openArea('exercise', at);
}
/** The page a Settings row opened Exercise at: Back there goes back to Settings. */
let fineStart: string | null = null;
/** What Fine-tune says before it replaces workouts the person changed. */
export const REPLACE_TEXT = 'This replaces the changes you made to your workouts.';
/** "Replace" was chosen for this opening of Fine-tune. */
let replaceOk = false;
export function okReplace(): void {
  replaceOk = true;
}
/** The workouts differ from what their split builds for the answers it was built from (an exercise swapped, taken out,
 *  added or changed), or are the person's own split. */
export function workoutsEdited(t = todayNow()): boolean {
  const c = cfg(),
    sp = exerciseOf(c).plan?.split;
  if (!sp) return false;
  if (sp.id === 'own') return true;
  const r = chooseSplit(c, { ...sp }, t);
  if (!r.ok) return false;
  const items = (x: typeof c): unknown => x.order.map((k) => x.workouts[k]?.items ?? []);
  return JSON.stringify(items(r.cfg)) !== JSON.stringify(items(c));
}
/** Saving Fine-tune (from Settings) would rebuild the workouts over the person's changes: a gym answer changed and the
 *  workouts were changed, and Replace not chosen yet. */
export function wouldReplace(area: SetupArea, d: unknown): boolean {
  if (area !== 'exercise' || !fineFromSettings || editing !== area || replaceOk) return false;
  const snap = snaps.exercise as ExDraft | undefined,
    x = d as ExDraft;
  if (!snap || !x.gym || alike(gymPart(snap), gymPart(x))) return false;
  return workoutsEdited();
}
/** Fine-tune opened from Settings. */
export const fineFrom = (): 'settings' | null => (fineFromSettings ? 'settings' : null);
/** Back from Fine-tune's first page: Settings, nothing saved. */
export function closeFine(): void {
  if (editing) delete pageAt[editing];
  editing = null;
  fineFromSettings = false;
  fineStart = null;
  emit();
}
/* ---------- pages (onboarding redesign, 20 Dec): where in an area the flow is ---------- */
// In memory only, like `editing`: after a reload an area opens at its first page with a gap (else its last page).
const FIRST = 'first',
  LAST = 'last';
let pageAt: Partial<Record<SetupArea, string>> = {};
/** The page an area shows: the one it was left on while it still shows; if its branch went, the next page still
 *  shown; with none, the first page with a gap, else the last page. */
export function pageOf(area: SetupArea, d: unknown): string {
  const x = ctxNow(),
    ps = pagesOf(area, d, x),
    at = pageAt[area],
    first = ps[0]?.key ?? area;
  if (at === FIRST) return first;
  if (at === LAST) return ps.at(-1)?.key ?? first;
  if (at && ps.some((p) => p.key === at)) return at;
  if (at) {
    const all = registryOf(area),
      i = all.findIndex((p) => p.key === at),
      next = all.slice(i + 1).find((p) => ps.some((q) => q.key === p.key));
    if (i >= 0 && next) return next.key;
  }
  return (ps.find((p) => pageGaps(p, d, x).length) ?? ps.at(-1))?.key ?? first;
}
/** The page shown is held (no redraw), so an answer on it never moves the flow on by itself: without a pointer the
 *  page shown is worked out from the answers, and an answer would change it. */
export function pinPage(area: SetupArea, key: string): void {
  if (!pageAt[area]) pageAt[area] = key;
}
export function goPage(area: SetupArea, key: string): void {
  pageAt[area] = key;
  emit();
}
/** The first gap of the area, with its page opened if it is another one; null when there is none. */
function firstGap(area: SetupArea, d: unknown): Gap | null {
  const x = ctxNow();
  for (const p of pagesOf(area, d, x)) {
    const g = pageGaps(p, d, x)[0];
    if (g) {
      if (p.key !== pageOf(area, d)) goPage(area, p.key);
      return g;
    }
  }
  return null;
}
/** Saves the area (its first gap's page opened when something is missing): null when saved, else what to say. */
function saveFrom(area: SetupArea, d: unknown): Gap | null {
  const g = firstGap(area, d);
  if (g) return g;
  // Fine-tune from Settings would rebuild workouts the person changed: asked first (Cancel or Replace).
  if (wouldReplace(area, d)) return { q: 'replace', label: '', problem: REPLACE_TEXT };
  const e = saveArea(area, d as AnyDraft);
  if (e) return { q: '', label: '', problem: e };
  delete pageAt[area];
  return null;
}
/** Next on a page: what the page is missing (nothing moves), else the next page (before only optional pages, the area's
 *  first gap if any); the last page saves the area. */
export function nextFrom(area: SetupArea, d: unknown): Gap | null {
  const x = ctxNow(),
    ps = pagesOf(area, d, x),
    key = pageOf(area, d),
    i = Math.max(
      0,
      ps.findIndex((p) => p.key === key),
    ),
    p = ps[i],
    g = p ? pageGaps(p, d, x)[0] : undefined;
  if (g) return g;
  const rest = ps.slice(i + 1),
    nx = rest[0];
  if (nx) {
    // Only optional pages left (the stretch page): an earlier answer still missing opens its page and is named, as
    // saving the area would.
    const gap = rest.every((q) => q.optional) ? firstGap(area, d) : null;
    if (gap) return gap;
    goPage(area, nx.key);
    return null;
  }
  return saveFrom(area, d);
}
/** A one-question page's move on, about 180 ms after the tap (components/ui.tsx OptionList): Next from the page tapped
 *  on, or undefined (nothing done) when another page shows by then (Back was pressed). */
export function advanceFrom(area: SetupArea, at: string, d: unknown): Gap | null | undefined {
  return pageOf(area, d) === at ? nextFrom(area, d) : undefined;
}
/** An area opened from the last look (the flow is over): "Save and see your plan" saves it from any page. */
export const fromLast = (area: SetupArea): boolean => editing === area && !inFlow();
export const saveAndSee = (area: SetupArea, d: unknown): Gap | null => saveFrom(area, d);
/** Back from a page: the page before in the area; on its first page, the area before (at its last page); null when
 *  there is nothing before (About you is never gone back to: the profile is saved). */
export function backOf(
  area: SetupArea,
  d: unknown,
): { k: 'page'; key: string } | { k: 'area'; area: SetupArea } | { k: 'close' } | null {
  const ps = pagesOf(area, d),
    i = ps.findIndex((p) => p.key === pageOf(area, d));
  // Opened from a Settings row: Back on that row's page goes back to Settings.
  if (fineFromSettings && editing === area && fineStart && ps[i]?.key === fineStart) return { k: 'close' };
  const before = i > 0 ? ps[i - 1] : undefined;
  if (before) return { k: 'page', key: before.key };
  if (fineFromSettings && editing === area) return { k: 'close' };
  const prev = backFrom(area);
  return prev ? { k: 'area', area: prev } : null;
}
/** The last look's "Go to Today". */
export function finishFlow(): void {
  lsDel(SETUP_DRAFT);
  endQuick();
  editing = null;
  fineFromSettings = false;
  pageAt = {};
  last = false;
  started = false;
  go('today');
  emit();
}
/* ---------- C15: the last look ---------- */
/** The last look's Exercise line (C15): the gym split, then the cardio ("Push, pull, legs, 3 days · Cardio: 3
 *  sessions a week", "Cardio: your own week, 4 sessions"), and the day runs start when it's later. */
export function exerciseLine(t = todayNow()): string {
  const c = cfg(),
    s = c.settings,
    ex = exerciseOf(c).plan,
    id = ex?.split?.id,
    cardio = ex?.cardio,
    gym =
      s.lifts > 0
        ? id && id !== 'own'
          ? SPLITS[id].name
          : `${s.lifts} ${s.lifts === 1 ? 'workout' : 'workouts'} a week · Your own`
        : '';
  let cl = '';
  if (cardio) {
    const n = cardio.own
      ? cardio.fixed.length + (cardio.extra ?? []).reduce((k, x) => k + x.days.length, 0)
      : cardio.perWeek;
    cl = `Cardio: ${cardio.own ? 'your own week, ' : ''}${n} ${n === 1 ? 'session' : 'sessions'}${cardio.own ? '' : ' a week'}`;
    if (cardio.runStart && cardio.runStart > t) cl += `, runs from ${fmtD(cardio.runStart)}`;
  }
  return [gym, cl].filter(Boolean).join(' · ') || 'Nothing planned';
}
export { runsStartText } from './cardiowords.ts';
/** "Start both now" was picked on the last look (in memory, as the last look is). */
let bothNow = false;
/** C15 (Fable's M14): new to both lifting (level New) and running (New, or on the run/walk start), with runs planned
 *  and no start chosen yet: the last look asks whether running should start two weeks after lifting. */
export function newToBoth(): boolean {
  const c = cfg(),
    ex = exerciseOf(c).plan,
    cardio = ex?.cardio,
    lvl = c.trainer ? cleanAnswers(c.trainer).level : null,
    runs = !!cardio && (cardio.own ? cardio.fixed.some((x) => x.act === 'run') : cardio.acts.includes('run'));
  return (
    !bothNow &&
    c.settings.lifts > 0 &&
    lvl === 'new' &&
    runs &&
    cardio?.runLevel === 'new' &&
    !cardio.runStart &&
    !cardio.goal
  );
}
/** "Start running in two weeks": runs are left out of the week until then, and the six easy weeks count from then. */
export function startRunsLater(t = todayNow()): string | null {
  const cur = exerciseOf(cfg()).plan?.cardio;
  if (!cur) return null;
  const from = addD(t, 14),
    o = exCh.saveCardio({ ...structuredClone(cur), runStart: from, ...(cur.runFrom ? { runFrom: from } : {}) }, t);
  if (!o.ok) return o.problem;
  emit();
  return null;
}
/** "Start both now": nothing changes; the line goes. */
export function startBothNow(): void {
  bothNow = true;
  emit();
}
/** "Training for an event?": Today, then Train for something. */
export function trainForEvent(): void {
  finishFlow();
  openSheet({ k: 'goal' });
}
export function _resetFlowForTest(): void {
  bothNow = false;
  editing = null;
  fineFromSettings = false;
  last = false;
  started = false;
  habitsAsk = false;
  replaceOk = false;
  fineStart = null;
  quickKept = new Set();
  endQuick();
  drafts = {};
  snaps = {};
  pageAt = {};
}

/* ---------- habits, the step before the last look (owner, 17 Dec) ---------- */
/** The habits set-up offers, nothing picked: Steps only when Exercise isn't tracking steps already. */
/** The habits set-up offers (owner, 18 Dec): Stretch leaves set-up (the stretching research: nothing is required around
 *  training; it stays a habit to add later). Each comes with a suggestion the person can change. */
export const SETUP_HABITS = ['Steps', 'Water', 'Read', 'Meditate'] as const;
export type SetupHabit = (typeof SETUP_HABITS)[number];
/** A usual day's steps, as set-up asks it (owner, 18 Dec: a suggestion from the person, changeable). */
export const USUAL_STEPS = [
  { v: 3000, l: 'Under 4,000' },
  { v: 5000, l: '4,000–6,000' },
  { v: 7000, l: '6,000–8,000' },
  { v: 9000, l: 'Over 8,000' },
] as const;
/** The step goal suggested: a usual day plus 1,000, never above 10,000, or 8,000 at 60 and over (the exercise
 *  reference's agreed rule). */
export function stepSuggestion(usual: number, age: number | null): number {
  const cap = age != null && age >= 60 ? 8000 : 10000;
  return Math.min(cap, Math.round((usual + 1000) / 500) * 500);
}
/** Glasses of water suggested (owner, 18 Dec): the BDA's EFSA-based drinks, 1.6 litres for women (about 6 glasses)
 *  and 2.0 for men (8); never more than 8 (the habits reference). */
export const waterSuggestion = (sex: string | undefined): number => (sex === 'male' ? 8 : 6);
/** Minutes suggested for Read and Meditate: the middle size for reading, the small one for meditating. */
export const MINS_SUGGESTED: Partial<Record<SetupHabit, number>> = { Read: 10, Meditate: 5 };
/** A pick: the amount, filled with the suggestion (steps and glasses a day, or minutes), and for Steps the usual day
 *  it came from. No time of day (owner, 18 Dec). */
export interface HabitPick {
  name: SetupHabit;
  amount: number;
  usual?: number;
}
/** A new pick with its suggestion. */
export function habitPick(name: SetupHabit): HabitPick {
  const s = cfg().settings;
  if (name === 'Steps') return { name, amount: 0 };
  if (name === 'Water') return { name, amount: waterSuggestion(s.sex) };
  return { name, amount: MINS_SUGGESTED[name] ?? 10 };
}
export const habitsOffered = (): SetupHabit[] => {
  const s = cfg().settings;
  const stepsOn = s.show.steps !== false && s.steps > 0;
  return SETUP_HABITS.filter((h) => !(h === 'Steps' && stepsOn) && !cfg().habits.some((x) => x.label === h));
};
/** The habits picked: Steps as the step goal (the steps row), Water as a count, Read and Meditate as a tick with their
 *  minutes in words ("10 min"). Checked whole first, so a retry never adds twice. Then the last look. */
export function saveHabits(picks: HabitPick[]): string | null {
  const added = picks.filter((p) => p.name !== 'Steps');
  if (cfg().habits.length + added.length > plan.MAX_HABITS) return `You can have up to ${plan.MAX_HABITS} habits`;
  for (const p of picks) {
    if (p.name === 'Steps' && !(p.amount >= 500 && p.amount <= 30000)) return 'Steps: pick your usual day';
    if (p.name === 'Water' && !(p.amount >= 1 && p.amount <= 30)) return 'Water: set the glasses a day';
  }
  for (const p of picks) {
    // Already added (a retry after a later pick failed): not added twice.
    if (p.name !== 'Steps' && cfg().habits.some((h) => h.label === p.name)) continue;
    if (p.name === 'Steps') {
      const e = setStepGoal(p.amount);
      if (e) return `Steps: ${e}`;
      continue;
    }
    const o = plan.addHabit(
      p.name === 'Water'
        ? { label: p.name, sub: '', t: 'count', goal: p.amount }
        : {
            label: p.name,
            sub: durWords(p.amount),
            t: 'tick',
            goal: null,
            // Yoga batch B: Meditate offers its techniques from its menu.
            ...(p.name === 'Meditate' ? { routine: 'meditate' as const } : {}),
          },
    );
    if (!o.ok) return `${p.name}: ${o.problem}`;
  }
  habitsAsk = false;
  emit();
  return null;
}
/** Steps picked in set-up's Habits: the goal, and the steps row (null, or what is wrong). */
export function setStepGoal(n: number): string | null {
  const o = setUpSteps(n);
  return o.ok ? null : o.problem;
}
/** "Not now": no habits, on to the last look. */
export function skipHabits(): void {
  habitsAsk = false;
  emit();
}

/* ---------- drafts: the answers so far, kept on this phone until saved (owner, 19 Dec) ---------- */
/** Where you train (19 Dec: Gym or Home; "Both" trained exactly as Gym, so it went). */
export type Place = 'gym' | 'home';
export interface ExDraft {
  /** "What do you want to plan?" (owner, 18 Dec): Gym, Cardio or both, nothing picked until picked. */
  gym?: boolean;
  lifts: number | null;
  place: Place | null;
  level: Answers['level'] | null;
  /** What the person wants from lifting (16 Dec: asked in set-up, as Train asks it): it sets reps and weekly sets. */
  aim?: Answers['aim'] | null;
  /** "Which sport?" (21 Dec), asked on the aim's page under "Help with a sport": null until picked. */
  sport?: AimSport | null;
  /** The kit wanted at the gym (owner, 18 Dec 23:08). Asked with nothing picked (onboarding redesign, 20 Dec: no
   *  longer a mix until picked). */
  equip?: Equip | null;
  /** "What do you have at home?" (home-kit plan, 20 Dec): [] is Nothing; null until answered. Asked for Home only. */
  kit?: HomeKit[] | null;
  /** "Heaviest dumbbell (each), kg", optional, with Dumbbells ticked: only for the "outgrown" card. */
  dbMax?: number | null;
  split: SplitKey | 'own' | null;
  /** The slim Your week (review of 26 Dec): a split picked with Change on this visit. Never restored from the saved plan
   *  or a draft kept on this phone, so a split saved before is no pick (quickFill). */
  splitPick?: SplitKey | null;
  /** C5: the gym days the person picked on the chips under Your workouts, in session order (the session on each).
   *  Left out until they pick: the split's days (C6: placed round a fixed long or hard session) are shown. */
  gymDays?: number[] | null;
  /** C6: a layout offered when the split can't be placed (nothing fits), as picked: which offer, and the split and
   *  workouts a week it replaced, so the offers stay on screen and can be changed. */
  gymOffer?: { pick: string; was: SplitKey | 'own'; lifts: number } | null;
  /** When you usually go to the gym (onboarding redesign, 20 Dec): asked with the gym days when Your week is planned
   *  too, and carried to Your week's gym blocks. '' until picked. */
  gymTime?: string;
  /** Cardio, the other half of "What do you want to plan?": "yes" when picked; unpicked adds nothing. Steps moved to
   *  Habits (owner, 18 Dec). */
  cardio?: 'yes' | 'no' | null;
  /** Running batch 1 (owner, 18 Dec): your own week (a list of sessions) or a suggested one. Nothing until picked. */
  cardioWay?: 'own' | 'suggest' | null;
  /** Your own week's sessions, as the cardio plan keeps them. */
  cardioList?: CardioSession[];
  /** Running batch 2: the answer to "How long can you run without stopping?", asked once when running is added. */
  cardioRun?: RunAnswer | null;
  /** C9: the follow-up for "30 minutes or more" ("Running regularly for"). */
  cardioRunFor?: RunFor | null;
  cardioActs?: Activity[];
  cardioPer?: number | null;
  /** A usual session's minutes (18 Dec: asked in set-up, as Gym asks its length). */
  cardioMins?: number | null;
  /** C8: walks and Others (several days or every day at once), outside the sessions a week, in either way. */
  cardioExtra?: CardioExtra[];
  /** C10: "Days you can train" in Suggest a week (null: all seven on). */
  cardioDays?: number[] | null;
  /** C11: each activity's usual session, by time or distance, in place of one session length. */
  cardioUsual?: Usual;
  /** Cardio pages (onboarding redesign, 20 Dec): what is done besides runs, rides, swims and rows (never suggested:
   *  added as set sessions), in this order. */
  cardioMore?: MoreAct[];
  /** "Do you have sessions on set days?" Nothing until answered. */
  cardioSet?: 'yes' | 'no' | null;
  /** Yoga batch C (Q9): "Stretch at the end of sessions?" No (0), 5 or 10; null until answered, which is no step. */
  stretch?: 0 | 5 | 10 | null;
  /** The slim first run (23 Dec): "Days you could train", null until picked; Slancio picks the gym days from them
   *  and puts cardio on the rest (quickFill). */
  avail?: number[] | null;
  /** The slim first run: "Workouts a week, at most" (QUICK_MOST until changed). */
  most?: number | null;
  /** Your week (27 Dec, D7): "Each workout lasts about", in minutes; null until picked. */
  liftMins?: Length | null;
  /** Your week (D10): "A longer one on" Saturday (6) or Sunday (0), or None; null until picked. */
  cardioLong?: 0 | 6 | 'none' | null;
  /** The answers `gymDays` and `cardioDays` were swapped for on the preview (daysBasis): while they still match, the
   *  days swapped are kept; once something that places the days changes, the week is laid out again. */
  daysKey?: string | null;
}
/** Cardio that is added, never suggested: walks, classes and anything else. */
export type MoreAct = 'walk' | 'class' | 'other';
export const MORE_ACTS: readonly MoreAct[] = ['walk', 'class', 'other'];
/** A usual cardio session's lengths in set-up, in minutes. */
export const CARDIO_MINS = [20, 30, 45, 60] as const;
/** "Each workout lasts about" (Your week, D7), in minutes. */
export const LIFT_MINS: readonly Length[] = [30, 45, 60, 75];
export interface DietDraft {
  diet: Diet | null;
  /** null: not answered; []: None. */
  allergens: Allergen[] | null;
  food: 'meals' | 'mfp' | null;
  targets: 'calc' | 'own' | 'none' | null;
  /** Month and year of birth (17 Dec): from About you, or asked here for a plan made before it was asked. */
  born: string | null;
  /** The age, from `born`. */
  age: number | null;
  /** In cm and kg, whichever units were typed (owner, 16 Dec: ft/in and st/lb too). */
  height: number | null;
  weight: number | null;
  hUnit?: 'cm' | 'ft';
  wUnit?: 'kg' | 'st';
  /** The imperial boxes as typed (so a box never changes under the person while they type). */
  ft?: number | null;
  inch?: number | null;
  st?: number | null;
  lb?: number | null;
  /** Your day and your exercise sessions, asked apart (17 Dec), and a pace once the aim is chosen. */
  day: DayKind | null;
  sessions: Sessions | null;
  aim: Aim | null;
  pace?: Pace | null;
  /** "Keep your height and weight?" (owner, 20 Dec: Yes or No, nothing until answered). */
  keep?: boolean;
  kcal: number | null;
  /** The calories asked about under the lowest suggested and confirmed with "Use 1,300" (17 Dec): that number only. */
  kcalOk?: number;
  protein: number | null;
  /** Weigh-ins (16 Dec): how often, asked with nothing picked, and the day for once a week. */
  weigh?: Exclude<WeighFreq, 'custom'> | null;
  weighDays?: number[];
}
/** Study days as people pick them (owner, 18 Dec): every day, weekdays, weekends, or the days chosen. */
export type DayPreset = 'every' | 'weekdays' | 'weekends' | 'custom';
export const PRESET_DAYS: Record<Exclude<DayPreset, 'custom'>, number[]> = {
  every: [1, 2, 3, 4, 5, 6, 0],
  weekdays: [1, 2, 3, 4, 5],
  weekends: [6, 0],
};
/** The preset days are, if any. */
export function presetOf(days: readonly number[]): DayPreset {
  const k = [...days].sort().join();
  for (const [p, ds] of Object.entries(PRESET_DAYS)) if ([...ds].sort().join() === k) return p as DayPreset;
  return 'custom';
}
/** One subject (owner, 18 Dec: several in set-up, each with a day, week or month target and an optional exam). */
export interface SubjectDraft {
  /** The plan it is, once there is one. */
  id?: string;
  name: string;
  target: 'daily' | 'weekly' | 'monthly' | null;
  /** Minutes: on each study day, a week or a month. */
  mins: number;
  /** Daily: how the days were picked, and the days (0 Sunday). */
  preset: DayPreset | null;
  days: number[];
  exam: string;
}
export interface StudyDraft {
  subjects: SubjectDraft[];
  /** Plans this flow added and then took off again: they go when saved. */
  gone: string[];
  /** Days and times (26 Dec): the time each study day starts, "HH:MM" ('' or absent: none). */
  time?: string;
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
  aim: null,
  equip: null,
  kit: null,
  dbMax: null,
  split: null,
  gymTime: '',
  cardio: null,
  cardioWay: null,
  cardioList: [],
  cardioActs: [],
  cardioPer: null,
  cardioMins: null,
  cardioMore: [],
  cardioSet: null,
  stretch: null,
  liftMins: null,
  cardioLong: null,
});
/** Feet and inches, or stone and pounds, as cm and kg (null until something is typed). */
export function fromFeet(ft: number | null | undefined, inch: number | null | undefined): number | null {
  const v = (ft ?? 0) * 30.48 + (inch ?? 0) * 2.54;
  return v > 0 ? Math.round(v * 10) / 10 : null;
}
export function fromStone(st: number | null | undefined, lb: number | null | undefined): number | null {
  const v = ((st ?? 0) * 14 + (lb ?? 0)) * 0.45359237;
  return v > 0 ? Math.round(v * 10) / 10 : null;
}
export const dietDraft = (): DietDraft => ({
  diet: null,
  allergens: null,
  food: null,
  targets: null,
  born: cfg().settings.born ?? null,
  age: cfg().settings.born ? ageFrom(cfg().settings.born ?? '', todayNow()) : null,
  height: null,
  weight: null,
  day: null,
  // Started from the workouts and cardio a week Exercise's set-up gave (17 Dec); asked when unknown.
  sessions: planSessions()?.s ?? null,
  aim: null,
  kcal: null,
  protein: null,
});
export const subjectDraft = (): SubjectDraft => ({ name: '', target: null, mins: 0, preset: null, days: [], exam: '' });
export const studyDraft = (): StudyDraft => ({ subjects: [], gone: [] });
export const weekDraft = (): WeekDraft => ({
  wake: '',
  bed: '',
  works: null,
  work: fromBlocks({}),
  // C5: the split's days (Exercise is set up first), and its average session rounded up to 45, 60, 75 or 90.
  gymDays: splitGymDays(),
  gymTime: '',
  gymMins: liftsNow() ? lengthChoice(cfg().order.map((k) => cfg().workouts[k]?.mins ?? 0)) : null,
});
/** The gym split's days, in session order, while the person lifts (C5: Your week reads and edits the same days). */
function splitGymDays(): number[] {
  return liftsNow() ? [...(exerciseOf(cfg()).plan?.split?.weekdays ?? [])] : [];
}
/** The study time chosen (review S1: kept with the plan); a plan from before it was kept: the time set-up's study blocks
 *  start at on the week (the first, Monday first), or '' when they have none. */
export function studyTimeNow(): string {
  const at = setupOf().studyAt;
  if (at) return at;
  const sch = cfg().schedule;
  for (const day of [1, 2, 3, 4, 5, 6, 0]) {
    const b = (sch[day] ?? []).find((x) => x.kind === 'study' && x.by === 'setup' && !!x.s);
    if (b) return b.s;
  }
  return '';
}
/** The weekdays whose study has no time with Days and times (review S2): no room around the workouts before bed, so
 *  Your first week says so rather than making one up. Monday first. */
export function studyUnplaced(): number[] {
  if (!timesMode() || !areaOn('study') || !setupOf().studyAt) return [];
  const sch = cfg().schedule;
  return [1, 2, 3, 4, 5, 6, 0].filter((d) =>
    (sch[d] ?? []).some((b) => b.kind === 'study' && b.by === 'setup' && !!b.p && !b.s),
  );
}
/** Where Your first week's Times row changes the times (review nit, 26 Dec): Exercise (the gym time, or the set
 *  sessions' times) and Study when a subject has study days (a weekly target has no time). None: no Times row. */
export function timesTargets(): ('exercise' | 'study')[] {
  const areas = flowAreas();
  return [
    ...(areas.includes('exercise') ? ['exercise' as const] : []),
    ...(areas.includes('study') && studyPlans().some((p) => p.target === 'daily' && p.days.some((m) => m > 0))
      ? ['study' as const]
      : []),
  ];
}
/** The Times row on Your first week (owner, 26 Dec): the gym time, the study time and each set session's, as the week
 *  has them ("Gym 18:00 · study 19:30 · football Sat 10:00"), or '' when none is set. */
export function timesNow(): string {
  const gym = liftsNow() ? plannedGymTime() : '',
    study = areaOn('study') ? studyTimeNow() : '',
    fixed = areaOn('exercise') ? (exerciseOf(cfg()).plan?.cardio?.fixed ?? []).filter((x) => !!x.at && !x.any) : [];
  return [
    gym ? `Gym ${gym}` : '',
    study ? `study ${study}` : '',
    ...fixed.map((x) => `${sessionName(x).toLowerCase()} ${DN[x.day]} ${x.at}`),
  ]
    .filter(Boolean)
    .join(' · ');
}
/**
 * "Plan by" (owner, 26 Dec), from Your first week: Days and times switches Your week on, set up with its usual wake
 * and bed where the week has none and no work assumed (never asked here; changeable in Settings › Your week); Just the
 * days switches it off, as Settings does (its times are kept for when it is on again).
 */
export function setPlanBy(v: 'days' | 'times'): void {
  if (v === 'times') {
    if (!areaOn('planner') || needsSetup('planner') || !timesMode()) usualTimes();
  } else A.setPlanner(false);
  // Chosen here: only a chosen Just the days limits reminders to the end of the day (re-review 5).
  plan.setPlanChosen(v);
  emit();
}
/** The gym time Your week's answers keep before it is set up ('' when none). */
const keptGymTime = (): string => (drafts.planner ?? (storedDraft('planner') as WeekDraft | null))?.gymTime ?? '';
/** The time Your week's gym blocks start at (the first in the week, Monday first), or '' when it has none. */
export function plannedGymTime(): string {
  const sch = cfg().schedule;
  for (const day of [1, 2, 3, 4, 5, 6, 0]) {
    const b = (sch[day] ?? []).find((x) => x.kind === 'gym' && !!x.s);
    if (b) return b.s;
  }
  return '';
}
interface Drafts {
  exercise?: ExDraft;
  diet?: DietDraft;
  study?: StudyDraft;
  planner?: WeekDraft;
}
let drafts: Drafts = {};
/** Areas whose draft in memory is the slim first run's short pages' (dropped when Fine-tune opens them). */
let quickKept = new Set<SetupArea>();
/** An area opened from what is saved (Back, the last look, after a reload): its answers as they came back, so Next
 *  changes only what the person changed (review, 18 Dec: passing back through an area must change nothing). */
let snaps: Partial<Record<SetupArea, AnyDraft>> = {};
const alike = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
/** The parts of an Exercise draft that build the workouts. */
const gymPart = (d: ExDraft) => [
  d.gym === true,
  d.lifts,
  d.place,
  d.level,
  d.aim,
  d.aim === 'run' ? (d.sport ?? null) : null,
  d.equip ?? 'mix',
  d.place === 'home' ? (d.kit ?? null) : null,
  d.split,
  d.gym === true ? (d.liftMins ?? null) : null,
];
/** The parts of a Nutrition draft that set the targets. */
const targetPart = (d: DietDraft) => [d.targets, d.kcal, d.protein];
/**
 * An area already saved, as a draft (owner, 18 Dec: Back from any step, after a reload too, and the last look's rows,
 * open with the answers it was saved with rather than an empty form). What the plan can't say back exactly (the
 * calculator's working) comes back as the nearest answer that saves the same.
 */
function savedDraft(k: SetupArea): AnyDraft {
  const c = cfg(),
    s = c.settings,
    a = answersNow();
  if (k === 'exercise') {
    const ex = exerciseOf(c).plan,
      tr = c.trainer ? cleanAnswers(c.trainer) : null,
      cardio = ex?.cardio,
      gym = s.lifts > 0,
      // Your week: a suggested week is Cardio picked; your own week of set sessions is Cardio picked only with a class
      // in it (Classes ticked), else the set sessions alone (a match beside the lifting).
      sports = !!cardio && !cardio.own,
      classes = !!cardio?.fixed.some((x) => x.act === 'class'),
      used = [
        ...(ex?.split?.weekdays ?? []),
        ...(cardio?.days ?? []),
        ...(cardio?.fixed ?? []).filter((x) => !x.any).map((x) => x.day),
      ];
    const d: ExDraft = {
      ...exDraft(),
      ...(gym
        ? {
            gym: true,
            lifts: s.lifts,
            place: tr?.place ?? 'gym',
            level: tr?.level ?? 'some',
            aim: tr?.aim ?? 'general',
            // An answer from "Help my running" has no sport: Running.
            sport: tr?.aim === 'run' ? (tr.sport ?? 'run') : null,
            equip: tr?.equip ?? 'mix',
            // Home-kit plan: the kit the plan was built from.
            kit:
              (tr?.place ?? 'gym') === 'home'
                ? [...(tr?.kit ?? ex?.split?.kit ?? OLD_HOME_KIT)]
                : s.homeKit
                  ? [...s.homeKit]
                  : null,
            dbMax: s.homeDbMax ?? null,
            split: ex?.split?.id ?? null,
            // The split saved was the person's pick with Change: still theirs (re-review S3).
            ...(setupOf(c).splitPick && setupOf(c).splitPick === ex?.split?.id
              ? { splitPick: setupOf(c).splitPick as SplitKey }
              : {}),
            ...(ex?.split?.weekdays.length === s.lifts ? { gymDays: [...ex.split.weekdays] } : {}),
            // The gym time Your week's gym blocks have, or (Your week still to set up) its answers keep.
            gymTime: plannedGymTime() || (needsSetup('planner') ? keptGymTime() : ''),
            liftMins: ex?.split?.length ?? null,
          }
        : {}),
      // The days you could train as given (bug 9); a plan from before kept none: the days it uses.
      avail: s.trainDays ? [...s.trainDays] : [...new Set(used)].sort((a, b) => a - b),
      ...(cardio
        ? {
            ...(sports || classes ? { cardio: 'yes' as const } : {}),
            cardioWay: cardio.own ? ('own' as const) : ('suggest' as const),
            cardioList: structuredClone(cardio.fixed),
            ...(sports && cardio.days ? { cardioDays: [...cardio.days] } : {}),
            cardioRun: sports ? (cardio.runAns ?? null) : null,
            ...(sports && cardio.runAns === '30' && runForOf(cardio.runLevel)
              ? { cardioRunFor: runForOf(cardio.runLevel) }
              : {}),
            cardioActs: sports
              ? cardio.acts.filter((x): x is Activity => ['run', 'cycle', 'swim', 'row'].includes(x))
              : [],
            // Set sessions counted apart (D2).
            cardioPer: sports ? Math.max(1, cardio.perWeek - cardio.fixed.length) : null,
            cardioMins: sports && (CARDIO_MINS as readonly number[]).includes(cardio.easyMins) ? cardio.easyMins : null,
            cardioLong: sports
              ? cardio.noLong
                ? ('none' as const)
                : cardio.longDay === 0 || cardio.longDay === 6
                  ? cardio.longDay
                  : null
              : null,
            ...(cardio.extra?.length ? { cardioExtra: structuredClone(cardio.extra) } : {}),
            cardioMore: classes ? (['class'] as MoreAct[]) : [],
            cardioSet: cardio.fixed.length || cardio.extra?.length ? ('yes' as const) : ('no' as const),
          }
        : {}),
      // Yoga batch C: the stretch step's size as saved (Settings › Exercise has it too).
      stretch: s.stretchEnd ?? null,
    };
    // The days as saved are the person's: kept while nothing that places them changes.
    return { ...d, daysKey: daysBasis(d) };
  }
  if (k === 'diet') {
    const f = weighFreq(s.weighDays, s.track.weight);
    return {
      ...dietDraft(),
      diet: a.diet ?? 'any',
      allergens: [...loadIdeaPrefs(c).prefs.allergens],
      food: s.track.food === 'mfp' ? 'mfp' : s.track.food === 'meals' ? 'meals' : null,
      targets: s.kcal > 0 || s.protein > 0 ? 'own' : 'none',
      kcal: s.kcal || null,
      protein: s.protein || null,
      weigh: f === 'custom' ? 'weekly' : f,
      weighDays: [...s.weighDays],
      // The calculator's answers kept with the targets, and what it was worked out from (so the slim run's Your
      // targets, opened again after a reload, keeps them).
      ...(s.calc
        ? {
            keep: true,
            height: s.calc.height,
            weight: s.calc.weight,
            day: s.calc.day,
            sessions: s.calc.sessions,
            aim: s.calc.aim,
            ...(s.calc.pace ? { pace: s.calc.pace } : {}),
          }
        : {}),
    };
  }
  if (k === 'study')
    return {
      subjects: studyPlans().map((p) => {
        const month = monthOf(p, s.studyMonth),
          daily = p.target === 'daily',
          days = [0, 1, 2, 3, 4, 5, 6].filter((d) => (p.days[d] ?? 0) > 0),
          exam = p.exams.find((e) => e.date >= todayNow());
        return {
          id: p.id,
          name: p.name,
          target: month ? 'monthly' : daily ? 'daily' : 'weekly',
          mins: month ?? (daily ? Math.max(0, ...p.days) : p.week),
          preset: daily ? presetOf(days) : null,
          days: daily ? days : [],
          exam: exam?.date ?? '',
        };
      }),
      gone: [],
      // The time set-up's study blocks start at (Days and times), when they have one.
      ...(studyTimeNow() ? { time: studyTimeNow() } : {}),
    };
  // The times as the week has them (answersNow gives a new plan's starting ones, so reopening Your week showed 07:00
  // and 22:30 rather than the person's own, and Next then wrote them over the week).
  const work = workNow(c),
    pf = plannerFrom(c.schedule);
  return {
    ...weekDraft(),
    wake: pf.wake,
    bed: pf.bed,
    works: (cleanWork(work)?.week ?? []).some(Boolean) || work.mode !== 'same',
    work,
    gymDays: splitGymDays().length ? splitGymDays() : [...pf.gymDays],
    gymTime: plannedGymTime(),
    gymMins: plannedGymTime() ? pf.gymMins : null,
  };
}
const blankDraft = (k: SetupArea): AnyDraft =>
  k === 'exercise' ? exDraft() : k === 'diet' ? dietDraft() : k === 'study' ? studyDraft() : weekDraft();
/** How long answers are kept on this phone (review of C2): a week. The Nutrition step holds the month and year of
 *  birth, height, weight and allergies, so older answers are taken away rather than kept. */
export const DRAFT_DAYS = 7;
/** The drafts kept on this phone, by area: {} when there are none, the value is damaged or from another version, or
 *  it was last written more than a week ago (then it is taken away). */
function storedDrafts(): Drafts {
  try {
    const o = JSON.parse(lsGet(SETUP_DRAFT) ?? 'null') as unknown;
    if (!o || typeof o !== 'object' || Array.isArray(o) || (o as { v?: unknown }).v !== 1) return {};
    const { v: _v, at, ...rest } = o as Record<string, unknown>;
    const now = Date.now();
    if (typeof at !== 'number' || !Number.isFinite(at) || at > now + 864e5 || now - at > DRAFT_DAYS * 864e5) {
      lsDel(SETUP_DRAFT);
      return {};
    }
    return Object.fromEntries(Object.entries(rest).filter(([k]) => (FLOW as readonly string[]).includes(k))) as Drafts;
  } catch {
    return {};
  }
}
/** One of a set of values, else null (unanswered). */
const oneOf = <T>(v: unknown, xs: readonly T[]): T | null => (xs.includes(v as T) ? (v as T) : null);
const whole = (v: unknown, lo: number, hi: number): number | null =>
  typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi ? v : null;
const positive = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);
const weekdaysOf = (v: unknown): number[] | null =>
  Array.isArray(v) ? [...new Set(v.filter((d): d is number => whole(d, 0, 6) != null))] : null;
const hhmm = (v: unknown): string => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : '');
/**
 * A kept draft's answers made safe (review of C2), as the trainer's answers are (cleanAnswers): each answer one the step
 * offers, else unanswered. Shapes were checked already (storedDraft); this checks the values.
 */
function cleanDraft(k: SetupArea, o: Record<string, unknown>): AnyDraft {
  if (k === 'exercise') {
    const split = oneOf(o.split, [...SPLIT_KEYS, 'own'] as const),
      offer = o.gymOffer as Record<string, unknown> | null | undefined,
      acts = Array.isArray(o.cardioActs)
        ? o.cardioActs.filter((a): a is Activity => (['run', 'cycle', 'swim', 'row'] as unknown[]).includes(a))
        : [];
    return {
      ...exDraft(),
      ...(typeof o.gym === 'boolean' ? { gym: o.gym } : {}),
      lifts: whole(o.lifts, 1, 6),
      place: oneOf(o.place, ['gym', 'home'] as const),
      level: oneOf(o.level, ['new', 'back', 'some', 'experienced'] as const),
      aim: oneOf(o.aim, ['strength', 'muscle', 'general', 'run'] as const),
      ...(o.sport === undefined ? {} : { sport: oneOf(o.sport, AIM_SPORTS) }),
      equip: oneOf(o.equip, ['mix', 'free', 'machine'] as const),
      kit: cleanKit(o.kit) ?? null,
      dbMax: typeof o.dbMax === 'number' && o.dbMax >= 1 && o.dbMax <= 100 ? Math.round(o.dbMax * 2) / 2 : null,
      split,
      // A split picked with Change on the slim Your week, kept with the step's answers (re-review S3).
      ...(oneOf(o.splitPick, SPLIT_KEYS) ? { splitPick: oneOf(o.splitPick, SPLIT_KEYS) } : {}),
      gymTime: hhmm(o.gymTime),
      ...(o.gymDays == null ? {} : { gymDays: weekdaysOf(o.gymDays) }),
      ...(o.gymOffer == null
        ? {}
        : {
            gymOffer:
              offer && typeof offer === 'object' && oneOf(offer.pick, ['ppl3', 'fb3', 'fb2'] as const)
                ? {
                    pick: offer.pick as string,
                    was: oneOf(offer.was, [...SPLIT_KEYS, 'own'] as const) ?? 'fb3',
                    lifts: whole(offer.lifts, 1, 6) ?? 3,
                  }
                : null,
          }),
      cardio: oneOf(o.cardio, ['yes', 'no'] as const),
      cardioWay: oneOf(o.cardioWay, ['own', 'suggest'] as const),
      cardioList: Array.isArray(o.cardioList)
        ? o.cardioList
            .map(cleanSession)
            .filter((x): x is CardioSession => !!x)
            .slice(0, 7)
        : [],
      ...(o.cardioRun === undefined
        ? {}
        : {
            cardioRun: oneOf(
              o.cardioRun,
              RUN_ANSWERS.map((r) => r.v),
            ),
          }),
      ...(o.cardioRunFor === undefined
        ? {}
        : {
            cardioRunFor: oneOf(
              o.cardioRunFor,
              RUN_FOR.map((r) => r.v),
            ),
          }),
      cardioActs: [...new Set(acts)],
      cardioPer: whole(o.cardioPer, 1, 7),
      ...(o.cardioDays == null ? {} : { cardioDays: weekdaysOf(o.cardioDays) }),
      ...(o.cardioUsual == null ? {} : { cardioUsual: cleanUsual(o.cardioUsual) ?? {} }),
      cardioMins: oneOf(o.cardioMins, CARDIO_MINS),
      // Walk, which left set-up's choices (23 Dec), only while a walk is added.
      cardioMore: Array.isArray(o.cardioMore)
        ? MORE_ACTS.filter(
            (m) =>
              (o.cardioMore as unknown[]).includes(m) &&
              (m !== 'walk' ||
                (Array.isArray(o.cardioExtra) && o.cardioExtra.some((x) => (x as { act?: unknown })?.act === 'walk'))),
          )
        : [],
      cardioSet: oneOf(o.cardioSet, ['yes', 'no'] as const),
      stretch: oneOf(o.stretch, [0, 5, 10] as const),
      ...(o.avail == null ? {} : { avail: weekdaysOf(o.avail) }),
      liftMins: oneOf(o.liftMins, LIFT_MINS),
      cardioLong: oneOf(o.cardioLong, [0, 6, 'none'] as const),
      ...(typeof o.daysKey === 'string' && o.daysKey.length <= 400 ? { daysKey: o.daysKey } : {}),
      ...(Array.isArray(o.cardioExtra)
        ? {
            cardioExtra: o.cardioExtra
              .map(cleanExtra)
              .filter((x): x is CardioExtra => !!x)
              .slice(0, MAX_EXTRA_SESSIONS),
          }
        : {}),
    };
  }
  if (k === 'diet') {
    const al = Array.isArray(o.allergens) ? o.allergens.filter((a): a is Allergen => ALLERGENS.includes(a)) : null;
    return {
      ...dietDraft(),
      diet: oneOf(o.diet, ['any', 'pescatarian', 'vegetarian', 'vegan'] as const),
      allergens: al,
      food: oneOf(o.food, ['meals', 'mfp'] as const),
      targets: oneOf(o.targets, ['calc', 'own', 'none'] as const),
      born: typeof o.born === 'string' && /^\d{4}-\d{2}$/.test(o.born) ? o.born : null,
      age: whole(o.age, 1, 120),
      height: positive(o.height),
      weight: positive(o.weight),
      ...(oneOf(o.hUnit, ['cm', 'ft'] as const) ? { hUnit: o.hUnit as 'cm' | 'ft' } : {}),
      ...(oneOf(o.wUnit, ['kg', 'st'] as const) ? { wUnit: o.wUnit as 'kg' | 'st' } : {}),
      ...(o.ft === undefined ? {} : { ft: positive(o.ft) }),
      ...(o.inch === undefined
        ? {}
        : { inch: typeof o.inch === 'number' && o.inch >= 0 && o.inch < 12 ? o.inch : null }),
      ...(o.st === undefined ? {} : { st: positive(o.st) }),
      ...(o.lb === undefined ? {} : { lb: typeof o.lb === 'number' && o.lb >= 0 && o.lb < 14 ? o.lb : null }),
      day: oneOf(o.day, Object.keys(DAY) as DayKind[]),
      sessions: oneOf(
        o.sessions,
        SESSIONS.map((x) => x.v),
      ),
      aim: oneOf(o.aim, Object.keys(AIM) as Aim[]),
      ...(o.pace === undefined ? {} : { pace: oneOf(o.pace, Object.keys(PACE) as Pace[]) }),
      ...(typeof o.keep === 'boolean' ? { keep: o.keep } : {}),
      kcal: positive(o.kcal),
      ...(typeof o.kcalOk === 'number' && o.kcalOk > 0 ? { kcalOk: o.kcalOk } : {}),
      protein: positive(o.protein),
      ...(o.weigh === undefined ? {} : { weigh: oneOf(o.weigh, ['daily', 'weekly', 'never'] as const) }),
      ...(o.weighDays === undefined ? {} : { weighDays: weekdaysOf(o.weighDays) ?? [] }),
    };
  }
  if (k === 'study') {
    const subs = Array.isArray(o.subjects) ? o.subjects : [];
    return {
      subjects: subs
        .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x))
        .slice(0, MAX_PLANS)
        .map((x) => ({
          ...(typeof x.id === 'string' ? { id: x.id } : {}),
          name: typeof x.name === 'string' ? x.name.slice(0, 80) : '',
          target: oneOf(x.target, ['daily', 'weekly', 'monthly'] as const),
          mins: typeof x.mins === 'number' && Number.isFinite(x.mins) && x.mins >= 0 ? x.mins : 0,
          preset: oneOf(x.preset, ['every', 'weekdays', 'weekends', 'custom'] as const),
          days: weekdaysOf(x.days) ?? [],
          exam: typeof x.exam === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x.exam) ? x.exam : '',
        })),
      gone: Array.isArray(o.gone) ? o.gone.filter((x): x is string => typeof x === 'string') : [],
      ...(typeof o.time === 'string' && hhmm(o.time) ? { time: hhmm(o.time) } : {}),
    };
  }
  return {
    ...weekDraft(),
    wake: hhmm(o.wake),
    bed: hhmm(o.bed),
    works: typeof o.works === 'boolean' ? o.works : null,
    work: cleanWork(o.work) ?? fromBlocks({}),
    // Review of C5–C7: while lifting, the split's days as they are now, so a stale kept draft can't change them.
    gymDays: liftsNow() && splitGymDays().length ? splitGymDays() : (weekdaysOf(o.gymDays) ?? []),
    gymTime: hhmm(o.gymTime),
    gymMins: whole(o.gymMins, 1, 240),
  };
}
const kind = (x: unknown): string => (Array.isArray(x) ? 'array' : x === null ? 'null' : typeof x);
/** A kept draft read back, if it has every answer a blank one has, each of the same kind (an empty answer is fine). */
function storedDraft(k: SetupArea): AnyDraft | null {
  const d = (storedDrafts() as Record<string, unknown>)[k],
    blank = blankDraft(k) as unknown as Record<string, unknown>;
  if (!d || kind(d) !== 'object') return null;
  const o = d as Record<string, unknown>;
  for (const [key, b] of Object.entries(blank)) {
    if (!(key in o)) return null;
    const v = o[key];
    if (v === null) continue;
    // An answer unanswered in a blank step may be a list once answered (allergies); cleanDraft checks the values.
    if (b === null ? !['string', 'number', 'boolean', 'array'].includes(kind(v)) : kind(v) !== kind(b)) return null;
  }
  return cleanDraft(k, o);
}
/** Writes the phone's drafts, or takes the key away when none is left. */
function storeDrafts(all: Drafts): void {
  if (!Object.keys(all).length) lsDel(SETUP_DRAFT);
  else lsPut(SETUP_DRAFT, JSON.stringify({ v: 1, at: Date.now(), ...all }));
}
/** An area saved or dropped: its kept draft goes. */
function dropStored(k: SetupArea): void {
  const all = storedDrafts() as Record<string, unknown>;
  if (!(k in all)) return;
  delete all[k];
  storeDrafts(all as Drafts);
}
export const draftOf = <K extends SetupArea>(k: K): NonNullable<Drafts[K]> =>
  // A draft kept from a save is never the start of setting the area up again (switched off and on, Your week D9).
  ((needsSetup(k) && quickKept.has(k) ? undefined : drafts[k]) ??
    (!needsSetup(k)
      ? (snaps[k] = savedDraft(k))
      : // Closed part-way through the step: the answers kept on this phone, else a blank step.
        (storedDraft(k) ?? blankDraft(k)))) as NonNullable<Drafts[K]>;
export function keepDraft<K extends SetupArea>(k: K, d: NonNullable<Drafts[K]>): void {
  drafts = { ...drafts, [k]: d };
  quickKept.delete(k);
  // Only an area still to set up: one already saved opens with what was saved.
  if (needsSetup(k)) storeDrafts({ ...storedDrafts(), [k]: d });
}

/* ---------- Exercise ---------- */
/** The trainer's answers for the step so far (the split cards are built from them). */
export const trainerOf = (d: ExDraft): Answers =>
  cleanAnswers({
    ...(cfg().trainer ?? {}),
    days: d.lifts ?? 3,
    level: d.level ?? 'some',
    ...(d.aim ? { aim: d.aim } : {}),
    sport: d.aim === 'run' && d.sport ? d.sport : undefined,
    ...(d.equip && d.equip !== 'mix' ? { equip: d.equip } : { equip: undefined }),
    place: d.place === 'home' ? 'home' : 'gym',
    kit: d.place === 'home' && d.kit ? d.kit : undefined,
  });
/** The split suggested for the answers so far (null until workouts, place and experience are answered, or for one
 *  workout a week, which has no ready-made split). */
export function suggested(d: ExDraft): SplitKey | null {
  return splitChoices(d)[0] ?? null;
}
/** Every ready-made split for the workouts asked for, the suggestion first (owner, 16 Dec: at 3 a week he wanted Push,
 *  pull, legs as well as Full body 3); none a new lifter shouldn't start with, besides the suggestion itself. */
export function splitChoices(d: ExDraft): SplitKey[] {
  if (!d.lifts || !d.place || !d.level || d.lifts < 1 || d.lifts > 6) return [];
  const all = splitsForDays(d.lifts, liftLevel(d.level, ageNow()));
  return all.filter((k, i) => i === 0 || !(d.level === 'new' && SPLITS[k].notNew));
}
/** Runs, rides, swims or rows picked: something Slancio can suggest. */
export const suggestable = (d: ExDraft): boolean => (d.cardioActs ?? []).some(isSport);
/** The answers as they plan (onboarding redesign, 20 Dec): with nothing to suggest (a walk, a class or something else
 *  alone), your own week, so "Suggest the rest?" isn't asked. */
export function exNow(d: ExDraft): ExDraft {
  return d.cardio === 'yes' && !suggestable(d) && d.cardioWay !== 'own' ? { ...d, cardioWay: 'own' } : d;
}
/** The sessions added (set-day sessions, and walks and anything else). */
export const sessionsIn = (d: ExDraft): number => (d.cardioList?.length ?? 0) + (d.cardioExtra?.length ?? 0);
/** What an area's answers are missing, in the order Next names them (20 Dec, the page system): the control it is
 *  about (`q`, its data-q), the question's name ("2 left: Experience, Aim") and what Next says. */
export interface Gap {
  q: string;
  label: string;
  problem: string;
}
const gapList = (): { g: Gap[]; add: (q: string, label: string, problem: string) => void } => {
  const g: Gap[] = [];
  return { g, add: (q, label, problem) => g.push({ q, label, problem }) };
};
/** "What do you want to plan?": Gym, Cardio or both. */
export function exWhatGaps(d: ExDraft): Gap[] {
  return !d.gym && d.cardio !== 'yes'
    ? [{ q: 'ex-what', label: 'What do you want to plan?', problem: 'Choose Gym, Cardio or both' }]
    : [];
}
/** The gym's pages (onboarding redesign, 20 Dec), each one question in the order they are asked: where, the gym's
 *  equipment (nothing picked), experience, aim, workouts a week, the split, then the days (and the time, when Your
 *  week is planned too). */
export type GymPage =
  'gym-where' | 'gym-equip' | 'gym-kit' | 'gym-level' | 'gym-aim' | 'gym-lifts' | 'gym-split' | 'gym-days';
export function gymGaps(page: GymPage, d: ExDraft, planner = areaOn('planner') && timesMode()): Gap[] {
  const { g, add } = gapList();
  if (page === 'gym-where' && !d.place) add('place', 'Where', 'Choose where you train');
  if (page === 'gym-equip' && !d.equip) add('equip', 'Equipment', 'Choose what your gym has');
  if (page === 'gym-kit' && d.kit == null) add('kit', 'What you have at home', 'Choose what you have at home');
  if (page === 'gym-level' && !d.level) add('level', 'Experience', 'Choose your experience');
  if (page === 'gym-aim' && !d.aim) add('aim', 'Aim', 'Choose what you want from training');
  if (page === 'gym-aim' && d.aim === 'run' && !d.sport) add('sport', 'Which sport?', 'Choose your sport');
  if (page === 'gym-lifts' && !d.lifts) add('lifts', 'Workouts a week', 'Choose how many workouts a week');
  const splitOk = !!d.split && (d.split === 'own' || splitChoices(d).includes(d.split));
  if (page === 'gym-split' && !splitOk) add('split', 'Your workouts', 'Choose a split or build your own');
  if (page === 'gym-days' && splitOk) {
    if (d.lifts && d.gymDays && d.gymDays.length !== d.lifts)
      add('gym-days', 'Gym days', `Pick ${d.lifts} gym ${d.lifts === 1 ? 'day' : 'days'}`);
    if (planner && !d.gymTime) add('gym-time', 'What time do you usually go?', 'Choose your gym time');
  }
  return g;
}
/** Cardio's pages (onboarding redesign, 20 Dec; Fable's review section 5): what you do, the running question, sessions on
 *  set days, whether Slancio suggests the rest, the days and how many, then the week. */
export type CardioPage = 'cardio-acts' | 'cardio-run' | 'cardio-set' | 'cardio-way' | 'cardio-days' | 'cardio-week';
const ADD_YOUR: Record<MoreAct, string> = {
  walk: 'Add your walk',
  class: 'Add your class',
  other: 'Add your session for something else',
};
const hasMore = (d: ExDraft, m: MoreAct): boolean =>
  m === 'class' ? !!d.cardioList?.some((x) => x.act === 'class') : !!d.cardioExtra?.some((x) => x.act === m);
export function cardioGaps(page: CardioPage, d0: ExDraft): Gap[] {
  const d = exNow(d0),
    { g, add } = gapList(),
    acts = d.cardioActs ?? [],
    more = d.cardioMore ?? [];
  if (page === 'cardio-acts') {
    // Sessions added already say what is done.
    if (!acts.length && !more.length && !sessionsIn(d))
      add('cardio-acts', 'What cardio', 'Choose at least one kind of cardio');
  }
  if (page === 'cardio-run') {
    if (!d.cardioRun)
      add('cardio-run', 'How long can you run without stopping?', 'Choose how long you can run without stopping');
    else if (d.cardioRun === '30' && !d.cardioRunFor)
      add('cardio-run-for', 'Running regularly for', 'Choose how long you’ve been running regularly');
  }
  if (page === 'cardio-set') {
    const n = sessionsIn(d);
    if (!n && !more.length && !d.cardioSet)
      add('cardio-set', 'Sessions on set days', 'Choose whether you have sessions on set days');
    else if (!n && !more.length && d.cardioSet === 'yes')
      add('cardio-list', 'Your set sessions', 'Add a cardio session');
    // Walk left set-up's choices (23 Dec): one picked before, with no walk added, never holds Next up.
    for (const m of more) if (m !== 'walk' && !hasMore(d, m)) add('cardio-list', 'Your set sessions', ADD_YOUR[m]);
  }
  if (page === 'cardio-way') {
    if (!d.cardioWay) add('cardio-way', 'Suggest the rest', 'Choose how to plan your cardio');
    else if (d.cardioWay === 'own' && !sessionsIn(d))
      add('cardio-list', 'Your sessions', 'Add a session, or let Slancio suggest');
  }
  if (page === 'cardio-days') {
    if (!d.cardioPer) add('cardio-per', 'Sessions a week', 'Choose cardio sessions a week');
    // C11: each activity's usual session, in place of one session length.
    // Review of C8–C11: on the run/walk start the stage says how long a run is, so none is asked.
    const ladder = !!d.cardioRun && stageFor(d.cardioRun) != null;
    for (const a of acts.filter(isSport))
      if (!(a === 'run' && ladder) && !d.cardioUsual?.[a])
        add(`usual-${a}`, usualLabel(a), `Choose how long a ${NOUN[a][0]} usually is`);
  }
  return g;
}
/** What the Exercise step is missing first: its pages' gaps in page order (lib/pages.ts). */
export const exProblem = (d: ExDraft): string | null => areaGaps('exercise', d)[0]?.problem ?? null;
/** The ready-made split "I'll build my own" starts from (owner, 15 Dec: start from the suggestion): the suggested one
 *  (Full body 1 for one workout a week, 16 Dec). */
const ownBase = (d: ExDraft): SplitKey => suggested(d) ?? 'fb3';
/** The split's usual days for the answers so far (C5), in session order: a ready-made split's, or for "I'll build my
 *  own" the usual ones for that many days (as chooseSplit gives "Your own"). [] until a split is picked. */
export function usualGymDays(d: ExDraft): number[] {
  if (!d.gym || !d.lifts || !d.split) return [];
  const k = d.split === 'own' ? splitForDays(d.lifts) : d.split;
  return [...(SPLITS[k]?.weekdays ?? [])].slice(0, d.lifts);
}
/** The fixed key days set-up knows of (C6): your own week's set-day long and hard sessions that load the legs, and
 *  a hard Other's days (C8). */
const draftKeys = (d: ExDraft) =>
  d.cardio !== 'yes'
    ? []
    : // Race plans 6a, B1: one set of key days, the active goal plan's key runs included (re-running set-up keeps it).
      planKeyDays({
        // The set sessions count before "Suggest the rest?" is answered (they are fixed either way).
        fixed: d.cardioWay === 'suggest' ? suggestFixed(d) : (d.cardioList ?? []),
        extra: d.cardioExtra ?? [],
        ...(goalNow() ? { goal: goalNow() } : {}),
      });
/** The goal plan in place ("Train for something"), if any. */
const goalNow = () => exerciseOf(cfg()).plan?.cardio?.goal;
/** Which of a split's days are legs days, built as it would be for these answers. */
function draftLegs(d: ExDraft, k: SplitKey, n: number, own = false): boolean[] {
  const tr = trainerOf(d);
  return splitLegs(
    k,
    {
      aim: tr.aim,
      ...(tr.sport ? { sport: tr.sport } : {}),
      level: liftLevel(tr.level, ageNow()),
      place: tr.place,
      ...(tr.equip ? { equip: tr.equip } : {}),
    },
    n,
    own,
  );
}
/** C6: the gym days placed round your own week's fixed long and hard sessions, worked out on every look (so it follows
 *  a session added below), with the layouts offered when nothing fits. Days the person picked are only turned round.
 *  Null until a split is picked. */
export function gymPlacement(d: ExDraft): (Placed & { offers: GymOffer[]; offerNote: string | null }) | null {
  if (!d.gym || !d.lifts || !d.split) return null;
  const days = d.gymDays ?? usualGymDays(d),
    keys = draftKeys(d),
    // Owner, 19 Dec: "No hard session the day before legs" (on unless the saved plan turned it off) wins.
    afterHard = exerciseOf(cfg()).plan?.cardio?.noHardBeforeLegs ?? true,
    k = d.split === 'own' ? ownBase(d) : d.split,
    p: Placed =
      days.length === d.lifts
        ? placeGym(draftLegs(d, k, days.length, d.split === 'own'), days, keys, !!d.gymDays, afterHard)
        : { days, fits: true, changed: 'none', soft: [], reason: null, note: null };
  // Offered only for three days the app laid out (never over days the person chose), or once one was picked.
  const was = d.gymOffer?.was,
    wasKey = was === 'own' ? ownBase(d) : was,
    offerNote = wasKey
      ? placeGym(draftLegs(d, wasKey, SPLITS[wasKey].days), [...SPLITS[wasKey].weekdays], keys, false, afterHard).note
      : p.note,
    offers =
      (!p.fits && !d.gymDays && d.lifts === 3) || d.gymOffer
        ? nothingFitsOffers(keys, (x, n) => draftLegs(d, x, n), afterHard)
        : [];
  return { ...p, offers, offerNote };
}
/** The gym days as they stand (C5, C6): placed round the fixed sessions, from the ones picked or the usual ones. */
export const gymDaysOf = (d: ExDraft): number[] => gymPlacement(d)?.days ?? d.gymDays ?? usualGymDays(d);
/** A layout offered when nothing fits, picked (C6): its split, days and workouts a week, remembering what it replaced. */
export function pickOffer(d: ExDraft, o: GymOffer): ExDraft {
  return {
    ...d,
    split: o.split,
    lifts: o.days.length,
    gymDays: [...o.days],
    gymOffer: { pick: o.key, was: d.gymOffer?.was ?? d.split ?? o.split, lifts: d.gymOffer?.lifts ?? d.lifts ?? 3 },
  };
}
/** The short word for the workout on each of the split's days, in session order (Push, Pull, Legs, Full, Upper,
 *  Lower): the sessions come round in turn, so day i has session i of the split (or of the one it starts from). */
export function gymWords(d: ExDraft): string[] {
  return gymNames(d).map(shortWord);
}
/** The workouts' whole names on the gym days, in order ("Full body A"): Your week's rows (mockup 14). */
export function gymNames(d: ExDraft): string[] {
  if (!d.split || !d.lifts) return [];
  const k = d.split === 'own' ? ownBase(d) : d.split,
    names = (SPLITS[k]?.sessions ?? []).map((x) => x.name);
  return names.length ? Array.from({ length: d.lifts }, (_, i) => names[i % names.length] ?? '') : [];
}
/* ---------- the slim first run's Exercise (23 Dec) ---------- */
/** The slim first run's two Exercise pages: "Your training" (where, lifting so far, main aim, and Which sport?) and
 *  "Your week" (days you could train, workouts a week at most, cardio you like, set sessions). */
export type QuickExPage = 'ex-training' | 'ex-week';
export function quickExGaps(page: QuickExPage, d: ExDraft): Gap[] {
  if (page === 'ex-training')
    return [...gymGaps('gym-where', d, false), ...gymGaps('gym-level', d, false), ...gymGaps('gym-aim', d, false)];
  // A set session's day counts as a day chosen (re-review: its chip shows on).
  const days = quickDaysOn(d).length
    ? []
    : [{ q: 'avail', label: 'Days you could train', problem: 'Choose the days you could train' }];
  // Days and times (26 Dec): the gym time, one for each gym day (Just the days asks no time).
  const time = timesMode() && !d.gymTime ? [{ q: 'gym-time', label: 'Gym time', problem: 'Choose your gym time' }] : [];
  // Run liked: the running question, inline under the chips, with the full pages' own gaps (and its follow-up).
  return [...days, ...time, ...(d.cardioActs?.includes('run') ? cardioGaps('cardio-run', d) : []), ...quickSetGaps(d)];
}
/** The split line on Your training week (owner, 26 Dec): the split the sessions use and the days it is on, or null
 *  before where and the experience are answered. */
export function quickSplit(d: ExDraft): { key: SplitKey; name: string; days: number[] | null } | null {
  if (!d.gym || !d.place || !d.level) return null;
  const q = fillExercise(d);
  return q.split && q.split !== 'own' ? { key: q.split, name: SPLITS[q.split].name, days: q.gymDays ?? null } : null;
}
/** Set sessions on Your week (owner, 25 Dec: listed on the same page, no page after it): answered Yes. With No the
 *  sessions added before are kept, but not used. */
export const quickSets = (d: ExDraft): boolean => d.cardioSet === 'yes';
/** Classes ticked under "Cardio you like": a class is on set days, so the answer is Yes (no class is added by itself).
 *  Unticked, the answer stays as it is. */
export function likeClass(d: ExDraft, on: boolean): ExDraft {
  const more = (d.cardioMore ?? []).filter((m) => m !== 'class');
  return on ? { ...d, cardioMore: [...more, 'class'], cardioSet: 'yes' } : { ...d, cardioMore: more };
}
/** "Matches, team training or classes on set days?": No unticks Classes too (the sessions are kept for Yes again). */
export function setAnswer(d: ExDraft, v: 'yes' | 'no'): ExDraft {
  return v === 'no'
    ? { ...d, cardioSet: 'no', cardioMore: (d.cardioMore ?? []).filter((m) => m !== 'class') }
    : { ...d, cardioSet: 'yes' };
}
/** Yes with none added: add one or choose No; Classes liked: add the class. */
function quickSetGaps(d: ExDraft): Gap[] {
  if (!quickSets(d)) return [];
  const label = 'Your set sessions';
  if (d.cardioSet === 'yes' && !sessionsIn(d))
    return [{ q: 'cardio-add', label, problem: 'Add a session, or choose No.' }];
  // Both at "+ Add a session" / "+ Add another", not the first row.
  return d.cardioMore?.includes('class') && !hasMore(d, 'class')
    ? [{ q: 'cardio-add', label, problem: ADD_YOUR.class }]
    : [];
}
/** The set sessions' days, which stay training days while the sessions are used. */
const heldDays = (d: ExDraft): CardioSession[] => (quickSets(d) ? (d.cardioList ?? []).filter((x) => !x.any) : []);
/** "Days you could train" on Your week, with a set session's day always on. */
export const quickDaysOn = (d: ExDraft): number[] =>
  [...new Set([...(d.avail ?? []), ...heldDays(d).map((x) => x.day)])].sort((a, b) => a - b);
/** A tap on a "Days you could train" chip: the day off or on, or why not (a set session's day stays on, as the full
 *  pages' "Days you can train" say it). */
export function toggleQuickDay(d: ExDraft, day: number): { d: ExDraft } | { msg: string } {
  const held = heldDays(d).find((x) => x.day === day);
  if (held) return { msg: `${dayFull(day)} stays on: your ${sessionName(held).toLowerCase()}.` };
  const avail = d.avail ?? [];
  return { d: { ...d, avail: avail.includes(day) ? avail.filter((x) => x !== day) : [...avail, day] } };
}
/**
 * The full answers a slim first run's Exercise stands for, from the rules the full pages use: the gym, its kit as
 * unanswered (a mix at a gym; Nothing at home, so bodyweight until set), workouts a week from "at most" and the days
 * you could train, the suggested split, the gym days picked from those days (gymdays.ts placeInDays, the placeGym
 * rules), cardio on the days left (all of them when none are), suggested for a run, ride, swim or row, each at the
 * cardio plan's starting easy minutes, with the run answer given inline, else your own week of set sessions.
 * Everything else as unanswered (no stretch step).
 */
/** The most workouts a week a split offers for the experience (as suggested() picks it): 3 for a new lifter (Full
 *  body 3 above three days), 6 otherwise. "Workouts a week, at most" goes no higher. */
export function quickMax(d: Pick<ExDraft, 'level'>): number {
  const lvl = liftLevel(d.level ?? 'some', ageNow());
  let m = 1;
  for (let n = 1; n <= 6; n++) if (SPLITS[splitForDays(n, lvl)].days === n) m = n;
  return m;
}
/** What chooses the slim Your week's split: the days, "at most", where and the experience. */
const splitPart = (d: ExDraft) => [d.gym ? liftsOf(d) : 0, d.place, d.level, d.aim];
/** The draft came back from the saved plan and nothing that chooses its split has changed since. */
const splitAsSaved = (d: ExDraft): boolean => {
  const snap = snaps.exercise as ExDraft | undefined;
  return !!snap && snap.split === d.split && alike(splitPart(snap), splitPart(d));
};
/** Change on Your training week's split line: the split picked, or none when it is the suggestion (so it follows the
 *  sessions again). */
export function pickQuickSplit(d: ExDraft, k: SplitKey): ExDraft {
  return { ...d, splitPick: k === fillExercise({ ...d, split: null, splitPick: null }).split ? null : k };
}
export function quickFill(d0: ExDraft): ExDraft {
  // Set sessions only with Yes; with No the ones kept from before are left out, and so is a class liked.
  const d: ExDraft = quickSets(d0)
      ? d0
      : { ...d0, cardioList: [], cardioExtra: [], cardioMore: (d0.cardioMore ?? []).filter((m) => m !== 'class') },
    // The days on: those tapped and the set sessions' days (re-review 2: however they came on, the same workouts).
    avail = quickDaysOn(d),
    lifts0 = Math.max(1, Math.min(6, d.most ?? QUICK_MOST, avail.length || 1, quickMax(d))),
    sports = (d.cardioActs ?? []).filter(isSport),
    more = d.cardioMore ?? [],
    cardioOn = sports.length > 0 || more.length > 0 || d.cardioSet === 'yes' || sessionsIn(d) > 0,
    base: ExDraft = {
      ...d,
      gym: true,
      lifts: lifts0,
      equip: d.place === 'gym' ? (d.equip ?? 'mix') : (d.equip ?? null),
      kit: d.place === 'home' ? (d.kit ?? []) : (d.kit ?? null),
      gymOffer: null,
      gymDays: null,
      cardio: cardioOn ? 'yes' : 'no',
      cardioWay: cardioOn ? (sports.length ? 'suggest' : 'own') : null,
      cardioActs: sports,
      cardioSet: d.cardioSet ?? 'no',
    };
  // A split picked with Change on this visit stays while the days offer it. The split saved before holds only while
  // nothing that chooses it has changed (so the line names what was saved); else the suggestion (review must-fix 1).
  const choices = splitChoices(base),
    saved = d.split && d.split !== 'own' && splitAsSaved(d) ? d.split : null,
    picked = [d.splitPick ?? null, saved].find((k): k is SplitKey => !!k && choices.includes(k)) ?? null,
    split0 = picked ?? suggested(base) ?? ownBase(base),
    // Never more workouts than the split has days (it decides how many it can place).
    lifts = Math.min(lifts0, SPLITS[split0].days),
    withSplit: ExDraft = { ...base, lifts, split: split0 },
    k = withSplit.split as SplitKey,
    afterHard = exerciseOf(cfg()).plan?.cardio?.noHardBeforeLegs ?? true,
    gymDays = placeInDays(
      draftLegs(withSplit, k, lifts),
      avail,
      usualGymDays(withSplit),
      draftKeys(withSplit),
      afterHard,
    ),
    // Every day you could train taken: one is left with nothing (the last of the days left).
    rest0 = avail.filter((x) => !gymDays.includes(x)),
    rest = gymDays.length + rest0.length >= 7 ? rest0.slice(0, -1) : rest0,
    // A new runner (the run/walk start, or New): at most the cardio plan's starting three sessions a week, so the
    // run/walk rest days have room.
    runner = sports.includes('run') && !!d.cardioRun && runLevelFor(d.cardioRun, d.cardioRunFor) === 'new',
    perMax = runner ? defaultCardio(todayNow()).perWeek : 6;
  return {
    ...withSplit,
    gymDays: gymDays.length === lifts ? gymDays : null,
    // A set session's day stays a training day.
    avail,
    ...(sports.length
      ? {
          // No day left: cardio shares the lifting days, so the day left with nothing stays free.
          cardioDays: rest.length ? rest : gymDays.length ? gymDays : avail,
          cardioPer: Math.max(1, Math.min(perMax, rest.length || 1)),
          // Each one's usual session: the cardio plan's starting easy minutes (what it plans with when none is given),
          // so Fine-tune opens with it answered.
          // On the run/walk start the stage says how long a run is, so none is set for runs (as the full pages ask none).
          cardioUsual: Object.fromEntries(
            sports
              .filter((a) => !(a === 'run' && !!d.cardioRun && stageFor(d.cardioRun) != null))
              .map((a) => [a, d.cardioUsual?.[a] ?? { mins: defaultCardio(todayNow()).easyMins }]),
          ),
        }
      : {}),
  };
}

/* ---------- Your week (Option A, owner's decisions of 27 Dec) ---------- */
// "What do you want to plan?" (Weight training, Cardio, or both), Your training, Your training week, Cardio, Set
// sessions, and a week you can swap. fillExercise fills in what isn't asked; the preview, the save and Your first week
// all come from it (with the cardio plan's weekPlan), so they can't drift apart.
/** Weight training sessions a week (D1), before it is changed: 3, or fewer when the experience allows fewer. */
export const liftsOf = (d: ExDraft): number => Math.min(d.lifts ?? 3, quickMax(d));
/** New runners (D11): Run is the only cardio picked and the answer is New (or the run/walk start). */
export function newRunnerOnly(d: ExDraft): boolean {
  const sports = (d.cardioActs ?? []).filter(isSport);
  return (
    sports.length === 1 && sports[0] === 'run' && !!d.cardioRun && runLevelFor(d.cardioRun, d.cardioRunFor) === 'new'
  );
}
/** The most cardio sessions a week (D11): 3 for a new runner who only runs, else 7. */
export const cardioMax = (d: ExDraft): number => (newRunnerOnly(d) ? 3 : 7);
/** Cardio sessions a week (D2: set sessions not counted), before it is changed: 2. */
export const cardioPerOf = (d: ExDraft): number => Math.max(1, Math.min(d.cardioPer ?? 2, cardioMax(d)));
/** The sports picked under "Cardio you like", with Cardio picked. */
const sportsOf = (d: ExDraft): Sport[] => (d.cardio === 'yes' ? (d.cardioActs ?? []).filter(isSport) : []);
/** Run is the only sport and its answer puts it on the run/walk start: the ladder sets each run's length and there is
 *  no long run, so neither is asked (D3). */
export const ladderOnly = (d: ExDraft): boolean => {
  const sp = sportsOf(d);
  return sp.length === 1 && sp[0] === 'run' && !!d.cardioRun && stageFor(d.cardioRun) != null;
};
/** "Each one lasts about" and "A longer one on" are asked: a sport picked, not on the run/walk start alone; the long
 *  day only with two or more sessions (one is never a long one), and not with Run on the run/walk start. */
export const cardioMinsAsked = (d: ExDraft): boolean => sportsOf(d).length > 0 && !ladderOnly(d);
export const longAsked = (d: ExDraft): boolean =>
  cardioMinsAsked(d) && cardioPerOf(d) >= 2 && !(sportsOf(d).includes('run') && onLadder(d));
/** The run answer puts runs on the run/walk start: with Run picked the long session is a run (race plans 6a, E1), and
 *  the ladder has none, so there is no longer session to place. */
const onLadder = (d: ExDraft): boolean => !!d.cardioRun && stageFor(d.cardioRun) != null;
/** The days set sessions take (the list's set-day sessions, and a match or anything else on its days), with Yes. */
export function setDaysOf(d: ExDraft): number[] {
  if (!quickSets(d)) return [];
  return [
    ...new Set([
      ...(d.cardioList ?? []).filter((x) => !x.any).map((x) => x.day),
      ...(d.cardioExtra ?? []).filter((x) => x.act === 'other').flatMap((x) => x.days),
    ]),
  ].sort((a, b) => a - b);
}
/** What places the days: while it is as it was when days were swapped on the preview, the swap stands. */
export function daysBasis(d: ExDraft): string {
  return JSON.stringify([
    d.gym === true,
    quickDaysOn(d),
    d.gym ? liftsOf(d) : 0,
    d.gym ? (d.splitPick ?? null) : null,
    sportsOf(d),
    sportsOf(d).length ? cardioPerOf(d) : 0,
    longAsked(d) ? (d.cardioLong ?? null) : null,
    setDaysOf(d),
  ]);
}
const isDays = (v: readonly number[] | null | undefined, n: number): v is number[] =>
  !!v && v.length === n && new Set(v).size === n && v.every((x) => Number.isInteger(x) && x >= 0 && x <= 6);
/** The cardio days picked from `pool`: the long day first, then the easy days' usual order; a new runner's runs not
 *  on days next to each other where the days allow (the cardio plan leaves such a run out, R10). */
function pickCardioDays(pool: readonly number[], n: number, long: number | null, spaced: boolean): number[] {
  const out: number[] = [];
  if (long != null && pool.includes(long)) out.push(long);
  const order = [4, 3, 1, 5, 2, 0, 6].filter((x) => pool.includes(x) && !out.includes(x)),
    near = (x: number): boolean => out.some((y) => y === (x + 1) % 7 || y === (x + 6) % 7);
  for (const x of order) if (out.length < n && (!spaced || !near(x))) out.push(x);
  for (const x of order) if (out.length < n && !out.includes(x)) out.push(x);
  return out;
}
/**
 * The full answers Your week stands for (27 Dec, Option A): lifting only with Weight training, exactly as many sessions
 * as asked (bug 3), the split for them (or the one picked with Change), the gym days placed in the days you could
 * train (set sessions' days and the long day kept clear where the days allow; the long day passed as a key day, so legs
 * never land the day after it); then the cardio days, as many as asked, the long day first, on days without lifting
 * (gym days only once no other day is left, never a silent cut: bugs 4, 5). Days swapped on the preview stand while
 * nothing that places them changed. Set sessions only with Yes; run answers only with Run ticked (bug 10).
 */
export function fillExercise(d0: ExDraft): ExDraft {
  const d: ExDraft = quickSets(d0)
      ? d0
      : { ...d0, cardioList: [], cardioExtra: [], cardioMore: (d0.cardioMore ?? []).filter((m) => m !== 'class') },
    gym = d.gym === true,
    sports = sportsOf(d),
    run = sports.includes('run'),
    avail = quickDaysOn(d),
    setDays = setDaysOf(d),
    cardioOn = sports.length > 0 || sessionsIn(d) > 0,
    swapped = !!d.daysKey && d.daysKey === daysBasis(d0),
    n = sports.length ? cardioPerOf(d) : 0,
    long =
      longAsked(d) &&
      typeof d.cardioLong === 'number' &&
      avail.includes(d.cardioLong) &&
      !setDays.includes(d.cardioLong)
        ? d.cardioLong
        : null,
    base: ExDraft = {
      ...d,
      gym,
      lifts: gym ? liftsOf(d) : null,
      equip: gym && d.place === 'gym' ? (d.equip ?? 'mix') : (d.equip ?? null),
      kit: gym && d.place === 'home' ? (d.kit ?? []) : (d.kit ?? null),
      gymOffer: null,
      gymDays: null,
      avail,
      cardio: cardioOn ? 'yes' : 'no',
      cardioWay: cardioOn ? (sports.length ? 'suggest' : 'own') : null,
      cardioActs: sports,
      cardioSet: d.cardioSet ?? 'no',
      cardioRun: run ? (d.cardioRun ?? null) : null,
      cardioRunFor: run && d.cardioRun === '30' ? (d.cardioRunFor ?? null) : null,
      cardioPer: n || null,
      cardioDays: null,
      cardioUsual: {},
    };
  let gymDays: number[] = [];
  let withSplit: ExDraft = { ...base, split: null };
  if (gym && base.lifts && d.place && d.level) {
    const lifts = base.lifts,
      choices = splitChoices(base),
      saved = d.split && d.split !== 'own' && splitAsSaved(d) ? d.split : null,
      picked = [d.splitPick ?? null, saved].find((k): k is SplitKey => !!k && choices.includes(k)) ?? null,
      k = d.split === 'own' && !d.splitPick ? null : (picked ?? suggested(base) ?? ownBase(base));
    withSplit = { ...base, split: k ?? 'own' };
    const sk = (k ?? ownBase(base)) as SplitKey,
      afterHard = exerciseOf(cfg()).plan?.cardio?.noHardBeforeLegs ?? true,
      keys = [
        ...draftKeys(withSplit),
        ...(long != null && sports.length ? [{ day: long, long: true, name: 'long session' }] : []),
      ],
      legs = draftLegs(withSplit, sk, lifts, d.split === 'own'),
      clear = avail.filter((x) => !setDays.includes(x) && x !== long),
      free = avail.filter((x) => !setDays.includes(x)),
      from = clear.length >= lifts ? clear : free.length >= lifts ? free : avail;
    gymDays =
      swapped && isDays(d.gymDays, lifts)
        ? [...d.gymDays]
        : placeInDays(legs, from, usualGymDays({ ...withSplit, split: sk }), keys, afterHard);
  }
  let cardioDays: number[] | null = null;
  if (n) {
    if (swapped && isDays(d.cardioDays, Math.min(n, 7))) cardioDays = [...d.cardioDays];
    else {
      const pool = avail.filter((x) => !gymDays.includes(x) && !setDays.includes(x)),
        spaced = newRunnerOnly(d),
        // No day picked yet for the longer session (and not None): its usual day, Saturday, then Sunday, goes first.
        lead =
          long ?? (longAsked(d) && d.cardioLong !== 'none' ? ([6, 0].find((x) => pool.includes(x)) ?? null) : null),
        first = pickCardioDays(pool, n, lead, spaced),
        more =
          first.length < n
            ? pickCardioDays(
                gymDays.filter((x) => !setDays.includes(x)),
                n - first.length,
                null,
                false,
              )
            : [];
      cardioDays = [...first, ...more];
    }
  }
  return {
    ...withSplit,
    gymDays: gym && gymDays.length === (base.lifts ?? 0) ? gymDays : null,
    cardioDays,
    ...(n ? { cardioMins: cardioMinsAsked(d) ? (d.cardioMins ?? null) : null } : {}),
    cardioLong: longAsked(d) ? (d.cardioLong ?? null) : 'none',
    liftMins: gym ? (d.liftMins ?? null) : null,
  };
}
/** The cardio plan a filled-in Your week makes (one function for the preview, Your first week and the save): sessions
 *  a week as asked plus the set sessions (D2), each the length asked, the long one 1.5 times it to 5 minutes and never
 *  under 45 (D10), on the cardio days, with its day (or none), and the run answers only with Run ticked. Null with
 *  nothing to suggest. */
export function fillCardio(f: ExDraft, t = todayNow()): CardioPlan {
  const cur = exerciseOf(cfg()).plan?.cardio ?? null,
    from = cur ?? { ...defaultCardio(t), acts: [...(f.cardioActs ?? [])] },
    fixed = suggestFixed(f),
    acts = f.cardioActs?.length ? [...f.cardioActs] : from.acts,
    easy = f.cardioMins ?? from.easyMins,
    {
      days: _d,
      extra: _x,
      usual: _u,
      longKm: _k,
      longDay: _l,
      noLong: _n,
      runAns: _ra,
      runLevel: _rl,
      runFrom: _rf,
      rw: _rw,
      ...rest
    } = toSuggested(from),
    keepRun = acts.includes('run') && !!from.runAns,
    days = f.cardioDays?.length && f.cardioDays.length < 7 ? [...f.cardioDays].sort((a, b) => a - b) : null;
  let c: CardioPlan = {
    ...rest,
    // The run answers given before stay while Run is still picked; a new answer below replaces them.
    ...(keepRun
      ? {
          runAns: from.runAns,
          ...(from.runLevel ? { runLevel: from.runLevel } : {}),
          ...(from.runFrom ? { runFrom: from.runFrom } : {}),
          ...(from.rw ? { rw: structuredClone(from.rw) } : {}),
        }
      : {}),
    acts,
    perWeek: Math.min(7, Math.max(1, (f.cardioPer ?? 0) + fixed.length)),
    easyMins: easy,
    longMins: Math.max(45, Math.floor((easy * 1.5) / 5) * 5),
    fixed,
    ...(days ? { days } : {}),
    ...(f.cardioLong === 'none' || f.cardioLong == null ? { noLong: true as const } : { longDay: f.cardioLong }),
    ...(f.cardioExtra?.length ? { extra: structuredClone(f.cardioExtra) } : {}),
  };
  if (acts.includes('run') && f.cardioRun) c = setRunAnswer(c, f.cardioRun, f.cardioRunFor, t);
  return c;
}
/** A ready-made split's days when it is picked on Change programme (Your week, 27 Dec: its days come from the days
 *  you could train, by set-up's rules, and change on Your week): the days it has now when it keeps as many, else
 *  placed in the days you could train; undefined to leave them to the split (none kept, or too few days). */
export function daysForSplit(id: SplitKey | 'own', n: number): number[] | undefined {
  const c = cfg(),
    now = exerciseOf(c).plan?.split,
    avail = c.settings.trainDays;
  if (id === 'own' || (now?.id === id && now.weekdays.length === n)) return undefined;
  if (!avail || avail.length < n) return undefined;
  const tr = cleanAnswers(c.trainer ?? {}),
    legs = splitLegs(
      id,
      {
        aim: tr.aim,
        ...(tr.sport ? { sport: tr.sport } : {}),
        level: liftLevel(tr.level, ageNow()),
        place: tr.place,
        ...(tr.equip ? { equip: tr.equip } : {}),
        ...(now?.length ? { length: now.length } : {}),
      },
      n,
    ),
    cardio = exerciseOf(c).plan?.cardio,
    keys = planKeyDays({
      fixed: cardio?.fixed ?? [],
      extra: cardio?.extra ?? [],
      ...(cardio?.goal ? { goal: cardio.goal } : {}),
    }),
    days = placeInDays(legs, avail, SPLITS[id].weekdays, keys, cardio?.noHardBeforeLegs ?? true);
  return days.length === n ? days : undefined;
}
/** Exercise's pages (Your week, Option A). */
export type ExPage = 'ex-plan' | 'ex-training' | 'ex-lift-week' | 'ex-cardio' | 'ex-sets' | 'ex-preview';
/** The days you could train: none, or (with lifting) fewer than the sessions asked for (bug 3: the count is exact). */
function daysGaps(d: ExDraft): Gap[] {
  const days = quickDaysOn(d),
    label = 'Days you could train';
  if (!days.length) return [{ q: 'avail', label, problem: 'Choose the days you could train' }];
  const n = d.gym ? liftsOf(d) : 0;
  return days.length < n ? [{ q: 'avail', label, problem: `Pick at least ${n} days, or fewer sessions` }] : [];
}
/** What each of Exercise's pages is missing, by the names the page shows (bugs 7 and 8). */
export function exGaps(page: ExPage, d: ExDraft): Gap[] {
  const { g, add } = gapList();
  if (page === 'ex-plan' && !d.gym && d.cardio !== 'yes')
    add('ex-plan', 'What do you want to plan?', 'Choose Weight training, Cardio or both');
  if (page === 'ex-training') {
    if (!d.place) add('place', 'Where', 'Choose where you train');
    if (!d.level) add('level', 'Lifting so far', 'Choose how much lifting you’ve done');
    if (!d.aim) add('aim', 'Main aim', 'Choose your main aim');
    else if (d.aim === 'run' && !d.sport) add('sport', 'Which sport?', 'Choose your sport');
  }
  if (page === 'ex-lift-week') {
    g.push(...daysGaps(d));
    if (!d.liftMins) add('lift-mins', 'Each workout lasts about', 'Choose how long each workout lasts');
    if (timesMode() && !d.gymTime) add('gym-time', 'Workout time', 'Choose your workout time');
  }
  if (page === 'ex-cardio') {
    // Cardio only (D4): the days are asked here, at the top.
    if (!d.gym) g.push(...daysGaps(d));
    if (!sportsOf(d).length && !d.cardioMore?.includes('class'))
      add('cardio-acts', 'Cardio you like', 'Choose at least one kind of cardio');
    if (sportsOf(d).includes('run')) {
      if (!d.cardioRun) add('cardio-run', RUN_QUESTION, 'Choose how long you can run without stopping');
      else if (d.cardioRun === '30' && !d.cardioRunFor)
        add('cardio-run-for', 'Running regularly for', 'Choose how long you’ve been running regularly');
    }
    if (cardioMinsAsked(d) && !d.cardioMins)
      add('cardio-mins', 'Each one lasts about', 'Choose how long each cardio session lasts');
    if (longAsked(d) && d.cardioLong == null)
      add('cardio-long', 'A longer one on', 'Choose a day for the longer one, or None');
  }
  if (page === 'ex-sets') g.push(...quickSetGaps(d));
  return g;
}
/** One day of the preview: what it holds (lifting, cardio, a set session), each as a pill and a line, and whether it can
 *  be swapped (a set session's day can't: it is on its day). */
export interface PreviewItem {
  pill: string;
  cls: 'g' | 'c' | 's' | 'r';
  line: string;
}
export type WeekKind = 'gym' | 'cardio' | 'both' | 'set' | 'rest';
export interface PreviewDay {
  day: number;
  kind: WeekKind;
  items: PreviewItem[];
  swap: boolean;
}
/** The workouts a filled-in Your week builds (names and real minutes), in session order. */
function builtFor(f: ExDraft): { name: string; mins: number }[] {
  if (!f.gym || !f.split) return [];
  if (f.split === 'own')
    return cfg().order.map((k) => ({ name: cfg().workouts[k]?.name ?? '', mins: cfg().workouts[k]?.mins ?? 0 }));
  const tr = trainerOf(f),
    age = ageNow(),
    b = buildSplit(f.split, {
      aim: tr.aim,
      ...(tr.sport ? { sport: tr.sport } : {}),
      level: liftLevel(tr.level, age),
      place: tr.place,
      ...(tr.equip ? { equip: tr.equip } : {}),
      ...(tr.kit ? { kit: tr.kit } : {}),
      ...(f.liftMins ? { length: f.liftMins } : {}),
      ...(age != null && age >= OLDER ? { older: true } : {}),
    });
  return b ? b.order.map((k) => ({ name: b.workouts[k]?.name ?? '', mins: b.workouts[k]?.mins ?? 0 })) : [];
}
/** The heavy legs days of a filled-in Your week's gym days. */
function legsOfFill(f: ExDraft): LegsDay[] {
  if (!f.gym || !f.split || !f.gymDays?.length) return [];
  const k = f.split === 'own' ? ownBase(f) : f.split,
    flags = draftLegs(f, k, f.gymDays.length, f.split === 'own');
  return f.gymDays.filter((_, i) => flags[i]).map((day) => ({ day }));
}
/** The cardio plan a filled-in Your week saves (fillCardio), or your own week of set sessions, or none. */
function planOfFill(f: ExDraft, t: string): CardioPlan | null {
  if (f.cardioActs?.length) return fillCardio(f, t);
  const list = quickSets(f) ? (f.cardioList ?? []) : [],
    extra = quickSets(f) ? (f.cardioExtra ?? []) : [];
  if (!list.length && !extra.length) return null;
  return {
    ...defaultCardio(t),
    own: true,
    fixed: structuredClone(list),
    perWeek: Math.max(1, list.length),
    ...(extra.length ? { extra: structuredClone(extra) } : {}),
  };
}
const KIND_LABEL: Record<Exclude<WeekKind, 'set'>, string> = {
  gym: 'Weights',
  cardio: 'Cardio',
  both: 'Weights and cardio',
  rest: 'Rest',
};
/** What a day holds, for swapping: lifting and cardio by the filled-in days, a set session's day apart. */
function kindsOf(f: ExDraft): Record<number, WeekKind> {
  const set = setDaysOf(f),
    out: Record<number, WeekKind> = {};
  for (const day of [0, 1, 2, 3, 4, 5, 6]) {
    const g = !!f.gymDays?.includes(day),
      c = !!f.cardioDays?.includes(day);
    out[day] = set.includes(day) ? 'set' : g && c ? 'both' : g ? 'gym' : c ? 'cardio' : 'rest';
  }
  return out;
}
/**
 * Your week, the preview (Option A; mockup screens 4 and 5): Monday to Sunday, each day's workout with its real minutes,
 * its cardio session as the plan has it (weekPlan, so a run the rules leave out isn't shown: bug 4), a set session by
 * its name, or Rest; a line counting them ("3 weights · 2 cardio · 1 set session · 1 rest day", or "No rest day"), and
 * what a swap changed when it breaks a spacing rule, in one line each (D6).
 */
export function previewWeek(d: ExDraft, t = todayNow()): { days: PreviewDay[]; summary: string; notes: string[] } {
  const f = fillExercise(d),
    built = builtFor(f),
    legs = legsOfFill(f),
    p = planOfFill(f, t),
    w = p ? weekPlan({ plan: p, date: t, legs, longest: longestFor(t) }) : null,
    kinds = kindsOf(f),
    gym = f.gymDays ?? [],
    times = timesMode();
  const days = [1, 2, 3, 4, 5, 6, 0].map((day): PreviewDay => {
    const items: PreviewItem[] = [],
      i = gym.indexOf(day),
      wk = built.length && i >= 0 ? built[i % built.length] : undefined;
    if (wk) items.push({ pill: 'Weights', cls: 'g', line: `${wk.name} · ${wk.mins} min` });
    for (const s of (w?.sessions ?? []).filter((x) => x.day === day && x.act !== 'walk')) {
      if (s.fixed)
        items.push({
          pill: sessionName(s),
          cls: 's',
          line: [isHard(s) ? 'Hard effort' : 'Easy effort', times && s.at ? s.at : ''].filter(Boolean).join(' · '),
        });
      else
        items.push({
          pill: 'Cardio',
          cls: 'c',
          line: s.rw ? previewText(s) : `${sessionName(s)}${s.mins ? ` · ${s.mins} min` : ''}`,
        });
    }
    if (!items.length) items.push({ pill: 'Rest', cls: 'r', line: '' });
    return { day, kind: kinds[day] ?? 'rest', items, swap: kinds[day] !== 'set' };
  });
  const count = (c: PreviewItem['cls']): number =>
      days.reduce((n, x) => n + x.items.filter((y) => y.cls === c).length, 0),
    rest = days.filter((x) => x.items[0]?.cls === 'r').length,
    n = (k: number, one: string, many: string): string => `${k} ${k === 1 ? one : many}`,
    summary = [
      gym.length ? `${gym.length} weights` : '',
      count('c') ? `${count('c')} cardio` : '',
      count('s') ? n(count('s'), 'set session', 'set sessions') : '',
      rest ? n(rest, 'rest day', 'rest days') : 'No rest day',
    ]
      .filter(Boolean)
      .join(' · ');
  const notes: string[] = [];
  // The longer session kept off the day picked (D6): legs the day after, or a hard session next to it.
  const ld = f.cardioLong;
  if (
    w &&
    typeof ld === 'number' &&
    f.cardioDays?.includes(ld) &&
    !w.sessions.some((s) => s.day === ld && s.type === 'long')
  ) {
    const next = (ld + 1) % 7,
      prev = (ld + 6) % 7,
      by = w.sessions.find((s) => s.key && (s.day === prev || s.day === next));
    notes.push(
      legs.some((x) => x.day === next)
        ? `No longer session on ${dayFull(ld)}: legs on ${dayFull(next)}.`
        : by
          ? `No longer session on ${dayFull(ld)}: ${sessionName(by)} on ${dayFull(by.day)}.`
          : `No longer session on ${dayFull(ld)}.`,
    );
  }
  if (w?.r10?.length)
    notes.push(`${w.r10.length === 1 ? 'One run' : `${w.r10.length} runs`} left out: runs on days in a row.`);
  return { days, summary, notes };
}
/** The Swap sheet's choices for a day (D5): each other kind of day there is, swapping with the nearest day of that kind
 *  (null for the kind the day is already). */
export function swapOptions(d: ExDraft, day: number): { label: string; kind: WeekKind; with: number | null }[] {
  const f = fillExercise(d),
    kinds = kindsOf(f),
    mine = kinds[day],
    dist = (a: number): number => Math.min((a - day + 7) % 7, (day - a + 7) % 7);
  if (!mine || mine === 'set') return [];
  const out: { label: string; kind: WeekKind; with: number | null }[] = [
    { label: KIND_LABEL[mine], kind: mine, with: null },
  ];
  for (const k of ['gym', 'cardio', 'both', 'rest'] as const) {
    if (k === mine) continue;
    const at = [1, 2, 3, 4, 5, 6, 0].filter((x) => kinds[x] === k).sort((a, b) => dist(a) - dist(b) || a - b)[0];
    if (at != null) out.push({ label: KIND_LABEL[k], kind: k, with: at });
  }
  const order: WeekKind[] = ['gym', 'cardio', 'both', 'rest', 'set'];
  return out.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
}
/** "Which sport?" answered (bug 1): Running ticks Run under Cardio, so the Cardio page shows. */
export function pickSport(d: ExDraft, v: AimSport): ExDraft {
  if (v !== 'run') return { ...d, sport: v };
  const acts = d.cardioActs ?? [];
  return { ...d, sport: v, cardio: 'yes', cardioActs: acts.includes('run') ? acts : [...acts, 'run'] };
}
/** A session added from Which sport?'s "Add your match or training days" (bug 2): set sessions answered Yes, so the
 *  set sessions page opens with it listed and it is kept. */
export function sessionAdded(was: ExDraft, d: ExDraft): ExDraft {
  return sessionsIn(d) > sessionsIn(was) ? { ...d, cardioSet: 'yes' } : d;
}
/** A tap on a "Cardio you like" chip: Run unticked takes its answers with it (bug 10). */
export function toggleAct(d: ExDraft, a: Activity): ExDraft {
  const acts = d.cardioActs ?? [],
    on = acts.includes(a);
  if (!on) return { ...d, cardioActs: [...acts, a] };
  return {
    ...d,
    cardioActs: acts.filter((x) => x !== a),
    ...(a === 'run' ? { cardioRun: null, cardioRunFor: null } : {}),
  };
}
/** A swap on the preview (D5): the two days exchange what they hold (lifting, cardio), so every count stays. The gym
 *  days stay in week order from where they started, as the workouts come round in turn (gymdays.ts isCyclic). */
export function swapDays(d: ExDraft, a: number, b: number): ExDraft {
  const f = fillExercise(d),
    sw = (x: number): number => (x === a ? b : x === b ? a : x);
  return {
    ...d,
    gymDays: f.gymDays ? inSessionOrder(f.gymDays.map(sw), f.gymDays) : null,
    cardioDays: f.cardioDays ? f.cardioDays.map(sw) : null,
    daysKey: daysBasis(d),
  };
}

/* ---------- C10: Suggest a week ---------- */
/** The fixed sessions in Suggest a week (C10, Fable's D6): the list's set-day sessions (carried across from My own
 *  week), without "keep the same" or run/walk (a suggested week's runs follow the ladder themselves). */
export function suggestFixed(d: ExDraft): CardioSession[] {
  return (d.cardioList ?? []).filter((x) => !x.any && !x.rw).map(({ keep: _k, ...x }) => structuredClone(x));
}
/** The heavy legs days of the gym days set up so far (for the suggested week's rules). */
export function draftLegsDays(d: ExDraft): LegsDay[] {
  if (!d.gym || !d.lifts || !d.split) return [];
  const days = gymDaysOf(d),
    k = d.split === 'own' ? ownBase(d) : d.split,
    flags = draftLegs(d, k, days.length, d.split === 'own');
  return days.filter((_, i) => flags[i]).map((day) => ({ day }));
}
/**
 * The cardio plan Suggest a week's answers make (C10; one function for saving and for what the step shows): the
 * activities, sessions a week (never fewer than the fixed sessions), the usual length, the fixed sessions, the days
 * you can train, the walks and Others, and the running answers when Run is picked.
 */
export function cardioFromDraft(d: ExDraft, from: CardioPlan, t: string): CardioPlan {
  const fixed = suggestFixed(d),
    acts = d.cardioActs?.length ? [...d.cardioActs] : from.acts,
    // C11: the plan's easy minutes (the fallback) from the first activity's usual time, when it's by time.
    mins = d.cardioUsual?.[acts.find(isSport) ?? 'run']?.mins ?? d.cardioMins ?? from.easyMins,
    { days: _d, extra: _x, usual: _u, ...base } = toSuggested(from),
    days = d.cardioDays && d.cardioDays.length < 7 ? [...d.cardioDays].sort() : null;
  let c: CardioPlan = {
    ...base,
    acts,
    perWeek: Math.max(d.cardioPer ?? from.perWeek, fixed.length, 1),
    easyMins: mins,
    longMins: Math.max(from.longMins, mins),
    fixed,
    ...(days ? { days } : {}),
    ...(d.cardioExtra?.length ? { extra: structuredClone(d.cardioExtra) } : {}),
  };
  const usual: Usual = {};
  for (const a of acts.filter(isSport)) {
    const u = d.cardioUsual?.[a];
    if (u) usual[a] = { ...u };
  }
  if (Object.keys(usual).length) c.usual = usual;
  else delete c.usual;
  // Review of C8–C11 and C12–C16: a usual run by distance gives the long run a distance: the larger of the usual run
  // and the plan's starting long run (a long distance set before, else its long and easy minutes' ratio applied to
  // the usual run, to the half km). It grows from there by the build cards.
  const uk = usual.run?.km;
  if (uk && acts.includes('run')) {
    const start = from.longKm ?? Math.floor(((uk * from.longMins) / Math.max(1, from.easyMins)) * 2) / 2;
    c.longKm = Math.max(uk, start);
  }
  if (acts.includes('run') && d.cardioRun) c = setRunAnswer(c, d.cardioRun, d.cardioRunFor, t);
  return c;
}
/** The cardio plan Suggest a week's answers make now, from the saved plan if there is one (C12: the one place the
 *  step's pages, its week, "Edit as my own week" and saving get it from, so they can't drift apart). */
export function draftCardio(d: ExDraft, t = todayNow()): CardioPlan {
  const cur = exerciseOf(cfg()).plan?.cardio ?? null;
  return cardioFromDraft(d, cur ?? { ...defaultCardio(t), acts: [...(d.cardioActs ?? [])] }, t);
}
/** C12: "Edit as my own week": this week's suggested sessions become My own week's list, each one editable (toOwn). */
export function editAsOwn(d: ExDraft, t = todayNow()): ExDraft {
  const own = toOwn({ plan: draftCardio(d, t), date: t, legs: draftLegsDays(d), longest: longestFor(t) });
  return { ...d, cardioWay: 'own', cardioList: own.fixed };
}
/** Cardio's last page, Your week (onboarding redesign, 20 Dec; Fable's review section 5, page 6): Monday to Sunday,
 *  each day's gym workout and cardio sessions, for a suggested week or your own (one function for both, from the same
 *  week the plan saves). */
export function weekPreview(d0: ExDraft, t = todayNow()): { day: number; items: string[] }[] {
  const d = exNow(d0),
    w =
      d.cardio !== 'yes'
        ? null
        : d.cardioWay === 'suggest'
          ? weekPlan({ plan: draftCardio(d, t), date: t, legs: draftLegsDays(d), longest: longestFor(t) })
          : weekPlan({ plan: { ...listPlan(d), fixed: d.cardioList ?? [] }, date: t, legs: draftLegsDays(d) }),
    gd = d.gym && d.lifts && d.split ? gymDaysOf(d) : [],
    words = gymNames(d);
  return [1, 2, 3, 4, 5, 6, 0].map((day) => {
    const i = gd.indexOf(day);
    return {
      day,
      items: [
        ...(i >= 0 && words[i] ? [words[i] as string] : []),
        ...(w?.sessions ?? []).filter((s) => s.day === day).map(previewText),
      ],
    };
  });
}
/** Race plans 6a, E1: which activity a suggested week's hard session went to, when the long session is a run. */
export function hardToLine(d0: ExDraft, t = todayNow()): string | null {
  const d = exNow(d0);
  if (d.cardio !== 'yes' || d.cardioWay !== 'suggest' || !d.cardioActs?.length) return null;
  const to = weekPlan({ plan: draftCardio(d, t), date: t, legs: draftLegsDays(d), longest: longestFor(t) }).hardTo;
  return to ? `The hard session goes to the ${NOUN[to][0]}.` : null;
}
/** The week's totals, one line per activity ("Run · 15 km"), walks and anything else aside. */
export function weekTotals(d0: ExDraft, t = todayNow()): string[] {
  const d = exNow(d0);
  if (d.cardio !== 'yes') return [];
  if (d.cardioWay === 'suggest') return suggestNotes(d).totals;
  const w = weekPlan({ plan: { ...listPlan(d), fixed: d.cardioList ?? [] }, date: t, legs: draftLegsDays(d) });
  return totalsLines(totalsBy(w.sessions.filter((s) => !s.id.startsWith('e'))));
}
/** The line under "Shall Slancio suggest the rest of your week?": the set sessions by name and day, and the walks. */
export function setLine(d: ExDraft): string {
  const set = [
      ...(d.cardioList ?? []).filter((x) => !x.any).map((x) => `${sessionName(x)} on ${dayFull(x.day)}`),
      ...(d.cardioExtra ?? [])
        .filter((x) => x.act === 'other')
        .map((x) => `${x.name || 'Something else'} on ${daysText(x.days)}`),
    ],
    walks = (d.cardioExtra ?? []).filter((x) => x.act === 'walk').flatMap((x) => x.days),
    w = [...new Set(walks)];
  return [
    set.length ? `You have ${set.length} set ${set.length === 1 ? 'session' : 'sessions'}: ${andList(set)}.` : '',
    w.length === 7 ? 'Walks are every day.' : w.length ? `Walks on ${daysText(w)}.` : '',
  ]
    .filter(Boolean)
    .join(' ');
}
const andList = (xs: readonly string[]): string =>
  xs.length < 2 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`;
const daysText = (ds: readonly number[]): string =>
  andList([1, 2, 3, 4, 5, 6, 0].filter((x) => ds.includes(x)).map(dayFull));
/**
 * A tap on a "Days you can train" chip (C10; review of C8–C11): the day off or on again (all seven on is none), or why
 * not: a fixed session's day stays on ("Saturday stays on: your long run."), and the last day on stays on (an empty
 * list would read as all seven).
 */
export function toggleTrainDay(d: ExDraft, day: number): { d: ExDraft } | { msg: string } {
  const held = suggestFixed(d).find((x) => x.day === day);
  if (held) return { msg: `${dayFull(day)} stays on: your ${sessionName(held).toLowerCase()}.` };
  const on = new Set(d.cardioDays ?? [0, 1, 2, 3, 4, 5, 6]);
  if (on.has(day)) on.delete(day);
  else on.add(day);
  if (!on.size) return { msg: 'At least one day stays on.' };
  return { d: { ...d, cardioDays: on.size === 7 ? null : [...on].sort() } };
}
/** C11: the usual-session choices for an activity, by time and by distance (runs and rides in the person's unit,
 *  swims and rows in metres), as "m30" (minutes) or "k5" (km). The one stored stays a choice whatever the unit. */
export function usualChoices(a: Sport, cur?: { mins?: number; km?: number }): { v: string; l: string }[] {
  const u = unitsNow().d,
    mins = { run: [20, 30, 45, 60], cycle: [30, 45, 60, 90], swim: [20, 30, 45], row: [20, 30, 45] }[a],
    dist =
      a === 'swim'
        ? [0.5, 1, 1.5]
        : a === 'row'
          ? [2, 5]
          : a === 'run'
            ? u === 'mi'
              ? [2, 3, 5, 6].map((n) => kmFrom('mi', n) ?? n)
              : [3, 5, 8, 10]
            : u === 'mi'
              ? [6, 12, 20].map((n) => kmFrom('mi', n) ?? n)
              : [10, 20, 30],
    out = [
      ...mins.map((n) => ({ v: `m${n}`, l: durWords(n) })),
      ...dist.map((k) => ({ v: `k${k}`, l: usualDist(a, k) })),
    ],
    v = usualValue(cur);
  if (v && cur && !out.some((x) => x.v === v)) out.push({ v, l: usualText(a, cur) });
  return out;
}
const usualDist = (a: Sport, km: number): string =>
  a === 'swim' || a === 'row' ? `${Math.round(km * 1000)} m` : fmtDist(km);
/** "5 km", "1 h", "1000 m". */
export const usualText = (a: Sport, x: { mins?: number; km?: number }): string =>
  x.km ? usualDist(a, x.km) : x.mins ? durWords(x.mins) : '';
export const usualValue = (x?: { mins?: number; km?: number }): string =>
  x?.km ? `k${x.km}` : x?.mins ? `m${x.mins}` : '';
/** A choice's value as a usual session. */
export const usualFrom = (v: string): { mins?: number; km?: number } =>
  v[0] === 'k' ? { km: Number(v.slice(1)) } : { mins: Number(v.slice(1)) };
/** "A run, usually". */
export const usualLabel = (a: Sport): string => `A ${NOUN[a][0]}, usually`;
type TotalLine = ReturnType<typeof totalsBy>[number];
const NOUN: Record<Sport, [string, string]> = {
  run: ['run', 'runs'],
  cycle: ['ride', 'rides'],
  swim: ['swim', 'swims'],
  row: ['row', 'rows'],
};
/** What Suggest a week's rows say (C10): the sessions-a-week row's number (never under the fixed sessions) and its
 *  line, why a turned-off day is on, how many sessions the days on allow, and an activity left with no session. */
export function suggestNotes(d: ExDraft): {
  shown: number | null;
  sub: string | null;
  daysReason: string | null;
  capped: string | null;
  missing: string | null;
  /** C11 (R3): the suggested week's totals, one line per activity. */
  totals: string[];
} {
  const fixed = suggestFixed(d),
    picked = d.cardioPer ?? null,
    shown = picked ? Math.max(picked, fixed.length) : null,
    level = d.cardioRun ? runLevelFor(d.cardioRun, d.cardioRunFor) : null,
    runs = d.cardioActs?.includes('run') ? runsLine(level, !!d.gym && (d.lifts ?? 0) > 0, fixed.length) : null,
    sub = picked && fixed.length > picked ? 'From your fixed sessions' : runs;
  // A fixed session's day turned off stays on, and says why.
  const offFixed = d.cardioDays ? fixed.filter((x) => !d.cardioDays?.includes(x.day)) : [],
    names = [...new Set(offFixed.map((x) => dayFull(x.day)))],
    daysReason = !offFixed.length
      ? null
      : names.length === 1 && offFixed.length === 1
        ? `${names[0]} is on for your fixed ${sessionName(offFixed[0] as CardioSession).toLowerCase()}.`
        : `${names.join(' and ')} ${names.length === 1 ? 'is' : 'are'} on for your fixed sessions.`;
  // Review of C8–C11: a day an Other takes (a match) takes no suggestion either.
  const onDays = daysOn({ days: d.cardioDays ?? undefined, fixed }),
    taken = new Set(
      (d.cardioExtra ?? [])
        .filter((x) => x.act === 'other')
        .flatMap((x) => x.days.filter((y) => !fixed.some((f) => f.day === y))),
    ),
    on = onDays.filter((x) => !taken.has(x)).length,
    word = taken.size && onDays.some((x) => taken.has(x)) ? 'free' : 'on',
    capped =
      shown && shown > on
        ? `${on} ${on === 1 ? 'day is' : 'days are'} ${word}, so ${on} ${on === 1 ? 'session is' : 'sessions are'} suggested`
        : null;
  let missing: string | null = null,
    totals: TotalLine[] = [];
  if (d.cardioActs?.length && shown) {
    const t = todayNow(),
      p = draftCardio(d, t),
      w = weekPlan({ plan: p, date: t, legs: draftLegsDays(d) }),
      gone = missingActs(p, w)[0],
      main = w.sessions.filter((s) => !s.id.startsWith('e')),
      one = main[0]?.act,
      alike = !!one && main.every((s) => s.act === one) && (NOUN as Record<string, unknown>)[one] != null;
    if (gone)
      missing = alike
        ? `No ${NOUN[gone][0]} this week: your ${main.length === 1 ? 'session is a' : `${main.length} sessions are ${main.length === 2 ? 'both' : 'all'}`} ${main.length === 1 ? NOUN[one as Sport][0] : NOUN[one as Sport][1]}.`
        : `No ${NOUN[gone][0]} this week: no session is left for it.`;
    totals = totalsBy(main);
  }
  return { shown, sub, daysReason, capped, missing, totals: totalsLines(totals) };
}
/* ---------- C13: notes on rows (Fable's Q1) ---------- */
/** A note on a set-up row (C13): one line, and at most one fix, which changes only the draft. Never blocks Next. */
export interface RowNote {
  text: string;
  fix?: { label: string; to: ExDraft };
}
const lowerFirst = (x: string): string => x.charAt(0).toLowerCase() + x.slice(1);
/** The person's "No hard session the day before legs" (owner, 19 Dec: it wins while it's on). */
const noHardBefore = (): boolean => exerciseOf(cfg()).plan?.cardio?.noHardBeforeLegs ?? true;
/** The set-day sessions the step lists as a plan, for the rules (C13): its own week, or Suggest a week's fixed ones. */
function listPlan(d: ExDraft): CardioPlan {
  const t = todayNow(),
    saved = exerciseOf(cfg()).plan?.cardio;
  return {
    ...defaultCardio(t),
    own: true,
    fixed: d.cardioWay === 'suggest' ? suggestFixed(d) : (d.cardioList ?? []).filter((x) => !x.any),
    ...(d.cardioExtra?.length ? { extra: d.cardioExtra } : {}),
    // Review of C12–C16: a move keeps to the days you can train.
    ...(d.cardioWay === 'suggest' && d.cardioDays ? { days: [...d.cardioDays] } : {}),
    noHardBeforeLegs: saved?.noHardBeforeLegs ?? true,
    noHardAfterLegs: saved?.noHardAfterLegs ?? true,
  };
}
/** The draft with one listed session changed (or null when it isn't there). */
function withSession(d: ExDraft, id: string, f: (x: CardioSession) => CardioSession): ExDraft {
  return { ...d, cardioList: (d.cardioList ?? []).map((x) => (x.id === id ? f(structuredClone(x)) : x)) };
}
/** The gym days' fix for a legs clash (C13): the workouts turned round on the same days, else the workout on `from`
 *  moved to a free day that keeps every rule; null when neither does. */
function gymFix(d: ExDraft, from: number, clear: number): RowNote['fix'] | undefined {
  if (!d.gym || !d.lifts || !d.split) return undefined;
  const days = gymDaysOf(d),
    k = d.split === 'own' ? ownBase(d) : d.split,
    legs = draftLegs(d, k, days.length, d.split === 'own'),
    keys = draftKeys(d),
    swap = swapFor(legs, days, keys, clear, noHardBefore());
  if (swap) {
    const legsAt = swap.filter((_, i) => legs[i]);
    return {
      label: `Swap: legs on ${legsAt.map(dayFull).join(' and ')}`,
      to: { ...d, gymDays: swap },
    };
  }
  const blocked = [
      ...listPlan(d).fixed.map((x) => x.day),
      // Review of C12–C16: never onto a day an Other takes.
      ...(d.cardioExtra ?? []).filter((x) => x.act === 'other').flatMap((x) => x.days),
      ...(d.cardioWay === 'suggest' && d.cardioDays
        ? [0, 1, 2, 3, 4, 5, 6].filter((x) => !d.cardioDays?.includes(x))
        : []),
    ],
    to = moveFor(legs, days, keys, from, clear, blocked, noHardBefore());
  if (to == null) return undefined;
  return {
    label: `Move ${dayFull(from)}’s workout to ${dayFull(to)}`,
    to: { ...d, gymDays: days.map((x) => (x === from ? to : x)) },
  };
}
/**
 * C13 (Fable's Q1, S6 6.11.1 step 4; the approved mockup, screen 8): what doesn't fit, as one line on the row it
 * concerns, each with at most one fix that changes only the draft. Your workouts: a legs clash the gym days still have
 * (the layouts offered when nothing fits are their own rows), or no clear day in the week. Each listed session:
 * two key sessions on days in a row, a hard run for a new runner in the first six weeks, legs on the same day.
 * Sessions a week: one day on (or fewer days than sessions), an activity left with no session, more fixed sessions
 * than picked. Notes never block Next; the cards still come after set-up.
 */
export function setupNotes(d: ExDraft): {
  gym: RowNote | null;
  sessions: Record<string, RowNote>;
  perWeek: RowNote | null;
  days: Record<number, RowNote>;
} {
  const out: {
    gym: RowNote | null;
    sessions: Record<string, RowNote>;
    perWeek: RowNote | null;
    days: Record<number, RowNote>;
  } = {
    gym: null,
    sessions: {},
    perWeek: null,
    days: {},
  };
  const pl = gymPlacement(d),
    keys = draftKeys(d),
    offering = !!pl?.offers.length && ((!pl.fits && !d.gymDays) || !!d.gymOffer),
    before = noHardBefore();
  // Your workouts: a legs day next to (not on) a key day, or the day after a long one.
  if (pl && !offering && pl.note && d.split && d.lifts) {
    const k = d.split === 'own' ? ownBase(d) : d.split,
      flags = draftLegs(d, k, pl.days.length, d.split === 'own'),
      at = pl.days.find(
        (x, i) =>
          flags[i] &&
          keys.some((y) => y.day === (x + 1) % 7 || (y.day === (x + 6) % 7 && (y.long || before)) || y.day === x),
      );
    // Legs on a key day's own day is said on that session's row.
    if (at != null && !keys.some((y) => y.day === at)) {
      const fix = gymFix(d, at, at);
      out.gym = { text: `${pl.note}.`, ...(fix ? { fix } : {}) };
    }
  }
  // Each listed session.
  if (d.cardio === 'yes' && (d.cardioWay === 'own' || d.cardioWay === 'suggest')) {
    const p = listPlan(d),
      legs = draftLegsDays(d),
      lvl = d.cardioRun ? runLevelFor(d.cardioRun, d.cardioRunFor) : null;
    for (const cl of clashes(p, legs)) {
      // Review of C12–C16: a hard Other's clash is said on its row too, without a fix (it is never moved or eased).
      const s =
        p.fixed.find((x) => x.id === cl.id) ??
        extraSessions(p.extra ?? []).find((x) => x.id === cl.id && x.day === cl.day);
      if (!s || out.sessions[s.id]) continue;
      if (s.act === 'other') {
        const o = p.fixed.find((x) => x.id === cl.otherId),
          rel = (cl.day + 6) % 7 === cl.other ? 'the day after' : 'the day before';
        if (cl.kind === 'back-to-back')
          out.sessions[s.id] = {
            text: `${sessionName(s)} ${rel} ${o ? `your ${lowerFirst(sessionName(o))}` : 'another hard session'}.`,
          };
        else if (cl.kind === 'legs-same-day') out.sessions[s.id] = { text: `Legs the same day as ${sessionName(s)}.` };
        continue;
      }
      if (cl.kind === 'back-to-back') {
        const o = p.fixed.find((x) => x.id === cl.otherId),
          rel = (cl.day + 6) % 7 === cl.other ? 'the day after' : 'the day before',
          text = `${sessionName(s)} ${rel} ${o ? `your ${lowerFirst(sessionName(o))}` : 'another hard session'}.`,
          // Never the long run: the hard one moves to a day that breaks no rule, or is made easy (distance kept).
          fix =
            !isHard(s) || s.act === 'class'
              ? undefined
              : cl.moveTo != null
                ? {
                    label: `Move to ${dayFull(cl.moveTo)}`,
                    to: withSession(d, s.id, (x) => ({ ...x, day: cl.moveTo as number })),
                  }
                : {
                    label: 'Make it easy',
                    to: withSession(d, s.id, ({ fmt: _f, ...x }) => ({ ...x, type: 'easy' })),
                  };
        out.sessions[s.id] = { text, ...(fix ? { fix } : {}) };
      } else if (cl.kind === 'legs-same-day') {
        const fix = gymFix(d, s.day, s.day);
        out.sessions[s.id] = {
          text: `Legs the same day as this ${lowerFirst(sessionName(s))}.`,
          ...(fix ? { fix } : {}),
        };
      }
    }
    // A new runner (R9, EX): no hard run in the first six weeks.
    if (lvl === 'new')
      for (const s of p.fixed)
        if (!out.sessions[s.id] && s.act === 'run' && isHard(s))
          out.sessions[s.id] = {
            text: 'New runners usually keep every run easy for the first 6 weeks.',
            fix: { label: 'Make it easy', to: withSession(d, s.id, ({ fmt: _f, ...x }) => ({ ...x, type: 'easy' })) },
          };
  }
  // Race plans 6a, E2 (R10): a run left out of the suggested week, said on the day it would have taken, with the day
  // to turn on that would take it.
  if (d.cardio === 'yes' && d.cardioWay === 'suggest' && d.cardioActs?.length) {
    const t = todayNow(),
      p = draftCardio(d, t),
      w = weekPlan({ plan: p, date: t, legs: draftLegsDays(d), longest: longestFor(t) });
    for (const x of w.r10 ?? []) {
      const add = x.add,
        on = d.cardioDays,
        to: ExDraft | null = add != null && on ? { ...d, cardioDays: [...on, add].sort() } : null,
        // The fix only when that day takes every run left out (one fix, and it works).
        works =
          !!to && !weekPlan({ plan: draftCardio(to, t), date: t, legs: draftLegsDays(to), longest: longestFor(t) }).r10;
      out.days[x.day] = {
        text:
          p.runLevel === 'some'
            ? `No run suggested on ${dayFull(x.day)}: it would make three run days in a row.`
            : `No run suggested on ${dayFull(x.day)}: it would sit next to ${dayFull(x.next)}’s run.`,
        ...(to && works && add != null ? { fix: { label: `Add ${dayFull(add)} to your days`, to } } : {}),
      };
    }
  }
  // Sessions a week.
  if (d.cardio === 'yes' && d.cardioWay === 'suggest') {
    const n = suggestNotes(d),
      fixed = suggestFixed(d).length;
    if (n.capped)
      out.perWeek = {
        text: `${n.capped}.`,
        ...(d.cardioDays ? { fix: { label: 'Turn every day on', to: { ...d, cardioDays: null } } } : {}),
      };
    else if (n.missing) {
      const more = (n.shown ?? 0) + 1;
      out.perWeek = {
        text: n.missing,
        ...(more <= 6 ? { fix: { label: `Make it ${more}`, to: { ...d, cardioPer: more } } } : {}),
      };
    } else if (d.cardioPer && fixed > d.cardioPer)
      out.perWeek = {
        text: `${fixed} fixed sessions, all kept.`,
        ...(fixed <= 6 ? { fix: { label: `Make it ${fixed}`, to: { ...d, cardioPer: fixed } } } : {}),
      };
  }
  // No clear day (EX: one a week): six gym days and cardio on the seventh. A note, never a block.
  if (!out.gym && d.gym && d.cardio === 'yes' && pl) {
    const busy = new Set(pl.days);
    for (const x of cardioDaysOf(d)) busy.add(x);
    if (busy.size === 7) out.gym = { text: 'No clear day in your week.' };
  }
  return out;
}
/** The days the cardio set up so far takes (walks aside: a walk leaves a day clear). */
function cardioDaysOf(d: ExDraft): number[] {
  const t = todayNow();
  if (d.cardioWay === 'suggest') {
    if (!d.cardioActs?.length) return [];
    return weekPlan({ plan: draftCardio(d, t), date: t, legs: draftLegsDays(d) })
      .sessions.filter((s) => s.act !== 'walk')
      .map((s) => s.day);
  }
  if (d.cardioWay !== 'own') return [];
  const p = { ...listPlan(d), fixed: d.cardioList ?? [] };
  return weekPlan({ plan: p, date: t, legs: draftLegsDays(d) })
    .sessions.filter((s) => s.act !== 'walk')
    .map((s) => s.day);
}
/** As many days as workouts asked for (review, 15 Dec): cut, or made up by repeating the split's days in turn, each
 *  with a key of its own. Days lettered A, B… go on with the next letter ("Full body 3" alternates two sessions over
 *  three days, so a third day is "Full body C", as A: readiness R17); other names get a number ("Push (2)"). */
export function ownDays(days: readonly OwnDay[], n: number): OwnDay[] {
  if (!days.length) return [];
  const stem = /^(.+) A$/.exec(days[0]?.name ?? '')?.[1],
    letter = (i: number): string => String.fromCharCode(65 + i),
    lettered = !!stem && n <= 26 && days.every((d, j) => d.name === `${stem} ${letter(j)}`);
  return Array.from({ length: n }, (_, i) => {
    const d = days[i % days.length] as OwnDay,
      round = Math.floor(i / days.length);
    return {
      ...d,
      key: `own${i + 1}`,
      name: !round ? d.name : lettered ? `${stem} ${letter(i)}` : `${d.name} (${round + 1})`,
      items: d.items.map((x) => ({ ...x })),
    };
  });
}
/** Race plans 6a: re-running set-up keeps a goal plan in place ("Train for something"): its runs come from the goal,
 *  and the sessions set up here are its other sessions. */
const keepGoal = (cur: CardioPlan | null, p: CardioPlan): CardioPlan =>
  cur?.goal && !p.goal
    ? { ...p, own: true, goal: cur.goal, fixed: p.fixed.filter((x) => x.act !== goalAct(cur.goal?.dist ?? '5k')) }
    : p;
/** Set-up's suggested week is the plan as it is, so nothing is saved (no history entry, review 17 Dec): with a goal
 *  plan in place, as the goal keeps it (keepGoal; review: it is own then, so an unchanged re-run wrote it again). */
export function sameSuggested(cur: CardioPlan | null, want: CardioPlan | null): boolean {
  if (!want || !cur || (cur.own && !cur.goal)) return false;
  return JSON.stringify(cleanCardio(keepGoal(cur, want))) === JSON.stringify(cleanCardio(cur));
}
/** Saves Your week's filled-in answers (fillExercise): the lifting (built for its length, on the preview's days), the
 *  days you could train, and the cardio plan (suggested, or your own week of set sessions, or none). Unchanged parts
 *  write nothing, so passing back through changes nothing (review, 17 Dec). */
function saveExercise(f: ExDraft): Outcome {
  const base = answersNow(),
    gym = f.gym === true,
    tr = { ...trainerOf(f), ...(f.liftMins ? { length: f.liftMins } : {}) },
    split = !gym ? null : f.split === 'own' ? ownBase(f) : f.split,
    snap = snaps.exercise as ExDraft | undefined,
    // The workouts as saved are kept when the answers that build them are as they came back (review: a rebuild would
    // drop the person's swaps and their own split).
    keepGym = !!snap && alike(gymPart(fillExercise(snap)), gymPart(f)),
    weekdays = gym && f.gymDays && f.gymDays.length === f.lifts ? f.gymDays : undefined;
  const o = keepGym
    ? weekdays && exerciseOf(cfg()).plan?.split?.weekdays.join() !== weekdays.join()
      ? exCh.setGymDays(weekdays)
      : done
    : setUpExercise({
        ...base,
        lifts: gym ? (f.lifts ?? 0) : 0,
        ...(gym ? { trainer: tr } : {}),
        split,
        ...(weekdays ? { weekdays } : {}),
        ...(gym && f.liftMins ? { length: f.liftMins } : {}),
        // Steps are picked in Habits, after every area: a first run's save leaves them off until then; Exercise set up
        // on its tab, or opened again, leaves them as they are.
        steps: needsSetup('exercise') && inFlow() ? 0 : base.steps,
        className: '',
        classes: 0,
      });
  if (!o.ok) return o;
  if (f.avail) plan.setTrainDays(f.avail);
  if (f.stretch != null) A.setStretchEnd(f.stretch);
  // Home-kit plan: what there is at home, kept for Settings and "Home workout today".
  if (gym && f.place === 'home' && f.kit) exCh.setHomeKit(f.kit, f.dbMax ?? null);
  const t = todayNow(),
    cur = exerciseOf(cfg()).plan?.cardio ?? null,
    sets = quickSets(f),
    list = sets ? (f.cardioList ?? []) : [],
    extra = sets ? (f.cardioExtra ?? []) : [],
    sports = (f.cardioActs ?? []).filter(isSport);
  let want: CardioPlan | null = null;
  if (sports.length) want = fillCardio(f, t);
  else if (list.length || extra.length) {
    // Your own week of set sessions: the run answer only with a run in it (bug 10).
    const {
        runAns: _a,
        runLevel: _l,
        runFrom: _f,
        rw: _r,
        days: _d,
        longDay: _ld,
        noLong: _nl,
        extra: _x,
        ...from
      } = cur ?? defaultCardio(t),
      runs = list.some((x) => x.act === 'run');
    want = {
      ...(runs && f.cardioRun ? withRunAnswer(from as CardioPlan, f.cardioRun, t, f.cardioRunFor) : from),
      own: true as const,
      fixed: structuredClone(list),
      perWeek: Math.max(1, list.length),
      acts: list.length ? [...new Set(list.map((x) => x.act))] : from.acts,
      ...(extra.length ? { extra: structuredClone(extra) } : {}),
    } as CardioPlan;
  }
  const same = want
    ? want.own
      ? !!cur?.own && !cur.goal && JSON.stringify(cleanCardio(want)) === JSON.stringify(cleanCardio(cur))
      : sameSuggested(cur, want)
    : !cur;
  if (!same) {
    const c = want ? exCh.saveCardio(want.own ? want : keepGoal(cur, want), t) : exCh.saveCardio(null, t);
    if (!c.ok) return c;
  }
  if (keepGym || !gym || !split) return gym && !keepGym && weekdays ? syncGym(weekdays) : o;
  return weekdays ? syncGym(weekdays) : o;
}
/** The planner's gym blocks onto the split's days just saved (C5; nothing when they match or Your week has none). */
const syncGym = (weekdays: number[]): Outcome =>
  exerciseOf(cfg()).plan?.split?.weekdays.length === weekdays.length ? exCh.setGymDays(weekdays) : done;

/* ---------- Nutrition ---------- */
/** The calculator's result for the answers so far, from the sex given in About you; null until it can work it out. */
/** Cardio sessions a week in the exercise plan, if any. */
const cardioNow = (): number => exerciseOf(cfg()).plan?.cardio?.perWeek ?? 0;
/** Exercise sessions a week from the Exercise step (owner, 18 Dec: the calculator never asks again what Exercise
 *  answered): gym workouts and cardio sessions, or null when Exercise isn't planned. */
export function planSessions(): { n: number; s: Sessions } | null {
  if (!areaOn('exercise') || needsSetup('exercise')) return null;
  const n = Math.max(0, cfg().settings.lifts) + cardioNow();
  return n > 0 ? { n, s: sessionsOf(n) } : null;
}
/** Whether the person lifts weights, for protein: workouts a week in the plan (Exercise is set up first). */
export const liftsNow = (): boolean => liftsOn();
export function calcResult(d: DietDraft): Suggested | null {
  const sex = cfg().settings.sex;
  if (!sex || !d.age || !d.height || !d.weight || !d.day || d.sessions == null || !d.aim) return null;
  return suggestTargets({
    sex,
    age: d.age,
    height: d.height,
    weight: d.weight,
    day: d.day,
    sessions: d.sessions,
    aim: d.aim,
    pace: d.pace ?? null,
    lifts: liftsNow(),
    // No "Lose" under 18 or under BMI 18.5 (noloss.ts).
    hold: noLossNow(),
    // Moderate protein (Meal preferences, 21 Dec): protein at 0.8 g per kg.
    moderate: moderateOn(),
  });
}
/** Nutrition's pages (onboarding redesign, 20 Dec; Fable's review S6, S7): the main page, then for "Work them out"
 *  the calculator as three pages (your height and weight, your day, your weight) and your targets. */
export type DietPage = 'diet-main' | 'calc-body' | 'calc-day' | 'calc-aim' | 'calc-result';
/** The calculator is asked: Track macros, worked out. */
export const calcAsked = (d: DietDraft): boolean => d.food === 'mfp' && d.targets === 'calc';
export function dietGaps(page: DietPage, d: DietDraft): Gap[] {
  const { g, add } = gapList();
  if (page === 'diet-main') {
    if (!d.diet) add('diet', 'What do you eat?', 'Choose what you eat');
    if (!d.allergens) add('allergens', 'Allergies', 'Choose your allergies, or None');
    // Never skipped quietly: suggestions would offer what someone is allergic to.
    else if (d.allergens.length && loadIdeaPrefs(cfg()).readOnly) add('allergens', 'Allergies', IDEAS_READ_ONLY);
    if (!d.food) add('food', 'How you’ll log food', 'Choose how you’ll log food');
    // "Tick it's done" asks nothing about calories or protein (owner, 18 Dec).
    if (d.food === 'mfp') {
      if (!d.targets)
        add('targets', 'A daily goal for calories and protein', 'Choose a calorie and protein goal, or No goal');
      else if (d.targets === 'own') {
        if (!(d.kcal && d.kcal > 0 && d.protein && d.protein > 0))
          add(d.kcal && d.kcal > 0 ? 'protein' : 'kcal', 'Calories and protein', 'Enter your calories and protein');
        else {
          // Calorie floors (17 Dec): refused under the floor; under the lowest suggested, asked once for that number.
          const sex = cfg().settings.sex,
            r = kcalRuleNow(),
            c = kcalCheck(d.kcal, sex, r);
          if (c === 'stop') add('kcal', 'Calories', kcalStopText(sex, r));
          else if (c === 'check' && d.kcalOk !== d.kcal) add('kcal', 'Calories', kcalCheckText(d.kcal, sex, r));
        }
      }
    }
  }
  if (page === 'calc-body') {
    if (!d.age) add('born', 'Born', 'Choose your month and year of birth');
    if (!d.height || !d.weight) add('body', 'Height and weight', 'Enter your height and weight');
    if (d.age && d.age < 18)
      add('born', 'Born', 'The calculator is for adults. Enter your own numbers or choose No targets');
    else if (d.age && d.age > 100) add('born', 'Born', 'Check your age');
    // Everything answered and still no answer: the numbers don't work out.
    if (!g.length && !dietGaps('calc-day', d).length && !dietGaps('calc-aim', d).length && !calcResult(d))
      add('body', 'Height and weight', 'Check your height and weight');
  }
  if (page === 'calc-day') {
    if (!d.day) add('day', 'Your day, mostly', 'Choose what your day is mostly');
    if (d.sessions == null) add('sessions', 'Exercise sessions a week', 'Choose your exercise sessions a week');
  }
  if (page === 'calc-aim') {
    if (!d.aim || (d.aim === 'lose' && noLossFor(noLossNow(), d)))
      add(
        'aim',
        'Your weight',
        noLossFor(noLossNow(), d) ? 'Choose Keep steady or Gain' : 'Choose Lose, Keep steady or Gain',
      );
    else if (!(d.pace && pacesFor(d.aim).includes(d.pace)) && pacesFor(d.aim).length)
      add('pace', 'How fast?', 'Choose how fast');
  }
  if (page === 'calc-result') {
    if (d.keep === undefined)
      add('keep', 'Keep your height and weight', 'Choose whether to keep your height and weight');
    // Weigh-ins (owner, 20 Dec): asked with the calculator only.
    if (!d.weigh) add('weigh', 'Weigh-ins', 'Choose how often you weigh in');
  }
  return g;
}
export const dietProblem = (d: DietDraft): string | null => areaGaps('diet', d)[0]?.problem ?? null;
/** The slim first run's two Nutrition pages: "What you eat" (diet, allergies) and "Your targets" (height, weight, day
 *  to day, aim; the targets shown). */
export type QuickDietPage = 'food-what' | 'food-targets';
/** The full answers a slim first run's Nutrition stands for: Track macros, worked out, at the first pace the aim offers
 *  (Gentle, Slow), height and weight kept; weigh-ins as they are (as unanswered on the full pages). */
/** The calculator is for adults up to 100 (dietGaps calc-body): outside that, Your targets offers what the full pages
 *  do for those ages, your own numbers or No goal. */
export const calcOutOfAge = (d: Pick<DietDraft, 'age'>): boolean => d.age != null && (d.age < 18 || d.age > 100);
export function quickDiet(d: DietDraft): DietDraft {
  const paces = pacesFor(d.aim);
  // Under 18 or over 100: the goal as chosen here (own numbers, or No goal), never the calculator.
  if (calcOutOfAge(d))
    return { ...d, food: 'mfp', targets: d.targets === 'own' || d.targets === 'none' ? d.targets : null };
  return {
    ...d,
    food: 'mfp',
    targets: 'calc',
    // The sessions a week Exercise planned, as the full pages follow them (DietStep), so a change there carries on.
    sessions: planSessions()?.s ?? d.sessions,
    // Height and weight were typed on the page: kept, so Settings can work the targets out again from them.
    keep: true,
    pace: d.pace && paces.includes(d.pace) ? d.pace : (paces[0] ?? null),
  };
}
export function quickDietGaps(page: QuickDietPage, d: DietDraft): Gap[] {
  if (page === 'food-what') return dietGaps('diet-main', { ...d, food: 'meals' });
  const q = quickDiet(d);
  // Outside the calculator's ages: the goal, and own numbers as the full pages check them (floors included).
  if (calcOutOfAge(d)) return dietGaps('diet-main', q);
  return [...dietGaps('calc-body', q), ...dietGaps('calc-day', q), ...dietGaps('calc-aim', q)];
}
function saveDiet(d0: DietDraft): Outcome {
  // "Tick it's done" (owner, 18 Dec): no calorie or protein goal is kept.
  const d: DietDraft = d0.food === 'meals' ? { ...d0, targets: 'none' } : d0;
  const base = answersNow(),
    r = d.targets === 'calc' ? calcResult(d) : null,
    t =
      d.targets === 'own'
        ? { kcal: d.kcal ?? 0, protein: d.protein ?? 0, carbs: 0, fat: 0, fibre: 0 }
        : r
          ? { kcal: r.kcal, protein: r.protein, carbs: r.carbs, fat: r.fat, fibre: r.fibre }
          : { kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0 };
  // Weigh-ins on a chosen day (16 Dec): weight tracking on for every day or once a week; never leaves no weigh-in days.
  // Asked with the calculator only (owner, 20 Dec): otherwise they stay as they are.
  const weigh = calcAsked(d) ? (d.weigh ?? null) : null;
  if (weigh && weigh !== 'never' && !cfg().settings.track.weight) plan.setTrack({ weight: true });
  // Settings → Units (16 Dec), filled in from the units picked for height and weight here.
  if (d.targets === 'calc' && (d.hUnit || d.wUnit)) {
    const u = unitsNow();
    plan.setUnits({ ...u, ...(d.hUnit ? { h: d.hUnit } : {}), ...(d.wUnit ? { w: d.wUnit } : {}) });
  }
  const o = setUpDiet({
    ...base,
    ...t,
    weighDays: weigh ? (d.weighDays ?? daysFor(weigh)) : base.weighDays,
    ...(d.diet ? { diet: d.diet } : {}),
    track: { ...base.track, food: d.food ?? 'meals', kcal: d.targets !== 'none' },
    // The calculator's own answer needs no "Use anyway?"; own numbers only as confirmed (17 Dec).
    ...(r ? { kcalOk: r.kcal } : d.kcalOk === undefined ? {} : { kcalOk: d.kcalOk }),
  });
  if (!o.ok) return o;
  // Born (17 Dec): asked here only for a plan made before About you asked; set once.
  if (d.targets === 'calc' && d.born) plan.setBorn(d.born);
  // The calculator's answers (17 Dec): kept when "Keep your height and weight?" is answered Yes (owner, 20 Dec: asked,
  // nothing set); own numbers or none keep nothing, and clear what an earlier calculation kept.
  const sex = cfg().settings.sex;
  if (r && d.keep === true && sex && d.age && d.height && d.weight && d.day && d.sessions != null && d.aim)
    plan.setCalc(
      keptOf(
        {
          sex,
          age: d.age,
          height: d.height,
          weight: d.weight,
          day: d.day,
          sessions: d.sessions,
          aim: d.aim,
          pace: d.pace ?? null,
        },
        undefined,
        cfg().settings.born ?? d.born ?? undefined,
      ),
    );
  else if (!snaps.diet || !alike(targetPart(snaps.diet as DietDraft), targetPart(d))) plan.setCalc(null);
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
/** What one subject is missing, if anything. */
export function subjectProblem(x: SubjectDraft): string | null {
  if (!x.name.trim()) return 'Enter what you are studying';
  if (!x.target) return 'Choose a target: a day, a week or a month';
  if (!(x.mins > 0))
    return `Choose your study time ${x.target === 'daily' ? 'a day' : x.target === 'weekly' ? 'a week' : 'a month'}`;
  if (x.target === 'daily' && !x.days.length) return 'Choose the days you study';
  return null;
}
/** Days and times (26 Dec): a study time is asked, optional, when a subject has study days (optional, so someone who
 *  already plans their week is never held up on Study by it). */
export const studyTimeAsked = (d: StudyDraft): boolean =>
  timesMode() && d.subjects.some((x) => x.target === 'daily' && x.days.length > 0);
export function studyGaps(d: StudyDraft): Gap[] {
  if (!d.subjects.length)
    return [{ q: 'subjects', label: 'What are you studying?', problem: 'Add what you are studying' }];
  return d.subjects.flatMap((x) => {
    const p = subjectProblem(x),
      name = x.name.trim() || 'A subject';
    return p ? [{ q: 'subjects', label: name, problem: `${name}: ${p}` }] : [];
  });
}
export const studyProblem = (d: StudyDraft): string | null => studyGaps(d)[0]?.problem ?? null;
function saveStudy(d: StudyDraft): Outcome {
  const was = (snaps.study as StudyDraft | undefined)?.subjects ?? [];
  const o = setUpSubjects(
    d.subjects.map((x) => ({
      ...(x.id ? { id: x.id } : {}),
      // Passed through as it came back: left exactly as it is (review: a plan's own minutes each day are kept).
      ...(x.id && was.some((y) => y.id === x.id && alike(y, x)) ? { same: true } : {}),
      name: x.name,
      target: x.target ?? 'weekly',
      mins: x.mins,
      days: x.target === 'daily' ? x.days : [],
      exam: x.exam,
    })),
    d.gone,
    undefined,
    // Days and times: each study day at the time (study after a workout on a gym day); Just the days: as it is.
    studyTimeAsked(d) ? (d.time ?? '') : undefined,
  );
  if (!o.ok) return o;
  // The plans' ids go into the draft, so opening Study again from the last look changes them rather than adds more.
  keepDraft('study', {
    subjects: d.subjects.map((x, i) => {
      const id = o.ids?.[i];
      return id ? { ...x, id } : x;
    }),
    gone: [],
    ...(d.time ? { time: d.time } : {}),
  });
  return o;
}

/* ---------- Your week ---------- */
/** Your week: sleep and work (onboarding redesign, 20 Dec: the gym's days and time are asked in Exercise, and a
 *  session's length comes from the workouts). */
export function weekGaps(d: WeekDraft): Gap[] {
  const { g, add } = gapList();
  if (!d.wake) add('wake', 'Wake up', 'Choose when you wake up');
  if (!d.bed) add('bed', 'Go to bed', 'Choose when you go to bed');
  if (d.works === null) add('works', 'Do you work set hours?', 'Choose whether you work set hours');
  else if (d.works) {
    const w = cleanWork(d.work),
      p = w && !(w.mode === 'same' && !w.week.some(Boolean)) ? workProblem(w) : 'Add your work hours';
    if (p) add('work', 'Work hours', p);
  }
  return g;
}
export const weekProblem = (d: WeekDraft): string | null => weekGaps(d)[0]?.problem ?? null;
/** The gym's length for Your week's gym blocks: as given, else from the workouts (owner, 20 Dec: not asked). */
const gymMinsOf = (d: WeekDraft): number =>
  d.gymMins ?? (liftsNow() ? (lengthChoice(cfg().order.map((k) => cfg().workouts[k]?.mins ?? 0)) ?? 60) : 0);
function saveWeek(d: WeekDraft): Outcome {
  return setUpPlanner({
    wake: d.wake,
    bed: d.bed,
    workDays: [],
    workStart: '',
    workEnd: '',
    // The split's days as they are now (they are set in Exercise).
    gymDays: splitGymDays().length ? splitGymDays() : d.gymDays,
    gymWeekday: d.gymTime,
    gymWeekend: d.gymTime,
    gymMins: gymMinsOf(d),
    work: d.works ? d.work : fromBlocks({}),
  });
}
/** Exercise saved with a gym time (onboarding redesign, 20 Dec): Your week's gym blocks take it. Your week still to
 *  set up: its answers keep it for then. Set up already: its gym blocks move to it, the rest as it is. */
function carryGymTime(d: ExDraft): Outcome {
  const t = d.gym && d.gymTime ? d.gymTime : '';
  if (!t || !areaOn('planner') || !liftsNow()) return done;
  if (needsSetup('planner')) {
    keepDraft('planner', { ...draftOf('planner'), gymTime: t });
    return done;
  }
  if (t === plannedGymTime()) return done;
  const pf = plannerFrom(cfg().schedule),
    w = workNow(cfg());
  // No gym blocks yet (Days and times, 26 Dec): their length from the workouts, as Your week's set-up does. No work is
  // assumed: a week without Work blocks gets none from plannerFrom's starting work days.
  return setUpPlanner({
    ...pf,
    workDays: hasWorkBlocks(cfg().schedule) ? pf.workDays : [],
    gymDays: splitGymDays(),
    gymWeekday: t,
    gymWeekend: t,
    gymMins: pf.gymMins > 0 ? pf.gymMins : gymMinsOf(weekDraft()),
    work: w,
  });
}

/* ---------- Next and Don't plan ---------- */
/** One change, then another only when the first worked. */
const then = (o: Outcome, f: () => Outcome): Outcome => (o.ok ? f() : o);
type AnyDraft = ExDraft | DietDraft | StudyDraft | WeekDraft;
/** What is missing from an area's answers, or null when Next can save them. */
export function problemOf(area: SetupArea, d: AnyDraft): string | null {
  // The page system (20 Dec): the first of the area's pages' gaps.
  return areaGaps(area, d)[0]?.problem ?? null;
}
/** Next: saves an area's answers (all of it, or none if a part is refused) and moves on. Returns what is missing or
 *  why it couldn't be saved, or null. */
export function saveArea(area: SetupArea, d: AnyDraft): string | null {
  const bad = problemOf(area, d);
  if (bad) return bad;
  // Opened from what is saved and nothing changed: nothing is saved (no rebuild, no history entry).
  const snap = snaps[area];
  if (snap && alike(snap, d)) {
    if (editing === area) {
      editing = null;
      fineFromSettings = false;
    }
    settle();
    if (started && !inFlow()) last = true;
    emit();
    return null;
  }
  // Review of C12–C16: a new save asks the last look's question again.
  if (area === 'exercise') bothNow = false;
  // The slim first run (23 Dec): the short pages' answers saved as the full answers they stand for.
  const quick = quickNow(),
    ex = area === 'exercise' ? fillExercise(d as ExDraft) : null;
  const back = snapshot(['cfg']),
    o = ex
      ? then(saveExercise(ex), () => carryGymTime(ex))
      : area === 'diet'
        ? saveDiet(quick ? quickDiet(d as DietDraft) : (d as DietDraft))
        : area === 'study'
          ? saveStudy(d as StudyDraft)
          : saveWeek(d as WeekDraft);
  if (!o.ok) {
    back();
    return o.problem;
  }
  // Your training week's split: kept with the plan when it was picked with Change and is the one saved.
  if (ex) plan.setSplitPick(ex.splitPick && ex.split === ex.splitPick ? ex.splitPick : '');
  // Study keeps its own draft, with the new plans' ids (saveStudy).
  if (area !== 'study') keepDraft(area, d as never);
  // Exercise opens again from what was saved (so an unchanged pass writes nothing); the slim run's Nutrition too.
  if (quick || area === 'exercise') quickKept.add(area);
  dropStored(area);
  if (editing === area) {
    editing = null;
    fineFromSettings = false;
  }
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
  dropStored(area);
  delete pageAt[area];
  if (editing === area) editing = null;
  fineFromSettings = false;
  settle();
  emit();
}
