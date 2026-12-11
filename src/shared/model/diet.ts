// Phase L6: diet types and the exclusion tags every meal idea, pinned meal, ready-made week and shopping list item
// carries (research brief §4.1, notes/research/phaseL-research.md). A food is offered only if none of its tags is one
// the diet leaves out. The diet is a dated setting (settings.diet, history.ts DATED_SETTINGS): a change applies from
// today and past days keep the diet they had. Plans from before diet types were Vegetarian, as the built-in ideas were
// (the owner's decision, 9 Dec), or Vegan where the person had answered Vegan.
//
// Kept apart from the meal ideas so validate.ts (shared with the Worker) can check the setting without the meals.
import type { Allergen, Diet } from './prefs.ts';
import type { LibMeal } from './meals.ts';
import type { Slot } from './types.ts';

export type { Diet } from './prefs.ts';

/** The diet types, in the order they are offered. */
export const DIETS: readonly Diet[] = ['vegetarian', 'vegan', 'pescatarian', 'any'];
export const DIET_NAME: Record<Diet, string> = {
  vegetarian: 'Vegetarian',
  vegan: 'Vegan',
  pescatarian: 'Pescatarian',
  any: 'Anything',
};
/** The diet of a plan from before diet types: what the built-in ideas were. */
export const EXISTING_DIET: Diet = 'vegetarian';
/** A diet from anywhere, or null when it isn't one. */
export const cleanDiet = (v: unknown): Diet | null =>
  typeof v === 'string' && (DIETS as readonly string[]).includes(v) ? (v as Diet) : null;
/** The diet of a stored plan that has none yet: Vegan where the person had answered Vegan (the ideas were vegan for
 *  them already), else Vegetarian. Either way exactly what the ideas were before. */
export const legacyDiet = (answer: unknown): Diet => (answer === 'vegan' ? 'vegan' : EXISTING_DIET);

/** What a food may contain that some diet leaves out. Gelatine counts as meat-derived (a convention, §4.1). */
export const FOOD_TAGS = ['meat', 'poultry', 'fish', 'shellfish', 'egg', 'dairy', 'honey', 'gelatine'] as const;
export type FoodTag = (typeof FOOD_TAGS)[number];
export const TAG_NAME: Record<FoodTag, string> = {
  meat: 'meat',
  poultry: 'poultry',
  fish: 'fish',
  shellfish: 'shellfish',
  egg: 'egg',
  dairy: 'dairy',
  honey: 'honey',
  gelatine: 'gelatine',
};
/** What each diet leaves out (§4.1). */
export const EXCLUDES: Record<Diet, readonly FoodTag[]> = {
  any: [],
  pescatarian: ['meat', 'poultry', 'gelatine'],
  vegetarian: ['meat', 'poultry', 'fish', 'shellfish', 'gelatine'],
  vegan: FOOD_TAGS,
};
/** The tags of a food that its diet leaves out (none: it fits). */
export const excludedTags = (diet: Diet, tags: readonly FoodTag[]): FoodTag[] =>
  FOOD_TAGS.filter((t) => tags.includes(t) && EXCLUDES[diet].includes(t));
/** Whether a food with these tags fits the diet. */
export const fitsDiet = (diet: Diet, tags: readonly FoodTag[]): boolean => !excludedTags(diet, tags).length;
/** Why a food doesn't fit the diet, shortly ("Has fish"), or null when it does. */
export function whyNot(diet: Diet, tags: readonly FoodTag[]): string | null {
  const t = excludedTags(diet, tags)[0];
  return t ? `Has ${TAG_NAME[t]}` : null;
}
const tagSet = (...lists: readonly (readonly FoodTag[])[]): FoodTag[] =>
  FOOD_TAGS.filter((t) => lists.some((l) => l.includes(t)));

/**
 * Every ingredient of the built-in ideas, with what it may contain. Cautious: granola often has honey, mayonnaise has
 * egg, whey is from milk. Plain bread, wraps, pasta and noodles carry nothing (the library names vegan bread where a
 * vegan meal needs it, and its cheese is vegetarian cheese). A test checks every ingredient is here.
 */
