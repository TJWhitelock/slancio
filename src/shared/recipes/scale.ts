// The sizes a Slancio kitchen recipe can be scaled to, the nutrition of each, and which size a meal's aim picks: a
// TypeScript port of the kitchen repo's reference scaler (tools/scale.py) and its nutrition sums (tools/check.py).
// The rules (owner, 20 Dec 2026):
//  * A size is the recipe at a factor: 1, and every 0.05 from scale.min to scale.max (0.75 to 1.5 at most).
//  * Each ingredient is rounded in its own unit, half up, on whole numbers; factor 1 is the recipe exactly as written.
//  * A size is dropped if its salt is over 2.00 g, if it breaks the 2% rule, if a smaller size's protein is under the
//    kitchen's floor, or if its kcal is outside 0.75 to 1.50 times the authored kcal. The authored size always stays.
//  * Sizes with the same amounts are one size; the stepper keeps sizes at least 5% apart in kcal.

import {
  NUTRIENTS,
  type ChoiceReason,
  type CountSpec,
  type DropReason,
  type Evaluated,
  type Food,
  type FoodCell,
  type Ingredient,
  type Limit,
  type Nutrient,
  type NutrientEntry,
  type Nutrition,
  type RecipeV2,
  type Size,
  type Sizes,
} from './types.ts';
import {
  BASE,
  cgNumber,
  hundredths,
  KEY_RE,
  type Ratio,
  rAdd,
  ratio,
  rCmp,
  rInt,
  rMul,
  rRound,
  toCg,
  Unit,
  UnitError,
} from './units.ts';

export const SCALE_LO = 75,
  SCALE_HI = 150,
  FACTOR_STEP = 5;
/** The most salt any size may have, in hundredths of a gram. */
export const SALT_MAX_CG = 200;
/** Stepper: the next size has at least 5% more (or less) kcal than the last one kept. */
export const APART = 105;
/** "Sized for your meal" when within 10% of the aim. */
export const NEAR = 10;
export const KCAL_LO = 75,
  KCAL_HI = 150;
const LIMIT_ORDER: readonly DropReason[] = ['salt', 'rule2', 'protein', 'range'];
const ABOUT_KEYS: readonly Nutrient[] = ['kcal', 'protein', 'fat', 'carbohydrate'];
const FLOOR_KEYS: readonly Nutrient[] = ['fibre', 'saturates'];
/** Rounding per nutrient: kcal to 1, salt to 0.01, the rest to 0.1 (as steps per unit). */
const PER: Partial<Record<Nutrient, number>> = { kcal: 1, salt: 100 };
/** The most an unmeasured food could add per 100 g: pure fat for kcal, its own weight for grams. */
const CEILING: Partial<Record<Nutrient, Ratio>> = { kcal: rInt(900), salt: rInt(100) };
const DEFAULT_CEILING = rInt(100);

// --- a recipe's units, counts and amounts --------------------------------------------------------------------------

/** The parts of a v2 recipe the scaler needs, checked for shape. */
export class Parsed {
  readonly recipe: RecipeV2;
  readonly errors: string[] = [];
  readonly keys: string[] = [];
  readonly units = new Map<string, Unit>();
  readonly ings = new Map<string, Ingredient>();
  readonly counts = new Map<string, CountSpec>();
  readonly amounts = new Map<string, { u: Unit; of: string | null }>();
  readonly dish: string | null;
  lo = 100;
  hi = 100;

