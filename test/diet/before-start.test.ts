// Walkthrough M6 (1 Jan): Health › Nutrition said "Monday: nothing logged" for days before the person joined. Those days
// aren't days missed: "before your plan started". Made-up people; the clock is pinned.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setUi } from '../../src/app/lib/ui.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { useDocs } from '../fixtures.ts';

const THU = '2027-01-14';
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${THU}T21:15:00`));
});
afterEach(() => vi.useRealTimers());

describe('protein dots before the plan started', () => {
  it('Monday to Wednesday before a Thursday start: "before your plan started", not "nothing logged"', async () => {
    useDocs({}, (c: Cfg) => {
      c.settings.start = THU;
      c.settings.protein = 120;
      c.settings.track.food = 'mfp';
    });
    setUi({ date: THU, tab: 'food' });
    const { Food } = (await import(
      /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/Food.tsx', import.meta.url))
    )) as { Food: FunctionComponent };
    const t = renderToStaticMarkup(createElement(Food))
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ');
    for (const d of ['Monday', 'Tuesday', 'Wednesday']) expect(t).toContain(`${d}: before your plan started`);
    expect(t).not.toMatch(/(Monday|Tuesday|Wednesday): nothing logged/);
    expect(t).toContain('Thursday, today: nothing logged');
  });
});
