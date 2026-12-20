// Onboarding redesign, part B (20 Dec; Fable's review M1, M2, S4 to S7, the owner's answers and the approved mockups):
// the gym as a page a question with its time, Cardio as short pages, and Nutrition with the calculator as pages.
// Made-up people only.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { areaGaps, pagesOf, problemOf } from '../../src/app/lib/pages.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { saveHealth } from '../../src/app/lib/health.ts';
import { useDocs as docs } from '../fixtures.ts';

type Mod = Record<string, unknown>;
const M: Record<string, Mod> = {};
const load = async (file: string): Promise<Mod> =>
  (await import(/* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url)))) as Mod;
const el = (file: string, name: string, p: Record<string, unknown>) =>
  createElement(M[file]?.[name] as FunctionComponent<Record<string, unknown>>, p);
beforeAll(async () => {
  for (const f of ['views/setup/Flow.tsx', 'components/sheets/cardio.tsx']) M[f] = await load(f);
});
const src = (p: string): string => readFileSync(fileURLToPath(new URL(`../../src/${p}`, import.meta.url)), 'utf8');
const ALL = { exercise: true, study: true, diet: true, planner: true };
async function fresh(areas: FirstRun['areas'] = ALL): Promise<void> {
  docs();
  F._resetFlowForTest();
  const run: FirstRun = { first: 'Sam', last: 'Kerr', handle: '', sex: 'female', born: '1996-03', areas, pic: null };
  expect(
    await finishFirstRun(run, false, {
      saveProfile: async () => true as const,
      savePic: async () => true as const,
      makePic: async () => null,
    }),
  ).toBe(true);
  F.skipHealth();
}
/** The flow's screen for an area at a page, as markup. */
function at(area: 'exercise' | 'diet' | 'planner', page: string, d: unknown): string {
  F.keepDraft(area, d as never);
  F.goPage(area, page);
  return renderToStaticMarkup(el('views/setup/Flow.tsx', 'SetupFlow', { view: area }));
}
const gymBits: Partial<F.ExDraft> = { gym: true, place: 'gym', equip: 'mix', level: 'some', aim: 'general', lifts: 3 };
const ready = (p: Partial<F.ExDraft> = {}): F.ExDraft => {
  const d = { ...F.exDraft(), ...gymBits, ...p };
  return { ...d, split: d.split ?? F.suggested(d), gymTime: d.gymTime || '18:00' };
};

describe('6: the gym, a page a question', () => {
  beforeEach(() => fresh());
  it('pages in the order asked: where, the gym’s kit, experience, aim, workouts a week, the split, days and time', () => {
    const keys = (d: Partial<F.ExDraft>) => pagesOf('exercise', { ...F.exDraft(), ...d }).map((p) => p.key);
    expect(keys({})).toEqual(['ex-what']);
    expect(keys({ gym: true })).toEqual([
      'ex-what',
      'gym-where',
      'gym-level',
      'gym-aim',
      'gym-lifts',
      'gym-split',
      'gym-days',
    ]);
    // Equipment only at a gym.
    expect(keys({ gym: true, place: 'gym' })).toContain('gym-equip');
    expect(keys({ gym: true, place: 'home' })).not.toContain('gym-equip');
  });
  it('what is missing follows the pages; the gym’s kit is asked with nothing picked', () => {
    expect(F.exDraft().equip).toBeNull();
    const d = { ...F.exDraft(), gym: true, place: 'gym' as const };
    expect(areaGaps('exercise', d).map((g) => g.problem)).toEqual([
      'Choose what your gym has',
      'Choose your experience',
      'Choose what you want from training',
      'Choose how many workouts a week',
      'Choose a split or build your own',
    ]);
    expect(problemOf('exercise', { ...F.exDraft(), gym: true })).toBe('Choose where you train');
    expect(areaGaps('exercise', ready())).toEqual([]);
  });
  it('the gym time is asked with the days when Your week is planned too, and not otherwise', async () => {
    expect(problemOf('exercise', { ...ready(), gymTime: '' })).toBe('Choose your gym time');
    await fresh({ exercise: true, study: false, diet: false, planner: false });
    expect(problemOf('exercise', { ...ready(), gymTime: '' })).toBeNull();
  });
  it('a health stop: your own week, one page', () => {
    saveHealth({ v: 1, eat: 'now' }, { kcal: false, weigh: false, body: false, goUp: false, loss: false });
    expect(pagesOf('exercise', ready()).map((p) => p.key)).toEqual(['ex-own']);
    expect(problemOf('exercise', ready())).toBe('Add a cardio session');
  });
  it('a one-question page: its answers as buttons named by the question, no Next until it holds an answer', () => {
    F.flowView();
    const h = at('exercise', 'gym-where', { ...F.exDraft(), gym: true });
    expect(h).toContain('data-page="gym-where"');
    expect(h).toContain('<h2 id="fl-q" class="qh" tabindex="-1" aria-describedby="fl-prog">Where do you train?</h2>');
    expect(h).toContain('<p id="fl-prog" class="stepline">Exercise · 2 of 7</p>');
    expect(h).toMatch(/role="group" aria-labelledby="fl-q"/);
    expect(h).not.toMatch(/>Next</);
    expect(h).not.toContain('id="fl-left"');
    const back = at('exercise', 'gym-where', { ...F.exDraft(), gym: true, place: 'home' });
    expect(back).toMatch(/aria-pressed="true"><span class="lbl"><span class="what">Home</);
    expect(back).toMatch(/>Next</);
  });
  it('workouts a week: round chips 1 to 6', () => {
    F.flowView();
    const h = at('exercise', 'gym-lifts', { ...F.exDraft(), ...gymBits, lifts: null });
    expect(h).toMatch(/class="chips optchips" role="group" aria-labelledby="fl-q"/);
    expect([...h.matchAll(/class="chip" aria-pressed="false">(\d)</g)].map((m) => m[1])).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
    ]);
  });
  it('your workouts: the suggestion in one tap, See the workouts, See others', () => {
    F.flowView();
    const h = at('exercise', 'gym-split', { ...F.exDraft(), ...gymBits });
    expect(h).toContain('>Use Full body, 3 days</button>');
    expect(h).toContain('aria-haspopup="dialog">See the workouts</button>');
    expect(h).toContain('aria-expanded="false">See others</button>');
    expect(h).toContain('Suggested');
    // Picked another: the others are open, it pressed.
    const o = at('exercise', 'gym-split', { ...F.exDraft(), ...gymBits, split: 'own' });
    expect(o).toMatch(/aria-pressed="true"><span class="lbl"><span class="what">I’ll build my own</);
    expect(o).toContain('Starts from Full body, 3 days');
  });
  it('days and time: filled from the split, the time asked here', () => {
    F.flowView();
    const h = at('exercise', 'gym-days', { ...ready(), gymTime: '' });
    expect(h).toContain('Which days, and what time?');
    expect(h).toContain('Filled from Full body, 3 days. Tap a day to change it.');
    expect(h).toContain('What time do you usually go?');
    expect(h).toContain('1 left: What time do you usually go?');
  });
  it('the gym time saved with Exercise goes to Your week, which no longer asks the gym', () => {
    F.flowView();
    expect(F.saveArea('exercise', ready({ gymTime: '18:30' }))).toBeNull();
    expect(F.draftOf('planner').gymTime).toBe('18:30');
    const wk = { ...F.draftOf('planner'), wake: '07:00', bed: '22:30', works: false };
    expect(F.weekProblem(wk)).toBeNull();
    const h = renderToStaticMarkup(el('views/setup/Flow.tsx', 'SetupFlow', { view: 'planner' }));
    for (const w of ['Gym time', 'Session length', 'Gym days']) expect(h).not.toContain(w);
    // Saved: the gym blocks at 18:30, an hour (from the workouts).
    F.keepDraft('planner', wk);
    expect(F.saveArea('planner', wk)).toBeNull();
    const gym = Object.values(cfg().schedule)
      .flat()
      .filter((b) => b.kind === 'gym');
    expect(gym.length).toBe(3);
    expect(gym.every((b) => b.s === '18:30')).toBe(true);
    // Opened again from what is saved, the time comes back; a new time moves the blocks.
    F._resetFlowForTest();
    expect(F.draftOf('exercise').gymTime).toBe('18:30');
    expect(F.saveArea('exercise', { ...F.draftOf('exercise'), gymTime: '07:15' })).toBeNull();
    expect(
      Object.values(cfg().schedule)
        .flat()
        .filter((b) => b.kind === 'gym')
        .every((b) => b.s === '07:15'),
    ).toBe(true);
  });
  it('the source: no Gym group or session length in Your week; the gym pages use OptionList', () => {
    expect(src('app/views/setup/WeekStep.tsx')).not.toMatch(/Session length|GymDays|Gym time/);
    expect(src('app/views/setup/ExerciseStep.tsx')).toContain('<OptionList');
    expect(src('app/views/setup/ExerciseStep.tsx')).not.toContain('<ChoiceField\n            label="Workouts a week"');
  });
});
