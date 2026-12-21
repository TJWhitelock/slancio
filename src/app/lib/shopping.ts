// The shopping list for the next seven days: what the meal ideas need, summed and grouped by supermarket aisle. A
// recipe added to a day (P6, 21 Dec) adds its ingredients at the size and portions added, by their shop name and aisle,
// merged with the same food from other meals: tins and packs as shares, rounded up to whole packs ("2 x 400 g tins")
// with what is left over said; weighed foods summed and rounded up to what is sold.
import { addD } from '../../shared/model/dates.ts';
import { amountsOf } from '../../shared/recipes/render.ts';
import { Parsed } from '../../shared/recipes/scale.ts';
import { cgNumber, pluralOf, shareWords } from '../../shared/recipes/units.ts';
import { sizeByPct } from './recipepage.ts';
import { keptRecipe } from './recipestore.ts';
import { type FoodTag, ingTags } from '../../shared/model/diet.ts';
import { AISLES, type Aisle, libMeal } from '../../shared/model/meals.ts';
import { cfg, readDay } from './docs.ts';
import { lsPut, readJson, SHOP } from './storage.ts';
import { mealIdeas } from './ideas.ts';
import { shoppingIdeas } from './mealweek.ts';

export interface ShopItem {
  /** Stable across renders and reloads, for the tick-off state. */
  key: string;
  name: string;
  amount: number;
  unit: 'g' | 'ml' | '';
  /** Phase L6: what it may contain that a diet leaves out (the list only has what the day's ideas need, and those
   *  follow the diet type). */
  tags: FoodTag[];
  /** What to buy, when it isn't an amount to round (a recipe's tins and packs, pieces and counts): "2 x 400 g tins". */
  buy?: string;
  /** What is left over once the packs are rounded up: "Left over: a quarter of a 400 g tin". */
  rest?: string;
}
export interface ShopList {
  /** The first day it covers (today). */
  from: string;
  to: string;
  aisles: { aisle: Aisle; items: ShopItem[] }[];
  /** Meals of the person's own (not from the ideas library), with how many times they come up. */
  own: { name: string; times: number }[];
  /** How many meals the list covers. */
  meals: number;
}

/** The list for the next seven days, from `d` (today) to six days on: what the meal ideas still to have need, exactly as the
 *  meal rows show them (Phase I, mealweek.ts shoppingIdeas). Days off, meals already logged and eating out are left out.
 *  A meal from the ideas library adds its ingredients; one of the person's own goes under "Your own meals". */
export function shoppingList(d: string, m = mealIdeas()): ShopList {
  const from = d,
    to = addD(d, 6),
    sums = new Map<string, ShopItem & { aisle: Aisle }>(),
    own = new Map<string, number>(),
    ideas = shoppingIdeas(cfg(), m.prefs, from, to, readDay, m.st);
  /** A recipe's tins, packs, pieces and counts, summed before they are rounded: twelfths, or whole items. */
  const parts = new Map<
    string,
    { aisle: Aisle; name: string; kind: 'pack' | 'piece' | 'count'; n: number; word: string; plural: string }
  >();
  for (const x of ideas) {
    if (x.idea.rec && addRecipe(x.idea.rec, sums, parts)) continue;
    const lib = x.lib ? libMeal(x.idea.id) : undefined;
    if (!lib) {
      own.set(x.idea.n, (own.get(x.idea.n) ?? 0) + 1);
      continue;
    }
    for (const [name, amount, unit, aisle] of lib.ing) {
      const key = `${aisle}:${name}:${unit}`;
      const had = sums.get(key);
      if (had) had.amount += amount;
      else sums.set(key, { key, name, amount, unit, aisle, tags: ingTags(name) });
    }
  }
  for (const [key, p] of parts) {
    let buy: string, rest: string | undefined;
    if (p.kind === 'count') buy = `${p.n} ${p.n === 1 ? p.word : p.plural}`;
    else {
      const whole = Math.max(1, Math.ceil(p.n / 12)),
        left = whole * 12 - p.n;
      buy =
        p.kind === 'pack'
          ? `${whole} x ${whole === 1 ? p.word : p.plural}`
          : `${whole} ${whole === 1 ? p.word : p.plural}`;
      if (left > 0) rest = `${LEFT_OVER} ${shareWords(left, p.word, p.plural)}`;
    }
    sums.set(key, {
      key,
      name: p.name,
      amount: p.kind === 'count' ? p.n : Math.ceil(p.n / 12),
      unit: '',
      aisle: p.aisle,
      tags: ingTags(p.name),
      buy,
      ...(rest ? { rest } : {}),
    });
  }
  const aisles = AISLES.map((aisle) => ({
    aisle,
    items: [...sums.values()]
      .filter((x) => x.aisle === aisle)
      .map(({ aisle: _a, ...x }) => x)
      .sort((a, b) => a.name.localeCompare(b.name)),
  })).filter((x) => x.items.length);
  return {
    from,
    to,
    aisles,
    own: [...own].map(([name, times]) => ({ name, times })).sort((a, b) => a.name.localeCompare(b.name)),
    meals: ideas.length,
  };
}

