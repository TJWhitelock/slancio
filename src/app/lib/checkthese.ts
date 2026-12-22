// First run phase 2 (owner's decisions, 15 Dec; Fable's first-run review): plans made before the set-up flow were
// filled in from a starting point the person never chose (the first plan's: vegetarian, 7,000 steps, 150 brisk minutes,
// 2,000 kcal and 100 g protein, the Lower A / Upper / Lower B workouts and eleven meals). A one-off card on Today lists
// whatever of that is still in the plan, each opening where it is changed, until "These are right". Pure reads.
import { defaultCfg } from '../../shared/model/defaults.ts';
import { exerciseOf } from '../../shared/model/exerciseplan.ts';
import { storedCoach } from './coaching.ts';
import { cfg } from './docs.ts';
import { areaOn, setupOf } from './areas.ts';

export const CHECK_KEY = 'check-defaults';
export interface CheckItem {
  k: 'diet' | 'steps' | 'brisk' | 'targets' | 'workouts' | 'meals';
  title: string;
  value: string;
  /** The Settings page that changes it. */
  page: string;
}
const STARTER_ORDER = ['lowerA', 'upper', 'lowerB'];

/** What of the old starting point is still in the plan: shown only when its starter workouts or meals are (only a
 *  plan made before the set-up flow has those; a vegetarian diet or 2,000 kcal on their own can be someone's own
 *  choice), and two or more things are left. */
export function checkItems(): CheckItem[] {
  const c = cfg(),
    s = c.settings,
    d = defaultCfg(),
    t = s.track,
    out: CheckItem[] = [];
  if (setupOf(c).flow) return [];
  if (t.food !== 'off' && s.diet === 'vegetarian')
    out.push({ k: 'diet', title: 'Diet', value: 'Vegetarian', page: 'diettype' });
  if (t.food === 'mfp' && s.kcal === 2000 && s.protein === 100)
    out.push({ k: 'targets', title: 'Daily targets', value: '2,000 kcal · 100 g protein', page: 'nutrition' });
  // Steps and brisk walking can be changed only while daily habits are tracked (review). Steps are on Habits; brisk
  // walking on Exercise, or on Habits while Exercise is off (16 Dec).
  if (t.habits && s.show.steps !== false && s.steps === 7000)
    out.push({ k: 'steps', title: 'Steps', value: '7,000 a day', page: 'habits' });
  if (t.habits && s.show.brisk !== false && s.brisk === 150)
    out.push({
      k: 'brisk',
      title: 'Brisk walking',
      value: '150 min a week',
      page: areaOn('exercise', c) ? 'exercise' : 'habits',
    });
  if (
    t.train &&
    !exerciseOf(c).plan?.split &&
    JSON.stringify(c.order) === JSON.stringify(STARTER_ORDER) &&
    c.workouts.lowerA?.name === d.workouts.lowerA?.name
  )
    out.push({ k: 'workouts', title: 'Workouts', value: 'Lower A, Upper, Lower B', page: 'programme' });
  const starter = Object.values(d.meals)
    .flat()
    .map((m) => `${m.id}|${m.n}`);
  const mine = Object.values(c.meals)
    .flat()
    .filter((m) => starter.includes(`${m.id}|${m.n}`)).length;
  // The Meals page (its options; opened from Meal ideas otherwise, until food rework PR 4). Only for Tick it's done,
  // where the options are what is ticked.
  if (t.food === 'meals' && mine >= 3)
    out.push({ k: 'meals', title: 'Meals', value: `${mine} starter meals`, page: 'meals' });
  const old = out.some((x) => x.k === 'workouts' || x.k === 'meals');
  return old && out.length >= 2 ? out : [];
}
/** The card shows: something to check, and not yet dismissed on any phone. */
export function showCheck(): CheckItem[] {
  const cs = storedCoach();
  if (cs.readOnly || cs.store.dismissed[CHECK_KEY] !== undefined) return [];
  return checkItems();
}
