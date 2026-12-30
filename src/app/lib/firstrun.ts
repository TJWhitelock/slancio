// The first run's About you (14 Dec): first name, the last name if wanted (optional from 20 Dec) and @handle (so
// Friends is ready from the start), a photo if wanted, and the areas to plan (none ticked to start). Creating the plan never waits on Friends: a handle
// taken meanwhile, or a name refused, stops it so it can be put right; anything else (no connection, a busy server,
// no answer in 10 seconds) still makes the plan, and the handle is chosen later on
// Friends, as before. The plan keeps the first name (greetings) and the last (Settings and You show both, 15 Dec);
// Friends shows "First Last", or the first name alone.
import { cleanBorn } from '../../shared/model/validate.ts';
import { HANDLE_MAX, handleProblem, socialName } from '../../shared/social.ts';
import type { SetupArea } from '../../shared/model/types.ts';
import { setPlan } from './docs.ts';
import { buildPlan, blankAnswers } from './setup.ts';
import { makePic } from './pics.ts';
import { savePic, saveProfile } from './social.ts';

/** The longest first and last names: together, with the space, within a Friends name's 40 characters. */
export const FIRST_MAX = 19,
  LAST_MAX = 20;

export interface FirstRun {
  first: string;
  last: string;
  /** '' when it is chosen later (no connection). */
  handle: string;
  /** Sex (15 Dec): '' until chosen. */
  sex: '' | 'female' | 'male' | 'unsaid';
  /** Month and year of birth, "YYYY-MM" (17 Dec): '' until chosen. */
  born: string;
  /** The areas ticked; `habits` (28 Dec): Habits, the fourth tick. */
  areas: Record<SetupArea, boolean> & { habits?: boolean };
  /** "How should it plan your days?" (owner, 26 Dec): Just the days, or Days and times (Your day on and asked in set-up:
   *  wake-up, bedtime and work, point 4, 30 Dec). null until chosen. */
  planBy: PlanBy | null;
  /** The photo chosen, if any. */
  pic: Blob | null;
}
export type PlanBy = 'days' | 'times';
export type Field = 'first' | 'last' | 'sex' | 'born' | 'handle' | 'areas' | 'planBy';
export type Problem = { field: Field; why: string };

/** A username from the names: lower case, accents dropped, anything else as _, starting with a letter, 20 at most.
 *  Nothing when fewer than three letters are left (names in other scripts) or it would be a reserved one. */
export function suggestHandle(first: string, last: string): string {
  const part = (s: string): string =>
    s
      .toLowerCase()
      // Letters that don't come apart into a letter and an accent.
      .replace(/ø/g, 'o')
      .replace(/ß/g, 'ss')
      .replace(/ł/g, 'l')
      .replace(/æ/g, 'ae')
      .replace(/œ/g, 'oe')
      .replace(/đ/g, 'd')
      .replace(/þ/g, 'th')
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
  const h = [part(first), part(last)]
    .filter(Boolean)
    .join('_')
    .replace(/^[^a-z]+/, '')
    .slice(0, HANDLE_MAX)
    .replace(/_+$/, '');
  return handleProblem(h) === null ? h : '';
}

/** "How should it plan your days?" is asked only with Exercise or Study ticked (M8, fine-comb 30 Dec): nutrition and
 *  habits have nothing to plan at a time. */
export const planByAsked = (areas: FirstRun['areas']): boolean => areas.exercise || areas.study;
/** The first thing missing or wrong, in screen order, or null. `needHandle`: false when it is chosen later. */
export function firstRunProblem(f: FirstRun, needHandle: boolean): Problem | null {
  const name = (v: string, field: 'first' | 'last', missing: string): Problem | null =>
    socialName(v) !== null ? null : { field, why: v.includes('@') ? 'Enter a name without @' : missing };
  // The last name is optional (onboarding redesign, 20 Dec; Fable's review S1): only an @ in one is refused.
  const bad = name(f.first, 'first', 'Add your first name') ?? (f.last.trim() ? name(f.last, 'last', '') : null);
  if (bad) return bad;
  if (!f.sex) return { field: 'sex', why: 'Choose one' };
  if (!cleanBorn(f.born)) return { field: 'born', why: 'Choose your month and year of birth' };
  if (needHandle) {
    if (!f.handle) return { field: 'handle', why: 'Choose a username' };
    const p = handleProblem(f.handle);
    if (p) return { field: 'handle', why: p };
  }
  if (!Object.values(f.areas).some(Boolean)) return { field: 'areas', why: 'Choose at least one' };
  if (f.planBy === null && planByAsked(f.areas))
    return { field: 'planBy', why: 'Choose how Slancio should plan your days' };
  return null;
}

