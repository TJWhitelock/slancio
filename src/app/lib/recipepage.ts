// The recipe page (P5, 21 Dec 2026; the approved mockup, screen 3): one recipe from the live import (GET
// /api/recipes/<code>), or the copy this phone kept when it was added to a day (recipestore.ts), so an added recipe
// opens offline. Its size is picked for your portion of the meal with the same rules as the list (shared/recipes/
// rules.ts: the meal's aim, the salt and saturated-fat caps, the moderate share with the sizes that have no protein
// floor), and Smaller | Larger step through the sizes within the caps (when none is, from the smallest, never over
// 2 g salt, and it can't be added). The figures are always for one portion; Portions 2 and 4 only change the amounts
// to cook. Nothing here reads or changes a day.
import { ALLERGEN_NAME, type Allergen } from '../../shared/model/prefs.ts';
import { DIET_NAME } from '../../shared/model/diet.ts';
import { FUEL_KEYS, type Fuel } from '../../shared/recipes/browse.ts';
import { amountsOf, render } from '../../shared/recipes/render.ts';
import {
  type Caps,
  type FoodSwitches,
  fuelAim,
  overModerateShare,
  type Picked,
  pickModerate,
  pickSize,
  type MealAim,
  SALT_SIZE_MAX_CG,
  type SizeReason,
  saltCapCg,
  satFatCapDg,
  satFatUnder,
} from '../../shared/recipes/rules.ts';
import { Parsed } from '../../shared/recipes/scale.ts';
import {
  MEALS,
  type Meal,
  type NutrientEntry,
  type RecipeV2,
  type Rendered,
  type Size,
  type Sizes,
} from '../../shared/recipes/types.ts';
import {
  LINE_MODERATE,
  LINE_OVERNIGHT,
  MEAL_WORDS,
  overShareLine,
  RECIPE_WORDS,
  reasonLine,
} from '../../shared/recipes/words.ts';
import type { DaySlot } from '../../shared/model/types.ts';
import { cfg } from './docs.ts';
import { emit } from './events.ts';
import { moderateShare, switchesNow, timesNow } from './foodprefs.ts';
import { aimNow, caloriesOn } from './recipes.ts';
import { COOK, lsPut, readJson } from './storage.ts';
import { account } from './sync.ts';

export type SizesOnly = Omit<Sizes, 'evaluated'>;
/** The parts of the recipe page's body the app reads (the import checked all of it: exportcheck.ts). */
export interface RecipeBody extends RecipeV2 {
  code: string;
  name: string;
  meal: Meal;
  diet: 'meat' | 'fish' | 'vegetarian' | 'vegan';
  prep_mins: number;
  cook_mins: number;
  equipment: string[];
  storage: string;
  rest: Record<string, string>;
  portions: number[];
  portions_line: string | null;
  overnight?: number;
  allergens: { contains: string[]; labels: string[]; check_labels: string };
  /** A pre-training recipe's band (tool version 14), else null or not there. */
  fuel?: Fuel | null;
}
/** One recipe as the Worker gives it: its body, its sizes and (when the import has them) the sizes with no protein
 *  floor, from import `imp`. */
