// What an older version of the app, still cached on a phone, drops when it saves (L6 r1 #5, L5 r1 #14, unified at
// the L4-L6 integration). Its own cleaning throws away what it doesn't know: saved over the account's copy, that would
// undo a newer device's choices (an exercise split gone, study plans gone, a Pescatarian plan read as Vegetarian again,
// meal reminders gone, cardio sessions and meal tick times gone).
//
// One mechanism for all of it: every save carries the format it was written in (`fmt`, a whole number; FMT is this
// version's). Each thing a later version owns is listed with the format that introduced it (`since`). A save whose
// format is below that cannot know it, so the stored copy's is carried forward in its place: by the Worker before it
// cleans a save (api.ts putDoc), and by the app when this phone's own copy was last written by an older version
// (docs.ts, sync.ts). A save at or above it is taken as it is, so a deliberate change made on a newer app always wins,
// a removal included (undoing the first study plan change leaves no plans; clearing every reminder leaves none).
// Format levels:
// - 0: no marker at all. The production app (0f26c2c) is the only older app in the wild, and it predates all of the
//   redesign, so a save with no format knows none of it.
// - 1 (FMT_I): what the redesign's phases A to K added (no app of theirs ever shipped, so none sends 1 to 3): the plan's
//   dated history and its ledger, goals, the coach's store, the trainer's answers, rewards, the meal ideas'
//   preferences, the festive looks, a meal option's allergens, a skip's plan and a set's own weight.
// - 4 (Phase L4): the exercise plan, an exercise's own rest, and cardio logs.
// - 5 (Phase L5; L5's own marker `plans: 1` is read as 5): study plans, the 25/5 timer, and which plan a study block,
//   tick, extra or timer is for, with a tick's real start and finish.
// - 6 (Phase L6): diet type, meal times, what a meal option has, and meal tick times and the calorie note.
// - 7 (Phase L2, built after L4 to L6): the display name and the set-up state (areas still to set up, Planner on).
// - 8 (Phase L3): the work hours (dated), how food was tracked before Diet was switched off (set-up's `food`), and on
//   a day: a workout's real start and finish, when a cardio session was done, and things planned at another time that
//   day only.
// - 9 (the first run's follow-ups): the set-up dated in the plan's history (a day doesn't count an area still to set up,
//   and keeps that figure once it is; dated.ts waitingOn). An older app keeps the set-up but drops those entries.
// - 10: the last name (Settings → Your name, 15 Dec). Its own format, as a format 9 build may already be on staging.
// - 11: your own colour (Settings → Appearance, 15 Dec): `tint`, with `look` kept as the nearest palette.
// - 12: sex, from About you (15 Dec).
// - 13: festive mode's switch (15 Dec).
// - 14: the first run's set-up flow under way (set-up's `flow`, 15 Dec).
// - 15: when a habit is due (a habit's `when`: chosen days or times a week, 16 Dec).
// - 16: units (Settings → Units, 16 Dec).
// - 17: the calorie calculator's kept answers (`calc`, 17 Dec).
// - 18: the month and year of birth (`born`, 17 Dec), from About you.
// - 19: Hide numbers (`hideNumbers`, 17 Dec). 20: paused study plans (`pausedPlans`, 17 Dec).
// - 21: monthly study targets (`studyMonth`, 18 Dec). The plan itself stays weekly with the month's weekly share, so an
//   older app plans it the same; only the month figure is carried.
// - 22: tracking macros meal by meal (`macroBy`, 18 Dec), dated: an older app logs by the day's total.
// - 23: the "Your health" answers (`health`, 20 Dec). Erased on 22 Dec: no longer carried; cleaning drops them.
// - 24: the sport of "Help with a sport" (`sport` in the trainer's answers and the stored split, 21 Dec). The aim stays
//   'run', which an older app reads as "Help my running"; the sport is put back where its save drops it. The home kit
//   (20 Dec) ships in the same release, so format 24 is its too: what there is at home and the heaviest dumbbell, the
//   kit in the trainer's answers and in a home plan built from it, and on a day done at home its kit and what it was
//   picked for, and a swap to an exercise from the kit (one an older app doesn't know, so its cleaning drops it).
// - 25: "My physio's exercises" (21 Dec): the list (`physio`, on the plan itself, not dated) and a day's ticks (`px`).
//   Its own format, as a format 24 build (the home kit) may already be on staging without it. An entry's edit time
//   (`at`) and the list's removals (`gone`), for merging two phones' lists (merge.ts), are format 25 too: no app has
//   the list without them, and an older app carries the whole list as it is.
// - 26: Meal preferences for recipes (`foodPrefs`, 21 Dec): Lower saturated fat, Less salt, Moderate protein and eating
//   3 times a day, not dated: an older app keeps them when it saves. (25 is the physio list's, on main: this one comes
//   after it, so neither release reads the other's as its own.)
// - 27: "Stretch at the end of sessions?" and the remembered "Tick Stretch for today too?" (`stretchEnd`,
//   `stretchTick`, yoga batch C, 21 Dec), not dated: an older app keeps them when it saves. Its own format, after the
//   recipes branch's 26.
// - 28: race plans batch 6a (21 Dec): a goal plan's gym days (`gym`, with the split it switched from), its gym easier
//   weeks lined up (`lineUp`), leg exercises added "after the race" (`later`) and its lightened weeks (`lighter`), on
//   the cardio plan's goal (exercise.cardio.goal). An older app's cleanGoal drops them; they are put back where the
//   same goal comes back without them (same distance, start, date, days and long-run day), on the plan and in each
//   dated change's copy, so a week gone by keeps what it had. Main has 25 (physio) and 26 (recipes' Meal
//   preferences), yoga batch C 27 (stretch): 6a takes 28.
// - 29: race plans batch 6b (22 Dec): a goal's walk breaks in long runs (`wr`, and `wrOff` on a walk-break finish
//   plan with them switched off), its recent time (`recent`) and a new marathon plan's long run (`top`), and the
//   cardio plan's steps in hard sessions (`steps`). An older app drops them; they are put back as format 28's goal
//   parts are (a change it makes on a new date has no stored twin, so its copy reads the stored plan). A ride or swim goal (6b's new distances) is unknown to an older
//   app's cleanGoal, which deletes it: a save below 29 with no goal gets the stored ride or swim goal back whole, on
//   the plan and in each dated change's copy, so it never loses one it couldn't show.
// - 30: Team and Racket sport's exercises (22 Dec): the side lunges, hip adduction and the side-lying raise, the cable
//   Pallof press and the outward shoulder turns are new to the library. An older app's cleaning keeps a day's "this
//   day only" swap only to an id it knows (validate.ts), so its save would drop a swap to one of them: such a swap is
//   put back as format 24's swaps to the home kit are (`gym.swap.sport`, SPORT_IDS). Its cleanOwn (ownsplit.ts) drops
//   them from "Your own" the same way (its workouts keep any id): a Your own saved back as the stored one with exactly
//   those exercises taken out gets the stored one back (`own.sport`, review 22 Dec). Nothing new is stored on the
//   plan.
// - 31: eating times (22 Dec): how many times a day (`eats`: 3, 5 or 6), dated as macroBy is, so an older app keeps
//   the setting and its history entries when it saves; and on a day, the morning and evening snacks' logs and picks
//   (`meals.amsnack`, `meals.evesnack`, `pick.amsnack`, `pick.evesnack`), which an older app's cleaning drops. It
//   can't show those slots, so it never removed them on purpose: they are put back where its save lacks them. Days
//   compacted already keep the meal count they had (frozen in the ledger), so no ledger part.
// - 32: cardio extras (23 Dec): a 2 km row goal (`row2000`), unknown to an older app's cleanGoal, which deletes it: a
//   save below 32 with no goal gets the stored row goal back whole, on the plan and in each dated change's copy, as
//   format 29 does for rides and swims. Saved routes (`settings.routes`), kept when an older app saves. A ride to work
//   (`work` on a day's cardio log), which an older app's cleanLog drops: put back on the same session (same id and
//   activity) saved without it. #155 (eating times) has 31: this takes 32.
// - 33: workout extras (23 Dec): the effort tap's switch (`effortTap`, not dated); an exercise's hold on each rep and
//   each side (`hold`, `side`), in the workouts and in "Your own", put back where the same exercise (same workout or
//   day, same id, same unit) comes back without them; and on a day, Lighter today (`gym.lite`) and the effort taps
//   (`gym.eff`), for the same workout. An older app can't show any of them, so it never removed them on purpose.
// - 34: study round two (23 Dec): the timer's preset and "Hide the clock" (`pomLen`, `hideClock`), each exam's hours
//   needed and extra time (`examPace`) and each plan's topics (`topics`), none dated; and on a day, practice papers
//   (`pp`), a study tick's or extra's type and topic (`ty`, `tp`), and a running timer's preset, added minutes, type and
//   topic (`pl`, `plus`, `ty`, `tp`). Workout extras have 33: this takes 34.
// - 35: "Also leave out" (`foodLeaveOut`, 23 Dec): pork, beef, alcohol in cooking, onion and garlic, left out of the
//   recipes; not dated, so an older app keeps the ticks when it saves. Study round two has 34: this takes 35.
// - 36: "How should it plan your days?" (26 Dec): set-up's `planBy` (Just the days or Days and times), `planChosen`
//   (the person chose it, rather than it being worked out from an older plan), `studyAt` (the
//   study time chosen), `times` (Days and times switched Your week on) and `splitPick` (the split picked with Change
//   on the slim Your week). An older app's cleanSetup drops them: they are put back where its save lacks them, as
//   format 14 does for `flow`, so its save never turns Just the days into Days and times (worked out again from the
//   week) or loses the study time.
//
// A save below format 1 has no history of its own: it starts from the stored history and ledger, and what it changed
// against the stored plan is a change made today (the UK's today on the Worker), so no day gone by reads differently
// (basePlan). The same happens when the combined history would be over its size budget.
//
// The past never changes: for a dated key, its entries in the plan's history (and its part of the ledger) come from
// the stored copy too, so the days gone by read exactly as before. Everything else in the save is the older app's
// own, as it sent it, dated as it dated it.
//
// The app never carries over a change the person made on this version before the account's copy was seen, offline or
// across a restart (L6 r2 #1, docs.ts): for a dated key they changed, only its past is carried (`changed`).
// One exception, by design (int r1 nit 5): a key set offline and set back, the same day, to the value cleaning filled
// in counts as unchanged (the day's changes merge into one, which then holds nothing for it), so the account's value
// is taken, as after Undo. Only a key the older copy lacked is recorded at all: one it has, its app knew. A copy
// with no history of its own (the production app's) starts from the account's history instead (basePlan), its
// changes, the person's offline ones included, dated from the day it is combined.
//
// Decided (L6 r2 #3, the coordinator): the stored diet wins over an older app's save. An older app's answers sheet
// can set its answers' diet, but that save is below the diet's format, so the stored diet type is carried forward and
// the older app's diet answer is ignored (validate.ts makes the answers follow the diet type). Rare and transient: it
// lasts only until that phone updates. The same holds for the study plans (integration): once stored, they win over
// an older app's single study target and exam, which are worked out again from the plans (studyMirrors, settleStudy).
import type { DocName } from '../limits.ts';
import { addD } from './dates.ts';
import { type DatedCfg, MAX_HISTORY_BYTES, stable, versionOn, withHistory } from './history.ts';
import { EXERCISES } from './library.ts';
import { plansStored, withStudyPlans } from './studyplans.ts';
import type { Cfg } from './types.ts';
import { cleanCfg, cleanDoc, cleanSetup } from './validate.ts';

