// "Training for an event?" gave way to set-up's goal page (Tom, 1 Jan, decision 11): nothing of it is left on Your
// first week. After set-up, Train for something sits right under the Cardio plan's title, only where cardio can take a
// goal. Made-up people only; the clock is pinned.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { finishFirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { ui } from '../../src/app/lib/ui.ts';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { exerciseOf } from '../../src/shared/model/exerciseplan.ts';
import type { Goal } from '../../src/shared/model/goalplan.ts';
import { useDocs as loadDocs } from '../fixtures.ts';
import { both, freshEach } from './helpers.ts';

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
/** A first run on Wednesday 30 Dec with Exercise, and the answers saved. */
async function setUp(d: Partial<F.ExDraft>): Promise<void> {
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
  // No times set, so no Your day page: Your first week next.
  expect(F.saveArea('exercise', both({ gymTime: '', cardioTime: '', ...d }))).toBeNull();
  expect(F.flowView()).toBe('last');
}
const runs = { cardioActs: ['run'], cardioPerAct: {}, cardioPer: 2, cardioLong: 0 } as Partial<F.ExDraft>;

describe('set-up’s goal page replaced “Training for an event?” (Tom, 1 Jan, decision 11)', () => {
  it('Your first week has no event link, row or line, and no goal sheet opens by itself', async () => {
    await setUp(runs);
    const h = await last();
    expect(h).not.toMatch(/Training for an event|Your event|comes after the run\/walk start/);
    expect(ui.sheet).toBeFalsy();
  });
  it('the flow keeps no wish on the phone', () => {
    expect(Object.keys(F)).not.toEqual(expect.arrayContaining(['wantEvent']));
    expect(Object.keys(F).filter((k) => /event/i.test(k))).toEqual([]);
  });
});

describe('after set-up: Train for something right under the Cardio plan’s title', () => {
  it('the first row after the title, before This week', async () => {
    await setUp(runs);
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
    await setUp(runs);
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
    await setUp({ cardio: 'no', cardioActs: [], cardioPer: null, cardioPerAct: {} });
    expect(await last()).not.toContain('Training for an event?');
    F.finishFlow();
    expect(await settings()).not.toMatch(/Train for something|Training for/);
    expect(await cardioPage()).not.toMatch(/Train for something|Training for/);
  });
});
