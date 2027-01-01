// "Training for an event?" ticked in set-up (item 6; Tom, 1 Jan: ticked, then found nowhere). Your first week keeps a
// row for it in the Workouts card until a goal is saved or it is unticked, however often the goal sheet is closed; where
// an event can't apply, it says why in one line instead of dropping it; not offered for a week of only set sessions.
// After set-up, Train for something sits right under the Cardio plan's title. Made-up people only; the clock is pinned.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { finishFirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { closeSheet, ui } from '../../src/app/lib/ui.ts';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { exerciseOf } from '../../src/shared/model/exerciseplan.ts';
import type { Goal } from '../../src/shared/model/goalplan.ts';
import { useDocs as loadDocs } from '../fixtures.ts';
import { both, freshEach } from './helpers.ts';
import { runExp } from '../runexp.ts';

freshEach();
const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };
const load = async (file: string, name: string): Promise<FunctionComponent<{ view?: string }>> =>
  (
    (await import(/* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url)))) as Record<
      string,
      FunctionComponent<{ view?: string }>
    >
  )[name] as FunctionComponent<{ view?: string }>;
const text = (h: string): string => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const last = async (): Promise<string> =>
  text(renderToStaticMarkup(createElement(await load('views/setup/Flow.tsx', 'SetupFlow'), { view: 'last' })));
const T = '2026-12-30';
/** A first run on Wednesday 30 Dec with Exercise, the wish ticked (or not), and the answers saved. */
async function setUp(d: Partial<F.ExDraft>, tick = true): Promise<void> {
  vi.setSystemTime(new Date(`${T}T12:00:00`));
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
      areas: { exercise: true, study: false, diet: false, planner: false },
      pic: null,
    },
    false,
    deps,
  );
  F.flowView();
  if (tick) F.wantEvent(true);
  // No times set, so no Your day page: Your first week next.
  expect(F.saveArea('exercise', both({ gymTime: '', cardioTime: '', ...d }))).toBeNull();
  expect(F.flowView()).toBe('last');
}
const runs = { cardioActs: ['run'], cardioPerAct: {}, cardioPer: 2, cardioLong: 0 } as Partial<F.ExDraft>;

describe('Your first week keeps the event until a goal is saved', () => {
  it('a row in the Workouts card, "Your event · Add", that opens the goal sheet', async () => {
    await setUp(runs);
    const t = await last();
    expect(t).toMatch(/Workouts .* Change Your event Add/);
    expect(t).not.toContain('Training for an event?');
  });
  it('the goal sheet opens by itself once; closed, the row stays, and opens it again', async () => {
    await setUp(runs);
    expect(F.openEventWish()).toBe(true);
    expect(ui.sheet?.k).toBe('goal');
    closeSheet();
    expect(F.openEventWish()).toBe(false);
    expect(await last()).toContain('Your event Add');
    F.trainForEvent();
    expect(ui.sheet?.k).toBe('goal');
  });
  it('a goal saved: the row goes, and Workouts says what it is for', async () => {
    await setUp(runs);
    const c = exerciseOf(cfg()).plan?.cardio,
      g: Goal = { dist: '10k', date: addD(T, 70), days: [2, 4, 0], longDay: 0, from: 30, start: T };
    expect(A.saveCardioPlan({ ...(c ?? defaultCardio(T)), own: true, goal: g }, 'Saved')).toBe(true);
    const t = await last();
    expect(t).not.toContain('Your event');
    expect(t).toMatch(/Workouts .*training for a 10 ?k/i);
  });
  it('unticked before the end: no row', async () => {
    await setUp(runs);
    F.wantEvent(false);
    expect(await last()).not.toContain('Your event');
  });
});

describe('where an event can’t apply, it says why; never dropped silently', () => {
  it('a run/walk starter: one line saying the event comes after the run/walk start, and no row', async () => {
    await setUp({ ...runs, cardioExp: { run: runExp('1', null) } });
    const t = await last();
    expect(t).not.toContain('Your event');
    expect(t).toContain('Training for an event comes after the run/walk start.');
    expect(F.openEventWish()).toBe(false);
  });
  it('not offered on the Cardio page for a week of only set sessions (no run, ride, swim or row)', () => {
    F._resetFlowForTest();
    loadDocs({}, (c) => {
      c.settings.setup = { todo: ['exercise'], planner: false, nudge: true, flow: true };
    });
    expect(F.eventRowOn(both(runs))).toBe(true);
    expect(F.eventRowOn(both({ cardioActs: [], cardioPerAct: {}, cardioPer: null }))).toBe(false);
  });
});

describe('after set-up: Train for something right under the Cardio plan’s title', () => {
  it('the first row after the title, before This week', async () => {
    await setUp(runs, false);
    F.finishFlow();
    const h = renderToStaticMarkup(createElement(await load('views/train/Cardio.tsx', 'CardioPlanPage')));
    const at = h.indexOf('Train for something'),
      week = h.indexOf('id="cp-week"');
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(week);
    expect(h.match(/Train for something/g)?.length).toBe(1);
  });
});

describe('Train for something after set-up, only where cardio can take a goal (persona round 2, item 6)', () => {
  const settings = async (): Promise<string> =>
    text(renderToStaticMarkup(createElement(await load('views/settings/areas.tsx', 'ExerciseSettings'))));
  const cardioPage = async (): Promise<string> =>
    text(renderToStaticMarkup(createElement(await load('views/settings/groups.tsx', 'Cardio'))));
  it('with runs: Settings › Exercise and Cardio and classes offer Train for something; with a goal, what it is', async () => {
    await setUp(runs, false);
    F.finishFlow();
    expect(await settings()).toContain('Train for something');
    expect(await cardioPage()).toContain('Train for something');
    const c = exerciseOf(cfg()).plan?.cardio,
      g: Goal = { dist: '10k', date: addD(T, 70), days: [2, 4, 0], longDay: 0, from: 30, start: T };
    expect(A.saveCardioPlan({ ...(c ?? defaultCardio(T)), own: true, goal: g }, 'Saved')).toBe(true);
    expect(await settings()).toMatch(/Training for 10k · \w{3} \d{1,2} \w{3}/);
    expect(await cardioPage()).toMatch(/Training for 10k/);
    // A goal plan is still cardio planned: What you plan says so, and the Cardio row stays (re-check follow-up).
    const h = await settings();
    expect(h).toContain('What you plan Weight training, Cardio');
    expect(h).toMatch(/ Cardio Run · /);
  });
  it('weights only: none of them, and no "Training for an event?" on Your first week', async () => {
    await setUp({ cardio: 'no', cardioActs: [], cardioPer: null, cardioPerAct: {} }, false);
    expect(await last()).not.toContain('Training for an event?');
    F.finishFlow();
    expect(await settings()).not.toMatch(/Train for something|Training for/);
    expect(await cardioPage()).not.toMatch(/Train for something|Training for/);
  });
});

describe('the "Training for an event?" row looks tappable when not ticked (persona round 2, item 7)', () => {
  it('an empty box when off; the check when on', async () => {
    F._resetFlowForTest();
    loadDocs({}, (c) => {
      c.settings.setup = { todo: ['exercise'], planner: false, nudge: true, flow: true };
    });
    F.flowView();
    F.keepDraft('exercise', both(runs));
    F.goPage('exercise', 'ex-cardio');
    const row = async (): Promise<string> =>
      /<div class="list group optlist" data-q="event">.*?<\/div>/.exec(
        renderToStaticMarkup(createElement(await load('views/setup/Flow.tsx', 'SetupFlow'), { view: 'exercise' })),
      )?.[0] ?? '';
    expect(await row()).toContain('<span class="mark off" aria-hidden="true"></span>');
    F.wantEvent(true);
    expect(await row()).not.toContain('mark off');
    expect(await row()).toContain('<span class="mark"><svg');
  });
});
