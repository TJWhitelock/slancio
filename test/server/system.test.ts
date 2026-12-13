// Phase 14, one component system: neutral cards with colour kept for the tab icon, the ring and charts; one kind of
// choice field (no phone dropdowns); one button shape per size; drawn icons instead of typed characters.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { stepTo } from '../../src/app/lib/choice.ts';

const css = readFileSync(new URL('../../src/app/styles.css', import.meta.url), 'utf8');
function tsx(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? tsx(p) : p.endsWith('.tsx') ? [p] : [];
  });
}
const app = new URL('../../src/app', import.meta.url).pathname;
const files = tsx(app).map((f) => ({ f: f.slice(app.length + 1), src: readFileSync(f, 'utf8') }));

describe('neutral surfaces', () => {
  it('no longer tints cards with the area colour', () => {
    expect(css).not.toMatch(/\.card\.top\{[^}]*var\(--area\)/);
    expect(css).not.toMatch(/--surface:color-mix\(in srgb,var\(--area\)/);
  });
  it('gives the open tab icon the accent, as the design review (3.2) says, not an area colour', () => {
    expect(css).toMatch(/#tabs button\.on svg\{[^}]*color:var\(--accent\)/);
    expect(css).not.toContain('var(--area)');
  });
});

describe('one choice field', () => {
  it('uses no phone dropdowns (select)', () => {
    expect(files.filter((x) => /<select\b/.test(x.src)).map((x) => x.f)).toEqual([]);
  });
  it('styles the option list as rows: full-size taps, the current choice ticked, the unpickable ones grey', () => {
    // Redesign C: rows with a check at the end of the chosen one, rather than filled boxes. 48px since Phase L1's
    // density (they were 52), still more than the 44 a tap needs.
    expect(css).toMatch(/\.optlist button\{[^}]*min-height:48px/);
    expect(css).toMatch(/\.optlist button\.on::after\{[^}]*border:solid var\(--accent\)/);
    expect(css).toMatch(/\.optlist button\[aria-disabled=true\]\{[^}]*color:var\(--ink2\)/);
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
  it('gives every button one rounded shape, and only chips the pill', () => {
    // Redesign A: buttons take the 12px control corner (the review's --r-ctl), not the 18px card corner. Redesign C:
    // small buttons too (spec 3.2, Button: radius 12); chips are the pill (--r-full).
    expect(rule('.btn')).toContain('border-radius:var(--r-ctl)');
    expect(rule('.btn.sm')).not.toContain('border-radius');
    expect(rule('.chip')).toContain('border-radius:var(--r-full)');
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