  constructor(recipe: RecipeV2) {
    this.recipe = recipe;
    const ings: unknown[] = Array.isArray(recipe.ingredients) ? recipe.ingredients : [];
    ings.forEach((raw, i) => {
      const err = this.addIngredient(raw, i);
      if (err) this.errors.push(err);
    });
    for (const [name, c] of Object.entries(isObj(recipe.counts) ? recipe.counts : {})) {
      const err = this.countProblem(name, c);
      if (err) this.errors.push(`counts.${name}: ${err}`);
      else this.counts.set(name, c);
    }
    for (const [name, a] of Object.entries(isObj(recipe.amounts) ? recipe.amounts : {})) {
      if (!KEY_RE.test(name)) {
        this.errors.push(`amounts: bad name "${name}"`);
        continue;
      }
      let u: Unit;
      try {
        u = new Unit(a, true);
      } catch (e) {
        this.errors.push(`amounts.${name}: ${msg(e)}`);
        continue;
      }
      const of = isObj(a) ? (a as Record<string, unknown>).of : undefined;
      if (of !== undefined && of !== null && !(typeof of === 'string' && this.units.has(of))) {
        this.errors.push(`amounts.${name}: of "${String(of)}" is not an ingredient key`);
        continue;
      }
      this.amounts.set(name, { u, of: typeof of === 'string' ? of : null });
    }
    const dish = recipe.dish;
    this.dish = isObj(dish) && typeof dish.text === 'string' ? dish.text : null;
    const sc = recipe.scale;
    if (isObj(sc)) {
      try {
        const lo = hundredths(sc.min),
          hi = hundredths(sc.max);
        this.lo = lo;
        this.hi = hi;
        if (!(SCALE_LO <= lo && lo <= 100 && 100 <= hi && hi <= SCALE_HI))
          this.errors.push('scale: min must be 0.75 to 1 and max 1 to 1.5');
        if (lo % FACTOR_STEP || hi % FACTOR_STEP) this.errors.push('scale: min and max must be multiples of 0.05');
      } catch (e) {
        this.errors.push(`scale: ${msg(e)}`);
      }
    }
  }

  private addIngredient(raw: unknown, i: number): string | null {
    const where = `ingredient ${i + 1}`;
    if (!isObj(raw)) return `${where} must be an object`;
    const ing = raw as unknown as Ingredient;
    const key = ing.key;
    if (typeof key !== 'string' || !KEY_RE.test(key))
      return `${where}: key must be lower-case letters, digits or _ (up to 24, starting with a letter)`;
    if (this.units.has(key)) return `${where}: key "${key}" is used twice`;
    try {
      this.units.set(key, new Unit(ing.unit));
    } catch (e) {
      return `${where} (${key}): ${msg(e)}`;
    }
    this.keys.push(key);
    this.ings.set(key, ing);
    return null;
  }

  private countProblem(name: string, c: unknown): string | null {
    if (!KEY_RE.test(name)) return 'bad name';
    if (!isObj(c)) return 'must be an object';
    const o = c as Record<string, unknown>;
    const extra = Object.keys(o)
      .filter((f) => !['of', 'per', 'each_g', 'word', 'plural'].includes(f))
      .sort();
    if (extra.length) return `unexpected field(s) ${extra.join(', ')}`;
    const of = o.of;
    if (typeof of !== 'string' || !this.units.has(of)) return `of "${String(of)}" is not an ingredient key`;
    for (const f of ['word', 'plural']) if (typeof o[f] !== 'string' || !(o[f] as string).trim()) return `needs ${f}`;
    const hasPer = Object.hasOwn(o, 'per'),
      hasEach = Object.hasOwn(o, 'each_g');
    if (hasPer === hasEach) return 'needs exactly one of per (for a count ingredient) or each_g';
    if (hasPer) {
      if (this.units.get(of)?.kind !== 'count') return 'per works only with a count ingredient';
      const p = o.per;
      if (typeof p !== 'number' || !Number.isSafeInteger(p) || p < 1) return 'per must be a whole number of 1 or more';
    } else {
      try {
        if (toCg(o.each_g) <= 0) return 'each_g must be more than 0';
      } catch (e) {
        return msg(e);
      }
    }
    return null;
  }

  unit(key: string): Unit {
    const u = this.units.get(key);
    if (!u) throw new TokenError(`no ingredient "${key}"`);
    return u;
  }

  authored(): Record<string, number> {
    return Object.fromEntries(this.keys.map((k) => [k, this.unit(k).base]));
  }

