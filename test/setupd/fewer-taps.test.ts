// Set-up audit F10 and C19 (1 Jan): fewer taps. Set-up's time fields open on the last time set there and offer common
// times as chips (one tap, none picked for you); the day circles have "Every day" beside them; with work hours known,
// "Days you could lift" offers "My days off". Made-up people; the clock is pinned.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { finishFirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { lastTime, rememberTime, timeFrom } from '../../src/app/lib/pickers.ts';
import { freshEach } from './helpers.ts';

freshEach();
const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };
async function begin(): Promise<void> {
  F.startQuick();
  expect(
    await finishFirstRun(
      {
        first: 'Tom',
        last: '',
        handle: '',
        sex: 'male',
        born: '1997-06',
        areas: { exercise: true, study: true, diet: true, planner: false, habits: true },
        pic: null,
      },
      false,
      deps,
    ),
  ).toBe(true);
}
const draw = async (view: string): Promise<string> => {
  const { SetupFlow } = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/setup/Flow.tsx', import.meta.url))
  )) as { SetupFlow: FunctionComponent<{ view: string }> };
  return renderToStaticMarkup(createElement(SetupFlow, { view }));
};

describe('times', () => {
  it('Your day: common wake-up and bedtimes as chips, none picked', async () => {
    await begin();
    const h = await draw('planner');
    expect(h).toContain('aria-label="Wake up: common times"');
    expect(h).toContain('aria-label="Go to bed: common times"');
    expect(h).toMatch(/aria-pressed="false"[^>]*>06:30</);
    expect(h).not.toMatch(/aria-pressed="true"[^>]*>\d\d:\d\d</);
  });
  it('a chip picked shows as picked', async () => {
    await begin();
    F.keepDraft('planner', { ...F.draftOf('planner'), wake: '06:30' });
    expect(await draw('planner')).toMatch(/aria-pressed="true"[^>]*>06:30</);
  });
  it('the last time set in set-up is where the next field opens', () => {
    rememberTime('18:15');
    expect(lastTime()).toBe('18:15');
    rememberTime('nonsense');
    expect(lastTime()).toBe('18:15');
  });
  it('one time control (walkthrough N12): every field opens on the last time set, never the phone’s clock', async () => {
    // Work's Ends right after Starts: 09:00, not 21:15 from the clock.
    vi.setSystemTime(new Date('2027-01-14T21:15:00'));
    rememberTime('09:00');
    expect(timeFrom('', true)).toBe('09:00');
    expect(timeFrom('17:30', true)).toBe('17:30');
    // Every time field in set-up and its Settings pages remembers and opens on the last time: work's too.
    const src = (f: string) => readFileSync(new URL(`../../src/app/${f}`, import.meta.url), 'utf8');
    expect(src('components/WorkEditor.tsx').match(/<TimeField\s+recall\b/g)).toHaveLength(6);
    expect(src('views/setup/WeekStep.tsx')).toMatch(/recall chips=\{WAKE\}/);
  });
});

describe('days', () => {
  it('"Every day" beside the circles; no "My days off" without work', async () => {
    await begin();
    expect(F.saveArea('planner', { ...F.draftOf('planner'), wake: '07:00', bed: '23:00', works: false })).toBeNull();
    F.keepDraft('exercise', { ...F.draftOf('exercise'), gym: true });
    F.goPage('exercise', 'ex-lift-week');
    const h = await draw('exercise');
    expect(h).toMatch(/aria-pressed="false"[^>]*>Every day</);
    expect(h).not.toContain('My days off');
    // No common times here: the page stays one screen at 390×844 (29 Dec); the picker opens on the last time used.
    expect(h).not.toContain('common times');
  });
  it('with work hours: "My days off"', async () => {
    await begin();
    const week = [null, ...Array(5).fill({ s: '09:00', e: '17:00' }), null];
    expect(
      F.saveArea('planner', {
        ...F.draftOf('planner'),
        wake: '07:00',
        bed: '23:00',
        works: true,
        work: { v: 1, mode: 'same', week },
      }),
    ).toBeNull();
    F.keepDraft('exercise', { ...F.draftOf('exercise'), gym: true });
    F.goPage('exercise', 'ex-lift-week');
    expect(await draw('exercise')).toMatch(/aria-pressed="false"[^>]*>My days off</);
  });
});

describe('one weekday control (walkthrough F6 leftover)', () => {
  it('work days, habit days, the weigh-in day and the longer session’s day are the round letters', () => {
    const src = (f: string) => readFileSync(new URL(`../../src/app/${f}`, import.meta.url), 'utf8');
    for (const f of ['components/WorkEditor.tsx', 'components/sheets/habit.tsx', 'views/setup/YourWeek.tsx'])
      expect(src(f), f).toMatch(/<DayChips?\b/);
    expect(src('components/WeighIn.tsx')).toMatch(/<DayChip\b/);
    // No weekday picked from "Mon Tue" words or a segmented bar of letters.
    for (const f of ['components/WorkEditor.tsx', 'components/sheets/habit.tsx', 'components/WeighIn.tsx'])
      expect(src(f), f).not.toMatch(/'Mon', 'Tue'|days7/);
  });
});
