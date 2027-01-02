// The set-up flow's pages (onboarding redesign, 20 Dec; Fable's review M1, M4, M5): each area is a list of pages, each
// with a key, the words under the title ("Exercise · 3 of 7"), its kind (one: a single choice that moves on when
// tapped; form: several questions, then Next), when it shows (a branch of the answers) and what it is missing. What an
// area is missing is its pages' gaps in page order, so a page can never look complete while saving refuses: Next's
// message is always the first gap. A later page (home kit, a sport) slots in as one entry.
// flow.ts and this file import each other: no top-level use of `F.` here (only inside functions, called after both
// have loaded), or whichever loads second would find it undefined.
import type { SetupArea } from '../../shared/model/types.ts';
import { areaOn } from './areas.ts';
import * as F from './flow.ts';

export type PageKind = 'one' | 'form';
export type Gap = F.Gap;
/** What a page's branch can depend on beyond the answers on it. */
export interface Ctx {
  /** Your week is planned too (the gym days page asks the time). */
  planner: boolean;
  /** The slim first run (23 Dec): its short pages show in place of the full ones (flow.ts quickNow). Leaving it out is
   *  the full pages, as Fine-tune and a first run started before it show them. */
  quick?: boolean;
}
export const ctxNow = (): Ctx => ({ planner: areaOn('planner'), quick: F.quickNow() });
export interface DraftOf {
  exercise: F.ExDraft;
  diet: F.DietDraft;
  study: F.StudyDraft;
  planner: F.WeekDraft;
}
export interface Page<D = never> {
  key: string;
  /** The words under the title, before " · 3 of 7": the pages with the same words are counted together. */
  sub: string;
  kind: PageKind;
  /** The page's question, as its heading (focused when the page opens). None: the area's title is the heading. */
  q?: string | ((d: D, x: Ctx) => string);
  when: (d: D, x: Ctx) => boolean;
  gaps: (d: D, x: Ctx) => Gap[];
  /** A one-question page whose answer opens a follow-up on the same page: it stays, and shows Next. */
  follow?: (d: D) => boolean;
  /** Next's words on this page ("See my week", "Looks right"). */
  next?: string;
  /** Asks nothing that is needed (the stretch page): Next before it checks the whole area first (flow.ts nextFrom). */
  optional?: true;
}
type Registry = { [K in SetupArea]: readonly Page<DraftOf[K]>[] };
const always = (): boolean => true;
/** A full page (the full first run): never in the slim first run. */
const full = <D>(p: Page<D>): Page<D> => ({ ...p, when: (d, x) => !x.quick && p.when(d, x) });
const liftOn = (d: F.ExDraft): boolean => d.gym === true;
/** One of Exercise's pages (Your week, 27 Dec): one form each, then Next. */
const ex = (key: F.ExPage, q: string, when: (d: F.ExDraft) => boolean): Page<F.ExDraft> => ({
  key,
  sub: 'Exercise',
  kind: 'form',
  q,
  when: (d) => when(d),
  gaps: (d) => F.exGaps(key, d),
});
const calc = (key: F.DietPage, q?: string): Page<F.DietDraft> => ({
  key,
  sub: 'Calories and protein',
  kind: 'form',
  ...(q ? { q } : {}),
  when: (d) => F.calcAsked(d),
  gaps: (d) => F.dietGaps(key, d),
});
/** Each area's pages, in order. */
const PAGES0: Registry = {
  exercise: [
    // Your week (Option A, owner's decisions of 27 Dec): the same pages in the first run, from Settings and on the tab.
    ex('ex-plan', 'What do you want to plan?', always),
    ex('ex-training', 'Your training', liftOn),
    ex('ex-lift-week', 'Your training week', liftOn),
    ex('ex-cardio', 'Cardio', (d) => d.cardio === 'yes'),
    // Tom, 1 Jan (decision 4): the goal on its own page, then the week's days and times, with a run, ride, swim or row.
    ex('ex-goal', 'Your cardio goal', (d) => d.cardio === 'yes' && F.sportsPicked(d).length > 0),
    // Set-up audit F9 (1 Jan): set sessions are added here ("+ Add something fixed"), not on a page of their own.
    ex('ex-cardio-week', 'Your cardio week', (d) => d.cardio === 'yes'),
    // Next, as on every page (set-up audit F5).
    ex('ex-preview', 'Your week', always),
  ],
  diet: [
    // The slim first run (owner, 23 Dec): what you eat, then your targets.
    {
      key: 'food-what',
      sub: 'Nutrition',
      kind: 'form',
      q: 'What you eat',
      when: (_, x) => !!x.quick,
      gaps: (d) => F.quickDietGaps('food-what', d),
    },
    {
      key: 'food-targets',
      sub: 'Nutrition',
      kind: 'form',
      // With "Tick meals", the weight aim alone (and height and weight for its protein, set-up audit C9).
      q: (d) => (d.food === 'meals' ? 'Your weight' : 'Your targets'),
      when: (_, x) => !!x.quick,
      gaps: (d) => F.quickDietGaps('food-targets', d),
    },
    { key: 'diet-main', sub: 'Nutrition', kind: 'form', when: always, gaps: (d) => F.dietGaps('diet-main', d) },
    calc('calc-body', 'Your height and weight'),
    calc('calc-day', 'Your day, mostly'),
    calc('calc-aim', 'Your weight'),
    // The result card is titled "Your targets": no question of its own.
    { ...calc('calc-result'), sub: 'Your targets' },
  ],
  // Each page's question as its heading, the same size everywhere (set-up audit F6).
  study: [{ key: 'study', sub: 'Study', kind: 'form', q: 'Your subjects', when: always, gaps: (d) => F.studyGaps(d) }],
  planner: [
    { key: 'week', sub: 'Your day', kind: 'form', q: 'Sleep and work', when: always, gaps: (d) => F.weekGaps(d) },
  ],
};
/** The slim first run's own pages, and the pages both runs show (Study's one page, Exercise's, and Your day's: once a
 *  time is set its wake-up, bedtime and work are asked, point 4, 30 Dec). */