  scaled(pct: number): Record<string, number> {
    if (pct === 100) return this.authored();
    return Object.fromEntries(this.keys.map((k) => [k, this.unit(k).scale(this.unit(k).base, pct, 100)]));
  }

  gramsCg(amounts: Record<string, number>, portions = 1): number[] {
    return this.keys.map((k) => this.unit(k).gramsCg((amounts[k] ?? 0) * portions));
  }
}

/** A step token that names something the recipe doesn't have (Python's KeyError). */
export class TokenError extends Error {}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const msg = (e: unknown): string => (e instanceof Error ? e.message : String(e));

// --- nutrition (tools/check.py compute_nutrition, for one serving) -------------------------------------------------

type Cell = { kind: 'num' | 'trace' | 'N' | 'blank'; amount: Ratio | null };

/** A food's cell, strictly: a number, "Tr" (counted as 0), "N" or blank (never counted as 0). */
export function parseCell(cell: FoodCell | undefined): Cell {
  if (cell === null || cell === undefined) return { kind: 'blank', amount: null };
  if (typeof cell === 'number') {
    const r = ratio(cell);
    if (!r || r.n < 0n) throw new UnitError(`unexpected food value ${cell}`);
    return { kind: 'num', amount: r };
  }
  if (typeof cell !== 'string') throw new UnitError('unexpected food value');
  const t = cell.trim();
  if (t === '') return { kind: 'blank', amount: null };
  if (t === 'Tr') return { kind: 'trace', amount: rInt(0) };
  if (t === 'N') return { kind: 'N', amount: null };
  const r = ratio(t);
  if (!r) throw new UnitError(`unexpected food value "${t}"`);
  if (r.n < 0n) throw new UnitError(`negative food value "${t}"`);
  return { kind: 'num', amount: r };
}

/** A shown nutrient per 100 g; salt is sodium (mg) x 2.5 / 1000. */
function foodValue(f: Food, key: Nutrient): Cell {
  if (key === 'salt') {
    const na = parseCell(f.per_100g.sodium_mg);
    return na.amount ? { kind: na.kind, amount: rMul(na.amount, { n: 25n, d: 10000n }) } : na;
  }
  return parseCell(f.per_100g[key]);
}

/** Nutrition for one serving from each ingredient's grams (in centigrams, in ingredient order) and its food. */
export function computeNutrition(gramsCg: readonly number[], foods: readonly Food[]): Nutrition {
  if (gramsCg.length !== foods.length) throw new UnitError('every ingredient needs a food');
  const out = {} as Nutrition;
  for (const key of NUTRIENTS) {
    let known = rInt(0),
      couldAdd = rInt(0),
      unknown = false;
    foods.forEach((f, i) => {
      const g: Ratio = { n: BigInt(gramsCg[i] ?? 0), d: 10000n }; // centigrams / 100 g
      const v = foodValue(f, key);
      if (v.amount && (v.kind === 'num' || v.kind === 'trace')) known = rAdd(known, rMul(v.amount, g));
      else {
        couldAdd = rAdd(couldAdd, rMul(CEILING[key] ?? DEFAULT_CEILING, g));
        unknown = true;
      }
    });
    const per = PER[key] ?? 10;
    const knownPs = rRound(known, per) / per;
    const e: NutrientEntry = { value: knownPs, unit: key === 'kcal' ? 'kcal' : 'g', status: 'known' };
    if (unknown) {
      if (FLOOR_KEYS.includes(key)) {
        Object.assign(e, { value: null, status: 'at least', at_least: knownPs, floor: true });
      } else {
        e.known_part = knownPs;
        e.unknown_could_add_up_to = rRound(couldAdd, per) / per;
        e.status = 'unknown';
        if (ABOUT_KEYS.includes(key)) {
          const positive = known.n > 0n;
          // The share of the known part, in hundredths of a percent, half up.
          e.unknown_share_of_known = positive
            ? rRound({ n: couldAdd.n * known.d, d: couldAdd.d * known.n }, 10000) / 100
            : null;
          // At most 2%: could add <= known x 0.02, compared exactly.
          if (positive && rCmp(rMul(couldAdd, rInt(50)), known) <= 0) {
            e.status = 'about';
            e.about = true;
          } else e.value = null;
        } else e.value = null;
      }
    }
    out[key] = e;
  }
  return out;
}

