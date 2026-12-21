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
import { gatesNow } from './health.ts';
import { RUN_QUESTION } from '../../shared/model/runwalk.ts';

export type PageKind = 'one' | 'form';
export type Gap = F.Gap;
/** What a page's branch can depend on beyond the answers on it. */
export interface Ctx {
  /** A health stop: your own cardio week only. */
  stop: boolean;
  /** 6 to 12 weeks after the birth: no running suggested. */
  noRun: boolean;
  /** Your week is planned too (the gym days page asks the time). */
  planner: boolean;
}
export const ctxNow = (): Ctx => {
  const g = gatesNow();
  return { stop: !!g.stop, noRun: !!g.noRun, planner: areaOn('planner') };
};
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
const gymOn = (d: F.ExDraft, x: Ctx): boolean => !x.stop && d.gym === true;
const gym = (
  key: F.GymPage,
  q: Page<F.ExDraft>['q'],
  kind: PageKind = 'one',
  when: (d: F.ExDraft, x: Ctx) => boolean = gymOn,
): Page<F.ExDraft> => ({ key, sub: 'Exercise', kind, q, when, gaps: (d, x) => F.gymGaps(key, d, x.planner) });
const cardioOn = (d: F.ExDraft, x: Ctx): boolean => !x.stop && d.cardio === 'yes';
const cardio = (
  key: F.CardioPage,
  q: Page<F.ExDraft>['q'],
  kind: PageKind = 'one',
  when: (d: F.ExDraft, x: Ctx) => boolean = cardioOn,
): Page<F.ExDraft> => ({ key, sub: 'Cardio', kind, q, when, gaps: (d) => F.cardioGaps(key, d) });
const calc = (key: F.DietPage, q?: string): Page<F.DietDraft> => ({
  key,
  sub: 'Calories and protein',
  kind: 'form',
  ...(q ? { q } : {}),
  when: (d) => F.calcAsked(d),
  gaps: (d) => F.dietGaps(key, d),
});
/** Each area's pages, in order. */
const PAGES: Registry = {
  exercise: [
    // A health stop: your own cardio week, on one page.
    { key: 'ex-own', sub: 'Exercise', kind: 'form', when: (_, x) => x.stop, gaps: (d) => F.ownGaps(d) },
    {
      key: 'ex-what',
      sub: 'Exercise',
      kind: 'form',
      q: 'What do you want to plan?',
      when: (_, x) => !x.stop,
      gaps: (d) => F.exWhatGaps(d),
    },
    gym('gym-where', 'Where do you train?'),
    gym('gym-equip', 'What does your gym have?', 'one', (d, x) => gymOn(d, x) && d.place === 'gym'),
    // The home kit (home-kit plan, 20 Dec): pick all that apply, then Next.
    gym('gym-kit', 'What do you have at home?', 'form', (d, x) => gymOn(d, x) && d.place === 'home'),
    gym('gym-level', 'How much lifting have you done?'),
    // "Help with a sport" (21 Dec, mockups 1 and 3): "Which sport?" opens on the same page; Team and Racket sport stay
    // for their "Add your match or training days" link.
    {
      ...gym('gym-aim', 'What’s your aim?'),
      follow: (d) => d.aim === 'run' && (!d.sport || d.sport === 'team' || d.sport === 'racket'),
    },
    gym('gym-lifts', 'How many workouts a week?'),
    gym('gym-split', 'Your workouts'),
    gym('gym-days', (_, x) => (x.planner ? 'Which days, and what time?' : 'Which days?'), 'form'),
    cardio('cardio-acts', 'What cardio do you do, or want to do?', 'form'),
    {
      ...cardio('cardio-run', RUN_QUESTION, 'one', (d, x) => cardioOn(d, x) && !!d.cardioActs?.includes('run')),
      follow: (d) => d.cardioRun === '30' && !d.cardioRunFor,
    },
    {
      ...cardio('cardio-set', 'Do you have sessions on set days?'),
      follow: (d) => d.cardioSet === 'yes' || F.sessionsIn(d) > 0 || !!d.cardioMore?.length,
    },
    {
      ...cardio(
        'cardio-way',
        (d) => `Shall Slancio suggest ${F.sessionsIn(d) ? 'the rest of ' : ''}your week?`,
        'one',
        (d, x) => cardioOn(d, x) && F.suggestable(d),
      ),
      follow: (d) => d.cardioWay === 'own' && !F.sessionsIn(d),
    },
    {
      ...cardio(
        'cardio-days',
        'Your days and sessions',
        'form',
        (d, x) => cardioOn(d, x) && F.suggestable(d) && d.cardioWay === 'suggest',
      ),
      next: 'See my week',
    },
    { ...cardio('cardio-week', 'Your week', 'form'), next: 'Looks right' },
    // Yoga batch C (Q9, mockup): asked once the sessions are known, last; nothing selected, and no answer is no step.
    {
      key: 'ex-stretch',
      sub: 'Exercise',
      kind: 'form',
      q: 'Stretch at the end of sessions?',
      optional: true,
      when: (d, x) => !x.stop && (d.gym === true || d.cardio === 'yes'),
      gaps: () => [],
    },
  ],
  diet: [
    { key: 'diet-main', sub: 'Nutrition', kind: 'form', when: always, gaps: (d) => F.dietGaps('diet-main', d) },
    calc('calc-body', 'Your height and weight'),
    calc('calc-day', 'Your day, mostly'),
    { ...calc('calc-aim', 'Your aim'), next: 'See my targets' },
    // The result card is titled "Your targets": no question of its own.
    { ...calc('calc-result'), sub: 'Your targets' },
  ],
  study: [{ key: 'study', sub: 'Study', kind: 'form', when: always, gaps: (d) => F.studyGaps(d) }],
  planner: [{ key: 'week', sub: 'Your week', kind: 'form', when: always, gaps: (d) => F.weekGaps(d) }],
};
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
/** "Cardio · 2 of 6": where a page is among the area's pages with the same words under the title. */
export function subOf(ps: readonly AnyPage[], key: string): { sub: string; at: number; of: number } {
  const p = ps.find((x) => x.key === key),
    same = ps.filter((x) => x.sub === p?.sub);
  return { sub: p?.sub ?? '', at: same.findIndex((x) => x.key === key) + 1, of: same.length };
}
/** What a page is missing. */
export const pageGaps = (p: AnyPage, d: unknown, x: Ctx = ctxNow()): Gap[] => p.gaps(d as never, x);
/** What an area is missing, its pages' gaps in page order. */
export function areaGaps(area: SetupArea, d: unknown, x: Ctx = ctxNow()): Gap[] {
  return pagesOf(area, d, x).flatMap((p) => pageGaps(p, d, x));
}
/** Next's message: the first gap, or null when the area can be saved. */
export const problemOf = (area: SetupArea, d: unknown): string | null => areaGaps(area, d)[0]?.problem ?? null;
/** "2 left: Experience, Aim": the gaps by their questions' names, each named once. */
export function leftLine(gaps: readonly Gap[]): string | null {
  const names = [...new Set(gaps.map((g) => g.label))];
  return names.length ? `${names.length} left: ${names.join(', ')}` : null;
}

