// Ingredient lists and steps for one size and number of portions: a TypeScript port of the kitchen repo's renderer
// (tools/scale.py). Step tokens are filled from the size, so no fixed amount is left in a method:
//   {ing:key}       the measure (without its note)        {ing:key*a/b}  a share of a piece, pack or spoon ingredient
//   {n:name}        a count from `counts` ("2 hollows")   {amt:name}     an amount from `amounts` (water)
//   {dish}          the dish

import { Parsed, TokenError } from './scale.ts';
import type { Ingredient, RecipeV2, Rendered, Size, Sizes } from './types.ts';
import { cgNumber, rhu, toCg, UnitError } from './units.ts';

const TOKEN_RE = /\{(?:(ing|n|amt):([a-z][a-z0-9_]*)(?:\*(\d+)\/(\d+))?|(dish))\}/g;
const ANY_BRACE_RE = /[{}]/;
const SHARE_KINDS = ['piece', 'pack', 'spoon'];

const parsed = (r: RecipeV2 | Parsed): Parsed => (r instanceof Parsed ? r : new Parsed(r));

/** A count for this size and number of portions, worked out for one portion and then times the portions. */
export function countValue(p: Parsed, name: string, amounts: Record<string, number>, portions: number): string {
  const c = p.counts.get(name);
  if (!c) throw new TokenError(`no count "${name}"`);
  const a = amounts[c.of] ?? 0;
  const one = c.per !== undefined ? a * c.per : Math.max(1, rhu(p.unit(c.of).gramsCg(a), toCg(c.each_g)));
  const n = one * portions;
  return `${n} ${n === 1 ? c.word : c.plural}`;
}

export function amountValue(
  p: Parsed,
  name: string,
  amounts: Record<string, number>,
  pct: number,
  portions: number,
): string {
  const am = p.amounts.get(name);
  if (!am) throw new TokenError(`no amount "${name}"`);
  const { u, of } = am;
  let a: number;
  const auth = p.authored();
  if (pct === 100 && p.keys.every((k) => amounts[k] === auth[k]) && Object.keys(amounts).length === p.keys.length)
    a = u.base;
  else if (of !== null) {
    const num = p.unit(of).gramsCg(amounts[of] ?? 0);
    const den = p.unit(of).gramsCg(p.unit(of).base);
    a = num === den ? u.base : u.scale(u.base, num, den);
  } else a = u.scale(u.base, pct, 100);
  return u.measure(a * portions);
}

/** The base amount for {ing:key*an/ad} when the ingredient's amount is a (portions included). */
export function shareAmount(p: Parsed, key: string, a: number, an: number, ad: number): number {
  const u = p.unit(key);
  if (!SHARE_KINDS.includes(u.kind))
    throw new UnitError(
      `{ing:${key}*${an}/${ad}}: only a piece, pack or spoon ingredient can be shared (this one is ${u.kind})`,
    );
  if (an <= 0 || ad <= 0) throw new UnitError(`{ing:${key}*${an}/${ad}} divides by 0`);
  if (u.kind === 'spoon') {
    if ((a * an) % ad)
      throw new UnitError(
        `{ing:${key}*${an}/${ad}} of ${u.measure(a, false)} is not a whole quarter teaspoon: a spoon share must be exact`,
      );
    return (a * an) / ad;
  }
  return u.scale(a, an, ad);
}

/** Every share token in the steps, by ingredient. */
export function stepShares(p: Parsed): Map<string, [number, number][]> {
  const out = new Map<string, [number, number][]>();
  for (const st of p.recipe.steps ?? [])
    for (const m of st.matchAll(TOKEN_RE))
      if (m[1] === 'ing' && m[3] !== undefined) {
        const key = m[2] as string;
        out.set(key, [...(out.get(key) ?? []), [Number(m[3]), Number(m[4])]]);
      }
  return out;
}

/** Shares of one ingredient must add up: to the whole when they are the whole, and to less when the steps say "the rest". */
export function shareProblems(p: Parsed, amounts: Record<string, number>, portions = 1): string[] {
  const out: string[] = [];
  for (const [key, shares] of stepShares(p)) {
    const a = (amounts[key] ?? 0) * portions;
    // The shares' sum as a fraction over the product of their denominators, compared with 1.
    let wn = 0,
      wd = 1;
    for (const [an, ad] of shares) [wn, wd] = [wn * ad + an * wd, wd * ad];
    const got = shares.reduce((s, [an, ad]) => s + shareAmount(p, key, a, an, ad), 0);
    const u = p.unit(key);
    if (wn > wd) out.push(`${key}: the shares add up to more than the whole`);
    else if (wn === wd && got !== a)
      out.push(`${key}: the shares add up to ${u.measure(got, false)}, not ${u.measure(a, false)}`);
    else if (wn < wd && got >= a)
      out.push(`${key}: the share is all of ${u.measure(a, false)}, leaving nothing for the rest`);
  }
  return out;
}

