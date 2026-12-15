// The Last 12 weeks squares (You): their key is the squares themselves, Less to More (15 Dec: "darker = more done" was
// wrong in dark mode, where more done is lighter). Made-up data only.
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { useDocs } from '../fixtures.ts';

let You: FunctionComponent;
beforeAll(async () => {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/You.tsx', import.meta.url))
  )) as Record<string, FunctionComponent>;
  You = m.YouTab as FunctionComponent;
});

describe('the Last 12 weeks key', () => {
  it('shows Less, the four squares from none to most, and More, hidden from screen readers (the figure is read out)', () => {
    useDocs({ '2026-11-17': { brisk: 20 } });
    const h = renderToStaticMarkup(createElement(You));
    expect(h).not.toContain('darker');
    expect(h).toMatch(
      /<span class="heatkey" aria-hidden="true">Less<span class="hd l0"><\/span><span class="hd l1"><\/span><span class="hd l2"><\/span><span class="hd l3"><\/span>More<\/span>/,
    );
  });
  it('the key keeps its squares small, beside the heading', () => {
    const css = readFileSync(fileURLToPath(new URL('../../src/app/styles.css', import.meta.url)), 'utf8');
    expect(css).toMatch(/\.heatkey\{[^}]*display:inline-flex/);
    expect(css).toMatch(/\.heatkey \.hd\{[^}]*width:10px/);
  });
});
