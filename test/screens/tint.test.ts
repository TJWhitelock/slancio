// Your own colour and the new presets (owner, 15 Dec; Fable's colours review): every hue on offer stays readable in
// light and dark, and nothing stored can become CSS.
import { describe, expect, it } from 'vitest';
import { LOOKS } from '../../src/shared/model/defaults.ts';
import {
  cleanTint,
  contrast,
  hexHue,
  oklchHex,
  stripHues,
  TINT_PRESETS,
  type Tint,
  tintTokens,
} from '../../src/shared/model/tint.ts';

const L = LOOKS.berry.tokens as Record<string, string>,
  D = LOOKS.night.tokens as Record<string, string>;
const strip = stripHues(L, D);
const ALL: Tint[] = [
  ...(Object.keys(TINT_PRESETS) as Tint[]),
  ...Array.from({ length: 24 }, (_, i) => `h${i * 15}` as Tint),
];

describe('tint shades', () => {
  it('keeps text and buttons readable for every hue, light and dark', () => {
    for (const t of ALL)
      for (const [dark, M] of [
        [false, L],
        [true, D],
      ] as const) {
        const k = tintTokens(t, dark, M);
        const say = `${t} ${dark ? 'dark' : 'light'}`;
        expect(k.accent, say).toMatch(/^#[0-9a-f]{6}$/);
        expect(contrast(k['accent-ink'], k.accent), `${say}: ink on accent`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(k.accent, M.bg ?? ''), `${say}: accent on page`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(k.accent, M.surface ?? ''), `${say}: accent on card`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(k.accent, k['accent-soft']), `${say}: accent on soft`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(k.accent, M['fill-2'] ?? ''), `${say}: accent on a pressed button`).toBeGreaterThanOrEqual(4.5);
        // Done never looks like the accent: teal for green accents.
        const good = k.good ?? M.good ?? '';
        const d = Math.abs(hexHue(k.accent) - hexHue(good)) % 360;
        const offered = t in TINT_PRESETS || strip.includes(Number(t.slice(1)));
        if (t !== 'graphite' && offered)
          expect(Math.min(d, 360 - d), `${say}: done vs accent`).toBeGreaterThanOrEqual(35);
      }
  });
  it('makes each preset its own colour, and Graphite a grey', () => {
    const acc = (t: Tint) => tintTokens(t, false, L).accent;
    const seen = new Set([
      LOOKS.berry.tokens.accent,
      LOOKS.sage.tokens.accent,
      ...(['blue', 'violet', 'rose', 'graphite'] as Tint[]).map(acc),
    ]);
    expect(seen.size).toBe(6);
    const g = acc('graphite');
    const [r, gg, b] = [1, 3, 5].map((i) => Number.parseInt(g.slice(i, i + 2), 16));
    expect(Math.max(r ?? 0, gg ?? 0, b ?? 0) - Math.min(r ?? 0, gg ?? 0, b ?? 0)).toBeLessThan(20);
  });
  it('round-trips a hue through #rrggbb within a few degrees', () => {
    for (const h of [10, 150, 245, 300]) expect(Math.abs(hexHue(oklchHex(0.5, 0.1, h)) - h)).toBeLessThan(3);
  });
});

describe('the colours on offer', () => {
  it('offers 15° steps, leaving out hues near the error and warning colours in either mode', () => {
    expect(strip.every((h) => h % 15 === 0)).toBe(true);
    const near = (h: number, c: string) => {
      const d = Math.abs(h - hexHue(c)) % 360;
      return Math.min(d, 360 - d) < 20;
    };
    for (const h of strip)
      expect(
        [L.bad, L.warn, D.bad, D.warn].some((c) => near(h, c ?? '')),
        `${h}`,
      ).toBe(false);
    expect(strip.length).toBeGreaterThanOrEqual(16);
  });
});

describe('stored tint', () => {
  it('keeps the presets and the hues on the strip', () => {
    expect(cleanTint('blue')).toBe('blue');
    expect(cleanTint('graphite')).toBe('graphite');
    expect(cleanTint('h0')).toBe('h0');
    expect(cleanTint('h240')).toBe('h240');
    expect(cleanTint('h0240')).toBeUndefined();
    for (const h of strip) expect(cleanTint(`h${h}`)).toBe(`h${h}`);
    // Off the strip (near the warning colours): never stored, even from synced data.
    expect(cleanTint('h60')).toBeUndefined();
  });
  it('drops anything else, including CSS and prototype tricks', () => {
    for (const v of [
      'h360',
      'h-5',
      'h1.5',
      'H10',
      'berry',
      'red',
      '#ff0000',
      'h10;color:red',
      '__proto__',
      'toString',
      10,
      null,
      {},
      undefined,
    ])
      expect(cleanTint(v), String(v)).toBeUndefined();
  });
});

describe('area colours are fixed (15 Dec)', () => {
  it('gives every palette in a mode the same plan, Exercise, Nutrition, Move and Study colours', () => {
    for (const k of Object.keys(LOOKS) as (keyof typeof LOOKS)[]) {
      const base = LOOKS[LOOKS[k].dark ? 'night' : 'berry'].tokens as Record<string, string>,
        t = LOOKS[k].tokens as Record<string, string>;
      for (const a of ['plan', 'train', 'eat', 'move', 'study']) expect(t[a], `${k} ${a}`).toBe(base[a]);
    }
  });
  it("no longer gives Sage an Exercise colour the same hue as the error colour (Fable's colours review)", () => {
    const d = Math.abs(hexHue(LOOKS.sage.tokens.train ?? '') - hexHue(LOOKS.sage.tokens.bad ?? '')) % 360;
    expect(Math.min(d, 360 - d)).toBeGreaterThan(10);
  });
});
