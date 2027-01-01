// Set-up audit, 1 Jan (batch A), W2 and W3: once a goal plan is saved, Settings said "Running, 1 a week" and showed
// a different week from the plan. Settings' rows, its Cardio page and its Your week now read the goal plan's own week:
// one source with Today. Made-up people only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { cardioWeekOf } from '../../src/app/lib/exercise.ts';
import { finishFirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { addD, hm } from '../../src/shared/model/dates.ts';
import { exerciseOf } from '../../src/shared/model/exerciseplan.ts';
import type { Goal } from '../../src/shared/model/goalplan.ts';
import { useDocs as loadDocs } from '../fixtures.ts';
import { both, freshEach } from '../setupd/helpers.ts';

freshEach();
const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };
const load = async (file: string, name: string): Promise<FunctionComponent> =>
  (
    (await import(/* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url)))) as Record<
      string,
      FunctionComponent
    >
  )[name] as FunctionComponent;
const text = (h: string): string => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const T = '2027-01-13';
async function setUp(): Promise<void> {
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
  expect(
    F.saveArea(
      'exercise',
      both({ gym: false, cardioActs: ['run'], cardioPerAct: {}, cardioPer: 4, cardioLong: 6, cardioMins: 45 }),
    ),
  ).toBeNull();
  F.finishFlow();
  const c = exerciseOf(cfg()).plan?.cardio;
  if (!c) throw new Error('no cardio');
  const g: Goal = { dist: 'half', date: addD(T, 100), days: [1, 3, 5, 0], longDay: 0, from: 60, start: T };
  expect(A.saveCardioPlan({ ...c, own: true, goal: g }, 'Saved')).toBe(true);
}

describe('W2: Settings says the goal plan’s own count and long run day', () => {
  it('the hub and Settings › Exercise: 4 runs a week, the long run on Sunday', async () => {
    await setUp();
    const runs = (cardioWeekOf(addD(T, 5))?.sessions ?? []).filter((s) => s.act === 'run');
    expect(runs.length).toBe(4);
    const value = (await load('views/settings/areas.tsx', 'exerciseValue')) as unknown as () => string;
    expect(value()).toContain('Running, 4 a week');
    const ex = text(renderToStaticMarkup(createElement(await load('views/settings/areas.tsx', 'ExerciseSettings'))));
    expect(ex).toMatch(/Cardio Run · 4 a week · long run Sun/);
    expect(ex).not.toMatch(/1 a week/);
  });
});

describe('W3: Settings › Your week shows the goal plan’s own week', () => {
  it('the same runs as the week itself, nothing harder, no other lengths', async () => {
    await setUp();
    F.editExercise('ex-preview');
    const w = F.previewWeek(F.draftOf('exercise'), T),
      shown = w.days.flatMap((x) => x.items.filter((i) => i.cls === 'c').map((i) => `${x.day} ${i.line}`)),
      real = (cardioWeekOf(addD(T, 5))?.sessions ?? [])
        .filter((s) => s.act === 'run')
        .map((s) => `${s.day} ${s.type === 'long' ? 'Long run' : 'Easy run'} · ${hm(s.mins ?? 0)}`);
    expect(shown.map((x) => x.split(' · ').slice(0, 2).join(' · ')).sort()).toEqual(real.sort());
  });
});
