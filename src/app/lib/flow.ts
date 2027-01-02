// First run phase 1 (owner's decisions, 15 Dec 16:29; Fable's first-run review): straight after About you, one set-up
// flow through the areas chosen, in the order Exercise → Nutrition → Study → Your week, then a last look at the week.
// There is no Later. Every question starts unanswered (a draft held here, never written to the plan) and Next says
// what is missing; each area is saved on Next through the change Settings makes, and the flow carries on at the first
// area still to set up, so closing the app part-way resumes there. Only new plans go through it (areas still to set
// up, marked by the first run): an import, a plan already in use, or an area switched on later never does.
import {
  GOAL_DISTS,
  GOAL_WORDS,
  type Goal,
  goalAct,
  type GoalAct,
  type GoalDist,
  MIN_FROM,
  MIN_RUNS,
} from '../../shared/model/goalplan.ts';
import { loadGoals, weeksOf } from '../../shared/model/goals.ts';
import { kcalCheck, kcalCheckText, kcalStopText } from './kcalfloor.ts';
import { aimOffered, kcalRuleNow, noLossFor, noLossNow, recompNow } from './noloss.ts';
import { moderateOn } from './foodprefs.ts';
import { fmtDist, unitsNow } from './units.ts';
import { type Allergen, ALLERGENS } from '../../shared/model/prefs.ts';
import type { Diet } from '../../shared/model/prefs.ts';
import { cleanAnswers, type Answers, minsWords, recommend } from '../../shared/model/trainer.ts';
import { cleanKit, type Equip, hasNeed, type HomeKit, type Length, OLD_HOME_KIT } from '../../shared/model/library.ts';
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
import { openOnStart, placeFirstWeek } from '../../shared/model/firstweek.ts';
import {
  goalKeyDays,
  planKeyDays,
  lengthChoice,
  inSessionOrder,
  placeInDays,
  sessionsAhead,
  splitLegs,
  untimedGym,
} from '../../shared/model/gymdays.ts';
import type { Block, Cfg, Habit, HabitStart, SetupArea } from '../../shared/model/types.ts';
import { notSetUp, START, STARTS } from './habitstarts.ts';
import { cleanWork, fromBlocks, noWork, workOn, workProblem, type WorkHours } from '../../shared/model/work.ts';
import { clearOfWork, spreadDaysOff, workBusy } from '../../shared/model/shiftfit.ts';
import { ROTA_FIT_FROM, rotaDays } from '../../shared/model/rotaweek.ts';
import * as exCh from './changes/exercise.ts';
import * as A from './actions.ts';
import { AREA_NAME, areaOn, liftsNow as liftsOn, needsSetup, setupOf } from './areas.ts';
import * as plan from './changes/plan.ts';
import { MAX_HABITS } from '../../shared/limits.ts';
import { chooseSplit, exerciseOf, legsInWeek } from '../../shared/model/exerciseplan.ts';
import { answersNow as mealAnswers, setAllergens } from './diet.ts';
import { answersNow, setUpDiet, setUpExercise, setUpPlanner, setUpSubjects } from './changes/setup.ts';
import { commit, dated } from './changes/dated.ts';
import { done, type Outcome } from './changes/outcome.ts';
import { cfg, fingerprint, save, snapshot } from './docs.ts';
import { emit } from './events.ts';
import {
  AIM,
  type Aim,
  DAY,
  addMins,
  type DayKind,
  keptOf,
  PACE,
  type Pace,
  pacesFor,
  proteinKg,
  proteinPerKg,
  hasWorkBlocks,
  plannerFrom,
  plannerStart,
  SESSIONS,
  type Sessions,
  sessionsOf,
  type Suggested,
  suggestTargets,
  wakeBed,
} from './setup.ts';
import { go, PAGES, toast, ui } from './ui.ts';
import { lsDel, lsGet, lsPut, SETUP_DRAFT, SETUP_QUICK } from './storage.ts';
import { ageFrom, ageNow } from './born.ts';
import { addD, DN, dayFull, dow, fmtD, hm, pad, today as todayNow } from '../../shared/model/dates.ts';
import {
  cleanWeekend,
  timeOnDay,
  timesWords,
  type WeekTimes,
  weekAndWeekend,
  weekendDay,
} from '../../shared/model/weektimes.ts';
import { activeGym, blocksFor, isWorkout, nextUpAt } from './plan.ts';
import { daysOffIn, firstWeekLine, gymAskedOn, workFitOn } from './dated.ts';
import { cardioMins, type Placed, placeDay } from './planner.ts';
import { lookMonday, lookStart } from './lastlook.ts';
import {
  type Activity,
  type CardioExtra,
  type CardioPlan,
  type CardioSession,
  cleanCardio,
  cleanExtra,
  cleanSession,
  cleanUsual,
  defaultCardio,
  hardBudget,
  isHard,
  isSport,
  keepMoves,
  takesCardioTime,
  cardioAtOn,
  goalWeekend,
  perOf,
  type LegsDay,
  loadsLegs,
  longActOf,
  isExtraAct,
  MAX_EXTRA_SESSIONS,
  type Per,
  perTotal,
  type Planned,
  sessionName,
  cardioNotes,
  type Sport,
  type Usual,
  weekPlan,
  eventsLater,
  toSuggested,
  type AbilityAct,
  newAtSomething,
} from '../../shared/model/cardio.ts';
import { type RunAnswer, stageFor } from '../../shared/model/runwalk.ts';
import {
  BREAK_Q,
  type Exp,
  expFromPlan,
  expGap,
  expGaps,
  expLevel,
  expOf,
  expTitle,
  ingOf,
  nowQ,
  todayQ,
  withExp,
} from '../../shared/model/experience.ts';
import { daysFor, type WeighFreq, weighFreq } from './weighins.ts';
import { workNow } from './workplan.ts';
import { cardioWeekOf, goalWeekNow, keptPlanOn, longestFor, longestOf } from './exercise.ts';
import {
  type Aim as GoalAim,
  aimReason,
  type Choice,
  type GoalAnswers,
  type GoalMade,
  goalOf,
  goalProblem,
  fromOk as goalFromOk,
  STARTER_WHY,
  starterOf,
} from '../../shared/model/goaldraft.ts';
import { backWeeks, newerOf } from '../../shared/model/experience.ts';
import { buildSplit, OLDER } from '../../shared/model/splits.ts';
import { studyPlans } from './studyplans.ts';
import { areaGaps, ctxNow, pageGaps, pagesOf, registryOf } from './pages.ts';
import { type FoodPick, pickOf, trackOf } from './foodlog.ts';
import { eatsNow } from './eats.ts';
import { MAX_PLANS, monthOf, monthShare, placedMins, weekShares } from '../../shared/model/studyplans.ts';

/** The order the areas are set up in (set-up audit W5, C2, F4, 1 Jan): Your day first, straight after the areas page,
 *  so every time asked after it (the gym's, cardio's, study's) is fitted round waking, bedtime and work; then the order
 *  of About you and the tabs. */
export const FLOW: readonly SetupArea[] = ['planner', 'exercise', 'diet', 'study'];
/** The areas this first run sets up, in order: Your day for anyone planning Exercise, Study or Habits (firstrun.ts). */
export const flowAreas = (): SetupArea[] => FLOW.filter((a) => areaOn(a));
/** A new plan still being set up by its first run: an area chosen and not set up yet. An area switched on later is
 *  set up with its card instead (`flow` is only set by a first run). */
export const inFlow = (): boolean => !!setupOf().flow && FLOW.some((a) => needsSetup(a));
/** Every area set up (or dropped): the flow is over, and the plan stops being a first run's. */
function settle(): void {
  // Habits still to come (Your day and Habits alone, set-up audit C2): the flow ends, and the plan starts, when they
  // are done (endHabitsSetup).
  if (setupOf().flow && !FLOW.some((a) => needsSetup(a)) && !habitsDue()) {
    plan.endFlow();
    if (started) last = true;
    endQuick();
  }
}

/* ---------- the slim first run (owner, 23 Dec: "plan first, fine-tune later") ---------- */
// A new plan's first run shows a few combined pages (lib/pages.ts, `quick`); everything it doesn't ask comes from the
// rules the full pages use (quickFill, quickDiet). Your week stays as picked: off in a new plan, so Today is as it
// would have been for the same picks; it can be switched on in Settings. The full pages stay as Fine-tune: Your first week's
// Change links and the areas' Settings pages open them (openArea, fineTune). Only a first run started on this phone as
// the slim one shows it (the marker below): one part-way through the full first run carries on as it was.
const quickMarked = (): boolean => lsGet(SETUP_QUICK) === '1';
/** About you's Create my plan: the first run about to start is the slim one. */
export function startQuick(): void {
  lsPut(SETUP_QUICK, '1');
}
export function endQuick(): void {
  lsDel(SETUP_QUICK);
}
/** The slim first run is under way: its pages show in place of the full ones. */
export const quickNow = (): boolean => (quickMarked() && inFlow()) || (quickEdit && editing === 'diet' && !inFlow());
/** Food changed after set-up (walkthrough N6): set-up's own two pages again, from what was saved, unless the targets
 *  are the person's own numbers (the full pages keep those). */
let quickEdit = false;
const quickDietOk = (): boolean => {
  const s = cfg().settings;
  return s.track.food === 'meals' || !!(s.calc || s.worked) || !(s.kcal > 0 || s.protein > 0);
};
/** Changed after set-up with height and weight not kept, and nothing that works the targets out changed: the targets
 *  stay as they are, so height and weight aren't asked (walkthrough N6). Nothing changed means the same way of
 *  tracking (Tick meals or not), the same aim and pace, no day to day picked (it opens blank when not kept) and no
 *  sessions a week picked (asked only without Exercise's plan; review S2). Tick meals keeps its protein target the
 *  same way (review S1). */
export function keptTargets(d: DietDraft): boolean {
  const s = cfg().settings,
    meals = d.food === 'meals';
  return (
    !inFlow() &&
    quickNow() &&
    !s.calc &&
    !!s.worked &&
    meals === (s.track.food === 'meals') &&
    !d.height &&
    !d.weight &&
    d.aim === s.worked.aim &&
    (meals ||
      ((d.pace ?? null) === (s.worked.pace ?? null) && d.day == null && (!!planSessions() || d.sessions == null)))
  );
}
/** The one line under height and weight when they are asked again after set-up, or null: with targets worked out,
 *  or Tick meals with Lose fat, build muscle's protein (review S1). */
export function bodyWhy(d: DietDraft): string | null {
  const s = cfg().settings;
  return !inFlow() &&
    quickNow() &&
    !s.calc &&
    (d.food !== 'meals' || d.aim === 'recomp') &&
    !keptTargets(d) &&
    !(d.height && d.weight)
    ? 'Your height and weight weren’t kept, so they’re asked again to work out new targets.'
    : null;
}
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
  /** Your day opened from Your first week by a time set there (review of O2): Back on its page goes back there. */
  dayFromLook = false;
/** What the flow shows now: an area, the habits pages (Habits ticked, 28 Dec: after the areas, before the last look),
 *  the last look, or nothing (Today). */
export function flowView(): SetupArea | 'habits' | 'last' | 'areas' | null {
  if (areasAgain) return 'areas';
  if (editing && areaOn(editing)) return editing;
  if (inFlow()) {
    started = true;
    return flowAt();
  }
  if (habitsDue() || habitsAgain || habitsWalk) return 'habits';
  return last ? 'last' : null;
}
/** Set-up is on screen (as flowView, without changing anything): its sheets only set things up, and nothing from
 *  them ticks or starts anything for today (Tom, 30 Dec). */
export const setupShown = (): boolean =>
  areasAgain || (!!editing && areaOn(editing)) || inFlow() || habitsDue() || habitsAgain || habitsWalk || last;

/* ---------- the areas page again (set-up audit C1, 1 Jan) ---------- */
// Back on the first set-up page opens "What should Slancio plan?" again, with the areas as the plan has them; Next
// there switches areas on and off (as Settings › What you track does) and the flow carries on at the first area still
// to set up. Your day follows: on for anyone planning Exercise, Study or Habits (firstrun.ts), off for Nutrition alone.
let areasAgain = false;
export type AreaPicks = { exercise: boolean; diet: boolean; study: boolean; habits: boolean };
export function openAreas(): void {
  areasAgain = true;
  emit();
}
/** Back on the areas page: the page it came from, nothing changed. */
export function closeAreas(): void {
  areasAgain = false;
  emit();
}
export const areasPicked = (): AreaPicks => ({
  exercise: areaOn('exercise'),
  diet: areaOn('diet'),
  study: areaOn('study'),
  habits: cfg().settings.track.habits,
});
/** Next on the areas page: null when saved, else what to say. */
export function saveAreas(p: AreaPicks): string | null {
  if (!Object.values(p).some(Boolean)) return 'Choose at least one';
  const was = areasPicked();
  for (const a of ['exercise', 'diet', 'study'] as const)
    if (was[a] !== p[a]) {
      if (!p[a]) {
        dropStored(a);
        delete drafts[a];
        delete pageAt[a];
      }
      A.setArea(a, p[a]);
    }
  if (was.habits !== p.habits) {
    plan.setTrack({ habits: p.habits });
    if (p.habits) plan.habitsToSetUp();
  }
  const day = p.exercise || p.study || p.habits;
  if (areaOn('planner') !== day) A.setPlanner(day);
  areasAgain = false;
  editing = null;
  emit();
  return null;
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
  openGap = null;
  // Your week with a list of days still blank (G5 follow-up: a plan saved before them): never a made-up week, but the
  // page asking for that list, its gap said (Back there still goes where Your week's would).
  const blank = area === 'exercise' && at === 'ex-preview' ? missingDays(draftOf('exercise')) : null;
  if (blank) {
    if (fineStart === at) fineStart = blank.page;
    at = blank.page;
    openGap = { area, ...blank };
  }
  editing = area;
  quickEdit = area === 'diet' && !inFlow() && quickDietOk();
  // Set-up's pages start at their own first page; Back from the next area (its 'last') at their last, Your targets
  // (review S3: it skipped to What you eat).
  if (quickEdit && at === LAST) at = 'food-targets';
  else if (quickEdit && !at.startsWith('food-')) at = 'food-what';
  dayFromLook = false;
  lookPage = null;
  walkEnd = null;
  pageAt[area] = at;
  emit();
}
/** The page an area was opened at from Your first week (its "rest of next week" row): Back there goes back to Your
 *  first week, not to the page before it (re-check follow-up). */
let lookPage: { area: SetupArea; page: string } | null = null;
export function openFromLook(area: SetupArea, at: string, until?: string): void {
  walkBack = false;
  openArea(area, at);
  lookPage = { area, page: pageAt[area] ?? at };
  if (until) walkEnd = { area, page: until };
}
/** A Change row that stands for several pages (review R1): they are walked in order, Next on each until `page`, the
 *  last, whose button saves. */
let walkEnd: { area: SetupArea; page: string } | null = null;
/** Whether a page after this one in a Change row's walk is still to come (its button is Next, not Save). */
export function changeWalking(area: SetupArea, d: unknown): boolean {
  if (walkEnd?.area !== area || editing !== area) return false;
  const ps = pagesOf(area, d),
    i = ps.findIndex((p) => p.key === pageOf(area, d)),
    end = ps.findIndex((p) => p.key === walkEnd?.page);
  return i >= 0 && end > i;
}
/** Cardio's Change on Your first week (review R1): Cardio, Your cardio goal when it shows, then Your cardio week. */
export const changeCardio = (): void => openFromLook('exercise', 'ex-cardio', 'ex-cardio-week');
/** Food's Change on Your first week (review R1): What you eat, then Your targets (calories and the aim). */
export const changeFood = (): void => openFromLook('diet', 'food-what', 'food-targets');
/** Fine-tune from Nutrition's Settings page (23 Dec): its full pages, from what is saved; Back on the first page and
 *  saving go back to Settings. (Exercise opens set-up's own pages instead: editExercise.) */
export function fineTune(area: 'diet'): void {
  if (!areaOn(area) || needsSetup(area)) return;
  fineFromSettings = true;
  fineStart = null;
  replaceOk = false;
  openArea(area);
}
/** Settings › Exercise (Your week, D8: no Fine-tune for Exercise): each row opens Exercise's pages at its own page,
 *  from what is saved; Back on that page goes back to Settings, and Save (on any page) saves from there. */
export function editExercise(at: ExPage, until?: ExPage): void {
  if (!areaOn('exercise') || needsSetup('exercise')) return;
  delete drafts.exercise;
  delete snaps.exercise;
  quickKept.delete('exercise');
  fineFromSettings = true;
  fineStart = at;
  replaceOk = false;
  openArea('exercise', at);
  // A row standing for several pages (Cardio, review R1): Next until `until`, whose button saves.
  if (until) walkEnd = { area: 'exercise', page: until };
}
/** The page a Settings row opened Exercise at: Back there goes back to Settings. */
let fineStart: string | null = null;
/** A gap to say as a page opens (G5 follow-up: Your week sent to a blank list's page), taken once. */
let openGap: { area: SetupArea; page: ExPage; gap: Gap } | null = null;
export function takeOpenGap(area: SetupArea): { page: ExPage; gap: Gap } | null {
  if (openGap?.area !== area) return null;
  const { page, gap } = openGap;
  openGap = null;
  return { page, gap };
}
/** The page asking for a list of days still blank (G5): the days you could lift with weight training, else the days
 *  you could do cardio with a run, ride, swim or row; null when both are given. Your week is never shown without them. */
export function missingDays(d: ExDraft): { page: ExPage; gap: Gap } | null {
  if (d.gym && !(d.liftAvail ?? []).length) {
    const gap = liftGaps(d)[0];
    if (gap) return { page: 'ex-lift-week', gap };
  }
  if (sportsOf(d).length && !(d.cardioAvail ?? []).length)
    return {
      page: 'ex-cardio-week',
      gap: { q: 'cardio-avail', label: CARDIO_DAYS, problem: 'Choose the days you could do cardio' },
    };
  return null;
}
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
  // Sets taken off for the physio's entries (batch G) are the app's, not a change by hand: read with them back.
  const items = (x: typeof c): unknown =>
    x.order.map((k) => (x.workouts[k]?.items ?? []).map(({ px, ...e }) => ({ ...e, sets: e.sets + (px ?? 0) })));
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
/** A page of Exercise opened from a Settings row (item 5, 31 Dec): one button, Save. Nutrition's Fine-tune keeps Next
 *  and Save, as it walks its pages (review M3, 1 Jan). */
export const oneSave = (area: SetupArea, d?: unknown): boolean =>
  fineFromSettings && area === 'exercise' && editing === area && !(d !== undefined && changeWalking(area, d));
/** Back from Fine-tune's first page: Settings, nothing saved. */
/** The Settings page closing a page opened from Settings shows (persona round 2, item 11): "Exercise", "Nutrition",
 *  or the hub. */
export const closeTo = (): string => (ui.settings && ui.morePage ? PAGES[ui.morePage] : undefined) ?? 'Settings';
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
    // Your week with a list of days still blank (G5 follow-up): that list's page instead, its gap said.
    const blank = area === 'exercise' && nx.key === 'ex-preview' ? missingDays(d as ExDraft) : null;
    if (blank) {
      goPage(area, blank.page);
      return blank.gap;
    }
    goPage(area, nx.key);
    return null;
  }
  return saveFrom(area, d);
}
/** Next on the tab (Your week D9, an area switched on later): as nextFrom; once the last page has set the area up,
 *  "{Area} is set up" with Undo and the next area, as its card said. */
export function tabNext(area: SetupArea, d: unknown): Gap | null {
  const back = snapshot(['cfg']),
    g = nextFrom(area, d);
  if (!g && !needsSetup(area)) A.setUpToast(area, back);
  return g;
}
/** An area opened from the last look (the flow is over): Save saves it from any page. */
export const fromLast = (area: SetupArea): boolean => editing === area && !inFlow() && !walkBack;
export const saveAndSee = (area: SetupArea, d: unknown): Gap | null => saveFrom(area, d);
/** Back from a page: the page before in the area; on its first page, the area before (at its last page); null when
 *  there is nothing before (About you is never gone back to: the profile is saved). */
export function backOf(
  area: SetupArea,
  d: unknown,
):
  | { k: 'page'; key: string }
  | { k: 'area'; area: SetupArea }
  | { k: 'close' }
  | { k: 'look' }
  | { k: 'areas' }
  | null {
  const ps = pagesOf(area, d),
    i = ps.findIndex((p) => p.key === pageOf(area, d));
  // Opened from a Settings row: Back on that row's page goes back to Settings.
  if (fineFromSettings && editing === area && fineStart && ps[i]?.key === fineStart) return { k: 'close' };
  if (lookPage?.area === area && editing === area && ps[i]?.key === lookPage.page && fromLast(area))
    return { k: 'look' };
  const before = i > 0 ? ps[i - 1] : undefined;
  if (before) return { k: 'page', key: before.key };
  if (fineFromSettings && editing === area) return { k: 'close' };
  if (dayFromLook && editing === area) return { k: 'look' };
  // Opened from Your first week (its Times or a Change row): back there, not to the area before (item 5, 31 Dec).
  if (fromLast(area)) return { k: 'look' };
  const prev = backFrom(area);
  // The first set-up page: the areas page again (set-up audit C1); walking back from Your first week, back there.
  return prev ? { k: 'area', area: prev } : inFlow() ? { k: 'areas' } : walkBack ? { k: 'look' } : null;
}
/** Back to Your first week from Your day opened by a time set, nothing saved (it stays to set up). */
export function backToLook(): void {
  if (editing) delete pageAt[editing];
  walkBack = false;
  editing = null;
  dayFromLook = false;
  lookPage = null;
  emit();
}
/** Your week's note when it shows the usual week from next Monday, not this week (persona round 2, item 4): "Usual
 *  week, from Mon 4 Jan"; null when it shows this week. */
export function usualFrom(t = todayNow()): string | null {
  const mon = lookMonday(t);
  return mon > t ? `Usual week, from ${fmtD(mon)}` : null;
}
/** Why Your first week has fewer workouts than usual (persona round 2, item 2): dated.ts firstWeekLine for its days. */
export const firstWeekWhy = (): string | null => firstWeekLine(lookStart());
/** Re-check nits (R3): the long session on another day than asked, because that day is a work day this week ("Long
 *  ride on Monday: Sunday is a work day.") or a day off that already has a workout ("…: Sunday already has a
 *  workout."), or null. */
export function longShiftNote(
  sessions: readonly (Planned | (CardioSession & { date: string; fixed?: boolean }))[],
  longDay: number | null | undefined,
  work: (date: string) => boolean = (x) => !!workOn(workNow(cfg()), x).shift,
  gym: (date: string) => boolean = (x) => blocksFor(x).base.some((b) => b.kind === 'gym'),
): string | null {
  if (longDay == null) return null;
  const long = sessions.find((s) => s.type === 'long' && !s.fixed && s.act !== 'class');
  if (!long || dow(long.date) === longDay) return null;
  const asked = addD(long.date, ((longDay + 6) % 7) - ((dow(long.date) + 6) % 7));
  const why = work(asked) ? 'is a work day' : gym(asked) ? 'already has a workout' : '';
  return why ? `${sessionName(long)} on ${dayFull(dow(long.date))}: ${dayFull(longDay)} ${why}.` : null;
}
/** Your first week's Your day row (review: Tom's row had no work hours): the work pattern in a few words, "work Mon to
 *  Fri 09:00–17:30" (the hours when every work day has the same), "rota, 4 on 4 off", or '' with none. */
export function dayWorkWords(w: WorkHours = workNow(cfg())): string {
  if (w.mode === 'rota')
    return w.rota?.kind === 'onoff'
      ? `rota, ${w.rota.on} on ${w.rota.off} off`
      : `rota, ${w.rota?.weeks.length ?? 2} weeks`;
  if (w.mode === 'weekly') return 'work changes every week';
  const order = [1, 2, 3, 4, 5, 6, 0],
    on = order.filter((d) => !!w.week[d]);
  if (!on.length) return '';
  const at = on.map((d) => order.indexOf(d)),
    run = at.length >= 3 && at.every((x, i) => i === 0 || x === (at[i - 1] as number) + 1),
    days = run ? `${DN[on[0] as number]} to ${DN[on.at(-1) as number]}` : on.map((d) => DN[d]).join(', '),
    first = w.week[on[0] as number],
    same = on.every((d) => w.week[d]?.s === first?.s && w.week[d]?.e === first?.e);
  return same && first ? `work ${days} ${first.s}–${first.e}` : `work ${days}`;
}
/** Review R3: Your first week's sessions that work moved from the time asked, a line each, as Today has them
 *  ("Friday: the workout moves to 15:00, clear of work."). */
export function firstShiftNotes(t = todayNow()): string[] {
  const start = lookStart(t),
    out: string[] = [];
  // The days Your first week lists: from the start to that Sunday.
  for (let i = 0; i < 7 - ((dow(start) + 6) % 7); i++) {
    const x = addD(start, i);
    if (!workFitOn(x)) continue;
    const gym = blocksFor(x).base.find((b) => b.kind === 'gym'),
      asked = gymAskedOn(x);
    if (gym?.s && asked && gym.s !== asked)
      out.push(`${dayFull(dow(x))}: the workout moves to ${gym.s}, clear of work.`);
    for (const p of placeDay(x))
      if (p.cardio?.at && p.s && p.s !== p.cardio.at)
        out.push(`${dayFull(dow(x))}: the ${midLine(p.label)} moves to ${p.s}, clear of work.`);
  }
  // The long session moved off a work day (re-check nit).
  const long = longShiftNote(
    (cardioWeekOf(start)?.sessions ?? []).filter((s) => s.date >= start),
    exerciseOf(cfg()).plan?.cardio?.longDay,
  );
  if (long) out.push(long);
  return out;
}
/** Review R2: a cardio session the first week has on another day than the usual week, because its usual day had gone
 *  before the start ("Wednesday had gone, so this week’s easy run is on Friday."); null when none moved. */
export function firstCardioWhy(t = todayNow()): string | null {
  const start = lookStart(t),
    mon = lookMonday(t);
  if (mon <= start) return null;
  const own = (w: ReturnType<typeof cardioWeekOf>) => (w?.sessions ?? []).filter((s) => !s.fixed),
    first = own(cardioWeekOf(start)).filter((s) => s.date >= start),
    usual = own(cardioWeekOf(mon)),
    name = (s: { date: string } & Parameters<typeof sessionName>[0]) => midLine(sessionName(s)),
    // That weekday's date in the first week.
    was = (x: { date: string }) => addD(mon, ((dow(x.date) + 6) % 7) - 7),
    out: string[] = [],
    used = new Set<string>();
  for (const f of first) {
    const n = name(f);
    if (usual.some((u) => name(u) === n && dow(u.date) === dow(f.date))) continue;
    // Its usual day this week, gone before the start, or the start day once its time had gone.
    const u = usual.find(
      (x) =>
        name(x) === n &&
        !used.has(x.date) &&
        (was(x) < start || (was(x) === start && !first.some((y) => y.date === start))),
    );
    if (!u) continue;
    used.add(u.date);
    out.push(
      `${was(u) < start ? `${dayFull(dow(u.date))} had gone` : `${dayFull(dow(u.date))}’s time had gone`}, so this week’s ${n} is on ${dayFull(dow(f.date))}.`,
    );
  }
  return out.length ? out.join(' ') : null;
}
/** The last look's "Go to Today". */
export function finishFlow(): void {
  // Start: the plan starts now, so nothing at a time already gone today is planned (first-week fix, 31 Dec).
  plan.markStarted();
  lsDel(SETUP_DRAFT);
  endQuick();
  editing = null;
  fineFromSettings = false;
  dayFromLook = false;
  pageAt = {};
  last = false;
  started = false;
  go('today');
  emit();
}
/* ---------- C15: the last look ---------- */
/** The programme's settings set-up chose quietly (batch D, Tom's review item 19): the workouts' real length as built,
 *  the easier week and how long the training runs ("about 55 to 60 min · easier week every 5th · ongoing"). */
