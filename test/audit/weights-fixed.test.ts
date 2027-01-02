// Review of the merge of the set-up audit batches (1 Jan): with the Set sessions page gone (batch A, F9), someone who
// only lifts lost the place to say what is fixed each week (Saturday football the gym should keep clear of). Your week
// has "+ Add something fixed" when there is no cardio week, and Settings › Exercise keeps a Set sessions row whenever
// weights or cardio is planned. Made-up people only; the clock is pinned.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { cfg } from '../../src/app/lib/docs.ts';
import { finishFirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { exerciseOf } from '../../src/shared/model/exerciseplan.ts';
import { useDocs as loadDocs } from '../fixtures.ts';
import { both, freshEach } from '../setupd/helpers.ts';

freshEach();
const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };
const text = (h: string): string => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const lifter = (o: Partial<F.ExDraft> = {}): F.ExDraft =>
  both({ cardio: 'no', cardioActs: [], cardioAvail: null, lifts: 3, liftAvail: [1, 3, 5, 6], ...o });
const FOOTBALL = { id: 'e1', act: 'other' as const, name: 'Football', type: 'tempo' as const, days: [6] };
async function firstRun(): Promise<void> {
  vi.setSystemTime(new Date('2027-01-13T12:00:00'));
  loadDocs({}, (c) => {
    for (let k = 0; k < 7; k++) c.schedule[k] = [];
  });
  F._resetFlowForTest();
  F.startQuick();
  await finishFirstRun(
    {
      first: 'Cal',
      last: 'Byrne',
      handle: '',
      sex: 'male',
      born: '1992-05',
      areas: { exercise: true, study: false, diet: false, planner: false },
      pic: null,
    },
    false,
    deps,
  );
}
async function page(d: F.ExDraft, key: F.ExPage): Promise<string> {
  F.keepDraft('exercise', d);
  F.goPage('exercise', key);
  const { SetupFlow } = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/setup/Flow.tsx', import.meta.url))
  )) as { SetupFlow: FunctionComponent<{ view: string }> };
  return text(renderToStaticMarkup(createElement(SetupFlow, { view: 'exercise' })));
}

describe('weights only: something fixed each week', () => {
  it('Your week offers "+ Add something fixed" with no cardio week; with one, Your cardio week has it instead', async () => {
    await firstRun();
    expect(await page(lifter(), 'ex-preview')).toContain('Add something fixed');
    expect(await page(both(), 'ex-preview')).not.toContain('Add something fixed');
  });
  it('saved: the football is kept, read back, and Settings › Exercise has a Set sessions row that says it', async () => {
    await firstRun();
    expect(F.saveArea('exercise', lifter({ cardioSet: 'yes', cardioExtra: [FOOTBALL] }))).toBeNull();
    F.finishFlow();
    expect(exerciseOf(cfg()).plan?.cardio?.extra).toEqual([expect.objectContaining({ name: 'Football', days: [6] })]);
    // The gym keeps clear of it: no workout on Saturday.
    expect(exerciseOf(cfg()).plan?.split?.weekdays).not.toContain(6);
    F._resetFlowForTest();
    expect(F.draftOf('exercise').cardioExtra).toEqual([expect.objectContaining({ name: 'Football', days: [6] })]);
    const { ExerciseSettings } = (await import(
      /* @vite-ignore */ new URL('../../src/app/views/settings/areas.tsx', import.meta.url).pathname
    )) as { ExerciseSettings: FunctionComponent };
    const h = text(renderToStaticMarkup(createElement(ExerciseSettings)));
    expect(h).toContain('What you plan Weight training ');
    expect(h).toContain('Set sessions Football Sat');
  });
  it('weights only with nothing fixed: the Set sessions row still shows, saying None', async () => {
    await firstRun();
    expect(F.saveArea('exercise', lifter())).toBeNull();
    F.finishFlow();
    const { ExerciseSettings } = (await import(
      /* @vite-ignore */ new URL('../../src/app/views/settings/areas.tsx', import.meta.url).pathname
    )) as { ExerciseSettings: FunctionComponent };
    expect(text(renderToStaticMarkup(createElement(ExerciseSettings)))).toContain('Set sessions None');
  });
  it('a class stays changeable after set-up: listed on the Your cardio week row (review R1), which opens the page that edits it', async () => {
    await firstRun();
    const yoga = { id: 'c1', day: 2, act: 'class' as const, type: 'easy' as const, cls: 'yoga' as const };
    expect(F.saveArea('exercise', lifter({ cardioSet: 'yes', cardioMore: ['class'], cardioList: [yoga] }))).toBeNull();
    F.finishFlow();
    const { ExerciseSettings } = (await import(
      /* @vite-ignore */ new URL('../../src/app/views/settings/areas.tsx', import.meta.url).pathname
    )) as { ExerciseSettings: FunctionComponent };
    expect(text(renderToStaticMarkup(createElement(ExerciseSettings)))).toContain(
      'Your cardio week Set sessions: Yoga class Tue',
    );
    F._resetFlowForTest();
    F.editExercise('ex-cardio-week');
    expect(F.pageOf('exercise', F.draftOf('exercise'))).toBe('ex-cardio-week');
    expect(await page(F.draftOf('exercise'), 'ex-cardio-week')).toMatch(/Yoga/i);
  });
});
