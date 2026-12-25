// The recipe routes. Recipes reach the database only through the import job (scripts/recipe-import.ts); these routes
// only read the live import, named by the one-row recipe_live pointer (recipesdb.ts). Each read joins that pointer in
// the same statement, so an import going live in between never mixes two imports in one answer.
//
//   GET  /api/recipes/status   { live, import_id }: the app shows the Recipes row only once an import is live; with
//        tags: true once the live import's recipes carry their "Also leave out" tags (the ticks are offered from then),
//        and fuel: true once one of them is for before training (the Before training filter is offered from then).
//   POST /api/recipes/search   a JSON body (so the search text is never in an address or a log), at most 4 KB:
//        diet and allergens (required, always on), the meal (required, filters.meal: one meal's list at a time), the
//        meal's aim, its salt and saturated-fat caps (the app works them out from the Meal preferences switches),
//        whether Moderate protein is on and its share, Lower saturated fat, words to look for (each in the name or an ingredient's name, in any order), and the filters (Diet among
//        them narrows within the diet always on, and what it leaves out is counted as a filter; cuisines, family and
//        Before training, fuel: true, from tool version 14's browsing fields). Each recipe gets the size nearest the
//        aim within the caps (the shared rules, src/shared/recipes/rules.ts), then the filters and the ranking. Up to
//        50 recipes (with `offset`, a page of 20 from it; `limit` asks for up to 50), how many matched, how many diet,
//        allergies, the caps and the filters left out, and the cuisines with a recipe under everything else asked (all
//        but the cuisines picked), for the Filters sheet to offer; the dish families likewise (all but the family
//        picked), each with how many recipes it has, biggest first, for the list's Dish row (24 Dec); and whether the
//        recipes opened on the phone (`seen`) moved any recipe of this list later (`unopened_first`); and which order
//        the list is in (`order`: the live import and the week), so the app notices a later page from another.
//        Among near-equal fits (rules.ts rank), recipes not in `seen` (codes opened on the phone, at most 50) come
//        first, then the signed-in person's own order, the same all week and new each Monday in London, so the same
//        few codes don't always lead (23 Dec).
//        "Also leave out" (leaveOut: pork, beef, alcohol, allium; 23 Dec) leaves out a recipe whose tags name a tick,
//        and one with no tags while any tick is on; counted with allergies. None ticked: nothing changes.
//        With Moderate protein the sizes are the ones with no protein floor (sizes_nofloor), when the import has them.
//        The sizes are read cut down to what the search needs (slim, slim_nofloor: src/shared/recipes/slim.ts), with
//        the search row in the one query; a recipe written before them (an older import) has its full sizes read.
//        Moderate-protein recipes (the kitchen exports them with no protein floor: protein_floor_g 0 in the search row)
//        are looked at only with Moderate protein on, and then they are the only snacks (owner, 22 Dec 2026), with the
//        pre-training ones: a recipe with a fuel band is listed whichever way the switch is (owner, 23 Dec 2026).
//        Cook with (cookWith, 25 Dec): up to 10 shop names (cookwith.ts), any case (one the live import doesn't have
//        matches nothing): only recipes
//        using at least one, each row saying how many it uses and how many other things it needs (the basics not
//        counted), the most of yours first, then the fewest to get, then best fit (unless another sort is picked). The
//        shop names are in each search row (the import works them out from the body), so no body is read for it.
//   POST /api/recipes/ingredients   { diet, allergens, leaveOut? } in a JSON body, at most 1 KB: { import_id,
//        ingredients: [{ shop, aisle, out? }] }, the shop names Cook with offers, each one no recipe this person can
//        have uses marked with why (out: diet, allergies or leaveOut).
//   GET  /api/recipes/<code>   the recipe page's body, its sizes and sizes_nofloor (null when none), with the import id.
//        Any live recipe, moderate or not: a recipe logged before still opens with Moderate protein off.
// All behind Cloudflare Access like every /api route (index.ts); the search only from this site (api.ts checkWrite).
// Every query binds its values, and the word search escapes LIKE's wildcards.
import { LEAVE_OUT, type LeaveOut, leaveOutAllows } from '../shared/model/leaveout.ts';
import { ALLERGENS, type Allergen, type Diet } from '../shared/model/prefs.ts';
import { wkStart } from '../shared/model/dates.ts';
import { cleanId } from '../shared/model/validate.ts';
import { COOK_WITH_MAX, cookCount, isBasic, SHOP_MAX } from '../shared/recipes/cookwith.ts';
import { CODE_MAX, MAX_RECIPES } from '../shared/recipes/exportcheck.ts';
import {
  type Caps,
  DIET_ALLOWS,
  DIET_FILTERS,
  dietAllows,
  fuelAim,
  EQUIPMENT_ALLOWED,
  type Filters,
  type FoodSwitches,
  type MealAim,
  type NutrientFilter,
  overModerateShare,
  type Picked,
  pickModerate,
  pickSize,
  rank,
  READY_IN,
  rowMatches,
  SALT_SIZE_MAX_CG,
  SORTS,
  sizeMatches,
  WORD_MAX,
  WORDS_MAX,
} from '../shared/recipes/rules.ts';
import { CUISINE_KEYS, type Cuisine, type Family, FAMILY_KEYS, PROTEIN_KEYS } from '../shared/recipes/browse.ts';
import { fromSlim, isSlim } from '../shared/recipes/slim.ts';
import { MEALS, NUTRIENTS, type RecipeRow, type Sizes } from '../shared/recipes/types.ts';
import { type ApiResult, checkWrite, type Db, isJsonType, overLimit, readBody, refuse } from './api.ts';
import { json } from './headers.ts';
import { localNow } from './push.ts';
import { ensureRecipeTables } from './recipesdb.ts';

