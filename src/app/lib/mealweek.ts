// Phase I, meals as ideas (owner's decision, 8 Dec 19:10). A meal row shows "not logged yet" and an idea; nothing is
// logged until the person says what they had. Pure, like weekplan.ts. What is stored when they log is exactly what the
// app's own changes store: Day.meals with `own` ("I had something else") and Day.food (food added with no meal). Days where a
// planned meal was ticked under the old way keep their MealLog and still count as eaten.
//
// - ideaFor(): today's idea for a meal: the same for a date, meal and number of shuffles; it respects the meal
//   preferences and avoids the last few days' ideas. It never logs.
// - The choices for today to six days on (shuffles, and "Eating out" per meal and date) are kept on the phone
//   (loadChoices/nextShuffle/setEatingOut), versioned.
// - Preferences (IdeaPrefs): the existing answers (diet, budget, cooking time, foods to avoid, allergens) plus quick
//   on weekdays, protein-focused, a sweet or savoury breakfast, and pinned favourites (a meal on chosen weekdays).
//   Pins replace the old per-weekday planned meal (Cfg.picks), which is turned into pins the first time they load.
import { addD, dayFull, diffD, dow, today, uid } from '../../shared/model/dates.ts';
import { defaultCfg, eatsOf, kindOf, SLOTS, slotsFor } from '../../shared/model/defaults.ts';
import {
  cleanHas,
  type Diet,
  type FoodTag,
  fitsDiet,
  mealFits,
  mealTags,
  ownTags,
  whyNot,
} from '../../shared/model/diet.ts';
import { IDEA_LIBRARY, libMeal, type LibMeal } from '../../shared/model/meals.ts';
import { avoidWords, cleanPrefs, fits, type MealPrefs } from '../../shared/model/rotations.ts';
import { cleanDate, cleanId, cleanTime } from '../../shared/model/validate.ts';
import { ALLERGEN_NAME, ALLERGENS, type Allergen } from '../../shared/model/prefs.ts';
import type { Cfg, Day, DaySlot, FoodTrack, MealLog, Slot } from '../../shared/model/types.ts';
import { cleanIdeas, cleanPins, type Pin, type StoredIdeas, type Taste } from '../../shared/model/ideas.ts';
import { dietAllows } from '../../shared/recipes/rules.ts';
import { dietNow, dietOn, suggestionsOn } from './diet.ts';
import { type DayOf, type Done, draft, type Refused, refused } from './planchange.ts';
import { SLOT_TIME } from './today.ts';
import { WEEK_ORDER } from './weekplan.ts';

/** Limits the app's checks keep (validate.ts): meal options per meal, foods a day, and the numbers. */
const MAX_OPTIONS = 40,
  MAX_FOOD = 30,
  MAX_P = 2000,
  MAX_KCAL = 20000,
  MAX_MACRO = 5000;
/** How many days back an idea isn't repeated, and the most pins kept. */
export const RECENT_DAYS = 3;
/** The longest a quick weekday meal takes, in minutes. */
export const QUICK_MINS = 15;
/** Weekdays, for "quick on weekdays": Monday to Friday. */
const WORKDAYS = [1, 2, 3, 4, 5];

/* ----- preferences ----- */
// Pins and the stored shape are in shared/model/ideas.ts, which validate.ts (shared with the Worker) uses.
export { cleanIdeas, type Pin, type StoredIdeas, type Taste } from '../../shared/model/ideas.ts';
export interface IdeaPrefs extends MealPrefs {
  quickWeekdays: boolean;
  protein: boolean;
  breakfast: 'any' | Taste;
  pins: Pin[];
}
const NEW_DEFAULTS = { quickWeekdays: false, protein: false, breakfast: 'any' as const, pins: [] as Pin[] };
/** The old per-weekday planned meals (Cfg.picks) as pins: one pin per meal and option, on the weekdays it was
 *  planned. */
export function picksToPins(cfg: Cfg): Pin[] {
  const by = new Map<string, Pin>(),
    starter = defaultCfg().picks;
  for (const w of WEEK_ORDER)
    for (const s of SLOTS) {
      const id = cfg.picks[w]?.[s];
      // Only what the person chose: a pick still as the starter plan set it is no choice (pinning every starter pick
      // would show the same three-day cycle for ever). Eating out is always kept.
      if (!id || (id !== 'out' && starter[w]?.[s] === id)) continue;
      // The starter plan's meat option (and a meat or fish library meal) never becomes a pin (r5b #3).
      if (!allowedPin(cfg, { slot: s, id })) continue;
      const k = `${s}:${id}`,
        p = by.get(k) ?? { slot: s, id, days: [], old: true as const };
      p.days.push(w);
      by.set(k, p);
    }
  return cleanPins([...by.values()].map((p) => ({ ...p, days: [...p.days].sort((a, b) => a - b) })));
}
/**
 * The meal preferences, as stored in the plan. With no new preferences stored yet, the old planned meals become pins
 * ("migrated": save them to keep it). With a newer stored version this app can't read, the defaults are used and
 * `readOnly` says not to save over it.
 */
export function loadIdeaPrefs(cfg: Cfg): { prefs: IdeaPrefs; migrated: boolean; readOnly: boolean } {
  // The diet is the plan's diet type now (Phase L6): ideas are offered from today, where it is the one in effect.
  const base = { ...cleanPrefs(cfg.settings.mealPrefs), diet: dietNow(cfg) },
    stored = cleanIdeas((cfg.settings.mealPrefs as MealPrefs & { ideas?: unknown }).ideas);
  if (stored && stored.v !== 1) return { prefs: { ...base, ...NEW_DEFAULTS }, migrated: false, readOnly: true };
  if (!stored) return { prefs: { ...base, ...NEW_DEFAULTS, pins: picksToPins(cfg) }, migrated: true, readOnly: false };
  const { v: _, ...rest } = stored as StoredIdeas;
  // Every pin is kept, even one that no longer fits the diet or allergens (Phase L6: the person decides; pinFlags()
  // says which, and they are never offered as ideas).
  return { prefs: { ...base, ...rest }, migrated: false, readOnly: false };
}
/** What a change to the meal preferences says when a newer version of the app saved them: they are kept as they are. */
export const IDEAS_READ_ONLY =
  'Your meal preferences were saved by a newer version of Slancio. Update the app to change them.';
/** Saves the meal preferences into the plan (settings.mealPrefs, with the new ones under `ideas`), with Undo.
 *  Preferences saved by a newer version of the app are never written over: nothing changes (I-int r1b #7). A new diet
 *  in them changes the plan's diet type from `t` (today; Phase L6, dated: past days keep theirs). Pins that no longer
 *  fit are kept (the person decides, pinFlags()); only junk is dropped. */