/** The format this version writes with every save (and with this phone's copy of each document). */
export const FMT = 36;
/** The formats that introduced what is carried. */
export const FMT_I = 1,
  FMT_L4 = 4,
  FMT_L5 = 5,
  FMT_L6 = 6,
  FMT_L2 = 7,
  FMT_L3 = 8,
  FMT_FU = 9,
  FMT_LN = 10,
  FMT_TINT = 11,
  FMT_SEX = 12,
  FMT_FESTIVE = 13,
  FMT_FLOW = 14,
  FMT_WHEN = 15,
  FMT_UNITS = 16,
  FMT_CALC = 17,
  FMT_BORN = 18,
  FMT_HIDENUM = 19,
  FMT_PAUSE = 20,
  FMT_MONTH = 21,
  FMT_MACRO = 22,
  FMT_SPORT = 24,
  FMT_KIT = 24,
  FMT_PHYSIO = 25,
  FMT_FOOD = 26,
  FMT_STRETCH = 27,
  // Race plans 6a: the goal's gym days, lined-up easier weeks, leg exercises for after the race and lighter weeks.
  FMT_GOAL = 28,
  // Race plans 6b: walk breaks, a recent time, the marathon's long run, steps in hard sessions, ride and swim goals.
  FMT_6B = 29,
  // Team and Racket sport: a day's swap to one of the library's new exercises.
  FMT_TEAM = 30,
  // Eating times: how many times a day (dated) and a day's morning and evening snacks.
  FMT_EATS = 31,
  // Cardio extras: a 2 km row goal, saved routes and a ride to work.
  FMT_ROW = 32,
  // Workout extras: the effort tap's switch, an exercise's hold and each side, a day's Lighter today and effort taps.
  FMT_WORKOUT = 33,
  // Study round two: timer presets, hours needed and extra time, topics, block types and practice papers.
  FMT_STUDY2 = 34,
  // "Also leave out": the ticks.
  FMT_LEAVE = 35,
  // Plan by: set-up's planBy, studyAt, times and splitPick.
  FMT_PLANBY = 36;
/** The highest format a save may claim (anything above is junk, read as no format). */
const FMT_MAX = 1000;

/** A plan key a later version owns: where it is (`path`: on the plan, in settings, or deeper); `dated`: kept in the
 *  plan's history (and `ledger`: its part of the ledger, for days compacted away). `top`: on the plan itself. */
export interface Owned {
  k: string;
  since: number;
  path: readonly string[];
  dated?: true;
  top?: true;
  ledger?: string;
}
const top = (k: string, since: number, more: Partial<Owned> = {}): Owned => ({
  k,
  since,
  path: [k],
  top: true,
  ...more,
});
const set = (k: string, since: number, more: Partial<Owned> = {}): Owned => ({
  k,
  since,
  path: ['settings', k],
  ...more,
});
/** The plan keys later versions own, each with the format that introduced it. */
export const OWNED: readonly Owned[] = [
  top('goals', FMT_I),
  top('coach', FMT_I),
  top('trainer', FMT_I),
  top('rewards', FMT_I),
  { k: 'ideas', since: FMT_I, path: ['settings', 'mealPrefs', 'ideas'] },
  top('exercise', FMT_L4, { dated: true, ledger: 'ex' }),
  set('studyPlans', FMT_L5, { dated: true, ledger: 'examRefs' }),
  set('pom', FMT_L5),
  set('diet', FMT_L6, { dated: true }),
  set('mealTimes', FMT_L6),
  set('name', FMT_L2),
  // Dated since format 9 (the follow-ups): `setup.past` carries its history entries to a save from 7 or 8.
  set('setup', FMT_L2, { dated: true }),
  set('work', FMT_L3, { dated: true }),
  set('lastName', FMT_LN),
  set('tint', FMT_TINT),
  set('sex', FMT_SEX),
  set('festive', FMT_FESTIVE),
  // Settings → Units (16 Dec): an older app keeps them when it saves.
  set('units', FMT_UNITS),
  // The calorie calculator's kept answers (17 Dec): an older app keeps them when it saves.
  set('calc', FMT_CALC),
  // The month and year of birth (17 Dec): set once; an older app keeps it when it saves.
  set('born', FMT_BORN),
  // Hide numbers (17 Dec): an older app keeps the switch when it saves.
  set('hideNumbers', FMT_HIDENUM),
  // Paused study plans (17 Dec), dated as the plans are: an older app keeps them when it saves.
  set('pausedPlans', FMT_PAUSE, { dated: true }),
  set('studyMonth', FMT_MONTH, { dated: true }),
  set('macroBy', FMT_MACRO, { dated: true, ledger: 'macro' }),
  // The home kit (20 Dec, format 24): what there is at home and the heaviest dumbbell. An older app can't change them.
  set('homeKit', FMT_KIT),
  set('homeDbMax', FMT_KIT),
  // "My physio's exercises" (21 Dec, format 25), not dated: an older app keeps the list when it saves.
  top('physio', FMT_PHYSIO),
  // Meal preferences for recipes (21 Dec, format 26), not dated: an older app keeps them when it saves.
  set('foodPrefs', FMT_FOOD),
  // Stretch at the end of sessions (21 Dec, format 27): the size and the tick answer, kept when an older app saves.
  set('stretchEnd', FMT_STRETCH),
  set('stretchTick', FMT_STRETCH),
  // Eating times (22 Dec, format 31), dated: the days gone by keep their meal rows.
  set('eats', FMT_EATS, { dated: true }),
  // Cardio extras (23 Dec, format 32): saved routes, not dated: an older app keeps them when it saves.
  set('routes', FMT_ROW),
  // Workout extras (23 Dec, format 33): the effort tap's switch, not dated.
  set('effortTap', FMT_WORKOUT),
  // Study round two (23 Dec, format 34), not dated: an older app keeps them when it saves.
  set('pomLen', FMT_STUDY2),
  set('hideClock', FMT_STUDY2),
  set('examPace', FMT_STUDY2),
  set('topics', FMT_STUDY2),
  // "Also leave out" (23 Dec, format 35), not dated: an older app keeps the ticks when it saves.
  set('foodLeaveOut', FMT_LEAVE),
];
/** Parts of the plan's items later versions own, carried where the same item comes back without them: the look (a
 *  festive one read as the default by the production app), a meal option's allergens and "none of these" (same id and
 *  name), what it has (L6), an exercise's own rest (same id, L4), a study block's plan (same id and kind, L5), how food
 *  was tracked before Diet was switched off (set-up's `food`, L3; the format-7 app keeps set-up without it), the
 *  set-up's entries in the plan's history (`setup.past`, format 9: added where the save has none, as the app that sent
 *  it never dated the set-up). And the plan's history itself, which a save below format 1 doesn't have (basePlan). */
