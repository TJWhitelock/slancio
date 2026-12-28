// The slide classes App.tsx puts on #app when a screen opens (fwd, bwd, fade) stay on it until the next move. A rule
// for any other element with one of those names styles the whole screen as well: set-up's day names (".fwd") made every
// page opened forward grey, bold and smaller (found 28 Dec, batch I). So the names are styled only on #app.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/app/styles.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const app = readFileSync('src/app/App.tsx', 'utf8');
const NAMES = ['fwd', 'bwd', 'fade'];

describe('the slide classes on #app', () => {
  it('are the ones App.tsx sets', () => {
    for (const n of NAMES) expect(app).toContain(`'${n}'`);
  });
  it('are styled only as #app.<name>', () => {
    const selectors = [...css.matchAll(/([^{}]+)\{/g)].flatMap((m) => (m[1] ?? '').split(',').map((s) => s.trim()));
    const bad = selectors.filter((s) => NAMES.some((n) => new RegExp(`(?<!#app)\\.${n}(?![\\w-])`).test(s)));
    expect(bad).toEqual([]);
  });
  it('the check itself catches a rule for another element', () => {
    const re = (s: string): boolean => NAMES.some((n) => new RegExp(`(?<!#app)\\.${n}(?![\\w-])`).test(s));
    expect(re('.fwd')).toBe(true);
    expect(re('.fwday > .fwd')).toBe(true);
    expect(re('#app.fwd')).toBe(false);
    expect(re('.fwday')).toBe(false);
  });
});