export function saveIdeaPrefs(cfg: Cfg, prefs: IdeaPrefs, t: string = today()): Done {
  if (loadIdeaPrefs(cfg).readOnly) return draft(cfg, () => undefined).done({});
  const { quickWeekdays, protein, breakfast, pins, ...answers } = prefs,
    ideas: StoredIdeas = { v: 1, quickWeekdays, protein, breakfast, pins: cleanPins(pins) },
    dr = draft(cfg, () => undefined, t),
    clean = cleanPrefs(answers);
  if (cfg.settings.diet !== clean.diet) dr.setting('diet', clean.diet);
  dr.setting('mealPrefs', { ...clean, ideas });
  return dr.done({});
}
/** Pins a favourite: that meal's idea on those weekdays. Any other pin for the same meal and weekdays gives way. Given
 *  the plan, a meal that can't be pinned (one the diet leaves out, Phase L6) leaves the pins as they were. */
export function pinFavourite(prefs: IdeaPrefs, pin: Pin, cfg?: Cfg): IdeaPrefs {
  if (cfg && !allowedPin(cfg, pin, ideaDiet(cfg, prefs))) return prefs;
  const days = new Set(pin.days),
    others = prefs.pins
      .map((p) => (p.slot === pin.slot ? { ...p, days: p.days.filter((d) => !days.has(d)) } : p))
      .filter((p) => p.days.length);
  return { ...prefs, pins: cleanPins([...others, pin]) };
}
/** Unpins a meal on a weekday. */
export function unpin(prefs: IdeaPrefs, slot: Slot, weekday: number): IdeaPrefs {
  return {
    ...prefs,
    pins: prefs.pins
      .map((p) => (p.slot === slot ? { ...p, days: p.days.filter((d) => d !== weekday) } : p))
      .filter((p) => p.days.length),
  };
}

/* ----- ideas ----- */
export interface Idea {
  id: string;
  n: string;
  kcal: number;
  p: number;
  /** Minutes to make, when known (the ideas library knows; the person's own options don't). */
  mins: number | null;
  taste: Taste | null;
  /** Where it came from: a pinned favourite, the person's own options, the ideas library, or a recipe added to the day
   *  (P5, 21 Dec: Add to a day). */
  from: 'pin' | 'own' | 'library' | 'recipe';
  /** A recipe added to the day: which, its size and portions (the figures above are for one portion of that size). */
  rec?: RecChoice;
  /** A recipe's carbs, fat and fibre for one portion, logged with it (null: not known). */
  mac?: { c: number | null; f: number | null; fi: number | null };
  out?: boolean;
  /** For a pinned favourite with a food the person avoids: says so. */
  note?: string;
  /** Phase L6: what it contains that a diet may leave out (never one the day's diet leaves out). */
  tags?: FoodTag[];
  /** Phase L6: calories not known (a protein-rich food from the research): show protein only. Logged with its
   *  protein and `nokcal`, so the day's calories say they are short (plan.ts foodTotals). */
  noKcal?: true;
  /** Phase L6: protein not known either: "Check the pack". Logged with no numbers. */
  label?: true;
}
const OUT_IDEA: Idea = { id: 'out', n: 'Eating out', kcal: 0, p: 0, mins: null, taste: null, from: 'pin', out: true };
/** Sweet or savoury, for the library's breakfasts. */
const TASTE: Record<string, Taste> = {
  'lib-yog-granola': 'sweet',
  'lib-pb-porridge': 'sweet',
  'lib-soya-oats': 'sweet',
  'lib-skyr-smoothie': 'sweet',
  'lib-eggs-toast': 'savoury',
  'lib-tofu-scramble': 'savoury',
  'lib-cottage-crisp': 'savoury',
  'lib-salmon-bagel': 'savoury',
};
const SWEET = /yog|porridge|oat|granola|fruit|berr|banana|pancake|smoothie|honey|jam|cereal|muesli|waffle/i,
  SAVOURY = /egg|bacon|sausage|cheese|bean|tofu|salmon|avocado|mushroom|ham|toastie|omelette/i;
/** A meal's taste: the library's tag, or a guess from its name for the person's own options. */
function tasteOf(id: string, n: string): Taste | null {
  if (TASTE[id]) return TASTE[id] ?? null;
  const sw = SWEET.test(n),
    sa = SAVOURY.test(n);
  return sw === sa ? null : sw ? 'sweet' : 'savoury';
}
/** The diet type decides (Phase L6, the owner's decision 9 Dec; before it, the built-in ideas were vegetarian whatever
 *  the answer). Every idea carries exclusion tags (shared/model/diet.ts): a library meal's from its ingredients, the
 *  person's own option's from the allergens ticked and its name (cautious: the starter's "Chicken or tofu salad wrap"
 *  counts as poultry). An idea is offered only if the diet leaves none of its tags out. */
const ownOption = (cfg: Cfg, slot: Slot, id: string) => (cfg.meals[slot] ?? []).find((o) => o.id === id);
/** Diets from the least to the most they leave out (each leaves out all the one before it does). */
const STRICTNESS: readonly Diet[] = ['any', 'pescatarian', 'vegetarian', 'vegan'];
/** The diet a day's ideas follow (L6 r1 #3: dated): the plan's diet type that day, so a past day's idea is never one
 *  that day's diet left out, nor today's change applied to it. Preferences that carry another diet than the plan's now
 *  (read before a change, or older answers) count only where they leave out more, so nothing either leaves out is ever
 *  offered. With no date, today's. */
export function ideaDiet(cfg: Cfg, prefs: Pick<MealPrefs, 'diet'>, d?: string): Diet {
  const now = dietNow(cfg),
    day = d ? dietOn(cfg, d) : now;
  if (prefs.diet === now) return day;
  return STRICTNESS.indexOf(prefs.diet) > STRICTNESS.indexOf(day) ? prefs.diet : day;
}
const withDiet = <T extends MealPrefs>(cfg: Cfg, prefs: T, d?: string): T => {
  const diet = ideaDiet(cfg, prefs, d);
  return diet === prefs.diet ? prefs : { ...prefs, diet };
};
/** The tags of a pinned or chosen meal: the library's, or the person's own option's; null when its meal has gone. */
function pinMeal(
  cfg: Cfg,
  pin: { slot: Slot; id: string },
): { n: string; tags: FoodTag[]; allergens: Allergen[] } | null {
  const lib = libMeal(pin.id);
  if (lib) return lib.slot === pin.slot ? { n: lib.n, tags: mealTags(lib), allergens: lib.allergens } : null;
  const own = ownOption(cfg, pin.slot, pin.id);
  if (!own) return null;
  const m = ownMeal(own, pin.slot);
  return { n: own.n, tags: m.tags ?? [], allergens: m.allergens };
}
/** Whether a meal may be pinned now: eating out, or a meal the diet (the plan's now unless given) doesn't leave out.
 *  A meal that has gone counts as allowed (nothing to check; it shows nothing). */
export function allowedPin(cfg: Cfg, pin: { slot: Slot; id: string }, diet: Diet = dietNow(cfg)): boolean {
  if (pin.id === 'out') return true;
  const m = pinMeal(cfg, pin);
  return !m || fitsDiet(diet, m.tags);
}
/** A pin that isn't offered as an idea: its meal doesn't fit the diet, has an allergen the person avoids, or has gone
 *  (Phase L6: kept and flagged, never deleted; the person decides). `why` is short: "Has fish", "Has milk"; with
 *  `kind: 'diet'` the UI names the diet (DIET_NAME[prefs.diet]). */
