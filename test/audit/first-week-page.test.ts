// Set-up audit, 1 Jan (batch A), C16 and M9 (mockup firstweek.png): Your first week is rebuilt round what is left of
// the week: a line saying why it is short, only the days left, "Nothing more today" on a start day with nothing left,
// the usual week in a few lines behind See it, and "Your answers", where each Change opens what it names (Weights its
// training week, Cardio its page, Your day its page); a Back; Habits comes back with "Save and see your plan". No Rest
// days for someone with no exercise (M9). Made-up people only; the clock is pinned.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { finishFirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { useDocs as loadDocs } from '../fixtures.ts';
import { both, freshEach } from '../setupd/helpers.ts';

freshEach();
const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };
const flow = async (view: string): Promise<string> => {
  const { SetupFlow } = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/setup/Flow.tsx', import.meta.url))
  )) as { SetupFlow: FunctionComponent<{ view: string }> };
  return renderToStaticMarkup(createElement(SetupFlow, { view }));
};
const text = (h: string): string => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
async function setUp(at: string, areas: { exercise: boolean; study: boolean; diet?: boolean }): Promise<void> {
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
      areas: { exercise: areas.exercise, study: areas.study, diet: !!areas.diet, planner: true },
      pic: null,
    },
    false,
    deps,
  );
  F.flowView();
  if (areas.exercise)
    expect(
      F.saveArea(
        'exercise',
        both({
          liftMins: 45,
          gymTime: '21:00',
          cardioActs: ['run'],
          cardioPerAct: {},
          cardioPer: 2,
          cardioLong: 6,
          cardioTime: '07:00',
          cardioTimeWeekend: '',
        }),
      ),
    ).toBeNull();
  if (areas.diet)
    expect(
      F.saveArea('diet', {
        ...F.dietDraft(),
        eats: 4,
        diet: 'any',
        allergens: [],
        food: 'day',
        height: 180,
        weight: 80,
        day: 'sit',
        sessions: 0,
        aim: 'lose',
        pace: 'gentle',
        weigh: 'never',
        keep: false,
      } as never),
    ).toBeNull();
  if (areas.study)
    expect(
      F.saveArea('study', {
        subjects: [
          { ...F.subjectDraft(), name: 'Spanish', target: 'daily', mins: 60, preset: 'custom', days: [1, 2, 3, 4, 5] },
        ],
        gone: [],
        time: '19:30',
      } as never),
    ).toBeNull();
  expect(
    F.saveArea('planner', { ...F.draftOf('planner'), wake: '06:30', bed: '23:00', works: false } as never),
  ).toBeNull();
}

