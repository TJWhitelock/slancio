// Set-up audit, 1 Jan (batch A), C5: Health › Exercise offered "Next up · Full body A · Start workout" on a day with
// no workout planned (the start day after its time had gone, and rest days). It says the next one instead, with its
// day and time ("Next: Full body A, Sun 21:00"), and no Start. Made-up people only; the clock is pinned.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { finishFirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { useDocs as loadDocs } from '../fixtures.ts';
import { both, freshEach } from '../setupd/helpers.ts';

freshEach();
const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };
const text = (h: string): string => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
async function setUp(at: string): Promise<void> {
  vi.setSystemTime(new Date(at));
  loadDocs({}, (c) => {
    for (let k = 0; k < 7; k++) c.schedule[k] = [];
  });
  F._resetFlowForTest();
  F.startQuick();
  await finishFirstRun(
    {
      first: 'Tom',
      last: 'Byrne',
      handle: '',
      sex: 'male',
      born: '1997-05',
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
      both({ cardio: 'no', cardioActs: [], cardioPer: null, cardioPerAct: {}, cardioLong: null, gymTime: '21:00' }),
    ),
  ).toBeNull();
  expect(
    F.saveArea('planner', { ...F.draftOf('planner'), wake: '06:30', bed: '23:00', works: false } as never),
  ).toBeNull();
  F.finishFlow();
}
const home = async (d: string): Promise<string> => {
  setUi({ tab: 'gym', date: d, sheet: null });
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/train/Home.tsx', import.meta.url))
  )) as Record<string, FunctionComponent>;
  const C = (m.TrainHome ?? m.Train ?? m.default) as FunctionComponent;
  return text(renderToStaticMarkup(createElement(C)));
};

describe('C5: no Start workout on a day with none planned', () => {
  it('the start day after its 21:00 workout had gone (Thursday 21:15): the next one, its day and time, no Start', async () => {
    await setUp('2027-01-14T21:15:00');
    const t = await home('2027-01-14');
    expect(t).not.toContain('Start workout');
    expect(t).toMatch(/Next: Full body A, (Fri|Sat|Sun|Mon) 21:00/);
  });
  it('a day with a workout planned still has Start', async () => {
    await setUp('2027-01-18T09:00:00');
    expect(await home('2027-01-18')).toContain('Start workout');
  });
});