export const OWNED_ITEMS: readonly { k: string; since: number }[] = [
  { k: 'history', since: FMT_I },
  { k: 'look', since: FMT_I },
  { k: 'meal.allergens', since: FMT_I },
  { k: 'meal.has', since: FMT_L6 },
  { k: 'exercise.rest', since: FMT_L4 },
  { k: 'block.p', since: FMT_L5 },
  { k: 'setup.food', since: FMT_L3 },
  { k: 'setup.past', since: FMT_FU },
  { k: 'setup.flow', since: FMT_FLOW },
  { k: 'habit.when', since: FMT_WHEN },
  { k: 'trainer.sport', since: FMT_SPORT },
  { k: 'trainer.kit', since: FMT_KIT },
  { k: 'split.kit', since: FMT_KIT },
  // Race plans 6a (format 28): Goal.gym, lineUp, later and lighter, which an older app's cleanGoal drops.
  { k: 'goal.more', since: FMT_GOAL },
  // Race plans 6b (format 29): Goal.wr, recent and top, a ride or swim goal, and CardioPlan.steps.
  { k: 'goal.6b', since: FMT_6B },
  // Team and Racket sport (format 30): Your own's exercises new to the library, which an older app's cleanOwn drops.
  { k: 'own.sport', since: FMT_TEAM },
  // Cardio extras (format 32): a 2 km row goal, which an older app's cleanGoal deletes.
  { k: 'goal.row', since: FMT_ROW },
  // Workout extras (format 33): an exercise's hold and each side, in the workouts and in Your own.
  { k: 'exercise.hold', since: FMT_WORKOUT },
  // Plan by (format 36): set-up's planBy, studyAt, times and splitPick, which an older app's cleanSetup drops.
  { k: 'setup.plan', since: FMT_PLANBY },
];
/** Fields of a logged meal later versions own: kept when the same meal is saved again without them. */
export const OWNED_MEAL: readonly { k: string; since: number }[] = [
  { k: 'at', since: FMT_L6 },
  { k: 'nokcal', since: FMT_L6 },
];
/** Fields of a day later versions own, kept for a day saved without them: its cardio sessions (L4); a skip's plan
 *  (same skip, same day moved to); a set's own weight (same set, same weight and reps); a tick's plan and real times
 *  (same tick, same kind and minutes, L5); an extra's plan (same id and kind, L5); a running timer's plan, 25/5 mode
 *  and what it was started on (same start, L5). */
export const OWNED_DAY: readonly { k: string; since: number }[] = [
  { k: 'skip.plan', since: FMT_I },
  { k: 'set.t', since: FMT_I },
  { k: 'cardio', since: FMT_L4 },
  { k: 'tick', since: FMT_L5 },
  { k: 'extra.p', since: FMT_L5 },
  { k: 'run', since: FMT_L5 },
  { k: 'gym.time', since: FMT_L3 },
  { k: 'cardio.at', since: FMT_L3 },
  { k: 'day.at', since: FMT_L3 },
  { k: 'gym.homeKit', since: FMT_KIT },
  { k: 'gym.swap', since: FMT_KIT },
  { k: 'px', since: FMT_PHYSIO },
  { k: 'gym.swap.sport', since: FMT_TEAM },
  // Eating times (format 31): the morning and evening snacks' logs and picks.
  { k: 'meals.more', since: FMT_EATS },
  // Cardio extras (format 32): a ride to work on a cardio log.
  { k: 'cardio.work', since: FMT_ROW },
  // Workout extras (format 33): Lighter today and the effort taps.
  { k: 'gym.lite', since: FMT_WORKOUT },
  { k: 'gym.eff', since: FMT_WORKOUT },
  // Study round two (format 34): practice papers, a session's type and topic, a running timer's preset and added time.
  { k: 'study.more', since: FMT_STUDY2 },
];
/** The slots format 31 added to a day (eating 5 or 6 times a day). */
const MORE_SLOTS = ['amsnack', 'evesnack'] as const;
/** The exercises format 30 added to the library (Team and Racket sport, 22 Dec). An app before it drops a day's swap
 *  to one of them when it saves (its cleaning keeps only ids it knows), so the stored swap is put back. sidesup and
 *  bander are home only, so format 24's own carry covers their swaps from older saves too. Its cleanOwn drops them
 *  from Your own the same way (`own.sport`). */
const SPORT_IDS: ReadonlySet<string> = new Set([
  'gobletside',
  'bwside',
  'sidesup',
  'adduction',
  'sideadd',
  'pallof',
  'cableer',
  'dber',
  'bander',
]);
/** The most one carried value may take (well above what any of them needs). */
export const MAX_CARRY_BYTES = 50_000;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const small = (v: unknown): boolean => {
  try {
    return JSON.stringify(v).length <= MAX_CARRY_BYTES;
  } catch {
    return false;
  }
};
const owned = (k: string): Owned | undefined => OWNED.find((o) => o.k === k);
const isMonth = (name: unknown): boolean => typeof name === 'string' && name.startsWith('m-');

/**
 * The format a save (or this phone's stored copy) was written in: `fmt` when it is a whole number from 1 up; L5's
 * `plans: 1` as format 5; anything else (none, junk: '6', 6.5, -1, null, an object) as 0, an older app's, so nothing
 * the account holds can be dropped by a save that can't say what it knows.
 */
export function saveFmt(v: unknown): number {
  if (!isObj(v)) return 0;
  const f = v.fmt;
  if (typeof f === 'number' && Number.isInteger(f) && f >= 1 && f <= FMT_MAX) return f;
  return v.plans === 1 ? FMT_L5 : 0;
}
/** What a save of this format can't know, for a document: the plan's keys, or a month's fields (days and meals). */
export function unknownTo(name: DocName | string, fmt: number): string[] {
  if (name === 'cfg') return [...OWNED, ...OWNED_ITEMS].filter((o) => fmt < o.since).map((o) => o.k);
  if (isMonth(name)) return [...OWNED_DAY, ...OWNED_MEAL].filter((o) => fmt < o.since).map((o) => o.k);
  return [];
}
/** Whether a save may need the stored copy to carry anything (so the Worker reads and parses it only then). */
export const needsStored = (name: DocName | string, fmt: number): boolean => unknownTo(name, fmt).length > 0;