describe('C16: Your first week round what is left of the week', () => {
  it('Thursday 21:15: why it is short, Thursday to Sunday only, nothing more today, the usual week, Your answers', async () => {
    await setUp('2027-01-14T21:15:00', { exercise: true, study: false });
    expect(F.flowView()).toBe('last');
    const h = await flow('last'),
      t = text(h);
    expect(t).toContain('It’s Thursday evening, so this week is a short one. Your usual week starts Monday.');
    expect(t).toContain('Thu 14 Jan Nothing more today');
    expect(t).not.toMatch(/Mon 18 Jan|Next week|The rest of next week/);
    expect(t).toMatch(/From Monday, every week Weights .+ See it/);
    expect(t).toMatch(/Your answers Weights Full body, 3 days .+ Change Cardio .+ Change/);
    expect(t).toContain('Your day Up 06:30 · bed 23:00 Change');
    expect(h).toContain('aria-label="Back"');
  });
  it('a run moved from a day gone is said in one line (review R2)', async () => {
    await setUp('2027-01-14T21:15:00', { exercise: true, study: false });
    // The usual week has the easy run on Wednesday and the long run on Saturday; Wednesday has gone.
    expect(F.firstCardioWhy()).toBe('Wednesday had gone, so this week’s easy run is on Friday.');
    expect(text(await flow('last'))).toContain('Wednesday had gone, so this week’s easy run is on Friday.');
  });
  it('a Monday start moves nothing, so nothing is said (review R2)', async () => {
    await setUp('2027-01-18T09:00:00', { exercise: true, study: false });
    expect(F.firstCardioWhy()).toBeNull();
  });
  it('Your day’s row says the work hours too (review: Tom’s row)', async () => {
    await setUp('2027-01-14T21:15:00', { exercise: true, study: false });
    const DAY = { s: '09:00', e: '17:30' },
      work = { v: 1 as const, mode: 'same' as const, week: [null, DAY, DAY, DAY, DAY, DAY, null] };
    expect(F.dayWorkWords(work)).toBe('work Mon to Fri 09:00–17:30');
    expect(F.dayWorkWords({ ...work, week: [null, DAY, { s: '08:00', e: '16:00' }, null, DAY, null, null] })).toBe(
      'work Mon, Tue, Thu',
    );
    expect(F.dayWorkWords({ ...work, week: Array(7).fill(null) })).toBe('');
    F.openFromLook('planner', 'week');
    expect(F.saveArea('planner', { ...F.draftOf('planner'), works: true, work } as never)).toBeNull();
    expect(text(await flow('last'))).toContain('Your day Up 06:30 · bed 23:00 · work Mon to Fri 09:00–17:30 Change');
  });
  it('each Change opens the page it names, and Back goes back to Your first week', async () => {
    await setUp('2027-01-14T21:15:00', { exercise: true, study: false });
    F.openFromLook('exercise', 'ex-lift-week');
    expect(F.pageOf('exercise', F.draftOf('exercise'))).toBe('ex-lift-week');
    expect(F.backOf('exercise', F.draftOf('exercise'))).toEqual({ k: 'look' });
    F.backToLook();
    F.openFromLook('exercise', 'ex-cardio');
    expect(F.pageOf('exercise', F.draftOf('exercise'))).toBe('ex-cardio');
    expect(F.backOf('exercise', F.draftOf('exercise'))).toEqual({ k: 'look' });
  });
  it('Back on Your first week: the last area’s last page', async () => {
    await setUp('2027-01-14T21:15:00', { exercise: true, study: false });
    F.backFromLook();
    // Your day comes first since the merge with set-up audit C2, so the last area is Exercise, at Your week.
    expect(F.flowView()).toBe('exercise');
    expect(F.pageOf('exercise', F.draftOf('exercise'))).toBe('ex-preview');
  });
  it('Change on Your day (the merge of batches A and B): its page says Save, and saving comes back here', async () => {
    await setUp('2027-01-14T21:15:00', { exercise: true, study: false });
    F.openFromLook('planner', 'week');
    expect(F.flowView()).toBe('planner');
    expect(await flow('planner')).toMatch(/>Save</);
    expect(F.saveArea('planner', F.draftOf('planner'))).toBeNull();
    expect(F.flowView()).toBe('last');
  });
  it('a Monday start: the whole week, no short-week line and no usual-week box', async () => {
    await setUp('2027-01-18T09:00:00', { exercise: true, study: false });
    const t = text(await flow('last'));
    expect(t).toContain('Everything here can be changed later.');
    expect(t).not.toContain('From Monday, every week');
    expect(t).toContain('Sun 24 Jan');
  });
});

describe('M9: no Rest days for someone with no exercise', () => {
  it('study only: days without study say "Nothing planned", never Rest', async () => {
    await setUp('2027-01-14T09:00:00', { exercise: false, study: true });
    const t = text(await flow('last'));
    expect(t).not.toMatch(/\bRest\b/);
    expect(t).toContain('Sat 16 Jan Nothing planned');
  });
});