/** The start of the line saying what is left of a pack once the list rounds it up. */
export const LEFT_OVER = 'Left over:';
const isAisle = (a: unknown): a is Aisle => (AISLES as readonly unknown[]).includes(a);
/** Adds one recipe added to a day: each ingredient at the size and portions added, by its shop name and aisle. False
 *  when this phone no longer has the recipe (then it counts as one of your own meals, by name). */
function addRecipe(
  rec: { code: string; pct: number; portions: number },
  sums: Map<string, ShopItem & { aisle: Aisle }>,
  parts: Map<
    string,
    { aisle: Aisle; name: string; kind: 'pack' | 'piece' | 'count'; n: number; word: string; plural: string }
  >,
): boolean {
  const r = keptRecipe(rec.code),
    size = r ? sizeByPct(r, rec.pct) : null;
  if (!r || !size) return false;
  let p: Parsed;
  try {
    p = new Parsed(r.body);
  } catch {
    return false;
  }
  const amounts = amountsOf(size);
  for (const ing of r.body.ingredients) {
    const u = p.units.get(ing.key);
    if (!u) continue;
    const a = (amounts[ing.key] ?? 0) * rec.portions,
      aisle: Aisle = isAisle(ing.aisle) ? ing.aisle : 'cupboard',
      name = ing.shop ?? ing.name,
      raw = u.raw as Record<string, unknown>,
      text = (k: string): string => (typeof raw[k] === 'string' ? (raw[k] as string) : '');
    if (u.kind === 'grams' || u.kind === 'ml' || u.kind === 'spoon' || u.kind === 'pinch' || u.kind === 'free') {
      // Weighed and measured foods: grams (spoons and pinches by their weight), or millilitres; summed and rounded
      // up to what is sold, merged with the same food from the ideas library.
      const unit = u.kind === 'ml' ? 'ml' : 'g',
        amount = u.kind === 'ml' ? a : cgNumber(u.gramsCg(a)),
        key = `${aisle}:${name}:${unit}`,
        had = sums.get(key);
      if (had) had.amount += amount;
      else sums.set(key, { key, name, amount, unit, aisle, tags: ingTags(name) });
      continue;
    }
    const kind = u.kind === 'pack' ? 'pack' : u.kind === 'piece' ? 'piece' : 'count',
      word = kind === 'pack' ? text('label') : text('word'),
      plural = kind === 'pack' ? text('label_plural') || pluralOf(word) : text('plural') || pluralOf(word),
      key = `${aisle}:${name}:${kind}:${word}`,
      had = parts.get(key);
    if (had) had.n += a;
    else parts.set(key, { aisle, name, kind, n: a, word, plural });
  }
  return true;
}

/** "420 g", "750 ml", "7", or "1½" (tins and the like come in halves). Grams over 1,000 read as kilograms. */
export function amountText(x: Pick<ShopItem, 'amount' | 'unit'>): string {
  if (x.unit === 'g' && x.amount >= 1000) return `${Math.round(x.amount / 100) / 10} kg`;
  if (x.unit === 'ml' && x.amount >= 1000) {
    const l = Math.round(x.amount / 100) / 10;
    return `${l} ${l === 1 ? 'litre' : 'litres'}`;
  }
  if (x.unit) return `${Math.round(x.amount)} ${x.unit}`;
  const whole = Math.floor(x.amount),
    half = x.amount - whole >= 0.25 && x.amount - whole < 0.75;
  const n = x.amount - whole >= 0.75 ? whole + 1 : whole;
  return half ? `${whole || ''}½` : String(n);
}

