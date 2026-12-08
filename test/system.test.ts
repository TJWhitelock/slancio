// Phase 14, one component system: neutral cards with colour kept for the tab icon, the ring and charts; one kind of
// choice field (no phone dropdowns); one button shape per size; drawn icons instead of typed characters.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { stepTo } from '../src/app/lib/choice.ts';

const css = readFileSync(new URL('../src/app/styles.css', import.meta.url), 'utf8');
function tsx(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? tsx(p) : p.endsWith('.tsx') ? [p] : [];
  });
}
const app = new URL('../src/app', import.meta.url).pathname;
const files = tsx(app).map((f) => ({ f: f.slice(app.length + 1), src: readFileSync(f, 'utf8') }));

describe('neutral surfaces', () => {
  it('no longer tints cards with the area colour', () => {
    expect(css).not.toMatch(/\.card\.top\{[^}]*var\(--area\)/);
    expect(css).not.toMatch(/--surface:color-mix\(in srgb,var\(--area\)/);
  });
  it('keeps the area colour for the open tab icon', () => {
    expect(css).toMatch(/#tabs button\.on svg\{[^}]*color:var\(--area\)/);
  });
});

describe('one choice field', () => {
  it('uses no phone dropdowns (select)', () => {
    expect(files.filter((x) => /<select\b/.test(x.src)).map((x) => x.f)).toEqual([]);
  });
  it('styles the option list: full-size taps, and the current choice filled', () => {
    expect(css).toMatch(/\.optlist button\{[^}]*min-height:var\(--tap\)/);
    expect(css).toMatch(/\.optlist button\.on\{[^}]*background:var\(--accent\)/);
    expect(css).toMatch(/\.optlist button\[aria-disabled=true\]\{[^}]*border-style:dashed/);
  });
  it('arrow keys pass over options that cannot be picked', () => {
    const off = [false, false, true];
    expect(stepTo(off, 1, 1)).toBe(1); // Down from the last open option stays put
    expect(stepTo(off, 0, 1)).toBe(1);
    expect(stepTo([false, true, false], 0, 1)).toBe(2); // jumps the greyed one
    expect(stepTo([false, true, false], 2, -1)).toBe(0);
    expect(stepTo([true, false, false], 2, -3)).toBe(1); // Home lands on the first open one
    expect(stepTo([false, false, true], 0, 3)).toBe(1); // End on the last open one
    expect(stepTo([true, true], 0, 1)).toBe(-1);
  });
});

describe('one button shape per size', () => {
  const rule = (sel: string): string => {
    const m = css.match(new RegExp(`(?:^|\\})${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\{([^}]*)\\}`, 'm'));
    return m?.[1] ?? '';
  };
  it('makes small buttons and chips pills, and big buttons one rounded shape', () => {
    expect(rule('.btn')).toContain('border-radius:var(--r2)');
    expect(rule('.btn.sm,.mini')).toContain('border-radius:var(--rf)');
    expect(rule('.chip')).toContain('border-radius:var(--rf)');
  });
  it('has no dashed "+ Add" buttons, a wireframe convention', () => {
    expect(css).not.toMatch(/\.addrow\{[^}]*dashed/);
  });
});

describe('drawn icons', () => {
  it('uses no typed characters as icons (‹ › + − –) in buttons', () => {
    const typed = files.flatMap((x) =>
      x.src
        .split('\n')
        .map((l, i) => ({ l: l.trim(), i }))
        .filter(({ l }) => /^[‹›−–]$/.test(l) || /^\+ [A-Z]/.test(l) || /\{o \? '–' : '\+'\}/.test(l) || /^‹ /.test(l))
        .map(({ i }) => `${x.f}:${i + 1}`),
    );
    expect(typed).toEqual([]);
  });
  it('draws no icon characters from the stylesheet either', () => {
    expect(css.match(/content:\s*(["'])(?!\1)/g)).toBeNull(); // any content string that isn't empty
  });
});