/** The largest search body. */
export const SEARCH_MAX_BYTES = 4096;
/** The most recipes one search returns with no offset (the list as it is now). */
export const SEARCH_ROWS = 50;
/** One page, with an offset (paging, 23 Dec). */
export const PAGE_ROWS = 20;
/** The longest name search. */
export const Q_MAX = 60;
/** The most codes of recipes opened on the phone a search takes (`seen`). */
export const SEEN_MAX = 50;
/** How many codes go in one IN (...) list: D1 allows 100 bound values a statement. */
const CHUNK = 90;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const own = (o: Obj, k: string): boolean => Object.hasOwn(o, k);
const isInt = (v: unknown, lo: number, hi: number): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= lo && v <= hi;
const isNum = (v: unknown, lo: number, hi: number): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const onlyKeys = (o: Obj, keys: readonly string[]): boolean => Object.keys(o).every((k) => keys.includes(k));
const inList = <T extends string>(v: unknown, list: readonly T[]): v is T =>
  typeof v === 'string' && (list as readonly string[]).includes(v);
const setOf = <T extends string>(v: unknown, list: readonly T[], max = list.length): v is T[] =>
  Array.isArray(v) && v.length <= max && new Set(v).size === v.length && v.every((x) => inList(x, list));

/** A checked search. */
export interface Search {
  diet: Diet;
  allergens: Allergen[];
  q: string;
  aim: MealAim;
  caps: Caps;
  lowerSatFat: boolean;
  /** Moderate protein is on (also when a share is given). */
  moderate: boolean;
  /** The meal's moderate protein share in tenths of a gram, when there is one to rank by. */
  moderateDg: number | null;
  filters: Filters;
  /** "Also leave out" ticks (none: nothing changes). */
  leaveOut: LeaveOut[];
  /** Codes of recipes opened on the phone: after the rest of their band in the ranking. */
  seen: string[];
  /** Where the page starts: null for the first SEARCH_ROWS, as before paging. */
  offset: number | null;
  /** How many to return, at most SEARCH_ROWS: null for SEARCH_ROWS with no offset, else PAGE_ROWS. */
  limit: number | null;
}

const SEARCH_KEYS = [
  'diet',
  'allergens',
  'q',
  'aim',
  'caps',
  'lowerSatFat',
  'moderate',
  'moderateDg',
  'filters',
  'leaveOut',
  'seen',
  'offset',
  'limit',
];
const FILTER_KEYS = [
  'meal',
  'readyIn',
  'nutrients',
  'equipment',
  'keeps',
  'diet',
  'cuisines',
  'family',
  'families',
  'fuel',
  'proteins',
  'avoid',
  'cookWith',
  'sort',
];
/** Leave out words, as the app sends them: at most WORDS_MAX, each trimmed, 1 to WORD_MAX characters, no control
 *  characters, each once whatever its case. */
const isWords = (v: unknown): v is string[] =>
  Array.isArray(v) &&
  v.length <= WORDS_MAX &&
  v.every(
    (w) =>
      typeof w === 'string' &&
      w.length >= 1 &&
      w.length <= WORD_MAX &&
      w.trim() === w &&
      // biome-ignore lint/suspicious/noControlCharactersInRegex: refusing control characters is the point
      !/[\u0000-\u001f\u007f]/.test(w),
  ) &&
  new Set(v.map((w: string) => w.toLowerCase())).size === v.length;
/** Cook with's shop names as sent (cookwith.ts): at most COOK_WITH_MAX, each trimmed, 1 to SHOP_MAX characters, no
 *  control characters, each once whatever its case, and no basic (never offered). A name the live import doesn't have
 *  matches nothing. */
const isShops = (v: unknown): v is string[] =>
  Array.isArray(v) &&
  v.length <= COOK_WITH_MAX &&
  v.every(
    (w) =>
      typeof w === 'string' &&
      w.length >= 1 &&
      w.length <= SHOP_MAX &&
      w.trim() === w &&
      !isBasic(w) &&
      // biome-ignore lint/suspicious/noControlCharactersInRegex: refusing control characters is the point
      !/[\u0000-\u001f\u007f]/.test(w),
  ) &&
  new Set(v.map((w: string) => w.toLowerCase())).size === v.length;
const DIETS = Object.keys(DIET_ALLOWS) as Diet[];

function parseAim(v: unknown): MealAim | null {
  if (v === undefined) return { by: 'none' };
  if (!isObj(v)) return null;
  if (v.by === 'none' && onlyKeys(v, ['by'])) return { by: 'none' };
  if (!onlyKeys(v, ['by', 'value'])) return null;
  if (v.by === 'kcal' && isInt(v.value, 1, 6000)) return { by: 'kcal', value: v.value };
  if (v.by === 'protein' && isNum(v.value, 0.1, 500)) return { by: 'protein', value: v.value };
  return null;
}

function parseCaps(v: unknown): Caps | null {
  if (v === undefined) return { saltCg: SALT_SIZE_MAX_CG, satFatDg: null };
  if (!isObj(v) || !onlyKeys(v, ['saltCg', 'satFatDg']) || !own(v, 'saltCg') || !own(v, 'satFatDg')) return null;
  const salt = v.saltCg,
    sat = v.satFatDg;
  // No size is ever offered over 2.00 g salt, whatever the app sends.
  if (!(salt === null || isInt(salt, 0, SALT_SIZE_MAX_CG))) return null;
  if (!(sat === null || isInt(sat, 0, 5000))) return null;
  return { saltCg: salt ?? SALT_SIZE_MAX_CG, satFatDg: sat };
}