/** An owned plan key's value (undefined: not there). */
export function ownedValue(c: unknown, k: string): unknown {
  let at: unknown = c;
  for (const p of owned(k)?.path ?? ['settings', k]) at = isObj(at) ? at[p] : undefined;
  return at;
}
/** Puts an owned plan key's value in place (on a copy made along the way, so the plan given is never changed). */
function putOwned(c: Obj, k: string, v: unknown): void {
  const path = owned(k)?.path ?? ['settings', k];
  let at = c;
  for (const p of path.slice(0, -1)) {
    const next = isObj(at[p]) ? { ...(at[p] as Obj) } : {};
    at[p] = next;
    at = next;
  }
  at[path[path.length - 1] as string] = v;
}
/** Whether a change's "before" holds an owned dated key. */
export function beforeHas(before: unknown, k: string): boolean {
  if (!isObj(before)) return false;
  if (owned(k)?.top) return Object.hasOwn(before, k);
  return isObj(before.settings) && Object.hasOwn(before.settings, k);
}

/**
 * A save (a document's data, before cleaning) with what it can't know carried forward from the stored copy (cleaned,
 * as stored): for the plan, each owned key in `keys` (the stored value, or none when the stored copy has none) with,
 * for a dated one, its entries in the history and its part of the ledger; for a month, each day's `keys` fields (a day
 * saved without its cardio sessions gets the stored ones), and each logged meal's when the same meal (same slot, name
 * and numbers) is saved without them. The save given is never changed; junk in, junk out (the caller cleans the
 * result). `keys` defaults to everything (a save with no format).
 */
export function carryForward(
  name: DocName | string,
  incoming: unknown,
  stored: unknown,
  keys: readonly string[] = unknownTo(name, 0),
  changed: Readonly<Record<string, string>> = {},
): unknown {
  if (!isObj(incoming) || !isObj(stored)) return incoming;
  if (name === 'cfg') return carryPlan(incoming, stored, keys, changed);
  if (isMonth(name)) return carryMonth(incoming, stored, keys);
  return incoming;
}

/** `changed`: dated keys the app's older copy lacked but the person has changed since on this version (sync.ts), with
 *  the value cleaning had filled in (as stable JSON). Their live value stays the person's; their past is still the
 *  account's: its history entries from before the person's first change come back, and the filled-in value recorded
 *  as "before" that change is put right to what the account had on the day before it. */
function carryPlan(
  incoming: Obj,
  stored: Obj,
  keys: readonly string[],
  changed: Readonly<Record<string, string>>,
): Obj {
  const now = keys.filter((k) => owned(k)),
    past = Object.keys(changed).filter((k) => owned(k)?.dated && !now.includes(k));
  const items = keys.some((k) => OWNED_ITEMS.some((o) => o.k === k));
  if ((!now.length && !past.length && !items) || !isObj(incoming.settings) || !isObj(stored.settings)) return incoming;
  const out = { ...incoming, settings: { ...incoming.settings } } as Obj & { settings: Obj };
  for (const k of now) {
    const v = ownedValue(stored, k);
    // None stored (the account never had it): the save's own is left as it is.
    if (v !== undefined && small(v)) putOwned(out, k, copy(v));
  }
  carryItems(out, stored, keys);
  // A save below format 1 has no history of its own: the caller starts it from the stored one (basePlan).
  if (keys.includes('history')) {
    delete out.history;
    return out;
  }
  // The set-up's history entries (format 9): put in where the save's history has none for that day; the save's own
  // (made on this version, perhaps offline) are kept. Below format 7 the set-up itself is carried (in `now`), and its
  // entries with it.
  const dated = [...now.filter((k) => owned(k)?.dated), ...past];
  if (keys.includes('setup.past') && !dated.includes('setup')) dated.push('setup');
  if (dated.length) {
    const fake: Record<string, string> = {};
    for (const k of past) fake[k] = changed[k] as string;
    const h = carryHistory(out.history, stored, dated, now, fake);
    // Over the history's budget (null): none here, so the caller starts from the stored one, the past kept whole.
    if (h === null) delete out.history;
    else if (h !== undefined) out.history = h;
  }
  return out;
}

/** The goal's parts format 28 added (goalplan.ts Goal). */
const GOAL_MORE = ['gym', 'lineUp', 'later', 'lighter'] as const;
/** The same goal: an older app that kept it as it was (what it knows of it unchanged). */
const sameGoal = (a: Obj, b: Obj): boolean =>
  ['dist', 'date', 'start', 'longDay', 'from'].every((k) => a[k] === b[k]) && stable(a.days) === stable(b.days);
/** A cardio plan with its goal's format 28 parts put back from `was`, when it is the same goal without any of them. */
function withGoalMore(cardio: unknown, was: unknown): unknown {
  if (!isObj(cardio) || !isObj(was) || !isObj(cardio.goal) || !isObj(was.goal)) return cardio;
  const g = cardio.goal,
    w = was.goal;
  if (!sameGoal(g, w) || GOAL_MORE.some((k) => Object.hasOwn(g, k))) return cardio;
  const add = GOAL_MORE.filter((k) => Object.hasOwn(w, k) && small(w[k]));
  return add.length ? { ...cardio, goal: { ...g, ...Object.fromEntries(add.map((k) => [k, copy(w[k])])) } } : cardio;
}
/** The goal's parts format 29 added, and the distances an older app knows (6b's rides and swims it deletes). */
const GOAL_6B = ['wr', 'wrOff', 'recent', 'top'] as const;
const RUN_GOALS: readonly unknown[] = ['5k', '10k', 'half', 'marathon'];
/** A cardio plan with format 29's parts put back from `was`: a ride or swim goal the older app deleted (no goal at
 *  all in its save), the same goal's walk breaks, recent time and long run, and the steps in hard sessions. */
function with6b(cardio: unknown, was: unknown): unknown {
  if (!isObj(cardio) || !isObj(was)) return cardio;
  let out: Obj = cardio;
  const w = was.goal;
  if (!Object.hasOwn(out, 'goal') && isObj(w) && !RUN_GOALS.includes(w.dist) && small(w))
    out = { ...out, goal: copy(w) };
  else if (
    isObj(out.goal) &&
    isObj(w) &&
    sameGoal(out.goal, w) &&
    !GOAL_6B.some((k) => Object.hasOwn(out.goal as Obj, k))
  ) {
    const g = out.goal,
      add = GOAL_6B.filter((k) => Object.hasOwn(w, k) && small(w[k]));
    if (add.length) out = { ...out, goal: { ...g, ...Object.fromEntries(add.map((k) => [k, copy(w[k])])) } };
  }
  if (!Object.hasOwn(out, 'steps') && isObj(was.steps) && small(was.steps)) out = { ...out, steps: copy(was.steps) };
  return out;
}
/** Cardio extras (format 32): a cardio plan with the stored row goal put back, where the older app deleted it (no goal
 *  at all in its save). */
function withRow(cardio: unknown, was: unknown): unknown {
  if (!isObj(cardio) || !isObj(was) || Object.hasOwn(cardio, 'goal')) return cardio;
  const w = was.goal;
  return isObj(w) && w.dist === 'row2000' && small(w) ? { ...cardio, goal: copy(w) } : cardio;
}
/** A goal plan's parts an older app drops (`fix`: a format's own), put back on the plan and in each dated change's
 *  copy of the cardio plan (the same change by date, or the stored plan for a change that is new in this save). */
