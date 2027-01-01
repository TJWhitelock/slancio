// Settings summaries and buttons (first-week fix, item 5; persona walk 31 Dec): Settings › Exercise says the days you
// could lift and the times, not the days the workouts landed on; Your week says each day's time; Study opened from
// Your first week's Times saves and goes back there; a page opened from Settings has one button, Save. Made-up people
// only; the clock is pinned.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { finishFirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { useDocs as loadDocs } from '../fixtures.ts';
import { both, freshEach } from './helpers.ts';

freshEach();
const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };
const load = async <T>(file: string, name: string): Promise<T> =>
  (
    (await import(/* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url)))) as Record<
      string,
      T
    >
  )[name] as T;
const text = (h: string): string => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
/** A first run on Wed 30 Dec at noon: Exercise (and Study when asked) with Your day, then the answers saved. */
async function setUp(d: Partial<F.ExDraft>, study = false): Promise<void> {
  vi.setSystemTime(new Date('2026-12-30T12:00:00'));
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
      areas: { exercise: true, study, diet: false, planner: true },
      pic: null,
    },
    false,
    deps,
  );
  expect(F.saveArea('exercise', both(d))).toBeNull();
  if (study)
    expect(
      F.saveArea('study', {
        subjects: [{ name: 'Law', target: 'daily', mins: 60, preset: 'custom', days: [1, 3, 5], exam: '' }],
        gone: [],
        time: '',
      } as F.StudyDraft),
    ).toBeNull();
  expect(
    F.saveArea('planner', { ...F.draftOf('planner'), wake: '07:00', bed: '23:00', works: false } as never),
  ).toBeNull();
}
const runner = {
  cardioActs: ['run'],
  cardioPerAct: {},
  cardioPer: 2,
  cardioLong: 0,
  liftMins: 45,
  gymTime: '21:00',
  cardioTime: '07:00',
  cardioTimeWeekend: '',
} as Partial<F.ExDraft>;
const settings = async (): Promise<string> =>
  text(
    renderToStaticMarkup(createElement(await load<FunctionComponent>('views/settings/areas.tsx', 'ExerciseSettings'))),
  );

describe('Settings › Exercise: the days you could lift, and the times', () => {
  it('every day free: "Every day · 3 a week · 45 min · 21:00", not the days the workouts landed on', async () => {
    await setUp(runner);
    const h = await settings();
    expect(h).toContain('Your training week Every day · 3 a week · 45 min · 21:00');
    expect(h).not.toMatch(/Tue, Wed, Fri · 3 a week/);
  });
  it('Monday to Friday: "Weekdays"; some days: those days', async () => {
    await setUp({ ...runner, liftAvail: [1, 2, 3, 4, 5], cardioAvail: [1, 2, 3, 4, 5] });
    expect(await settings()).toContain('Your training week Weekdays · 3 a week · 45 min · 21:00');
    await setUp({ ...runner, liftAvail: [1, 3, 5, 6], cardioAvail: [0, 2, 4] });
    expect(await settings()).toContain('Your training week Mon, Wed, Fri, Sat · 3 a week');
  });
  it('Cardio says its time too', async () => {
    await setUp(runner);
    expect(await settings()).toMatch(/Cardio Run · 2 a week · 30 min · longer one Sun · on weekdays 07:00/);
  });
  it('no time set: none said', async () => {
    await setUp({ ...runner, gymTime: '', cardioTime: '' });
    const h = await settings();
    expect(h).toContain('Your training week Every day · 3 a week · 45 min Cardio');
    // Train for something sits after Cardio (persona round 2, item 6).
    expect(h).toMatch(/longer one Sun Train for something Set sessions/);
  });
});

describe('Your week says each day’s time', () => {
  it('weights and planned cardio with their times; a session at any time says none', async () => {
    await setUp(runner);
    const w = F.previewWeek(F.draftOf('exercise') as F.ExDraft),
      lines = w.days.flatMap((x) => x.items.map((i) => i.line));
    expect(lines.filter((l) => /^Full body [AB] · about 45 min · 21:00$/.test(l)).length).toBe(3);
    expect(lines).toContain('Easy run · 30 min · 07:00');
    expect(lines).toContain('Long run · 45 min');
  });
});

describe('Study opened from Your first week’s Times', () => {
  it('saves with "Save and see your plan", and its back button goes back to Your first week', async () => {
    await setUp(runner, true);
    F.openArea('study');
    const h = renderToStaticMarkup(
      createElement(await load<FunctionComponent<{ view: string }>>('views/setup/Flow.tsx', 'SetupFlow'), {
        view: 'study',
      }),
    );
    expect(h).toMatch(/class="btn">Save and see your plan</);
    expect(h).not.toMatch(/>Next</);
    expect(h).toContain('aria-label="Back to Your first week"');
    expect(h).not.toContain('Back to Exercise');
  });
});

describe('A page opened from Settings: one button, Save', () => {
  it('Your training week: Save, no Next', async () => {
    await setUp(runner);
    F.editExercise('ex-lift-week');
    const h = renderToStaticMarkup(
      createElement(await load<FunctionComponent<{ view: string }>>('views/setup/Flow.tsx', 'SetupFlow'), {
        view: 'exercise',
      }),
    );
    expect(h).toMatch(/class="btn">Save</);
    expect(h).not.toMatch(/>Next</);
    expect(h.match(/<button type="button" class="btn( tonal)?">/g)?.length).toBe(1);
  });
});

describe('Settings › Exercise for a runner with no weight training (persona round 2, item 8)', () => {
  it('no Your programme or Effort tap; Cardio and classes and the stretch step (after runs too) stay', async () => {
    await setUp({ ...runner, gym: false, lifts: null, gymTime: '' });
    const h = await settings();
    expect(h).not.toContain('Your programme');
    expect(h).not.toContain('Effort tap');
    expect(h).toContain('Cardio and classes');
    expect(h).toContain('Stretch at the end of sessions?');
  });
  it('with weight training, both are there', async () => {
    await setUp(runner);
    const h = await settings();
    expect(h).toContain('Your programme');
    expect(h).toContain('Effort tap');
  });
});

describe('Back from a page opened from Settings › Exercise names Exercise (persona round 2, item 11)', () => {
  const flow = async (): Promise<string> =>
    renderToStaticMarkup(
      createElement(await load<FunctionComponent<{ view: string }>>('views/setup/Flow.tsx', 'SetupFlow'), {
        view: 'exercise',
      }),
    );
  it('the Cardio page: "Back to Exercise", where closing it goes', async () => {
    await setUp(runner);
    setUi({ settings: true, morePage: 'exercise' });
    F.editExercise('ex-cardio');
    const h = await flow();
    expect(h).toContain('aria-label="Back to Exercise"');
    expect(h).not.toContain('Back to Settings');
  });
  it('the hub underneath (no page): "Back to Settings"', async () => {
    await setUp(runner);
    setUi({ settings: true, morePage: null });
    F.editExercise('ex-cardio');
    expect(await flow()).toContain('aria-label="Back to Settings"');
  });
});