export interface PinFlag {
  pin: Pin;
  name: string;
  kind: 'diet' | 'allergen' | 'gone';
  why: string;
}
/** The pins that no longer fit, for Settings to flag beside each with Remove (unpin) and the diet named. */
export function pinFlags(cfg: Cfg, prefs: IdeaPrefs): PinFlag[] {
  const out: PinFlag[] = [],
    diet = ideaDiet(cfg, prefs);
  for (const pin of prefs.pins) {
    if (pin.id === 'out') continue;
    const m = pinMeal(cfg, pin);
    if (!m) {
      out.push({ pin, name: '', kind: 'gone', why: 'No longer in your meals' });
      continue;
    }
    const why = whyNot(diet, m.tags);
    if (why) {
      out.push({ pin, name: m.n, kind: 'diet', why });
      continue;
    }
    const a = m.allergens.find((x) => prefs.allergens.includes(x));
    if (a) out.push({ pin, name: m.n, kind: 'allergen', why: `Has ${ALLERGEN_NAME[a].toLowerCase()}` });
  }
  return out;
}
/** The starter plan's options, with the allergens their usual versions have (r5a #1), while still as it set them. */
const STARTER_ALLERGENS: Record<string, Allergen[]> = {
  b1: ['milk', 'gluten'],
  b2: ['eggs', 'gluten'],
  b3: ['gluten', 'milk', 'nuts'],
  l1: ['gluten', 'soya'],
  l2: ['milk'],
  l3: ['gluten'],
  d1: ['soya'],
  d2: ['gluten'],
  s1: ['milk'],
  s2: ['milk'],
};
/** The starter plan's meal options, built once: read for every own option on every idea (building the whole starter
 *  plan each time was the ideas' largest cost). Read only. */
let starterOpts: Cfg['meals'] | null = null;
const starterMeals = (): Cfg['meals'] => (starterOpts ??= defaultCfg().meals);
/** Plant milks and nut or seed butters: never milk. */
const PLANT = '(?:oat|soya?|almond|coconut|rice|cashew|hemp|pea|plant|hazelnut|macadamia)';
/**
 * Allergens a meal's name suggests, for the person's own meals with no allergens of their own ticked (r6 #3: the
 * fallback only). Cautious on purpose, so a likely match leaves a meal out rather than shows an allergen, but it
 * knows the common compounds (buttermilk, cheesecake, flatbread, eggy bread) and the names that only look like a match
 * (butternut, coconut, nutmeg, doughnut; peanut butter and oat milk are not milk).
 */
const ALLERGEN_WORDS: [Allergen, RegExp][] = [
  [
    'milk',
    new RegExp(
      [
        `\\b(?<!${PLANT}\\s)(milk|yog(h)?urts?|cream|creamy)\\b`,
        '\\b(milkshakes?|buttermilk|cheese\\w*|cheesy|ghee|halloumi|feta|mozzarella|parmesan|cheddar|paneer|ricotta|mascarpone|brie|camembert|burrata|gouda|stilton|quark|skyr|kefir|whey|custard|raita|tzatziki|labneh|ice cream|rice pudding|protein shakes?)\\b',
        '\\b(?<!(?:peanut|nut|almond|cashew|cocoa|apple|seed|sunflower)\\s)butter(ed|y)?\\b',
      ].join('|'),
      'i',
    ),
  ],
  [
    'eggs',
    /\b(eggs?|eggy|omelettes?|omelets?|frittatas?|mayo|mayonnaise|quiche|meringues?|shakshuka|carbonara|brioche)\b/i,
  ],
  [
    'gluten',
    /\b(bread\w*|flatbreads?|toast|toasties?|pasta|spaghetti|penne|fusilli|linguine|tagliatelle|lasagnes?|lasagnas?|macaroni|ravioli|gnocchi|(?<!rice\s)noodles?|wraps?|tortillas?|pittas?|pitas?|naans?|chapatis?|rotis?|bagels?|sandwich(es)?|paninis?|baguettes?|croissants?|brioche|crumpets?|muffins?|pancakes?|waffles?|crepes?|pizzas?|couscous|bulgur|freekeh|seitan|barley|rye|spelt|wheat|granola|porridge|oats?|cereal|flour|biscuits?|cakes?|cheesecakes?|cookies?|scones?|pastry|pastries|pies?|crumble|dumplings?|doughnuts?|donuts?|soy sauce)\b/i,
  ],
  [
    'nuts',
    /\b(nuts?|almonds?|cashews?|walnuts?|hazelnuts?|pecans?|pistachios?|macadamias?|praline|marzipan|frangipane|nutella|pesto)\b/i,
  ],
  ['peanuts', /\b(peanuts?|satay|groundnuts?)\b/i],
  ['soya', /\b(soy|soya|tofu|edamame|tempeh|miso)\b/i],
  ['fish', /\b(fish|salmon|tuna|cod|mackerel|sardines?|anchov(y|ies)|haddock|trout|kedgeree)\b/i],
  ['crustaceans', /\b(prawns?|shrimps?|crab|lobster|langoustines?)\b/i],
  ['molluscs', /\b(mussels?|squid|calamari|oysters?|clams?|scallops?)\b/i],
  ['sesame', /\b(sesame|tahini|hummus|houmous|halva)\b/i],
  ['mustard', /\b(mustard|dijon)\b/i],
  ['celery', /\b(celery|celeriac)\b/i],
  ['lupin', /\blupin\b/i],
  ['sulphites', /\b(wine|sulphites?)\b/i],
];
/** The allergens a meal's name suggests (the fallback for own meals with none ticked). */
export function nameAllergens(n: string): Allergen[] {
  const text = n.replace(/[-–]/g, ' ');
  return ALLERGEN_WORDS.filter(([, re]) => re.test(text)).map(([a]) => a);
}
/** The allergens ticked for a meal (known names only). An empty list means nothing was ticked (r7 #2). */
function tickedAllergens(o: object): Allergen[] {
  const raw = (o as { allergens?: unknown }).allergens;
  return Array.isArray(raw) ? ALLERGENS.filter((a) => raw.includes(a)) : [];
}
/** Whether the person confirmed a meal has none of the allergens (`none: true`): the only thing that turns off the
 *  name check (r7 #2), and only with nothing ticked (a meal can't have none and some). */
const confirmedNone = (o: object): boolean => (o as { none?: unknown }).none === true;
/** The person's own option as a meal the preference checks can read (r7 #2, safety first): the allergens ticked for
 *  it, together with the starter's tags and what its name suggests, unless the person confirmed it has none of them
 *  (`none: true`). Its diet is unknown (counted as vegan, so only the foods to avoid and allergens can rule it out). */