/** What to pick up in a shop (combined review, 14 Dec): grams and millilitres rounded up to an amount that is sold
 *  ("400 g", not "335 g"); counts up to whole ones, at least one (review r1 #11: 1.2 onions is 2, 0.2 is 1). */
export function buyText(x: Pick<ShopItem, 'amount' | 'unit' | 'buy'>): string {
  if (x.buy) return x.buy;
  if (!x.unit) return String(Math.max(1, Math.ceil(x.amount - 0.05)));
  const steps = x.unit === 'g' ? [50, 100, 150, 200, 250, 300, 400, 500, 750, 1000] : [100, 250, 500, 750, 1000];
  const up = steps.find((v) => v >= x.amount - 0.5) ?? Math.ceil(x.amount / 500) * 500;
  return amountText({ amount: up, unit: x.unit });
}
/** Things most kitchens have already (oil, salt, spices, stock): listed apart, at the end, so the list is what to buy. */
const STAPLE =
  /\b(\w+ oil|oil|salt|(black|white|ground) pepper|spices?|(ground )?(cumin|paprika|turmeric|cinnamon)|oregano|mixed herbs|dried (herbs|oregano|basil|thyme)|chilli flakes|garam masala|curry powder|(vegetable |chicken )?stock( cube)?s?|soy sauce|\w+ vinegar|vinegar|mustard|honey|(caster |brown )?sugar(?! snap)|(plain |self-raising )flour|baking powder)$/i;
export const isStaple = (name: string): boolean => STAPLE.test(name);

/** The list as plain text, for copying into notes or a message. */
export function listText(l: ShopList, name: (a: Aisle) => string): string {
  const out: string[] = [];
  for (const a of l.aisles) {
    const buy = a.items.filter((x) => !isStaple(x.name));
    if (!buy.length) continue;
    out.push(name(a.aisle));
    for (const x of buy) out.push(`- ${x.name}: ${buyText(x)}${x.rest ? ` (${x.rest.toLowerCase()})` : ''}`);
    out.push('');
  }
  // The staples, in one line, so the shared list is the whole list (review r1 #11).
  const have = l.aisles.flatMap((a) => a.items.filter((x) => isStaple(x.name)).map((x) => x.name));
  if (have.length) out.push(`You probably have: ${have.join(', ')}`, '');
  if (l.own.length) {
    out.push('Your own meals');
    for (const x of l.own) out.push(`- ${x.name}${x.times > 1 ? ` (×${x.times})` : ''}`);
  }
  return out.join('\n').trim();
}

/* ---------- ticks, kept on this phone ---------- */
/** Each tick kept, with the day it was made. Each lasts the seven days of the list it was made on, so the next days'
 *  lists (which cover most of the same days) keep it, and then it goes on its own (I-int r3 #5: one start day for
 *  all of them dropped a tick made on the list's last day the next morning). Ticks kept by the version before (one
 *  `from` day and a list of keys) count from that day. */
function kept(today: string): Map<string, string> {
  const v = readJson(SHOP),
    out = new Map<string, string>();
  const put = (k: unknown, on: unknown): void => {
    if (typeof k === 'string' && typeof on === 'string' && on <= today && addD(on, 6) >= today) out.set(k, on);
  };
  if (Array.isArray(v.keys)) for (const k of v.keys) put(k, v.from);
  else if (v.keys && typeof v.keys === 'object') for (const [k, on] of Object.entries(v.keys)) put(k, on);
  return out;
}
/** What has been ticked off, as the list for `today` shows it. */
export const shopTicks = (today: string): Set<string> => new Set(kept(today).keys());
/** Keeps the ticks: each one already kept from the day it was made, a new one from today. */
export function saveShopTicks(today: string, keys: Iterable<string>): void {
  const had = kept(today);
  lsPut(SHOP, JSON.stringify({ keys: Object.fromEntries([...keys].map((k) => [k, had.get(k) ?? today])) }));
}
/** Ticks or unticks one item on `today`'s list, from the ticks kept now (not a copy held on screen: one left open past
 *  midnight would save ticks that have since run out as made today, I-int r4 #5). Returns the ticks now kept. */
export function flipShopTick(today: string, k: string): Set<string> {
  const n = shopTicks(today);
  if (n.has(k)) n.delete(k);
  else n.add(k);
  saveShopTicks(today, n);
  return n;
}