/** A nutritionFn for sizes(): each ingredient's food (export bodies carry it as ingredient.food). */
export const nutritionFor =
  (foods: readonly Food[]) =>
  (gramsCg: readonly number[]): Nutrition =>
    computeNutrition(gramsCg, foods);

// --- sizes ---------------------------------------------------------------------------------------------------------

/** The known figure: the value, or the known part ("about"), or the floor ("at least"). */
export const known = (e: NutrientEntry): number | null => e.value ?? e.known_part ?? e.at_least ?? null;
const cg = (x: number): number => Math.round(x * 100);

/** The salt judged against 2 g, in hundredths: the value, or the known part plus the most the unknown could add. */
export function saltMostCg(n: Nutrition): number {
  const e = n.salt;
  if (e.value !== null) return cg(e.value);
  return cg(e.known_part ?? 0) + cg(e.unknown_could_add_up_to ?? 0);
}

/** Why a size is dropped. The protein floor only stops sizes smaller than the authored one. */
export function dropReasons(n: Nutrition, floorG: number | null, pct: number, authKcal: number | null): DropReason[] {
  const out: DropReason[] = [];
  if (saltMostCg(n) > SALT_MAX_CG) out.push('salt');
  if (ABOUT_KEYS.some((k) => n[k].status === 'unknown')) out.push('rule2');
  if (pct < 100 && floorG !== null) {
    const p = known(n.protein);
    const fr = ratio(floorG);
    const pr = p === null ? null : ratio(p);
    if (!pr || !fr || rCmp(pr, fr) < 0) out.push('protein');
  }
  const kc = known(n.kcal);
  if (authKcal && kc !== null && !(KCAL_LO * authKcal <= kc * 100 && kc * 100 <= KCAL_HI * authKcal)) out.push('range');
  return out;
}

function sizeRecord(p: Parsed, amounts: Record<string, number>, pct: number, n: Nutrition, authored: boolean): Size {
  return {
    pct,
    authored,
    kcal: known(n.kcal),
    protein: known(n.protein),
    salt_most_cg: saltMostCg(n),
    amounts: p.keys.map((k) => {
      const u = p.unit(k),
        a = amounts[k] ?? 0;
      return { key: k, amount: a, base: BASE[u.kind], grams: cgNumber(u.gramsCg(a)), measure: u.measure(a) };
    }),
    nutrition: n,
  };
}

