// Phase L2: the four areas a person chooses at the start (Exercise, Study, Diet, Planner) and how far each is set up.
// First run asks only for a name and the areas; each area chosen then shows its own "Set up …" card the first time its
// tab is opened (Planner's on Plan week), and Today quietly lists the ones still to do. A plan from before the short
// set-up has nothing left to set up (validate.ts cleanSetup).
import { cleanName, cleanSetup, planByOfWeek, SETUP_AREAS } from '../../shared/model/validate.ts';
import type { Cfg, Setup, SetupArea } from '../../shared/model/types.ts';
import { exerciseOf } from '../../shared/model/exerciseplan.ts';
import { cfg } from './docs.ts';
import type { TabName } from './ui.ts';

export { SETUP_AREAS };
/** Each area's name, as the tabs and Settings call it. */
export const AREA_NAME: Record<SetupArea, string> = {
  exercise: 'Exercise',
  study: 'Study',
  diet: 'Nutrition',
  planner: 'Planner',
};
/** An area as its "Set up …" button names it: Planner is "Your week" (first-run review, 14 Dec). */
export const setupName = (area: SetupArea): string => (area === 'planner' ? 'Your week' : AREA_NAME[area]);
/** The area a tab belongs to (Today belongs to none). */
export const areaOfTab = (tab: TabName): SetupArea | null =>
  tab === 'gym' ? 'exercise' : tab === 'study' ? 'study' : tab === 'food' ? 'diet' : null;

/** The set-up state of a plan (cleaned, so a plan held before it was ever cleaned reads as set up). */
export const setupOf = (c: Cfg = cfg()): Setup => cleanSetup(c.settings.setup);
/** "Plan by" (26 Dec): Days and times or Just the days; a plan not cleaned since it was asked has it from its week. */
export const planByOf = (c: Cfg = cfg()): 'days' | 'times' => {
  const st = setupOf(c);
  return st.planBy ?? planByOfWeek(c.schedule, st.planner, exerciseOf(c).plan?.cardio);
};
/** Only the end-of-day reminder (owner, 26 Dec): while the plan is by days and the person chose Just the days. Never for
 *  one worked out from an older plan, nor for someone who chose Days and times and then switched Your week off in
 *  Settings: their reminders carry on as they were (re-review 5, 6). */
export const endOfDayOnly = (c: Cfg = cfg()): boolean => planByOf(c) === 'days' && setupOf(c).planChosen === 'days';
/** Whether planned times show, and are reminded: only with Days and times. */
export const timesMode = (c: Cfg = cfg()): boolean => planByOf(c) === 'times';
/** Whether an area is on: Exercise, Study and Diet by what is tracked, Planner by its own switch. */
/** Whether the person lifts (Exercise on, with workouts a week): the one test for gym questions and gym blocks
 *  (review of C5–C7: Your week's set-up and its card read the same). */
export const liftsNow = (c: Cfg = cfg()): boolean => areaOn('exercise', c) && c.settings.lifts > 0;
/** Whether the plan has a gym plan (readiness B2): workouts a week, or a gym block on the schedule. Without one (cardio
 *  only) the gym's card, rows and chart stay hidden. */
export const hasGymPlan = (c: Cfg = cfg()): boolean =>
  c.settings.lifts > 0 || Object.values(c.schedule).some((day) => day.some((b) => b.kind === 'gym'));
export function areaOn(area: SetupArea, c: Cfg = cfg()): boolean {
  const t = c.settings.track;
  if (area === 'exercise') return t.train;
  if (area === 'study') return t.study;
  if (area === 'diet') return t.food !== 'off';
  return setupOf(c).planner;
}
/** Whether an area is on and still to set up: its tab (or Plan week) shows its set-up card. */
export const needsSetup = (area: SetupArea, c: Cfg = cfg()): boolean =>
  areaOn(area, c) && setupOf(c).todo.includes(area);
/** The areas Today nudges about: on, not set up yet, and the nudge not hidden. */
export const toFinish = (c: Cfg = cfg()): SetupArea[] =>
  setupOf(c).nudge ? SETUP_AREAS.filter((a) => needsSetup(a, c)) : [];
/** The first name the person gave, or '' (You then shows the account): what Today's greeting says. */
export const displayName = (c: Cfg = cfg()): string => cleanName(c.settings.name);
/** The first and last name as given on About you (15 Dec), or the first alone, or ''. A plan made before the last
 *  name was kept (no `lastName` at all) takes it from the Friends name when that is "{first} {last}" (`profile`). */
export function fullName(c: Cfg = cfg(), profile?: string): string {
  const first = cleanName(c.settings.name);
  if (c.settings.lastName === undefined && first && profile?.startsWith(`${first} `)) return cleanName(profile);
  return [first, cleanName(c.settings.lastName)].filter(Boolean).join(' ');
}
/** The letter on the button that opens You: the name's first, else the account's (Phase L2), or '' for an icon. */
export function initialOf(name: string, account: string): string {
  const ch = [...(name || account)][0] ?? '';
  return /^[\p{L}\p{N}]$/u.test(ch) ? ch.toLocaleUpperCase('en-GB') : '';
}