function carryGoal(out: Obj & { settings: Obj }, stored: Obj, fix = withGoalMore): void {
  if (isObj(out.exercise) && isObj(stored.exercise)) {
    const c = fix(out.exercise.cardio, stored.exercise.cardio);
    if (c !== out.exercise.cardio) out.exercise = { ...out.exercise, cardio: c };
  }
  const inH = out.history,
    stH = stored.history;
  if (!isObj(inH) || !Array.isArray(inH.changes) || !isObj(stH) || !Array.isArray(stH.changes)) return;
  const was = stH.changes as unknown[];
  out.history = {
    ...inH,
    changes: inH.changes.map((c) => {
      const ex = isObj(c) && isObj(c.before) && isObj(c.before.exercise) ? c.before.exercise : null;
      if (!ex || !isObj(c) || !isObj(c.before)) return c;
      const o = was.find((x) => isObj(x) && x.on === c.on && isObj(x.before) && isObj(x.before.exercise)) as
        | Obj
        | undefined;
      // A change the older app made on a new date has no stored twin: what it had before it is the stored plan.
      const oex = o && isObj(o.before) && isObj(o.before.exercise) ? o.before.exercise : stored.exercise;
      if (!isObj(oex)) return c;
      const cardio = fix(ex.cardio, oex.cardio);
      return cardio === ex.cardio ? c : { ...c, before: { ...c.before, exercise: { ...ex, cardio } } };
    }),
  };
}

/** The items' owned parts (OWNED_ITEMS), put back where the same item comes back without them. */
function carryItems(out: Obj & { settings: Obj }, stored: Obj, keys: readonly string[]): void {
  const st = isObj(stored.settings) ? stored.settings : {};
  const meal = ['meal.allergens', 'meal.has'].filter((k) => keys.includes(k)),
    fields = (k: string): string[] => (k === 'meal.allergens' ? ['allergens', 'none'] : ['has']);
  if (meal.length && isObj(out.meals) && isObj(stored.meals)) {
    const meals = (out.meals = { ...out.meals });
    for (const [slot, list] of Object.entries(meals)) {
      const was = (stored.meals as Obj)[slot];
      if (!Array.isArray(list) || !Array.isArray(was)) continue;
      meals[slot] = list.map((m) => {
        const o = was.find((x) => isObj(x) && isObj(m) && x.id === m.id && x.n === m.n);
        if (!isObj(m) || !isObj(o)) return m;
        const add = meal.flatMap(fields).filter((f) => !Object.hasOwn(m, f) && Object.hasOwn(o, f) && small(o[f]));
        return add.length ? { ...m, ...Object.fromEntries(add.map((f) => [f, copy(o[f])])) } : m;
      });
    }
  }
  // A habit's when (format 15): the same habit (same key) saved again without it keeps it, in the live list and in
  // each dated change's copy (the same change by date), so days before a change keep the rule they had (review).
  if (keys.includes('habit.when')) {
    const keepWhen = (list: unknown, was: unknown): unknown =>
      Array.isArray(list) && Array.isArray(was)
        ? list.map((h) => {
            const o = was.find((x) => isObj(x) && isObj(h) && x.k === h.k);
            return isObj(h) && isObj(o) && !Object.hasOwn(h, 'when') && isObj(o.when) && small(o.when)
              ? { ...h, when: copy(o.when) }
              : h;
          })
        : list;
    if (Array.isArray(out.habits)) out.habits = keepWhen(out.habits, stored.habits);
    const inH = out.history,
      stH = stored.history;
    if (isObj(inH) && Array.isArray(inH.changes) && isObj(stH) && Array.isArray(stH.changes)) {
      const was = stH.changes as unknown[];
      out.history = {
        ...inH,
        changes: inH.changes.map((c) => {
          if (!isObj(c) || !isObj(c.before) || !Array.isArray(c.before.habits)) return c;
          const o = was.find((x) => isObj(x) && x.on === c.on && isObj(x.before) && Array.isArray(x.before.habits));
          return isObj(o) && isObj(o.before)
            ? { ...c, before: { ...c.before, habits: keepWhen(c.before.habits, o.before.habits) } }
            : c;
        }),
      };
    }
  }
  // The sport (format 24): the answers, and the split in use, saved again with the sport aim but without it keep the
  // stored one; the same split for the split (same id and start). Another aim or another split was that app's choice.
  if (keys.includes('trainer.sport')) {
    const keepSport = (o: unknown, was: unknown, same: (a: Obj, b: Obj) => boolean): unknown =>
      isObj(o) &&
      isObj(was) &&
      o.aim === 'run' &&
      was.aim === 'run' &&
      !Object.hasOwn(o, 'sport') &&
      typeof was.sport === 'string' &&
      same(o, was)
        ? { ...o, sport: was.sport }
        : o;
    if (isObj(out.trainer)) out.trainer = keepSport(out.trainer, stored.trainer, () => true);
    if (isObj(out.exercise) && isObj(stored.exercise)) {
      const split = keepSport(out.exercise.split, stored.exercise.split, (a, b) => a.id === b.id && a.from === b.from);
      if (split !== out.exercise.split) out.exercise = { ...out.exercise, split };
    }
  }
  // The home kit (format 24). In the answers: what there is at home, which an older app can't change, kept where its
  // answers come back without it.
  if (keys.includes('trainer.kit') && isObj(out.trainer) && isObj(stored.trainer)) {
    const kit = stored.trainer.kit;
    if (!Object.hasOwn(out.trainer, 'kit') && Array.isArray(kit) && small(kit))
      out.trainer = { ...out.trainer, kit: copy(kit) };
  }
  // In a home plan built from it: the same split (same id and start, at home both times) with the same exercises,
  // saved again without it, keeps it. A split that app built again, moved or changed has none, so it reads as a home
  // plan from before the kit, as that app has it.
  if (keys.includes('split.kit') && isObj(out.exercise) && isObj(stored.exercise)) {
    const a = out.exercise.split,
      b = stored.exercise.split;
    if (
      isObj(a) &&
      isObj(b) &&
      a.place === 'home' &&
      b.place === 'home' &&
      a.id === b.id &&
      a.from === b.from &&
      !Object.hasOwn(a, 'kit') &&
      Array.isArray(b.kit) &&
      small(b.kit) &&
      stable(exerciseIds(out.workouts)) === stable(exerciseIds(stored.workouts))
    )
      out.exercise = { ...out.exercise, split: { ...a, kit: copy(b.kit) } };
  }
  // Race plans 6a (format 28): a goal plan's own parts an older app drops, on the plan and in each dated change's copy
  // of the cardio plan (the same change by date), wherever the same goal comes back without them. A goal that app
  // changed (another distance, date, start, days or long-run day) is its own, as it has it.
  if (keys.includes('goal.more')) carryGoal(out, stored);
  // Race plans 6b (format 29): the same, for walk breaks, a recent time, the marathon's long run and the steps in hard
  // sessions; and a ride or swim goal the older app deleted, put back whole.
  if (keys.includes('goal.6b')) carryGoal(out, stored, with6b);
  // Cardio extras (format 32): a row goal the older app deleted, put back whole.
  if (keys.includes('goal.row')) carryGoal(out, stored, withRow);
  // Team and Racket sport (format 30, review 22 Dec): "Your own" with one of the library's new exercises. An older
  // app's cleanOwn (ownsplit.ts) keeps only the ids it knows, so its save drops them from Your own, though its workouts
  // keep them (cleanWorkouts takes any id). Where the save's Your own is the stored one with exactly those exercises
  // taken out (the same base, place and days, every other exercise as it was), the stored one is put back whole. One
  // that app changed is its own: it rebuilt the workouts from what it had, so Your own and the workouts still match.
  if (keys.includes('own.sport') && isObj(out.exercise) && isObj(stored.exercise)) {
    const a = out.exercise.own,
      b = stored.exercise.own;
    if (isObj(a) && isObj(b) && small(b) && stable(a) !== stable(b) && stable(a) === stable(withoutSport(b)))
      out.exercise = { ...out.exercise, own: copy(b) };
  }
  // Workout extras (format 33): an exercise's hold and each side, where the same exercise (same id, same unit) comes
  // back without them: in each workout (same key) and in Your own (same day).
  if (keys.includes('exercise.hold')) {
    if (isObj(out.workouts) && isObj(stored.workouts)) {
      const ws = (out.workouts = { ...out.workouts });
      for (const [k, w] of Object.entries(ws)) {
        const was = (stored.workouts as Obj)[k];
        if (isObj(w) && isObj(was)) ws[k] = { ...w, items: withHolds(w.items, was.items) };
      }
    }
    const a = isObj(out.exercise) ? out.exercise.own : undefined,
      b = isObj(stored.exercise) ? stored.exercise.own : undefined;
    if (isObj(out.exercise) && isObj(a) && isObj(b) && Array.isArray(a.days) && Array.isArray(b.days)) {
      const was = b.days as unknown[];
      const days = a.days.map((d) => {
        const o = was.find((x) => isObj(x) && isObj(d) && x.key === d.key);
        return isObj(d) && isObj(o) ? { ...d, items: withHolds(d.items, o.items) } : d;
      });
      out.exercise = { ...out.exercise, own: { ...a, days } };
    }
  }
  if (keys.includes('exercise.rest') && isObj(out.workouts) && isObj(stored.workouts)) {
    const ws = (out.workouts = { ...out.workouts });
    for (const [k, w] of Object.entries(ws)) {
      const was = (stored.workouts as Obj)[k];
      if (!isObj(w) || !Array.isArray(w.items) || !isObj(was) || !Array.isArray(was.items)) continue;
      ws[k] = {
        ...w,
        items: w.items.map((e) => {
          const o = (was.items as unknown[]).find((x) => isObj(x) && isObj(e) && x.id === e.id);
          return isObj(e) && isObj(o) && !Object.hasOwn(e, 'rest') && typeof o.rest === 'number'
            ? { ...e, rest: o.rest }
            : e;
        }),
      };
    }
  }
  // How food was tracked when Diet was switched off: set-up saved again without it (format 7 cleans it away).
  if (keys.includes('setup.food') && isObj(out.settings.setup) && isObj(st.setup)) {
    const food = st.setup.food;
    if (!Object.hasOwn(out.settings.setup, 'food') && typeof food === 'string')
      out.settings.setup = { ...out.settings.setup, food };
  }
  // The first run's set-up flow under way: set-up saved again without it (format 13 and below clean it away).
  if (keys.includes('setup.flow') && isObj(out.settings.setup) && isObj(st.setup) && st.setup.flow === true)
    if (!Object.hasOwn(out.settings.setup, 'flow')) out.settings.setup = { ...out.settings.setup, flow: true };
  // Plan by and what goes with it: set-up saved again without them (format 35 and below clean them away).
  if (keys.includes('setup.plan') && isObj(out.settings.setup) && isObj(st.setup)) {
    const was = st.setup,
      back = Object.fromEntries(
        ['planBy', 'planChosen', 'studyAt', 'times', 'splitPick'].flatMap((k) =>
          !Object.hasOwn(out.settings.setup as Obj, k) && Object.hasOwn(was, k) ? [[k, was[k]]] : [],
        ),
      );
    if (Object.keys(back).length) out.settings.setup = { ...out.settings.setup, ...back };
  }
  if (keys.includes('block.p') && isObj(out.schedule) && isObj(stored.schedule)) {
    const sc = (out.schedule = { ...out.schedule });
    for (const [w, list] of Object.entries(sc)) {
      const was = (stored.schedule as Obj)[w];
      if (!Array.isArray(list) || !Array.isArray(was)) continue;
      sc[w] = list.map((b) => {
        const o = was.find((x) => isObj(x) && isObj(b) && x.id === b.id && x.kind === b.kind);
        return isObj(b) && isObj(o) && !Object.hasOwn(b, 'p') && typeof o.p === 'string' ? { ...b, p: o.p } : b;
      });
    }
  }
}