/* ---------- progress (Fable's review M4): every part the person will see, read out ---------- */
export type Part = 'you' | 'health' | SetupArea | 'habits' | 'plan';
const PART_NAME: Record<Exclude<Part, SetupArea>, string> = {
  you: 'About you',
  health: 'Your health',
  habits: 'Habits',
  plan: 'Your plan',
};
const AREA_NAME: Record<SetupArea, string> = {
  exercise: 'Exercise',
  diet: 'Nutrition',
  study: 'Study',
  planner: 'Your week',
};
/** The parts of the first run: About you, Your health (only when it is asked), each area chosen in the flow's order,
 *  Habits and Your plan. */
export function partsOf(areas: readonly SetupArea[], health: boolean): { part: Part; name: string }[] {
  const ps: Part[] = ['you', ...(health ? (['health'] as const) : []), ...F.FLOW.filter((a) => areas.includes(a))];
  return [...ps, 'habits' as const, 'plan' as const].map((part) => ({
    part,
    name: part in AREA_NAME ? AREA_NAME[part as SetupArea] : PART_NAME[part as Exclude<Part, SetupArea>],
  }));
}
export interface Progress {
  parts: number;
  /** The part shown, from 1. */
  k: number;
  /** "Exercise, page 3 of 7. Part 3 of 8." */
  text: string;
  /** How full each part's bar is, 0 to 1: parts done full, the one shown up to its page. */
  fill: number[];
}
export function progressOf(
  part: Part,
  page: { i: number; n: number } | null,
  areas: readonly SetupArea[] = F.flowAreas(),
  health: boolean = F.healthAsks(),
): Progress {
  const all = partsOf(areas, health),
    at = Math.max(
      0,
      all.findIndex((x) => x.part === part),
    ),
    name = all[at]?.name ?? '',
    paged = !!page && page.n > 1;
  return {
    parts: all.length,
    k: at + 1,
    text: `${name}${paged ? `, page ${page.i} of ${page.n}` : ''}. Part ${at + 1} of ${all.length}.`,
    fill: all.map((_, j) => (j < at ? 1 : j > at ? 0 : paged ? page.i / page.n : 1)),
  };
}
/** About you, before the plan exists: the parts from the areas ticked (none yet: all four, and Your health), on its
 *  page (1 or 2 of 2, onboarding redesign). */
export function aboutProgress(ticked: Record<SetupArea, boolean>, page: 1 | 2 = 1): Progress {
  const on = F.FLOW.filter((a) => ticked[a]),
    areas = on.length ? on : F.FLOW;
  return progressOf('you', { i: page, n: 2 }, areas, areas.includes('exercise') || areas.includes('diet'));
}