function programmeWords(): string {
  const c = cfg(),
    split = exerciseOf(c).plan?.split,
    mins = c.order.map((k) => c.workouts[k]?.mins ?? 0).filter((m) => m > 0),
    tr = loadGoals(c.goals).goals.training,
    weeks = tr.kind === 'dated' ? weeksOf(tr) : 0;
  return [
    mins.length ? minsWords([Math.min(...mins), Math.max(...mins)]) : '',
    split ? `easier week every ${split.cadence + 1}th` : '',
    weeks ? `${weeks} ${weeks === 1 ? 'week' : 'weeks'}` : 'ongoing',
  ]
    .filter(Boolean)
    .join(' · ');
}
/** The last look's Exercise line (C15): the gym split with its programme's settings (batch D), then the cardio ("Push,
 *  pull, legs, 3 days · about 55 to 60 min · easier week every 5th · ongoing · Cardio: 3 sessions a week", "Cardio:
 *  your own week, 4 sessions"), and the day runs start when it's later. */
export function exerciseLine(t = todayNow()): string {
  const { gym, cardio } = exerciseParts(t);
  return [gym, cardio ? `Cardio: ${cardio}` : ''].filter(Boolean).join(' · ') || 'Nothing planned';
}
/**
 * The cardio in one line, the same on the Settings hub, Settings › Exercise's Cardio row and Your first week
 * (walkthrough C15): the sessions the plan gives each week, then the person's own fixed ones by name and day. "Swim · 2
 * a week, plus Club swim Thu"; "Cycle 2, Swim 1 a week"; "Walking · 3 a week"; "Run · 3 a week" for a goal plan's week.
 */
export function cardioWords(t = todayNow()): string {
  const c = exerciseOf(cfg()).plan?.cardio;
  if (!c) return '';
  const days = (ds: readonly number[]): string =>
      ds.length === 7
        ? 'every day'
        : [1, 2, 3, 4, 5, 6, 0]
            .filter((d) => ds.includes(d))
            .map((d) => DN[d])
            .join(', '),
    walks = (c.extra ?? []).filter((x) => x.act === 'walk').reduce((n, x) => n + x.days.length, 0),
    own = (c.extra ?? [])
      .filter((x) => x.act !== 'walk')
      .map((x) => `${x.act === 'other' || x.name ? sessionName(x) : midLine(sessionName(x))} ${days(x.days)}`),
    // A name the person gave stays as typed ("Club swim Thu"); with none, the session is said as theirs, by its
    // activity ("your Swim, Thu", review nit: "plus swim Thu" read as one of the plan's). Your own week's are all
    // yours: by name and day as before ("easy run Tue").
    fixed = c.fixed
      .filter((x) => !x.any)
      .map((x) =>
        x.name
          ? `${x.name} ${DN[x.day]}`
          : c.own
            ? `${midLine(sessionName({ ...x, fixed: true }))} ${DN[x.day]}`
            : `your ${sessionName({ ...x, fixed: true })}, ${DN[x.day]}`,
      ),
    sports = c.acts.filter(isSport);
  let main = '';
  let mine = [...fixed, ...own];
  if (c.goal) {
    const n = goalWeekNow(t)?.n ?? c.goal.days.length;
    main = `${ACT_NAME[goalAct(c.goal.dist) as Sport]} · ${n} a week`;
  } else if (c.own) {
    const sessions = c.fixed.filter((x) => isSport(x.act) || x.act === 'class');
    // Your own week: walks alone are walking; else its sessions, by name and day.
    main = sessions.length ? '' : walks ? `Walking · ${walks} a week` : '';
    mine = [...fixed, ...own];
    if (!main && mine.length) return mine.join(', ').replace(/^./, (x) => x.toUpperCase());
  } else if (c.per && Object.keys(c.per).length > 1) {
    main = `${(Object.keys(ACT_NAME) as Sport[])
      .filter((a) => c.per?.[a] != null)
      .map((a) => `${ACT_NAME[a]} ${c.per?.[a]}`)
      .join(', ')} a week`;
  } else {
    const n = Math.max(1, c.perWeek - c.fixed.length);
    main = `${sports.map((a) => ACT_NAME[a]).join(', ') || 'Cardio'} · ${n} a week`;
  }
  return [main, mine.length ? `plus ${mine.join(', ')}` : ''].filter(Boolean).join(', ');
}
/** Your first week's Weights and Cardio rows (set-up audit C16, 1 Jan): exerciseLine's two parts, the cardio's without
 *  "Cardio:" ("training for a 10k · 3 sessions a week"). */
export function exerciseParts(t = todayNow()): { gym: string; cardio: string } {
  const c = cfg(),
    s = c.settings,
    ex = exerciseOf(c).plan,
    id = ex?.split?.id,
    cardio = ex?.cardio,
    gym =
      s.lifts > 0
        ? [
            id && id !== 'own'
              ? SPLITS[id].name
              : `${s.lifts} ${s.lifts === 1 ? 'workout' : 'workouts'} a week · Your own`,
            programmeWords(),
          ]
            .filter(Boolean)
            .join(' · ')
        : '';
  let cl = '';
  if (cardio) {
    const others = cardio.fixed.length + (cardio.extra ?? []).reduce((k, x) => k + x.days.length, 0),
      g = cardio.goal;
    if (g) {
      // Train for something, chosen from Your first week (Tom's review, 28 Dec): what for and when, and the week's
      // sessions: a run (ride, swim or row) on each of the goal's days, and any others kept beside it (review 3).
      const n = g.days.length + others,
        what = GOAL_WORDS[g.dist].replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());
      cl = `training for a ${what}${g.date ? `, ${fmtD(g.date)}` : ''} · ${n} ${n === 1 ? 'session' : 'sessions'} a week`;
    } else {
      // A suggested week: its sessions as the week really has them (point 6, 30 Dec: a run the plan leaves out isn't
      // counted), in the first week with runs in it. Your own week: its sessions as listed.
      const mon = lookMonday(cardio.runStart && cardio.runStart > t ? cardio.runStart : t),
        n = cardio.own
          ? others
          : weekPlan({
              plan: cardio,
              date: mon,
              legs: legsInWeek(cfg(), mon, ex),
              longest: longestFor(mon),
            }).sessions.filter((x) => !isExtraAct(x.act)).length;
      // One story with Settings (walkthrough C15): the plan's sessions, plus the person's own by name.
      cl = cardioWords(t) || `${n} ${n === 1 ? 'session' : 'sessions'}${cardio.own ? '' : ' a week'}`;
    }
    if (cardio.runStart && cardio.runStart > t) cl += `, runs from ${fmtD(cardio.runStart)}`;
  }
  return { gym, cardio: cl };
}
/** Your first week's first line (set-up audit C16, mockup firstweek.png): why the week is short when it starts after
 *  Monday ("It’s Thursday evening, so this week is a short one. Your usual week starts Monday."). */
export function weekLead(t = todayNow(), hour = new Date().getHours()): string {
  const start = lookStart(t);
  if (dow(start) === 1) return 'Everything here can be changed later.';
  const part = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
  return start === t
    ? `It’s ${dayFull(dow(start))} ${part}, so this week is a short one. Your usual week starts Monday.`
    : `Your plan starts on ${dayFull(dow(start))}, so this week is a short one. Your usual week starts Monday.`;
}
/** "From Monday, every week" on Your first week (C16): the usual week in a few lines, from Your week itself (one
 *  source): the weights days, each cardio session with its day and time, and set sessions. */
export function usualWeekLines(t = todayNow()): string[] {
  if (!areaOn('exercise') || needsSetup('exercise')) return [];
  const w = previewWeek(draftOf('exercise'), t).days,
    gym = w.filter((x) => x.items.some((i) => i.cls === 'g')).map((x) => DN[x.day]),
    each = (cls: 'c' | 's') =>
      w.flatMap((x) =>
        x.items
          // Walks every day would fill the box: Your week itself shows them.
          .filter((i) => i.cls === cls && i.pill !== 'Walk')
          .map((i) => {
            const parts = i.line.split(' · '),
              at = parts.find((p) => /^\d\d:\d\d$/.test(p)),
              what = cls === 'c' ? (parts[0] ?? '').toLowerCase() : i.pill;
            return [DN[x.day], what, at].filter(Boolean).join(' ');
          }),
      );
  return [
    gym.length ? `Weights ${gym.join(' · ')}` : '',
    each('c').length ? `Cardio: ${each('c').join(' · ')}` : '',
    each('s').length ? `Set: ${each('s').join(' · ')}` : '',
  ].filter(Boolean);
}
/** Back from Your first week (C16): to the habits when they are planned, else the last area's last page. */
export function backFromLook(): void {
  // Walking back through set-up (walkthrough N10): each page's Back goes on to the one before, as in set-up, and
  // never straight back here (it bounced between the last page and Your first week).
  walkBack = true;
  if (cfg().settings.track.habits) {
    habitsWalk = true;
    habitsAt = 'list';
    emit();
    return;
  }
  const a = flowAreas().at(-1);
  if (a) openArea(a, 'last');
}
/** Back from Your first week, walking back through set-up's pages (walkthrough N10). */
let walkBack = false,
  habitsWalk = false;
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
/** Whether the cardio plan as saved can take a goal (Train for something; persona round 2, item 6): a cardio plan with
 *  a run, ride, swim or row (a suggested week, a goal already, or your own week with one), and not a run/walk starter
 *  with nothing else (H2). Never for weights only. */
export function goalFits(): boolean {
  const c = exerciseOf(cfg()).plan?.cardio;
  return !!c && !eventsLater(c) && (!!c.goal || !c.own || c.fixed.some((x) => isSport(x.act)));
}
/** "What do you want to plan?": Weight training or Cardio ticked or unticked. */
export function pickPlan(d: ExDraft, k: 'gym' | 'cardio'): ExDraft {
  if (k === 'gym') return { ...d, gym: d.gym !== true };
  return { ...d, cardio: d.cardio === 'yes' ? 'no' : 'yes' };
}
export function _resetFlowForTest(): void {
  bar = null;
  walkBack = false;
  habitsWalk = false;
  quickEdit = false;
  openGap = null;
  lookPage = null;
  walkEnd = null;
  bothNow = false;
  editing = null;
  fineFromSettings = false;
  last = false;
  started = false;
  dayFromLook = false;
  habitsAt = null;
  habitsAgain = false;
  replaceOk = false;
  fineStart = null;
  quickKept = new Set();
  endQuick();
  areasAgain = false;
  drafts = {};
  snaps = {};
  pageAt = {};
}

/* ---------- habits (owner, 28 Dec: the corrected habits set-up) ---------- */
// Habits ticked on "What should Slancio plan?": after the areas, two pages. "Which habits?" picks ready-made starts (or
// the person's own, added on the habit sheet); Next saves each pick as a plain daily habit with nothing filled in and
// goes to "Your habits", where each is set up on the habit sheet, or left as it is. Next there ends
// the habits pages (setup.habits, kept with the plan, so a reload comes back to them).
/** Habits still to set up: ticked, still on, and its pages not finished. */
export const habitsDue = (): boolean => !!setupOf().habits && cfg().settings.track.habits;
/** The habits page left on; null after a reload (L2, 31 Dec): "Your habits" once Which habits?'s Next has saved a
 *  start, else "Which habits?" (an own habit added from its sheet is saved at once, so it doesn't count). */
let habitsAt: 'pick' | 'list' | null = null,
  /** Your habits opened again from Your first week's Habits row (Tom's review, 28 Dec): Next or Back goes back. */
  habitsAgain = false;
/** Your habits was opened again from Your first week: Back from Which habits? goes back there. */
export const habitsFromLook = (): boolean => habitsAgain;
/** Your first week's Habits row: Change opens Your habits again, over the last look. */
export function openHabitsAgain(): void {
  walkBack = false;
  habitsWalk = false;
  habitsAgain = true;
  habitsAt = 'list';
  emit();
}
/** Which habits page shows. */
export const habitsPage = (): 'pick' | 'list' => habitsAt ?? (pickedStarts().size ? 'list' : 'pick');
/** The area before the habits pages, for Back on "Which habits?" (none when Habits was the only tick). */
export const habitsBackTo = (): SetupArea | null => flowAreas().at(-1) ?? null;
/** Back: "Your habits" goes to "Which habits?"; "Which habits?" to the last area. */
export function habitsBack(): void {
  if (habitsPage() === 'list') {
    habitsAt = 'pick';
    emit();
    return;
  }
  if (habitsAgain) {
    habitsAgain = false;
    emit();
    return;
  }
  habitsWalk = false;
  const a = habitsBackTo();
  if (a) openArea(a, 'last');
}
/** Habits that "Which habits?" shows as the person's own (no set-up start: own ones, and Yoga from Settings). */
export const ownHabits = (): Habit[] => cfg().habits.filter((h) => !h.start || !STARTS.includes(h.start));
/** The starts picked as "Which habits?" opens: those already saved. */
export const pickedStarts = (): Set<HabitStart> =>
  new Set(cfg().habits.flatMap((h) => (h.start && !ownHabits().includes(h) ? [h.start] : [])));
/** "Which habits?"'s Next: each start picked and not saved yet is added with nothing filled in, every day (they are
 *  daily, Tom's review, 28 Dec); a start or own habit taken off is removed. Checked whole first. Then "Your habits".
 *  Nothing picked: Habits goes off. */
export function savePicks(starts: ReadonlySet<HabitStart>, own: ReadonlySet<string>): string | null {
  const c = cfg(),
    mine = ownHabits(),
    kept = c.habits.filter((h) => (mine.includes(h) ? own.has(h.k) : !!h.start && starts.has(h.start))),
    adds = [...starts].filter((s) => !c.habits.some((h) => h.start === s && !mine.includes(h)));
  // Nothing picked (owner, 28 Dec): Habits is switched off, and set-up carries on.
  if (!kept.length && !adds.length) {
    for (const h of c.habits) plan.removeHabit(h.k);
    plan.setTrack({ habits: false });
    // The first run ends here as finishing does (re-review, 28 Dec): an area switched on later gets its card.
    plan.endHabitsSetup();
    endQuick();
    habitsAt = 'pick';
    habitsAgain = false;
    // After a reload too (L2, 31 Dec): Your first week next, when there were areas to set up.
    if (flowAreas().length) last = true;
    emit();
    return null;
  }
  if (kept.length + adds.length > MAX_HABITS) return plan.HABITS_FULL;
  for (const h of c.habits) if (!kept.includes(h)) plan.removeHabit(h.k);
  // In the order picked (set-up audit M14: they listed in the other order).
  for (const s of adds) {
    const info = START[s],
      o = plan.addHabit({
        label: info.l,
        t: 'tick',
        goal: null,
        start: s,
        ...(info.routine ? { routine: info.routine } : {}),
      });
    if (!o.ok) return o.problem;
  }
  habitsAt = 'list';
  emit();
  return null;
}
/** "Which habits?"'s Next with nothing picked (set-up audit C17): pick one, or skip Habits (its own button). */
export const picksProblem = (n: number): string | null => (n ? null : 'Pick a habit, or skip Habits');
/** "Which habits?"'s Skip Habits: Habits goes off, as nothing picked did. */
export const skipHabits = (): string | null => savePicks(new Set(), new Set());
/** A habit picked on "Which habits?" and not set up yet (set-up audit C17): Next on "Your habits" says which, and
 *  stays, rather than put a half-made habit live. Null when every one is set up. */
export function habitsLeft(): string | null {
  const left = cfg()
    .habits.filter(notSetUp)
    .map((h) => h.label);
  if (!left.length) return null;
  const names = left.length > 1 ? `${left.slice(0, -1).join(', ')} and ${left.at(-1)}` : left[0];
  return `Set up ${names}, or go back and take ${left.length > 1 ? 'them' : 'it'} off`;
}
/** "Your habits"'s Next: the habits pages are done. Then the last look, or Today (Habits the only tick). The last look
 *  follows after a reload on the habits pages too (L2, 31 Dec), not only when the areas were saved since. */
export function finishHabits(): string | null {
  habitsAgain = false;
  habitsWalk = false;
  walkBack = false;
  plan.endHabitsSetup();
  if (!inFlow()) endQuick();
  if (flowAreas().length) last = true;
  habitsAt = 'pick';
  emit();
  return null;
}

/* ---------- drafts: the answers so far, kept on this phone until saved (owner, 19 Dec) ---------- */
/** Where you train (19 Dec: Gym or Home; "Both" trained exactly as Gym, so it went). */
export type Place = 'gym' | 'home';
export interface ExDraft {
  /** "What do you want to plan?" (owner, 27 Dec): Weight training, Cardio or both, nothing picked until picked. */
  gym?: boolean;
  /** Weight training sessions a week (D1): exactly this many; 3 (or the most the experience allows) until changed. */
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
  /** Your training week's split line (review of 26 Dec): a split picked with Change. A split saved before is no pick
   *  unless it was kept as one (fillExercise). */
  splitPick?: SplitKey | null;
  /** The gym days in session order as swapped on Your week's preview (D5), kept while daysKey still matches; else
   *  placed in the days you could lift (fillExercise). */
  gymDays?: number[] | null;
  /** C6: a layout offered when the split can't be placed (nothing fits), as picked: which offer, and the split and
   *  workouts a week it replaced, so the offers stay on screen and can be changed. */
  gymOffer?: { pick: string; was: SplitKey | 'own'; lifts: number } | null;
  /** "Start time" (26 Dec; "Workout time" until batch D), carried to Your week's gym blocks. ''
   *  until picked, and optional (point 3b, 30 Dec): none is any time that day. */
  gymTime?: string;
  /** "Different time at weekends" (point 3, 30 Dec), asked with a Saturday or Sunday workout: null while it is off (the
   *  weekends take the Start time); on, the "Weekend start time", '' until picked (none: any time those days). */
  gymTimeWeekend?: string | null;
  /** "Cardio start time" (batch D): the time planned cardio starts (the plan's `at`); '' is none
   *  set: any time that day (point 7, 30 Dec). */
  cardioTime?: string;
  /** Its "Different time at weekends" (31 Dec, as the gym's), asked with a planned cardio day on a Saturday or Sunday:
   *  null while off; on, the "Weekend start time" (the plan's `atWeekend`), '' until picked (none: any time then). */
  cardioTimeWeekend?: string | null;
  /** Cardio, the other half of "What do you want to plan?": "yes" when picked; unpicked adds nothing. Steps moved to
   *  Habits (owner, 18 Dec). */
  cardio?: 'yes' | 'no' | null;
  /** A suggested week (a sport picked) or your own week of set sessions, as fillExercise works it out. */
  cardioWay?: 'own' | 'suggest' | null;
  /** Your own week's sessions, as the cardio plan keeps them. */
  cardioList?: CardioSession[];
  cardioActs?: Activity[];
  /** Design B (Tom, 1 Jan): each run, ride, swim or row picked, its experience (experience.ts): the history, a break
   *  and how long you can keep going today, nothing until answered. */
  cardioExp?: Partial<Record<Sport, Exp>>;
  /** "Your cardio goal" (Tom, 1 Jan, decision 4): nothing picked to start with. Its days are the days you could do
   *  cardio (less weights and set sessions) and its long day "Long run on" (cardioLong), on Your cardio week. */
  cardioGoal?: GoalDraft | null;
  /** Cardio sessions a week (D2: set sessions not counted); not set to start with (L3, F2), at most 3 for a new runner
   *  (D11). With two or more of run, ride, swim and row picked, the counts below added up. */
  cardioPer?: number | null;
  /** Batch G (Tom's review item 7): with two or more of run, ride, swim and row picked, each one's sessions a week
   *  ("Sessions a week", one stepper each), each not set until given (L3, F2). */
  cardioPerAct?: Per;
  /** Third review S1: the saved plan has one count for several activities, fewer sessions than activities; set-up
   *  keeps it as one count (one stepper) until it is enough to share out. */
  cardioShared?: true;
  /** "Each one lasts about" (Your week, 27 Dec). */
  cardioMins?: number | null;
  /** C8: walks and Others (several days or every day at once), outside the sessions a week, in either way. */
  cardioExtra?: CardioExtra[];
  /** The cardio days as swapped on Your week's preview (D5), kept while daysKey still matches. */
  cardioDays?: number[] | null;
  /** Each activity's usual session, by time or distance: with two or more of run, ride, swim and row picked, each one's
   *  "Usual length" (batch G), optional; with one, "Each one lasts about" asks one length for all. */
  cardioUsual?: Usual;
  /** Cardio pages (onboarding redesign, 20 Dec): what is done besides runs, rides, swims and rows (never suggested:
   *  added as set sessions), in this order. */
  cardioMore?: MoreAct[];
  /** "Do you have sessions on set days?" Nothing until answered. */
  cardioSet?: 'yes' | 'no' | null;
  /** Yoga batch C (Q9): "Stretch at the end of sessions?" No (0), 5 or 10; null until answered, which is no step. */
  stretch?: 0 | 5 | 10 | null;
  /** "Days you could lift" (G5, 31 Dec), null until picked: the gym days are placed in them (fillExercise). */
  liftAvail?: number[] | null;
  /** "My days off" with a rota (set-up audit C19): each week's workouts go on that week's days off (dated.ts). */
  liftOff?: boolean;
  /** "Days you could do cardio" (G5), null until picked: cardio goes only on them, on a weights day among them only once
   *  the others are taken (fillExercise). */
  cardioAvail?: number[] | null;
  /** Your week (27 Dec, D7): "How long" ("Each workout lasts about" until batch D), in minutes; null until picked. */
  liftMins?: Length | null;
  /** Your week (D10): "A longer one on" Saturday (6) or Sunday (0), or None; null until picked. A swap on the preview
   *  moves it with the session (review, 27 Dec), so it can be any day. */
  cardioLong?: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 'none' | null;
  /** The day "A longer one on" said before a swap on the preview moved it (re-review: the line says so); cleared when
   *  the day is picked again. */
  longPicked?: 0 | 1 | 2 | 3 | 4 | 5 | 6 | null;
  /** The answers `gymDays` and `cardioDays` were swapped for on the preview (daysBasis): while they still match, the
   *  days swapped are kept; once something that places the days changes, the week is laid out again. */
  daysKey?: string | null;
}
/** Set-up's goal answers (goaldraft.ts GoalAnswers, less the days, which Your cardio week asks). `run30`: a run/walk
 *  starter's "30 minutes without stopping", the run/walk stages themselves (decision 6): no goal plan is saved. */