describe('Back and Change from Your first week (walkthrough N10, N11)', () => {
  const buttons = (h: string): string[] => [...h.matchAll(/class="btn( tonal)?">([^<]+)</g)].map((m) => m[2] ?? '');
  it('Back walks back through set-up, not between the last page and Your first week', async () => {
    await setUp('2027-01-14T21:15:00', { exercise: true, study: true });
    F.backFromLook();
    expect(F.flowView()).toBe('study');
    // Walking back: its button is Next, and Back goes on to the area before, at its last page.
    expect(buttons(await flow('study'))).toEqual(['Next']);
    expect(F.backOf('study', F.draftOf('study'))).toEqual({ k: 'area', area: 'exercise' });
    F.openArea('exercise', 'last');
    expect(F.backOf('exercise', F.draftOf('exercise'))).toEqual({ k: 'page', key: 'ex-cardio-week' });
  });
  it('Back from Study after the slim Food pages: Your targets, the last of them (review S3)', async () => {
    await setUp('2027-01-14T21:15:00', { exercise: false, study: true, diet: true });
    F.backFromLook();
    expect(F.flowView()).toBe('study');
    expect(F.backOf('study', F.draftOf('study'))).toEqual({ k: 'area', area: 'diet' });
    F.openArea('diet', 'last');
    expect(F.pageOf('diet', F.draftOf('diet'))).toBe('food-targets');
    expect(F.backOf('diet', F.draftOf('diet'))).toEqual({ k: 'page', key: 'food-what' });
  });
  it('Cardio’s Change walks its pages, Cardio, Your cardio goal, Your cardio week: Next until the last, Save (review R1)', async () => {
    await setUp('2027-01-14T21:15:00', { exercise: true, study: false });
    F.changeCardio();
    const ex = () => F.draftOf('exercise'),
      at = () => F.pageOf('exercise', ex());
    expect(at()).toBe('ex-cardio');
    expect(buttons(await flow('exercise'))).toEqual(['Next']);
    expect(F.backOf('exercise', ex())).toEqual({ k: 'look' });
    expect(F.nextFrom('exercise', ex())).toBeNull();
    expect(at()).toBe('ex-goal');
    expect(buttons(await flow('exercise'))).toEqual(['Next']);
    expect(F.backOf('exercise', ex())).toEqual({ k: 'page', key: 'ex-cardio' });
    expect(F.nextFrom('exercise', ex())).toBeNull();
    expect(at()).toBe('ex-cardio-week');
    expect(buttons(await flow('exercise'))).toEqual(['Save']);
    expect(F.saveAndSee('exercise', ex())).toBeNull();
    expect(F.flowView()).toBe('last');
  });
  it('the same walk from Settings › Exercise’s Cardio row (review R1)', async () => {
    await setUp('2027-01-14T21:15:00', { exercise: true, study: false });
    F.finishFlow();
    F.editExercise('ex-cardio', 'ex-cardio-week');
    const ex = () => F.draftOf('exercise');
    expect(buttons(await flow('exercise'))).toEqual(['Next']);
    expect(F.nextFrom('exercise', ex())).toBeNull();
    expect(F.nextFrom('exercise', ex())).toBeNull();
    expect(F.pageOf('exercise', ex())).toBe('ex-cardio-week');
    expect(buttons(await flow('exercise'))).toEqual(['Save']);
    // Any other Settings row keeps its one Save.
    F.closeFine();
    F.editExercise('ex-cardio-week');
    expect(buttons(await flow('exercise'))).toEqual(['Save']);
  });
  it('Food’s Change reaches Your targets: Next on What you eat, then Save (review R1)', async () => {
    await setUp('2027-01-14T21:15:00', { exercise: false, study: false, diet: true });
    F.changeFood();
    const d = () => F.draftOf('diet');
    expect(F.pageOf('diet', d())).toBe('food-what');
    expect(buttons(await flow('diet'))).toEqual(['Next']);
    expect(F.nextFrom('diet', d())).toBeNull();
    expect(F.pageOf('diet', d())).toBe('food-targets');
    expect(buttons(await flow('diet'))).toEqual(['Save']);
  });
  it('a Change row: its page says Save (one button), Back goes to Your first week, and Save comes back', async () => {
    await setUp('2027-01-14T21:15:00', { exercise: true, study: false });
    F.openFromLook('exercise', 'ex-lift-week');
    expect(buttons(await flow('exercise'))).toEqual(['Save']);
    expect(F.backOf('exercise', F.draftOf('exercise'))).toEqual({ k: 'look' });
    expect(F.saveAndSee('exercise', F.draftOf('exercise'))).toBeNull();
    expect(F.flowView()).toBe('last');
  });
  it('an answer that needs a page after it: Next until the last, which is Save', async () => {
    await setUp('2027-01-14T21:15:00', { exercise: true, study: false });
    F.openFromLook('exercise', 'ex-plan');
    // Cardio taken off then on again: its pages need answering, so the button is Next.
    const d = { ...F.draftOf('exercise'), cardioActs: [], cardioExp: {}, cardioPer: null };
    F.keepDraft('exercise', d);
    expect(buttons(await flow('exercise'))).toEqual(['Next']);
  });
});
