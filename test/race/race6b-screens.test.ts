// Race plans 6b on screen (mockups 6–8 and 10, Recommended), with the clock pinned: F2's walk breaks in long runs (a
// switch and its run and walk minutes on the plan page, the run/walk timer on the long run's sheet), F3's recent time,
// G's steps in hard sessions and their two switches, and ride and swim plans' words. Made-up data only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { setUi } from '../../src/app/lib/ui.ts';
import { type CardioPlan, defaultCardio } from '../../src/shared/model/cardio.ts';
import { addD, dow } from '../../src/shared/model/dates.ts';
import { saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { type Goal, recentWords } from '../../src/shared/model/goalplan.ts';
import { walkParts, whereIn } from '../../src/shared/model/runwalk.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

type Screen = FunctionComponent<Record<string, unknown>>;
const S: Record<string, Screen> = {};
const load = async (file: string, name: string): Promise<void> => {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
  )) as Record<string, Screen>;
  S[name] = m[name] as Screen;
};
beforeAll(async () => {
  await load('views/train/Cardio.tsx', 'CardioPlanPage');
  await load('components/sheets/cardio.tsx', 'CardioLogSheet');
  await load('components/sheets/goal.tsx', 'RecentSheet');
});
const html = (name: string, props: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(createElement(S[name] as Screen, props));
const text = (h: string): string =>
  h
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');

// A Saturday five weeks into a half marathon plan, with the clock at 08:00.
const START = addD(MON, 21);
const TODAY = addD(START, 7 * 5 + 5);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T08:00:00`));
  setUi({ date: TODAY, sheet: null });
});
afterEach(() => vi.useRealTimers());

const HALF: Goal = { dist: 'half', date: addD(START, 7 * 13 + 6), days: [2, 4, 6], longDay: 6, from: 60, start: START };
function withPlan(goal: Goal, more: Partial<CardioPlan> = {}): void {
  useDocs({}, (c: Cfg) => {
    c.settings.start = START;
    const r = saveCardio(c, { ...defaultCardio(START), own: true, goal, ...more }, START);
    if (!r.ok) throw new Error(r.problem);
    Object.assign(c, r.cfg);
  });
}

describe('F2: walk breaks in long runs', () => {
  it('long runs as run and walk parts, the last cut to fit', () => {
    const ps = walkParts(23, [9, 1]);
    expect(ps).toEqual([
      { k: 'run', m: 9 },
      { k: 'walk', m: 1 },
      { k: 'run', m: 9 },
      { k: 'walk', m: 1 },
      { k: 'run', m: 3 },
    ]);
    expect(whereIn(ps, 9 * 60 + 30)).toMatchObject({ part: { k: 'walk', m: 1 }, at: 1, left: 30 });
    expect(whereIn(ps, 23 * 60).done).toBe(true);
  });
  it('the plan page: the switch, off to start, and the run and walk minutes once it is on', () => {
    withPlan(HALF);
    let t = text(html('CardioPlanPage'));
    expect(t).toContain('Walk breaks in long runs');
    expect(t).not.toContain('Run and walk');
    withPlan({ ...HALF, wr: [4, 1] });
    const h = html('CardioPlanPage');
    t = text(h);
    expect(h).toMatch(
      /role="switch" aria-checked="true"[^>]*><span class="lbl"><span class="what">Walk breaks in long runs/,
    );
    expect(t).toContain('Run and walk 4 min, 1 min');
    // The long run says it, in this week's list.
    expect(t).toContain('run 4 min, walk 1 min');
  });
  it('a finish plan with planned walk breaks has the switch on at 9 and 1', () => {
    withPlan({ ...HALF, walk: true });
    expect(text(html('CardioPlanPage'))).toContain('Run and walk 9 min, 1 min');
  });
  it('not on a ride plan', () => {
    withPlan({ ...HALF, dist: 'ride100', from: 75 });
    expect(text(html('CardioPlanPage'))).not.toContain('Walk breaks');
  });
  it('the long run’s sheet today: Start the timer, then the timer', () => {
    withPlan({ ...HALF, wr: [9, 1] });
    const id = `g${dow(TODAY)}`,
      t = text(html('CardioLogSheet', { d: TODAY, id }));
    expect(t).toContain('Start the timer');
    expect(t).toContain('Done as planned');
    expect(t).toContain('run 9 min, walk 1 min');
    // Without walk breaks, no timer; on another day, none either.
    withPlan(HALF);
    expect(text(html('CardioLogSheet', { d: TODAY, id }))).not.toContain('Start the timer');
    withPlan({ ...HALF, wr: [9, 1] });
    expect(text(html('CardioLogSheet', { d: addD(TODAY, 7), id }))).not.toContain('Start the timer');
  });
});

describe('F3: a recent time', () => {
  const R = { d: '5k' as const, mins: 30, on: addD(TODAY, -9), course: 'same' as const };
  it('an “about” line for the plan’s distance, never compared', () => {
    expect(recentWords(R, '10k')).toBe('About 63 minutes for 10k, on a similar course.');
    expect(recentWords({ ...R, d: '10k', mins: 63 }, 'half')).toBe(
      'About 2 h 20 min for a half marathon, on a similar course.',
    );
    expect(recentWords({ ...R, d: '10k', mins: 63 }, '10k')).toBe('About 63 minutes for 10k, on a similar course.');
    expect(recentWords({ ...R, course: 'hilly' }, '10k')).toBe(
      'About 63 minutes for 10k, on a course like the one you ran.',
    );
  });
  it('on 10k and half plans only: Add a recent time, then the line on its row', () => {
    withPlan(HALF);
    expect(text(html('CardioPlanPage'))).toContain('Add a recent time');
    withPlan({ ...HALF, dist: '10k', from: 40 });
    expect(text(html('CardioPlanPage'))).toContain('Add a recent time');
    withPlan({ ...HALF, dist: 'marathon', from: 120 });
    expect(text(html('CardioPlanPage'))).not.toContain('recent time');
    withPlan({ ...HALF, dist: '5k', from: 30 });
    expect(text(html('CardioPlanPage'))).not.toContain('recent time');
    withPlan({ ...HALF, recent: { ...R, d: '10k', mins: 63 } });
    const t = text(html('CardioPlanPage'));
    expect(t).toContain('Recent time About 2 h 20 min for a half marathon, on a similar course.');
    expect(t).not.toContain('Add a recent time');
  });
  it('the sheet: distance, time, when and course, with the line once there is a time', () => {
    withPlan({ ...HALF, recent: { ...R, d: '10k', mins: 63 } });
    const t = text(html('RecentSheet'));
    for (const w of [
      'Add a recent time',
      'Distance',
      '5k',
      '10k',
      'Half',
      'Time in minutes',
      'When',
      'Course',
      'Similar',
      'Hillier',
      'Flatter',
    ])
      expect(t).toContain(w);
    expect(t).toContain('About 2 h 20 min for a half marathon, on a similar course.');
    withPlan(HALF);
    expect(text(html('RecentSheet'))).not.toContain('About');
    // Nothing on a marathon plan.
    withPlan({ ...HALF, dist: 'marathon', from: 120 });
    expect(html('RecentSheet')).toBe('');
  });
});