function parseNutrient(v: unknown): NutrientFilter | null {
  if (!isObj(v) || !onlyKeys(v, ['key', 'atLeast', 'atMost']) || !inList(v.key, NUTRIENTS)) return null;
  const f: NutrientFilter = { key: v.key };
  for (const k of ['atLeast', 'atMost'] as const)
    if (own(v, k)) {
      if (!isNum(v[k], 0, 10000)) return null;
      f[k] = v[k] as number;
    }
  return f.atLeast === undefined && f.atMost === undefined ? null : f;
}

/** The filters, with the meal always: one meal's list at a time, as the app asks, so no search reads every recipe. */
function parseFilters(v: unknown): Filters | null {
  if (!isObj(v) || !onlyKeys(v, FILTER_KEYS) || !inList(v.meal, MEALS)) return null;
  const f: Filters = { meal: v.meal };
  if (own(v, 'readyIn')) {
    if (!(READY_IN as readonly unknown[]).includes(v.readyIn)) return null;
    f.readyIn = v.readyIn as number;
  }
  if (own(v, 'equipment')) {
    if (!inList(v.equipment, Object.keys(EQUIPMENT_ALLOWED) as (keyof typeof EQUIPMENT_ALLOWED)[])) return null;
    f.equipment = v.equipment;
  }
  if (own(v, 'keeps')) {
    if (!setOf(v.keeps, ['freezes', 'packed-lunch'] as const)) return null;
    f.keeps = v.keeps;
  }
  if (own(v, 'diet')) {
    if (!inList(v.diet, DIET_FILTERS)) return null;
    f.diet = v.diet;
  }
  if (own(v, 'cuisines')) {
    if (!setOf(v.cuisines, CUISINE_KEYS)) return null;
    f.cuisines = v.cuisines;
  }
  if (own(v, 'family')) {
    if (!inList(v.family, FAMILY_KEYS)) return null;
    f.family = v.family;
  }
  if (own(v, 'families')) {
    if (!setOf(v.families, FAMILY_KEYS) || !v.families.length) return null;
    f.families = v.families;
  }
  if (own(v, 'fuel')) {
    if (typeof v.fuel !== 'boolean') return null;
    if (v.fuel) f.fuel = true;
  }
  if (own(v, 'proteins')) {
    if (!setOf(v.proteins, PROTEIN_KEYS)) return null;
    f.proteins = v.proteins;
  }
  if (own(v, 'avoid')) {
    if (!isWords(v.avoid)) return null;
    f.avoid = v.avoid;
  }
  if (own(v, 'cookWith')) {
    if (!isShops(v.cookWith)) return null;
    if (v.cookWith.length) f.cookWith = v.cookWith;
  }
  if (own(v, 'sort')) {
    if (!inList(v.sort, SORTS)) return null;
    f.sort = v.sort;
  }
  if (own(v, 'nutrients')) {
    if (!Array.isArray(v.nutrients) || v.nutrients.length > NUTRIENTS.length) return null;
    const list = v.nutrients.map(parseNutrient);
    if (list.some((n) => n === null)) return null;
    f.nutrients = list as NutrientFilter[];
  }
  return f;
}

/** The search body, checked field by field: anything unknown or out of range is refused. */
export function parseSearch(v: unknown): Search | null {
  if (!isObj(v) || !onlyKeys(v, SEARCH_KEYS)) return null;
  if (!inList(v.diet, DIETS) || !setOf(v.allergens, ALLERGENS)) return null;
  let q = '';
  if (own(v, 'q')) {
    // biome-ignore lint/suspicious/noControlCharactersInRegex: refusing control characters is the point
    if (typeof v.q !== 'string' || v.q.length > Q_MAX || /[\u0000-\u001f\u007f]/.test(v.q)) return null;
    q = v.q.trim();
  }
  const aim = parseAim(v.aim),
    caps = parseCaps(v.caps),
    filters = parseFilters(v.filters);
  if (!aim || !caps || !filters) return null;
  if (own(v, 'lowerSatFat') && typeof v.lowerSatFat !== 'boolean') return null;
  if (own(v, 'moderate') && typeof v.moderate !== 'boolean') return null;
  const m = v.moderateDg;
  if (!(m === undefined || m === null || isInt(m, 1, 5000))) return null;
  if (own(v, 'leaveOut') && !setOf(v.leaveOut, LEAVE_OUT)) return null;
  const seen = own(v, 'seen') ? v.seen : [];
  if (
    !Array.isArray(seen) ||
    seen.length > SEEN_MAX ||
    new Set(seen).size !== seen.length ||
    !seen.every((c) => typeof c === 'string' && c.length <= CODE_MAX && cleanId(c) !== null)
  )
    return null;
  if (own(v, 'offset') && !isInt(v.offset, 0, MAX_RECIPES)) return null;
  if (own(v, 'limit') && !isInt(v.limit, 1, SEARCH_ROWS)) return null;
  return {
    diet: v.diet,
    allergens: v.allergens,
    q,
    aim,
    caps,
    lowerSatFat: v.lowerSatFat === true,
    moderate: v.moderate === true || typeof m === 'number',
    moderateDg: typeof m === 'number' ? m : null,
    filters,
    leaveOut: own(v, 'leaveOut') ? (v.leaveOut as LeaveOut[]) : [],
    seen: seen as string[],
    offset: own(v, 'offset') ? (v.offset as number) : null,
    limit: own(v, 'limit') ? (v.limit as number) : null,
  };
}

