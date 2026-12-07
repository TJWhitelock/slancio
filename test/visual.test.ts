// Phase 11a, the visual pass: each area has its own colour, every top card is tinted with it and stays readable,
// there are no text links left, and iPhones follow the phone's text size.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LOOKS } from '../src/shared/model/defaults.ts';
import type { Look } from '../src/shared/model/types.ts';

const ALL = Object.keys(LOOKS) as Look[];
const AREAS = ['plan', 'study', 'train', 'eat', 'move'] as const;

const rgb = (hex: string): [number, number, number] =>
  [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
function lum([r, g, b]: [number, number, number]): number {
  const f = (v: number): number => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function contrast(a: [number, number, number], b: [number, number, number]): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}
/** The top card's colour: the card with TINT of the area colour mixed in (CSS color-mix in srgb). */
const TINT = 0.12;
/** The tab pill behind the open tab's icon: PILL of the area colour over the tab bar (a card). */
const PILL = 0.1;
const mixAt = (f: number, area: string, card: string): [number, number, number] => {
  const a = rgb(area),
    c = rgb(card);
  return [0, 1, 2].map((i) => Math.round((a[i] ?? 0) * f + (c[i] ?? 0) * (1 - f))) as [number, number, number];
};
const mix = (area: string, card: string): [number, number, number] => mixAt(TINT, area, card);

describe('area colours', () => {
  it('every palette has a Study colour', () => {
    for (const k of ALL) expect(LOOKS[k].tokens.study, k).toMatch(/^#[0-9a-f]{6}$/);
  });
  it('each area colour stands out 3:1 from the card and the page, in every palette', () => {
    for (const k of ALL) {
      const t = LOOKS[k].tokens;
      for (const a of AREAS)
        for (const bg of ['card', 'bg'] as const)
          expect(contrast(rgb(t[a] ?? ''), rgb(t[bg] ?? '')), `${k}: ${a} on ${bg}`).toBeGreaterThanOrEqual(3);
    }
  });
  it('Study looks different from the other areas in every palette', () => {
    for (const k of ALL) {
      const t = LOOKS[k].tokens;
      for (const a of ['plan', 'train', 'eat', 'move'] as const) expect(t.study, `${k}: study vs ${a}`).not.toBe(t[a]);
    }
  });
  it('the open tab icon stands out 3:1 from the pill of its own colour behind it, in every palette', () => {
    for (const k of ALL) {
      const t = LOOKS[k].tokens;
      for (const a of AREAS) {
        const pill = mixAt(PILL, t[a] ?? '', t.card ?? '');
        expect(contrast(rgb(t[a] ?? ''), pill), `${k}: ${a} icon on its pill`).toBeGreaterThanOrEqual(3);
      }
    }
  });
  it('text on a tinted top card still passes 4.5:1, in every palette and area', () => {
    for (const k of ALL) {
      const t = LOOKS[k].tokens;
      for (const a of AREAS) {
        const bg = mix(t[a] ?? '', t.card ?? '');
        for (const fg of ['ink', 'ink2', 'accent'] as const)
          expect(contrast(rgb(t[fg] ?? ''), bg), `${k}: ${fg} on a ${a} card`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});

const css = readFileSync(new URL('../src/app/styles.css', import.meta.url), 'utf8');

describe('styles', () => {
  it('tints top cards and the tab pill by the amounts the contrast tests check', () => {
    expect(css).toContain(`color-mix(in srgb,var(--area) ${TINT * 100}%,var(--card))`);
    expect(css).toContain(`color-mix(in srgb,var(--area) ${PILL * 100}%,var(--card))`);
  });
  it('uses color-mix only where the browser supports it, so older phones keep plain cards', () => {
    const outside = css.replace(
      /@supports \(color:color-mix\(in srgb,red 50%,blue\)\)\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g,
      '',
    );
    expect(outside).not.toContain('color-mix(');
  });
  it('keeps every typing box at 16px or more, so iPhones never zoom in when one is tapped', () => {
    expect(css).toMatch(/\.stp input\{[^}]*font-size:max\(var\(--t3\),16px\)/);
    expect(css).toMatch(/textarea\{[^}]*font-size:max\(var\(--t3\),16px\)/);
  });
  it('starts with a Study colour that matches Berry and Night', () => {
    expect(LOOKS.berry.tokens.study && LOOKS.night.tokens.study).toBeTruthy();
    expect(/:root\{[^}]*--study:([^;}]+)/.exec(css)?.[1]).toBe(LOOKS.berry.tokens.study);
    expect(/:root:not\(\[data-mode\]\)\{[^}]*--study:([^;}]+)/.exec(css)?.[1]?.trim()).toBe(LOOKS.night.tokens.study);
  });
  it("follows the iPhone's text size setting on touch screens only (on a Mac the same rule makes text smaller)", () => {
    expect(css).toMatch(
      /@media \(pointer:coarse\)\{@supports \(font:-apple-system-body\)\{(?:\s|\/\*[^*]*\*\/)*html\{font:-apple-system-body\}/,
    );
  });
  it('turns the tick pop, ring and chevron motion off when the phone asks for reduced motion', () => {
    // Each reduced-motion block, split into its rules (balanced braces, so nothing after the block is read).
    const rules = [...css.matchAll(/@media \(prefers-reduced-motion:reduce\)\{((?:[^{}]*\{[^{}]*\})*)\}/g)].flatMap(
      (m) =>
        [...(m[1] ?? '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((r) => ({
          sel: (r[1] ?? '').split(','),
          body: r[2] ?? '',
        })),
    );
    for (const [sel, prop] of [
      ['.pop', 'animation:none'],
      ['.miniring .val', 'transition:none'],
      ['.planbar b', 'transition:none'],
      ['.rowlink .chev', 'transition:none'],
    ])
      expect(
        rules.some((r) => r.sel.map((x) => x.trim()).includes(sel ?? '') && r.body.includes(prop ?? '')),
        `${sel} ${prop}`,
      ).toBe(true);
  });
});

/** Every .tsx file under src/app. */
function tsx(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? tsx(p) : p.endsWith('.tsx') ? [p] : [];
  });
}

describe('no text links', () => {
  it('uses rows and buttons instead of small coloured text links', () => {
    const app = new URL('../src/app', import.meta.url).pathname;
    const found = tsx(app).flatMap((f) =>
      [...readFileSync(f, 'utf8').matchAll(/className=(?:"|\{`)([^"`]*)/g)]
        .filter((m) => (m[1] ?? '').split(/\s+/).includes('link'))
        .map(() => f.slice(app.length + 1)),
    );
    expect(found).toEqual([]);
  });
  it('has no leftover .link styles', () => {
    expect(css).not.toMatch(/(^|[},\s])\.link\b/m);
  });
});
