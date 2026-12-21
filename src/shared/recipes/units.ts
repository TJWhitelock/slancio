// Units, exact numbers and measure words for Slancio kitchen recipes: a TypeScript port of the kitchen repo's
// reference scaler (tools/scale.py). Every amount is a whole number in its unit's base (see BASE), and every rounding
// is done on whole numbers, half up, so the app and the Python scaler give the same answers to the hundredth.

import type { Base, RawUnit, UnitKind } from './types.ts';

export class UnitError extends Error {}

export const KINDS: readonly UnitKind[] = ['count', 'piece', 'pack', 'spoon', 'pinch', 'grams', 'ml', 'free'];
export const AMOUNT_KINDS: readonly UnitKind[] = ['ml', 'spoon'];
export const BASE: Record<UnitKind, Base> = {
  count: 'item',
  piece: 'twelfth',
  pack: 'twelfth',
  spoon: 'quarter_tsp',
  grams: 'cg',
  ml: 'ml',
  pinch: 'fixed',
  free: 'fixed',
};
export const QUALIFIERS = ['level', 'heaped', 'generous'] as const;
export const KEY_RE = /^[a-z][a-z0-9_]{0,23}$/;

/** a / b rounded half up, for whole numbers a >= 0 and b > 0. */
export function rhu(a: number, b: number): number {
  if (!(b > 0) || a < 0 || !Number.isSafeInteger(a) || !Number.isSafeInteger(b))
    throw new RangeError('rhu needs whole numbers a >= 0 and b > 0');
  return Math.floor((2 * a + b) / (2 * b));
}

// --- exact decimals ------------------------------------------------------------------------------------------------

/** An exact fraction n / d (d > 0), on big integers. */
export interface Ratio {
  n: bigint;
  d: bigint;
}
const DEC_RE = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/;

/** A number (or decimal text) as an exact fraction of its decimal form: 0.1 is 1/10, as Python's Decimal(str(x)). */
export function ratio(x: number | string): Ratio | null {
  if (typeof x === 'number' && !Number.isFinite(x)) return null;
  const m = DEC_RE.exec(String(x).trim());
  if (!m) return null;
  const whole = m[2] ?? '',
    frac = m[3] ?? '';
  if (whole === '' && frac === '') return null;
  const exp = Number(m[4] ?? '0') - frac.length;
  if (Math.abs(exp) > 400) return null;
  let n = BigInt(whole + frac || '0');
  if (m[1] === '-') n = -n;
  return exp >= 0 ? { n: n * 10n ** BigInt(exp), d: 1n } : { n, d: 10n ** BigInt(-exp) };
}
export const rAdd = (a: Ratio, b: Ratio): Ratio => ({ n: a.n * b.d + b.n * a.d, d: a.d * b.d });
export const rMul = (a: Ratio, b: Ratio): Ratio => ({ n: a.n * b.n, d: a.d * b.d });
export const rInt = (n: number | bigint): Ratio => ({ n: BigInt(n), d: 1n });
/** -1, 0 or 1 as a is less than, equal to or more than b. */
export const rCmp = (a: Ratio, b: Ratio): number => {
  const l = a.n * b.d,
    r = b.n * a.d;
  return l < r ? -1 : l > r ? 1 : 0;
};
/** a (>= 0) times `per`, rounded half up to a whole number: per 1 rounds to units, per 100 to hundredths. */
export function rRound(a: Ratio, per: number): number {
  if (a.n < 0n) throw new RangeError('rRound needs a value of 0 or more');
  const p = BigInt(per);
  return Number((2n * a.n * p + a.d) / (2n * a.d));
}
/** a times `per`, if that is a whole number, else null. */
export function rWhole(a: Ratio, per: number): number | null {
  const n = a.n * BigInt(per);
  return n % a.d === 0n ? Number(n / a.d) : null;
}

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isInt = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x);

function num(x: unknown, what: string): number {
  if (!isNum(x)) throw new UnitError(`${what} must be a number`);
  return x;
}

/** A number of grams as whole centigrams, exactly (or UnitError). */
export function toCg(x: unknown): number {
  if (!isNum(x)) throw new UnitError(`not a number: ${String(x)}`);
  const r = ratio(x);
  const c = r && rWhole(r, 100);
  if (c === null || c === undefined || !Number.isSafeInteger(c)) throw new UnitError(`${x} g is finer than 0.01 g`);
  return c;
}