/** The text for LIKE, with its wildcards (and the escape character itself) taken as letters. */
export const likeText = (q: string): string => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
/** D1 refuses a LIKE pattern over 50 bytes (SQLite's LIKE pattern limit, as D1 sets it). */
export const LIKE_MAX_BYTES = 50;
const utf8 = new TextEncoder();
/** One word's LIKE pattern, the word cut short (at a whole character, before escaping) until the pattern fits. */
export function likeWord(w: string): string {
  const chars = Array.from(w);
  let t = likeText(w);
  while (utf8.encode(t).length > LIKE_MAX_BYTES && chars.length) {
    chars.pop();
    t = likeText(chars.join(''));
  }
  return t;
}
/** The most words one search looks for. */
export const Q_WORDS = 6;
/** The words searched for: split at spaces, each once, at most Q_WORDS of them. */
export const searchWords = (q: string): string[] => [...new Set(q.split(/\s+/).filter(Boolean))].slice(0, Q_WORDS);
/** One word in an ingredient's name, from the recipe page's body as the import checked it. A body that isn't JSON
 *  has no ingredients here (json_each throws on it), so its recipe is matched by its name only. */
const IN_INGREDIENTS =
  "EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(r.body) THEN r.body ELSE '{}' END, '$.ingredients') i WHERE json_extract(i.value, '$.name') LIKE ? ESCAPE '\\')";

const LIVE = 'JOIN recipe_live l ON l.one = 1 AND r.import_id = l.import_id';
/** A moderate-protein recipe: its search row (as the import checked and wrote it) has a protein floor of 0. A floor
 *  not given (null, or no key) is not moderate. A row that isn't JSON is not moderate either, rather than failing the
 *  whole search (json_extract throws on it; CASE reads it only when valid): it is skipped below, as any unreadable
 *  row is. */
const MODERATE = "(CASE WHEN json_valid(r.summary) THEN json_extract(r.summary, '$.protein_floor_g') END) IS 0";
/** A pre-training recipe: a fuel band in its search row (tool version 14). It is listed by its band, never as a
 *  moderate-protein or high-protein recipe, so the Moderate protein switch neither hides it nor counts it, whatever
 *  its protein floor (owner, 23 Dec 2026). */
const FUEL = "(CASE WHEN json_valid(r.summary) THEN json_type(r.summary, '$.fuel') END) IS 'text'";

/** Whose order near-equal fits take, and for which week: the signed-in person and this week's Monday in London (the
 *  ISO week, where the app's days are), so the order holds all week, Back and new searches alike, and changes each
 *  Monday. */
export const rankSeed = (user: string, now: number = Date.now()): string => `${user}\n${rankWeek(now)}`;
/** The Monday of this week in London: the person's own order of near-equal fits changes with it. */
const rankWeek = (now: number): string => wkStart(localNow(new Date(now), 'Europe/London').date);

async function liveId(db: Db): Promise<string | null> {
  return (
    (await db.prepare('SELECT import_id FROM recipe_live WHERE one = 1').bind().first<{ import_id: string | null }>())
      ?.import_id ?? null
  );
}

