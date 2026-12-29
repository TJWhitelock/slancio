// 44px to tap (final review S9 and N2, 29 Dec): a one-row segmented bar has its 44px tap area with nothing chosen yet,
// the day-chip rows' tap areas don't reach into the next row when they wrap, and the goal sheet's long-session days are
// 44px chips. Made-up plan only.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';

/** Every character a regular expression treats specially, backslash included, matched as itself. */
const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const read = (f: string): string => readFileSync(fileURLToPath(new URL(`../../src/app/${f}`, import.meta.url)), 'utf8');
const css = read('styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
/** Every declaration block whose selector list has exactly `sel`. */
const rule = (sel: string): string =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => (m[1] ?? '').split(',').some((s) => s.trim() === sel))
    .map((m) => m[2] ?? '')
    .join(';');

type Grid = FunctionComponent<Record<string, unknown>>;
let RadioGrid: Grid;
beforeAll(async () => {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/components/ui.tsx', import.meta.url))
  )) as Record<string, Grid>;
  RadioGrid = m.RadioGrid as Grid;
});
const ITEMS = [
  { v: 'a', l: 'One' },
  { v: 'b', l: 'Two' },
];
const cls = (p: Record<string, unknown>): string =>
  /class="([^"]*)" role="radiogroup"/.exec(
    renderToStaticMarkup(createElement(RadioGrid, { label: 'Pick', items: ITEMS, onPick: () => {}, ...p })),
  )?.[1] ?? '';

describe('a one-row segmented bar: 44px to tap, chosen or not', () => {
  it('marks a one-row bar whether or not anything is chosen; a bar in rows or chips isn’t', () => {
    expect(cls({ value: null }).split(' ')).toContain('onerow');
    expect(cls({ value: 'a' }).split(' ')).toEqual(['seg', 'onerow', 'thumb']);
    expect(cls({ value: null, cols: 1 }).split(' ')).not.toContain('onerow');
    expect(cls({ value: null, wrap: true }).split(' ')).not.toContain('onerow');
  });
  it('the tap area reaches the bar’s 4px above and below for every one-row bar, not only one with a choice', () => {
    expect(rule('.seg.onerow:not(.tap) button::after')).toMatch(/content:"";position:absolute;inset:-4px 0/);
    expect(css).not.toContain('.seg.thumb:not(.tap) button::after');
  });
});

describe('Edit a day’s weekdays and Progress’s macro bar: 44px to tap in one row, none extra once wrapped', () => {
  it('only their wrapped layouts (in their own container queries) drop the tap area (L1 review S3)', () => {
    // Outside any container query: never hidden for these two.
    const top = css.replace(/@container[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
    for (const m of top.matchAll(/([^{}]+)\{display:none\}/g)) {
      const sel = m[1] ?? '';
      expect(sel).not.toMatch(/\.daysbox \.seg\.days[^,]*button::after/);
      expect(sel).not.toMatch(/\.macbox \.seg\.sm[^,]*button::after/);
    }
    const inBlock = (q: string, sel: string): boolean => {
      const at = css.indexOf(q),
        end = css.indexOf('\n}', at);
      return at >= 0 && css.slice(at, end).includes(`${sel} button::after{display:none}`);
    };
    expect(inBlock('@container (max-width:19em){', '.daysbox .seg.days')).toBe(true);
    expect(inBlock('@container (max-width:18em){', '.macbox .seg.sm')).toBe(true);
  });
});

describe('wrapped chip rows: no tap area reaches into the next row', () => {
  it('the day chips (already 44px) and 44px chips have no extra tap area', () => {
    for (const sel of ['.daychips .chip::after', '.chips.days .chip::after', '.chips.tap .chip::after'])
      expect(rule(sel), sel).toContain('display:none');
  });
  it('the goal sheet’s long-session days are 44px chips', () => {
    expect(read('components/sheets/goal.tsx')).toMatch(
      /label=\{`Long \$\{noun\} on`\}[\s\S]{0,200}className="chips tap"[\s\S]{0,40}wrap/,
    );
  });
});

describe('the goal sheet’s two-choice bars go one per row at large text (L1 review S4)', () => {
  it('Race day, How long you’ve been running and Easing off sit in a segbox, as Hold each rep does', () => {
    const goal = read('components/sheets/goal.tsx');
    for (const q of ["{run ? 'Race day' : 'Event day'}", 'How long you’ve been running', 'Easing off before the day'])
      expect(goal, q).toMatch(new RegExp(`<div className="f segbox">\\s*<span aria-hidden="true">${escapeRe(q)}`));
  });
});