export const ING_TAGS: Readonly<Record<string, readonly FoodTag[]>> = {
  '0% fat Greek yoghurt': ['dairy'],
  'Low-fat Greek-style yoghurt': ['dairy'],
  Almonds: [],
  Apples: [],
  Bagels: [],
  'Baked beans': [],
  'Baking potatoes': [],
  Bananas: [],
  'Black beans (tins)': [],
  Broccoli: [],
  Butter: ['dairy'],
  Carrots: [],
  'Celery (sticks)': [],
  'Cherry tomatoes': [],
  'Chia seeds': [],
  'Chicken breast': ['poultry'],
  'Chickpeas (tins)': [],
  'Chopped tomatoes (tins)': [],
  'Cooked chicken breast': ['poultry'],
  'Cottage cheese': ['dairy'],
  'Curry powder': [],
  'Egg-free noodles': [],
  Eggs: ['egg'],
  Falafel: [],
  'Firm tofu': [],
  'Frozen berries': [],
  'Frozen edamame': [],
  'Frozen mixed vegetables': [],
  'Garlic (cloves)': [],
  Granola: ['honey'],
  'Green lentils (tins)': [],
  Honey: ['honey'],
  Hummus: [],
  'Kidney beans (tins)': [],
  'King prawns': ['shellfish'],
  'Lean beef mince (5% fat)': ['meat'],
  'Light coconut milk': [],
  'Light cream cheese': ['dairy'],
  'Light mayonnaise': ['egg'],
  'Mixed beans (tins)': [],
  'New potatoes': [],
  Oatcakes: [],
  'Olive oil': [],
  Onions: [],
  Passata: [],
  Pasta: [],
  'Pea protein powder': [],
  'Peanut butter': [],
  Peppers: [],
  'Porridge oats': [],
  Potatoes: [],
  'Red lentils': [],
  Rice: [],
  Rocket: [],
  'Rye crispbread': [],
  'Salad leaves': [],
  'Salmon fillets': ['fish'],
  Salsa: [],
  'Semi-skimmed milk': ['dairy'],
  'Sesame oil': [],
  'Skinless chicken thighs': ['poultry'],
  Skyr: ['dairy'],
  'Smoked salmon': ['fish'],
  'Soy sauce': [],
  'Soya milk': [],
  Spinach: [],
  'Stir-fry vegetables': [],
  Sweetcorn: [],
  'Tuna (tins)': ['fish'],
  'Turkey mince': ['poultry'],
  'Vegan wholemeal bread (slices)': [],
  'Vegan wholemeal rolls': [],
  'Vegetarian Italian hard cheese': ['dairy'],
  'Vegetarian cheddar': ['dairy'],
  'Whey protein powder': ['dairy'],
  'Wholemeal bread (slices)': [],
  'Wholemeal wraps': [],
};
/** An ingredient's tags: from the list above, or, for one not in it, what its name suggests (cautious). */
export const ingTags = (name: string): FoodTag[] => [...(ING_TAGS[name] ?? nameTags(name))];
/** Whether a meal fits a diet: as fitsDiet(diet, mealTags(m)), but quick for library meals (their tags are worked
 *  out once). Ideas check every meal many times over. */
export function mealFits(diet: Diet, m: Pick<LibMeal, 'ing'> & { tags?: readonly FoodTag[] }): boolean {
  const ex = EXCLUDES[diet];
  if (!ex.length) return true;
  const tags = m.tags ?? BY_MEAL.get(m) ?? mealTags(m);
  for (const t of tags) if (ex.includes(t)) return false;
  return true;
}
/** A meal's tags: its own when it has them (the person's meals), else all its ingredients' tags. */
export function mealTags(m: Pick<LibMeal, 'ing'> & { tags?: readonly FoodTag[] }): FoodTag[] {
  if (m.tags) return tagSet(m.tags);
  const known = BY_MEAL.get(m);
  if (known) return [...known];
  const out = tagSet(...m.ing.map((i) => ingTags(i[0])));
  BY_MEAL.set(m, out);
  return [...out];
}
/** Library meals' tags, worked out once each (the library never changes). */
const BY_MEAL = new WeakMap<object, FoodTag[]>();

/* ----- the person's own meals: tags from what was ticked and what the name suggests ----- */
/** Plant drinks, yoghurts and spreads: never dairy. */
const PLANT = '(?:oat|soya?|almond|coconut|rice|cashew|hemp|pea|plant|hazelnut|macadamia|vegan)';
/** One kind of word a name may have: what it tags, its words, and whether it is a dish (a "burger", a "bolognese")
 *  rather than an animal food itself (beef, chicken): a plant food before a dish ("bean burger", "lentil bolognese")
 *  makes it the plant kind; before an animal food ("black bean beef") it doesn't. */