/** A factor such as 0.75 in whole hundredths (75), or UnitError. */
export function hundredths(x: unknown): number {
  if (!isNum(x)) throw new UnitError('must be a number');
  const r = ratio(x);
  const h = r && rWhole(r, 100);
  if (h === null || h === undefined) throw new UnitError(`${x} is finer than 0.01`);
  return h;
}

/** Centigrams as text: 15000 is "150", 750 is "7.5", 25 is "0.25". */
export function cgText(c: number): string {
  const neg = c < 0;
  const a = Math.abs(c);
  const whole = Math.floor(a / 100),
    rem = a % 100;
  const frac = rem === 0 ? '' : `.${String(rem).padStart(2, '0').replace(/0$/, '')}`;
  return `${neg ? '-' : ''}${whole}${frac}`;
}

/** Centigrams as a number of grams (the nearest double to the exact value, as Python's float(Decimal(c) / 100)). */
export const cgNumber = (c: number): number => c / 100;

const gcd = (a: number, b: number): number => (b === 0 ? Math.abs(a) : gcd(b, a % b));

/** n/d as "2", "3/4" or "1 1/2". */
export function fracText(n: number, d: number): string {
  const g = gcd(n, d) || 1;
  const nn = n / g,
    dd = d / g;
  const whole = Math.floor(nn / dd),
    rem = nn % dd;
  if (rem === 0) return String(whole);
  const part = `${rem}/${dd}`;
  return whole ? `${whole} ${part}` : part;
}

export function article(word: string): string {
  const w = word.trim();
  if (!w) return 'a';
  const c = (w[0] ?? '').toLowerCase();
  return 'aeiou'.includes(c) || c === '8' ? 'an' : 'a';
}

const SHARE_WORDS: Record<number, string> = {
  3: 'a quarter of',
  4: 'a third of',
  6: 'half',
  8: 'two-thirds of',
  9: 'three-quarters of',
};

export function shareWords(tw: number, word: string, plural: string): string {
  const whole = Math.floor(tw / 12),
    rem = tw % 12;
  if (whole === 0) return `${SHARE_WORDS[rem] ?? `${fracText(rem, 12)} of`} ${article(word)} ${word}`;
  if (rem === 0) return `${whole} ${whole === 1 ? word : plural}`;
  return `${fracText(tw, 12)} ${plural}`;
}

export const pluralOf = (label: string): string => (/(ch|sh|s|x)$/.test(label) ? `${label}es` : `${label}s`);

const SHARE_RE = /^\s*(?:(\d+)\s+)?(\d+)(?:\/(\d+))?\s*$/;

/** "1/2", "1", "3/2", "1 1/2" as twelfths, on a quarter or third grid. */
export function parseShare(s: unknown): number {
  if (typeof s !== 'string') throw new UnitError('share must be a string such as "1/2"');
  const m = SHARE_RE.exec(s);
  if (!m) throw new UnitError(`share "${s}" is not a fraction like "1/2" or "1 1/2"`);
  const whole = Number(m[1] ?? 0),
    num = Number(m[2]),
    den = Number(m[3] ?? 1);
  if (den === 0) throw new UnitError(`share "${s}" divides by 0`);
  if (m[1] !== undefined && m[3] === undefined) throw new UnitError(`share "${s}" is not a fraction`);
  const top = (whole * den + num) * 12;
  if (top % den !== 0 || top <= 0) throw new UnitError(`share ${s} must be a whole number of quarters or thirds`);
  const tw = top / den;
  if (tw % 3 && tw % 4) throw new UnitError(`share ${s} must be a whole number of quarters or thirds`);
  return tw;
}