export interface GoalDraft {
  aim: GoalAim | null;
  dist: GoalDist | 'run30' | null;
  dated: 'date' | 'none' | null;
  date: string;
  from: string;
  newer: 'newer' | 'longer' | null;
  choice: Choice | null;
}
export const NO_GOAL_DRAFT: GoalDraft = {
  aim: null,
  dist: null,
  dated: null,
  date: '',
  from: '',
  newer: null,
  choice: null,
};
/** Cardio that is added, never suggested: walks, classes and anything else. */
export type MoreAct = 'walk' | 'class' | 'other';
export const MORE_ACTS: readonly MoreAct[] = ['walk', 'class', 'other'];
/** A usual cardio session's lengths in set-up, in minutes. */
export const CARDIO_MINS = [20, 30, 45, 60] as const;
/** "How long" each workout is (Your week, D7), in minutes. */
export const LIFT_MINS: readonly Length[] = [30, 45, 60, 75];
export interface DietDraft {
  diet: Diet | null;
  /** null: not answered; []: None. */
  allergens: Allergen[] | null;
  /** How food is tracked (batch E): one of the four answers, asked with nothing picked. */
  food: FoodPick | null;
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
  /** Body measurements (batch F, 28 Dec): ticked or not, never ticked to start; left out, the plan's stays. */
  body?: boolean;
  /** Meals a day (set-up audit M15: 4 was set, never asked): asked on What you eat, nothing picked. */
  eats?: 3 | 4 | 5 | 6 | null;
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
  /** How the days were picked, and the days (0 Sunday): a daily target's, or where a weekly or monthly one is placed
   *  (set-up audit C12). */
  preset: DayPreset | null;
  days: number[];
  exam: string;
  /** With an exam date: "Stop at the exam" or "Keep going" (set-up audit C13), nothing picked. */
  until?: 'exam' | 'on' | null;
}
export interface StudyDraft {
  subjects: SubjectDraft[];
  /** Plans this flow added and then took off again: they go when saved. */
  gone: string[];
  /** Study time (26 Dec): the time each study day starts, "HH:MM" ('' or absent: none). */
  time?: string;
  /** Its "Different time at weekends" (31 Dec, as the gym's), asked with a study day on a Saturday or Sunday: null or
   *  absent while off; on, the "Weekend start time", '' until picked (none: any time those days). */
  timeWeekend?: string | null;
}
export interface WeekDraft {
  wake: string;
  bed: string;
  works: boolean | null;
  work: WorkHours;
  gymDays: number[];
  gymTime: string;
  /** The weekends' gym time as Exercise left it (point 3): the Start time, or the Weekend start time ('' none). */
  gymTimeWeekend: string;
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
  gymTimeWeekend: null,
  cardioTime: '',
  cardioTimeWeekend: null,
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
  cardioExp: {},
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
/** Weight shown in kg or stone and pounds (set-up audit C10): switching converts and keeps the value (kept in kg). */
export function weightIn(d: DietDraft, u: 'kg' | 'st'): DietDraft {
  if (u === 'kg') return { ...d, wUnit: 'kg', st: null, lb: null };
  if (!d.weight) return { ...d, wUnit: 'st', st: null, lb: null };
  const lbs = d.weight / 0.45359237,
    st = Math.floor(lbs / 14);
  return { ...d, wUnit: 'st', st, lb: Math.round((lbs - st * 14) * 10) / 10 };
}
/** Height shown in cm or feet and inches (set-up audit C10), as weightIn: converted, the value kept (in cm). */
export function heightIn(d: DietDraft, u: 'cm' | 'ft'): DietDraft {
  if (u === 'cm') return { ...d, hUnit: 'cm', ft: null, inch: null };
  if (!d.height) return { ...d, hUnit: 'ft', ft: null, inch: null };
  const ins = d.height / 2.54,
    ft = Math.floor(ins / 12);
  return { ...d, hUnit: 'ft', ft, inch: Math.round((ins - ft * 12) * 10) / 10 };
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
  gymTimeWeekend: '',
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
  // A weekend time on its own: the weekdays have none (any time those days).
  if (setupOf().studyAtWeekend !== undefined) return '';
  const sch = cfg().schedule;
  for (const day of [1, 2, 3, 4, 5, 6, 0]) {
    const b = (sch[day] ?? []).find((x) => x.kind === 'study' && x.by === 'setup' && !!x.s);
    if (b) return b.s;
  }
  return '';
}
/** The weekdays whose study has no time though a study time is set (review S2): no room around the workouts before bed, so
 *  Your first week says so rather than making one up. Monday first. */
export function studyUnplaced(): number[] {
  const st = setupOf();
  if (!areaOn('study') || (!st.studyAt && !st.studyAtWeekend)) return [];
  const sch = cfg().schedule;
  // Only days with a time to keep (31 Dec: with a weekend time alone, the weekdays are any time, not unplaced).
  return [1, 2, 3, 4, 5, 6, 0].filter(
    (d) =>
      !!timeOnDay(st.studyAt, st.studyAtWeekend, d) &&
      (sch[d] ?? []).some((b) => b.kind === 'study' && b.by === 'setup' && !!b.p && !b.s),
  );
}
/** Each subject with no room on some of its days (final walk N1), in a line: "Chemistry isn’t planned on Tue, Thu: no
 *  room that day." Its study then isn't planned those days (dated.ts blocksFor), rather than made "any time". */
export function studyNoRoom(): string[] {
  const st = setupOf();
  if (!areaOn('study') || (!st.studyAt && !st.studyAtWeekend)) return [];
  const sch = cfg().schedule;
  return studyPlans().flatMap((p) => {
    const days = [1, 2, 3, 4, 5, 6, 0].filter(
      (d) =>
        !!timeOnDay(st.studyAt, st.studyAtWeekend, d) &&
        (sch[d] ?? []).some((b) => b.kind === 'study' && b.by === 'setup' && b.p === p.id && !b.s),
    );
    return days.length ? [`${p.name} isn’t planned on ${days.map((d) => DN[d]).join(', ')}: no room that day.`] : [];
  });
}
/** The study times as the Times row and its sheet say them, the gym's way (weektimes.ts timesWords: "19:30, weekends
 *  10:00", "at weekends 10:00"): the weekdays' with study on a weekday, the weekends' with study on a Saturday or
 *  Sunday (the study time while they have none of their own); '' with none. */
export function studyTimesWords(): string {
  const wk = studyTimeNow(),
    we = setupOf().studyAtWeekend ?? wk,
    days = new Set(
      studyPlans().flatMap((p) =>
        p.target === 'daily' ? [0, 1, 2, 3, 4, 5, 6].filter((d) => (p.days[d] ?? 0) > 0) : [],
      ),
    ),
    on = (w: boolean): boolean => [...days].some((d) => weekendDay(d) === w);
  // No study day (a weekly target only): the study time as it is.
  if (!days.size) return wk;
  return timesWords({ ...(on(false) ? { wk } : {}), ...(on(true) ? { we } : {}) });
}
/** What Your first week's Times row changes the times of. */
export type TimesTarget = 'exercise' | 'cardio' | 'study';
/** Where Your first week's Times row changes the times (review nit, 26 Dec): Exercise (the gym time, or the set
 *  sessions' times), planned cardio's on the Cardio page (29 Dec: its Cardio start time is there), and Study when a
 *  subject has study days (a weekly target has no time). Two or more: a sheet asks which. None: no Times row. */
export function timesTargets(): TimesTarget[] {
  const areas = flowAreas(),
    ex = areas.includes('exercise'),
    cardio = ex && cardioTimesAt(),
    c = exerciseOf(cfg()).plan?.cardio,
    sets = (c?.fixed ?? []).some((x) => !x.any) || (c?.extra ?? []).length > 0;
  return [
    // Exercise's own times: the gym's, or the set sessions'; with neither, still the row (its times can be added).
    ...(ex && (liftsNow() || sets || !cardio) ? ['exercise' as const] : []),
    ...(cardio ? ['cardio' as const] : []),
    ...(areas.includes('study') && studyDaysNow().length ? ['study' as const] : []),
  ];
}
/** A session's name mid-line: a plain first word lower case ("walk", "spin class"); "HIIT class" as it is. */
const midLine = (n: string): string => (/^[A-Z][a-z]/.test(n) ? n.charAt(0).toLowerCase() + n.slice(1) : n);
/** The set sessions, walks and Others with a time of their own, as Your first week names them ("football Sat 10:00",
 *  "walk Tue, Thu 07:00"); an Other's name as typed. */
export function setTimesNow(): string[] {
  const c = areaOn('exercise') ? exerciseOf(cfg()).plan?.cardio : undefined;
  return [
    // Its own name as typed ("Club swim"); with none, its activity mid-line ("swim", review W11).
    ...(c?.fixed ?? [])
      .filter((x) => !!x.at && !x.any)
      .map((x) => `${x.name ? x.name : midLine(sessionName(x))} ${DN[x.day]} ${x.at}`),
    ...(c?.extra ?? [])
      .filter((x) => !!x.at)
      .map(
        (x) =>
          `${x.act === 'other' ? sessionName(x) : midLine(sessionName(x))} ${[1, 2, 3, 4, 5, 6, 0]
            .filter((d) => x.days.includes(d))
            .map((d) => DN[d])
            .join(', ')} ${x.at}`,
      ),
  ];
}
/** The sessions in the week from `mon` that the Cardio start time is for (cardio.ts takesCardioTime), as placed: a
 *  goal's runs and your own week's among them, never a set session, class, walk or Other (review, 30 Dec). Their time
 *  is '' while none is set (point 7, 30 Dec: any time that day). */
function cardioStartSessions(mon: string): Placed[] {
  const plan = exerciseOf(cfg()).plan?.cardio;
  if (!plan || !areaOn('exercise')) return [];
  return [0, 1, 2, 3, 4, 5, 6].flatMap((i) => {
    // O5: a day kept as it was by a change saved that day reads the plan its sessions came from.
    const day = addD(mon, i),
      pl = keptPlanOn(day) ?? plan;
    return placeDay(day).filter((p) => {
      if (p.kind !== 'cardio' || !p.cardio) return false;
      // A listed session as stored (its own time, even the Cardio start time's, is its own); a suggested or goal
      // session as placed, less the Cardio start time it was given.
      const listed = pl.fixed.find((f) => f.id === p.cardio?.id),
        { at, ...s } = p.cardio;
      if (listed) return takesCardioTime(pl, listed.at ? { ...s, at: listed.at } : s);
      return (!at || at === cardioAtOn(pl, s.day)) && takesCardioTime(pl, s);
    });
  });
}
/** The planned cardio's times this week, as the gym's are said (weektimes.ts timesWords: "07:00", "07:00, weekends
 *  09:00", "at weekends 09:00"), or '': the plan's Cardio start times (cardio.ts cardioAtOn) on weekdays and at
 *  weekends, each only while the week has a session there that takes it; a one-day change (Plan week) is that day's
 *  alone (review, 31 Dec). Only times really set, never one made up (point 7). */
export function cardioTimes(): string {
  const ps = cardioStartSessions(lookMonday()),
    plan = exerciseOf(cfg()).plan?.cardio,
    at = (we: boolean): string | undefined => {
      const day = ps.map((p) => p.cardio?.day ?? 1).find((x) => weekendDay(x) === we);
      return day === undefined || !plan ? undefined : cardioAtOn(plan, day);
    },
    wk = at(false),
    // The weekend start time kept with no session at the weekend this week (walkthrough, 31 Dec), as the gym's.
    we = at(true) ?? (ps.length && plan?.atWeekend !== undefined ? plan.atWeekend : undefined);
  return timesWords({ ...(wk === undefined ? {} : { wk }), ...(we === undefined ? {} : { we }) });
}
/** The planned cardio's times as the Times row says them ("cardio 06:30"), or ''. */
export const cardioTimesNow = (): string => (cardioTimes() ? `cardio ${cardioTimes()}` : '');
/** Planned cardio the Cardio start time is for: the Times sheet's Cardio row, which opens the Cardio
 *  page (its Cardio start time is there, 29 Dec), with Add while none is set. */
export const cardioTimesAt = (): boolean => cardioStartSessions(lookMonday()).length > 0;
/** The Times row on Your first week (owner, 26 Dec): the gym time, the study time and each set session's, as the week
 *  has them ("Gym 18:00 · study 19:30 · football Sat 10:00", "Cardio 07:30"), or '' when none is set. */
export function timesNow(): string {
  const gym = liftsNow() ? gymTimesWords() : '',
    study = areaOn('study') ? studyTimesWords() : '',
    // The planned cardio (Tom's review, 28 Dec: the runs were at 09:00, the row said only the gym): at its Cardio start
    // time (batch D); none set, none said (point 7, 30 Dec: any time that day). A set session with a time of its own
    // is listed by its name below.
    cardio = cardioTimesNow();
  const t = [gym ? `Gym ${gym}` : '', cardio, study ? `study ${study}` : '', ...setTimesNow()]
    .filter(Boolean)
    .join(' · ');
  return t.charAt(0).toUpperCase() + t.slice(1);
}
/**
 * A time set on a step (31 Dec: no Plan by question; Tom: "You can leave the time blank later on"): Your day comes on,
 * as the gym time reaches the week only through it (carryGymTime). Its wake-up and bedtime are the person's to give
 * (point 4, 30 Dec: no 07:00 and 22:30 made up), so it waits to be set up: a first run asks it after the areas, Your
 * first week opens its page (saveArea), and elsewhere its card asks. A week that already has every day's own keeps
 * them, as set up. True when this switched it on.
 */
function timeSet(): boolean {
  if (areaOn('planner')) return false;
  A.setPlanner(true);
  if (needsSetup('planner') && hasWakeBed()) plan.setUpDone('planner');
  else if (needsSetup('planner')) {
    // Some days have their times (review of O2): the page opens with them, and saving them as they are keeps each
    // day's own and fills only the days without (saveWeek's fillGaps).
    const own = plannerStart(cfg().schedule),
      d = draftOf('planner');
    if ((own.wake && !d.wake) || (own.bed && !d.bed))
      keepDraft('planner', { ...d, wake: d.wake || own.wake, bed: d.bed || own.bed });
  }
  return true;
}
/** The times Exercise's answers set: the gym's ('' none; the weekends' too with a weekend workout), and whether a set
 *  session or the Cardio start time has one. */
interface ExTimes {
  gym: string;
  other: boolean;
}
function exTimes(d: ExDraft): ExTimes {
  const { wk, we } = draftGymTimes(d);
  return {
    gym: d.gym === true ? [wk, weekendGym(d) ? we : ''].filter(Boolean).join(' ') : '',
    other:
      (cardioTimeOn(d) && (!!d.cardioTime || (weekendCardio(d) && !!d.cardioTimeWeekend))) ||
      (quickSets(d) && (d.cardioList ?? []).some((x) => !!x.at)),
  };
}
/** The times Exercise had before this save: as it was opened (its snapshot), else as the plan has them. */
function exTimesBefore(): ExTimes {
  const snap = snaps.exercise as ExDraft | undefined;
  if (snap) return exTimes(snap);
  const now = gymTimesHeld(),
    kept = needsSetup('planner') ? keptGymTimes() : {},
    cardio = exerciseOf(cfg()).plan?.cardio;
  return {
    gym: [now.wk || kept.wk, now.we || kept.we].filter(Boolean).join(' '),
    other:
      !!cardio?.at ||
      !!cardio?.atWeekend ||
      !!cardio?.fixed.some((x) => !!x.at) ||
      !!cardio?.extra?.some((x) => !!x.at),
  };
}
/** A time set by this save (should-fix 1: Settings' Your day stays off otherwise): one that was blank now set, or a
 *  new gym time, which reaches the week only through Your day (carryGymTime). Any other save leaves Your day as it is. */
function exTimeSet(was: ExTimes, d: ExDraft): boolean {
  const now = exTimes(d);
  return (!!now.gym && now.gym !== was.gym) || (now.other && !was.other);
}
/** Whether every day of the week has its wake-up and bedtime (Your day's own blocks); with only some, the page opens
 *  pre-filled from them (timeSet). */
const hasWakeBed = (): boolean =>
  [0, 1, 2, 3, 4, 5, 6].every((d) => {
    const m = wakeBed(cfg().schedule[d] ?? []);
    return !!m.wake && !!m.bed;
  });
/** The gym times Your week's answers keep before it is set up: the weekdays' and the weekends' ('' none). */
function keptGymTimes(): WeekTimes {
  const d = drafts.planner ?? (storedDraft('planner') as WeekDraft | null);
  return d ? { wk: d.gymTime, we: d.gymTimeWeekend } : {};
}
/** The gym times Exercise opens with: Your day still to set up keeps any it was given (the week's blocks wait at no
 *  time); otherwise the week's own. */
function gymTimesShown(): WeekTimes {
  const now = gymTimesHeld(),
    kept = needsSetup('planner') ? keptGymTimes() : {};
  return kept.wk || kept.we ? kept : Object.keys(now).length ? now : kept;
}
/** The gym times the week has (gymTimesNow), with the weekend time kept in set-up (31 Dec) while no weekend workout
 *  is on the week to hold it: Your training week opens with it, so it isn't lost by a save. */
function gymTimesHeld(): WeekTimes {
  const now = gymTimesNow(),
    { gymAt, gymAtWeekend } = setupOf();
  return {
    ...now,
    // Review, 31 Dec: every workout at the weekend leaves the weekday time nowhere on the week but here.
    ...(now.wk === undefined && gymAt !== undefined ? { wk: gymAt } : {}),
    ...(now.we === undefined && gymAtWeekend !== undefined ? { we: gymAtWeekend } : {}),
  };
}
/** The gym times Your week has: the first weekday gym block's and the first weekend one's, Monday first. */
export function gymTimesNow(sch: Record<number, Block[]> = cfg().schedule): WeekTimes {
  const at = (we: boolean): string | undefined => {
    for (const day of [1, 2, 3, 4, 5, 6, 0]) {
      if (weekendDay(day) !== we) continue;
      const gym = (sch[day] ?? []).filter((x) => x.kind === 'gym'),
        b = gym.find((x) => !!x.s) ?? gym[0];
      if (b) return b.s;
    }
    return undefined;
  };
  const wk = at(false),
    we = at(true);
  return { ...(wk === undefined ? {} : { wk }), ...(we === undefined ? {} : { we }) };
}
/** Your training week's Start time and weekend switch for these times: the switch on only when the weekends differ. */
function gymDraftTimes(t: WeekTimes): Pick<ExDraft, 'gymTime' | 'gymTimeWeekend'> {
  return t.wk !== undefined && t.we !== undefined && t.wk !== t.we
    ? { gymTime: t.wk, gymTimeWeekend: t.we }
    : { gymTime: t.wk ?? t.we ?? '', gymTimeWeekend: null };
}
/** The gym's times as the Times row and its sheet say them (point 3; weektimes.ts timesWords): "21:00, weekends
 *  10:00", the times kept in set-up too while no workout on that side of the week holds them (walkthrough, 31 Dec: a
 *  weekend time set with only weekday workouts read as lost). */
export const gymTimesWords = (t: WeekTimes = gymTimesHeld()): string => timesWords(t);
/** The weekdays' and weekends' times a filled-in Your training week saves: the weekends take the Start time while the
 *  switch is off or not asked (weekend lift days only, 31 Dec: a weekend time left from before isn't used). */
export const draftGymTimes = (d: ExDraft): { wk: string; we: string } => ({
  wk: d.gymTime ?? '',
  we: (weekendGym(d) ? d.gymTimeWeekend : null) ?? d.gymTime ?? '',
});
/** "Different time at weekends" is asked (point 3): only with a weekday and a Saturday or Sunday among the days you
 *  could lift (Tom, 31 Dec: with all 7 ticked his 3 workouts landed on weekdays and the switch never came; a workout
 *  that lands on a weekend later takes the weekend time, gymdays.ts gymTimeFor). Weekend days only: the Start time is
 *  the weekends' already. */
export const weekendGym = (d: ExDraft): boolean =>
  // The workouts' own days count too (review, 31 Dec): a goal plan, a cardio card or Plan week can put one on a
  // Saturday outside the days given.
  d.gym === true && weekAndWeekend([...liftDaysOf(d), ...(fillExercise(d).gymDays ?? [])]);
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
/** A saved plan's one count (a goal plan's: its cardio days) shared out over its activities, as set-up opens it. */
const savedShare = (p: CardioPlan): Per | null =>
  perOf({
    acts: p.acts.filter(isSport),
    perWeek: p.own ? Math.max(1, p.days?.length ?? 1) : Math.max(1, p.perWeek - p.fixed.length),
    fixed: [],
  });
function savedDraft(k: SetupArea): AnyDraft {
  const c = cfg(),
    s = c.settings,
    a = answersNow();
  if (k === 'exercise') {
    const ex = exerciseOf(c).plan,
      tr = c.trainer ? cleanAnswers(c.trainer) : null,
      cardio = ex?.cardio,
      gym = s.lifts > 0,
      // Your week: a suggested week (or a goal plan, which keeps its other sessions as its own) is Cardio picked; your
      // own week of set sessions is Cardio picked only with a class in it (Classes ticked), else the set sessions alone
      // (a match beside the lifting).
      sports = !!cardio && (!cardio.own || !!cardio.goal),
      classes = !!cardio?.fixed.some((x) => x.act === 'class'),
      // Walks are cardio too (Walk chip, set-up audit F3): a walker's Cardio reads back as picked (review of the merge).
      walks = !!cardio?.extra?.some((x) => x.act === 'walk');
    const d: ExDraft = {
      ...exDraft(),
      // Saved, so Set sessions was answered: No unless the plan has some (below).
      cardioSet: 'no',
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
            // The gym times Your week's gym blocks have or, Your day still to set up, the times its answers keep for it
            // (review of G4: a time set from Settings shows here while it waits).
            ...gymDraftTimes(gymTimesShown()),
            liftMins: ex?.split?.length ?? null,
          }
        : {}),
      // Each list of days as given (bug 9; G5): none kept, blank (Q4: asked again, never the days the plan uses).
      liftAvail: s.liftAvail ? [...s.liftAvail] : null,
      ...(ex?.split?.daysOff ? { liftOff: true } : {}),
      // A goal plan's runs follow its days (decision 10; set-up audit W3, 1 Jan): "Days you could run" are its days, as
      // saved from the goal sheet too, so Settings' Your week shows the plan's own week.
      cardioAvail: cardio?.goal ? [...cardio.goal.days] : s.cardioAvail ? [...s.cardioAvail] : null,
      ...(cardio
        ? {
            ...(sports || classes || walks ? { cardio: 'yes' as const } : {}),
            cardioWay: cardio.own ? ('own' as const) : ('suggest' as const),
            cardioList: structuredClone(cardio.fixed),
            ...(sports && cardio.days ? { cardioDays: [...cardio.days] } : {}),
            cardioActs: sports
              ? [
                  ...new Set([
                    ...cardio.acts.filter((x): x is Activity => ['run', 'cycle', 'swim', 'row'].includes(x)),
                    // A goal plan's activity is one you like (Your cardio goal asks it from there, decision 4).
                    ...(cardio.goal ? [goalAct(cardio.goal.dist) as Activity] : []),
                  ]),
                ]
              : [],
            // Each activity's experience as given (design B).
            cardioExp: sports ? expDraft(cardio) : {},
            cardioGoal: sports ? goalDraftOf(cardio) : null,
            // Set sessions counted apart (D2).
            // A goal plan keeps no count of its own (it is stored as your own week): the cardio days set-up saved for
            // it, one a session, give it back.
            cardioPer: sports
              ? cardio.own
                ? Math.max(1, cardio.days?.length ?? 1)
                : Math.max(1, cardio.perWeek - cardio.fixed.length)
              : null,
            cardioMins: sports && (CARDIO_MINS as readonly number[]).includes(cardio.easyMins) ? cardio.easyMins : null,
            // Batch G: each activity's count and usual length, as saved.
            ...(sports && cardio.per && !cardio.own ? { cardioPerAct: { ...cardio.per } } : {}),
            // A plan with one count for several activities (from the Cardio plan): shared out as its weeks share it,
            // the counts set-up starts from (L3, F2: none are made up for a new answer).
            ...(sports && !cardio.per && savedShare(cardio) ? { cardioPerAct: savedShare(cardio) as Per } : {}),
            // One count for several activities, fewer sessions than activities (third review, S1): kept as one count.
            ...(sports && !cardio.per && !cardio.own && cardio.acts.filter(isSport).length >= 2 && !perOf(cardio)
              ? { cardioShared: true as const }
              : {}),
            ...(sports && cardio.usual ? { cardioUsual: structuredClone(cardio.usual) } : {}),
            cardioLong: sports
              ? cardio.goal
                ? (cardio.goal.longDay as NonNullable<ExDraft['cardioLong']>)
                : cardio.noLong
                  ? ('none' as const)
                  : cardio.longDay != null && cardio.longDay >= 0 && cardio.longDay <= 6
                    ? (cardio.longDay as NonNullable<ExDraft['cardioLong']>)
                    : null
              : null,
            ...(cardio.extra?.length ? { cardioExtra: structuredClone(cardio.extra) } : {}),
            cardioTime: cardio.at ?? '',
            cardioTimeWeekend: cardio.atWeekend ?? null,
            cardioMore: [
              ...(classes ? (['class'] as MoreAct[]) : []),
              ...(cardio.extra?.some((x) => x.act === 'walk') ? (['walk'] as MoreAct[]) : []),
            ],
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
      allergens: [...mealAnswers(c).allergens],
      food: pickOf(s.track.food, s.macroBy === 'meal'),
      eats: eatsNow(),
      // Worked out by Slancio (set-up audit C6): "Work them out for me", with the aim, whether or not height and
      // weight were kept.
      targets: s.calc || s.worked ? 'calc' : s.kcal > 0 || s.protein > 0 ? 'own' : 'none',
      ...(s.worked ? { aim: s.worked.aim, ...(s.worked.pace ? { pace: s.worked.pace } : {}) } : {}),
      kcal: s.kcal || null,
      protein: s.protein || null,
      weigh: f === 'custom' ? 'weekly' : f,
      weighDays: [...s.weighDays],
      body: s.track.body,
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
          days = daily ? [0, 1, 2, 3, 4, 5, 6].filter((d) => (p.days[d] ?? 0) > 0) : [...(p.on ?? [])],
          exam = p.exams.find((e) => e.date >= todayNow());
        return {
          id: p.id,
          name: p.name,
          target: month ? 'monthly' : daily ? 'daily' : 'weekly',
          mins: month ?? (daily ? Math.max(0, ...p.days) : p.week),
          preset: days.length ? presetOf(days) : null,
          days,
          exam: exam?.date ?? '',
          // As picked; never asked (an exam added in Settings), nothing picked (review nit).
          ...(exam ? { until: p.untilExam ? ('exam' as const) : p.goOn ? ('on' as const) : null } : {}),
        };
      }),
      gone: [],
      // The time set-up's study blocks start at, when they have one, and the weekends' when it differs (31 Dec).
      ...(studyTimeNow() ? { time: studyTimeNow() } : {}),
      ...(setupOf().studyAtWeekend === undefined ? {} : { timeWeekend: setupOf().studyAtWeekend }),
    };
  // The times as the week has them (answersNow gives a new plan's starting ones, so reopening Your week showed 07:00
  // and 22:30 rather than the person's own, and Next then wrote them over the week).
  const work = workNow(c),
    pf = plannerFrom(c.schedule),
    gt = gymTimesNow(c.schedule);
  return {
    ...weekDraft(),
    wake: pf.wake,
    bed: pf.bed,
    // G2: an unanswered Pattern (no hours stored and no Work blocks) is no work.
    works: (cleanWork(work)?.week ?? []).some(Boolean) || (!!work.mode && work.mode !== 'same'),
    work,
    gymDays: splitGymDays().length ? splitGymDays() : [...pf.gymDays],
    gymTime: gt.wk ?? gt.we ?? '',
    gymTimeWeekend: gt.we ?? gt.wk ?? '',
    gymMins: Object.keys(gt).length ? pf.gymMins : null,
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
/** Batch G: a kept draft's counts, each activity 1 to 7 (which are picked is checked when they are read). */
function cleanPerDraft(v: unknown): Per | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const out: Per = {};
  for (const a of ['run', 'cycle', 'swim', 'row'] as const) {
    const n = whole((v as Record<string, unknown>)[a], 1, 7);
    if (n != null) out[a] = n;
  }
  return Object.keys(out).length ? out : undefined;
}
/** A saved plan's goal as set-up asks it: its answers, or General fitness with none (a re-run, decision 4). */
function goalDraftOf(p: CardioPlan): GoalDraft {
  const g = p.goal;
  if (!g) return { ...NO_GOAL_DRAFT, aim: 'fitness' };
  return {
    aim: g.aim === 'quicker' ? 'quicker' : 'further',
    dist: g.dist,
    dated: g.date ? 'date' : 'none',
    date: g.date ?? '',
    from: String(g.from),
    newer: goalAct(g.dist) === 'run' ? (g.newer ? 'newer' : 'longer') : null,
    choice: null,
  };
}
/** A stored draft's goal answers, made safe. */
function cleanGoalDraft(v: unknown): GoalDraft | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  return {
    aim: oneOf(o.aim, ['fitness', 'further', 'quicker'] as const),
    dist: oneOf(o.dist, [...GOAL_DISTS, 'run30'] as const),
    dated: oneOf(o.dated, ['date', 'none'] as const),
    date: typeof o.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.date) ? o.date : '',
    from: typeof o.from === 'string' && /^\d{0,5}$/.test(o.from) ? o.from : '',
    newer: oneOf(o.newer, ['newer', 'longer'] as const),
    choice: oneOf(o.choice, ['later', 'shorter', 'walk', 'keep'] as const),
  };
}
/** A saved plan's experience for each activity, as set-up asks it (design B). */
function expDraft(p: CardioPlan): Partial<Record<Sport, Exp>> {
  const out: Partial<Record<Sport, Exp>> = {};
  for (const a of SPORT_LIST) {
    const e = expFromPlan(p, a);
    if (e.hist) out[a] = e;
  }
  return out;
}
/** Each activity's experience in a stored draft, made safe (experience.ts expOf). */
function cleanExpDraft(v: unknown): Partial<Record<Sport, Exp>> {
  const out: Partial<Record<Sport, Exp>> = {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  for (const a of SPORT_LIST) {
    const x = (v as Record<string, unknown>)[a];
    if (!x || typeof x !== 'object' || Array.isArray(x)) continue;
    const e = expOf(a, x as Partial<Exp>);
    if (e.hist || e.today) out[a] = e;
  }
  return out;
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
      aim: oneOf(o.aim, ['strength', 'muscle', 'recomp', 'general', 'run'] as const),
      ...(o.sport === undefined ? {} : { sport: oneOf(o.sport, AIM_SPORTS) }),
      equip: oneOf(o.equip, ['mix', 'free', 'machine'] as const),
      kit: cleanKit(o.kit) ?? null,
      dbMax: typeof o.dbMax === 'number' && o.dbMax >= 1 && o.dbMax <= 100 ? Math.round(o.dbMax * 2) / 2 : null,
      split,
      // A split picked with Change on the slim Your week, kept with the step's answers (re-review S3).
      ...(oneOf(o.splitPick, SPLIT_KEYS) ? { splitPick: oneOf(o.splitPick, SPLIT_KEYS) } : {}),
      gymTime: hhmm(o.gymTime),
      gymTimeWeekend: typeof o.gymTimeWeekend === 'string' ? hhmm(o.gymTimeWeekend) : null,
      cardioTime: hhmm(o.cardioTime),
      cardioTimeWeekend: typeof o.cardioTimeWeekend === 'string' ? hhmm(o.cardioTimeWeekend) : null,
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
      cardioActs: [...new Set(acts)],
      cardioExp: cleanExpDraft(o.cardioExp),
      ...(o.cardioGoal ? { cardioGoal: cleanGoalDraft(o.cardioGoal) } : {}),
      cardioPer: whole(o.cardioPer, 1, 7),
      ...(cleanPerDraft(o.cardioPerAct) ? { cardioPerAct: cleanPerDraft(o.cardioPerAct) } : {}),
      ...(o.cardioShared === true ? { cardioShared: true as const } : {}),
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
      ...(o.liftAvail == null ? {} : { liftAvail: weekdaysOf(o.liftAvail) }),
      ...(o.liftOff === true ? { liftOff: true } : {}),
      ...(o.cardioAvail == null ? {} : { cardioAvail: weekdaysOf(o.cardioAvail) }),
      liftMins: oneOf(o.liftMins, LIFT_MINS),
      cardioLong: oneOf(o.cardioLong, [0, 1, 2, 3, 4, 5, 6, 'none'] as const),
      ...(o.longPicked == null ? {} : { longPicked: oneOf(o.longPicked, [0, 1, 2, 3, 4, 5, 6] as const) }),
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
      food: oneOf(o.food, ['aims', 'meals', 'day', 'meal'] as const),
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
      ...(typeof o.body === 'boolean' ? { body: o.body } : {}),
      ...(o.eats === undefined ? {} : { eats: oneOf(o.eats, [3, 4, 5, 6] as const) }),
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
          until: oneOf(x.until, ['exam', 'on'] as const),
        })),
      gone: Array.isArray(o.gone) ? o.gone.filter((x): x is string => typeof x === 'string') : [],
      ...(typeof o.time === 'string' && hhmm(o.time) ? { time: hhmm(o.time) } : {}),
      ...(typeof o.timeWeekend === 'string' ? { timeWeekend: hhmm(o.timeWeekend) } : {}),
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
    gymTimeWeekend: hhmm(o.gymTimeWeekend),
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
const ADD_YOUR: Record<MoreAct, string> = {
  walk: 'Add your walk',
  class: 'Add your class',
  other: 'Add your session for something else',
};
const hasMore = (d: ExDraft, m: MoreAct): boolean =>
  m === 'class' ? !!d.cardioList?.some((x) => x.act === 'class') : !!d.cardioExtra?.some((x) => x.act === m);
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
/** The goal answered on "Your cardio goal" (decision 4), laid out on the days you could do cardio before the weights
 *  are placed: the weights go round its long and hard runs, and keep off their days. */