function ownMeal(o: { id: string; n: string; kcal: number; p: number }, slot: Slot): LibMeal {
  const ticked = tickedAllergens(o),
    starter = starterMeals()[slot].some((x) => x.id === o.id && x.n === o.n) ? STARTER_ALLERGENS[o.id] : [],
    allergens = new Set<Allergen>([
      ...ticked,
      ...(confirmedNone(o) && !ticked.length ? [] : [...(starter ?? []), ...nameAllergens(o.n)]),
    ]);
  return {
    id: o.id,
    slot,
    n: o.n,
    kcal: o.kcal,
    p: o.p,
    mins: 0,
    cost: 1,
    diet: 'vegan',
    allergens: [...allergens],
    ing: [],
    // Phase L6: what the allergens ticked and the name say it has, for the diet type.
    tags: ownTags({ n: o.n, allergens: ticked, none: confirmedNone(o), has: (o as { has?: string[] }).has }),
  };
}
/** The person's own option as an idea; it is checked against the diet (by its tags), the foods to avoid and the
 *  allergens ticked or its name shows (its budget and time aren't known), unless it is a library meal, which is
 *  checked in full. */
function ownIdea(o: { id: string; n: string; kcal: number; p: number }, prefs: MealPrefs, slot: Slot): Idea | null {
  const lib = libMeal(o.id);
  if (lib) return lib.slot === slot && fits(lib, prefs) ? libIdea(lib, 'own') : null;
  const known: MealPrefs = {
      diet: prefs.diet,
      budget: 'any',
      time: 'any',
      avoid: prefs.avoid,
      allergens: prefs.allergens,
    },
    m = ownMeal(o, slot);
  if (!fits(m, known)) return null;
  return {
    id: o.id,
    n: o.n,
    kcal: o.kcal,
    p: o.p,
    mins: null,
    taste: tasteOf(o.id, o.n),
    from: 'own',
    tags: m.tags ?? [],
  };
}
const libIdea = (m: LibMeal, from: Idea['from']): Idea => ({
  id: m.id,
  n: m.n,
  kcal: m.kcal,
  p: m.p,
  mins: m.mins,
  taste: tasteOf(m.id, m.n),
  from,
  tags: mealTags(m),
  ...(m.noKcal ? { noKcal: true as const } : {}),
  ...(m.label ? { label: true as const } : {}),
});
/** A small fixed number from text, to start each meal's list in a different place. */
function hash(t: string): number {
  let h = 7;
  for (const ch of t) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}
/** All the ideas for a meal that fit the preferences (on a weekday, quick ones if asked), in a fixed order. When the
 *  extra preferences leave nothing, they are let go one at a time: quick first, then protein, then sweet or savoury.
 *  The diet, budget, allergens and foods to avoid are never let go. */
export function ideaPool(cfg: Cfg, given: IdeaPrefs, slot: Slot, weekday: number, d?: string): Idea[] {
  const prefs = withDiet(cfg, given, d);
  const seen = new Set<string>(),
    all: Idea[] = [];
  for (const o of cfg.meals[slot] ?? []) {
    const i = ownIdea(o, prefs, slot);
    if (i && !seen.has(i.id)) {
      seen.add(i.id);
      all.push(i);
    }
  }
  for (const m of IDEA_LIBRARY)
    if (m.slot === slot && !seen.has(m.id) && fits(m, prefs)) {
      seen.add(m.id);
      all.push(libIdea(m, 'library'));
    }
  all.sort((a, b) => hash(`${slot}${a.id}`) - hash(`${slot}${b.id}`) || a.id.localeCompare(b.id));
  const quick = (l: Idea[]) =>
    prefs.quickWeekdays && WORKDAYS.includes(weekday) ? l.filter((i) => i.mins == null || i.mins <= QUICK_MINS) : l;
  const protein = (l: Idea[]) => {
    if (!prefs.protein || l.length < 2) return l;
    const ps = l.map((i) => i.p).sort((a, b) => a - b),
      median = ps[Math.floor((ps.length - 1) / 2)] ?? 0;
    return l.filter((i) => i.p >= median);
  };
  const taste = (l: Idea[]) =>
    slot === 'breakfast' && prefs.breakfast !== 'any'
      ? l.filter((i) => i.taste !== (prefs.breakfast === 'sweet' ? 'savoury' : 'sweet'))
      : l;
  for (const steps of [[taste, protein, quick], [taste, protein], [taste], []]) {
    const l = steps.reduce((acc, f) => f(acc), all);
    if (l.length) return l;
  }
  return [];
}
/** The first food to avoid that a meal has in it, if any. */
function avoidHit(m: LibMeal, avoid: string): string | null {
  for (const w of avoidWords(avoid))
    if (!fits(m, { diet: 'any', budget: 'any', time: 'any', avoid: w, allergens: [] })) return w;
  return null;
}
/**
 * The pinned favourite for a meal on a weekday, as an idea (null when none, or its meal has gone). A pin is the
 * person's own choice, so it shows whatever the budget and time say; but never one the diet type leaves out or with an
 * allergen they have (the meal's normal idea shows instead; Phase L6: the pin is kept and pinFlags() flags it), and one
 * with a food they avoid shows with a note ("Your favourite has rice in it").
 */
function pinned(cfg: Cfg, given: IdeaPrefs, slot: Slot, weekday: number, d?: string): Idea | null {
  const prefs = withDiet(cfg, given, d);
  const pin = prefs.pins.find((p) => p.slot === slot && p.days.includes(weekday));
  if (!pin) return null;
  if (pin.id === 'out') return OUT_IDEA;
  const own = (cfg.meals[slot] ?? []).find((o) => o.id === pin.id),
    lib = libMeal(pin.id),
    meal: LibMeal | null = lib ? lib : own ? ownMeal(own, slot) : null;
  if (!meal || (lib && lib.slot !== slot)) return null;
  if (!mealFits(prefs.diet, meal)) return null;
  if (meal.allergens.some((a) => prefs.allergens.includes(a))) return null;
  const hit = avoidHit(meal, prefs.avoid),
    idea: Idea = own
      ? {
          id: own.id,
          n: own.n,
          kcal: own.kcal,
          p: own.p,
          mins: lib?.mins ?? null,
          taste: tasteOf(own.id, own.n),
          from: 'pin',
          tags: mealTags(meal),
        }
      : libIdea(meal, 'pin');
  return hit ? { ...idea, note: pin.old ? `Has ${hit} in it` : `Your favourite has ${hit} in it` } : idea;
}
const dayNo = (d: string): number => diffD(d, '2026-01-05');
/** A date's first idea for a meal: its pin, or the next in the meal's list (the list steps one place a day). */
function firstIdea(cfg: Cfg, prefs: IdeaPrefs, d: string, slot: Slot): Idea | null {
  const pin = pinned(cfg, prefs, slot, dow(d), d);
  if (pin) return pin;
  const pool = ideaPool(cfg, prefs, slot, dow(d), d),
    n = pool.length;
  return n ? (pool[((dayNo(d) % n) + n) % n] ?? null) : null;
}
/**
 * The idea for a meal on a date, after `shuffles` taps of "Shuffle". The same date, meal, number and `seen` always give
 * the same idea. With no shuffles it is the pinned favourite if there is one; otherwise, and on every shuffle, it is
 * the next in the meal's list that wasn't the first idea on any of the last RECENT_DAYS days, and whose name isn't in
 * `seen` (what was logged or shown for the meal on those days: seenBefore() works it out). If that leaves nothing, it
 * is the next in the list. Null when nothing fits. It never logs anything.
 */