const ALLOWED_FIELDS: Record<UnitKind, readonly string[]> = {
  count: ['kind', 'n', 'each_g', 'g', 'word', 'plural', 'one', 'note', 'approx'],
  piece: ['kind', 'share', 'piece_g', 'word', 'plural', 'one', 'note', 'approx', 'prefix'],
  pack: ['kind', 'share', 'pack_g', 'label', 'label_plural', 'note'],
  spoon: ['kind', 'spoon', 'n', 'g_per_tsp', 'g_per_tbsp', 'g', 'qualifier', 'note'],
  pinch: ['kind', 'g'],
  grams: ['kind', 'g', 'note', 'approx'],
  ml: ['kind', 'ml', 'g_per_100ml', 'note'],
  free: ['kind', 'text', 'g'],
};
const AMOUNT_FIELDS: Partial<Record<UnitKind, readonly string[]>> = {
  ml: ['kind', 'ml', 'of'],
  spoon: ['kind', 'spoon', 'n', 'of'],
};
/** The fields a unit of each kind may have (the import check uses these too). */
export const unitFields = (kind: UnitKind, amount = false): readonly string[] =>
  (amount ? AMOUNT_FIELDS[kind] : ALLOWED_FIELDS[kind]) ?? [];

const has = (o: object, k: string): boolean => Object.hasOwn(o, k);

function text(u: RawUnit, k: string): string {
  const v = u[k];
  if (typeof v !== 'string' || !v.trim()) throw new UnitError(`${u.kind} needs "${k}" (text)`);
  return v;
}

/** A parsed unit: its kind, the authored amount in base units, and grams per base unit (cgNum / cgDen centigrams). */
export class Unit {
  readonly raw: RawUnit;
  readonly kind: UnitKind;
  readonly base: number;
  readonly cgNum: number;
  readonly cgDen: number;
  /** Piece and pack: 3 (quarters, in twelfths) or 4 (thirds). */
  readonly grid: number;

