// Your own colour (owner, 15 Dec; Fable's review of the colours plan): one hue, and the app works out the shades.
// The hue goes through OKLCH (a colour space where lightness reads evenly across hues), then each mode's shade is the
// most colourful one that keeps text and buttons readable (4.5:1) on the page, on cards and on the soft rows. Only
// whole-number hues are stored; every colour here is made in code, so nothing typed or synced can become CSS.

/** The presets made from a hue (Berry and Sage keep their hand-made palettes). */
export const TINT_PRESETS = { blue: 245, violet: 300, rose: 5, graphite: 285 } as const;
export type TintPreset = keyof typeof TINT_PRESETS;
/** A stored tint: a preset's name, or `h` and a hue on the strip ("h210"). */
export type Tint = TintPreset | `h${number}`;

const isPreset = (v: string): v is TintPreset => Object.hasOwn(TINT_PRESETS, v);
/** A tint as stored, or undefined for anything else (old apps, junk, an attempt at CSS). */
export function cleanTint(v: unknown): Tint | undefined {
  if (typeof v !== 'string') return undefined;
  if (isPreset(v)) return v;
  const m = /^h(\d{1,3})$/.exec(v);
  if (!m) return undefined;
  const h = Number(m[1]);
  return strip().includes(h) ? (`h${h}` as Tint) : undefined;
}
let STRIP: number[] | null = null;
/** The hues on offer (worked out once). */
export const strip = (): number[] => {
  STRIP ??= stripHues();
  return STRIP;
};
export const tintHue = (t: Tint): number => (isPreset(t) ? TINT_PRESETS[t] : Number(t.slice(1)));
const grey = (t: Tint): boolean => t === 'graphite';

import { LOOKS } from './defaults.ts';

// ---- colour maths ----
type RGB = [number, number, number];
const lin = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const gam = (v: number): number => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
/** OKLCH to linear sRGB (Björn Ottosson's OKLab). */
function oklchLinear(L: number, C: number, h: number): RGB {
  const a = C * Math.cos((h * Math.PI) / 180),
    b = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3,
    m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3,
    s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}
const inGamut = (c: RGB): boolean => c.every((v) => v >= -0.0005 && v <= 1.0005);
/** The colour as #rrggbb: chroma lowered until it fits on a screen. */
export function oklchHex(L: number, C: number, h: number): string {
  let c = C,
    rgb = oklchLinear(L, c, h);
  while (!inGamut(rgb) && c > 0) {
    c = Math.max(0, c - 0.005);
    rgb = oklchLinear(L, c, h);
  }
  return `#${rgb
    .map((v) =>
      Math.round(Math.min(1, Math.max(0, gam(Math.min(1, Math.max(0, v))))) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}
/** A #rrggbb colour's OKLCH hue in degrees. */
export function hexHue(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => lin(Number.parseInt(hex.slice(i, i + 2), 16) / 255)) as RGB;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b),
    m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
    s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360;
}
function lum(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => lin(Number.parseInt(hex.slice(i, i + 2), 16) / 255)) as RGB;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}
const gap = (a: number, b: number): number => {
  const d = Math.abs(a - b) % 360;
  return Math.min(d, 360 - d);
};

// ---- the shades ----
/** Comfortably over 4.5:1, so rounding to #rrggbb never lands under it. */
const MIN = 4.6;
export type TintTokens = {
  accent: string;
  'accent-ink': string;
  'accent-soft': string;
  good?: string;
  'good-soft'?: string;
};
/** Done's colour for a green accent: teal, as Sage has, so a ticked row never looks like the accent (F r1a #5). */
const TEAL = { light: { good: '#0a6b7a', 'good-soft': '#dcedf0' }, dark: { good: '#4cc9dc', 'good-soft': '#13353b' } };

/**
 * The accent colours for a tint in one mode, over that mode's page (`bg`) and cards (`surface`). Light: a dark,
 * colourful accent under white text, on a pale tint. Dark: a light accent under near-black text, on a deep tint.
 */
export function tintTokens(t: Tint, dark: boolean, base: Record<string, string>): TintTokens {
  const bg = base.bg ?? '',
    surface = base.surface ?? '',
    // Pressed tonal buttons put accent text on fill-2 (review S3).
    fill2 = base['fill-2'] ?? '',
    good = base.good ?? '';
  const h = tintHue(t),
    C = grey(t) ? 0.014 : 0.15;
  let out: TintTokens | null = null;
  if (!dark) {
    const soft = oklchHex(0.945, grey(t) ? 0.006 : 0.03, h);
    for (let L = 0.62; L >= 0.2 && !out; L -= 0.005) {
      const a = oklchHex(L, C, h);
      if (
        contrast('#ffffff', a) >= MIN &&
        contrast(a, bg) >= MIN &&
        contrast(a, surface) >= MIN &&
        contrast(a, fill2) >= MIN &&
        contrast(a, soft) >= MIN
      )
        out = { accent: a, 'accent-ink': '#ffffff', 'accent-soft': soft };
    }
  } else {
    const soft = oklchHex(0.3, grey(t) ? 0.008 : 0.05, h),
      ink = oklchHex(0.2, grey(t) ? 0.01 : 0.05, h);
    for (let L = 0.7; L <= 0.95 && !out; L += 0.005) {
      const a = oklchHex(L, C * 0.85, h);
      if (
        contrast(ink, a) >= MIN &&
        contrast(a, bg) >= MIN &&
        contrast(a, surface) >= MIN &&
        contrast(a, fill2) >= MIN &&
        contrast(a, soft) >= MIN
      )
        out = { accent: a, 'accent-ink': ink, 'accent-soft': soft };
    }
  }
  // Every hue finds a shade (tested); this keeps types honest.
  const res =
    out ??
    (dark
      ? { accent: '#f4f2f7', 'accent-ink': '#17151a', 'accent-soft': '#2e2b35' }
      : { accent: '#17151a', 'accent-ink': '#ffffff', 'accent-soft': '#efece5' });
  // A green accent: done turns teal, so ticks and the accent never look alike.
  if (grey(t)) return res;
  const teal = TEAL[dark ? 'dark' : 'light'],
    ah = hexHue(res.accent);
  return gap(ah, hexHue(good)) < 35 && gap(ah, hexHue(teal.good)) > gap(ah, hexHue(good)) ? { ...res, ...teal } : res;
}

// ---- the strip ----
/** The hues offered on the strip: every 15°, less those within 20° of the warning and error colours (a button in
 *  them would read as a warning), and the few where no done colour can be told apart from the accent. Silently: they
 *  are simply not on the strip. `light` and `dark` are the base palettes (Berry and Night). */
export function stripHues(
  light: Record<string, string> = LOOKS.berry.tokens,
  dark: Record<string, string> = LOOKS.night.tokens,
): number[] {
  // The error and warning colours in both modes (review S4: dark's warn sits at another hue).
  const away = [light.bad, light.warn, dark.bad, dark.warn].map((c) => hexHue(c ?? ''));
  const apart = (h: number, M: Record<string, string>, d: boolean): boolean => {
    const k = tintTokens(`h${h}` as Tint, d, M);
    return gap(hexHue(k.accent), hexHue(k.good ?? M.good ?? '')) >= 35;
  };
  const out: number[] = [];
  for (let h = 0; h < 360; h += 15)
    if (away.every((x) => gap(h, x) >= 20) && apart(h, light, false) && apart(h, dark, true)) out.push(h);
  return out;
}