/** Fill a step's tokens for one size. Throws TokenError or UnitError on a token it can't fill. */
export function renderText(
  text: string,
  recipe: RecipeV2 | Parsed,
  amounts: Record<string, number>,
  pct = 100,
  portions = 1,
): string {
  const p = parsed(recipe);
  const out = text.replace(TOKEN_RE, (_m, kind?: string, key?: string, an?: string, ad?: string, dish?: string) => {
    if (dish) {
      if (p.dish === null) throw new TokenError('{dish} but the recipe has no dish');
      return p.dish;
    }
    const k = key as string;
    if (an !== undefined && kind !== 'ing')
      throw new UnitError(`{${kind}:${k}*${an}/${ad}}: only an {ing:...} token can take a share`);
    if (kind === 'ing') {
      const u = p.unit(k);
      let a = (amounts[k] ?? 0) * portions;
      if (an !== undefined) a = shareAmount(p, k, a, Number(an), Number(ad));
      return u.measure(a, false);
    }
    if (kind === 'n') return countValue(p, k, amounts, portions);
    return amountValue(p, k, amounts, pct, portions);
  });
  if (ANY_BRACE_RE.test(out)) throw new TokenError(`a token was not understood: "${text}"`);
  return out;
}

/** A rest line shows when a pack (or a piece of fruit, isCutFruit) is part-used; for other units, always, except an amount whose note names a pack it can
 *  count ("from a 400 g tin"), which shows it only when the amount leaves part of a pack (so not with "1 x 400 g tin"),
 *  and a weighed amount with a yield note ("drained; a 400 g tin gives about 240 g"), which shows it only when the
 *  amount isn't a whole number of yields (so not with 240 g). */
export function restShown(p: Parsed, key: string, amounts: Record<string, number>, portions = 1): boolean {
  const u = p.units.get(key);
  if (!u) return false;
  const a = (amounts[key] ?? 0) * portions;
  if (u.kind === 'pack' || isCutFruit(p, key)) return a % 12 !== 0;
  return u.partPack(a) ?? true;
}

/** A piece of fruit (a UK food code starting 14-), not a handful and with no prefix ("juice of", "zest of"): its rest
 *  line is about the cut fruit, so like a pack's it shows only when part of a fruit is left (the kitchen's
 *  tools/scale.py is_cut_fruit, batch 4, 23 Dec 2026). A handful leaves the bag part-used, and a juiced or zested
 *  fruit is left over whatever the amount. The code is the food's in a checked export (`food.code`), or `cofid` in the
 *  kitchen's own recipe files. */
export function isCutFruit(p: Parsed, key: string): boolean {
  const u = p.units.get(key);
  const ing = p.ings.get(key) as (Ingredient & { cofid?: unknown }) | undefined;
  const code = ing?.food?.code ?? ing?.cofid;
  return (
    u !== undefined &&
    u.kind === 'piece' &&
    typeof code === 'string' &&
    code.startsWith('14-') &&
    u.grid !== 6 &&
    !u.raw.prefix
  );
}

/** The ingredient list (with grams), the steps and the rest lines for one size and number of portions. */
export function render(recipe: RecipeV2 | Parsed, amounts: Record<string, number>, pct = 100, portions = 1): Rendered {
  const p = parsed(recipe);
  const r = p.recipe;
  const ingredients = p.keys.map((k) => {
    const a = (amounts[k] ?? 0) * portions;
    const u = p.unit(k);
    return { key: k, name: p.ings.get(k)?.name ?? '', measure: u.measure(a), grams: cgNumber(u.gramsCg(a)) };
  });
  const steps = (r.steps ?? []).map((s) => renderText(s, p, amounts, pct, portions));
  const restMap = r.rest ?? {};
  const rest = p.keys
    .filter((k) => Object.hasOwn(restMap, k) && restShown(p, k, amounts, portions))
    .map((k) => restMap[k] as string);
  return { pct, portions, ingredients, steps, rest };
}

/** A size's amounts by ingredient key. */
export const amountsOf = (s: Size): Record<string, number> =>
  Object.fromEntries(s.amounts.map((a) => [a.key, a.amount]));

/** The authored size for 1, 2 and 4 portions (those offered), and the smallest and largest stepper sizes for 1. */
export function previews(
  recipe: RecipeV2 | Parsed,
  sz: Sizes,
  portions: readonly number[] = [1, 2, 4],
): Record<string, Rendered> {
  const p = parsed(recipe);
  const st = sz.stepper;
  const auth = st[sz.authored_index] as Size,
    first = st[0] as Size,
    last = st[st.length - 1] as Size;
  const out: Record<string, Rendered> = {
    authored: render(p, amountsOf(auth), 100, 1),
    smallest: render(p, amountsOf(first), first.pct, 1),
    largest: render(p, amountsOf(last), last.pct, 1),
  };
  for (const n of [2, 4]) if (portions.includes(n)) out[`portions_${n}`] = render(p, amountsOf(auth), 100, n);
  return out;
}