/** All the sizes of a recipe. nutritionFn(grams in centigrams, in ingredient order) gives a size's nutrition. */
export function sizes(
  recipe: RecipeV2 | Parsed,
  nutritionFn: (gramsCg: readonly number[]) => Nutrition,
  floorG: number | null,
): Sizes {
  const p = recipe instanceof Parsed ? recipe : new Parsed(recipe);
  if (p.errors.length) throw new UnitError(p.errors.join('; '));
  const factors = [100];
  for (let f = p.lo; f <= p.hi; f += FACTOR_STEP) if (f !== 100) factors.push(f);
  const seen = new Map<string, number>();
  const evaluated: Evaluated[] = [];
  const kept: Size[] = [];
  let authKcal: number | null = null;
  for (const pct of factors) {
    const amounts = p.scaled(pct);
    const ident = p.keys.map((k) => amounts[k]).join(',');
    const same = seen.get(ident);
    if (same !== undefined) {
      evaluated.push({ pct, result: 'same', same_as: same });
      continue;
    }
    seen.set(ident, pct);
    const n = nutritionFn(p.gramsCg(amounts));
    const authored = pct === 100;
    if (authored) authKcal = known(n.kcal);
    const reasons = dropReasons(n, floorG, pct, authKcal);
    const rec = sizeRecord(p, amounts, pct, n, authored);
    const brief = { kcal: rec.kcal, protein: rec.protein, salt_most_cg: rec.salt_most_cg };
    if (reasons.length && !authored) {
      evaluated.push({ pct, result: 'dropped', reasons, ...brief });
      continue;
    }
    evaluated.push({ pct, result: 'kept', ...brief });
    kept.push(rec);
  }
  evaluated.sort((a, b) => a.pct - b.pct);
  kept.sort((a, b) => a.pct - b.pct);
  const auth = kept.find((s) => s.authored) as Size;
  const stepper: Size[] = [auth];
  let last = auth.kcal;
  for (const s of kept.filter((x) => x.pct > 100))
    if (s.kcal !== null && last !== null && s.kcal * 100 >= last * APART) {
      stepper.push(s);
      last = s.kcal;
    }
  last = auth.kcal;
  for (const s of kept.filter((x) => x.pct < 100).sort((a, b) => b.pct - a.pct))
    if (s.kcal !== null && last !== null && s.kcal * APART <= last * 100) {
      stepper.unshift(s);
      last = s.kcal;
    }
  for (const e of evaluated) if (e.result === 'kept' && !stepper.some((s) => s.pct === e.pct)) e.result = 'close';
  const first = stepper[0] as Size,
    end = stepper[stepper.length - 1] as Size;
  const limits: Sizes['limits'] =
    p.lo === 100 && p.hi === 100
      ? { up: 'fixed', down: 'fixed' }
      : { up: limitAt(evaluated, end.pct, true), down: limitAt(evaluated, first.pct, false) };
  return {
    floor_g: floorG,
    scale: { min: p.lo, max: p.hi },
    stepper,
    authored_index: stepper.indexOf(auth),
    limits,
    evaluated,
  };
}

function limitAt(evaluated: readonly Evaluated[], edge: number, up: boolean): Limit {
  const beyond = evaluated
    .filter((e) => (up ? e.pct > edge : e.pct < edge))
    .sort((a, b) => (up ? a.pct - b.pct : b.pct - a.pct));
  for (const e of beyond) if (e.result === 'dropped') for (const r of LIMIT_ORDER) if (e.reasons?.includes(r)) return r;
  return up ? 'max' : 'min';
}

/** x times `per`, cut to a whole number toward zero (Python's int(Decimal(str(x)) * per)). */
function truncTimes(x: number, per: number): number {
  const r = ratio(x);
  if (!r) throw new UnitError('aim must be a number');
  const n = r.n * BigInt(per);
  return Number(n / r.d);
}

/**
 * The stepper size nearest the aim: whole kcal, or protein grams (compared in tenths of a gram). A tie goes to the
 * authored size, then the smaller. Returns [index, reason].
 */
export function choose(sz: Sizes, aim: number, by: 'kcal' | 'protein' = 'kcal'): [number, ChoiceReason] {
  const st = sz.stepper;
  if (sz.limits.up === 'fixed') return [sz.authored_index, 'fixed'];
  const vals = st.map((s) => {
    const v = by === 'kcal' ? s.kcal : s.protein;
    if (v === null) throw new UnitError(`a size has no ${by} figure`);
    return by === 'kcal' ? v : truncTimes(v, 10);
  });
  const target = by === 'kcal' ? Math.trunc(aim) : truncTimes(aim, 10);
  const rank = (i: number): [number, number, number] => [
    Math.abs((vals[i] as number) - target),
    st[i]?.authored ? 0 : 1,
    vals[i] as number,
  ];
  let best = 0;
  for (let i = 1; i < st.length; i++) {
    const a = rank(i),
      b = rank(best);
    if (a[0] < b[0] || (a[0] === b[0] && (a[1] < b[1] || (a[1] === b[1] && a[2] < b[2])))) best = i;
  }
  const v = vals[best] as number;
  if (Math.abs(v - target) * NEAR <= target) return [best, 'sized'];
  if (target > v && best === st.length - 1) return [best, `up:${sz.limits.up}`];
  if (target < v && best === 0) return [best, `down:${sz.limits.down}`];
  return [best, 'closest'];
}
