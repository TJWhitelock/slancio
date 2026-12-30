// Fine-comb audit 30 Dec, L1: the post-workout tip pointed at brisk minutes on Today, which left Today on 14 Dec, and
// What you track's Habits line still claimed brisk minutes (they are Exercise's activity minutes). Made-up data only;
// the clock is pinned.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { setUi } from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { MON, useDocs } from '../fixtures.ts';

const DAY = addD(MON, 28); // a Monday
type Screen = FunctionComponent<Record<string, unknown>>;
const S: Record<string, Screen> = {};
beforeAll(async () => {
  const load = async (file: string): Promise<Record<string, unknown>> =>
    (await import(/* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url)))) as Record<
      string,
      unknown
    >;
  S.Done = (await load('views/train/Done.tsx')).Done as Screen;
  S.Track = (await load('views/settings/track.tsx')).Track as Screen;
});
const html = (name: string, props: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(createElement(S[name] as Screen, props));
const at = (d: string, hhmm: string): void => {
  vi.setSystemTime(new Date(`${d}T${hhmm}:00`));
  setUi({ date: d, tab: 'today' });
};
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => vi.useRealTimers());

describe('L1: nothing points at brisk minutes on Today', () => {
  it('the finisher tip after an upper-body workout is one sentence', () => {
    useDocs();
    at(DAY, '19:00');
    const h = html('Done', { g: { choice: 'upper', done: true }, d: DAY });
    expect(h).toContain('Optional finisher: 10 minutes of incline walking or the bike.');
    expect(h).not.toContain('brisk minutes');
  });
  it('What you track: Habits no longer claims brisk minutes', () => {
    useDocs();
    at(DAY, '12:00');
    const h = html('Track');
    expect(h).toContain('Steps and your own habits');
    expect(h).not.toContain('brisk minutes');
  });
});
