// Set-up audit W12 and C14 (1 Jan), Settings › Your day: each day shows everything planned on it in the usual week
// (the same week Your week shows: cardio and set sessions as well as workouts and study), not this week's left-overs;
// and wake-up and bedtime are at the top, changed once for every day that has the usual time, a day with its own kept.
// Made-up people; the clock is pinned.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { finishFirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { wakeBed } from '../../src/app/lib/setup.ts';
import { useDocs as loadDocs } from '../fixtures.ts';
import { both, freshEach } from './helpers.ts';

freshEach();
const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };
async function tom(): Promise<void> {
  // Thursday 31 Dec 2026, 21:15: this week's runs are gone, the usual week has them.
  vi.setSystemTime(new Date('2026-12-31T21:15:00'));
  loadDocs({}, (c) => {
    for (let k = 0; k < 7; k++) c.schedule[k] = [];
  });
  F._resetFlowForTest();
  F.startQuick();
  await finishFirstRun(
    {
      first: 'Tom',
      last: '',
      handle: '',
      sex: 'male',
      born: '1997-06',
      areas: { exercise: true, study: false, diet: false, planner: false },
      pic: null,
    },
    false,
    deps,
  );
  expect(F.saveArea('planner', { ...F.draftOf('planner'), wake: '06:30', bed: '23:00', works: false })).toBeNull();
  expect(
    F.saveArea(
      'exercise',
      both({ cardioActs: ['run'], cardioPerAct: {}, cardioPer: 2, cardioTime: '07:00', cardioLong: 6 }),
    ),
  ).toBeNull();
  F.finishFlow();
}
const page = async (): Promise<string> => {
  const { Schedule } = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/settings/schedule.tsx', import.meta.url))
  )) as { Schedule: FunctionComponent };
  return renderToStaticMarkup(createElement(Schedule))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');
};

describe('Settings › Your day shows the usual week (W12)', () => {
  it('the runs are on their days, with no "This week:"', async () => {
    await tom();
    const t = await page();
    expect(t).toMatch(/run 07:00/i);
    expect(t).not.toContain('This week:');
  });
});

describe('wake-up and bedtime in one place (C14)', () => {
  it('at the top, and changed once for every day with the usual time; a day with its own is kept', async () => {
    await tom();
    const t = await page();
    expect(t).toMatch(/Wake up 06:30 .*Go to bed 23:00/);
    // Saturday has its own wake-up.
    const sat = cfg().schedule[6]?.find((b) => b.label === 'Wake up');
    if (sat) sat.s = '08:00';
    A.setDayTimes('wake', '06:00');
    expect([1, 2, 3, 4, 5, 0].map((d) => wakeBed(cfg().schedule[d] ?? []).wake)).toEqual(Array(6).fill('06:00'));
    expect(wakeBed(cfg().schedule[6] ?? []).wake).toBe('08:00');
    A.setDayTimes('bed', '22:30');
    expect([0, 1, 2, 3, 4, 5, 6].map((d) => wakeBed(cfg().schedule[d] ?? []).bed)).toEqual(Array(7).fill('22:30'));
  });
});