const provGoal = (d: ExDraft) =>
  distGoalOn(d) ? goalOf(goalAnswersOf(d), { today: todayNow(), pace: null, easyWks: goalEasyWks(d) }).goal : null;
const draftKeys = (d: ExDraft) => {
  if (d.cardio !== 'yes') return [];
  // Race plans 6a, B1: one set of key days, the goal's key runs included.
  const goal = provGoal(d);
  return planKeyDays({
    // The set sessions count before "Suggest the rest?" is answered (they are fixed either way).
    fixed: d.cardioWay === 'suggest' ? suggestFixed(d) : (d.cardioList ?? []),
    extra: d.cardioExtra ?? [],
    ...(goal ? { goal } : {}),
  });
};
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
      ...(tr.kit ? { kit: tr.kit } : {}),
      ...(d.liftMins ? { length: d.liftMins } : {}),
    },
    n,
    own,
  );
}
/* ---------- the slim first run's Exercise (23 Dec) ---------- */
/** The split line on Your training week (owner, 26 Dec): the split the sessions use and the days it is on, or null
 *  before where and the experience are answered. */
export function quickSplit(d: ExDraft): { key: SplitKey; name: string; days: number[] | null } | null {
  // No split before the sessions a week are given (L3, F2).
  if (!d.gym || !d.place || !d.level || d.lifts == null) return null;
  const q = fillExercise(d);
  return q.split && q.split !== 'own' ? { key: q.split, name: SPLITS[q.split].name, days: q.gymDays ?? null } : null;
}
/** "7 exercises", or "5 to 6 exercises" when the workouts differ. */
const exWords = (ns: readonly number[]): string => {
  const lo = Math.min(...ns),
    hi = Math.max(...ns);
  return `${lo === hi ? hi : `${lo} to ${hi}`} ${hi === 1 ? 'exercise' : 'exercises'}`;
};
/**
 * Your training week, under "How long" (batch D, Tom's review item 6: one line saying what the answer changes, from the
 * workouts as built for it): before a length is picked, what it sets; once picked, the exercises and the most sets an
 * exercise has ("75 min: 7 exercises, up to 4 sets each."), and when the workouts as built come out shorter than the
 * length (owner, 28 Dec: show the real time; the weekly sets for the level are reached first) how long they are and
 * the real reason. The workouts are never padded to fill it. Null without a ready-made split to build.
 */