export function ideaFor(
  cfg: Cfg,
  prefs: IdeaPrefs,
  d: string,
  slot: Slot,
  shuffles = 0,
  seen: readonly string[] = [],
): Idea | null {
  const pin = pinned(cfg, prefs, slot, dow(d), d);
  const n = Math.max(0, Math.floor(Number.isFinite(shuffles) ? shuffles : 0));
  if (pin && n === 0) return pin;
  const pool = ideaPool(cfg, prefs, slot, dow(d), d);
  if (!pool.length) return pin;
  const recent = new Set(
      Array.from({ length: RECENT_DAYS }, (_, i) => firstIdea(cfg, prefs, addD(d, -1 - i), slot)?.id).filter(Boolean),
    ),
    names = new Set(seen.map((x) => x.trim().toLowerCase())),
    len = pool.length,
    start = ((dayNo(d) % len) + len) % len,
    order = Array.from({ length: len }, (_, i) => pool[(start + i) % len] as Idea).filter((i) => i.id !== pin?.id),
    fresh = order.filter((i) => !recent.has(i.id) && !names.has(i.n.toLowerCase())),
    list = fresh.length ? fresh : order.length ? order : pool;
  // With a pinned favourite, shuffling goes round the other ideas and then back to it, so it can always be found
  // again (I-int r1a #11). Without one, the ideas go round as they are.
  if (!pin) return list[n % list.length] ?? null;
  const k = n % (list.length + 1);
  return k === 0 ? pin : (list[k - 1] ?? null);
}

/* ----- the choices for the next seven days ----- */
/**
 * What was chosen for each meal from today to six days on, as kept on the phone (r5a #2): the idea shown (its id, so
 * it never changes by itself), the shuffles that led to it, "Eating out", and "eating in" on a date whose pinned
 * favourite is eating out (r5a #3). The RECENT_DAYS days before today are kept too, unchanged, for the repeats rule.
 */
export interface Choices {
  v: 4;
  days: Record<string, DayChoices>;
}
/** A recipe added to a meal (P5, 21 Dec, version 4): its code, the size (in hundredths: 100 is as written) and how many
 *  portions are cooked. Its page and figures are kept on the phone (recipestore.ts), so it works offline. */
export interface RecChoice {
  code: string;
  pct: number;
  portions: 1 | 2 | 4;
}
export interface DayChoices {
  id?: Partial<Record<Slot, string>>;
  n?: Partial<Record<Slot, number>>;
  out?: Slot[];
  in?: Slot[];
  rec?: Partial<Record<Slot, RecChoice>>;
}
/** What a recipe added to a meal shows as: its idea (figures for one portion of its size), with its diet and
 *  allergens so a recipe the diet or allergies now leave out is never shown. Null when the phone no longer has it. */
export type RecipeIdea = Idea & { diet: string; allergens: string[] };
let recipeIdeaOf: (rec: RecChoice) => RecipeIdea | null = () => null;
/** The app's store of added recipes (recipestore.ts) says what each one is. */
export function setRecipeIdeas(f: (rec: RecChoice) => RecipeIdea | null): void {
  recipeIdeaOf = f;
}
const isRec = (v: unknown): v is RecChoice => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const o = v as Record<string, unknown>;
  return (
    typeof o.code === 'string' &&
    o.code.length <= 16 &&
    cleanId(o.code) === o.code &&
    typeof o.pct === 'number' &&
    Number.isInteger(o.pct) &&
    o.pct >= 50 &&
    o.pct <= 200 &&
    (o.portions === 1 || o.portions === 2 || o.portions === 4)
  );
};
/** Days that can be chosen for: today to six days on. */
const inWindow = (d: string, today: string): boolean => d >= today && d <= addD(today, 6);
/** Days kept: the RECENT_DAYS before today as well. */
const kept = (d: string, today: string): boolean => d >= addD(today, -RECENT_DAYS) && d <= addD(today, 6);
const emptyDay = (x: DayChoices): boolean =>
  !Object.keys(x.id ?? {}).length &&
  !Object.keys(x.n ?? {}).length &&
  !x.out?.length &&
  !x.in?.length &&
  !Object.keys(x.rec ?? {}).length;
/**
 * Reads the saved choices, keeping the RECENT_DAYS days before today to six days on. Earlier versions (shuffle counts,
 * and eating out in the second) are read too: their counts lead to the same ideas once chooseIdeas stores them. Junk
 * gives none; a newer version gives null (don't save over it).
 */
