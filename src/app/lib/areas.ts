// Phase L2: the four areas a person chooses at the start (Exercise, Study, Diet, Planner) and how far each is set up.
// First run asks only for a name and the areas; each area chosen then shows its own "Set up …" card the first time its
// tab is opened (Planner's on Plan week), and Today quietly lists the ones still to do. A plan from before the short
// set-up has nothing left to set up (validate.ts cleanSetup).
import { cleanName, cleanSetup, SETUP_AREAS } from '../../shared/model/validate.ts';
import type { Cfg, Setup, SetupArea } from '../../shared/model/types.ts';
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
/** The area a tab belongs to (Today belongs to none). */
export const areaOfTab = (tab: TabName): SetupArea | null =>
  tab === 'gym' ? 'exercise' : tab === 'study' ? 'study' : tab === 'food' ? 'diet' : null;

/** The set-up state of a plan (cleaned, so a plan held before it was ever cleaned reads as set up). */
export const setupOf = (c: Cfg = cfg()): Setup => cleanSetup(c.settings.setup);
/** Whether an area is on: Exercise, Study and Diet by what is tracked, Planner by its own switch. */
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
/** The name the person gave, or '' (You then shows the account). */
export const displayName = (c: Cfg = cfg()): string => cleanName(c.settings.name);
/** The letter on the button that opens You: the name's first, else the account's (Phase L2), or '' for an icon. */
export function initialOf(name: string, account: string): string {
  const ch = [...(name || account)][0] ?? '';
  return /^[\p{L}\p{N}]$/u.test(ch) ? ch.toLocaleUpperCase('en-GB') : '';
}