const QUICK_ONLY = new Set(['food-what', 'food-targets']),
  BOTH = new Set([
    'study',
    'ex-plan',
    'ex-training',
    'ex-lift-week',
    'ex-cardio',
    'ex-goal',
    'ex-cardio-week',
    'ex-preview',
    'week',
  ]);
/** Each full page left out of the slim first run (its set sessions are listed on Your week itself, owner, 25 Dec). */
function withModes(r: Registry): Registry {
  const mode = <D>(p: Page<D>): Page<D> => (QUICK_ONLY.has(p.key) || BOTH.has(p.key) ? p : full(p));
  return {
    exercise: r.exercise.map(mode),
    diet: r.diet.map(mode),
    study: r.study.map(mode),
    planner: r.planner.map(mode),
  };
}
const PAGES: Registry = withModes(PAGES0);
type AnyPage = Page<F.ExDraft & F.DietDraft & F.StudyDraft & F.WeekDraft>;
/** Every page an area has, shown or not, in order. */
export const registryOf = (area: SetupArea): readonly AnyPage[] => PAGES[area] as readonly AnyPage[];
/** The pages an area shows for these answers, in order. */
export function pagesOf(area: SetupArea, d: unknown, x: Ctx = ctxNow()): AnyPage[] {
  return registryOf(area).filter((p) => p.when(d as never, x));
}
/** A page's question, for these answers. */
export const qOf = (p: AnyPage, d: unknown, x: Ctx = ctxNow()): string | undefined =>
  typeof p.q === 'function' ? p.q(d as never, x) : p.q;
/** What a page is missing. */
export const pageGaps = (p: AnyPage, d: unknown, x: Ctx = ctxNow()): Gap[] => p.gaps(d as never, x);
/** What an area is missing, its pages' gaps in page order. */
export function areaGaps(area: SetupArea, d: unknown, x: Ctx = ctxNow()): Gap[] {
  return pagesOf(area, d, x).flatMap((p) => pageGaps(p, d, x));
}
/** "2 left: Experience, Aim": the gaps by their questions' names, each named once. */
export function leftLine(gaps: readonly Gap[]): string | null {
  const names = [...new Set(gaps.map((g) => g.label))];
  return names.length ? `${names.length} left: ${names.join(', ')}` : null;
}