export function loadChoices(raw: unknown, today: string): Choices | null {
  const out: Choices = { v: 4, days: {} };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const o = raw as { v?: unknown; d?: unknown; n?: unknown; days?: unknown };
  if (typeof o.v === 'number' && o.v > 4) return null;
  const counts = (v: unknown): Partial<Record<Slot, number>> => {
    const n: Partial<Record<Slot, number>> = {};
    if (v && typeof v === 'object')
      for (const s of SLOTS) {
        const x = (v as Record<string, unknown>)[s];
        if (typeof x === 'number' && Number.isInteger(x) && x > 0 && x < 1000) n[s] = x;
      }
    return n;
  };
  const ids = (v: unknown): Partial<Record<Slot, string>> => {
    const r: Partial<Record<Slot, string>> = {};
    if (v && typeof v === 'object')
      for (const s of SLOTS) {
        const x = cleanId((v as Record<string, unknown>)[s]);
        if (x) r[s] = x;
      }
    return r;
  };
  const slots = (v: unknown): Slot[] => (Array.isArray(v) ? SLOTS.filter((s) => (v as unknown[]).includes(s)) : []);
  if (o.v === 1) {
    if (typeof o.d === 'string' && cleanDate(o.d) && kept(o.d, today)) {
      const n = counts(o.n);
      if (Object.keys(n).length) out.days[o.d] = { n };
    }
    return out;
  }
  if ((o.v !== 2 && o.v !== 3 && o.v !== 4) || !o.days || typeof o.days !== 'object' || Array.isArray(o.days))
    return out;
  const recs = (v: unknown): Partial<Record<Slot, RecChoice>> => {
    const r: Partial<Record<Slot, RecChoice>> = {};
    if (o.v === 4 && v && typeof v === 'object')
      for (const s of SLOTS) {
        const x = (v as Record<string, unknown>)[s];
        if (isRec(x)) r[s] = { code: x.code, pct: x.pct, portions: x.portions };
      }
    return r;
  };
  for (const [d, v] of Object.entries(o.days as Record<string, unknown>)) {
    if (!cleanDate(d) || !kept(d, today) || !v || typeof v !== 'object') continue;
    const x = v as Record<string, unknown>,
      day: DayChoices = {};
    const n = counts(x.n),
      id = o.v !== 2 ? ids(x.id) : {},
      eat = slots(x.out),
      home = o.v !== 2 ? slots(x.in).filter((s) => !eat.includes(s)) : [],
      rec = recs(x.rec);
    if (Object.keys(id).length) day.id = id;
    if (Object.keys(rec).length) day.rec = rec;
    if (Object.keys(n).length) day.n = n;
    if (eat.length) day.out = eat;
    if (home.length) day.in = home;
    if (!emptyDay(day)) out.days[d] = day;
  }
  return out;
}
/** The choices with days too old to matter dropped. */
const fresh = (st: Choices, today: string): Choices => ({
  v: 4,
  days: Object.fromEntries(
    Object.entries(st.days)
      .filter(([d]) => kept(d, today))
      .map(([d, x]) => [d, structuredClone(x)]),
  ),
});
/** The shuffles for a meal on a date. */
export const shufflesFor = (st: Choices | null, d: string, slot: Slot): number => st?.days[d]?.n?.[slot] ?? 0;
/** Whether a meal on a date is set to "Eating out" (chosen for that date). */
export const eatingOut = (st: Choices | null, d: string, slot: Slot): boolean => !!st?.days[d]?.out?.includes(slot);
/** Whether a meal on a date is set to eating in, over a pinned "Eating out". */
export const eatingIn = (st: Choices | null, d: string, slot: Slot): boolean => !!st?.days[d]?.in?.includes(slot);
/** Whether a meal on a date is eating out: chosen for that date, or pinned and not turned off for it. */
function isOut(cfg: Cfg, prefs: IdeaPrefs, st: Choices | null, d: string, slot: Slot): boolean {
  if (eatingOut(st, d, slot)) return true;
  return pinned(cfg, prefs, slot, dow(d), d)?.out === true && !eatingIn(st, d, slot);
}
/** An idea by its id, as it is for a meal on a date now: the pin, or one of the meal's ideas. Null when it no longer
 *  fits (the preferences changed): then the date's idea is chosen again. */
function ideaById(cfg: Cfg, prefs: IdeaPrefs, slot: Slot, d: string, id: string): Idea | null {
  const pin = pinned(cfg, prefs, slot, dow(d), d);
  if (pin && !pin.out && pin.id === id) return pin;
  return ideaPool(cfg, prefs, slot, dow(d), d).find((i) => i.id === id) ?? null;
}
/** The shuffle count to start from: past a pinned "Eating out" when eating in. */
const baseShuffles = (cfg: Cfg, prefs: IdeaPrefs, st: Choices | null, d: string, slot: Slot): number => {
  const n = shufflesFor(st, d, slot);
  return pinned(cfg, prefs, slot, dow(d), d)?.out && eatingIn(st, d, slot) ? Math.max(1, n) : n;
};
/** Names logged for a meal, or chosen for it (stored), on the RECENT_DAYS days before a date: not suggested again
 *  (r4a #6, r5a #2). Only what is stored counts, so a shuffle or a log on one day never changes another day's idea. */
export function seenBefore(
  cfg: Cfg,
  prefs: IdeaPrefs,
  dayOf: DayOf,
  st: Choices | null,
  d: string,
  slot: Slot,
): string[] {
  const out: string[] = [];
  for (let i = 1; i <= RECENT_DAYS; i++) {
    const x = addD(d, -i),
      m = dayOf(x)?.meals?.[slot];
    if (m?.done) out.push(m.n);
    const id = st?.days[x]?.id?.[slot],
      chosen = id ? ideaById(cfg, prefs, slot, x, id) : null;
    if (chosen) out.push(chosen.n);
  }
  return out;
}
/**
 * Stores the idea for every meal from today to six days on that has none yet (or whose idea no longer fits), in date
 * order, avoiding what was logged or chosen on the days before: call it before showing meal rows, and save what it
 * returns. Meals already logged or eating out are left alone. Ideas already stored never change.
 */
export function chooseIdeas(cfg: Cfg, prefs: IdeaPrefs, dayOf: DayOf, st: Choices, today: string): Choices {
  const out = fresh(st, today);
  for (let d = today; d <= addD(today, 6); d = addD(d, 1))
    for (const slot of SLOTS) {
      // Meal suggestions switched off (Phase L6): nothing to choose.
      if (!suggestionsOn(cfg, d)) continue;
      if (dayOf(d)?.meals?.[slot]?.done || isOut(cfg, prefs, out, d, slot)) continue;
      const id = out.days[d]?.id?.[slot];
      if (id && ideaById(cfg, prefs, slot, d, id)) continue;
      const idea = ideaFor(
        cfg,
        prefs,
        d,
        slot,
        baseShuffles(cfg, prefs, out, d, slot),
        seenBefore(cfg, prefs, dayOf, out, d, slot),
      );
      if (!idea || idea.out) continue;
      const day = (out.days[d] ??= {});
      (day.id ??= {})[slot] = idea.id;
    }
  return out;
}
/** One more shuffle for a meal on a date (today to six days on; other dates are left as they are): the next idea that
 *  differs from the one shown, avoiding what was logged or chosen on the days before. Stores it. */
export function nextShuffle(
  cfg: Cfg,
  prefs: IdeaPrefs,
  dayOf: DayOf,
  st: Choices,
  today: string,
  d: string,
  slot: Slot,
): Choices {
  const out = fresh(st, today);
  if (!inWindow(d, today)) return out;
  const shown = mealRow(cfg, prefs, dayOf, d, slot, out).idea?.id,
    seen = seenBefore(cfg, prefs, dayOf, out, d, slot),
    size = ideaPool(cfg, prefs, slot, dow(d), d).length + 1;
  let n = Math.max(1, baseShuffles(cfg, prefs, out, d, slot) + 1),
    idea = ideaFor(cfg, prefs, d, slot, n, seen);
  for (let i = 0; i < size && idea && idea.id === shown; i++) idea = ideaFor(cfg, prefs, d, slot, ++n, seen);
  const day = (out.days[d] ??= {});
  (day.n ??= {})[slot] = Math.min(999, n);
  if (idea && !idea.out) (day.id ??= {})[slot] = idea.id;
  // A shuffle moves on from a recipe added to the meal too.
  if (day.rec?.[slot]) {
    delete day.rec[slot];
    if (!Object.keys(day.rec).length) delete day.rec;
  }
  return out;
}
/** "Eating out" for a meal on a date, on or off (today to six days on). Off on a date whose pinned favourite is eating
 *  out is "eating in" that day (r5a #3). */