/** A list of exercises with format 33's hold and each side put back from `was`: the same exercise (same id, same
 *  unit) saved again without them. */
function withHolds(list: unknown, was: unknown): unknown {
  if (!Array.isArray(list) || !Array.isArray(was)) return list;
  return list.map((e) => {
    const o = was.find((x) => isObj(x) && isObj(e) && x.id === e.id);
    if (!isObj(e) || !isObj(o) || (e.u === 'sec') !== (o.u === 'sec')) return e;
    const add: Obj = {};
    if (!Object.hasOwn(e, 'hold') && typeof o.hold === 'number' && e.u !== 'sec') add.hold = o.hold;
    if (!Object.hasOwn(e, 'side') && o.side === true) add.side = true;
    return Object.keys(add).length ? { ...e, ...add } : e;
  });
}
/** A stored Your own as an older app's cleanOwn leaves it: each day without the exercises format 30 added (SPORT_IDS). */
const withoutSport = (own: Obj): Obj => ({
  ...own,
  days: Array.isArray(own.days)
    ? own.days.map((d) =>
        isObj(d) && Array.isArray(d.items)
          ? { ...d, items: d.items.filter((e) => !(isObj(e) && typeof e.id === 'string' && SPORT_IDS.has(e.id))) }
          : d,
      )
    : own.days,
});
/** Each workout's exercises, by id in order (the home kit's split.kit: the plan as built is still there). */
const exerciseIds = (ws: unknown): Record<string, unknown[]> =>
  isObj(ws)
    ? Object.fromEntries(
        Object.entries(ws).map(([k, w]) => [
          k,
          isObj(w) && Array.isArray(w.items) ? w.items.map((e) => (isObj(e) ? e.id : null)) : [],
        ]),
      )
    : {};

type Change = { on: string; before: Obj & { settings?: Obj } };
const changesOf = (h: unknown): Change[] | null =>
  isObj(h) && h.v === 1 && Array.isArray(h.changes)
    ? (h.changes.filter((c) => isObj(c) && typeof c.on === 'string' && isObj(c.before)) as Change[])
    : null;
/** A change's "before" of an owned key, and putting one there. */
const beforeOf = (b: Change['before'], k: string): unknown =>
  owned(k)?.top ? b[k] : isObj(b.settings) ? b.settings[k] : undefined;
function setBefore(b: Change['before'], k: string, v: unknown): void {
  if (owned(k)?.top) b[k] = v;
  else (b.settings ??= {})[k] = v;
}
function dropBefore(b: Change['before'], k: string): void {
  if (owned(k)?.top) delete b[k];
  else if (isObj(b.settings)) {
    delete b.settings[k];
    if (!Object.keys(b.settings).length) delete b.settings;
  }
}
/** The filled-in value a change recorded as "before" (the exercise plan's is kept whole when there was none). */
const recorded = (b: Change['before'], k: string): unknown => {
  const v = beforeOf(b, k);
  return owned(k)?.top ? (isObj(v) && Object.hasOwn(v, 'whole') ? (v.whole ?? null) : undefined) : (v ?? null);
};
/** The account's value of a key on a date, as its plan's history has it (null for none). */
function accountOn(stored: Obj, k: string, d: string): unknown {
  try {
    const v = versionOn(stored as unknown as Cfg, d);
    return (owned(k)?.top ? v.exercise : (v.settings as unknown as Obj)[k]) ?? null;
  } catch {
    return undefined;
  }
}

/**
 * The incoming history with the stored history's entries for the dated keys: for `replace` (a save that can't know
 * them), its own entries go and the stored ones take their place, into the change of the same day or as a change of
 * their own in date order; for the `fake` keys (changed by the person since), only the stored entries up to their first
 * change, whose filled-in "before" is put right. The ledger's parts for those keys come from the stored copy too.
 * Undefined to leave the history as it is.
 */
