import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LOOKS, appearanceOf, effectiveLook, lookFor } from '../../src/shared/model/defaults.ts';
import { cleanCfg, cleanDocs } from '../../src/shared/model/validate.ts';
import type { Look } from '../../src/shared/model/types.ts';
import PRE_F from '../looks-pre-f.json';

const ALL: Look[] = ['berry', 'night', 'sage', 'ocean'];

/** WCAG relative luminance and contrast ratio of two #rrggbb colours. */
function lum(hex: string): number {
  const c = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

describe('palettes', () => {
  it('has exactly the six palettes, three light and three dark', () => {
    expect(Object.keys(LOOKS).sort()).toEqual([...ALL].sort());
    expect(ALL.filter((k) => LOOKS[k].dark)).toEqual(['night', 'ocean']);
  });
  it('holds only plain #rrggbb colours, so nothing from data can become CSS', () => {
    for (const k of ALL)
      for (const [name, v] of Object.entries(LOOKS[k].tokens)) expect(v, `${k} ${name}`).toMatch(/^#[0-9a-f]{6}$/);
  });
  it('gives every palette the same set of colours', () => {
    const names = Object.keys(LOOKS.berry.tokens).sort();
    for (const k of ALL) expect(Object.keys(LOOKS[k].tokens).sort(), k).toEqual(names);
  });
  it('passes the 4.5:1 contrast check for text and buttons in every palette', () => {
    for (const k of ALL) {
      const t = LOOKS[k].tokens;
      for (const [fg, bg] of [
        ['ink', 'bg'],
        ['ink', 'card'],
        ['ink2', 'bg'],
        ['ink2', 'card'],
        ['accent', 'card'],
        ['accent', 'bg'],
        ['accent-ink', 'accent'],
        ['accent', 'accent-soft'],
        // Redesign A: the new surfaces carry text too (inputs and tonal buttons on fill, lists on surface).
        ['ink', 'surface'],
        ['ink', 'fill'],
        ['ink2', 'surface'],
        ['ink2', 'fill'],
        ['accent', 'surface'],
        ['on-good', 'good'],
        ['good', 'good-soft'],
        ['warn', 'warn-soft'],
        ['bad', 'surface'],
      ] as const)
        expect(contrast(t[fg] ?? '', t[bg] ?? ''), `${k}: ${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('gives the Quiet Ledger colour roles to every palette, with card kept as another name for surface', () => {
    for (const k of ALL) {
      const t = LOOKS[k].tokens;
      for (const r of ['surface', 'fill', 'fill-2', 'ink-3', 'bar'])
        expect(t[r], `${k} ${r}`).toMatch(/^#[0-9a-f]{6}$/);
      expect(t.card, k).toBe(t.surface);
    }
  });
  it('keeps the faint ink (chevrons, empty rings) 3:1 from the page and the surface; it is never used for text', () => {
    for (const k of ALL) {
      const t = LOOKS[k].tokens;
      for (const bg of ['bg', 'surface', 'fill'] as const)
        expect(contrast(t['ink-3'] ?? '', t[bg] ?? ''), `${k}: ink-3 on ${bg}`).toBeGreaterThanOrEqual(3);
    }
  });
  it('separates surfaces by colour steps, not outlines: page, then surface, then fill, then fill-2', () => {
    for (const k of ALL) {
      const t = LOOKS[k].tokens;
      const [bg, surface, fill, fill2] = (['bg', 'surface', 'fill', 'fill-2'] as const).map((n) => lum(t[n] ?? ''));
      if (LOOKS[k].dark) {
        // Dark: each layer is a step lighter than the one under it.
        expect(surface, `${k}: surface above bg`).toBeGreaterThan(bg ?? 1);
        expect(fill, `${k}: fill above surface`).toBeGreaterThan(surface ?? 1);
        expect(fill2, `${k}: fill-2 above fill`).toBeGreaterThan(fill ?? 1);
      } else {
        // Light: white surfaces on a warm page; fills sit a step darker than the page.
        expect(surface, `${k}: surface lighter than bg`).toBeGreaterThan(bg ?? 1);
        expect(fill, `${k}: fill darker than bg`).toBeLessThan(bg ?? 0);
        expect(fill2, `${k}: fill-2 darker than fill`).toBeLessThan(fill ?? 0);
      }
    }
  });
  it('keeps the four parts of the day ring (plan, train, eat, move) clearly different hues from each other', () => {
    // Hue in degrees on the colour wheel; 30° apart reads as a different colour, not a shade of the same one.
    const hue = (hex: string): number => {
      const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255) as [
        number,
        number,
        number,
      ];
      const hi = Math.max(r, g, b),
        d = hi - Math.min(r, g, b);
      if (!d) return 0;
      const h = hi === r ? ((g - b) / d) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
      return (h * 60 + 360) % 360;
    };
    const apart = (a: string, b: string): number => {
      const d = Math.abs(hue(a) - hue(b));
      return Math.min(d, 360 - d);
    };
    const parts = ['plan', 'train', 'eat', 'move'] as const;
    for (const k of ALL) {
      const t = LOOKS[k].tokens;
      for (const [i, a] of parts.entries())
        for (const b of parts.slice(i + 1))
          expect(apart(t[a] ?? '', t[b] ?? ''), `${k}: ${a} vs ${b}`).toBeGreaterThanOrEqual(30);
    }
  });
  it('uses the review values: Berry and Night as specified, Sage and Ocean the same neutrals', () => {
    expect(LOOKS.berry.tokens).toMatchObject({ bg: '#f6f4ef', surface: '#ffffff', fill: '#efece5', ink: '#17151a' });
    expect(LOOKS.berry.tokens).toMatchObject({ ink2: '#5f5b66', accent: '#a8235a', 'accent-soft': '#f6e3eb' });
    expect(LOOKS.night.tokens).toMatchObject({ bg: '#0e0d10', surface: '#19171d', fill: '#24212a', ink: '#f4f2f7' });
    expect(LOOKS.night.tokens).toMatchObject({ accent: '#f07aa6', 'accent-ink': '#1a0710', 'accent-soft': '#3a1f2c' });
    // Accents and area colours may differ (Sage needs a non-green eat), and Sage's done colour is teal (F r1a #5);
    // everything else is shared.
    const own = ['accent', 'accent-ink', 'accent-soft', 'plan', 'train', 'eat', 'move', 'study', 'good', 'good-soft'];
    const neutral = (t: Record<string, string>): Record<string, string> =>
      Object.fromEntries(Object.entries(t).filter(([n]) => !own.includes(n)));
    expect(neutral(LOOKS.sage.tokens)).toEqual(neutral(LOOKS.berry.tokens));
    expect(neutral(LOOKS.ocean.tokens)).toEqual(neutral(LOOKS.night.tokens));
    expect(LOOKS.sage.tokens).toMatchObject({ accent: '#2f6b4f', 'accent-soft': '#e1efe7' });
    // Phase F: Ocean is Sage's dark side now (the review's Sage dark values), no longer blue.
    expect(LOOKS.ocean.tokens).toMatchObject({ accent: '#6fcf9c', 'accent-ink': '#0b2a1a', 'accent-soft': '#1c3327' });
  });
  it('makes the day ring colours stand out 3:1 from the card and the page, in every palette', () => {
    for (const k of ALL) {
      const t = LOOKS[k].tokens;
      for (const fg of ['plan', 'train', 'eat', 'move'] as const)
        for (const bg of ['card', 'bg'] as const)
          expect(contrast(t[fg] ?? '', t[bg] ?? ''), `${k}: ${fg} on ${bg}`).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('start-up colours in styles.css', () => {
  // Before the app sets its palette, styles.css paints Berry (light phone) or Night (dark phone). They must match LOOKS.
  const css = readFileSync(new URL('../../src/app/styles.css', import.meta.url), 'utf8');
  const vars = (block: string): Record<string, string> =>
    Object.fromEntries(
      [...block.matchAll(/--([a-z0-9-]+)\s*:\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1] ?? '', (m[2] ?? '').toLowerCase()]),
    );
  const light = vars(/:root\{([^}]*)\}/.exec(css)?.[1] ?? '');
  const dark = vars(/:root:not\(\[data-mode\]\)\{([^}]*)\}/.exec(css)?.[1] ?? '');
  it('paints Berry first on a light phone', () => {
    expect(Object.keys(light).length).toBeGreaterThan(10);
    for (const [k, v] of Object.entries(light)) if (k in LOOKS.berry.tokens) expect(v, k).toBe(LOOKS.berry.tokens[k]);
  });
  it('paints Night first on a dark phone', () => {
    expect(Object.keys(dark).length).toBeGreaterThan(10);
    for (const r of ['surface', 'fill', 'fill-2', 'ink-3', 'bar']) {
      expect(light[r], `light ${r}`).toBe(LOOKS.berry.tokens[r]);
      expect(dark[r], `dark ${r}`).toBe(LOOKS.night.tokens[r]);
    }
    for (const [k, v] of Object.entries(dark)) if (k in LOOKS.night.tokens) expect(v, k).toBe(LOOKS.night.tokens[k]);
  });
});

describe('the Settings screen is called Settings everywhere', () => {
  // The tab used to be "More". Words on screen (and in the README) that send people there must use the new name.
  const root = new URL('../../', import.meta.url);
  const files = [
    'README.md',
    ...readdirSync(new URL('src/app/', root), { recursive: true })
      .map(String)
      .filter((f) => f.endsWith('.tsx'))
      .map((f) => `src/app/${f}`),
  ];
  it('has no leftover "More" pointing at that screen', () => {
    expect(files.length).toBeGreaterThan(10);
    const left = files.flatMap((f) =>
      readFileSync(new URL(f, root), 'utf8')
        .split('\n')
        .map((line, i) => ({ f, i: i + 1, line }))
        .filter(({ line }) => !/^\s*\/\//.test(line))
        .filter(({ line }) => /\bin\s*More\b|^\s*More\.|\bMore\s*(→|,\s*then)|‹\s*More|'More'/.test(line)),
    );
    expect(left.map(({ f, i }) => `${f}:${i}`)).toEqual([]);
  });
});

describe('which palette shows', () => {
  it('shows the chosen palette when Match my phone is off', () => {
    for (const k of ALL) {
      expect(effectiveLook(k, false, false)).toBe(k);
      expect(effectiveLook(k, false, true)).toBe(k);
    }
  });
  it('switches a light palette to its dark partner when the phone is dark', () => {
    expect(effectiveLook('berry', true, true)).toBe('night');
    expect(effectiveLook('sage', true, true)).toBe('ocean');
    expect(effectiveLook('berry', true, false)).toBe('berry');
    expect(effectiveLook('sage', true, false)).toBe('sage');
  });
  it('keeps a dark palette dark whatever the phone does', () => {
    expect(effectiveLook('night', true, false)).toBe('night');
    expect(effectiveLook('ocean', true, false)).toBe('ocean');
    expect(effectiveLook('night', true, true)).toBe('night');
  });
});

describe('saved setting', () => {
  it('defaults to Berry with Match my phone on', () => {
    const s = cleanCfg({}).settings;
    expect(s.look).toBe('berry');
    expect(s.matchPhone).toBe(true);
  });
  it('keeps a valid palette and an explicit "off"', () => {
    const s = cleanCfg({ settings: { look: 'ocean', matchPhone: false } }).settings;
    expect(s.look).toBe('ocean');
    expect(s.matchPhone).toBe(false);
  });
  it('turns the four old colours into palettes, so old plans and backups still load', () => {
    const map: Record<string, Look> = { plum: 'berry', rust: 'berry', teal: 'sage', indigo: 'ocean' };
    for (const [old, want] of Object.entries(map))
      expect(cleanCfg({ settings: { accent: old } }).settings.look).toBe(want);
  });
  it('prefers a valid palette over an old colour, and never keeps the old field', () => {
    const s = cleanCfg({ settings: { look: 'night', accent: 'teal' } }).settings as unknown as Record<string, unknown>;
    expect(s.look).toBe('night');
    expect('accent' in s).toBe(false);
  });
  it('falls back to Berry for anything else, including injection attempts', () => {
    for (const look of ['red', 'constructor', '__proto__', 'berry;background:url(x)', 7, null, ['night']])
      expect(cleanCfg({ settings: { look } }).settings.look).toBe('berry');
    expect(cleanCfg({ settings: { accent: 'toString' } }).settings.look).toBe('berry');
  });
  it('treats anything but false as Match my phone on', () => {
    for (const matchPhone of [true, 'no', 0, null, undefined])
      expect(cleanCfg({ settings: { matchPhone } }).settings.matchPhone).toBe(true);
  });
  it('loads an old profile file (plum colour, the shape an early tester had) as Berry', () => {
    // Made-up file in the old format; a real person's profile never goes in the repo.
    const file = {
      app: 'plan-tracker',
      kind: 'setup',
      v: 1,
      docs: { cfg: { t: 1794854178881, data: { v: 3, settings: { accent: 'plum', kcal: 1500 } } } },
    };
    const s = cleanDocs(file.docs).cfg?.data.settings;
    expect(s?.look).toBe('berry');
    expect(s?.matchPhone).toBe(true);
  });
});

describe('Appearance: Theme (Auto, Light, Dark) and Accent (Berry, Sage)', () => {
  // Phase F replaces the four palettes and "Match my phone" with two choices, stored in the same two fields.
  const STORED: [Look, boolean][] = ALL.flatMap((l) => [true, false].map((m) => [l, m] as [Look, boolean]));
  it('reads every saved look as a theme and an accent', () => {
    expect(appearanceOf('berry', true)).toEqual({ theme: 'auto', accent: 'berry' });
    expect(appearanceOf('berry', false)).toEqual({ theme: 'light', accent: 'berry' });
    expect(appearanceOf('night', false)).toEqual({ theme: 'dark', accent: 'berry' });
    expect(appearanceOf('sage', true)).toEqual({ theme: 'auto', accent: 'sage' });
    expect(appearanceOf('sage', false)).toEqual({ theme: 'light', accent: 'sage' });
    expect(appearanceOf('ocean', false)).toEqual({ theme: 'dark', accent: 'sage' });
    // A dark palette with Match my phone on was always dark, whatever the phone: it stays Dark, not Auto.
    expect(appearanceOf('night', true)).toEqual({ theme: 'dark', accent: 'berry' });
    expect(appearanceOf('ocean', true)).toEqual({ theme: 'dark', accent: 'sage' });
  });
  it('maps every saved look and Match my phone to the palette it showed, on a light and a dark phone', () => {
    for (const [look, match] of STORED) {
      const a = appearanceOf(look, match),
        w = lookFor(a.theme, a.accent);
      for (const phoneDark of [false, true]) {
        const before = LOOKS[effectiveLook(look, match, phoneDark)].tokens,
          after = LOOKS[effectiveLook(w.look, w.matchPhone, phoneDark)].tokens;
        expect(after, `${look} ${match} ${phoneDark}`).toEqual(before);
      }
    }
  });
  it('saves each choice so that it reads back the same', () => {
    for (const theme of ['auto', 'light', 'dark'] as const)
      for (const accent of ['berry', 'sage'] as const) {
        const w = lookFor(theme, accent);
        expect(appearanceOf(w.look, w.matchPhone), `${theme} ${accent}`).toEqual({ theme, accent });
        // Only values the validator already accepts are stored.
        expect(cleanCfg({ settings: w }).settings).toMatchObject(w);
      }
  });
  it('follows the phone on Auto, and ignores it on Light and Dark', () => {
    const shown = (theme: 'auto' | 'light' | 'dark', accent: 'berry' | 'sage', phoneDark: boolean): Look => {
      const w = lookFor(theme, accent);
      return effectiveLook(w.look, w.matchPhone, phoneDark);
    };
    expect([shown('auto', 'berry', false), shown('auto', 'berry', true)]).toEqual(['berry', 'night']);
    expect([shown('auto', 'sage', false), shown('auto', 'sage', true)]).toEqual(['sage', 'ocean']);
    expect([shown('light', 'berry', true), shown('dark', 'berry', false)]).toEqual(['berry', 'night']);
    expect([shown('light', 'sage', true), shown('dark', 'sage', false)]).toEqual(['sage', 'ocean']);
  });
  it('keeps the colours from before Phase F: Berry and Night exactly, Sage but for its teal done colour', () => {
    // Frozen copy of the palettes at 5139385 (Phase E). Phase F's two deliberate changes, both approved: Ocean became
    // Sage dark (the review's spec), and Sage's done colour moved to teal (F review r1a #5).
    // Colours (15 Dec, approved): area colours are fixed in every palette, so Sage's plan, train and eat are Berry's.
    const GOOD = ['good', 'good-soft', 'on-good', 'plan', 'train', 'eat'];
    const pre = PRE_F as unknown as typeof LOOKS;
    expect(LOOKS.berry.tokens).toEqual(pre.berry.tokens);
    expect(LOOKS.night.tokens).toEqual(pre.night.tokens);
    const butGood = (t: Record<string, string>): Record<string, string> =>
      Object.fromEntries(Object.entries(t).filter(([k]) => !GOOD.includes(k)));
    expect(butGood(LOOKS.sage.tokens)).toEqual(butGood(pre.sage.tokens));
    for (const k of ['plan', 'train', 'eat', 'move', 'study'])
      expect(LOOKS.sage.tokens[k], k).toBe(pre.berry.tokens[k]);
    expect(LOOKS.ocean.tokens).not.toEqual(pre.ocean.tokens);
    // Ocean is Sage dark: the night neutrals, the Sage dark accent, and the same teal done colour as Sage dark.
    expect(LOOKS.ocean.tokens).toMatchObject({ accent: '#6fcf9c', 'accent-ink': '#0b2a1a', 'accent-soft': '#1c3327' });
    for (const k of ['bg', 'surface', 'fill', 'ink', 'ink2', 'line'])
      expect(LOOKS.ocean.tokens[k], k).toBe(pre.night.tokens[k]);
  });
  it('tells done apart from the accent in every palette: at least 35° apart in hue (F review r2 #3)', () => {
    const hue = (hex: string): number => {
      const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255) as [
        number,
        number,
        number,
      ];
      const mx = Math.max(r, g, b),
        mn = Math.min(r, g, b),
        d = mx - mn;
      if (!d) return 0;
      const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
      return (h * 60 + 360) % 360;
    };
    for (const k of ALL) {
      const a = hue(LOOKS[k].tokens.accent ?? ''),
        g = hue(LOOKS[k].tokens.good ?? ''),
        apart = Math.min(Math.abs(a - g), 360 - Math.abs(a - g));
      expect(apart, k).toBeGreaterThanOrEqual(35);
    }
  });
  it('gives Sage dark the Sage accent and Berry dark the Berry accent', () => {
    expect(LOOKS.ocean.tokens.accent).toBe('#6fcf9c');
    // The ring's plan part is fixed (15 Dec), not the accent.
    expect(LOOKS.ocean.tokens.plan).toBe(LOOKS.night.tokens.plan);
    expect(LOOKS.night.tokens.accent).toBe('#f07aa6');
  });
});
