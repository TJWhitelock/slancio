import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LOOKS, effectiveLook } from '../src/shared/model/defaults.ts';
import { cleanCfg, cleanDocs } from '../src/shared/model/validate.ts';
import type { Look } from '../src/shared/model/types.ts';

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
  it('has exactly the four palettes, two light and two dark', () => {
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
      ] as const)
        expect(contrast(t[fg] ?? '', t[bg] ?? ''), `${k}: ${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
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
  const css = readFileSync(new URL('../src/app/styles.css', import.meta.url), 'utf8');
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
    for (const [k, v] of Object.entries(dark)) if (k in LOOKS.night.tokens) expect(v, k).toBe(LOOKS.night.tokens[k]);
  });
});

describe('the Settings screen is called Settings everywhere', () => {
  // The tab used to be "More". Words on screen (and in the README) that send people there must use the new name.
  const root = new URL('../', import.meta.url);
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
  it('loads an old profile file (plum colour, the shape Meha has) as Berry', () => {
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
