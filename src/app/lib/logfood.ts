// Logging what you ate: a meal (typed, one of the recent ones, or a recipe's portion from Log it) or food with no
// meal. Pure, like planchange.ts: each takes the plan and a way to read days and hands back a Done (or why not). What
// is stored is Day.meals with `own` and Day.food (food added with no meal). Days where a planned meal was ticked under
// the old way keep their MealLog and still count as eaten.
import { addD } from '../../shared/model/dates.ts';
import { cleanDate, cleanTime } from '../../shared/model/validate.ts';
import type { Cfg, DaySlot, FoodTrack, MealLog } from '../../shared/model/types.ts';
import { type DayOf, type Done, draft, type Refused, refused } from './planchange.ts';

/** Limits the app's checks keep (validate.ts): foods a day, and the numbers. */
const MAX_FOOD = 30,
  MAX_P = 2000,
  MAX_KCAL = 20000,
  MAX_MACRO = 5000;

/** One portion of a recipe as Log it logs it: its name and figures (carbs, fat and fibre null where not known). */
export interface Portion {
  n: string;
  kcal: number;
  p: number;
  mac?: { c: number | null; f: number | null; fi: number | null };
  /** Calories not known: show and log protein only. */
  noKcal?: true;
  /** Protein not known either: "Check the pack", logged with no numbers. */
  label?: true;
}

/** Meals logged lately, newest first, each name once (whatever its case), at most `max`: what was typed or ticked for a
 *  meal, and food added with no meal, from the two weeks before `d`. For one-tap logging again. */
const RECENT_ORDER: readonly DaySlot[] = ['evesnack', 'snack', 'dinner', 'lunch', 'amsnack', 'breakfast'];
export function recentMeals(dayOf: DayOf, d: string, max = 6): { n: string; kcal: number; p: number }[] {
  const out: { n: string; kcal: number; p: number }[] = [],
    seen = new Set<string>();
  const add = (n: string, kcal: number, p: number): void => {
    const name = n.trim(),
      key = name.toLowerCase();
    if (!name || seen.has(key) || out.length >= max || /^Protein \+\d+ g$/.test(name) || name === 'Eating out') return;
    seen.add(key);
    out.push({ n: name, kcal: kcal || 0, p: p || 0 });
  };
  for (let i = 1; i <= 14 && out.length < max; i++) {
    const day = dayOf(addD(d, -i));
    // The day's meals latest first, the morning and evening snacks (eating times, 22 Dec) in their place.
    for (const s of RECENT_ORDER) {
      const m = day?.meals?.[s];
      if (m?.done) add(m.n, m.kcal, m.p);
    }
    for (const f of [...(day?.food ?? [])].reverse()) add(f.n, f.kcal, f.p);
  }
  return out;
}

/* ----- logging what you ate ----- */
export interface AteInput {
  /** What it was. Needed for a meal (unless AteOpts.optionalName); with no meal it may be blank if a number is given. */
  n: string;
  p?: number | null;
  kcal?: number | null;
  c?: number | null;
  f?: number | null;
  fi?: number | null;
  /** The meal it was. Left out, it is food added with no meal (Day.food), ticking none. */
  slot?: DaySlot;
}
/** Phase L6: logging with a meal records when it was ticked: pass mealtimes.ts tickTime(d) as `at` (today's clock
 *  time; nothing for another day, which then sits at its part of the day). */
export interface AteOpts {
  at?: string;
  /** How food was tracked on that day (dated.ts trackingOn): a day gone by is logged as it was tracked then, as its
   *  screens draw it (batch E review). Left out: as it is now. */
  food?: FoodTrack;
  /** Tick meals, today (fine comb 30 Dec, M2): a meal may be logged with no name ("Had it", or Save left blank). It
   *  is stored with its name blank; nothing is made up for it. Ignored in the other ways of logging food. */
  optionalName?: boolean;
}
export type AteRefusal = 'bad-date' | 'food-off' | 'mfp-mode' | 'no-name' | 'empty' | 'bad-number' | 'day-full';
/** Whether a number typed in is usable: '' when it is, else what's wrong with it. */
const numProblem = (v: number | null | undefined, max: number): string =>
  v == null
    ? ''
    : !Number.isFinite(v) || v < 0
      ? 'Enter numbers of 0 or more'
      : v > max
        ? 'That number looks too big'
        : '';
/** Where "log what you ate" should go, before showing a form: the food sheet when meals are tracked, the MyFitnessPal
 *  totals in that mode, or nowhere (hide the action) when food tracking is off. */