type Word = [tag: FoodTag, re: RegExp, dish: boolean];
const w = (tag: FoodTag, words: string, dish = false): Word => [tag, new RegExp(`\\b(${words})\\b`, 'gi'), dish];
// Names are read lower case, with accents taken off ("crème fraîche" is read as "creme fraiche", "pâté" as "pate").
const WORDS: Word[] = [
  w(
    'meat',
    "beef|pork|lamb|mutton|veal|venison|rabbit|ham|bacon|gammon|chorizo|salami|pepperoni|prosciutto|pancetta|pastrami|brisket|(?<!(?:fish|tuna|salmon|cauliflower|celeriac|cabbage|mushroom)\\s)steaks?|meat|liver|black pudding|haggis|oxtail|suet|ribs|pate|hot ?dogs?|frankfurters?|bratwurst|doner|kofta|keema|carbonara|chilli con carne|cottage pie|shepherd'?s pie|spag bol|hamburgers?|cheeseburgers?|beefburgers?|meatloaf|cheesesteaks?|bangers|full english|lardons|bone broth|goat(?!'?s?\\s+(?:cheese|milk|curd|yoghurt))|toad in the hole|scotch eggs?",
  ),
  // Gravy and pasties are meat unless onion (onion gravy, cheese and onion pasty); "onion" isn't a plant food for every
  // dish ("onion burger" is beef).
  w(
    'meat',
    'sausages?|mince|burgers?|meatballs?|kebabs?|bolognese|lasagnes?|ragu|(?<!onion\\s)(?:gravy|pasty|pasties)',
    true,
  ),
  w('poultry', 'chicken|turkey|duck|goose|pheasant|partridge|grouse'),
  w('poultry', 'paella|wings|nuggets', true),
  w(
    'fish',
    '[a-z]*fish(es)?|fishcakes?|salmon|tuna|cod|haddock|mackerel|sardines?|anchov(y|ies)|trout|pollock|hake|plaice|halibut|herring|kippers?|sea ?bass|bream|tilapia|whitebait|eel|caviar|roe|surimi|kedgeree|sushi|sashimi|caesar|worcestershire|pad thai|fish sauce|taramasalata|dashi',
  ),
  w(
    'shellfish',
    'shellfish|prawns?|shrimps?|scampi|crab|lobster|langoustines?|crayfish|mussels?|squid|calamari|octopus|oysters?|clams?|cockles?|whelks?|scallops?|seafood|escargots?',
  ),
  w('shellfish', 'paella', true),
  w(
    'egg',
    'eggs?|eggy|omelettes?|omelets?|frittatas?|mayo|mayonnaise|aioli|hollandaise|quiche|meringues?|shakshuka|carbonara|brioche|quorn|pad thai|custard|pancakes?|waffles?|crepes?|(?<!(?:rice|oat|corn|fish|potato)\\s)cakes?|brownies?|muffins?|caesar|full english|toad in the hole|tiramisu|sponge|yorkshire puddings?',
  ),
  [
    'dairy',
    new RegExp(
      [
        `\\b(?<!${PLANT}\\s)(milk|yoghurts?|cream|creamy|creme|cheese\\w*|cheesy|lattes?|cappuccinos?|flat whites?|lassi)\\b`,
        `\\b(?<!(?:${PLANT}|peanut|nut|cashew|cocoa|apple|seed|sunflower)\\s)butter(ed|y)?\\b(?!\\s+beans?\\b)`,
        '\\b(milkshakes?|buttermilk|ghee|halloumi|feta|mozzarella|parmesan|cheddar|paneer|ricotta|mascarpone|brie|camembert|burrata|gouda|stilton|quark|skyr|kefir|whey|custard|raita|tzatziki|labneh|ice cream|rice pudding|protein shakes?|fraiche|pizzas?|pesto|risotto|naan|korma|tikka masala|alfredo|carbonara|pancakes?|waffles?|crepes?|(?<!(?:rice|oat|corn|fish|potato)\\s)cakes?|brownies?|muffins?|scones?|croissants?|chocolate|caesar|tiramisu|fudge|toffee|shortbread|sponge|yorkshire puddings?|nutella|gelato|caramel)\\b',
      ].join('|'),
      'gi',
    ),
    false,
  ],
  w('honey', 'honey'),
  w('gelatine', 'gelatine?|jelly|jellies|marshmallows?|gummy|gummies|haribo|panna cotta'),
];
/** Words that make the next food word the plant kind, whatever it is: "veggie sausage", "tofu chicken", "vegan cheese",
 *  "Quorn mince", "dairy-free yoghurt" (read as "dairyless"), "no meat" (read as "meatless"). */