function parse<T>(text: string): T | null {
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

/** What one recipe in the list carries: enough for the row, for your portion. The page is fetched apart. */
function listRow(row: RecipeRow, p: Picked, unknown: boolean, overModerate: boolean, unknownOf: string[]) {
  const s = p.size;
  return {
    code: row.code,
    name: row.name,
    meal: row.meal,
    diet: row.diet,
    minutes: row.minutes,
    overnight: row.overnight,
    allergens: row.allergens,
    equipment: row.equipment,
    keeps: row.keeps,
    cost_band: row.cost_band,
    portions: row.portions,
    fixed: row.fixed,
    pct: s.pct,
    kcal: s.kcal,
    protein: s.protein,
    salt_cg: s.salt_most_cg,
    reason: p.reason,
    sat_fat_unknown: p.satFatUnknown,
    figure_unknown: unknown,
    // Which filtered figures are not known (an ingredient with no UK food data), for the list to say so.
    unknown_of: unknownOf,
    over_moderate: overModerate,
    // A pre-training recipe: its band, and its carbohydrate for your portion (null when not known).
    ...(row.fuel ? { fuel: row.fuel, carbs: s.nutrition.carbohydrate.value } : {}),
  };
}

async function search(request: Request, db: Db, url: URL, user: string): Promise<ApiResult> {
  const bad = checkWrite(request, url, user);
  if (bad) return bad;
  if (!isJsonType(request.headers.get('Content-Type'))) return refuse(415, 'json only', 'not json');
  if (overLimit(user, 'recipes')) return refuse(429, 'too many requests', 'rate limit');
  const body = await readBody(request, SEARCH_MAX_BYTES);
  if (body.tooBig) return refuse(413, 'too large', 'too large');
  const s = parseSearch(body.value);
  if (!s) return refuse(400, 'bad search', 'bad search');
  await ensureRecipeTables(db);

  const left_out = { diet: 0, allergens: 0, caps: 0, filters: 0 };
  // The meal, the name and Moderate protein narrow what is looked at: what they leave out was never in this list, so
  // it isn't counted. Moderate protein off: no moderate recipe. On: every moderate recipe, and no other snack. A
  // pre-training recipe either way.
  const where: string[] = [
      s.moderate ? `(r.meal <> 'snack' OR ${MODERATE} OR ${FUEL})` : `(${FUEL} OR NOT (${MODERATE}))`,
    ],
    values: unknown[] = [];
  if (s.filters.meal) {
    where.push('r.meal = ?');
    values.push(s.filters.meal);
  }
  // Each word of the search, anywhere in the name or in an ingredient's name (UX review, 23 Dec), in any order.
  for (const w of searchWords(s.q)) {
    where.push(`(r.name LIKE ? ESCAPE '\\' OR ${IN_INGREDIENTS})`);
    values.push(likeWord(w), likeWord(w));
  }
  // Leave out: in neither the name nor any ingredient's name (Filters › Ingredients, 25 Dec). Worked out for each row
  // in the same query (words_ok), not as a condition on it, so the cuisines and proteins the meal has still come back,
  // at 0, when the words leave none of them.
  const wordConds: string[] = [],
    wordVals: unknown[] = [];
  for (const w of s.filters.avoid ?? []) {
    wordConds.push(`NOT (r.name LIKE ? ESCAPE '\\' OR ${IN_INGREDIENTS})`);
    wordVals.push(likeWord(w), likeWord(w));
  }
  const wordsOk = wordConds.length ? `CASE WHEN ${wordConds.join(' AND ')} THEN 1 ELSE 0 END` : '1';
  // The diet narrows it in the database too, so only the summaries it allows are read; what it leaves out is counted
  // there, by the diet column the import writes from the same search row.
  const allowed = DIET_ALLOWS[s.diet],
    inDiet = `r.diet IN (${allowed.map(() => '?').join(', ')})`,
    // The diet first: the word search (which reads each ingredient list) only looks at what the diet test leaves.
    sql = (cond: string): string => `${LIVE} WHERE ${[cond, ...where].join(' AND ')}`;
  // Each recipe's slim sizes come with its search row (slim.ts): a few hundred bytes, read only for what is left.
  // With Moderate protein, the sizes with no floor; never for a pre-training recipe, which keeps its own sizes.
  const slimCol =
    s.moderateDg !== null ? `CASE WHEN ${FUEL} THEN r.slim ELSE COALESCE(r.slim_nofloor, r.slim) END` : 'r.slim';
  const { results } = await db
    .prepare(
      `SELECT r.import_id, r.code, r.summary, ${slimCol} AS slim, ${wordsOk} AS words_ok FROM recipes r ${sql(inDiet)}`,
    )
    .bind(...wordVals, ...allowed, ...values)
    .all<{ import_id: string; code: string; summary: string; slim: string | null; words_ok: number }>();
  const importId = results[0]?.import_id ?? (await liveId(db));
  if (importId === null) return { res: json(200, { live: false, import_id: null, rows: [], matched: 0, left_out }) };
  // Cook with: the names in lower case. One the live import doesn't have (renamed since the app asked, say) matches
  // nothing, rather than failing the search.
  const have = new Set((s.filters.cookWith ?? []).map((x) => x.toLowerCase()));
  const outOfDiet = await db
    .prepare(`SELECT COUNT(*) AS n FROM recipes r ${sql(`NOT ${inDiet}`)}`)
    .bind(...allowed, ...values)
    .first<{ n: number }>();
  left_out.diet = Number(outOfDiet?.n ?? 0);

  // The faceted groups (Filters, 25 Dec): cuisine, ready in, main protein, good for (keeps and before training, which
  // narrow together), equipment (Microwave only or No-cook: one or the other, so counted apart from itself), and the
  // dish (the Recipes page's tiles). Each group's counts are the recipes the other groups (and
  // every other filter) leave, so a recipe failing one group alone is still sized, for that group's counts; one
  // failing two counts nowhere and is never sized. The rest (diet narrowing, nutrients, caps) apply to every count.
  const f = s.filters,
    baseRow: Filters = { diet: f.diet },
    goodPicked: Filters = { keeps: f.keeps, fuel: f.fuel };
  const GROUPS = ['cuisine', 'ready', 'protein', 'good', 'equip', 'dish'] as const;
  type Group = (typeof GROUPS)[number];
  const fails = (row: RecipeRow): Group[] => {
    const out: Group[] = [];
    if (!rowMatches(row, { cuisines: f.cuisines })) out.push('cuisine');
    if (!rowMatches(row, { readyIn: f.readyIn })) out.push('ready');
    if (!rowMatches(row, { proteins: f.proteins })) out.push('protein');
    if (!rowMatches(row, goodPicked)) out.push('good');
    if (!rowMatches(row, { equipment: f.equipment })) out.push('equip');
    if (!rowMatches(row, { family: f.family, families: f.families })) out.push('dish');
    return out;
  };
  type Cook = { uses: number; more: number } | null;
  const rows = new Map<string, { row: RecipeRow; fail: Group[]; cook: Cook }>(),
    sizes = new Map<string, Sizes>(),
    families = new Map<Family, number>();
  // The options the meal has (within diet and allergies), so one other filters leave none of shows at 0.
  const cuisineN = new Map<Cuisine, number>(),
    proteinN = new Map<string, number>(),
    readyN: Record<string, number> = Object.fromEntries([...READY_IN.map((t) => [String(t), 0]), ['any', 0]]),
    GOOD = ['freezes', 'packed-lunch', 'fuel', 'microwave-only', 'no-cook'] as const,
    goodN: Record<string, number> = Object.fromEntries(GOOD.map((g) => [g, 0])),
    KEEPS_FUEL = ['freezes', 'packed-lunch', 'fuel'] as const,
    EQUIP = ['microwave-only', 'no-cook'] as const;
  let proteinsLive = false;
  for (const r of results) {
    const row = parse<RecipeRow>(r.summary);
    if (!row) continue;
    if (!allowed.includes(row.diet)) left_out.diet++;
    else if (!dietAllows(row, s.diet, s.allergens) || !leaveOutAllows(row.tags, s.leaveOut)) left_out.allergens++;
    else {
      if (row.cuisine && CUISINE_KEYS.includes(row.cuisine) && !cuisineN.has(row.cuisine)) cuisineN.set(row.cuisine, 0);
      if (Object.hasOwn(row, 'main_protein')) proteinsLive = true;
      if (row.main_protein && PROTEIN_KEYS.includes(row.main_protein) && !proteinN.has(row.main_protein))
        proteinN.set(row.main_protein, 0);
      // Cook with: a recipe using none of yours is left out, as a filter that applies to every count.
      const cook = have.size ? cookCount(row, have) : null;
      const fail = rowMatches(row, baseRow) && r.words_ok && (!cook || cook.uses > 0) ? fails(row) : null;
      if (!fail || fail.length > 1) left_out.filters++;
      else {
        rows.set(r.code, { row, fail, cook });
        const sl = r.slim === null ? null : parse<unknown>(r.slim);
        if (isSlim(sl)) sizes.set(r.code, fromSlim(sl));
      }
    }
  }

  // The full sizes only of what is left with no slim sizes (written before them), from the same import.
  const codes = [...rows.keys()].filter((c) => !sizes.has(c));
  for (let i = 0; i < codes.length; i += CHUNK) {
    const part = codes.slice(i, i + CHUNK);
    const got = await db
      .prepare(
        `SELECT r.code, ${s.moderateDg !== null ? `CASE WHEN ${FUEL} THEN r.sizes ELSE COALESCE(r.sizes_nofloor, r.sizes) END` : 'r.sizes'} AS sizes FROM recipes r WHERE r.import_id = ? AND r.code IN (${part.map(() => '?').join(', ')})`,
      )
      .bind(importId, ...part)
      .all<{ code: string; sizes: string }>();
    for (const r of got.results) {
      const sz = parse<Omit<Sizes, 'evaluated'>>(r.sizes);
      if (sz) sizes.set(r.code, { ...sz, evaluated: [] });
    }
  }

  const sw: FoodSwitches = { lowerSatFat: s.lowerSatFat, lessSalt: false, moderateProtein: s.moderate };
  const items: { row: RecipeRow; picked: Picked; unknown: boolean; cook: Cook }[] = [];
  const goodOk: Record<(typeof GOOD)[number], (row: RecipeRow) => boolean> = {
    freezes: (row) => row.keeps.includes('freezes'),
    'packed-lunch': (row) => row.keeps.includes('packs'),
    fuel: (row) => !!row.fuel,
    'microwave-only': (row) => rowMatches(row, { equipment: 'microwave-only' }),
    'no-cook': (row) => rowMatches(row, { equipment: 'no-cook' }),
  };
  for (const [code, { row, fail, cook }] of rows) {
    const sz = sizes.get(code);
    if (!sz) continue;
    let picked: Picked | null;
    try {
      // A pre-training recipe by the meal's calories only (as written with calories off), whatever the protein mode.
      picked = row.fuel
        ? pickSize(sz, fuelAim(s.aim), s.caps)
        : s.moderateDg !== null
          ? pickModerate(sz, s.moderateDg, s.caps)
          : pickSize(sz, s.aim, s.caps);
    } catch {
      // A size without the figure the aim is in: the recipe as written, within the caps.
      picked = pickSize(sz, { by: 'none' }, s.caps);
    }
    // A recipe a group leaves out counts with the filters, whatever else would leave it out.
    if (!picked) {
      if (fail.length) left_out.filters++;
      else left_out.caps++;
      continue;
    }
    const v = sizeMatches(picked.size, f.nutrients);
    if (v === 'no') {
      left_out.filters++;
      continue;
    }
    const only = fail[0];
    if (!only || only === 'cuisine')
      if (row.cuisine && cuisineN.has(row.cuisine)) cuisineN.set(row.cuisine, (cuisineN.get(row.cuisine) ?? 0) + 1);
    if (!only || only === 'protein')
      if (row.main_protein && proteinN.has(row.main_protein))
        proteinN.set(row.main_protein, (proteinN.get(row.main_protein) ?? 0) + 1);
    if (!only || only === 'ready') {
      readyN.any = (readyN.any ?? 0) + 1;
      if (!row.overnight) for (const t of READY_IN) if (row.minutes <= t) readyN[t] = (readyN[t] ?? 0) + 1;
    }
    if (!only || only === 'dish')
      if (row.family && FAMILY_KEYS.includes(row.family)) families.set(row.family, (families.get(row.family) ?? 0) + 1);
    if (!only || only === 'equip') for (const g of EQUIP) if (goodOk[g](row)) goodN[g] = (goodN[g] ?? 0) + 1;
    if (only) {
      left_out.filters++;
      continue;
    }
    // Keeps and before training: what adding each would give (they narrow together, so only from the list itself).
    for (const g of KEEPS_FUEL) if (goodOk[g](row)) goodN[g] = (goodN[g] ?? 0) + 1;
    items.push({ row, picked, unknown: v === 'unknown', cook });
  }
  const cuisines = [...cuisineN].filter(([, n]) => n > 0).map(([c]) => c);
  const facets = {
    cuisines: Object.fromEntries([...cuisineN].sort((x, y) => (x[0] < y[0] ? -1 : 1))),
    readyIn: readyN,
    good: goodN,
    // Only once the live import's rows carry a main protein (tool version 15).
    ...(proteinsLive ? { proteins: Object.fromEntries(proteinN) } : {}),
  };
  // The Recipes page's Or start from (25 Dec): how many of the list are ready in 30 minutes, freeze, and are for
  // before training, so a chip with none isn't offered.
  const quick = { ready30: 0, freezes: 0, fuel: 0 };
  for (const { row } of items) {
    // As the filters read them (rules.ts rowMatches): never an overnight recipe for a time.
    if (!row.overnight && row.minutes <= 30) quick.ready30++;
    if (row.keeps.includes('freezes')) quick.freezes++;
    if (row.fuel) quick.fuel++;
  }
  // Near-equal fits: what wasn't opened first, then this person's own order for this week (rules.ts rank).
  const now = Date.now(),
    fair = { seed: rankSeed(user, now), seen: new Set(s.seen) };
  const fit = rank(items, s.aim, sw, s.moderateDg, fair),
    // Quickest: minutes, an overnight recipe after the rest; most protein: the size picked for your portion. Ties in
    // best-fit order, said outright (not left to which list is sorted).
    at = new Map(fit.map((x, i) => [x, i])),
    byFit = (x: (typeof items)[number], y: (typeof items)[number]): number => (at.get(x) ?? 0) - (at.get(y) ?? 0),
    ranked =
      f.sort === 'quick'
        ? [...items].sort(
            (x, y) => Number(x.row.overnight) - Number(y.row.overnight) || x.row.minutes - y.row.minutes || byFit(x, y),
          )
        : f.sort === 'protein'
          ? [...items].sort(
              (x, y) =>
                (y.picked.size.nutrition.protein.value ?? -1) - (x.picked.size.nutrition.protein.value ?? -1) ||
                byFit(x, y),
            )
          : have.size
            ? // Cook with, while no other sort is picked: the most of yours first, then the fewest other things to
              // get (the basics never counted), then best fit.
              [...items].sort(
                (x, y) =>
                  (y.cook?.uses ?? 0) - (x.cook?.uses ?? 0) || (x.cook?.more ?? 0) - (y.cook?.more ?? 0) || byFit(x, y),
              )
            : fit;
  // Whether the codes opened moved any recipe of this list later (the list's foot says so only then).
  // Only for best fit: it is that order it describes.
  const unopenedFirst =
    (f.sort ?? 'fit') === 'fit' &&
    !have.size &&
    items.some((x) => fair.seen.has(x.row.code)) &&
    rank(items, s.aim, sw, s.moderateDg, { ...fair, seen: new Set<string>() }).some((x, i) => x !== fit[i]);
  const from = s.offset ?? 0;
  const out = ranked.slice(from, from + (s.limit ?? (s.offset === null ? SEARCH_ROWS : PAGE_ROWS))).map((x) => ({
    ...listRow(
      x.row,
      x.picked,
      x.unknown,
      s.moderateDg !== null && !x.row.fuel && overModerateShare(x.picked, s.moderateDg),
      x.unknown
        ? (s.filters.nutrients ?? []).filter((f) => sizeMatches(x.picked.size, [f]) === 'unknown').map((f) => f.key)
        : [],
    ),
    // Cook with: how many of yours it uses, and how many other things to get (the basics not counted).
    ...(x.cook ? { cook: x.cook } : {}),
  }));
  return {
    res: json(200, {
      live: true,
      import_id: importId,
      // The order the list is in: a later page from another (a new import, or a new week) starts the list again.
      order: `${importId} ${rankWeek(now)}`,
      rows: out,
      matched: items.length,
      offset: from,
      left_out,
      cuisines: cuisines.sort(),
      families: [...families]
        .sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1))
        .map(([family, n]) => ({ family, n })),
      unopened_first: unopenedFirst,
      quick,
      facets,
    }),
  };
}