export function liftMinsLine(d: ExDraft): string | null {
  const line = d.gym === true ? quickSplit(d) : null;
  if (!line) return null;
  // Before a length is picked (set-up audit C22): said plainly when the longest ones can't be reached, so the length
  // picked is what you get.
  if (!d.liftMins) {
    const a0 = trainerOf(fillExercise(d)),
      top = recommend(a0, ageNow(), 75).cards.find((x) => x.id === line.key),
      most = top?.sessionRange[1];
    return most && most < 75
      ? `Sets how many exercises and sets each workout has. With your answers, workouts last ${minsWords(top.sessionRange)} at most.`
      : 'Sets how many exercises and sets each workout has.';
  }
  const a = trainerOf(fillExercise(d)),
    c = recommend(a, ageNow(), d.liftMins).cards.find((x) => x.id === line.key);
  if (!c?.workouts.length) return null;
  const what = `${d.liftMins} min: ${exWords(c.workouts.map((w) => w.items.length))}, up to ${c.topSets} ${c.topSets === 1 ? 'set' : 'sets'} each.`,
    hi = c.sessionRange[1];
  if (!hi || hi >= d.liftMins) return what;
  const words = minsWords(c.sessionRange),
    about = `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
  // The real reason (review 3): new lifters are never given more sets for a longer workout; at home without weights the
  // exercises there are the limit; otherwise the week's sets for the level, shared over its days.
  const why =
    liftLevel(a.level, ageNow()) === 'new'
      ? `${about}, as new lifters start with fewer sets.`
      : a.place === 'home' && !hasNeed(a.kit ?? [], 'weight')
        ? `${about} with what you have at home.`
        : `${about}, as your weekly sets are spread over ${c.days} ${c.days === 1 ? 'day' : 'days'}.`;
  return `${what} ${why}`;
}
/** The line under "Days you could lift" (batch D; G5). */
export const LIFT_DAYS_LINE = 'Workouts only go on these days.';
/** The days off Your day's work gives (set-up audit C19): the same each week, those weekdays; a rota or hours that
 *  change every week, 'rota' (no weekday is always free, so each week's days off are used); no work, null. */
export function offDaysNow(): number[] | 'rota' | null {
  if (!areaOn('planner')) return null;
  const w = workNow(cfg());
  if (w.mode === 'rota' || w.mode === 'weekly') return 'rota';
  if (!w.week.some(Boolean)) return null;
  return [0, 1, 2, 3, 4, 5, 6].filter((d) => !w.week[d]);
}
/** "My days off" is the answer: the rota's each week, or the weekdays off as they are. */
export function daysOffPicked(d: ExDraft): boolean {
  const off = offDaysNow();
  if (off === 'rota') return !!d.liftOff;
  return !!off && !!off.length && liftDaysOf(d).join() === [...off].sort((a, b) => a - b).join();
}
/** "My days off" tapped: with a rota, on or off (the workouts may go on any day, placed on each week's days off);
 *  otherwise the weekdays off ticked. */
export function pickDaysOff(d: ExDraft): ExDraft {
  const off = offDaysNow();
  if (off === 'rota') return { ...d, liftAvail: d.liftOff ? null : [0, 1, 2, 3, 4, 5, 6], liftOff: !d.liftOff };
  return off ? { ...d, liftAvail: [...off], liftOff: false } : d;
}
/** Your week's lines about work (set-up audit W5): next week's workouts that fall in a shift (or the sleep after a
 *  night), each moved clear of it or left off, as Today will have them; with "My days off" and a rota, that each week's
 *  workouts go on its days off. Nothing with no work. */
export function workNotes(d: ExDraft, t = todayNow()): string[] {
  const off = offDaysNow();
  if (!off) return [];
  const f = fillExercise(d),
    w = workNow(cfg()),
    mon = lookMonday(t),
    { wk, we } = draftGymTimes(d),
    len = d.liftMins ?? 60,
    // My days off with a rota: said first, then what still moves (a day off after a night shift, cardio in a shift;
    // review S5).
    daysOff = !!d.gym && off === 'rota' && !!d.liftOff,
    out: string[] = daysOff ? [DAYS_OFF_LINE] : [],
    // With My days off, the week shown's own days off (fillExercise's, for the week `t` looks at).
    gymDays = daysOff ? spreadDaysOff(daysOffIn(mon), (f.gymDays ?? []).length).map(dow) : (f.gymDays ?? []);
  /** The day's wake-up and bedtime, in minutes (bedtime after midnight past 1440), for the fit. */
  const dayOf = (day: number): { wake: number | null; bed: number | null } => {
    const bs = cfg().schedule[day] ?? [],
      mark = (re: RegExp): number | null => {
        const s = bs.find((b) => b.kind === 'note' && !b.e && re.test(b.label) && !!b.s)?.s;
        return s ? Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5)) : null;
      },
      wake = mark(/^wake/i);
    let bed = mark(/bed/i);
    if (bed != null && bed <= (wake ?? 720)) bed += 1440;
    return { wake, bed };
  };
  const busyOn = (date: string) => workBusy(workOn(w, date).shift, workOn(w, addD(date, -1)).shift);
  for (let i = 0; i < 7 && d.gym; i++) {
    const date = addD(mon, i),
      day = dow(date);
    if (!gymDays.includes(day)) continue;
    const at = weekendDay(day) && weekendGym(d) ? we : wk;
    if (!at) continue;
    const fit = clearOfWork(at, len, busyOn(date), dayOf(day));
    if (fit.k === 'moved') out.push(`${dayFull(day)}: the workout moves to ${fit.s}, clear of work.`);
    else if (fit.k === 'off') out.push(`${dayFull(day)}: no workout, as there’s ${fit.why}.`);
  }
  // Cardio at its start time, a goal plan's runs among them (review of the merge, 1 Jan), as Today places it
  // (planner.ts placeDay): moved clear of work, or any time that day when there's no room.
  if (d.cardio === 'yes')
    for (const s of weekOfDraft(d, t).w?.sessions ?? []) {
      if (!s.at) continue;
      const day = dow(s.date),
        name = midLine(sessionName(s)),
        fit = clearOfWork(s.at, cardioMins(s), busyOn(s.date), dayOf(day));
      if (fit.k === 'moved') out.push(`${dayFull(day)}: the ${name} moves to ${fit.s}, clear of work.`);
      else if (fit.k === 'off') out.push(`${dayFull(day)}: the ${name} is any time that day, as there’s ${fit.why}.`);
    }
  // The long session moved off a work day (re-check nit).
  const long =
    d.cardio === 'yes' && typeof d.cardioLong === 'number'
      ? longShiftNote(
          weekOfDraft(d, t).w?.sessions ?? [],
          d.cardioLong,
          (x) => !!workOn(w, x).shift,
          (x) => gymDays.includes(dow(x)),
        )
      : null;
  if (long) out.push(long);
  return out;
}
/** The line under "Days you could lift" with "My days off" on and a rota. */
export const DAYS_OFF_LINE = 'Each week, workouts go on your days off.';
/** The line under "Days you could do cardio" (G5): with weights, a weights day among them only when the others are
 *  taken (Q1). */
export const cardioDaysLine = (d: ExDraft): string =>
  d.gym === true
    ? 'Cardio only goes on these days, on a weights day only when the others are taken.'
    : 'Cardio only goes on these days.';
/** A tap on a day chip (G5): the day on or off in that list. A set session's day no longer stays on (Q3). */
export function toggleDay(days: readonly number[] | null | undefined, day: number): number[] {
  const now = days ?? [];
  return (now.includes(day) ? now.filter((x) => x !== day) : [...now, day]).sort((a, b) => a - b);
}
/** The days you could lift and the days you could do cardio, as given (G5). */
const liftDaysOf = (d: ExDraft): number[] => [...(d.liftAvail ?? [])].sort((a, b) => a - b);
export const cardioAvailOf = (d: ExDraft): number[] => [...(d.cardioAvail ?? [])].sort((a, b) => a - b);
/** The line under "Weight training sessions a week" (batch D): the count is exact (D1), and a new lifter's limit. */
export const liftsLine = (d: ExDraft): string => {
  const most = liftMax(d),
    days = liftDaysOf(d).length;
  // Set-up audit M8 (1 Jan): the days picked stop the count, said when they do.
  const cap =
    days && most === days && days < quickMax(d) ? ` Up to ${days}: one a day on the days you could lift.` : '';
  return d.level === 'new' && !cap
    ? 'Exactly this many each week. New lifters start with up to 3.'
    : `Exactly this many each week.${cap}`;
};
/** Set-up audit M8 (1 Jan): the most weight training sessions the stepper goes to, the level's and no more than the
 *  days picked to lift. */
export const liftMax = (d: ExDraft): number => {
  const days = liftDaysOf(d).length;
  return days ? Math.min(quickMax(d), days) : quickMax(d);
};
/** The line under "Start time" (point 3b, 30 Dec): what blank means, only while it is blank (Tom, 01:42: it showed
 *  under 21:00). */
export const gymTimeLine = (d: ExDraft): string =>
  d.gymTime
    ? ''
    : `Leave blank for any time ${gymWeekendOn(d) ? 'on weekdays' : 'that day'}. Study and cardio can’t be planned around a workout with no time.`;
/** "Different time at weekends" asked and on: the main field is the weekdays' (walkthrough, 31 Dec: "Weekday …"). */
export const gymWeekendOn = (d: ExDraft): boolean => weekendGym(d) && d.gymTimeWeekend != null;
/** The line under "Study time (optional)": what blank means while it is blank; with a time, where study goes when it
 *  runs into a workout (studyplace.ts studySlot: after it, else before it). */
export const studyTimeLine = (d: StudyDraft): string =>
  d.time
    ? 'Subjects go one after another, each moved after anything it clashes with, or before it if there’s no room after.'
    : studyWeekendOn(d)
      ? 'Leave blank for any time on weekdays.'
      : 'Leave blank for any time that day.';
/** Study's "Different time at weekends" asked and on: the main field is the weekdays'. */
export const studyWeekendOn = (d: StudyDraft): boolean => weekendStudy(d) && d.timeWeekend != null;
/** "Different time at weekends" under Study time (31 Dec), as the gym's: only with study days on a weekday and on a
 *  Saturday or Sunday (any subjects'); weekend study days only, the study time is the weekends' already. */
export const weekendStudy = (d: StudyDraft): boolean =>
  weekAndWeekend(d.subjects.flatMap((x) => (x.target === 'daily' ? x.days : [])));
/** Settings › Study (walkthrough, 31 Dec): a study time is asked while a daily plan has study days, and its weekend
 *  switch while those days have a weekday and a Saturday or Sunday (as weekendStudy). */
export function studyDaysNow(): number[] {
  // Every plan's placed days, a weekly one's too (set-up audit C12).
  return studyPlans().flatMap((p) => [0, 1, 2, 3, 4, 5, 6].filter((d) => placedMins(p, d) > 0));
}
/** The study times a Study page saves: the study time ('' none) and, while asked and switched on, the weekends'. */
const draftStudyTimes = (d: StudyDraft): WeekTimes => ({
  wk: d.time ?? '',
  ...(weekendStudy(d) && d.timeWeekend != null ? { we: d.timeWeekend } : {}),
});
/** The line under "Cardio sessions a week" (batch D). */
export const CARDIO_PER_LINE = 'Set sessions (matches, classes) aren’t counted here.';
const USUAL_NOUN: Record<Sport, string> = { run: 'easy runs', cycle: 'rides', swim: 'swims', row: 'rows' };
/** The cardio this week as the answers make it (the preview's week): the sessions Slancio plans, set sessions apart. */
const plannedOfDraft = (d: ExDraft): Planned[] =>
  (weekOfDraft(d, todayNow()).w?.sessions ?? []).filter((s) => !s.fixed && s.act !== 'walk');
/** The line under "Each one lasts about" (batch D; its review): which sessions take the length, from the week as it
 *  will be planned (its easy sessions, by activity), and which keep their own (run/walk and hard sessions). */
export function cardioMinsLine(d: ExDraft): string {
  const mine = plannedOfDraft(d),
    easy = sportsOf(d).filter((a) => mine.some((s) => s.act === a && s.type === 'easy' && !s.rw)),
    nouns = easy.map((a) => USUAL_NOUN[a]),
    list = nouns.length > 1 ? `${nouns.slice(0, -1).join(', ')} and ${nouns.at(-1)}` : (nouns[0] ?? ''),
    // Run picked and not answered yet: its sessions may be run/walk ones.
    rw = mine.some((s) => s.rw) || (sportsOf(d).includes('run') && !runAnsOf(d)),
    // A hard session this week, or one the plan can have in a later week (a hard one's first week can wait on the
    // longest logged): not on the run/walk start nor for a new runner (no hard session then), as weekPlan has it.
    p = fillCardio(fillExercise(d)),
    runs = p.acts.includes('run'),
    hardLater =
      hardBudget(p.perWeek) > 0 && !(runs && (!!p.rw || p.runLevel === 'new')) && !newAtSomething(p, todayNow()),
    own = [rw ? 'run/walk' : '', hardLater || mine.some((s) => isHard(s)) ? 'hard' : ''].filter(Boolean).join(' and ');
  return [
    list ? `Your usual ${list}.` : '',
    own ? `${own.charAt(0).toUpperCase()}${own.slice(1)} sessions keep their own length.` : '',
  ]
    .filter(Boolean)
    .join(' ');
}
/** The line under "A longer one on" (batch D; its review): the week's long session as it will be planned, by its
 *  activity and length; a Long set session is the week's long one (none is planned beside it); None: there is none. */
export function longLine(d: ExDraft): string {
  if (d.cardioLong === 'none') return 'No longer session.';
  const f = fillExercise(d),
    setLong = quickSets(f) && (f.cardioList ?? []).some((x) => !x.any && x.act !== 'class' && x.type === 'long');
  if (setLong) return 'Your Long set session is the week’s long one.';
  const sp = sportsOf(d),
    per = perActOf(d),
    rule = per ? longActOf({ acts: sp, per }) : null,
    long = plannedOfDraft(d).find((s) => s.type === 'long'),
    act: Sport = long && isSport(long.act) ? long.act : (rule ?? (sp.includes('run') ? 'run' : (sp[0] ?? 'run'))),
    noun = LONG_NOUN[act],
    mins = long?.mins ?? fillCardio(f).longMins;
  // Batch G: with several activities, which one takes it and why (a run with Run picked, else the most sessions).
  if (per && rule === act) {
    const most = Math.max(...sp.map((a) => per[a] ?? 0)),
      tied = sp.filter((a) => (per[a] ?? 0) === most),
      why =
        act === 'run'
          ? 'with Run picked, the long one is a run'
          : tied.length > 1
            ? `${listAnd(tied.map((a) => ACT_NAME[a]))} have the most sessions, and ${ACT_NAME[act]} comes first`
            : `${ACT_NAME[act]} has the most sessions`;
    return `One long ${noun} a week, about ${mins} min: ${why}.`;
  }
  return d.cardioMins
    ? `One long ${noun} a week, about ${mins} min.`
    : `One long ${noun} a week, 1.5 times the usual and at least 45 min.`;
}
/** The activities as "Cardio you like" names them (batch G). */
export const ACT_NAME: Record<Sport, string> = { run: 'Run', cycle: 'Cycle', swim: 'Swim', row: 'Row' };
const listAnd = (xs: readonly string[]): string =>
  xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : (xs[0] ?? '');
/** "A longer one on" (M3, fine-comb 30 Dec): None, then the days you could do cardio less set sessions' days, Monday
 *  first (G5); a day picked before that is no longer one of them (a swap, a day taken off) stays shown, so the line can
 *  say why. */
/* ---------- "Your cardio goal" (Tom, 1 Jan, decision 4; goaldraft.ts builds it, as the goal sheet does) ---------- */
/** A distance goal picked (Go further or Get quicker, and a distance: not the run/walk stages), its activity ticked. */
export function goalActOf(d: ExDraft): GoalAct | null {
  const g = d.cardioGoal;
  if (!g || (g.aim !== 'further' && g.aim !== 'quicker') || !g.dist || g.dist === 'run30') return null;
  const a = goalAct(g.dist);
  return sportsOf(d).includes(a) ? a : null;
}
export const distGoalOn = (d: ExDraft): boolean => goalActOf(d) != null;
/** A run/walk starter (under 20 minutes today, decision 6): distances wait; "30 minutes without stopping" is offered. */
export const goalStarter = (d: ExDraft): boolean => sportsOf(d).includes('run') && starterOf(d.cardioExp?.run);
/** Get quicker for an activity: null when open, else why not (its level from set-up's answers). */
export const quickReason = (d: ExDraft, a: GoalAct): string | null => aimReason(a, expLevel(a, d.cardioExp?.[a]));
/** Whether "Your longest … in the last 30 days" is asked: not for a run when today's answer says it (about 20
 *  minutes); otherwise yes (filled in from logs when there are some). */
export function goalFromAsked(d: ExDraft): boolean {
  const a = goalActOf(d);
  return !!a && !(a === 'run' && expOf('run', d.cardioExp?.run).today === '20');
}
/** The longest session the goal starts from: today's "about 20 minutes", else as given, else from the logs. */
function goalFromOf(d: ExDraft): string {
  const a = goalActOf(d);
  if (a === 'run' && expOf('run', d.cardioExp?.run).today === '20') return String(MIN_FROM);
  if (d.cardioGoal?.from) return d.cardioGoal.from;
  const logged = a ? longestOf(todayNow(), a) : null;
  return logged ? String(logged) : '';
}
/** "Running for" (decision 4: half or marathon only), asked only when the history doesn't say it (experience.ts
 *  newerOf: Regular, 3–12 months). A 5k or 10k goes by the history (Regular counts as 6 months or more). */
export function goalNewerAsked(d: ExDraft): boolean {
  const dist = d.cardioGoal?.dist;
  return goalActOf(d) === 'run' && (dist === 'half' || dist === 'marathon') && newerOf(d.cardioExp?.run) == null;
}
function goalNewerOf(d: ExDraft): 'newer' | 'longer' | null {
  if (goalActOf(d) !== 'run') return null;
  if (goalNewerAsked(d)) return d.cardioGoal?.newer ?? null;
  return newerOf(d.cardioExp?.run) === true ? 'newer' : 'longer';
}
/** The days a goal plan's sessions go on: the days you could do cardio, less set sessions' days and, where there are
 *  enough without them, weights days (as the suggested week shares a weights day only once no other is left: build
 *  plan, G5). The long run's day always. */
function goalDaysOf(d: ExDraft, gymDays: readonly number[] | null | undefined): number[] {
  const set = setDaysOf(d),
    base = cardioAvailOf(d).filter((x) => !set.includes(x)),
    long = typeof d.cardioLong === 'number' ? d.cardioLong : null,
    free = base.filter((x) => !(gymDays ?? []).includes(x) || x === long),
    dist = d.cardioGoal?.dist,
    need = dist && dist !== 'run30' ? MIN_RUNS[dist] : 2;
  if (free.length >= need) return free;
  return [...free, ...base.filter((x) => !free.includes(x))].slice(0, need).sort((a, b) => a - b);
}
/** The easy weeks the goal's activity has from set-up's answers (New: six; back after a break: four or six). */
function goalEasyWks(d: ExDraft): number {
  const a = goalActOf(d);
  if (!a) return 0;
  const e = d.cardioExp?.[a];
  return expLevel(a, e) === 'new' ? 6 : backWeeks(a, e);
}
/** The goal answers as goaldraft.ts reads them, the days from the draft (with the weights days when given). */
export function goalAnswersOf(d: ExDraft, gymDays?: readonly number[] | null): GoalAnswers {
  const g = d.cardioGoal ?? NO_GOAL_DRAFT;
  return {
    aim: g.aim,
    dist: g.dist === 'run30' ? null : g.dist,
    dated: g.dated,
    date: g.date,
    from: goalFromOf(d),
    newer: goalNewerOf(d),
    days: goalDaysOf(d, gymDays),
    longDay: typeof d.cardioLong === 'number' ? d.cardioLong : null,
    choice: g.choice,
  };
}
/** The goal and its plan from set-up's answers, the weights days placed (fillExercise). */
export function goalMadeOf(d: ExDraft, t = todayNow()): GoalMade | null {
  if (!distGoalOn(d)) return null;
  const f = fillExercise(d),
    cur = exerciseOf(cfg()).plan?.cardio,
    dist = d.cardioGoal?.dist as GoalDist;
  return goalOf(goalAnswersOf(f, f.gymDays), {
    today: t,
    runStart: cur?.runStart,
    pace: dist === 'marathon' ? null : null,
    cur: cur?.goal,
    easyWks: goalEasyWks(d),
  });
}
/** The goal answered on "Your cardio goal" (aim, distance and so on, as the page shows them). */
export const setGoal = (d: ExDraft, g: Partial<GoalDraft>): ExDraft => ({
  ...d,
  cardioGoal: { ...(d.cardioGoal ?? NO_GOAL_DRAFT), ...g, ...('choice' in g ? {} : { choice: null }) },
});
export function longOptions(d: ExDraft): { v: NonNullable<ExDraft['cardioLong']>; l: string }[] {
  const set = setDaysOf(d),
    days = cardioAvailOf(d).filter((x) => !set.includes(x)),
    picked: number[] = typeof d.cardioLong === 'number' && !days.includes(d.cardioLong) ? [d.cardioLong] : [];
  return [
    // A goal plan always has its long session (Long run on): no None.
    ...(distGoalOn(d) ? [] : [{ v: 'none' as const, l: 'None' }]),
    ...[1, 2, 3, 4, 5, 6, 0]
      .filter((x) => days.includes(x) || picked.includes(x))
      .map((x) => ({ v: x as 0 | 1 | 2 | 3 | 4 | 5 | 6, l: DN[x] ?? '' })),
  ];
}
/** "Cardio start time" is asked on the Cardio page (Tom, 29 Dec: Your training week asks only about workouts): with a
 *  run, ride, swim or row to plan, gym or not. */
export const cardioTimeOn = (d: ExDraft): boolean => sportsOf(d).length > 0;
/** The line under "Cardio start time" (batch D): what it changes, and with none set, any time that day (point 7). */
export const cardioTimeLine = (d: ExDraft): string =>
  d.cardioTime
    ? 'Planned cardio goes in your week at this time. A session with its own time keeps it.'
    : cardioWeekendOn(d)
      ? 'Leave blank for any time on weekdays.'
      : 'Leave blank for any time that day.';
/** Cardio's "Different time at weekends" asked and on: the main field is the weekdays'. */
export const cardioWeekendOn = (d: ExDraft): boolean => weekendCardio(d) && d.cardioTimeWeekend != null;
/** "Different time at weekends" under it (31 Dec), as the gym's: only with a weekday and a Saturday or Sunday among the
 *  days you could do cardio (Tom, 31 Dec: not only the days this week's sessions land on; cardio.ts weekendStart keeps
 *  the time by the same days). */
export function weekendCardio(d: ExDraft): boolean {
  if (!cardioTimeOn(d)) return false;
  // A goal plan in place (kept by the save) puts the runs on its own days, so it alone decides, as saveCardio does
  // when it keeps or drops the weekend time (cardio.ts goalWeekend; re-check, 31 Dec).
  const goal = exerciseOf(cfg()).plan?.cardio?.goal;
  return goal ? goalWeekend(goal) : weekAndWeekend(cardioAvailOf(d));
}
/** Set sessions on Your week (owner, 25 Dec: listed on the same page, no page after it): answered Yes. With No the
 *  sessions added before are kept, but not used. */
// Set-up audit F9 (1 Jan): set sessions are added on Your cardio week ("+ Add something fixed"), with no Yes or No; one
// added (or Classes liked, a class to add) is a Yes.
export const quickSets = (d: ExDraft): boolean => sessionsIn(d) > 0 || !!d.cardioMore?.includes('class');
/** Classes ticked under "Cardio you like": a class is on set days, so the answer is Yes (no class is added by itself).
 *  Unticked, the answer stays as it is. */
export function likeClass(d: ExDraft, on: boolean): ExDraft {
  const more = (d.cardioMore ?? []).filter((m) => m !== 'class');
  return on ? { ...d, cardioMore: [...more, 'class'], cardioSet: 'yes' } : { ...d, cardioMore: more };
}
/** Set-up audit F3 (1 Jan): Walk, a chip beside Run. Ticked, its days and length are asked on Your cardio week and kept
 *  as the plan's walks (outside sessions a week; a walk never takes a day); unticked, they go. */
export function likeWalk(d: ExDraft, on: boolean): ExDraft {
  const more = (d.cardioMore ?? []).filter((m) => m !== 'walk'),
    others = (d.cardioExtra ?? []).filter((x) => x.act !== 'walk');
  return on ? { ...d, cardioMore: [...more, 'walk'] } : { ...d, cardioMore: more, cardioExtra: others };
}
/** The walks set on Your cardio week (one walk for the days picked). */
export const walkOf = (d: ExDraft): CardioExtra | null => (d.cardioExtra ?? []).find((x) => x.act === 'walk') ?? null;
export const walkOn = (d: ExDraft): boolean => !!d.cardioMore?.includes('walk');
/** Your cardio week's walk answers: the days you walk and how long each walk lasts. */
export function setWalk(d: ExDraft, p: { days?: number[]; mins?: number }): ExDraft {
  const list = d.cardioExtra ?? [],
    cur = walkOf(d),
    id = cur?.id ?? `e${Math.max(0, ...list.map((x) => Number(x.id.slice(1)) || 0)) + 1}`,
    next: CardioExtra = {
      id,
      act: 'walk',
      type: 'easy',
      days: [...(p.days ?? cur?.days ?? [])].sort((a, b) => a - b),
      ...((p.mins ?? cur?.mins) ? { mins: p.mins ?? cur?.mins } : {}),
      ...(cur?.at ? { at: cur.at } : {}),
    };
  return { ...d, cardioExtra: [...list.filter((x) => x.act !== 'walk'), next] };
}
export const WALK_MINS = [20, 30, 45, 60] as const;
/** "Anything you already do on a fixed day?" (Set sessions): No unticks Classes too (the sessions are kept for Yes again);
 *  Yes again with a class still listed ticks Classes again. */
export function setAnswer(d: ExDraft, v: 'yes' | 'no'): ExDraft {
  if (v === 'no') return { ...d, cardioSet: 'no', cardioMore: (d.cardioMore ?? []).filter((m) => m !== 'class') };
  return hasMore(d, 'class') ? likeClass(d, true) : { ...d, cardioSet: 'yes' };
}
/** Set sessions take every day you could do cardio, so there is no day left for it. */
const noCardioDay = (d: ExDraft): boolean => sportsOf(d).length > 0 && cardioAvailOf(d).length > 0 && !cardioDaysOf(d);
const NO_CARDIO_DAY = 'Set sessions take every day you could do cardio: add a day for cardio';
/** Set sessions added (F9: on Your cardio week): weight training's days besides them, a day left for cardio, and with
 *  Classes liked, the class. */
function quickSetGaps(d: ExDraft): Gap[] {
  if (!quickSets(d)) return [];
  // M2 (1 Jan): named as the page asks it.
  const label = 'Anything on a fixed day?';
  // Weight training needs its days besides the set sessions' (never weights on a match day).
  const n = d.gym ? liftsOf(d) : 0;
  if (n && liftDaysOf(d).filter((x) => !setDaysOf(d).includes(x)).length < n)
    return [
      {
        q: 'cardio-add',
        label,
        problem: `Weight training needs ${n} days besides set sessions: add a day you could lift, or fewer weight training sessions`,
      },
    ];
  if (noCardioDay(d)) return [{ q: 'cardio-add', label, problem: NO_CARDIO_DAY }];
  // Both at "+ Add a session" / "+ Add another", not the first row.
  return d.cardioMore?.includes('class') && !hasMore(d, 'class')
    ? [{ q: 'cardio-add', label, problem: ADD_YOUR.class }]
    : [];
}
/** The most weight training sessions a week a split offers for the experience (as suggested() picks it): 3 for a new
 *  lifter (Full body 3 above three days), 6 otherwise. The stepper goes no higher. */
export function quickMax(d: Pick<ExDraft, 'level'>): number {
  const lvl = liftLevel(d.level ?? 'some', ageNow());
  let m = 1;
  for (let n = 1; n <= 6; n++) if (SPLITS[splitForDays(n, lvl)].days === n) m = n;
  return m;
}
/** What chooses Your training week's split: the sessions a week, where, the experience and the aim. */
const splitPart = (d: ExDraft) => [d.gym ? liftsOf(d) : 0, d.place, d.level, d.aim];
/** The draft came back from the saved plan and nothing that chooses its split has changed since. */
const splitAsSaved = (d: ExDraft): boolean => {
  const snap = snaps.exercise as ExDraft | undefined;
  return !!snap && snap.split === d.split && alike(splitPart(snap), splitPart(d));
};
/** "What you have at home" answered (H5): the kit, the heaviest dumbbell only with Dumbbells, and the split chosen
 *  again, as a new place does. */
export const setKit = (d: ExDraft, kit: HomeKit[] | null, db: number | null): ExDraft => ({
  ...d,
  kit,
  dbMax: kit?.includes('dumbbells') ? db : null,
  split: null,
  splitPick: null,
});
/** Change on Your training week's split line: the split picked, or none when it is the suggestion (so it follows the
 *  sessions again). */
export function pickQuickSplit(d: ExDraft, k: SplitKey): ExDraft {
  return { ...d, splitPick: k === fillExercise({ ...d, split: null, splitPick: null }).split ? null : k };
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
  return sports.length === 1 && sports[0] === 'run' && !!runAnsOf(d) && expLevel('run', d.cardioExp?.run) === 'new';
}
/** The spacing a runner's days keep (R10), with Run the only cardio picked: by the answer's level. */
function spacingOf(d: ExDraft): Spacing {
  const sports = (d.cardioActs ?? []).filter(isSport);
  if (sports.length !== 1 || sports[0] !== 'run' || !runAnsOf(d)) return null;
  const l = expLevel('run', d.cardioExp?.run);
  return l === 'new' ? 'new' : l === 'some' ? 'some' : null;
}
/** The days cardio can use (re-review, 27 Dec; G5, Q1): the days you could do cardio less set sessions' days (never two
 *  sessions on a set session's day); a weights day among them only once no free day is left. */
export const cardioDaysOf = (d: ExDraft): number => cardioAvailOf(d).filter((x) => !setDaysOf(d).includes(x)).length;
/** Set runs (with Yes), run/walk ones among them: a new runner's 3 a week count them (review of O1, 30 Dec: a set run
 *  and 3 more always left one out). */
const setRunsOf = (d: ExDraft): number =>
  quickSets(d) ? (d.cardioList ?? []).filter((x) => x.act === 'run').length : 0;
/** The most sessions for a new runner who only runs (D11): 3 a week, less the set runs, never under 1. */
const newRunnerCap = (runs: number): number => Math.max(1, 3 - runs);
/** The line for a new runner's most: 3 a week, or (with set runs) what is left of them, and why. */
const newRunnerLine = (runs: number): string =>
  runs
    ? `Up to ${newRunnerCap(runs)}: new runners start with up to 3 runs a week, your set ${runs === 1 ? 'run' : 'runs'} included.`
    : 'New runners start with up to 3 a week.';
/** The most cardio sessions a week: one a day on the days cardio can use, and for a new runner who only runs 3 less
 *  the set runs (D11). 0 when set sessions take every day you could do cardio (a gap says so). */
export const cardioMax = (d: ExDraft): number =>
  Math.min(newRunnerOnly(d) ? newRunnerCap(setRunsOf(d)) : 7, cardioDaysOf(d), spacingRoom(d));
/** Set-up audit W14 (1 Jan): the most runs the days you could do cardio can space out by the runner's spacing (R10: a
 *  day between runs for a new runner; never three in a row for some running), said on Your cardio week, not two pages
 *  later as "One run left out". 7 with no spacing to keep. */
function spacingRoom(d: ExDraft): number {
  const sp = spacingOf(d);
  if (!sp) return 7;
  const days = cardioAvailOf(d).filter((x) => !setDaysOf(d).includes(x));
  let best = 0;
  for (let m = 0; m < 1 << days.length; m++) {
    const pick = days.filter((_, i) => m & (1 << i));
    if (pick.length > best && !spacingClashes(pick, [], sp)) best = pick.length;
  }
  return best;
}
/** The days picked that sit next to each other, as runs of days (for the spacing line): "Saturday and Sunday are
 *  together", "Friday to Sunday are in a row". Empty with none. */
function togetherWords(d: ExDraft): string {
  const days = cardioAvailOf(d).filter((x) => !setDaysOf(d).includes(x));
  if (days.length === 7) return 'every day is picked';
  const runs = days
    .filter((x) => !days.includes((x + 6) % 7) && days.includes((x + 1) % 7))
    .map((x) => {
      let n = 1;
      while (days.includes((x + n) % 7)) n++;
      return n === 2 ? `${dayFull(x)} and ${dayFull((x + 1) % 7)}` : `${dayFull(x)} to ${dayFull((x + n - 1) % 7)}`;
    });
  if (!runs.length) return '';
  const many = runs.length > 1 || runs[0]?.includes(' to ');
  return `${runs.join(', and ')} ${many ? 'are in a row' : 'are together'}`;
}
/** The one line under the stepper when its most is the days, the spacing, or a new runner's. */
export function cardioCapLine(d: ExDraft): string | null {
  const most = cardioMax(d),
    room = spacingRoom(d);
  if (
    most > 0 &&
    most === room &&
    room < Math.min(cardioDaysOf(d), newRunnerOnly(d) ? newRunnerCap(setRunsOf(d)) : 7)
  ) {
    const sp = spacingOf(d),
      rule = sp === 'new' ? 'runs need a day between them while you build up' : 'no three run days in a row yet',
      tog = togetherWords(d);
    return `Up to ${most}: ${rule}${tog ? `, and ${tog}` : ''}. Pick another day for more.`;
  }
  if (most > 0 && most < (newRunnerOnly(d) ? newRunnerCap(setRunsOf(d)) : 7) && cardioPerOf(d) >= most)
    return `Up to ${most}: one a day on the days you could do cardio.`;
  return newRunnerOnly(d) ? newRunnerLine(setRunsOf(d)) : null;
}
/** Set sessions added after the Cardio page leave fewer days than the cardio sessions asked for: said on Set sessions
 *  and on Your week, never a silent cut. */
export function cardioCutLine(d: ExDraft): string | null {
  if (!sportsOf(d).length || !setDaysOf(d).length) return null;
  const asked = Math.min(d.cardioPer ?? 2, newRunnerOnly(d) ? newRunnerCap(setRunsOf(d)) : 7),
    most = cardioMax(d);
  if (!most || asked <= most) return null;
  return `${most} cardio ${most === 1 ? 'session' : 'sessions'}, not ${asked}: set sessions take the other days you could do cardio.`;
}
/** Cardio sessions a week (D2: set sessions not counted), before it is changed: 2; with several activities, their
 *  counts added up (batch G). Never more than the days cardio can use. */
export const cardioPerOf = (d: ExDraft): number => {
  const per = perActOf(d);
  return Math.max(1, Math.min(per ? perTotal(per) : (d.cardioPer ?? 2), cardioMax(d)));
};
/** Batch G (Tom's review item 7; the approved mockup's frame (b)): with two or more of run, ride, swim and row picked,
 *  each one's sessions a week as given (L3, F2: an activity with none given is left out, Not set); null with one (one
 *  count for all), or for a saved plan's one count shared by more activities than it has sessions. */
export function perActOf(d: ExDraft): Per | null {
  const sp = sportsOf(d);
  if (sp.length < 2) return null;
  // A saved plan's one count, fewer sessions than activities (third review, S1): one count, as it is.
  if (d.cardioShared && !Object.keys(d.cardioPerAct ?? {}).length) return null;
  const out: Per = {};
  for (const a of sp) {
    const n = d.cardioPerAct?.[a];
    if (n != null) out[a] = n;
  }
  return out;
}
/** One activity's count changed (batch G). */
export function setPerAct(d: ExDraft, a: Sport, n: number): ExDraft {
  const now = perActOf(d)?.[a];
  // No higher than the room leaves (review of F2): a plus past it does nothing.
  if (n > (now ?? 0) && n > perMost(d, a)) return d;
  return { ...d, cardioPerAct: { ...(perActOf(d) ?? {}), [a]: Math.max(1, Math.min(7, n)) } };
}
/** The most one activity's count can go to (review of F2): the room the days have, less the others' counts and 1 for
 *  each other still Not set, so every activity can always have one; never past 7. */
export function perMost(d: ExDraft, a: Sport): number {
  const per = perActOf(d) ?? {},
    others = sportsOf(d).filter((x) => x !== a),
    taken = others.reduce((t, x) => t + (per[x] ?? 1), 0);
  return Math.min(7, cardioMax(d) - taken);
}
/** One activity's usual length (batch G): minutes, or none to leave it to the plan's. */
export function setUsualMins(d: ExDraft, a: Sport, mins: number | null): ExDraft {
  const u: Usual = structuredClone(d.cardioUsual ?? {});
  if (mins == null) delete u[a];
  else u[a] = { mins };
  return { ...d, cardioUsual: u };
}
/** "Usual length: 45 min", or Choose with none (batch G). */
export function usualWords(d: ExDraft, a: Sport): string {
  const u = d.cardioUsual?.[a];
  if (u?.km != null) return a === 'swim' || a === 'row' ? `${Math.round(u.km * 1000)} m` : fmtDist(u.km);
  return u?.mins != null ? `${u.mins} min` : 'Choose';
}
/** Under the counts (batch G): how many in all, and how many the days you could do cardio have room for. */
export function perTotalLine(d: ExDraft): { all: string; room: string; over: string | null } | null {
  const per = perActOf(d);
  if (!per) return null;
  const n = perTotal(per),
    room = cardioMax(d),
    // Every activity picked, counts given or not (L3, F2: they start Not set, so the room fills before all are given),
    // and each one Not set counted as the 1 it will need (review of F2: a day taken off after the counts).
    acts = sportsOf(d).length,
    need = n + sportsOf(d).filter((x) => per[x] == null).length;
  return {
    all: `${n} a week in all`,
    room: `Room for ${room}`,
    over:
      acts <= room && need <= room
        ? null
        : room === 0
          ? 'Pick the days you could do cardio first.'
          : // More activities than room (re-review S4): the way out is fewer activities or another day, said so.
            room < acts
            ? `Room for ${room} ${room === 1 ? 'session' : 'sessions'} a week: pick ${room === 1 ? 'one activity' : `up to ${room} activities`}, or add a day you could do cardio.`
            : `${room} fit${room === 1 ? 's' : ''} the days you could do cardio: take ${need - room === 1 ? 'one' : need - room} off, or add a day.`,
  };
}
/** The sports picked under "Cardio you like", with Cardio picked. */
const sportsOf = (d: ExDraft): Sport[] => (d.cardio === 'yes' ? (d.cardioActs ?? []).filter(isSport) : []);
export const sportsPicked = sportsOf;
/** Run is the only sport and its answer puts it on the run/walk start: the ladder sets each run's length and there is
 *  no long run, so neither is asked (D3). */
export const ladderOnly = (d: ExDraft): boolean => {
  const sp = sportsOf(d);
  return sp.length === 1 && sp[0] === 'run' && onLadder(d);
};
/** "Each one lasts about" and "A longer one on" are asked: a sport picked, not on the run/walk start alone; the long
 *  day only with two or more sessions (one is never a long one), and not with Run on the run/walk start. */
export const cardioMinsAsked = (d: ExDraft): boolean => sportsOf(d).length === 1 && !ladderOnly(d) && !distGoalOn(d);
export const longAsked = (d: ExDraft): boolean =>
  // Decision 10: with a distance goal its runs follow the days; "Long run on" is always asked.
  distGoalOn(d) ||
  (sportsOf(d).length > 0 &&
    !ladderOnly(d) &&
    // Once the sessions a week are given (L3, F2).
    (d.cardioPer != null || !!perActOf(d)) &&
    cardioPerOf(d) >= 2 &&
    !(sportsOf(d).includes('run') && onLadder(d)));
/** The run answer puts runs on the run/walk start: with Run picked the long session is a run (race plans 6a, E1), and
 *  the ladder has none, so there is no longer session to place. */
const onLadder = (d: ExDraft): boolean => {
  const ans = runAnsOf(d);
  return !!ans && stageFor(ans) != null;
};
/** The run's answer to "How long can you run today" (design B), once given. */
export const runAnsOf = (d: ExDraft): RunAnswer | null =>
  (expOf('run', d.cardioExp?.run).today as RunAnswer | null) ?? null;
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
    liftDaysOf(d),
    cardioAvailOf(d),
    d.gym ? liftsOf(d) : 0,
    d.gym ? (d.splitPick ?? null) : null,
    sportsOf(d),
    sportsOf(d).length ? cardioPerOf(d) : 0,
    longAsked(d) ? (d.cardioLong ?? null) : null,
    setDaysOf(d),
  ]);
}
/** The cardio plan's usual order for the longer session (cardio.ts PREFER.long): Saturday, Sunday, then Friday. */
const LONG_ORDER: readonly number[] = [6, 0, 5, 3, 4, 2, 1];
const isDays = (v: readonly number[] | null | undefined, n: number): v is number[] =>
  !!v && v.length === n && new Set(v).size === n && v.every((x) => Number.isInteger(x) && x >= 0 && x <= 6);
/** How a runner's days are kept apart (R10, as the cardio plan keeps them): a new runner's runs never on days next to
 *  each other, some running never three days in a row; null for no rule. */
export type Spacing = 'new' | 'some' | null;
/** The easy days' usual order (cardio.ts PREFER.easy). */
const EASY_ORDER: readonly number[] = [4, 3, 1, 5, 2, 0, 6];
/** Days that break the spacing rule among `days` (and the days runs already have, `taken`), each counted once. */
function spacingClashes(days: readonly number[], taken: readonly number[], spacing: Spacing): number {
  if (!spacing) return 0;
  const all = new Set([...days, ...taken]);
  let n = 0;
  if (spacing === 'new') {
    for (const x of all) if (all.has((x + 1) % 7) && (days.includes(x) || days.includes((x + 1) % 7))) n++;
  } else
    for (const x of all)
      if (all.has((x + 1) % 7) && all.has((x + 2) % 7) && [x, (x + 1) % 7, (x + 2) % 7].some((y) => days.includes(y)))
        n++;
  return n;
}
/** How evenly days spread round the week: the squares of the gaps between them, Monday first (smallest when even). */
function evenGaps(days: readonly number[]): number {
  const p = [...days].map((d) => (d + 6) % 7).sort((a, b) => a - b);
  return p.reduce((t, x, i) => t + (((p[(i + 1) % p.length] as number) - x + 7) % 7 || 7) ** 2, 0);
}
/** The ways to take `k` of `xs`. */
function subsetsOf(xs: readonly number[], k: number): number[][] {
  if (k === 0) return [[]];
  if (xs.length < k) return [];
  const [h, ...t] = xs as [number, ...number[]];
  return [...subsetsOf(t, k - 1).map((s) => [h, ...s]), ...subsetsOf(t, k)];
}
/**
 * Cardio days (build plan; one function for set-up and the Cardio plan's count), `n` in all where there are that many:
 * the long day, the free days first, then weights days without legs, then legs days, then spread evenly. With a spacing rule, first no run
 * the cardio plan would leave out (R10: a run next to a run for a new runner), counting the days runs already have
 * (`taken`), where any choice of days allows (Tom's preview, 30 Dec: Sunday and Monday were picked, a weights day next to
 * the free one, and the Sunday run was left out).
 */
function cardioDaysFrom(
  free: readonly number[],
  weights: readonly number[],
  legs: readonly number[],
  n: number,
  long: number | null,
  spacing: Spacing,
  taken: readonly number[] = [],
): number[] {
  const tiers = [free, weights.filter((x) => !legs.includes(x)), weights.filter((x) => legs.includes(x))],
    tierOf = (x: number): number => tiers.findIndex((t) => t.includes(x)),
    pool = [...new Set(tiers.flat())].filter((x) => !taken.includes(x)),
    must = long != null && free.includes(long) && !taken.includes(long) ? long : null,
    rank = (x: number): number => (x === must ? -1 : EASY_ORDER.indexOf(x)),
    // Its days in the order they are taken: the long day, then by tier, then the easy days' usual order.
    order = (s: readonly number[]): number[] => [...s].sort((a, b) => tierOf(a) - tierOf(b) || rank(a) - rank(b)),
    // Fewest runs left out, then the long day, then the most free days (then the most weights days without legs), then
    // the usual order.
    score = (s: readonly number[]): number[] => [
      spacingClashes(s, taken, spacing),
      must != null && !s.includes(must) ? 1 : 0,
      ...s.map(tierOf).sort((a, b) => a - b),
      // Then spread evenly round the week (persona round 2, item 3: three runs took Mon, Wed and Thu).
      evenGaps(s),
      ...order(s).map(rank),
    ],
    better = (a: number[], b: number[]): boolean => {
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return (a[i] ?? 0) < (b[i] ?? 0);
      return false;
    };
  let best: number[] = [],
    top: number[] | null = null;
  for (const s of subsetsOf(pool, Math.min(n, pool.length))) {
    const sc = score(s);
    if (!top || better(sc, top)) {
      best = s;
      top = sc;
    }
  }
  return order(best);
}
/**
 * The full answers Your week stands for (27 Dec, Option A): lifting only with Weight training, exactly as many sessions
 * as asked (bug 3), the split for them (or the one picked with Change), the gym days placed in the days you could
 * lift (set sessions' days and the long day kept clear where the days allow; the long day passed as a key day, so legs
 * never land the day after it; G5: leaving cardio as many of its own days as it needs, where the legs rules allow);
 * then the cardio days, as many as asked, the long day first, only on the days you could do cardio, on days without
 * lifting (a weights day among them only once no other is left, never a silent cut: bugs 4, 5). Days swapped on the
 * preview stand while nothing that places them changed. Set sessions only with Yes; run answers only with Run ticked
 * (bug 10).
 */
export function fillExercise(d0: ExDraft): ExDraft {
  const d: ExDraft = quickSets(d0)
      ? d0
      : { ...d0, cardioList: [], cardioExtra: [], cardioMore: (d0.cardioMore ?? []).filter((m) => m !== 'class') },
    gym = d.gym === true,
    sports = sportsOf(d),
    lift = liftDaysOf(d),
    cardioAt = cardioAvailOf(d),
    setDays = setDaysOf(d),
    cardioOn = sports.length > 0 || sessionsIn(d) > 0,
    swapped = !!d.daysKey && d.daysKey === daysBasis(d0),
    // With a distance goal its sessions go on every day you could do cardio (decision 10): the weights leave those.
    n = distGoalOn(d) ? goalDaysOf(d, []).length : sports.length ? cardioPerOf(d) : 0,
    picked = longAsked(d) && typeof d.cardioLong === 'number' ? d.cardioLong : null,
    base: ExDraft = {
      ...d,
      gym,
      lifts: gym ? liftsOf(d) : null,
      equip: gym && d.place === 'gym' ? (d.equip ?? 'mix') : (d.equip ?? null),
      kit: d.kit ?? null,
      gymOffer: null,
      gymDays: null,
      liftAvail: lift,
      cardioAvail: cardioAt,
      cardio: cardioOn ? 'yes' : 'no',
      cardioWay: cardioOn ? (sports.length ? 'suggest' : 'own') : null,
      cardioActs: sports,
      cardioSet: d.cardioSet ?? 'no',
      cardioExp: Object.fromEntries(
        Object.entries(d.cardioExp ?? {}).filter(([a]) => sports.includes(a as Sport)),
      ) as Partial<Record<Sport, Exp>>,
      cardioPer: n || null,
      cardioDays: null,
      // Batch G: with several activities, each one's count and usual length; with one, "Each one lasts about".
      ...(perActOf(d) ? { cardioPerAct: perActOf(d) as Per } : {}),
      cardioUsual: perActOf(d)
        ? Object.fromEntries(Object.entries(d.cardioUsual ?? {}).filter(([a]) => sports.includes(a as Sport)))
        : {},
    };
  // The longer session's day is kept clear of legs only when it can hold the long session: a day you could do cardio,
  // not a set session's, and no hard or long set session the day before or after (review, 27 Dec: the gym days were
  // bent round a Sunday the cardio plan then refused, next to Saturday's match).
  const setKeys = draftKeys(base),
    holds = (x: number): boolean =>
      cardioAt.includes(x) &&
      !setDays.includes(x) &&
      !setKeys.some((k) => k.day === x || k.day === (x + 1) % 7 || k.day === (x + 6) % 7),
    long = picked != null && holds(picked) ? picked : null;
  let gymDays: number[] = [];
  let legsAt: number[] = [];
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
      // A goal plan's key runs keep their days (decision 10: Long run on, and its hard run), weights or not.
      goalDays = ((g) => (g ? goalKeyDays(g).map((k) => k.day) : []))(provGoal(d)),
      clear = lift.filter((x) => !setDays.includes(x) && x !== long && !goalDays.includes(x)),
      free = lift.filter((x) => !setDays.includes(x)),
      // Never on a set session's day: too few days besides them is a gap (liftGaps).
      from = clear.length >= lifts ? clear : free,
      // Cardio's own days first (G5, Tom's rule): the cardio days the gym days leave free should hold the sessions.
      spare = { days: cardioAt.filter((x) => !setDays.includes(x)), need: n };
    // "My days off" with a rota (walkthrough N4): the days off Today uses in the week Your week shows (one source,
    // dated.ts daysOffIn and spreadDaysOff), each week's own.
    const rotaOff = !!d.liftOff && offDaysNow() === 'rota';
    gymDays = rotaOff
      ? spreadDaysOff(daysOffIn(lookMonday(todayNow())), lifts)
          .map(dow)
          .sort((a, b) => a - b)
      : swapped && isDays(d.gymDays, lifts)
        ? [...d.gymDays]
        : placeInDays(legs, from, usualGymDays({ ...withSplit, split: sk }), keys, afterHard, spare);
    legsAt = gymDays.length === lifts ? gymDays.filter((_, i) => legs[i]) : [];
  }
  let cardioDays: number[] | null = null;
  if (n && !distGoalOn(d)) {
    if (swapped && isDays(d.cardioDays, Math.min(n, 7))) cardioDays = [...d.cardioDays];
    else {
      const pool = cardioAt.filter((x) => !gymDays.includes(x) && !setDays.includes(x)),
        spacing = spacingOf(d),
        cur = exerciseOf(cfg()).plan?.cardio,
        // The longer session's day as the cardio plan will find it (weekPlan: the day picked, then its usual order),
        // among the days that can hold it: no set key session next to it, no legs the day before or after, except on
        // the day picked (F3, H3: the person's answer beats the legs switches; Your week says it is next to legs).
        // The day before legs only as a soft note (Tom, 1 Jan): tried after the days clear of it.
        okLong =
          (strict: boolean) =>
          (x: number): boolean =>
            pool.includes(x) &&
            holds(x) &&
            !legsAt.includes(x) &&
            (x === picked ||
              (!(strict && (cur?.noHardBeforeLegs ?? true) && legsAt.includes((x + 1) % 7)) &&
                !((cur?.noHardAfterLegs ?? true) && legsAt.includes((x + 6) % 7)))),
        order = picked != null ? [picked, ...LONG_ORDER.filter((x) => x !== picked)] : LONG_ORDER,
        lead =
          longAsked(d) && d.cardioLong !== 'none'
            ? (order.find(okLong(true)) ?? order.find(okLong(false)) ?? null)
            : null;
      // No free day left: weights days that are cardio days take the rest (build plan; G5, Q1), days without legs
      // first; Your week says so.
      cardioDays = cardioDaysFrom(
        pool,
        gymDays.filter((x) => cardioAt.includes(x) && !setDays.includes(x)),
        legsAt,
        n,
        lead,
        spacing,
        // A set run's day counts as a run's (R10 counts it).
        (d.cardioList ?? []).filter((x) => !x.any && x.act === 'run').map((x) => x.day),
      );
    }
  }
  return {
    ...withSplit,
    gymDays: gym && gymDays.length === (base.lifts ?? 0) ? gymDays : null,
    cardioDays,
    ...(n ? { cardioMins: cardioMinsAsked(d) ? (d.cardioMins ?? null) : null } : {}),
    // Nothing when it wasn't asked (one session, or the run/walk start): asked afresh once it is.
    cardioLong: longAsked(d) ? (d.cardioLong ?? null) : null,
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
    // A settings edit keeps the plan's longer length, usual lengths and long run distance unless it changes them (the
    // longer one follows a new length).
    keepLong = !!cur && easy === cur.easyMins,
    {
      days: _d,
      avail: _av,
      extra: _x,
      usual: _u,
      longKm: _k,
      longDay: _l,
      noLong: _n,
      runAns: _ra,
      runLevel: _rl,
      runFrom: _rf,
      runHist: _rh,
      runBreak: _rb,
      rw: _rw,
      at: _at,
      atWeekend: _atw,
      per: _p,
      ability: _ab,
      ...rest
    } = toSuggested(from),
    // Batch G: several activities, each with its count and usual length (the longer session 1.5 times its activity's
    // usual minutes, to 5 minutes and never under 45, as one length gives it).
    per = perActOf(f),
    usual = per ? cleanUsual(f.cardioUsual) : undefined,
    longAct = per ? longActOf({ acts, per }) : null,
    longBase = (longAct && usual?.[longAct]?.mins) || easy,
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
          ...(from.runHist ? { runHist: from.runHist } : {}),
          ...(from.runBreak ? { runBreak: from.runBreak } : {}),
          ...(from.rw ? { rw: structuredClone(from.rw) } : {}),
        }
      : {}),
    acts,
    perWeek: Math.min(7, Math.max(1, (per ? perTotal(per) : (f.cardioPer ?? 0)) + fixed.length)),
    ...(per ? { per } : {}),
    easyMins: easy,
    longMins: keepLong && cur && !per ? cur.longMins : Math.max(45, Math.floor((longBase * 1.5) / 5) * 5),
    ...(per ? (usual ? { usual } : {}) : cur?.usual ? { usual: structuredClone(cur.usual) } : {}),
    ...(cur?.longKm ? { longKm: cur.longKm } : {}),
    fixed,
    ...(days ? { days } : {}),
    // The days you could do cardio, dated with the plan (re-check of R3: a past week fitted round a rota keeps them).
    ...(f.cardioAvail?.length ? { avail: cardioAvailOf(f) } : {}),
    // None as picked; nothing when the long day wasn't asked.
    ...(f.cardioLong === 'none'
      ? { noLong: true as const }
      : typeof f.cardioLong === 'number'
        ? { longDay: f.cardioLong }
        : {}),
    ...(f.cardioExtra?.length ? { extra: structuredClone(f.cardioExtra) } : {}),
    // Cardio start time (batch D): as set; none: any time that day (point 7, 30 Dec). Its weekend one (31 Dec) only
    // while asked and switched on, and only when it differs.
    ...(f.cardioTime ? { at: f.cardioTime } : {}),
    ...((w) => (w === undefined ? {} : { atWeekend: w }))(
      weekendCardio(f) ? cleanWeekend(f.cardioTimeWeekend, f.cardioTime || undefined) : undefined,
    ),
  };
  // A ride's, swim's or row's experience kept while it is still picked; each one answered here replaces it (design B:
  // the same answers keep the day first given and the stage reached, experience.ts).
  const kept = Object.fromEntries(Object.entries(from.ability ?? {}).filter(([a]) => acts.includes(a as Activity)));
  if (Object.keys(kept).length) c = { ...c, ability: kept };
  for (const a of SPORT_LIST) {
    const e = f.cardioExp?.[a];
    if (acts.includes(a) && e && !expGap(a, e)) c = withExp(c, a, e, t);
  }
  // "Your cardio goal" (decision 4): a distance goal makes this a goal plan (as Train for something saves one): its
  // runs come from the goal, the set sessions stay beside them. The date check's choice made, or the goal as asked
  // while one is still to pick (the preview shows it; Next waits for the choice).
  const made = distGoalOn(f)
    ? goalOf(goalAnswersOf(f, f.gymDays), {
        today: t,
        runStart: c.runStart,
        pace: null,
        cur: cur?.goal,
        easyWks: goalEasyWks(f),
      })
    : null;
  // Answers unchanged from the goal in place: that goal as it is (its start, gym days and lighter weeks stay).
  const made0 = made?.final ?? made?.goal,
    goal = made0 && cur?.goal && sameGoal(cur.goal, made0) ? cur.goal : made0;
  if (goal) {
    const a = goalAct(goal.dist);
    c = { ...c, own: true, goal, fixed: c.fixed.filter((x) => x.act !== a) };
  }
  return c;
}
/** The saved split's length, "How long" (Change programme's minutes are the workouts as built for it). */
export const splitLength = (): Length | undefined => exerciseOf(cfg()).plan?.split?.length;
/** A ready-made split's days when it is picked on Change programme (Your week, 27 Dec: its days come from the days
 *  you could lift, by set-up's rules, and change on Your week): the days it has now when it keeps as many, else
 *  placed in the days you could lift; undefined to leave them to the split (none kept, or too few days). */
export function daysForSplit(id: SplitKey | 'own', n: number): number[] | undefined {
  const c = cfg(),
    now = exerciseOf(c).plan?.split,
    avail = c.settings.liftAvail;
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
/* ---------- the Cardio plan's count (review, 27 Dec, must-fix 1) ---------- */
/** The days a saved cardio plan could add a session on, in the order they are taken: the days you could do cardio
 *  without weight training first, then the weights days among them (re-review, 27 Dec: as set-up does once no free day
 *  is left; G5); never a set session's day. None stored: no day. */
function planFreeDays(p: CardioPlan): number[] {
  const c = cfg(),
    gym = c.settings.lifts > 0 ? (exerciseOf(c).plan?.split?.weekdays ?? []) : [],
    sets = [
      ...p.fixed.filter((x) => !x.any).map((x) => x.day),
      ...(p.extra ?? []).filter((x) => x.act === 'other').flatMap((x) => x.days),
    ],
    days = (c.settings.cardioAvail ?? []).filter((x) => !sets.includes(x));
  return [...days.filter((x) => !gym.includes(x)), ...days.filter((x) => gym.includes(x))];
}
/** A new runner who only runs (D11), on a saved plan. */
const planNewRunner = (p: CardioPlan): boolean => planSpacing(p) === 'new';
/** The spacing a saved plan's runs keep (R10), when Run is all it plans. */
function planSpacing(p: CardioPlan): Spacing {
  const sp = p.acts.filter(isSport);
  if (sp.length !== 1 || sp[0] !== 'run') return null;
  return p.runLevel === 'new' || p.rw ? 'new' : p.runLevel === 'some' ? 'some' : null;
}
/** The set runs in a saved plan (a new runner's 3 a week count them). */
const planSetRuns = (p: CardioPlan): number => p.fixed.filter((x) => x.act === 'run').length;
/** The most "Cardio sessions a week" on the Cardio plan: the days it can use (its own and the days you could do
 *  cardio), and for a new runner 3 less the set runs. */
export function cardioCountMost(p: CardioPlan): number {
  const cap = planNewRunner(p) ? newRunnerCap(planSetRuns(p)) : 7;
  if (!p.days) return Math.max(1, Math.min(cap, 7 - p.fixed.length));
  return Math.max(1, Math.min(cap, new Set([...p.days, ...planFreeDays(p)]).size));
}
/** The one line under the count when its most bites. */
export function cardioCountLine(p: CardioPlan): string | null {
  const most = cardioCountMost(p),
    cap = planNewRunner(p) ? newRunnerCap(planSetRuns(p)) : 7;
  // No days you could do cardio kept (a plan saved before them, G5): how to have more, not days it doesn't have.
  if (p.days && most < cap)
    return (cfg().settings.cardioAvail ?? []).length
      ? `Up to ${most}: one a day on the days you could do cardio.`
      : `Up to ${most}. Add the days you could do cardio in Settings › Exercise to have more.`;
  return planNewRunner(p) ? newRunnerLine(planSetRuns(p)) : null;
}
/** The plan with `n` cardio sessions a week (set sessions on top): as many days as sessions, days added from the days
 *  you could do cardio as set-up adds them (the long day kept when fewer). */
export function cardioCount(p: CardioPlan, n: number): CardioPlan {
  const k = Math.max(1, Math.min(n, cardioCountMost(p))),
    out: CardioPlan = { ...p, perWeek: Math.min(7, k + p.fixed.length) };
  if (!p.days) return out;
  let days = [...p.days];
  const drop = [6, 2, 0, 5, 1, 3, 4];
  while (days.length > k) {
    const x = drop.find((y) => days.includes(y) && y !== p.longDay) ?? (days.at(-1) as number);
    days = days.filter((y) => y !== x);
  }
  if (days.length < k) {
    const c = cfg(),
      plan = exerciseOf(c).plan,
      gym = c.settings.lifts > 0 ? (plan?.split?.weekdays ?? []) : [],
      legs = c.settings.lifts > 0 ? legsInWeek(c, todayNow(), plan).map((x) => x.day) : [],
      open = planFreeDays(p).filter((x) => !days.includes(x));
    days = [
      ...days,
      ...cardioDaysFrom(
        open.filter((x) => !gym.includes(x)),
        open.filter((x) => gym.includes(x)),
        legs,
        k - days.length,
        null,
        planSpacing(p),
        [...days, ...p.fixed.filter((x) => !x.any && x.act === 'run').map((x) => x.day)],
      ),
    ];
  }
  return { ...out, days: days.sort((a, b) => a - b) };
}
/** Batch G: the plan with each activity's count (two or more activities), its days as `cardioCount` finds them for
 *  the sessions in all. */
export function cardioCounts(p: CardioPlan, per: Per): CardioPlan {
  const out = cardioCount(p, perTotal(per));
  return { ...out, per: { ...per }, perWeek: Math.min(7, perTotal(per) + p.fixed.length) };
}
/**
 * Batch G: the plan with its activities changed on the Cardio plan. With two or more of run, ride, swim and row, each
 * keeps its count and one newly picked starts at 1 (a plan with one count shares it out: the activity it was for
 * keeps it); with one left, its count is the plan's.
 */
export function cardioActs(p: CardioPlan, acts: Activity[]): CardioPlan {
  const sp = acts.filter(isSport),
    was = p.acts.filter(isSport),
    one = Math.max(1, p.perWeek - p.fixed.length),
    // The counts as they are (review, M1: a plan without its own counts has them shared out from its count).
    now = perOf(p),
    { per: _p, ...rest } = p;
  if (p.own || p.goal) return { ...rest, acts };
  // The same activities: nothing changes (re-review S4: an unchanged Save adds nothing).
  // In any order (third review): switched off and on again in the sheet is the same activities.
  if (sameSet(acts, p.acts)) return p;
  // Fewer sessions than activities: no counts can say it, so it stays one count for all (re-review S4).
  if (sp.length >= 2 && !p.per && Math.max(1, p.perWeek - p.fixed.length) < sp.length) return { ...rest, acts };
  if (sp.length < 2) {
    const n = sp[0] && now ? (now[sp[0]] ?? one) : one;
    return { ...rest, acts, perWeek: Math.min(7, n + p.fixed.length) };
  }
  const per: Per = {};
  for (const a of sp) per[a] = now?.[a] ?? (!now && was.length === 1 && was[0] === a ? one : 1);
  return cardioCounts({ ...rest, acts }, fitPer(per, actsMost({ ...rest, acts })).per);
}
/** M7 (review of F2): on the Cardio plan's Activities, the activities newly picked with no answer kept for how long you
 *  can keep going, asked in the sheet before Save. Activities the plan already has wait for set-up to open again. */
export function actsToAsk(p: CardioPlan, acts: readonly Activity[]): Sport[] {
  return acts
    .filter(isSport)
    .filter((a) => !p.acts.includes(a) && (a === 'run' ? !p.runAns : !p.ability?.[a as AbilityAct]));
}
/** The first answer the Activities sheet still needs, as Save says it, or null (design B: experience.ts). */
export function actsAnswerGap(asked: readonly Sport[], ans: Partial<Record<Sport, Exp>>): string | null {
  for (const a of asked) {
    const g = expGap(a, ans[a]);
    if (g) return expGapText(a, g);
  }
  return null;
}
/** What is still to answer about an activity's experience, as Next or Save says it. */
export function expGapText(a: Sport, g: 'hist' | 'now' | 'brk' | 'today'): string {
  return g === 'hist'
    ? `Choose your ${ingOf(a)} experience`
    : g === 'now'
      ? `Choose whether you’re ${ingOf(a)} at the moment`
      : g === 'brk'
        ? 'Choose when you stopped'
        : a === 'swim'
          ? 'Choose how far you can swim today'
          : `Choose how long you can ${VERB[a]} today`;
}
const VERB: Record<Sport, string> = { run: 'run', cycle: 'ride', swim: 'swim', row: 'row' };
/** The plan with the sheet's answers kept, as set-up keeps them (experience.ts withExp). */
export function withActAnswers(p: CardioPlan, ans: Partial<Record<Sport, Exp>>, t: string): CardioPlan {
  let out = p;
  for (const a of SPORT_LIST) {
    const x = ans[a];
    if (x && !expGap(a, x) && out.acts.includes(a)) out = withExp(out, a, x, t);
  }
  return out;
}
const SPORT_LIST: readonly Sport[] = ['run', 'cycle', 'swim', 'row'];
const sameSet = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && new Set(a).size === new Set([...a, ...b]).size;
/** The most sessions a week the Cardio plan's counts can add up to. */
const actsMost = (p: CardioPlan): number => Math.min(7, cardioCountMost(p));
/** What changing the activities says (S2): which counts came down to fit, or nothing. */
export function cardioActsWords(p: CardioPlan, acts: Activity[]): string {
  const sp = acts.filter(isSport),
    now = perOf(p),
    after = cardioActs(p, acts).per;
  if (!after || sp.length < 2) return '';
  const before: Per = {};
  for (const a of sp) before[a] = now?.[a] ?? after[a] ?? 1;
  return fitWords(before, after, actsMost({ ...p, acts }));
}
/**
 * Review of batch G, S2: counts that fit `most` sessions a week, the biggest coming down a session at a time (the later
 * activity on a tie), never below 1; and which came down, so it can be said.
 */
export function fitPer(per: Per, most: number): { per: Per; lowered: Sport[] } {
  const out: Per = { ...per },
    lowered: Sport[] = [];
  const order: Sport[] = ['run', 'cycle', 'swim', 'row'];
  while (perTotal(out) > Math.max(most, Object.keys(out).length)) {
    const big = [...order]
      .reverse()
      .reduce<Sport | null>((m, a) => ((out[a] ?? 0) > (m ? (out[m] ?? 0) : 1) ? a : m), null);
    if (!big) break;
    out[big] = (out[big] ?? 1) - 1;
    if (!lowered.includes(big)) lowered.push(big);
  }
  return { per: out, lowered };
}
/** "7 sessions a week is the most: Cycle is 3 now." (S2), or nothing when nothing came down. */
export function fitWords(before: Per, after: Per, most: number): string {
  const down = (['run', 'cycle', 'swim', 'row'] as const).filter((a) => (after[a] ?? 0) < (before[a] ?? 0));
  if (!down.length) return '';
  const head = most >= 7 ? '7 sessions a week is the most' : `The days you could do cardio have room for ${most}`;
  return `${head}: ${listAnd(down.map((a) => `${ACT_NAME[a]} is ${after[a]}`))} now.`;
}
/** Exercise's pages (Your week, Option A). */
export type ExPage =
  'ex-plan' | 'ex-training' | 'ex-lift-week' | 'ex-cardio' | 'ex-goal' | 'ex-cardio-week' | 'ex-preview';
const CARDIO_DAYS = 'Days you could do cardio';
/** The days you could lift: none, or fewer than the sessions asked for (bug 3: the count is exact). */
function liftGaps(d: ExDraft): Gap[] {
  const days = liftDaysOf(d),
    label = 'Days you could lift';
  if (!days.length) return [{ q: 'avail', label, problem: 'Choose the days you could lift' }];
  // How many days the workouts need, once their count is given (L3, F2).
  const n = d.gym && d.lifts != null ? liftsOf(d) : 0,
    sets = setDaysOf(d),
    free = days.filter((x) => !sets.includes(x));
  if (free.length >= n) return [];
  // Never weights on a set session's day (the review's nit: a match day).
  return [
    {
      q: 'avail',
      label,
      problem: sets.length
        ? `Pick at least ${n} days besides your set sessions, or fewer weight training sessions`
        : `Pick at least ${n} days, or fewer sessions`,
    },
  ];
}
/** The Cardio page's counts: none for the days left, one count or each activity's Not set (L3, F2), past the room or
 *  more activities than it (review of batch G, S2 and S4: said with the way out, never saved cut down quietly). */
function countGaps(d: ExDraft): Gap[] {
  const { g, add } = gapList(),
    per = perActOf(d),
    over = perTotalLine(d)?.over;
  if (noCardioDay(d)) add('cardio-per', 'Cardio sessions a week', NO_CARDIO_DAY);
  else if (sportsOf(d).length && !per && d.cardioPer == null)
    add('cardio-per', 'Cardio sessions a week', 'Choose how many cardio sessions a week');
  else if (over) add('cardio-per', 'Sessions a week', over);
  else if (per)
    for (const a of sportsOf(d).filter((x) => per[x] == null))
      add('cardio-per', 'Sessions a week', `Choose how many sessions a week for ${ACT_NAME[a]}`);
  return g;
}
/** A valid longest session for each activity, to check the days alone (goalProblem checks both). */
const FROM_OK: Record<GoalAct, number> = { run: 30, cycle: 60, swim: 1000, row: 1000 };
const GOAL_NOUN: Record<GoalAct, string> = { run: 'run', cycle: 'ride', swim: 'swim', row: 'row' };
/** "Days you could run" with a run goal (decision 10), as Your cardio week names it. */
export const goalDaysLabel = (d: ExDraft): string => `Days you could ${GOAL_NOUN[goalActOf(d) ?? 'run']}`;
export const goalLongLabel = (d: ExDraft): string => `Long ${GOAL_NOUN[goalActOf(d) ?? 'run']} on`;
/** What "Your cardio goal" is missing, by the names the page shows. */
function goalGaps(d: ExDraft): Gap[] {
  const { g, add } = gapList(),
    x = d.cardioGoal ?? NO_GOAL_DRAFT;
  if (!x.aim) {
    add('goal-aim', 'What’s your goal?', 'Choose your goal');
    return g;
  }
  if (x.aim === 'fitness') return g;
  const dist = x.dist,
    act = dist && dist !== 'run30' ? goalAct(dist) : null;
  if (!dist || (act && !sportsOf(d).includes(act))) {
    add('goal-dist', 'At what distance?', 'Choose a distance');
    return g;
  }
  if (dist === 'run30') return g;
  if (act === 'run' && goalStarter(d)) add('goal-dist', 'At what distance?', STARTER_WHY.replace(/\.$/, ''));
  if (x.aim === 'quicker' && act) {
    const why = quickReason(d, act);
    if (why) add('goal-aim', 'What’s your goal?', `Get quicker: ${why.replace(/\.$/, '')}`);
  }
  if (!x.dated) add('goal-when', 'When?', 'Choose On a date or No date');
  else if (x.dated === 'date' && !x.date) add('goal-when', 'The date', 'Choose the date');
  if (goalFromAsked(d)) {
    const a = goalAnswersOf(d);
    if (!a.from.trim()) add('goal-from', goalFromLabel(d), `Enter your longest ${GOAL_NOUN[act ?? 'run']}`);
    else if (!goalFromOk(a)) {
      const why = goalProblem({ ...a, days: [0, 1, 2, 3, 4, 5, 6] });
      if (why) add('goal-from', goalFromLabel(d), why.replace(/\.$/, ''));
    }
  }
  if (goalNewerAsked(d) && !x.newer) add('goal-newer', 'Running for', 'Choose how long you’ve been running');
  return g;
}
/** The longest session's question, by activity (a swim or a row in metres). */
export function goalFromLabel(d: ExDraft): string {
  const a = goalActOf(d) ?? 'run';
  return a === 'swim' || a === 'row'
    ? `Longest ${GOAL_NOUN[a]} without stopping, last 30 days (metres)`
    : `Your longest ${GOAL_NOUN[a]} in the last 30 days, in minutes`;
}
/** What each of Exercise's pages is missing, by the names the page shows (bugs 7 and 8). */
export function exGaps(page: ExPage, d: ExDraft): Gap[] {
  const { g, add } = gapList();
  if (page === 'ex-plan' && !d.gym && d.cardio !== 'yes')
    add('ex-plan', 'What do you want to plan?', 'Choose Weight training, Cardio or both');
  if (page === 'ex-training') {
    if (!d.place) add('place', 'Where', 'Choose where you train');
    // H5 (fine-comb, 30 Dec): at home, what there is to train with is asked; never taken to be Nothing.
    else if (d.place === 'home' && d.kit == null) add('kit', 'What you have at home', 'Choose what you have at home');
    if (!d.level) add('level', 'Lifting so far', 'Choose how much lifting you’ve done');
    if (!d.aim) add('aim', 'Main aim', 'Choose your main aim');
    else if (d.aim === 'run' && !d.sport) add('sport', 'Which sport?', 'Choose your sport');
  }
  if (page === 'ex-lift-week') {
    g.push(...liftGaps(d));
    // L3 (F2): not set to start with.
    if (d.lifts == null)
      add('lifts', 'Weight training sessions a week', 'Choose how many weight training sessions a week');
    // The Start time is optional (point 3b, 30 Dec): none is any time that day.
    if (!d.liftMins) add('lift-mins', 'How long', 'Choose how long each workout lasts');
  }
  if (page === 'ex-cardio') {
    if (!sportsOf(d).length && !d.cardioMore?.includes('class') && !walkOn(d))
      add('cardio-acts', 'Cardio you like', 'Choose at least one kind of cardio');
    // Design B (1 Jan): each run, ride, swim or row's experience, in the order they are listed.
    // M2 (1 Jan): every question still to answer, by its words on the page.
    for (const a of SPORT_LIST.filter((x) => sportsOf(d).includes(x)))
      for (const gap of expGaps(a, d.cardioExp?.[a])) add(`exp-${gap}-${a}`, EXP_LABEL[gap](a), expGapText(a, gap));
  }
  if (page === 'ex-goal') g.push(...goalGaps(d));
  if (page === 'ex-cardio-week') {
    // G5 (Q2): the days you could do cardio, with a run, ride, swim or row (classes alone are set sessions); while they
    // are still to give, Next names them alone (review of F2): the counts wait for the room.
    const goal = distGoalOn(d);
    if (sportsOf(d).length && !cardioAvailOf(d).length)
      add(
        'cardio-avail',
        goal ? goalDaysLabel(d) : CARDIO_DAYS,
        `Choose the ${(goal ? goalDaysLabel(d) : CARDIO_DAYS).toLowerCase()}`,
      );
    else if (goal) {
      // Decision 10: with a distance goal its runs follow the days; a plan needs enough of them, weights aside.
      const f = fillExercise(d),
        why = goalProblem({ ...goalAnswersOf(f, f.gymDays), from: String(FROM_OK[goalActOf(d) ?? 'run']) });
      if (why) add('cardio-avail', goalDaysLabel(d), why.replace(/\.$/, ''));
    } else g.push(...countGaps(d));
    // M2 (1 Jan): with the days still to give, the count is still empty: counted in "N left" (after the days).
    if (!goal && sportsOf(d).length && !cardioAvailOf(d).length) g.push(...countGaps(d));
    if (cardioMinsAsked(d) && !d.cardioMins)
      add('cardio-mins', 'Each one lasts about', 'Choose how long each cardio session lasts');
    if (goal && typeof d.cardioLong !== 'number')
      add(
        'cardio-long',
        goalLongLabel(d),
        `Choose the day for the ${goalLongLabel(d).replace(/ on$/, '').toLowerCase()}`,
      );
    else if (longAsked(d) && d.cardioLong == null)
      add('cardio-long', 'A longer one on', 'Choose a day for the longer one, or None');
  }
  // The date check's choices (running.md §2.13), on the preview: one is needed, none picked to start with.
  if (page === 'ex-preview' && goalMadeOf(d)?.short && !goalMadeOf(d)?.final)
    add('goal-choice', 'Your plan', 'Choose one of the options for your plan');
  // Walk liked (set-up audit F3): its days and how long.
  if (page === 'ex-cardio-week' && walkOn(d)) {
    if (!walkOf(d)?.days.length) add('walk-days', 'Days you walk', 'Choose the days you walk');
    if (!walkOf(d)?.mins) add('walk-mins', 'Each walk lasts about', 'Choose how long each walk lasts');
  }
  // Set sessions, added on Your cardio week (set-up audit F9).
  if (page === 'ex-cardio-week') g.push(...quickSetGaps(d));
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
  /** Its date in the week shown (the coming Monday's), for the row's label (first-week fix, 31 Dec). */
  date: string;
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
/** A plan without its moves just this week (O5). */
function usualWeek(p: CardioPlan): CardioPlan {
  const { moved: _m, ...rest } = p;
  return rest;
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
/** A filled-in Your week's workouts, legs days and cardio week (weekPlan), as the preview and the save have them. */
function weekOfDraft(d: ExDraft, t: string, legsIn?: LegsDay[]) {
  const f = fillExercise(d),
    built = builtFor(f),
    legs = legsIn ?? legsOfFill(f),
    // O5: set-up is the usual week: a move just this week isn't shown here (Today, the Exercise tab, Plan week and the
    // Cardio page's This week show it).
    p = planOfFill(f, t),
    // The week the preview's dates are (set-up audit W3, M1): the coming Monday's, as Today will have it. It showed
    // this week's sessions under next week's dates, so a goal plan's long run read 60 min where Today had 65.
    mon = lookMonday(t),
    w = p ? weekPlan({ plan: rotaPlan(usualWeek(p), f, mon), date: mon, legs, longest: longestFor(t) }) : null;
  return { f, built, legs, w };
}
/** Review R3: with a rota, the usual week's cardio days fitted round the week shown's shifts and workouts, as Today
 *  will have them (exerciseplan.ts cardioWeek, rotaweek.ts). */
function rotaPlan(c: CardioPlan, f: ExDraft, mon: string): CardioPlan {
  if (offDaysNow() !== 'rota' || mon < ROTA_FIT_FROM) return c;
  const w = workNow(cfg()),
    sh = (x: string) => workOn(w, x).shift,
    week = [0, 1, 2, 3, 4, 5, 6].map((i) => {
      const date = addD(mon, i);
      return {
        date,
        off: !sh(date),
        clear: !workBusy(sh(date), sh(addD(date, -1))).length,
        gym: !!f.gymDays?.includes(dow(date)),
      };
    });
  return rotaDays(c, week, f.cardioAvail ?? c.days ?? []);
}
/** The longer session's name for its activity ("Long run", "Long ride"). */
const LONG_NOUN: Record<Sport, string> = { run: 'run', cycle: 'ride', swim: 'swim', row: 'row' };
/** Days as words: "Wednesday", "Wednesday and Thursday", "Wednesday, Thursday and Friday". */
const daysWords = (ds: readonly number[]): string => {
  const w = ds.map((x) => dayFull(x));
  return w.length > 1 ? `${w.slice(0, -1).join(', ')} and ${w.at(-1)}` : (w[0] ?? '');
};
/** Review of F4: the workouts set up already, in their order, when the draft keeps them (the same ones, in the same
 *  order) and set-up is done; null at a first set-up or with other workouts. */
function keptOrder(built: readonly { name: string }[]): string[] | null {
  const c = cfg(),
    order = c.order.filter((k) => c.workouts[k]);
  return needsSetup('exercise') ||
    !exerciseOf(c).plan?.split ||
    !built.length ||
    order.length !== built.length ||
    order.some((k, i) => c.workouts[k]?.name !== built[i]?.name)
    ? null
    : order;
}
/**
 * F4, M5 (and its review): the session each of the draft's gym days takes in the week from `mon`, by date: the usual
 * week (O5), the rotation walked forward over the draft's own days, so no workout comes twice in a row and every gym
 * day has one. At a first set-up, or with other workouts, the walk starts at `mon` from the rotation's first workout,
 * after the `firstWeek` workouts the plan's first week from a mid-week start has (first-week fix, 31 Dec: A first, as
 * Today's walk has it). With the workouts set up already, it starts at `mon` from where the rotation is then: today's
 * own workout when `mon` is today and one is logged or under way (the next one, when today isn't one of the draft's
 * days), else the one up next at the start of `mon` as Today's walk has it (nextUpAt: logs, Not training, skips and
 * moves before it counted). Today settled without a workout (Not training, a class picked or logged, or its gym block
 * skipped, as weekplan's skippedThisWeek: a block moved off today is the walk's to count where it lands), when `mon` is
 * today: today's day shows none, as it happened (a Monday with a class shows Rest), and the walk starts tomorrow from
 * the one up next then. A skip or a move later in the week shown is left out on purpose: the preview is the usual week
 * (O5), so that day can differ from Today.
 */
function previewSessions(
  built: readonly { name: string }[],
  gym: readonly number[],
  t: string,
  mon: string,
  firstWeek = 0,
): Map<string, number> {
  const order = keptOrder(built),
    end = addD(mon, 6),
    n = built.length,
    walk = (from: string, first?: number): Map<string, number> => sessionsAhead(gym, n, from, end, first);
  if (!order) return n ? walk(mon, firstWeek % n) : new Map();
  const g = mon === t ? activeGym(t) : undefined,
    logged = g && isWorkout(g.choice) ? order.indexOf(g.choice) : -1,
    b = mon === t ? blocksFor(t) : null,
    // Review of F4: today settled without a workout (any choice that isn't one, or its gym block skipped, not moved).
    off = !!b && logged < 0 && (!!g?.choice || b.base.some((x) => x.kind === 'gym' && b.skip[x.id]?.to === '')),
    from = off ? addD(t, 1) : mon,
    up = order.indexOf(nextUpAt(from)),
    first = logged >= 0 ? (gym.includes(dow(t)) ? logged : (logged + 1) % order.length) : up >= 0 ? up : undefined;
  return walk(from, first);
}
/** How many workouts the plan's first week from a mid-week start would have with the draft's answers (first-week fix,
 *  31 Dec; firstweek.ts, as the saved plan has them): 0 when the plan starts on a Monday or before this week. */
function firstWeekCount(f: ExDraft, t: string, mon: string): number {
  const c = cfg(),
    start = c.settings.start && c.settings.start > t ? c.settings.start : t;
  if (!f.gym || !f.split || !f.gymDays?.length || start >= mon) return 0;
  const k = f.split === 'own' ? ownBase(f) : f.split,
    n = builtFor(f).length,
    legs = n ? draftLegs(f, k, n, f.split === 'own') : [],
    gt = draftGymTimes(f),
    now = new Date(),
    at = `${t}T${pad(now.getHours())}:${pad(now.getMinutes())}`,
    // The plan starts when set-up is done: now, unless a start time is kept already.
    asIf: Cfg = { ...c, settings: { ...c.settings, start, startedAt: c.settings.startedAt ?? at } },
    long = longAsked(f) && typeof f.cardioLong === 'number' && sportsOf(f).length ? f.cardioLong : null;
  return placeFirstWeek({
    start,
    avail: f.liftAvail ?? f.gymDays,
    usual: f.gymDays,
    legs,
    keys: [...draftKeys(f), ...(long == null ? [] : [{ day: long, long: true, name: 'long session' }])],
    afterHard: exerciseOf(c).plan?.cardio?.noHardBeforeLegs ?? true,
    startOpen: openOnStart(asIf, start, timeOnDay(gt.wk, gt.we, dow(start)), f.liftMins || 60),
  }).length;
}
/** The legs days of the week Your week shows after a first week from a mid-week start: the walked week's
 *  (previewSessions), as the rotation moved on by the first week's workouts puts them (re-check of M2; the saved plan's
 *  readers: exerciseplan.ts legsInWeek). Null without a first week. */
function walkedLegs(f: ExDraft, built: readonly unknown[], ahead: Map<string, number>, mon: string, fw: number) {
  if (!fw || !f.gym || !f.split || !built.length) return null;
  const flags = draftLegs(f, f.split === 'own' ? ownBase(f) : f.split, built.length, f.split === 'own');
  return (f.gymDays ?? [])
    .filter((day) => {
      const i = ahead.get(addD(mon, (day + 6) % 7));
      return i != null && !!flags[i];
    })
    .map((day) => ({ day }));
}
export const previewLegs = (d: ExDraft, t = todayNow()): number[] => previewParts(d, t).legs.map((x) => x.day);
function previewParts(d: ExDraft, t: string) {
  const first = weekOfDraft(d, t),
    // F4, M5: the week Your first week shows (the coming Monday's), its workouts as Today and Exercise will have them
    // (previewSessions).
    mon = lookMonday(t),
    fw = firstWeekCount(first.f, t, mon),
    ahead = previewSessions(first.built, first.f.gymDays ?? [], t, mon, fw),
    walked = walkedLegs(first.f, first.built, ahead, mon, fw),
    same = !walked || walked.map((x) => x.day).join() === first.legs.map((x) => x.day).join();
  return { ...(same ? first : weekOfDraft(d, t, walked)), mon, ahead };
}
export function previewWeek(
  d: ExDraft,
  t = todayNow(),
): { days: PreviewDay[]; summary: string; notes: string[]; why: string } {
  const { f, built, legs, w, mon, ahead } = previewParts(d, t),
    sets = new Set((f.cardioList ?? []).map((x) => x.id)),
    goalRun = (id: string): boolean => !!provGoal(f) && !sets.has(id),
    cardioAt = f.cardioAvail ?? [],
    kinds = kindsOf(f),
    gym = f.gymDays ?? [];
  const days = [1, 2, 3, 4, 5, 6, 0].map((day): PreviewDay => {
    const items: PreviewItem[] = [],
      i = ahead.get(addD(mon, (day + 6) % 7)),
      wk = i == null ? undefined : built[i];
    // Each day's time (item 5, 31 Dec): the gym's for its side of the week, a planned session's own.
    const gt = draftGymTimes(f),
      at = timeOnDay(gt.wk, gt.we, day);
    // Set-up audit M1 (1 Jan): each session in the words and length format Your first week and Today use.
    if (wk)
      items.push({
        pill: 'Weights',
        cls: 'g',
        line: [`${wk.name} · about ${wk.mins} min`, at].filter(Boolean).join(' · '),
      });
    for (const s of (w?.sessions ?? []).filter((x) => x.day === day && x.act !== 'walk')) {
      // A goal plan's own sessions come back fixed (cardio.ts goalWeek): shown as its cardio with their lengths, not as
      // set sessions (set-up audit W3, 1 Jan).
      if (s.fixed && !goalRun(s.id))
        items.push({
          pill: sessionName(s),
          cls: 's',
          line: [isHard(s) ? 'Hard effort' : 'Easy effort', s.at ?? ''].filter(Boolean).join(' · '),
        });
      else
        items.push({
          pill: 'Cardio',
          cls: 'c',
          line: [
            sessionName(s),
            s.mins ? `${hm(s.mins)}${s.rw && !s.walkStage ? ', walks included' : ''}` : '',
            s.at ?? '',
          ]
            .filter(Boolean)
            .join(' · '),
        });
    }
    // A walk added as a set session shows on its days. Walks never take a day from the plan (cardio.ts), but a day
    // with a walk isn't called Rest (walkthrough N3: "Rest" over "Walk", and "7 rest days" for a walker).
    const walks = (w?.sessions ?? []).filter((x) => x.day === day && x.act === 'walk' && x.fixed);
    if (!items.length && !walks.length) items.push({ pill: 'Rest', cls: 'r', line: '' });
    for (const s of walks) items.push({ pill: 'Walk', cls: 's', line: s.at ?? '' });
    // Swap only where there is a day to swap with that can take what it gets (G5; the review's nit).
    return {
      day,
      date: addD(mon, (day + 6) % 7),
      kind: kinds[day] ?? 'rest',
      items,
      swap: swapsOf(f, kinds, day).length > 0,
    };
  });
  const count = (c: PreviewItem['cls']): number =>
      days.reduce((n, x) => n + x.items.filter((y) => y.cls === c && y.pill !== 'Walk').length, 0),
    rest = days.filter((x) => x.items[0]?.cls === 'r').length,
    walks = days.reduce((k, x) => k + x.items.filter((y) => y.pill === 'Walk').length, 0),
    n = (k: number, one: string, many: string): string => `${k} ${k === 1 ? one : many}`,
    summary = [
      // The days showing weights (review of F4: today settled without a workout shows none).
      count('g') ? `${count('g')} weights` : '',
      count('c') ? `${count('c')} cardio` : '',
      count('s') ? n(count('s'), 'set session', 'set sessions') : '',
      walks ? n(walks, 'walk', 'walks') : '',
      rest ? n(rest, 'rest day', 'rest days') : 'No rest day',
    ]
      .filter(Boolean)
      .join(' · ');
  const notes: string[] = [],
    legsAt = legs.map((x) => x.day),
    // The workout the day's row shows (the walked week, previewSessions: a first week that starts mid-week turns the
    // split's order), else the split's order for a gym day showing none.
    workoutOn = (day: number): string | null => {
      const at = ahead.get(addD(mon, (day + 6) % 7)),
        shown = at == null ? undefined : built[at],
        i = gym.indexOf(day);
      if (shown) return shown.name;
      return built.length && i >= 0 ? (built[i % built.length]?.name ?? null) : null;
    },
    keyOn = (day: number, fixed: boolean) =>
      (w?.sessions ?? []).find((s) => s.day === day && s.fixed === fixed && s.key && s.act !== 'walk'),
    // Why the longer session can't be on a day, in a few words (review, 27 Dec: the real reason, never the session
    // that moved).
    whyNot = (day: number): string => {
      if (!cardioAt.includes(day)) return `${dayFull(day)} isn’t a day you could do cardio`;
      const set = (w?.sessions ?? []).find((s) => s.fixed && s.day === day && s.act !== 'walk');
      if (set) return `${sessionName(set)} on ${dayFull(day)}`;
      const wk = workoutOn(day);
      if (wk) return `${wk} on ${dayFull(day)}`;
      // A run there would break the runner's spacing (R10): said before what is round it (G5 follow-up: a set run on
      // Saturday kept Sunday's long run off, and the note named Monday's legs).
      const runs = (w?.sessions ?? []).filter((s) => s.act === 'run' && s.day !== day).map((s) => s.day);
      if (spacingClashes([day], runs, spacingOf(f))) return 'runs on days in a row';
      for (const x of [(day + 6) % 7, (day + 1) % 7]) {
        const k = keyOn(x, true);
        if (k) return `${sessionName(k)} on ${dayFull(x)}`;
      }
      for (const x of [(day + 1) % 7, (day + 6) % 7])
        if (legsAt.includes(x)) return `${workoutOn(x) ?? 'Legs'} on ${dayFull(x)}`;
      for (const x of [(day + 6) % 7, (day + 1) % 7]) {
        const k = keyOn(x, false);
        if (k && k.type !== 'long') return `${sessionName(k)} on ${dayFull(x)}`;
      }
      return '';
    };
  // The longer session (D6, D10): moved off the day picked, or none at all, says so with the reason.
  const picked = f.cardioLong,
    sp = (f.cardioActs ?? []).filter(isSport),
    long = (w?.sessions ?? []).find((s) => !s.fixed && s.type === 'long'),
    // A set session that is a long one is the week's long session: nothing to say.
    setLong = (w?.sessions ?? []).some((s) => s.fixed && s.act !== 'class' && s.type === 'long');
  if (w && longAsked(d) && typeof picked === 'number' && sp.length && !setLong) {
    const name = long
        ? sessionName(long)
        : `Long ${LONG_NOUN[(perActOf(f) ? longActOf({ acts: sp, per: perActOf(f) as Per }) : null) ?? (sp.includes('run') ? 'run' : (sp[0] as Sport))]}`,
      // A reason always (re-review): a rule the cardio plan keeps, when nothing on the days round it says more.
      why =
        whyNot(picked) ||
        (!f.cardioDays?.includes(picked)
          ? `no cardio on ${dayFull(picked)}`
          : w.r10?.length
            ? 'runs on days in a row'
            : 'its rules keep it apart from other hard sessions'),
      was = f.longPicked;
    // On the day picked next to legs (F3, H3: the legs switches no longer move it), said in the same line as a swap
    // that took it there. The research keeps a long session off the day after legs (exercise.md 3.5, rule 1), so that
    // one gives the reason; the day before is allowed (rule 4).
    const after = (picked + 6) % 7,
      before = (picked + 1) % 7,
      leg = (x: number): string => `${workoutOn(x) ?? 'Legs'} on ${dayFull(x)}`,
      legs =
        long && long.day === picked
          ? [
              legsAt.includes(after) ? `the day after legs (${leg(after)})` : '',
              legsAt.includes(before) ? `the day before legs (${leg(before)})` : '',
            ]
              .filter(Boolean)
              .join(' and ')
          : '',
      swapped = typeof was === 'number' && was !== picked;
    if (long && long.day !== picked) notes.push(`${name} moved to ${dayFull(long.day)}: ${why}.`);
    else if (!long) notes.push(`No ${name.toLowerCase()}: ${why}.`);
    else if (legs) {
      // A swap took the longer session to another day (re-review): said, as "A longer one on" now says it.
      const head = swapped ? `${name} moved to ${dayFull(picked)} with the swap` : `${name} on ${dayFull(picked)}`;
      notes.push(legsAt.includes(after) ? `${head}, ${legs}: your legs may still be tired.` : `${head}: ${legs}.`);
    } else if (swapped) notes.push(`${name} moved to ${dayFull(picked)} with the swap.`);
  }
  // No free day left: cardio shares a weights day (build plan, 27 Dec), said in one line.
  const shared = [1, 2, 3, 4, 5, 6, 0].filter((x) => kinds[x] === 'both');
  if (shared.length) notes.push(`Cardio and weights on ${daysWords(shared)}.`);
  const cut = cardioCutLine(d);
  if (cut) notes.push(cut);
  // Legs on days in a row, or the day before a hard set session: only where the days leave nothing else (or a swap
  // made it), and said (review, 27 Dec).
  const inRow = legsAt.filter((x) => legsAt.includes((x + 1) % 7) || legsAt.includes((x + 6) % 7)),
    // Why a day you could lift took no weights (item 4, 31 Dec): it is the day before a long or hard session, or the
    // day after a hard one while "No hard session the day before legs" is on (a long one is only a soft note: Tom,
    // 1 Jan).
    nextToKey = (): string => {
      const keys = (w?.sessions ?? []).filter((s) => s.key && s.act !== 'walk'),
        after = exerciseOf(cfg()).plan?.cardio?.noHardBeforeLegs ?? true,
        near = (x: number) =>
          keys.find((k) => k.day === (x + 1) % 7) ??
          (after ? keys.find((k) => isHard(k) && k.day === (x + 6) % 7) : undefined),
        free = [1, 2, 3, 4, 5, 6, 0].filter((x) => (f.liftAvail ?? []).includes(x) && !gym.includes(x) && near(x)),
        k = free.length ? near(free[0] as number) : undefined,
        // The days next to that one session (another's are left unsaid rather than named wrongly).
        clear = free.filter((x) => near(x) === k);
      return k
        ? ` ${daysWords(clear)} ${clear.length === 1 ? 'is' : 'are'} next to your ${sessionName(k).toLowerCase()} on ${dayFull(k.day)}.`
        : '';
    };
  if (inRow.length && inRow.length < 7) {
    const mon = (x: number): number => (x + 6) % 7,
      starts = inRow.filter((x) => !inRow.includes((x + 6) % 7)).sort((a, b) => mon(a) - mon(b));
    for (const s0 of starts) {
      const run = [s0];
      while (inRow.includes(((run.at(-1) as number) + 1) % 7) && run.length < 7)
        run.push(((run.at(-1) as number) + 1) % 7);
      notes.push(`Weights on ${daysWords(run)}: legs back to back.${nextToKey()}`);
    }
  }
  for (const x of [...legsAt].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))) {
    const k = keyOn((x + 1) % 7, true),
      after = keyOn((x + 6) % 7, true);
    if (k) notes.push(`Weights on ${dayFull(x)}: legs the day before ${sessionName(k)}.`);
    if (after) notes.push(`Weights on ${dayFull(x)}: legs the day after ${sessionName(after)}.`);
  }
  // Q5 (G5): a planned hard session kept off a legs day is an easy one, said in a few words; one of your own any-day
  // sessions with no day free that week, said too (cardioNotes, as the Cardio plan and Train say them).
  for (const n of cardioNotes(w)) notes.push(n.text);
  if (w?.r10?.length)
    notes.push(`${w.r10.length === 1 ? 'One run' : `${w.r10.length} runs`} left out: runs on days in a row.`);
  return { days, summary, notes, why: whyLine(w?.sessions ?? [], gym, legsAt) };
}
/**
 * Why the days fall where they do (batch D, Tom's review item 12), in one line from the rules that placed them, each
 * part said only when it holds for this week: weights and planned cardio on different days (where there's room, the
 * research's advice), and no legs the day before a long or hard session (or on its day). '' when neither holds.
 */
function whyLine(sessions: readonly Planned[], gym: readonly number[], legsAt: readonly number[]): string {
  const planned = sessions.filter((s) => !s.fixed && s.act !== 'walk'),
    apart = gym.length > 0 && planned.length > 0 && !planned.some((s) => gym.includes(s.day)),
    keys = sessions.filter((s) => s.key && loadsLegs(s) && s.act !== 'walk'),
    long = keys.some((s) => !isHard(s)),
    hard = keys.some((s) => isHard(s)),
    // Legs the day after one (the longer one kept on the day asked, F3 review): not said, as it would read against the
    // line saying so.
    clear =
      legsAt.length > 0 &&
      keys.length > 0 &&
      !keys.some((k) => [k.day, (k.day + 6) % 7, (k.day + 1) % 7].some((x) => legsAt.includes(x)));
  return [
    apart ? 'Weights and cardio on different days.' : '',
    clear
      ? `No legs the day before ${long && hard ? 'your long session or a hard one' : long ? 'your long session' : 'a hard session'}.`
      : '',
  ]
    .filter(Boolean)
    .join(' ');
}
/** A day can hold a kind (G5): weights need a day you could lift, cardio a day you could do cardio, both need both;
 *  rest goes anywhere, and a set session's day is never swapped. */
function takes(f: ExDraft, day: number, k: WeekKind): boolean {
  const lift = (f.liftAvail ?? []).includes(day),
    cardio = (f.cardioAvail ?? []).includes(day);
  return k === 'rest' || (k === 'gym' ? lift : k === 'cardio' ? cardio : k === 'both' ? lift && cardio : false);
}
/** The other kinds a day can swap to, each with the nearest day of that kind where both days take what they get. */
function swapsOf(f: ExDraft, kinds: Record<number, WeekKind>, day: number): { kind: WeekKind; with: number }[] {
  const mine = kinds[day],
    dist = (a: number): number => Math.min((a - day + 7) % 7, (day - a + 7) % 7);
  if (!mine || mine === 'set') return [];
  const out: { kind: WeekKind; with: number }[] = [];
  for (const k of ['gym', 'cardio', 'both', 'rest'] as const) {
    if (k === mine || !takes(f, day, k)) continue;
    const at = [1, 2, 3, 4, 5, 6, 0]
      .filter((x) => kinds[x] === k && takes(f, x, mine))
      .sort((a, b) => dist(a) - dist(b) || a - b)[0];
    if (at != null) out.push({ kind: k, with: at });
  }
  return out;
}
/** The Swap sheet's choices for a day (D5): each other kind of day there is, swapping with the nearest day of that kind
 *  where both days can take what they get (G5: weights on a day you could lift, cardio on a day you could do cardio);
 *  null for the kind the day is already. None when there is nothing to swap with. */
export function swapOptions(d: ExDraft, day: number): { label: string; kind: WeekKind; with: number | null }[] {
  const f = fillExercise(d),
    kinds = kindsOf(f),
    mine = kinds[day],
    others = swapsOf(f, kinds, day);
  if (!mine || mine === 'set' || !others.length) return [];
  const out: { label: string; kind: WeekKind; with: number | null }[] = [
    { label: KIND_LABEL[mine], kind: mine, with: null },
    ...others.map((o) => ({ label: KIND_LABEL[o.kind as Exclude<WeekKind, 'set'>], kind: o.kind, with: o.with })),
  ];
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
    ...(isSport(a) && d.cardioExp?.[a]
      ? { cardioExp: Object.fromEntries(Object.entries(d.cardioExp).filter(([k]) => k !== a)) }
      : {}),
    // The goal's activity unticked: its distance goes (the aim stays, to pick another).
    ...(isSport(a) && d.cardioGoal?.dist && d.cardioGoal.dist !== 'run30' && goalAct(d.cardioGoal.dist) === a
      ? { cardioGoal: { ...d.cardioGoal, dist: null, choice: null } }
      : a === 'run' && d.cardioGoal?.dist === 'run30'
        ? { cardioGoal: { ...d.cardioGoal, dist: null, choice: null } }
        : {}),
    // Its count goes too: picked again, it starts Not set (L3, F2).
    ...(isSport(a) && d.cardioPerAct?.[a] != null
      ? { cardioPerAct: Object.fromEntries(Object.entries(d.cardioPerAct).filter(([k]) => k !== a)) as Per }
      : {}),
  };
}
/** An activity's experience as answered on the Cardio page (design B). */
export const setExp = (d: ExDraft, a: Sport, e: Exp): ExDraft => ({ ...d, cardioExp: { ...d.cardioExp, [a]: e } });
/** The name each experience question has in "2 left: …". */
const EXP_LABEL: Record<'hist' | 'now' | 'brk' | 'today', (a: Sport) => string> = {
  hist: (a) => expTitle(a),
  // Set-up audit M2 (1 Jan): the questions as the page writes them.
  now: (a) => nowQ(a),
  brk: () => BREAK_Q,
  today: (a) => todayQ(a),
};
/** A swap on the preview (D5): the two days exchange what they hold (lifting, cardio), so every count stays. The gym
 *  days stay in week order from where they started, as the workouts come round in turn (gymdays.ts isCyclic). */
export function swapDays(d: ExDraft, a: number, b: number): ExDraft {
  const { f, w } = weekOfDraft(d, todayNow()),
    sw = (x: number): number => (x === a ? b : x === b ? a : x),
    // The longer session goes with its day (review, 27 Dec: a swap dropped it silently): the day it is on now.
    at = (w?.sessions ?? []).find((s) => !s.fixed && s.type === 'long')?.day,
    moved =
      longAsked(d) && typeof d.cardioLong === 'number' && at != null && (at === a || at === b)
        ? (sw(at) as NonNullable<ExDraft['cardioLong']>)
        : d.cardioLong,
    out: ExDraft = {
      ...d,
      cardioLong: moved ?? null,
      ...(moved !== d.cardioLong && typeof d.cardioLong === 'number'
        ? { longPicked: d.longPicked ?? d.cardioLong }
        : {}),
      gymDays: f.gymDays ? inSessionOrder(f.gymDays.map(sw), f.gymDays) : null,
      cardioDays: f.cardioDays ? f.cardioDays.map(sw) : null,
    };
  return { ...out, daysKey: daysBasis(out) };
}

/* ---------- C10: Suggest a week ---------- */
/** The fixed sessions in Suggest a week (C10, Fable's D6): the list's set-day sessions (carried across from My own
 *  week), without "keep the same"; a run/walk one too, on its day (point 6, 30 Dec: it kept its day from cardio and
 *  was then left out of the week). */
export function suggestFixed(d: ExDraft): CardioSession[] {
  return (d.cardioList ?? []).filter((x) => !x.any).map(({ keep: _k, ...x }) => structuredClone(x));
}
/* ---------- C13: notes on rows (Fable's Q1) ---------- */
/** The same goal by what set-up asks (the distance, date, longest session, days, long day, running for and aim). */
const sameGoal = (a: Goal, b: Goal): boolean =>
  a.dist === b.dist &&
  (a.date ?? '') === (b.date ?? '') &&
  a.from === b.from &&
  // In any order: a goal saved from the sheet lists its days as picked, set-up's in week order (audit W3).
  [...a.days].sort().join() === [...b.days].sort().join() &&
  a.longDay === b.longDay &&
  !!a.newer === !!b.newer &&
  (a.aim ?? '') === (b.aim ?? '') &&
  !!a.walk === !!b.walk;
/** Set-up's suggested week is the plan as it is, so nothing is saved (no history entry, review 17 Dec). Set-up now
 *  answers the goal itself (decision 4): General fitness saves none, so a goal in place goes (with Undo). */
export function sameSuggested(cur: CardioPlan | null, want: CardioPlan | null): boolean {
  if (!want || !cur || cur.own) return false;
  return JSON.stringify(cleanCardio(asSaved(cur, want))) === JSON.stringify(cleanCardio(cur));
}
/** Re-review N1: counts that only share out a one-count plan's own count, as set-up starts from (perOf), are no change:
 *  the plan keeps its one count until something is changed. */
function asSaved(cur: CardioPlan, want: CardioPlan): CardioPlan {
  if (cur.per || !want.per) return want;
  const start = perOf({ ...cur, acts: want.acts });
  if (!start || JSON.stringify(start) !== JSON.stringify(perOf(want))) return want;
  const { per: _p, ...rest } = want;
  return { ...rest, perWeek: cur.perWeek };
}
/** Saves Your week's filled-in answers (fillExercise): the lifting (built for its length, on the preview's days), the
 *  days you could lift and do cardio, and the cardio plan (suggested, or your own week of set sessions, or none). Unchanged parts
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
        className: '',
        classes: 0,
      });
  if (!o.ok) return o;
  // Weight training off: no split left behind, so no legs days are read from it (review, 27 Dec).
  if (!gym && exerciseOf(cfg()).plan?.split) {
    const c = exCh.clearSplit();
    if (!c.ok) return c;
  }
  if (f.liftAvail) plan.setLiftAvail(f.liftAvail);
  if (gym) {
    const off = exCh.setDaysOff(!!f.liftOff && offDaysNow() === 'rota');
    if (!off.ok) return off;
  }
  if (f.cardioAvail) plan.setCardioAvail(f.cardioAvail);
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
        runHist: _h,
        runBreak: _b,
        rw: _r,
        ability: _ab,
        days: _d,
        longDay: _ld,
        noLong: _nl,
        extra: _x,
        ...from
      } = cur ?? defaultCardio(t),
      runs = list.some((x) => x.act === 'run');
    want = {
      ...(runs && f.cardioExp?.run && !expGap('run', f.cardioExp.run)
        ? withExp(from as CardioPlan, 'run', f.cardioExp.run, t)
        : from),
      own: true as const,
      fixed: structuredClone(list),
      perWeek: Math.max(1, list.length),
      // Only what the week has: walks alone store no run (review of the merge, 1 Jan).
      acts: [...new Set(list.map((x) => x.act))],
      ...(extra.length ? { extra: structuredClone(extra) } : {}),
    } as CardioPlan;
  }
  // O5: a move just this week stays with its set session only while set-up leaves that session as it was (one removed,
  // changed, or replaced by another under its id takes none).
  if (want) want = keepMoves(cur, want);
  const same = want
    ? want.own
      ? !!cur?.own && JSON.stringify(cleanCardio(want)) === JSON.stringify(cleanCardio(cur))
      : sameSuggested(cur, want)
    : !cur;
  if (!same) {
    // General fitness on a re-run stops a goal plan in place (the coordinator's call, 1 Jan): said, with Undo.
    const c = cur?.goal && !want?.goal ? A.saveStoppingGoal(() => exCh.saveCardio(want, t)) : exCh.saveCardio(want, t);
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
/** The daily goal for calories and protein is asked (batch E): with the targets shown, the day's totals or meal by
 *  meal; never when ticking meals. */
export const targetsAsked = (d: Pick<DietDraft, 'food'>): boolean => !!d.food && d.food !== 'meals';
/** Just show my targets has nothing to show without a goal, so "No goal" isn't one of its answers. */
export const noGoalOffered = (d: Pick<DietDraft, 'food'>): boolean => d.food !== 'aims';
/** The calculator is asked: a goal asked, worked out. */
export const calcAsked = (d: DietDraft): boolean => targetsAsked(d) && d.targets === 'calc';
export function dietGaps(page: DietPage, d: DietDraft): Gap[] {
  const { g, add } = gapList();
  if (page === 'diet-main') {
    if (!d.diet) add('diet', 'What do you eat?', 'Choose what you eat');
    if (!d.allergens) add('allergens', 'Allergies', 'Choose your allergies, or None');
    if (!d.food) add('food', 'How you’ll log food', 'Choose how you’ll log food');
    // "Tick meals" asks nothing about calories or protein (owner, 18 Dec).
    if (targetsAsked(d)) {
      if (!d.targets || (d.targets === 'none' && !noGoalOffered(d)))
        add(
          'targets',
          'A daily goal for calories and protein',
          noGoalOffered(d) ? 'Choose a calorie and protein goal, or No goal' : 'Choose a calorie and protein goal',
        );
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
    // An aim no longer offered (Lose under "no loss target"; Lose fat, build muscle once weight training has gone or
    // Moderate protein is on) is asked again.
    if (!aimOffered(d.aim, noLossNow(), d, recompNow()))
      add(
        'aim',
        'Your weight',
        noLossFor(noLossNow(), d)
          ? 'Choose Keep steady or Gain'
          : recompNow()
            ? 'Choose your weight aim'
            : 'Choose Lose, Keep steady or Gain',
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
/** The slim first run's two Nutrition pages: "What you eat" (diet, allergies, how food is tracked) and "Your targets"
 *  (height, weight, day to day, aim, how fast and weigh-ins; the targets shown). With "Tick meals", Your targets asks
 *  the aim alone, and height and weight for Lose fat, build muscle's protein (set-up audit C9). */
export type QuickDietPage = 'food-what' | 'food-targets';
/** An aim about weight (Lose, Gain, Lose fat, build muscle): weigh-ins are asked with it (set-up audit C7). */
export const weightAim = (aim: DietDraft['aim']): boolean => aim === 'lose' || aim === 'gain' || aim === 'recomp';
/** The calculator is for adults up to 100 (dietGaps calc-body): outside that, Your targets offers what the full pages
 *  do for those ages, your own numbers or No goal. */
export const calcOutOfAge = (d: Pick<DietDraft, 'age'>): boolean => d.age != null && (d.age < 18 || d.age > 100);
/** The full answers a slim first run's Nutrition stands for: food tracked as chosen and the targets worked out, at the
 *  pace picked (set-up audit C8: none picked for the person), height and weight kept only when ticked (C7: consent).
 *  Tick meals keeps no calorie goal; with Lose fat, build muscle, a protein target (C9, saveDiet). */
export function quickDiet(d: DietDraft): DietDraft {
  const paces = pacesFor(d.aim);
  if (d.food === 'meals') return { ...d, targets: 'none' };
  // Under 18 or over 100: the goal as chosen here (own numbers, or No goal), never the calculator.
  if (calcOutOfAge(d)) return { ...d, targets: d.targets === 'own' || d.targets === 'none' ? d.targets : null };
  return {
    ...d,
    targets: 'calc',
    // The sessions a week Exercise planned, as the full pages follow them (DietStep), so a change there carries on.
    sessions: planSessions()?.s ?? d.sessions,
    keep: d.keep === true,
    pace: d.pace && paces.includes(d.pace) ? d.pace : null,
  };
}
/** The slim pages' own names for what is missing (set-up audit M2): "Diet", not the full page's "What do you eat?". */
const QUICK_LABEL: Record<string, string> = { 'What do you eat?': 'Diet', 'Your day, mostly': 'Day to day' };
const quickLabels = (gs: Gap[]): Gap[] =>
  gs.map((g) => {
    const l = QUICK_LABEL[g.label];
    return l ? { ...g, label: l } : g;
  });
export function quickDietGaps(page: QuickDietPage, d: DietDraft): Gap[] {
  return quickLabels(quickGaps(page, d));
}
function quickGaps(page: QuickDietPage, d: DietDraft): Gap[] {
  // What you eat asks the diet, allergies and how food is tracked; the goal is Your targets' (as ticking meals, which
  // asks none, so the main page's goal gaps are left out).
  if (page === 'food-what')
    return [
      ...dietGaps('diet-main', { ...d, food: d.food ? 'meals' : null }),
      ...(d.eats ? [] : [{ q: 'eats', label: 'Meals a day', problem: 'Choose how many times a day you eat' }]),
    ];
  const q = quickDiet(d),
    weigh: Gap[] =
      weightAim(d.aim) && !d.weigh
        ? [{ q: 'weigh', label: 'How often will you weigh in?', problem: 'Choose how often you’ll weigh in' }]
        : [];
  if (keptTargets(d)) return weigh;
  if (d.food === 'meals') {
    if (!aimOffered(d.aim, noLossNow(), d, recompNow()))
      return [{ q: 'aim', label: 'Your weight', problem: 'Choose your weight aim' }];
    const body: Gap[] =
      d.aim === 'recomp' && !(d.height && d.weight)
        ? [{ q: 'body', label: 'Height and weight', problem: 'Enter your height and weight' }]
        : [];
    return [...body, ...weigh];
  }
  // Outside the calculator's ages: the goal, and own numbers as the full pages check them (floors included).
  if (calcOutOfAge(d)) return dietGaps('diet-main', q);
  return [...dietGaps('calc-body', q), ...dietGaps('calc-day', q), ...dietGaps('calc-aim', q), ...weigh];
}
/** Tick meals with Lose fat, build muscle (set-up audit C9): its protein target, from height and weight; else 0. */
function mealsProtein(d: DietDraft): number {
  if (d.food !== 'meals' || d.aim !== 'recomp' || !d.height || !d.weight || !d.age) return 0;
  return Math.round(proteinKg(d.weight, d.height) * proteinPerKg('recomp', liftsNow(), d.age));
}
function saveDiet(d0: DietDraft): Outcome {
  // "Tick meals" (owner, 18 Dec): no calorie goal is kept; with Lose fat, build muscle, protein (set-up audit C9).
  const d: DietDraft = d0.food === 'meals' ? { ...d0, targets: 'none' } : d0,
    pick = d.food ? trackOf(d.food) : null,
    mp = mealsProtein(d);
  const keep = keptTargets(d),
    base = answersNow(),
    r = d.targets === 'calc' ? calcResult(d) : null,
    t = keep
      ? {}
      : d.targets === 'own'
        ? { kcal: d.kcal ?? 0, protein: d.protein ?? 0, carbs: 0, fat: 0, fibre: 0 }
        : r
          ? { kcal: r.kcal, protein: r.protein, carbs: r.carbs, fat: r.fat, fibre: r.fibre }
          : { kcal: 0, protein: mp, carbs: 0, fat: 0, fibre: 0 };
  // Weigh-ins on a chosen day (16 Dec): weight tracking on for every day or once a week; never leaves no weigh-in days.
  // Asked with the calculator, and with a weight aim (set-up audit C7): otherwise they stay as they are.
  const weigh = calcAsked(d) || (d.food === 'meals' && weightAim(d.aim)) ? (d.weigh ?? null) : null;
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
    // Calories as they were with Tick meals (it shows none), so a later switch to a mode with targets keeps them.
    track: {
      ...base.track,
      food: pick?.food ?? 'meals',
      kcal: d.food === 'meals' ? base.track.kcal : d.targets !== 'none',
      // Body measurements (batch F): the set-up choice, or the plan's when it wasn't answered.
      body: d.body ?? base.track.body,
    },
    // The day's totals or meal by meal (batch E: two of the four answers).
    ...(pick?.food === 'mfp' ? { macroBy: pick.byMeal ? ('meal' as const) : ('day' as const) } : {}),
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
  // The aim the targets were worked out for (set-up audit C6), kept whether or not height and weight are; with Tick
  // meals the aim it asked, whichever it is (review of the merge, 1 Jan: Settings › Nutrition shows it).
  const aimAsked = !!r || !!mp || (d.food === 'meals' && aimOffered(d.aim, noLossNow(), d, recompNow()));
  // Targets kept as they were (walkthrough N6): so is the aim they were worked out for.
  if (!keep)
    plan.setWorked(
      aimAsked && d.aim
        ? { aim: d.aim, ...(d.pace && pacesFor(d.aim).includes(d.pace) ? { pace: d.pace } : {}) }
        : null,
    );
  // Lose fat, build muscle picked here reaches the training aim (set-up audit F8), as it trains as Build muscle.
  if (d.aim === 'recomp' && (r || mp)) recompToTraining();
  // The allergies, kept with the meal preferences (recipes leave out what has them).
  commit(setAllergens(cfg(), d.allergens ?? [], todayNow()));
  // Meals a day, as asked (set-up audit M15).
  if (d.eats && d.eats !== eatsNow()) A.setEatingTimes(d.eats);
  return o;
}

/** Nutrition's Lose fat, build muscle on the training side too (set-up audit F8): a lifting aim of Build muscle or
 *  General fitness becomes it (it trains as Build muscle), unless the workouts were changed by hand. Get stronger and
 *  Help with a sport are kept: they train for something else. */
function recompToTraining(): void {
  if (!liftsNow() || needsSetup('exercise') || workoutsEdited()) return;
  const d = draftOf('exercise');
  if (d.aim !== 'muscle' && d.aim !== 'general') return;
  const was = editing;
  saveArea('exercise', { ...d, aim: 'recomp', split: d.aim === 'muscle' ? d.split : null });
  editing = was;
}
/** What the person wants from lifting, each with what it sets. */
export const LIFT_AIMS: readonly { v: NonNullable<ExDraft['aim']>; l: string; meta: string }[] = [
  { v: 'strength', l: 'Get stronger', meta: 'Lift heavier; fewer reps, longer rests' },
  { v: 'muscle', l: 'Build muscle', meta: 'Moderate weights, more sets' },
  // Tom, 31 Dec: trained exactly as Build muscle (splits.ts muscleAim).
  { v: 'recomp', l: 'Lose fat, build muscle', meta: 'Trains as Build muscle' },
  { v: 'general', l: 'General fitness', meta: 'A bit of everything' },
  { v: 'run', l: 'Help with a sport', meta: 'Training around your matches or races' },
];
/** The lifting aims Exercise offers (set-up audit F8): with Nutrition planned, "Lose fat, build muscle" is asked there
 *  (Your weight), so it is left out here. */
export function liftAims(): readonly (typeof LIFT_AIMS)[number][] {
  return areaOn('diet') ? LIFT_AIMS.filter((a) => a.v !== 'recomp') : LIFT_AIMS;
}

/* ---------- Study ---------- */
/** What one subject is missing, if anything. */
export function subjectProblem(x: SubjectDraft): string | null {
  if (!x.name.trim()) return 'Enter what you are studying';
  if (!x.target) return 'Choose a target: a day, a week or a month';
  if (!(x.mins > 0))
    return `Choose your study time ${x.target === 'daily' ? 'a day' : x.target === 'weekly' ? 'a week' : 'a month'}`;
  if (!x.days.length) return 'Choose the days you study';
  if (x.exam && !x.until) return 'Choose whether study stops at the exam';
  return null;
}
/** The minutes each day of a week's or a month's days gets as set-up places them (weekShares, which add up to the
 *  week), least and most (review nit: "1 h 25 to 1 h 30 a day" when they differ). */
export function shareRange(x: SubjectDraft): [number, number] {
  const all = weekShares(x.target === 'monthly' ? monthShare(x.mins) : x.mins, x.days),
    on = x.days.map((d) => all[d] ?? 0);
  return [Math.min(...on), Math.max(...on)];
}
/** A study time is asked, optional, when a subject has study days (optional, so someone who already plans their week
 *  is never held up on Study by it; blank is any time that day). */
export const studyTimeAsked = (d: StudyDraft): boolean => d.subjects.some((x) => x.days.length > 0);
export function studyGaps(d: StudyDraft): Gap[] {
  if (!d.subjects.length)
    return [{ q: 'subjects', label: 'What are you studying?', problem: 'Add what you are studying' }];
  return d.subjects.flatMap((x) => {
    const p = subjectProblem(x),
      name = x.name.trim() || 'A subject';
    return p ? [{ q: 'subjects', label: name, problem: `${name}: ${p}` }] : [];
  });
}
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
      days: x.days,
      exam: x.exam,
      until: x.exam ? (x.until ?? null) : null,
    })),
    d.gone,
    undefined,
    // Each study day at the time (study after a workout on a gym day); blank: no time (any time that day). The
    // weekends at theirs while it is on (31 Dec).
    studyTimeAsked(d) ? draftStudyTimes(d) : undefined,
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
    ...(d.timeWeekend != null && weekendStudy(d) ? { timeWeekend: d.timeWeekend } : {}),
  });
  return o;
}

/* ---------- Your week ---------- */
/** Your week: sleep and work (onboarding redesign, 20 Dec: the gym's days and time are asked in Exercise, and a
 *  session's length comes from the workouts). "Do you work set hours?" is optional (Tom, 30 Dec): blank is no work. */
export function weekGaps(d: WeekDraft): Gap[] {
  const { g, add } = gapList();
  if (!d.wake) add('wake', 'Wake up', 'Choose when you wake up');
  if (!d.bed) add('bed', 'Go to bed', 'Choose when you go to bed');
  if (d.works) {
    // As given first (H6): cleaning would quietly turn a half-made rota into the week that was there before.
    const w = cleanWork(d.work),
      p =
        workProblem(d.work) ??
        (w && !(w.mode === 'same' && !w.week.some(Boolean)) ? workProblem(w) : 'Add your work hours');
    if (p) add('work', 'Work hours', p);
  }
  return g;
}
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
    gymWeekend: d.gymTimeWeekend,
    gymMins: gymMinsOf(d),
    // Answered No (or left blank): no work, so hours stored before are cleared (G2: not an unanswered Pattern, which
    // saves nothing).
    work: d.works ? d.work : noWork(),
    // Being set up (with some days' own times): each day keeps its own; only the days without are filled.
    fillGaps: needsSetup('planner'),
  });
}
/** Exercise saved with Your day on (onboarding redesign, 20 Dec): Your week's gym blocks take its times, the
 *  weekdays' and the weekends' (point 3, 30 Dec), none being any time that day (3b). Your week still to set up: its
 *  answers keep them for then. Set up already: its gym blocks move to them, the rest as it is. The time held follows
 *  the rebuilt workouts' length too (final review S6), so a shorter workout holds less time. */
function carryGymTime(d: ExDraft): Outcome {
  if (!d.gym || !liftsNow()) {
    plan.setGymKept(undefined, undefined);
    return done;
  }
  const { wk, we } = draftGymTimes(d),
    // The times kept for a workout that lands on the other side of the week later (31 Dec), while the switch is asked
    // and the weekends differ; gone with the switch off or not asked. Kept with Your day off too (review nit).
    keptWe = weekendGym(d) ? cleanWeekend(we, wk || undefined) : undefined;
  plan.setGymKept(keptWe === undefined ? undefined : wk, keptWe);
  if (!areaOn('planner')) return done;
  if (needsSetup('planner')) {
    keepDraft('planner', { ...draftOf('planner'), gymTime: wk, gymTimeWeekend: we });
    return done;
  }
  const pf = plannerFrom(cfg().schedule),
    mins = gymMinsOf(weekDraft()),
    w = workNow(cfg()),
    sch = cfg().schedule,
    days = splitGymDays();
  // The weekdays' time and the weekends' as the week has them (it compared Monday's alone, so a new weekend time was
  // missed): only each gym block's length follows the new one (L1 review M2). Each block keeps its own start and each
  // day its own wake-up and bedtime; nothing else in the week is redone. Saved only on a change.
  const now = gymTimesNow(sch),
    same =
      days.length > 0 &&
      days.every((day) => (sch[day] ?? []).some((b) => b.kind === 'gym')) &&
      (now.wk === undefined || now.wk === wk) &&
      (now.we === undefined || now.we === we);
  if (same) {
    // The length unchanged too (L1 re-review): nothing to do, so a block the person made longer or shorter stays.
    if (pf.gymMins === mins) return done;
    const off = (b: Block): boolean => b.kind === 'gym' && (b.s ? b.e !== addMins(b.s, mins) : b.m !== mins);
    if (!Object.values(sch).some((bs) => bs.some(off))) return done;
    dated(() => {
      for (const bs of Object.values(cfg().schedule))
        for (const b of bs) {
          if (b.kind !== 'gym') continue;
          // At no time (3b): its minutes are its length.
          if (b.s) b.e = addMins(b.s, mins);
          else b.m = mins;
        }
    });
    save('cfg');
    return done;
  }
  // The gym blocks' length from the workouts, as Your week's set-up does (26 Dec). No work is assumed:
  // a week without Work blocks gets none from plannerFrom's starting work days.
  return setUpPlanner({
    ...pf,
    workDays: hasWorkBlocks(cfg().schedule) ? pf.workDays : [],
    gymDays: days,
    gymWeekday: wk,
    gymWeekend: we,
    gymMins: mins,
    work: w,
  });
}

/** The workouts on the week (F3, H1): a week with none yet (Your day off, or still to set up) gets one on each of the
 *  split's days at no time (any time that day, as Today's Any time today shows it), as long as the workouts; Your
 *  day's answers give them their time later, or none. A week that has them already
 *  moved them with the days (saveExercise, carryGymTime); with Your day off their length follows the workouts here,
 *  as carryGymTime does with it on (F3 review). Weight training off: the ones set-up wrote leave the week; one
 *  the person added stays. */
function gymToWeek(): Outcome {
  const sch = cfg().schedule,
    days = splitGymDays(),
    mins = gymMinsOf(weekDraft()),
    has = Object.values(sch).some((bs) => bs.some((b) => b.kind === 'gym'));
  let next = sch;
  if (days.length && !has) next = untimedGym(sch, days, mins);
  else if (days.length && !areaOn('planner') && plannerFrom(sch).gymMins !== mins)
    next = Object.fromEntries(
      Object.entries(sch).map(([d, bs]) => [
        d,
        bs.map((b) => (b.kind !== 'gym' ? b : b.s ? { ...b, e: addMins(b.s, mins) } : { ...b, m: mins })),
      ]),
    );
  else if (!days.length && has && !liftsNow())
    next = Object.fromEntries(
      Object.entries(sch).map(([d, bs]) => [d, bs.filter((b) => b.kind !== 'gym' || b.by !== 'setup')]),
    );
  if (JSON.stringify(next) === JSON.stringify(sch)) return done;
  dated(() => {
    cfg().schedule = next;
  });
  save('cfg');
  return done;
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
      dayFromLook = false;
      walkBack = false;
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
    ex = area === 'exercise' ? fillExercise(d as ExDraft) : null,
    // Opened from Your first week (not Settings): Your day, brought on by a time set here, opens next (as Plan by's
    // did). From Settings or a tab its card asks instead.
    look = fromLast(area) && !fineFromSettings,
    // A first run asks Your day next on its own page: no message needed there.
    flowNow = inFlow(),
    exWas = ex ? exTimesBefore() : null,
    studySnap = snaps.study as StudyDraft | undefined,
    // A study time before this save, on weekdays or (31 Dec) at weekends: as opened, else as kept.
    studyWas =
      area === 'study' &&
      !!(
        (studySnap?.time ?? setupOf().studyAt) ||
        (studySnap ? weekendStudy(studySnap) && studySnap.timeWeekend : setupOf().studyAtWeekend)
      );
  // A time set on the step brings Your day (31 Dec), before the gym time is carried, which needs it.
  let dayOn = false,
    gymOn = false;
  const back = snapshot(['cfg']),
    o = ex
      ? then(
          then(saveExercise(ex), () => {
            if (exWas && exTimeSet(exWas, ex)) {
              dayOn = timeSet();
              gymOn = dayOn && !!exTimes(ex).gym && exTimes(ex).gym !== exWas.gym;
            }
            return carryGymTime(ex);
          }),
          gymToWeek,
        )
      : area === 'diet'
        ? saveDiet(quick ? quickDiet(d as DietDraft) : (d as DietDraft))
        : area === 'study'
          ? then(saveStudy(d as StudyDraft), () => {
              const st = d as StudyDraft;
              // Only a study time newly set: study is placed at it with Your day on or off.
              const t = draftStudyTimes(st);
              if (studyTimeAsked(st) && (t.wk || t.we) && !studyWas) dayOn = timeSet();
              return done;
            })
          : saveWeek(d as WeekDraft);
  if (!o.ok) {
    back();
    return o.problem;
  }
  // Meal reminders follow how food is tracked (batch E review).
  if (area === 'diet') A.foodRemindersFollow();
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
    dayFromLook = false;
    walkBack = false;
  }
  // The last area saved: the last look, before Today.
  settle();
  if (started && !inFlow()) last = true;
  if (dayOn && look && needsSetup('planner')) {
    openArea('planner');
    dayFromLook = true;
  }
  // From Settings or a tab (review of G4): Your day came on with no page of its own, so the person is told (its card
  // asks for wake-up and bedtime if it needs them).
  else if (dayOn && !flowNow)
    toast(gymOn ? 'Your day is on, so your workout time can go in your week.' : 'Your day is on.');
  emit();
  return null;
}
/** More than one area is left: one can be dropped (at least one stays). Never Your day (set-up audit C2, 1 Jan): it is
 *  asked for everyone planning something timed, and every time after it is fitted round it. */
export const canDrop = (area?: SetupArea): boolean => flowAreas().length > 1 && area !== 'planner';
/** "Don't plan {area}": the area is switched off (as in Settings, where it can come back) and the flow moves on. It says
 *  so with Undo (set-up audit C1, 1 Jan: one tap dropped a whole area), which brings it back at the page it was on,
 *  with its answers. Undo, not a question first: most taps are meant, and Undo costs nothing when they are. */
export function dropArea(area: SetupArea): void {
  if (!canDrop(area)) return;
  const back = snapshot(['cfg']),
    draft = drafts[area],
    stored = lsGet(SETUP_DRAFT),
    at = pageAt[area],
    wasLast = last;
  A.setArea(area, false);
  dropStored(area);
  delete pageAt[area];
  if (editing === area) editing = null;
  fineFromSettings = false;
  settle();
  emit();
  // Put back only if nothing has changed the plan since (a merge from another device), as every Undo is.
  const after = fingerprint(['cfg']);
  toast(`${AREA_NAME[area]} won’t be planned`, () => {
    if (fingerprint(['cfg']) !== after) return "It has changed since, so it wasn't put back";
    back();
    if (draft) drafts = { ...drafts, [area]: draft };
    if (stored) lsPut(SETUP_DRAFT, stored);
    if (at) pageAt[area] = at;
    last = wasLast;
    emit();
    return undefined;
  });
}

/* ---------- progress (set-up audit F5, 1 Jan): a thin bar, no step count ---------- */
/** How far through set-up the page shown is, 0 to 1: the pages of the areas before it and its place in its own, over
 *  every page the areas, the habits and Your first week show for the answers so far. Null outside a first run. */
/** The bar as last drawn: its fill, the step it was on and the steps there were then (review of the merge, 1 Jan: it
 *  never drops when an answer adds pages). */
let bar: { p: number; done: number; total: number; from: { p: number; done: number } } | null = null;
export function progressNow(): number | null {
  const raw = progressRaw();
  if (!raw) {
    bar = null;
    return null;
  }
  const { done, total } = raw;
  // Pages added or taken away: hold the fill drawn last, at the step it was drawn on, and share out what is left.
  const from = !bar ? { p: (done + 1) / total, done } : bar.total === total ? bar.from : { p: bar.p, done: bar.done };
  const left = total - 1 - from.done,
    p =
      done >= from.done
        ? left > 0
          ? from.p + ((1 - from.p) * (done - from.done)) / left
          : 1
        : (from.p * (done + 1)) / (from.done + 1);
  bar = { p, done, total, from };
  return Math.min(1, p);
}
/** The step shown and the steps in all, as progressNow counts them. */
function progressRaw(): { done: number; total: number } | null {
  const view = flowView();
  if (!view || view === 'areas' || !setupOf().flow) return null;
  const areas = flowAreas(),
    count = (a: SetupArea): number => Math.max(1, pagesOf(a, draftOf(a)).length),
    habits = cfg().settings.track.habits ? 2 : 0,
    total = areas.reduce((n, a) => n + count(a), 0) + habits + 1;
  let done = 0;
  if (view === 'last') done = total - 1;
  else if (view === 'habits') done = total - 1 - habits + (habitsPage() === 'list' ? 1 : 0);
  else {
    for (const a of areas) {
      if (a === view) break;
      done += count(a);
    }
    const ps = pagesOf(view, draftOf(view)),
      key = pageOf(view, draftOf(view));
    done += Math.max(
      0,
      ps.findIndex((p) => p.key === key),
    );
  }
  return { done, total };
}