const SUBSTITUTE: Record<FoodTag, RegExp> = {
  meat: /^(veggie|vegan|vegetarian|meatless|plantbased|quorn|mycoprotein|seitan|tempeh|tofu|jackfruit)$/,
  poultry: /^(veggie|vegan|vegetarian|meatless|plantbased|quorn|mycoprotein|seitan|tempeh|tofu|jackfruit)$/,
  fish: /^(veggie|vegan|vegetarian|meatless|plantbased|tofu|jackfruit)$/,
  shellfish: /^(veggie|vegan|vegetarian|meatless|plantbased|tofu)$/,
  egg: /^(vegan|eggless|plantbased)$/,
  dairy: /^(vegan|dairyless|plantbased)$/,
  honey: /^(vegan|plantbased)$/,
  gelatine: /^(vegan|vegetarian|veggie|plantbased)$/,
};
/** Plant foods that make a dish word after them the plant kind ("bean burger", "lentil bolognese", "Quorn mince
 *  chilli" through "mince"), but never an animal food ("black bean beef", "mushroom chicken"). */
const PLANT_FOOD =
  /^(lentils?|beans?|mushrooms?|vegetables?|veg|halloumi|falafel|chickpeas?|nut|spinach|squash|aubergine|mince|sweet ?potato|cauliflower)$/;
/** Cooking words that may stand between a substitute and its food ("tofu crispy duck", "veggie style bacon"). */
const COOKING = /^(pulled|shredded|smoked|fried|crispy|battered|breaded|style|grilled|roast|roasted|baked|bbq|sliced)$/;
const GLOBAL: Word[] = WORDS.map(([t, re, d]) => [t, new RegExp(re.source, 'gi'), d]);
/** Names already read (a meal's name is read on every idea it could be): at most this many kept. */
const NAMES = new Map<string, FoodTag[]>(),
  MAX_NAMES = 500;
/** What a meal's name suggests it has: cautious on purpose, so a likely match leaves a meal out rather than offers it
 *  to a diet that doesn't eat it. A substitute word right before a food word (or with one cooking word between) makes
 *  it the plant kind; a plant food right before does that for a dish word only; nothing does across a separator
 *  (", / & + ; : . ! ? |", "and", "or", "with"): "Tofu, chicken and rice" and "Vegan mayo chicken" are chicken.
 *  "-free" words don't count. A name can't say everything: the person's own ticks ("Has meat", ownTags) come first. */
export function nameTags(n: string): FoodTag[] {
  const known = NAMES.get(n);
  if (known) return [...known];
  const out = readName(n);
  if (NAMES.size >= MAX_NAMES) NAMES.clear();
  NAMES.set(n, out);
  return [...out];
}
function readName(n: string): FoodTag[] {
  const text = n
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/yogurt/g, 'yoghurt')
    .replace(/[-–]/g, ' ')
    .replace(/\bplant based\b/g, 'plantbased')
    .replace(/\b(meat|fish) free\b|\bno (meat|fish)\b|\bwithout (meat|fish)\b/g, 'meatless')
    .replace(/\bdairy free\b|\bno dairy\b/g, 'dairyless')
    .replace(/\beggs? free\b|\bno eggs?\b/g, 'eggless')
    .replace(/\b[a-z]+ free\b/g, ' ');
  return FOOD_TAGS.filter((t) =>
    GLOBAL.some(([tag, re, dish]) => {
      if (tag !== t) return false;
      re.lastIndex = 0;
      for (const m of text.matchAll(re)) {
        // The word right before, or the one before that with a cooking word between ("jackfruit pulled pork"), back to
        // a separator (, / & + ; : . ! ? | and or with). A plant food counts only right before a dish.
        const seg =
            text
              .slice(0, m.index)
              .split(/[,/&+;:.!?|()]|\b(?:and|or|with|plus)\b/)
              .pop() ?? '',
          words = seg.split(/[^a-z]+/).filter(Boolean),
          prev = words.at(-1) ?? '',
          sub = SUBSTITUTE[t].test(prev) || (COOKING.test(prev) && SUBSTITUTE[t].test(words.at(-2) ?? ''));
        if (sub || (dish && PLANT_FOOD.test(prev))) continue;
        return true;
      }
      return false;
    }),
  );
}
/** The tags an allergen ticked for a meal brings. */
const ALLERGEN_TAGS: Partial<Record<Allergen, FoodTag>> = {
  milk: 'dairy',
  eggs: 'egg',
  fish: 'fish',
  crustaceans: 'shellfish',
  molluscs: 'shellfish',
};
/** The tags the person can tick for their own meal ("Has meat", "Has fish", "Has dairy", "Has egg"; the UI may offer
 *  all eight). */