async function status(db: Db, user: string): Promise<ApiResult> {
  if (overLimit(user, 'read')) return refuse(429, 'too many requests', 'rate limit');
  await ensureRecipeTables(db);
  const id = await liveId(db);
  // Whether the live import's recipes carry tags (read from the search rows the import checked and wrote).
  const tagged =
    id !== null &&
    (await db
      .prepare(
        `SELECT 1 AS one FROM recipes r ${LIVE} WHERE json_valid(r.summary) AND json_type(r.summary, '$.tags') = 'array' LIMIT 1`,
      )
      .bind()
      .first<{ one: number }>()) !== null;
  // Whether any live recipe is for before training (a fuel band): the Before training filter is offered from then.
  const fuel =
    id !== null &&
    (await db
      .prepare(
        `SELECT 1 AS one FROM recipes r ${LIVE} WHERE json_valid(r.summary) AND json_type(r.summary, '$.fuel') = 'text' LIMIT 1`,
      )
      .bind()
      .first<{ one: number }>()) !== null;
  return {
    res: json(200, {
      live: id !== null,
      import_id: id,
      ...(tagged ? { tags: true } : {}),
      ...(fuel ? { fuel: true } : {}),
    }),
  };
}

/** The largest ingredients body. */
export const INGREDIENTS_MAX_BYTES = 1024;
/** Why a product isn't offered to this person: no recipe their diet allows uses it, only recipes their allergies leave
 *  out do, or only recipes their "Also leave out" ticks leave out do (each said in that order of preference: the
 *  first that would let one recipe through is the reason). */