export function setEatingOut(st: Choices, today: string, d: string, slot: Slot, on: boolean): Choices {
  const out = fresh(st, today);
  if (!inWindow(d, today)) return out;
  const day = out.days[d] ?? {},
    eat = (day.out ?? []).filter((x) => x !== slot),
    home = (day.in ?? []).filter((x) => x !== slot);
  (on ? eat : home).push(slot);
  if (eat.length) day.out = eat;
  else delete day.out;
  if (home.length) day.in = home;
  else delete day.in;
  if (emptyDay(day)) delete out.days[d];
  else out.days[d] = day;
  return out;
}
/** The choices with every stored idea and shuffle dropped (eating out and in kept): after the meal preferences are
 *  saved, so the next chooseIdeas picks under the new ones (a new pin shows from today). */
export function resetChoices(st: Choices, today: string): Choices {
  const out = fresh(st, today);
  for (const [d, x] of Object.entries(out.days)) {
    delete x.id;
    delete x.n;
    if (emptyDay(x)) delete out.days[d];
  }
  return out;
}

/* ----- recipes added to a day (P5, 21 Dec) ----- */
/** The recipe added to a meal on a date, as its idea: null when there is none, the phone no longer has it, or the
 *  day's diet or the allergies now leave it out (then the meal's usual idea shows). */
export function recipeIdea(cfg: Cfg, prefs: IdeaPrefs, st: Choices | null, d: string, slot: Slot): Idea | null {
  const rec = st?.days[d]?.rec?.[slot];
  if (!rec) return null;
  const r = recipeIdeaOf(rec);
  if (!r) return null;
  const { diet, allergens, ...idea } = r;
  const ok = dietAllows({ diet: diet as never, allergens }, ideaDiet(cfg, prefs, d), withDiet(cfg, prefs, d).allergens);
  return ok ? { ...idea, from: 'recipe', rec: { ...rec } } : null;
}
/** What adding a recipe to a meal on a date would replace, for the sheet to say first: a meal logged already (the log
 *  is kept, the recipe becomes the idea only), a pinned favourite (for that date only), another recipe, or eating out
 *  chosen for that date. Null when nothing. */
export type RecipeConflict =
  { k: 'logged'; n: string } | { k: 'pin'; n: string } | { k: 'recipe'; n: string } | { k: 'out' } | null;
export function recipeConflict(
  cfg: Cfg,
  prefs: IdeaPrefs,
  dayOf: DayOf,
  st: Choices | null,
  d: string,
  slot: Slot,
): RecipeConflict {
  const m = dayOf(d)?.meals?.[slot];
  if (m?.done) return { k: 'logged', n: m.n };
  const other = recipeIdea(cfg, prefs, st, d, slot);
  if (other) return { k: 'recipe', n: other.n };
  if (eatingOut(st, d, slot)) return { k: 'out' };
  const pin = pinned(cfg, prefs, slot, dow(d), d);
  if (pin && !(pin.out && eatingIn(st, d, slot))) return { k: 'pin', n: pin.n };
  return null;
}
/** Adds a recipe to a meal on a date (today to six days on; any other date is left as it was): it becomes that meal's
 *  idea, over a pinned favourite and eating out, for that date only. A meal logged already keeps its log. */
export function addRecipe(
  cfg: Cfg,
  prefs: IdeaPrefs,
  st: Choices,
  today: string,
  d: string,
  slot: Slot,
  rec: RecChoice,
): Choices {
  const out = fresh(st, today);
  if (!inWindow(d, today) || !isRec(rec)) return out;
  const day = (out.days[d] ??= {});
  if (day.out?.includes(slot)) {
    day.out = day.out.filter((x) => x !== slot);
    if (!day.out.length) delete day.out;
  }
  if (pinned(cfg, prefs, slot, dow(d), d)?.out && !day.in?.includes(slot)) day.in = [...(day.in ?? []), slot];
  (day.rec ??= {})[slot] = { code: rec.code, pct: rec.pct, portions: rec.portions };
  return out;
}
/** The recipe codes the choices still use (for the phone's store of recipes to keep). */
export function recipeCodes(st: Choices | null): Set<string> {
  const out = new Set<string>();
  for (const x of Object.values(st?.days ?? {})) for (const r of Object.values(x.rec ?? {})) if (r) out.add(r.code);
  return out;
}

/* ----- what a meal row shows ----- */
/** A meal on a day: what was logged (a ticked meal from before counts, as do typed ones); else, with meal suggestions
 *  switched off that day (Phase L6), nothing (`quiet`: show only "not logged", no idea and no "nothing fits"); else
 *  "Eating out" (chosen for that date, or pinned and not turned off); else the idea stored for it; else the date's own
 *  first idea, which depends on nothing else that was logged or chosen. */
export function mealRow(
  cfg: Cfg,
  prefs: IdeaPrefs,
  dayOf: DayOf,
  d: string,
  slot: Slot,
  st: Choices | null = null,
): { logged: MealLog; idea: null } | { logged: null; idea: Idea | null; quiet?: true } {
  const m = dayOf(d)?.meals?.[slot];
  if (m?.done) return { logged: { ...m }, idea: null };
  if (!suggestionsOn(cfg, d)) return { logged: null, idea: null, quiet: true };
  if (isOut(cfg, prefs, st, d, slot)) return { logged: null, idea: OUT_IDEA };
  const recipe = recipeIdea(cfg, prefs, st, d, slot);
  if (recipe) return { logged: null, idea: recipe };
  const id = st?.days[d]?.id?.[slot],
    chosen = id ? ideaById(cfg, prefs, slot, d, id) : null;
  if (chosen) return { logged: null, idea: chosen };
  return { logged: null, idea: ideaFor(cfg, prefs, d, slot, baseShuffles(cfg, prefs, st, d, slot)) };
}
/** The weekly grid of ideas: seven days from the week's Monday by four meals, each what mealRow shows. */
export function ideaWeek(
  cfg: Cfg,
  prefs: IdeaPrefs,
  ws: string,
  dayOf: DayOf,
  st: Choices | null = null,
): {
  shown: boolean;
  slots: readonly Slot[];
  rows: { date: string; name: string; cells: Record<Slot, ReturnType<typeof mealRow>> }[];
} {
  const rows = Array.from({ length: 7 }, (_, i) => {
    const date = addD(ws, i);
    return {
      date,
      name: dayFull(dow(date)),
      cells: Object.fromEntries(SLOTS.map((s) => [s, mealRow(cfg, prefs, dayOf, date, s, st)])) as Record<
        Slot,
        ReturnType<typeof mealRow>
      >,
    };
  });
  // Phase L6: no week of ideas while meal suggestions are off.
  return { shown: cfg.settings.track.food !== 'off' && suggestionsOn(cfg, ws), slots: SLOTS, rows };
}
/**
 * The ideas still to have from `from` (today) to `to` (the end of the week), each as its meal row shows it (ideaFor,
 * after that date's shuffles): what the shopping list should be made from (r4a #4). shopping.ts reads the old planned
 * meals (Day.pick, Cfg.picks) today; at integration its planned() is replaced by this. Days off, meals already logged
 * and eating out are left out, as the list leaves them out now. A library meal has its ingredients; the person's own
 * options go in the list's "own" part.
 */