function carryHistory(
  incoming: unknown,
  stored: Obj,
  keys: readonly string[],
  replace: readonly string[],
  fake: Readonly<Record<string, string>>,
): unknown | null {
  // A history of another version is left as the save has it; none at all: the caller starts from the stored one.
  if (!changesOf(incoming)) return undefined;
  const old = changesOf(stored.history) ?? [],
    out = copy(isObj(incoming) ? incoming : { v: 1, changes: [] }) as { v: 1; changes: Change[]; ledger?: unknown };
  out.changes = changesOf(out) ?? [];
  for (const c of out.changes) for (const k of replace) dropBefore(c.before, k);
  // The person's first change of each changed key made here (the earliest in this copy's history: the older copy had
  // none), found before the account's entries are put in. The account's entries from then on are not this copy's past.
  const first = new Map<string, Change>();
  for (const k of Object.keys(fake)) {
    const c = out.changes
      .filter((x) => beforeHas(x.before, k))
      .reduce<Change | undefined>((a, x) => (!a || x.on < a.on ? x : a), undefined);
    if (c) first.set(k, c);
  }
  for (const k of keys) {
    const until = first.get(k)?.on;
    for (const o of old) {
      if (!beforeHas(o.before, k) || (until !== undefined && o.on > until)) continue;
      let at = out.changes.find((c) => c.on === o.on);
      if (!at) {
        at = { on: o.on, before: {} };
        out.changes.push(at);
      }
      if (!beforeHas(at.before, k)) setBefore(at.before, k, copy(beforeOf(o.before, k)));
    }
  }
  // That first change recorded the filled-in value as "before": the account's value on the day before it was the real
  // one.
  for (const [k, c] of first) {
    if (stable(recorded(c.before, k)) !== fake[k]) continue;
    const real = accountOn(stored, k, addD(c.on, -1));
    if (real === undefined) continue;
    setBefore(c.before, k, owned(k)?.top ? { whole: copy(real) } : copy(real));
  }
  out.changes = out.changes.filter((c) => Object.keys(c.before).length);
  out.changes.sort((a, b) => (a.on < b.on ? -1 : a.on > b.on ? 1 : 0));
  // The ledger's parts for these keys (what days compacted away read from them) are the account's.
  const ledger = isObj(stored.history) ? stored.history.ledger : undefined;
  if (isObj(out.ledger) && isObj(ledger))
    for (const k of keys) {
      const part = owned(k)?.ledger;
      if (!part) continue;
      if (Object.hasOwn(ledger, part) && small(ledger[part])) out.ledger[part] = copy(ledger[part]);
      else if (replace.includes(k)) delete out.ledger[part];
    }
  return JSON.stringify(out).length <= MAX_HISTORY_BYTES ? out : null;
}

const SLOTS = ['breakfast', 'amsnack', 'lunch', 'snack', 'dinner', 'evesnack'] as const;
function carryMonth(incoming: Obj, stored: Obj, keys: readonly string[]): Obj {
  const has = (k: string): boolean => keys.includes(k),
    mealKeys = OWNED_MEAL.filter((o) => has(o.k)).map((o) => o.k);
  if (!OWNED_DAY.some((o) => has(o.k)) && !mealKeys.length) return incoming;
  let out: Obj | null = null;
  const edit = (d: string): Obj => {
    out ??= { ...incoming };
    if (out[d] === incoming[d]) out[d] = { ...(incoming[d] as Obj) };
    return out[d] as Obj;
  };
  /** Fields of `o` that `m` lacks, to add. */
  const missing = (m: Obj, o: Obj, fs: readonly string[]): string[] =>
    fs.filter((f) => !Object.hasOwn(m, f) && Object.hasOwn(o, f) && small(o[f]));
  const withFields = (m: Obj, o: Obj, fs: readonly string[]): Obj => ({
    ...m,
    ...Object.fromEntries(fs.map((f) => [f, copy(o[f])])),
  });
  for (const [d, day] of Object.entries(incoming)) {
    const was = stored[d];
    if (!isObj(day) || !isObj(was)) continue;
    // Phase L4's cardio sessions: a save that can't know them never removed them.
    if (has('cardio') && !Object.hasOwn(day, 'cardio') && Object.hasOwn(was, 'cardio') && small(was.cardio))
      edit(d).cardio = copy(was.cardio);
    // The physio list's ticks (format 25): likewise.
    if (has('px') && !Object.hasOwn(day, 'px') && Object.hasOwn(was, 'px') && small(was.px)) edit(d).px = copy(was.px);
    // Study round two (format 34): practice papers, likewise.
    const more = has('study.more');
    if (more && !Object.hasOwn(day, 'pp') && Object.hasOwn(was, 'pp') && small(was.pp)) edit(d).pp = copy(was.pp);
    // Eating times (format 31): the morning and evening snacks, which a save that can't know them never removed.
    if (has('meals.more'))
      for (const f of ['meals', 'pick'] as const) {
        const o = was[f];
        if (!isObj(o)) continue;
        const cur = isObj(day[f]) ? (day[f] as Obj) : {},
          add = MORE_SLOTS.filter((sl) => Object.hasOwn(o, sl) && !Object.hasOwn(cur, sl) && small(o[sl]));
        if (!add.length) continue;
        const nd = edit(d),
          now = isObj(nd[f]) ? (nd[f] as Obj) : {};
        nd[f] = { ...now, ...Object.fromEntries(add.map((sl) => [sl, copy(o[sl])])) };
      }
    // A tick's plan and real times (L5), and its type and topic (format 34): the same tick, of the same kind and
    // minutes, saved again without them.
    const tickFs = [...(has('tick') ? ['p', 's', 'e'] : []), ...(more ? ['ty', 'tp'] : [])];
    if (tickFs.length && isObj(day.t) && isObj(was.t)) {
      let t: Obj | null = null;
      for (const [id, x] of Object.entries(day.t)) {
        const o = was.t[id];
        if (!isObj(x) || !isObj(o) || x.k !== o.k || x.m !== o.m) continue;
        const add = missing(x, o, tickFs);
        if (add.length) (t ??= { ...day.t })[id] = withFields(x, o, add);
      }
      if (t) edit(d).t = t;
    }
    // An extra's plan (L5), and its type and topic (format 34): the same extra (id and kind) saved again without them.
    const extraFs = [...(has('extra.p') ? ['p'] : []), ...(more ? ['ty', 'tp'] : [])];
    if (extraFs.length && Array.isArray(day.extra) && Array.isArray(was.extra)) {
      let changed = false;
      const list = day.extra.map((x) => {
        const o = (was.extra as unknown[]).find((y) => isObj(y) && isObj(x) && y.id === x.id && y.kind === x.kind);
        if (!isObj(x) || !isObj(o)) return x;
        const add = missing(x, o, extraFs);
        if (!add.length) return x;
        changed = true;
        return withFields(x, o, add);
      });
      if (changed) edit(d).extra = list;
    }
    // A skip the plan made (Phase I): the same skip, to the same day, saved again without it.
    if (has('skip.plan') && isObj(day.skip) && isObj(was.skip)) {
      let sk: Obj | null = null;
      for (const [id, x] of Object.entries(day.skip)) {
        const o = was.skip[id];
        if (isObj(x) && isObj(o) && x.to === o.to && missing(x, o, ['plan']).length)
          (sk ??= { ...day.skip })[id] = withFields(x, o, ['plan']);
      }
      if (sk) edit(d).skip = sk;
    }
    // A running timer's plan, 25/5 mode and what it was started on (L5), and its preset, added minutes, type and topic
    // (format 34): the same timer (same start).
    const runFs = [...(has('run') ? ['p', 'pom', 'had'] : []), ...(more ? ['pl', 'plus', 'ty', 'tp'] : [])];
    if (runFs.length && isObj(day.run) && isObj(was.run) && day.run.at === was.run.at) {
      const add = missing(day.run, was.run, runFs);
      if (add.length) edit(d).run = withFields(day.run, was.run, add);
    }
    // Phase L3: a workout's real start and finish: the same workout (same choice) saved again without them.
    if (has('gym.time') && isObj(day.gym) && isObj(was.gym) && day.gym.choice === was.gym.choice) {
      const add = missing(day.gym, was.gym, ['s', 'e']);
      if (add.length) edit(d).gym = withFields((edit(d).gym as Obj | undefined) ?? day.gym, was.gym, add);
    }
    // The home kit (format 24), for the same workout with nothing logged on an exercise the stored day hadn't (that app
    // shows a home day's dumbbell versions and drops a swap it doesn't know, so sets logged there are on another
    // exercise, and the day then reads as that app has it). A day done at home from the kit, still at home, saved
    // without the kit it was done with and what it was picked for, keeps them.
    const sameGym =
      isObj(day.gym) &&
      isObj(was.gym) &&
      day.gym.choice === was.gym.choice &&
      (day.gym.home === true) === (was.gym.home === true) &&
      Object.keys(isObj(day.gym.sets) ? day.gym.sets : {}).every(
        (k) => isObj(was.gym) && isObj(was.gym.sets) && Object.hasOwn(was.gym.sets, k),
      );
    if (has('gym.homeKit') && sameGym && isObj(day.gym) && isObj(was.gym) && day.gym.home === true) {
      const g = day.gym;
      if (!Object.hasOwn(g, 'homeKit') && !Object.hasOwn(g, 'homeAs') && Array.isArray(was.gym.homeKit)) {
        const add = missing(g, was.gym, ['homeKit', 'homeAs']);
        if (add.length) edit(d).gym = withFields((edit(d).gym as Obj | undefined) ?? g, was.gym, add);
      }
    }
    // A swap to an exercise from the kit (one an older app doesn't know): put back where the save has no swap of its
    // own for that exercise.
    // Format 30: likewise a swap to one of Team and Racket sport's exercises (SPORT_IDS).
    const kitSwap = has('gym.swap'),
      sportSwap = has('gym.swap.sport');
    if ((kitSwap || sportSwap) && sameGym && isObj(day.gym) && isObj(was.gym) && isObj(was.gym.swap)) {
      const own = isObj(day.gym.swap) ? day.gym.swap : {},
        add = Object.entries(was.gym.swap).filter(
          ([k, to]) =>
            !Object.hasOwn(own, k) &&
            typeof to === 'string' &&
            ((kitSwap && EXERCISES[to]?.hk === true) || (sportSwap && SPORT_IDS.has(to))),
        );
      if (add.length) {
        const g = (edit(d).gym as Obj | undefined) ?? day.gym;
        edit(d).gym = { ...g, swap: { ...own, ...Object.fromEntries(add) } };
      }
    }
    // Workout extras (format 33): Lighter today and the effort taps, for the same workout (same choice). That app can't
    // show them, so it never took them off.
    if ((has('gym.lite') || has('gym.eff')) && isObj(day.gym) && isObj(was.gym) && day.gym.choice === was.gym.choice) {
      const g = day.gym,
        add: Obj = {};
      if (has('gym.lite') && !Object.hasOwn(g, 'lite') && was.gym.lite === true) add.lite = true;
      if (has('gym.eff') && isObj(was.gym.eff)) {
        const own = isObj(g.eff) ? g.eff : {},
          more = Object.entries(was.gym.eff).filter(([k, v]) => !Object.hasOwn(own, k) && typeof v === 'string');
        if (more.length) add.eff = { ...own, ...Object.fromEntries(more) };
      }
      if (Object.keys(add).length) edit(d).gym = { ...((edit(d).gym as Obj | undefined) ?? g), ...add };
    }
    // Phase L3: when a cardio session was done: the same session (same id) saved again without it.
    if (has('cardio.at') && Array.isArray(day.cardio) && Array.isArray(was.cardio)) {
      let changed = false;
      const list = day.cardio.map((x) => {
        const o = (was.cardio as unknown[]).find((y) => isObj(y) && isObj(x) && y.id === x.id);
        if (!isObj(x) || !isObj(o) || !missing(x, o, ['at']).length) return x;
        changed = true;
        return withFields(x, o, ['at']);
      });
      if (changed) edit(d).cardio = list;
    }
    // Cardio extras (format 32): a ride to work: the same ride (same id and activity) saved again without it.
    if (has('cardio.work') && Array.isArray(day.cardio) && Array.isArray(was.cardio)) {
      let changed = false;
      const list = (day.cardio as unknown[]).map((x) => {
        const o = (was.cardio as unknown[]).find((y) => isObj(y) && isObj(x) && y.id === x.id && y.act === x.act);
        if (!isObj(x) || !isObj(o) || !missing(x, o, ['work']).length) return x;
        changed = true;
        return withFields(x, o, ['work']);
      });
      if (changed) edit(d).cardio = list;
    }
    // Phase L3: things planned at another time that day only: a day saved without them never moved them back.
    if (has('day.at') && !Object.hasOwn(day, 'at') && isObj(was.at) && small(was.at)) edit(d).at = copy(was.at);
    // A set's own weight (typed, or last time's tapped in): the same set, with the same weight and reps.
    if (has('set.t') && isObj(day.gym) && isObj(day.gym.sets) && isObj(was.gym) && isObj(was.gym.sets)) {
      let sets: Obj | null = null;
      for (const [ex, list] of Object.entries(day.gym.sets)) {
        const old = (was.gym.sets as Obj)[ex];
        if (!Array.isArray(list) || !Array.isArray(old)) continue;
        let hit = false;
        const next = list.map((x, i) => {
          const o = old[i];
          if (!isObj(x) || !isObj(o) || x.w !== o.w || x.r !== o.r || !missing(x, o, ['t']).length) return x;
          hit = true;
          return withFields(x, o, ['t']);
        });
        if (hit) (sets ??= { ...day.gym.sets })[ex] = next;
      }
      if (sets) {
        // Onto the workout as carried so far (its real times, L3).
        const g = edit(d).gym;
        edit(d).gym = { ...(isObj(g) ? g : day.gym), sets };
      }
    }
    if (!mealKeys.length || !isObj(day.meals) || !isObj(was.meals)) continue;
    for (const s of SLOTS) {
      const m = day.meals[s],
        o = was.meals[s];
      // The same meal: logged, with the same name and numbers (an older app saving it again).
      if (!isObj(m) || !isObj(o) || m.done !== true || o.done !== true) continue;
      if (m.n !== o.n || m.kcal !== o.kcal || m.p !== o.p) continue;
      const add = missing(m, o, mealKeys);
      if (!add.length) continue;
      const nd = edit(d);
      nd.meals = { ...(nd.meals as Obj), [s]: withFields(m, o, add) };
    }
  }
  return out ?? incoming;
}