  constructor(raw: unknown, amount = false) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new UnitError('unit must be an object');
    const u = raw as RawUnit;
    this.raw = u;
    const kinds = amount ? AMOUNT_KINDS : KINDS;
    if (!kinds.includes(u.kind as UnitKind)) throw new UnitError(`unit kind must be one of ${kinds.join(', ')}`);
    const k = u.kind as UnitKind;
    this.kind = k;
    const allowed = unitFields(k, amount);
    const extra = Object.keys(u)
      .filter((f) => !allowed.includes(f))
      .sort();
    if (extra.length) throw new UnitError(`${k} unit: unexpected field(s) ${extra.join(', ')}`);
    let base = 0,
      cgNum = 0,
      cgDen = 1,
      grid = 0;
    if (k === 'count') {
      const n = u.n;
      if (!isInt(n) || n < 1) throw new UnitError('count needs n, a whole number of 1 or more');
      base = n;
      if (has(u, 'each_g') === has(u, 'g')) throw new UnitError('count needs exactly one of each_g or g');
      if (has(u, 'each_g')) cgNum = toCg(num(u.each_g, 'each_g'));
      else [cgNum, cgDen] = [toCg(num(u.g, 'g')), n];
      text(u, 'word');
      text(u, 'plural');
    } else if (k === 'piece' || k === 'pack') {
      base = parseShare(u.share);
      grid = base % 3 ? 4 : 3;
      const g = k === 'piece' ? u.piece_g : u.pack_g;
      [cgNum, cgDen] = [toCg(num(g, 'piece_g/pack_g')), 12];
      if (k === 'piece') {
        text(u, 'word');
        text(u, 'plural');
      } else text(u, 'label');
    } else if (k === 'spoon') {
      const sp = u.spoon;
      if (sp !== 'tsp' && sp !== 'tbsp') throw new UnitError('spoon must be "tsp" or "tbsp"');
      const n = num(u.n, 'spoon n');
      const r = ratio(n);
      const q = r && rWhole(r, sp === 'tsp' ? 4 : 12);
      if (q === null || q === undefined || q <= 0)
        throw new UnitError(`spoon n must be a whole number of quarter teaspoons (${n} ${sp})`);
      base = q;
      if (!amount) {
        const given = ['g_per_tsp', 'g_per_tbsp', 'g'].filter((f) => has(u, f));
        if (given.length !== 1)
          throw new UnitError('spoon needs exactly one of g_per_tsp, g_per_tbsp or g (what n spoons weigh)');
        if (given[0] === 'g_per_tsp') [cgNum, cgDen] = [toCg(num(u.g_per_tsp, 'g_per_tsp')), 4];
        else if (given[0] === 'g_per_tbsp') [cgNum, cgDen] = [toCg(num(u.g_per_tbsp, 'g_per_tbsp')), 12];
        else [cgNum, cgDen] = [toCg(num(u.g, 'g')), base];
        if (u.qualifier !== undefined && u.qualifier !== null && !QUALIFIERS.includes(u.qualifier as 'level'))
          throw new UnitError(`qualifier must be one of ${QUALIFIERS.join(', ')}`);
      }
    } else if (k === 'grams') {
      base = toCg(num(u.g, 'g'));
      cgNum = 1;
    } else if (k === 'ml') {
      const ml = u.ml;
      if (!isInt(ml) || ml < 1) throw new UnitError('ml needs ml, a whole number of 1 or more');
      base = ml;
      if (!amount) [cgNum, cgDen] = [toCg(num(u.g_per_100ml, 'g_per_100ml')), 100];
    } else {
      base = 1;
      cgNum = toCg(num(u.g, 'g'));
      if (k === 'free') text(u, 'text');
    }
    if (!amount && cgNum <= 0) throw new UnitError(`${k} unit: grams must be more than 0`);
    for (const f of ['note', 'one', 'prefix', 'label_plural'])
      if (has(u, f) && (typeof u[f] !== 'string' || !(u[f] as string).trim())) throw new UnitError(`${f} must be text`);
    if (has(u, 'approx') && typeof u.approx !== 'boolean') throw new UnitError('approx must be true or false');
    this.base = base;
    this.cgNum = cgNum;
    this.cgDen = cgDen;
    this.grid = grid;
  }

  /** Centigrams for base amount a, rounded half up to whole centigrams. */
  gramsCg(a: number): number {
    return rhu(a * this.cgNum, this.cgDen);
  }

  /** Base amount a times num/den, rounded on this unit's grid. */
  scale(a: number, n: number, den: number): number {
    const k = this.kind;
    if (k === 'pinch' || k === 'free') return a;
    const x = a * n;
    if (k === 'count') return Math.max(1, rhu(x, den));
    if (k === 'piece' || k === 'pack') return this.grid * Math.max(1, rhu(x, this.grid * den));
    if (k === 'spoon') return x >= 12 * den ? 6 * rhu(x, 6 * den) : Math.max(1, rhu(x, den));
    if (k === 'grams') {
      const step = x < 2000 * den ? 100 : x < 10000 * den ? 500 : 1000;
      return Math.max(100, step * rhu(x, step * den));
    }
    const step = x < 100 * den ? 5 : 10;
    return Math.max(step, step * rhu(x, step * den));
  }

  /** The measure text for base amount a (portions included). Step tokens leave the note out. */
  measure(a: number, note = true): string {
    const u = this.raw,
      k = this.kind;
    const s = (f: string): string => (typeof u[f] === 'string' ? (u[f] as string) : '');
    let t: string;
    if (k === 'count') {
      t = a === 1 && s('one') ? s('one') : `${a} ${a === 1 ? s('word') : s('plural')}`;
      if (u.approx) t = `about ${t}`;
    } else if (k === 'piece') {
      t = a === 12 && s('one') ? s('one') : shareWords(a, s('word'), s('plural'));
      if (u.approx) t = `about ${t}`;
      if (s('prefix')) t = `${s('prefix')} ${t}`;
    } else if (k === 'pack') {
      const label = s('label');
      const plural = s('label_plural') || pluralOf(label);
      const whole = Math.floor(a / 12),
        rem = a % 12;
      if (whole === 0) t = shareWords(a, label, plural);
      else if (rem === 0 && whole === 1) t = `1 x ${label}`;
      else t = `${fracText(a, 12)} x ${plural}`;
    } else if (k === 'spoon') {
      const tbsp = a % 6 === 0 && (a >= 12 || u.spoon === 'tbsp');
      const n = tbsp ? fracText(a, 12) : fracText(a, 4),
        word = tbsp ? 'tbsp' : 'tsp';
      const ql = s('qualifier');
      t = ql === 'generous' ? `a generous ${n} ${word}` : ql ? `${n} ${ql} ${word}` : `${n} ${word}`;
    } else if (k === 'grams') {
      t = `${cgText(a)} g`;
      if (u.approx) t = `about ${t}`;
    } else if (k === 'ml') t = `${a} ml`;
    else if (k === 'pinch') t = a === 1 ? 'a pinch' : `a pinch (x${a})`;
    else t = a === 1 ? s('text') : `${s('text')} (x${a})`;
    if (note && s('note')) t += ` (${s('note')})`;
    return t;
  }
}