export function logRoute(cfg: Cfg): 'sheet' | 'mfp' | null {
  const f = cfg.settings.track.food;
  return f === 'meals' ? 'sheet' : f === 'mfp' ? 'mfp' : null;
}
/**
 * One "log what you ate" for Eat and Today's + menu. With a meal (`slot`) it is the meal sheet's "I had something
 * else": the meal counts as had, with what was typed; anything already logged for that meal
 * is replaced and returned as `replaced`, so the UI can say so. With no meal it is Eat's "Add food" (addFood): food
 * added with no meal. Tracking macros, a day with its totals entered refuses with 'mfp-mode' (the totals are what
 * count), so the UI should open the totals sheet instead.
 */
export function logAte(
  cfg: Cfg,
  dayOf: DayOf,
  d: string,
  o: AteInput,
  opts: AteOpts = {},
): (Done & { where: 'slot' | 'other'; slot: DaySlot | null; replaced: MealLog | null }) | Refused<AteRefusal> {
  if (!cleanDate(d)) return refused('bad-date', 'Pick a day');
  const food = opts.food ?? cfg.settings.track.food;
  if (food === 'off') return refused('food-off', 'Food tracking is off');
  // Just show my targets (batch E): nothing is logged.
  if (food === 'aims') return refused('food-off', 'Nothing is logged with Just show my targets');
  // Macros (18 Dec): meal by meal is allowed; a day with its totals entered counts those, so it asks for them.
  if (food === 'mfp' && dayOf(d)?.mfp) return refused('mfp-mode', "This day's totals are entered: change them instead");
  const bad = [
    numProblem(o.p, MAX_P),
    numProblem(o.kcal, MAX_KCAL),
    ...[o.c, o.f, o.fi].map((x) => numProblem(x, MAX_MACRO)),
  ].find(Boolean);
  if (bad) return refused('bad-number', bad);
  const n = o.n.trim().slice(0, 120),
    kcal = o.kcal ?? null,
    p = o.p ?? null,
    dr = draft(cfg, dayOf);
  if (o.slot) {
    if (!n && !(opts.optionalName && food === 'meals')) return refused('no-name', 'Say what you had');
    const r = dr.day(d),
      had = r.meals?.[o.slot],
      m: MealLog = { id: 'own', n, kcal: kcal ?? 0, p: p ?? 0, done: true, own: true };
    if (o.c != null) m.c = o.c;
    if (o.f != null) m.f = o.f;
    if (o.fi != null) m.fi = o.fi;
    if (kcal == null && p == null) m.nomac = true;
    // Changing what a logged meal was keeps when it was had (L6 r1 #9): only "When did you have it?" changes that.
    const at = (had?.done && cleanTime(had.at)) || cleanTime(opts.at);
    if (at) m.at = at;
    (r.meals ??= {})[o.slot] = m;
    return dr.done({ where: 'slot' as const, slot: o.slot, replaced: had?.done ? { ...had } : null });
  }
  if (!n && kcal == null && p == null) return refused('empty', 'Enter a name or the protein');
  if ((dayOf(d)?.food ?? []).length >= MAX_FOOD) return refused('day-full', 'That day is full');
  (dr.day(d).food ??= []).push({ n: n || 'Other food', kcal: kcal ?? 0, p: p ?? 0 });
  return dr.done({ where: 'other' as const, slot: null, replaced: null });
}

/** One portion of a recipe (Log it), logged exactly as typing its name, calories and protein for that meal would. One
 *  whose protein isn't known ("Check the pack") logs no numbers; one whose calories aren't known logs its protein and
 *  is marked `nokcal`, so the day's calories say they are short, never silently 0. */
export function logPortion(
  cfg: Cfg,
  dayOf: DayOf,
  d: string,
  slot: DaySlot,
  x: Portion,
  opts: AteOpts = {},
): ReturnType<typeof logAte> {
  if (x.label) return logAte(cfg, dayOf, d, { n: x.n, slot }, opts);
  const mac = x.mac
    ? {
        ...(x.mac.c !== null ? { c: x.mac.c } : {}),
        ...(x.mac.f !== null ? { f: x.mac.f } : {}),
        ...(x.mac.fi !== null ? { fi: x.mac.fi } : {}),
      }
    : {};
  const r = logAte(cfg, dayOf, d, { n: x.n, kcal: x.kcal, p: x.p, slot, ...mac }, opts),
    m = r.ok ? r.days[d]?.meals?.[slot] : undefined;
  if (m && x.noKcal) m.nokcal = true;
  return r;
}
/** One of the recent meals again, for a meal (or as food added with no meal). */
export const logRecent = (
  cfg: Cfg,
  dayOf: DayOf,
  d: string,
  food: { n: string; kcal: number; p: number },
  slot?: DaySlot,
  opts: AteOpts = {},
): ReturnType<typeof logAte> =>
  logAte(cfg, dayOf, d, { n: food.n, kcal: food.kcal, p: food.p, ...(slot ? { slot } : {}) }, opts);