/**
 * A plan an older save sent, after carrying (cleaned), with no history of its own while the stored plan has one (a
 * save below format 1, or the combined history over its budget): it starts from the stored history and ledger, and
 * whatever it changed against the stored plan is a change made `today`. So no day gone by reads differently; only the
 * older app's own changes are dated today rather than the day it made them. The plan given otherwise.
 */
export function basePlan(c: Cfg, stored: Cfg, today: string): Cfg {
  if ((c as DatedCfg).history !== undefined || (stored as DatedCfg).history === undefined) return c;
  return withHistory(stored, copy(c), today);
}
/**
 * What the Worker stores for an older app's save of a document (format `fmt` below this version's, the stored copy
 * as stored): what it can't know carried forward, cleaned by the rules the app uses, its plan started from the stored
 * history when it has none of its own, and the old single study target and exam worked out from carried study plans.
 */
export function carrySave(name: DocName, incoming: unknown, stored: unknown, fmt: number, today: string): unknown {
  const keys = unknownTo(name, fmt),
    data = cleanDoc(name, { t: 1, data: carryForward(name, incoming, stored, keys) }).data;
  if (name !== 'cfg' || !isObj(stored)) return data;
  const st = cleanCfg(stored);
  let c = basePlan(data as Cfg, st, today);
  // Carried paused plans (format 20) take their minutes out of the old single target too.
  if (keys.includes('studyPlans') || keys.includes('pausedPlans')) c = settleStudy(c, today);
  if (keys.includes('setup.past')) c = settleSetup(c, st, today);
  return c;
}

/**
 * After an older app's save (below format 9, which never dated the set-up): an area it set up or switched on again
 * (the set-up's areas still to set up, or Planner, unlike the stored copy's) is dated as a change made `today`, so the
 * days gone by keep the set-up the account had (review S1). The plan given when nothing differs.
 */
export function settleSetup(c: Cfg, stored: Cfg, today: string): Cfg {
  const was = cleanSetup(stored.settings.setup),
    now = cleanSetup(c.settings.setup);
  if (stable(was.todo) === stable(now.todo) && was.planner === now.planner) return c;
  return withHistory({ ...copy(c), settings: { ...c.settings, setup: was } }, copy(c), today);
}

/**
 * After the study plans were carried into an older app's plan (cleaned): the old single study target and exam it
 * sent are worked out again from the plans (studyMirrors), as a change made `today` (so the days gone by read as they
 * did). The plans are never changed: they win over the older app's study target and exam (the decision above). The
 * plan given when nothing differs, or the plans aren't stored.
 */
export function settleStudy(c: Cfg, today: string): Cfg {
  const s = c.settings;
  if (!plansStored(s) || !s.studyPlans) return c;
  const next = withStudyPlans(s, s.studyPlans, today);
  if (next.studyMin === s.studyMin && next.exam === s.exam && next.examName === s.examName) return c;
  return withHistory(c, { ...copy(c), settings: next }, today);
}
