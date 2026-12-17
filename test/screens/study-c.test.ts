// Study in the shared order (combined review, 14 Dec): the timer, today, this week by day with what a day still needs,
// the plans with each exam's pace, the last days studied, hours by week, by subject. Made-up data only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { setUi } from '../../src/app/lib/ui.ts';
import { paceText } from '../../src/app/lib/studyview.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { useDocs } from '../fixtures.ts';

const V: Record<string, FunctionComponent> = {};
async function load(file: string, name: string): Promise<void> {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
  )) as Record<string, FunctionComponent>;
  V[name] = m[name] as FunctionComponent;
}
const html = (name: string): string => renderToStaticMarkup(createElement(V[name] as FunctionComponent));
const text = (h: string): string =>
  h
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const DAY = '2026-12-16'; // a Wednesday
const study = (m: number) => ({ t: { s: { m, k: 'study' as const, l: 'Study' } } });
beforeAll(async () => {
  await load('views/Study.tsx', 'Study');
  await load('components/TopBar.tsx', 'TopBar');
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${DAY}T12:00:00`));
  setUi({ date: DAY, settings: false, workout: false, morePage: null, tab: 'study', sheet: null });
});
afterEach(() => vi.useRealTimers());
const settled = (): void =>
  useDocs({ [addD(DAY, -2)]: study(60), [addD(DAY, -1)]: study(45), [addD(DAY, -9)]: study(30) }, (c) => {
    c.settings.start = addD(DAY, -28);
    c.settings.track = { ...c.settings.track, study: true };
  });

describe('Study (14 Dec)', () => {
  it('this week: a bar a day, and what a day still needs', () => {
    settled();
    const h = html('Study');
    expect(h).toContain('>This week<');
    expect(
      (h.match(/<li class="[^"]*"><span class="plot"/g) ?? []).length +
        (h.match(/<li><span class="plot"/g) ?? []).length,
    ).toBe(7);
    expect(text(h)).toMatch(/Need \d+ (h|min)[^a]* a day to get there|Done for the week/);
  });
  it('recent: the last three days studied, newest first', () => {
    settled();
    const t = text(html('Study'));
    expect(t).toMatch(/Recent Tue 15 Dec 45 min Mon 14 Dec 1 h( 00)? Mon 7 Dec 30 min/);
  });
  it('an exam says its pace at the last four weeks’ rate', () => {
    settled();
    expect(paceText(28, DAY)).toBe('on pace for 2 h more');
    useDocs({}, () => {});
    expect(paceText(28, DAY)).toBeNull();
  });
  it('Log time shows its name in the top bar', () => {
    settled();
    expect(html('TopBar')).toMatch(
      /class="iconbtn tbtext" aria-label="Log time"[^>]*>.*<span aria-hidden="true">Log time<\/span>/,
    );
  });
});
