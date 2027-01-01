// Your first week shows the plan's first seven days, dated, from the day it starts (first-week fix, 31 Dec; mockup A):
// the persona walk read next week's undated rows as this week's. Your week's rows say their dates too, so its
// workouts read against Today's. Made-up people only; the clock is pinned.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { finishFirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { useDocs as loadDocs } from '../fixtures.ts';
import { both, freshEach } from './helpers.ts';

freshEach();
const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };
const flow = async (view: string): Promise<string> => {
  const { SetupFlow } = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/setup/Flow.tsx', import.meta.url))
  )) as { SetupFlow: FunctionComponent<{ view: string }> };
  return renderToStaticMarkup(createElement(SetupFlow, { view }));
};
const text = (h: string): string => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
/** A first run at `at`: Exercise (Tom's answers) with Your day; Your first week next. */
async function setUp(at: string, long: F.ExDraft['cardioLong'] = 0): Promise<void> {
  vi.setSystemTime(new Date(at));
  loadDocs({}, (c) => {
    for (let k = 0; k < 7; k++) c.schedule[k] = [];
  });
  F._resetFlowForTest();
  F.startQuick();
  await finishFirstRun(
    {
      first: 'Ada',
      last: 'Byrne',
      handle: '',
      sex: 'female',
      born: '1994-05',
      areas: { exercise: true, study: false, diet: false, planner: true },
      pic: null,
    },
    false,
    deps,
  );
  F.flowView();
  expect(
    F.saveArea(
      'exercise',
      both({
        liftMins: 45,
        gymTime: '21:00',
        cardioActs: ['run'],
        cardioPerAct: {},
        cardioPer: 2,
        cardioLong: long,
        cardioTime: '07:00',
        cardioTimeWeekend: '',
      }),
    ),
  ).toBeNull();
  expect(
    F.saveArea('planner', { ...F.draftOf('planner'), wake: '07:00', bed: '23:00', works: false } as never),
  ).toBeNull();
}
/** Your first week's list: each day's name, date and what it holds. */
const week = (h: string): string => text(/<ul class="group fweek"[^>]*>(.*?)<\/ul>/.exec(h)?.[1] ?? '').trim();

describe('Your first week: seven dated days from the start', () => {
  it('Tom on Thursday 31 Dec at 21:15: Thursday to Sunday, what is left of it, then his usual week (set-up audit C16)', async () => {
    await setUp('2026-12-31T21:15:00');
    expect(F.flowView()).toBe('last');
    const h = await flow('last'),
      w = week(h);
    expect(w).toBe(
      [
        'Thu 31 Dec Nothing more today',
        'Fri 1 Jan Full body A · about 45 min 21:00',
        'Sat 2 Jan Easy run · 30 min',
        'Sun 3 Jan Long run · 45 min',
      ].join(' '),
    );
    expect(text(h)).toContain('It’s Thursday evening, so this week is a short one. Your usual week starts Monday.');
    expect(text(h)).toMatch(/From Monday, every week Weights Mon · Wed · Fri Cardio: .+ See it/);
  });
  it('a Monday start: Monday to Sunday, no "Next week"', async () => {
    await setUp('2027-01-04T09:00:00');
    const w = week(await flow('last'));
    expect(w.startsWith('Mon 4 Jan')).toBe(true);
    expect(w).toContain('Sun 10 Jan');
    expect(w).not.toContain('Next week');
  });
});

describe('Your week says each day’s date', () => {
  it('the coming Monday’s week, dated, so its workouts read against Today’s', async () => {
    await setUp('2026-12-31T21:15:00');
    F.openArea('exercise', 'ex-preview');
    const h = text(await flow('exercise'));
    expect(h).toMatch(/Mon 4 Jan .*Tue 5 Jan .*Sun 10 Jan/);
  });
});

describe('Your first week says why it has fewer workouts (persona round 2, item 2)', () => {
  it('long run on Saturday: one workout this first week (Sunday), and why', async () => {
    await setUp('2026-12-31T21:15:00', 6);
    expect(text(await flow('last'))).toContain(
      '1 workout this first week: Thursday’s workout time had gone, and Friday is next to your long run on Saturday.',
    );
  });
});

describe('Your week says which week it shows; Your first week points to the rest of next week (persona round 2, items 4 and 5)', () => {
  it('Your week opened on Thursday: "Usual week, from Mon 4 Jan", beside the heading so the page still fits one screen', async () => {
    await setUp('2026-12-31T21:15:00');
    F.openArea('exercise', 'ex-preview');
    const h = await flow('exercise');
    expect(text(h)).toContain('Your week Usual week, from Mon 4 Jan');
    // On the heading's line (the 390×844 one-screen rule), the heading itself still "Your week".
    expect(h).toMatch(
      /<div class="qrow"><h2 id="fl-q"[^>]*>Your week<\/h2><span class="muted qnote">Usual week, from Mon 4 Jan<\/span><\/div>/,
    );
  });
  it('Your week opened on a Monday: this week, so no such line', async () => {
    await setUp('2027-01-04T09:00:00');
    F.openArea('exercise', 'ex-preview');
    expect(text(await flow('exercise'))).not.toContain('Usual week, from');
  });
  it('Your first week from Thursday ends its week with "From Monday, every week", and See it opens Your week (C16)', async () => {
    await setUp('2026-12-31T21:15:00');
    const h = await flow('last');
    expect(text(h)).toMatch(/Sun 3 Jan .* From Monday, every week .* See it/);
    expect(h).toContain('aria-label="See it: Your week"');
  });
  it('Your week opened from that row: Back says "Back to Your first week" and goes there (re-check follow-up)', async () => {
    await setUp('2026-12-31T21:15:00');
    F.openFromLook('exercise', 'ex-preview');
    expect(await flow('exercise')).toContain('aria-label="Back to Your first week"');
    expect(F.backOf('exercise', F.draftOf('exercise'))).toEqual({ k: 'look' });
    F.backToLook();
    expect(F.flowView()).toBe('last');
  });
  it('from a Monday: no such box (the week shown is the usual week)', async () => {
    await setUp('2027-01-04T09:00:00');
    expect(text(await flow('last'))).not.toContain('From Monday, every week');
  });
});