export interface RecipeData {
  code: string;
  imp: string;
  body: RecipeBody;
  sizes: SizesOnly;
  nofloor: SizesOnly | null;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const isText = (v: unknown, max = 2000): v is string => typeof v === 'string' && v.length <= max;
function isSizes(v: unknown): v is SizesOnly {
  return (
    isObj(v) &&
    Array.isArray(v.stepper) &&
    v.stepper.length > 0 &&
    v.stepper.every((s) => isObj(s) && typeof s.pct === 'number' && Array.isArray(s.amounts) && isObj(s.nutrition)) &&
    typeof v.authored_index === 'number' &&
    isObj(v.limits)
  );
}
/** A recipe from the Worker (or the phone's copy), checked enough to draw: it must render as written for one. Null
 *  when it can't be read. */
export function parseRecipe(v: unknown): RecipeData | null {
  if (!isObj(v) || !isText(v.code, 16) || !isText(v.import_id ?? v.imp, 64)) return null;
  const b = v.body,
    nf = v.sizes_nofloor ?? v.nofloor ?? null;
  if (!isObj(b) || !isText(b.name, 200) || !MEALS.includes(b.meal as Meal) || !isSizes(v.sizes)) return null;
  if (!Array.isArray(b.ingredients) || !Array.isArray(b.steps) || !isObj(b.allergens) || !Array.isArray(b.portions))
    return null;
  if (nf !== null && !isSizes(nf)) return null;
  const d: RecipeData = {
    code: v.code,
    imp: String(v.import_id ?? v.imp),
    body: b as unknown as RecipeBody,
    sizes: v.sizes,
    nofloor: nf,
  };
  try {
    const p = new Parsed(d.body);
    if (p.errors.length) return null;
    const auth = d.sizes.stepper[d.sizes.authored_index] ?? d.sizes.stepper[0];
    if (!auth) return null;
    render(p, amountsOf(auth), auth.pct, 1);
  } catch {
    return null;
  }
  return d;
}

export type RecipeResult = { k: 'ok'; r: RecipeData } | { k: 'offline' } | { k: 'gone' } | { k: 'error' };
/** One recipe from the live import. No answer at all is offline; a 404 is a recipe the live import no longer has. */
export async function fetchRecipe(code: string, signal?: AbortSignal): Promise<RecipeResult> {
  let r: Response;
  try {
    r = await fetch(`/api/recipes/${encodeURIComponent(code)}`, {
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'manual',
      headers: { Accept: 'application/json', 'X-Slancio-Account': account },
      ...(signal ? { signal } : {}),
    });
  } catch {
    return { k: 'offline' };
  }
  if (r.status === 404) return { k: 'gone' };
  if (r.status !== 200) return { k: 'error' };
  try {
    const d = parseRecipe(await r.json());
    return d && d.code === code ? { k: 'ok', r: d } : { k: 'error' };
  } catch {
    return { k: 'error' };
  }
}

// --- the size for your portion ----------------------------------------------------------------------------------

/** The caps for a meal now, as the list's search sends them (with the list's switches when given). */
export function capsNow(meal: Meal, sw: FoodSwitches = switchesNow()): Caps {
  const s = cfg().settings,
    times = timesNow();
  return {
    saltCg: saltCapCg(meal, times, sw.lessSalt),
    satFatDg: satFatCapDg(meal, times, caloriesOn() ? s.kcal : null, sw.lowerSatFat),
  };
}
const fits = (s: Size, caps: Caps): 'yes' | 'salt' | 'satfat' => {
  if (caps.saltCg !== null && s.salt_most_cg > caps.saltCg) return 'salt';
  if (caps.satFatDg !== null && satFatUnder(s.nutrition.saturates, caps.satFatDg) === 'no') return 'satfat';
  return 'yes';
};

/** The sizes the page steps through, the one picked for your portion, and the line under the figures for each. */
export interface PageSizes {
  list: Size[];
  /** The size picked for your portion. */
  at: number;
  /** The aim the lines are about (the moderate share with Moderate protein on). */
  aim: MealAim;
  meal: Meal;
  floorG: number | null;
  /** Every size is over your salt or saturated-fat share for this meal (a switch tightened after it was picked): the
   *  smallest is shown with a line saying so, the sizes stop at the 2.00 g salt limit, and it can't be added. */
  over: boolean;
  /** The line under the figures for size i: why the picked one, or which end of the sizes it is; null for others. */
  line: (i: number) => { t: string; sized: boolean } | null;
}
/** Every size of a recipe, by its factor: the sizes and the ones with no protein floor together. */
export function sizeByPct(d: RecipeData, pct: number): Size | null {
  const all = [...d.sizes.stepper, ...(d.nofloor?.stepper ?? [])];
  return all.find((s) => s.pct === pct) ?? null;
}

/** The sizes for your portion of `meal` now. `pct`, when given and within the caps, is the one to start on (the list's
 *  pick, or the size kept with a recipe added to a day). `sw`: the list's switches, when opened from it. */
export function pageSizes(d: RecipeData, meal: Meal, sw: FoodSwitches = switchesNow()): PageSizes {
  // A pre-training recipe: by the meal's calories from its own sizes (as written with calories off), whatever the
  // protein mode, as the list sizes it (rules.ts fuelAim).
  const fuel = isFuel(d.body),
    moderate = sw.moderateProtein && !fuel ? moderateShare(meal) : null,
    base = moderate !== null && d.nofloor ? d.nofloor : d.sizes,
    full: Sizes = { ...base, evaluated: [] },
    caps = capsNow(meal, sw),
    aim: MealAim = fuel
      ? fuelAim(aimNow(meal))
      : moderate !== null
        ? { by: 'protein', value: moderate / 10 }
        : aimNow(meal);
  let picked: Picked | null;
  try {
    picked = moderate !== null ? pickModerate(full, moderate, caps) : pickSize(full, aim, caps);
  } catch {
    picked = pickSize(full, { by: 'none' }, caps);
  }
  const list = picked
    ? full.stepper.filter((s) => fits(s, caps) === 'yes')
    : full.stepper.filter((s) => s.salt_most_cg <= SALT_SIZE_MAX_CG);
  const at = picked ? Math.max(0, list.indexOf(picked.size)) : 0;
  const lineFor = (r: SizeReason, size: Size): { t: string; sized: boolean } => ({
    t: reasonLine(r, meal, aim, size, full.floor_g),
    sized: r === 'sized' || r === 'fixed',
  });
  const line = (i: number): { t: string; sized: boolean } | null => {
    const size = list[i];
    if (!size) return null;
    if (!picked) return { t: overShareLine(fits(size, caps) === 'satfat' ? 'satfat' : 'salt'), sized: false };
    if (i === at) {
      if (moderate !== null && overModerateShare({ ...picked, index: i }, moderate))
        return { t: LINE_MODERATE, sized: false };
      return lineFor(picked.reason, size);
    }
    if (full.limits.up === 'fixed') return lineFor('fixed', size);
    // "Closest to …" is only for the size picked: any other end of the sizes says which end it is.
    if (i === list.length - 1) return lineFor('up:max', size);
    if (i === 0) return lineFor(full.limits.down === 'protein' ? 'down:protein' : 'down:min', size);
    return null;
  };
  return { list, at, aim, meal, floorG: full.floor_g, over: !picked, line };
}
/** The index in `ps.list` nearest factor `pct` (the size kept with an added recipe, or the list's pick). */
export function nearestIndex(ps: PageSizes, pct: number): number {
  let best = ps.at,
    gap = Number.POSITIVE_INFINITY;
  ps.list.forEach((s, i) => {
    const g = Math.abs(s.pct - pct);
    if (g < gap) [best, gap] = [i, g];
  });
  return best;
}

// --- what the page shows -----------------------------------------------------------------------------------------

/** "25 min · Vegetarian · Hob" (overnight recipes say so). */
export function metaLine(b: RecipeBody): string {
  const mins = `${b.prep_mins + b.cook_mins} min${b.overnight ? ` ${LINE_OVERNIGHT}` : ''}`;
  const diet = b.diet === 'meat' ? 'Meat' : b.diet === 'fish' ? 'Fish' : DIET_NAME[b.diet];
  const kit = b.equipment.map((e, i) => (i ? e : `${e.charAt(0).toUpperCase()}${e.slice(1)}`)).join(', ');
  return [mins, diet, kit].filter(Boolean).join(' · ');
}

/** One figure for one portion: "610", "38 g", "1.6 g"; marked when it is about, at least, or not known. */
export interface Figure {
  key: 'kcal' | 'protein' | 'carbohydrate' | 'fat' | 'fibre' | 'salt';
  label: string;
  value: string;
}
const FIG_LABEL: Record<Figure['key'], string> = {
  kcal: 'kcal',
  protein: 'protein',
  carbohydrate: 'carbs',
  fat: 'fat',
  fibre: 'fibre',
  salt: 'salt',
};
/** A figure as the page shows it: whole kcal, salt to 0.1 g, other grams whole from 10 g. */
export function gramsText(key: Figure['key'], g: number): string {
  return key === 'kcal' ? String(gramsShown(key, g)) : `${gramsShown(key, g)} g`;
}
/** A figure as the page shows it, as a number: whole calories, salt to a tenth, grams whole from 10 g. */
export function gramsShown(key: Figure['key'], g: number): number {
  if (key === 'kcal') return Math.round(g);
  if (key === 'salt' || g < 10) return Math.round(g * 10) / 10;
  return Math.round(g);
}
export function figures(s: Size, kcalOn = caloriesOn()): Figure[] {
  const keys: Figure['key'][] = ['kcal', 'protein', 'carbohydrate', 'fat', 'fibre', 'salt'];
  return keys
    .filter((k) => kcalOn || k !== 'kcal')
    .map((k) => {
      const e: NutrientEntry = s.nutrition[k];
      if (e.value !== null)
        return {
          key: k,
          label: e.status === 'about' || e.about ? `${FIG_LABEL[k]}, ${RECIPE_WORDS.about}` : FIG_LABEL[k],
          value: gramsText(k, e.value),
        };
      if (e.at_least !== undefined)
        return { key: k, label: `${FIG_LABEL[k]}, ${RECIPE_WORDS.atLeast}`, value: gramsText(k, e.at_least) };
      return { key: k, label: `${FIG_LABEL[k]} ${RECIPE_WORDS.notKnown}`, value: '–' };
    });
}

/** A figure in words: "about 702 kcal", "51 g protein", "fibre at least 9.5 g", "salt not known". */
function figText(f: Figure, lead: boolean): string {
  const name = FIG_LABEL[f.key],
    unit = f.key === 'kcal' ? `${f.value} kcal` : f.value;
  if (f.value === '–') return `${name} ${RECIPE_WORDS.notKnown}`;
  const q = f.label.endsWith(`, ${RECIPE_WORDS.about}`)
    ? `${RECIPE_WORDS.about} `
    : f.label.endsWith(`, ${RECIPE_WORDS.atLeast}`)
      ? `${RECIPE_WORDS.atLeast} `
      : '';
  if (lead) return f.key === 'kcal' ? `${q}${unit}` : `${q}${unit} ${name}`;
  return `${name} ${q}${unit}`;
}
/** The figures on the one line: kcal and protein, and carbs for a pre-training recipe (as on its list row). */
const onLine = (f: Figure, carbs: boolean): boolean =>
  f.key === 'kcal' || f.key === 'protein' || (carbs && f.key === 'carbohydrate');
/** The one line for your portion (UX review, 23 Dec): "about 702 kcal · 51 g protein" (with carbs: "· 72 g carbs"). */
export const headline = (figs: readonly Figure[], carbs = false): string =>
  figs
    .filter((f) => onLine(f, carbs))
    .map((f) => figText(f, true))
    .join(' · ');
/** The rest, on the Nutrition row: "carbs about 72 g · fat 23 g · fibre at least 9.5 g · salt 1.7 g". */
export const otherFigures = (figs: readonly Figure[], carbs = false): string =>
  figs
    .filter((f) => !onLine(f, carbs))
    .map((f) => figText(f, false))
    .join(' · ');
/** Whether a recipe's page is a pre-training recipe's (a band the app knows). */
export const isFuel = (b: { fuel?: unknown }): b is { fuel: Fuel } => FUEL_KEYS.includes(b.fuel as Fuel);

/** A time in a step ("5 to 6 minutes", "90 seconds", "1.5 hours"), shown in bold. */
const DURATION =
  /\b\d+(?:[.,]\d+)?(?:\s*(?:to|-|–)\s*\d+(?:[.,]\d+)?)?\s*(?:seconds?|secs?|minutes?|mins?|hours?|hrs?)\b/gi;
/** A step's text in parts, the durations marked to be shown in bold (no timers: the phone has one, owner 23 Dec). */
export function durationParts(text: string): { t: string; b?: true }[] {
  const out: { t: string; b?: true }[] = [];
  let at = 0;
  for (const m of text.matchAll(DURATION)) {
    const i = m.index ?? 0;
    if (i > at) out.push({ t: text.slice(at, i) });
    out.push({ t: m[0], b: true });
    at = i + m[0].length;
  }
  if (at < text.length) out.push({ t: text.slice(at) });
  return out;
}

/** What is ticked while cooking a recipe: its ingredients (by key) and the method's step (the first not done). */
export interface Cooking {
  ing: string[];
  step: number;
}
const COOK_MAX = 10;
/** Today's ticks for a recipe on this phone; nothing on another day. */
export function cookNow(code: string, day: string): Cooking {
  const raw = readJson(COOK),
    by = raw.day === day && raw.by && typeof raw.by === 'object' ? (raw.by as Record<string, unknown>) : {},
    c = by[code] as { ing?: unknown; step?: unknown } | undefined;
  const ing = Array.isArray(c?.ing) ? c.ing.filter((x): x is string => typeof x === 'string').slice(0, 100) : [];
  const step = typeof c?.step === 'number' && Number.isInteger(c.step) && c.step >= 0 && c.step <= 100 ? c.step : 0;
  return { ing, step };
}
/** Keeps a recipe's ticks for today (another day's are dropped; at most COOK_MAX recipes). */
export function setCook(code: string, day: string, c: Cooking): void {
  const raw = readJson(COOK),
    by = raw.day === day && raw.by && typeof raw.by === 'object' ? { ...(raw.by as Record<string, unknown>) } : {};
  delete by[code];
  const keep = Object.entries(by).slice(-(COOK_MAX - 1));
  lsPut(COOK, JSON.stringify({ day, by: { ...Object.fromEntries(keep), [code]: { ing: c.ing, step: c.step } } }));
}

/** The allergens box: what its ingredients contain, then "Check labels" (with gluten among your allergies, the line
 *  that no ingredient as written has gluten). */
export function allergenLines(b: RecipeBody, avoid: readonly Allergen[]): { contains: string | null; check: string } {
  const names = b.allergens.contains.map((a, i) =>
    (b.allergens.labels[i] ?? ALLERGEN_NAME[a as Allergen] ?? a).toLowerCase(),
  );
  return {
    contains: names.length ? `${names.join(', ')}.` : null,
    check:
      avoid.includes('gluten') && !b.allergens.contains.includes('gluten')
        ? RECIPE_WORDS.noGluten
        : b.allergens.check_labels,
  };
}

/** The ingredients, method and rest-of-pack lines for size `s` and `portions`. */
export function rendered(d: RecipeData, s: Size, portions: number): Rendered {
  return render(new Parsed(d.body), amountsOf(s), s.pct, portions);
}

/** "Your dinner" (the meal the size is for). */
export const yourMeal = (meal: Meal): string => RECIPE_WORDS.your(MEAL_WORDS[meal]);

/** The recipes drawn on the page in this visit, so its Log it sheet has the one on screen. */
const shown = new Map<string, RecipeData>();
export const rememberRecipe = (d: RecipeData): void => void shown.set(d.code, d);
export const shownRecipe = (code: string): RecipeData | null => shown.get(code) ?? null;

/** What Log it just did from a recipe's page (UX review, 23 Dec): the page's bar says so, with Undo, until the page is
 *  left. `slot` is null when it went on today's totals. */
export interface RecipeLogged {
  code: string;
  day: string;
  slot: DaySlot | null;
  undo: () => string | undefined;
}
let logged: RecipeLogged | null = null;
export function setRecipeLogged(v: RecipeLogged | null): void {
  logged = v;
  emit();
}
export const recipeLogged = (code: string, day: string): RecipeLogged | null =>
  logged && logged.code === code && logged.day === day ? logged : null;