export const cleanHas = (v: unknown): FoodTag[] | undefined =>
  Array.isArray(v) ? FOOD_TAGS.filter((t) => (v as unknown[]).includes(t)) : undefined;
/**
 * The tags of one of the person's own meal options. When the person ticked what it has (`has`, even none of them),
 * that is the answer: with the allergens ticked, and the name isn't read. Otherwise the allergens ticked (milk is
 * dairy, eggs egg, fish fish, crustaceans and molluscs shellfish) with what its name suggests. A meal the person
 * confirmed has none of the allergens (`none`, with nothing ticked) takes no dairy or egg from its name; fish,
 * shellfish and meat in the name still count ("Tuna salad" stays fish).
 */
export function ownTags(o: {
  n: string;
  allergens?: readonly string[];
  none?: boolean;
  has?: readonly string[];
}): FoodTag[] {
  const ticked = (o.allergens ?? []).map((a) => ALLERGEN_TAGS[a as Allergen]).filter((t): t is FoodTag => !!t),
    has = cleanHas(o.has);
  if (has) return tagSet(ticked, has);
  const confirmed = o.none === true && !ticked.length,
    named = nameTags(o.n).filter((t) => !confirmed || (t !== 'dairy' && t !== 'egg'));
  return tagSet(ticked, named);
}

/* ----- meal times: reminders and rough windows (settings.mealTimes) ----- */
/** Optional meal reminders (each meal's own time, none by default) and the rough times of meals that used to be
 *  blocks in the person's weekly plan (moved over by migrateMealBlocks, for the Planner's hidden windows). Stored in
 *  settings.mealTimes; not dated (nothing past is judged by them). */
export interface MealTimes {
  v: 1;
  remind: Partial<Record<Slot, string>>;
  rough: Partial<Record<Slot, string>>;
}
const SLOT_KEYS: readonly Slot[] = ['breakfast', 'lunch', 'dinner', 'snack'];
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
/** The most a newer version's meal times may take, kept as they are. */
export const MAX_MEAL_TIMES_BYTES = 4_000;
const times = (v: unknown): Partial<Record<Slot, string>> => {
  const out: Partial<Record<Slot, string>> = {};
  if (v && typeof v === 'object' && !Array.isArray(v))
    for (const s of SLOT_KEYS) {
      const t = (v as Record<string, unknown>)[s];
      if (typeof t === 'string' && HHMM.test(t)) out[s] = t;
    }
  return out;
};
/** Stored meal times from anywhere: junk gives undefined (none set); a newer version is kept as it is, if small. */
export function cleanMealTimes(raw: unknown): MealTimes | { v: number } | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const o = raw as Record<string, unknown>;
  if (typeof o.v === 'number' && o.v > 1)
    return JSON.stringify(o).length <= MAX_MEAL_TIMES_BYTES ? (o as { v: number }) : undefined;
  if (o.v !== 1) return undefined;
  return { v: 1, remind: times(o.remind), rough: times(o.rough) };
}
/** The meal times to read: version 1, or none set (for a newer version, which this app doesn't change). */
export function readMealTimes(raw: unknown): MealTimes {
  const c = cleanMealTimes(raw);
  return c && c.v === 1 ? (c as MealTimes) : { v: 1, remind: {}, rough: {} };
}
/** Whether stored meal times are a newer version than this app writes (then they are never written over). */
export const newerMealTimes = (raw: unknown): boolean => {
  const c = cleanMealTimes(raw);
  return !!c && c.v !== 1;
};
