// Set-up audit, 1 Jan (batch A), C21: after a goal plan was saved nothing said so: You › Goals said "Training ·
// Ongoing" and Health never named the race. Both name it now, with the weeks to go. (The "Training for an event?"
// link went with the goal page, decision 11.) Made-up people only; the clock is pinned.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { goalNowWords } from '../../src/app/lib/exercise.ts';
import { finishFirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { exerciseOf } from '../../src/shared/model/exerciseplan.ts';
import { useDocs as loadDocs } from '../fixtures.ts';
import { both, freshEach } from '../setupd/helpers.ts';

freshEach();
const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };
const T = '2026-11-16';
const text = (h: string): string => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const draw = async (file: string, name: string): Promise<string> => {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
  )) as Record<string, FunctionComponent>;
  return text(renderToStaticMarkup(createElement(m[name] as FunctionComponent)));
};
async function setUp(date: string | undefined): Promise<void> {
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
  expect(F.saveArea('exercise', both({ gym: false, cardioActs: ['run'], cardioPerAct: {}, cardioPer: 3 }))).toBeNull();
  F.finishFlow();
  const c = exerciseOf(cfg()).plan?.cardio;
  if (!c) throw new Error('no cardio');
  expect(
    A.saveCardioPlan(
      {
        ...c,
        own: true,
        goal: { dist: 'half', ...(date ? { date } : {}), days: [2, 4, 0], longDay: 0, from: 60, start: T },
      },
      'Saved',
    ),
  ).toBe(true);
}

describe('C21: a goal plan saved is named', () => {
  it('a half marathon on 28 Feb: "Half marathon · 15 weeks to go · …" in You › Goals and on Health › Exercise', async () => {
    await setUp(addD(T, 104));
    expect(goalNowWords(T)).toEqual({ name: 'Half marathon', line: expect.stringMatching(/^15 weeks to go · /) });
    setUi({ tab: 'gym', date: T, sheet: null });
    expect(await draw('views/train/Home.tsx', 'Train')).toMatch(/Training for: Half marathon 15 weeks to go/);
  });
  it('on the day "Event day"; after it, done, with its date (review of the merge, 1 Jan)', async () => {
    const day = addD(T, 104);
    await setUp(day);
    expect(goalNowWords(day)?.line).toBe('Event day');
    expect(goalNowWords(addD(day, 1))?.line).toMatch(/^Done · \w{3} \d{1,2} \w{3}$/);
    expect(goalNowWords(addD(day, 20))?.line).toBe(goalNowWords(addD(day, 1))?.line);
  });
  it('Cardio’s Change in Settings walks to Your cardio goal, the page after Cardio (review R1)', async () => {
    await setUp(addD(T, 104));
    F._resetFlowForTest();
    F.editExercise('ex-cardio', 'ex-cardio-week');
    expect(F.pageOf('exercise', F.draftOf('exercise'))).toBe('ex-cardio');
    expect(F.nextFrom('exercise', F.draftOf('exercise'))).toBeNull();
    expect(F.pageOf('exercise', F.draftOf('exercise'))).toBe('ex-goal');
  });
  it('no date: it builds to it, then holds there', async () => {
    await setUp(undefined);
    expect(goalNowWords(T)?.line).toBe('No date: builds to it, then holds there');
  });
});