type Out = 'diet' | 'allergies' | 'leaveOut';
/** The shop names Cook with offers (POST, so the diet and allergies are never in an address or a log): every one the
 *  live import's search rows carry (cookwith.ts shopsOf), each once with an aisle (the first by name, should two
 *  recipes differ), sorted whatever their case, the basics left out; each one no recipe this person can have uses
 *  marked with why (`out`), as the search would leave those recipes out (diet, allergies, "Also leave out"). One
 *  query: each recipe's diet, allergens, tags and shop names, read from its search row. */
async function ingredients(request: Request, db: Db, url: URL, user: string): Promise<ApiResult> {
  const bad = checkWrite(request, url, user);
  if (bad) return bad;
  if (!isJsonType(request.headers.get('Content-Type'))) return refuse(415, 'json only', 'not json');
  if (overLimit(user, 'read')) return refuse(429, 'too many requests', 'rate limit');
  const body = await readBody(request, INGREDIENTS_MAX_BYTES);
  if (body.tooBig) return refuse(413, 'too large', 'too large');
  const v = body.value;
  if (
    !isObj(v) ||
    !onlyKeys(v, ['diet', 'allergens', 'leaveOut']) ||
    !inList(v.diet, DIETS) ||
    !setOf(v.allergens, ALLERGENS) ||
    (own(v, 'leaveOut') && !setOf(v.leaveOut, LEAVE_OUT))
  )
    return refuse(400, 'bad request', 'bad ingredients');
  const diet = v.diet,
    allergens = v.allergens,
    ticks = own(v, 'leaveOut') ? (v.leaveOut as LeaveOut[]) : [];
  await ensureRecipeTables(db);
  const { results } = await db
    .prepare(
      `SELECT r.import_id AS import_id, r.diet AS diet, json_extract(r.summary, '$.allergens') AS al, json_extract(r.summary, '$.tags') AS tg, json_extract(r.summary, '$.shops') AS sh FROM recipes r ${LIVE} WHERE json_valid(r.summary)`,
    )
    .bind()
    .all<{ import_id: string; diet: string; al: string | null; tg: string | null; sh: string | null }>();
  // Each product's best: offered (0), else the first reason one recipe would get through but for it.
  const RANK: (Out | null)[] = [null, 'leaveOut', 'allergies', 'diet'];
  const best = new Map<string, { aisle: string; r: number }>();
  for (const row of results) {
    const shops = row.sh ? parse<unknown>(row.sh) : null;
    if (!Array.isArray(shops)) continue;
    const al = row.al ? parse<unknown>(row.al) : null,
      tags = row.tg ? parse<unknown>(row.tg) : undefined,
      // The search's own rules (rules.ts dietAllows, leaveout.ts): the diet alone, then with the allergies, then the
      // ticks.
      judged = {
        diet: row.diet as RecipeRow['diet'],
        allergens: Array.isArray(al) ? al.filter((a): a is string => typeof a === 'string') : [],
      },
      r = !dietAllows(judged, diet, [])
        ? 3
        : !dietAllows(judged, diet, allergens)
          ? 2
          : !leaveOutAllows(tags, ticks)
            ? 1
            : 0;
    for (const x of shops) {
      if (!Array.isArray(x) || typeof x[0] !== 'string' || isBasic(x[0])) continue;
      const aisle = typeof x[1] === 'string' ? x[1] : '',
        was = best.get(x[0]);
      if (!was) best.set(x[0], { aisle, r });
      else
        best.set(x[0], {
          aisle: aisle && (!was.aisle || aisle < was.aisle) ? aisle : was.aisle,
          r: Math.min(r, was.r),
        });
    }
  }
  const lower = (t: string): string => t.toLowerCase();
  const list = [...best]
    .sort(([a], [b]) => (lower(a) < lower(b) ? -1 : lower(a) > lower(b) ? 1 : a < b ? -1 : a > b ? 1 : 0))
    .map(([shop, { aisle, r }]) => ({ shop, aisle, ...(RANK[r] ? { out: RANK[r] } : {}) }));
  const id = results[0]?.import_id ?? (await liveId(db));
  return { res: json(200, { import_id: id, ingredients: list }) };
}