export function shoppingIdeas(
  cfg: Cfg,
  prefs: IdeaPrefs,
  from: string,
  to: string,
  dayOf: DayOf,
  st: Choices | null = null,
): { d: string; slot: Slot; idea: Idea; lib: boolean }[] {
  const out: { d: string; slot: Slot; idea: Idea; lib: boolean }[] = [];
  for (let d = from; d <= to; d = addD(d, 1)) {
    if (dayOf(d)?.off) continue;
    for (const s of SLOTS) {
      const r = mealRow(cfg, prefs, dayOf, d, s, st);
      if (r.idea && !r.idea.out) out.push({ d, slot: s, idea: r.idea, lib: !!libMeal(r.idea.id) });
    }
  }
  return out;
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
  /** What it was. Needed for a meal; with no meal it may be blank if a number is given. */
  n: string;
  p?: number | null;
  kcal?: number | null;
  c?: number | null;
  f?: number | null;
  fi?: number | null;
  /** The meal it was. Left out, it is food added with no meal (Day.food), ticking none. */
  slot?: DaySlot;
  /** With a meal: also keep it as one of that meal's options in the plan. */
  keep?: boolean;
  /** With `keep`: the allergens ticked for it, stored with the option (added to what its name suggests). */
  allergens?: Allergen[];
  /** With `keep`: the person confirmed it has none of the allergens, so its name isn't checked. */
  none?: boolean;
  /** With `keep`: what the person ticked it has ("Has meat" and so on, Phase L6), stored with the option. */
  has?: FoodTag[];
}
/** Phase L6: logging with a meal records when it was ticked: pass mealtimes.ts tickTime(d) as `at` (today's clock
 *  time; nothing for another day, which then sits at its part of the day). */
export interface AteOpts {
  newId?: () => string;
  at?: string;
  /** How food was tracked on that day (dated.ts trackingOn): a day gone by is logged as it was tracked then, as its
   *  screens draw it (batch E review). Left out: as it is now. */
  food?: FoodTrack;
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
 * else" (changes/meals.ts saveAte): the meal counts as had, with what was typed; anything already logged for that meal
 * is replaced and returned as `replaced`, so the UI can say so. With no meal it is Eat's "Add food" (addFood): food
 * added with no meal. Tracking macros, a day with its totals entered refuses with 'mfp-mode' (the totals are what
 * count), so the UI should open the totals sheet instead. Use suggestSlot() for the meal to offer first.
 */
export function logAte(
  cfg: Cfg,
  dayOf: DayOf,
  d: string,
  o: AteInput,
  opts: AteOpts = {},
):
  | (Done & { where: 'slot' | 'other'; slot: DaySlot | null; replaced: MealLog | null; kept: boolean })
  | Refused<AteRefusal> {
  if (!cleanDate(d)) return refused('bad-date', 'Pick a day');
  const food = opts.food ?? cfg.settings.track.food;
  if (food === 'off') return refused('food-off', 'Food tracking is off');
  // Just show my targets (batch E): nothing is logged.
  if (food === 'aims') return refused('food-off', 'Nothing is logged with Just show my targets');
  // Track macros (18 Dec): meal by meal is allowed; a day with its totals entered counts those, so it asks for them.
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
    if (!n) return refused('no-name', 'Say what you had');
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
    let kept = false;
    if (o.keep && (cfg.meals[kindOf(o.slot)] ?? []).length < MAX_OPTIONS) {
      const list = dr.meals(kindOf(o.slot)),
        taken = new Set(list.map((x) => x.id)),
        newId = opts.newId ?? uid;
      let id = newId();
      while (taken.has(id)) id = newId();
      const ticked = o.allergens ? ALLERGENS.filter((x) => o.allergens?.includes(x)) : undefined;
      list.push({
        id,
        n,
        kcal: kcal ?? 0,
        p: p ?? 0,
        ...(ticked?.length ? { allergens: ticked } : {}),
        ...(o.none === true && !ticked?.length ? { none: true } : {}),
        ...(o.has ? { has: cleanHas(o.has) ?? [] } : {}),
      });
      kept = true;
    }
    return dr.done({ where: 'slot' as const, slot: o.slot, replaced: had?.done ? { ...had } : null, kept });
  }
  if (!n && kcal == null && p == null) return refused('empty', 'Enter a name or the protein');
  if ((dayOf(d)?.food ?? []).length >= MAX_FOOD) return refused('day-full', 'That day is full');
  (dr.day(d).food ??= []).push({ n: n || 'Other food', kcal: kcal ?? 0, p: p ?? 0 });
  return dr.done({ where: 'other' as const, slot: null, replaced: null, kept: false });
}

/** The meal to offer first when logging: the latest one whose time (as on Today's timeline) has come and that hasn't
 *  been had, else the first not had. Null when every meal is had, or meals aren't how food is tracked. */
export function suggestSlot(
  cfg: Cfg,
  day: Day | undefined,
  hhmm: string,
  slots: readonly DaySlot[] = slotsFor(eatsOf(cfg.settings.eats)),
): DaySlot | null {
  if (cfg.settings.track.food !== 'meals') return null;
  const open = [...slots]
    .sort((a, b) => SLOT_TIME[a].localeCompare(SLOT_TIME[b]))
    .filter((s) => !day?.meals?.[s]?.done);
  return open.filter((s) => SLOT_TIME[s] <= hhmm).at(-1) ?? open[0] ?? null;
}

/** "I had the idea": logs it exactly as typing its name, calories and protein for that meal would. A protein-rich food
 *  whose protein isn't known ("Check the pack") logs no numbers (Phase L6); one whose calories aren't known logs its
 *  protein and is marked `nokcal`. */
export function logIdea(
  cfg: Cfg,
  dayOf: DayOf,
  d: string,
  slot: DaySlot,
  idea: Idea,
  opts: AteOpts = {},
): ReturnType<typeof logAte> {
  if (idea.label) return logAte(cfg, dayOf, d, { n: idea.n, slot }, opts);
  if (!idea.out) {
    const mac = idea.mac
      ? {
          ...(idea.mac.c !== null ? { c: idea.mac.c } : {}),
          ...(idea.mac.f !== null ? { f: idea.mac.f } : {}),
          ...(idea.mac.fi !== null ? { fi: idea.mac.fi } : {}),
        }
      : {};
    const r = logAte(cfg, dayOf, d, { n: idea.n, kcal: idea.kcal, p: idea.p, slot, ...mac }, opts),
      m = r.ok ? r.days[d]?.meals?.[slot] : undefined;
    // Its calories aren't known (L6 r1 #4): marked, so the day's calories say they are short, never silently 0.
    if (m && idea.noKcal) m.nokcal = true;
    return r;
  }
  // Eating out: what it held isn't known, so it is logged as eating out with no numbers (an estimate, `nomac`), never
  // as 0 kcal and 0 g of protein.
  const r = logAte(cfg, dayOf, d, { n: 'Eating out', slot }, opts);
  const m = r.ok ? r.days[d]?.meals?.[slot] : undefined;
  if (m) {
    m.id = 'out';
    m.out = true;
    delete m.own;
  }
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