/** How long Create my plan waits for Friends before making the plan anyway. */
const PROFILE_MS = 10_000;
const within = <T>(p: Promise<T>, ms: number): Promise<T | null> =>
  Promise.race([p, new Promise<null>((ok) => setTimeout(ok, ms, null))]);

/**
 * Create my plan: the Friends profile first (so a taken handle can be put right before anything is made), the photo
 * once there is a profile, then the plan. True when the plan is made; a problem (the field and why) when it stopped.
 */
export async function finishFirstRun(
  f: FirstRun,
  needHandle: boolean,
  deps: {
    saveProfile: typeof saveProfile;
    savePic: typeof savePic;
    makePic: typeof makePic;
    /** The Friends profile already there (a second phone): not saved again unchanged. */
    me?: { handle: string; name: string } | null;
  } = { saveProfile, savePic, makePic },
): Promise<true | Problem> {
  const bad = firstRunProblem(f, needHandle);
  if (bad) return bad;
  const first = f.first.trim(),
    last = f.last.trim(),
    // "First Last", or the first alone with no space after it when there is no last name.
    full = [first, last].filter(Boolean).join(' ');
  const same = !!deps.me && deps.me.handle === f.handle && deps.me.name === full;
  if (needHandle) {
    const r = same ? true : await within(deps.saveProfile(f.handle, full), PROFILE_MS);
    if (r === 'That username is taken') return { field: 'handle', why: r };
    if (r === 'Enter a name without @') return { field: 'first', why: r };
    // Saved: the photo too, if one was chosen. Neither a photo that can't be used nor one that can't be saved stops
    // the plan (it can be added on You).
    if (r === true && f.pic) {
      const img = await within(deps.makePic(f.pic), PROFILE_MS);
      if (img) await within(deps.savePic(img), PROFILE_MS);
    }
  }
  // First run phase 1 (15 Dec): nothing assumed; the set-up flow asks for each area's answers. Days and times (26 Dec):
  // Your day on and still to set up, with no wake-up or bedtime (point 4, 30 Dec: it was set to 07:00 and 22:30 and
  // never asked), so set-up asks them on its own page, with work.
  // Not asked (M8): nothing timed, and nothing taken as chosen, so no reminder is held back as for Just the days.
  const a = blankAnswers(),
    by = planByAsked(f.areas) ? f.planBy : null,
    times = by === 'times';
  const c = buildPlan({
    ...a,
    name: first,
    lastName: last,
    ...(f.sex ? { sex: f.sex } : {}),
    born: f.born,
    track: {
      ...a.track,
      train: f.areas.exercise,
      study: f.areas.study,
      food: f.areas.diet ? 'meals' : 'off',
      // Habits (28 Dec): tracked only when ticked; nothing assumed.
      habits: !!f.areas.habits,
    },
    planner: times || f.areas.planner,
  });
  // Plan by as chosen, kept with the plan; not asked, by days with nothing chosen.
  if (c.settings.setup)
    c.settings.setup = by
      ? { ...c.settings.setup, planBy: by, planChosen: by }
      : { ...c.settings.setup, planBy: 'days', planChosen: 'times' };
  // Habits ticked: its pages come after the areas' (flow.ts flowView).
  if (f.areas.habits && c.settings.setup) c.settings.setup = { ...c.settings.setup, habits: true };
  setPlan(c);
  return true;
}