async function one(db: Db, user: string, code: string): Promise<ApiResult> {
  if (code.length > CODE_MAX || cleanId(code) === null) return refuse(404, 'not found', 'not found');
  if (overLimit(user, 'recipes')) return refuse(429, 'too many requests', 'rate limit');
  await ensureRecipeTables(db);
  const r = await db
    .prepare(`SELECT r.import_id, r.body, r.sizes, r.sizes_nofloor FROM recipes r ${LIVE} WHERE r.code = ?`)
    .bind(code)
    .first<{ import_id: string; body: string; sizes: string; sizes_nofloor: string | null }>();
  const body = r && parse<unknown>(r.body),
    sizes = r && parse<unknown>(r.sizes),
    sizes_nofloor = r?.sizes_nofloor ? parse<unknown>(r.sizes_nofloor) : null;
  if (!r || !body || !sizes) return refuse(404, 'not found', 'not found');
  return { res: json(200, { import_id: r.import_id, code, body, sizes, sizes_nofloor }) };
}

export async function handleRecipes(request: Request, db: Db, url: URL, user: string): Promise<ApiResult> {
  const path = url.pathname,
    method = request.method;
  if (path === '/api/recipes/status' && method === 'GET') return status(db, user);
  if (path === '/api/recipes/search' && method === 'POST') return search(request, db, url, user);
  if (path === '/api/recipes/ingredients' && method === 'POST') return ingredients(request, db, url, user);
  const code = /^\/api\/recipes\/([^/]+)$/.exec(path)?.[1];
  if (code !== undefined && !['status', 'search', 'ingredients'].includes(code) && method === 'GET')
    return one(db, user, code);
  return refuse(404, 'not found', 'not found');
}
