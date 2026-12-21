// Onboarding redesign, part A (20 Dec; Fable's review M3 to M5 and M7, the owner's answers and the approved mockups):
// "Turn a day off first" clears, one day-chip control, the page system and progress people can read and hear.
// Made-up people only.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { aboutProgress, areaGaps, leftLine, pagesOf, partsOf, problemOf, progressOf } from '../../src/app/lib/pages.ts';
import type { SetupArea } from '../../src/shared/model/types.ts';
import { useDocs } from '../fixtures.ts';

type Mod = Record<string, unknown>;
const M: Record<string, Mod> = {};
/** A screen's module, loaded by path (the test build has no JSX of its own). */
const load = async (file: string): Promise<Mod> =>
  (await import(/* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url)))) as Mod;
const el = (file: string, name: string, p: Record<string, unknown>) =>
  createElement(M[file]?.[name] as FunctionComponent<Record<string, unknown>>, p);
beforeAll(async () => {
  for (const f of [
    'views/setup/GymDays.tsx',
    'components/sheets/cardio.tsx',
    'views/setup/Flow.tsx',
    'views/setup/Page.tsx',
    'components/ui.tsx',
  ])
    M[f] = await load(f);
});
type SaysFull = (at: { days: number[]; n: number } | null, days: number[], n: number) => boolean;
const saysFull: SaysFull = (...a) => (M['views/setup/GymDays.tsx'] as { saysFull: SaysFull }).saysFull(...a);

describe('M7: "Turn a day off first" clears', () => {
  it('shows only while the days and the number of workouts are as they were when a further day was refused', () => {
    const at = { days: [1, 3, 5], n: 3 };
    expect(saysFull(at, [1, 3, 5], 3)).toBe(true);
    // A day turned off.
    expect(saysFull(at, [1, 3], 3)).toBe(false);
    // The number of workouts changed (the same days on).
    expect(saysFull(at, [1, 3, 5], 4)).toBe(false);
    // The days moved (placed again round a fixed session).
    expect(saysFull(at, [1, 3, 6], 3)).toBe(false);
    expect(saysFull(null, [1, 3, 5], 3)).toBe(false);
  });
});

const src = (p: string): string => readFileSync(fileURLToPath(new URL(`../../src/${p}`, import.meta.url)), 'utf8');
describe('M3: one day control, letters that wrap, 44px to tap', () => {
  const strip = (h: string): string => h.replace(/\s+/g, ' ');
  const css = src('app/styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
  it('gym days: letters M T W T F S S, each named in full, the workout word on a line under its chip', async () => {
    const h = strip(
      renderToStaticMarkup(
        el('views/setup/GymDays.tsx', 'GymDays', {
          label: 'Gym days',
          days: [1, 3, 5],
          n: 3,
          words: ['Push', 'Pull', 'Legs'],
          onChange: () => {},
        }),
      ),
    );
    expect(h).toContain('class="chips daychips words"');
    const letters = [...h.matchAll(/<button[^>]*><span aria-hidden="true">([A-Z])<\/span><\/button>/g)].map(
      (m) => m[1],
    );
    expect(letters).toEqual(['M', 'T', 'W', 'T', 'F', 'S', 'S']);
    expect(h).toContain('aria-label="Monday, Push"');
    expect(h).toContain('aria-label="Tuesday"');
    // The word is outside the button, under it.
    expect(h).toMatch(/aria-label="Friday, Legs"[^>]*>.*?<\/button><small aria-hidden="true">Legs<\/small>/);
  });
  it('a session’s day in the editor is a radio group of the letters, "Any day" after them', async () => {
    const h = strip(
      renderToStaticMarkup(
        el('components/sheets/cardio.tsx', 'SessionEditor', {
          taken: new Set([2]),
          pick: { current: () => ({ ok: false, problem: '' }) },
          start: { id: 'c1', day: 6, act: 'run', type: 'easy', mins: 30 },
        }),
      ),
    );
    expect(h).toMatch(/class="chips daychips" role="radiogroup" aria-label="Day"/);
    expect(h).toMatch(/role="radio"[^>]*aria-checked="true"[^>]*aria-label="Saturday">S</);
    expect(h).toMatch(/aria-disabled="true"[^>]*aria-label="Tuesday">T</);
    expect(h).toMatch(/>Any day</);
  });
  it('a walk’s days are pressed letters, then "Every day"', async () => {
    const h = strip(
      renderToStaticMarkup(
        el('components/sheets/cardio.tsx', 'SessionEditor', {
          taken: new Set(),
          extras: true,
          pick: { current: () => ({ ok: false, problem: '' }) },
          startExtra: { id: 'x1', act: 'walk', days: [1, 3], type: 'easy', mins: 30 },
        }),
      ),
    );
    expect(h).toMatch(/class="chips daychips" role="group" aria-labelledby="xs-days"/);
    expect(h).toMatch(/aria-pressed="true" aria-label="Wednesday"><span aria-hidden="true">W</);
    expect(h).toMatch(/class="chip wide" aria-pressed="false">Every day</);
  });
  it('Days you can train and Your week use the same control', () => {
    expect(src('app/views/setup/ExerciseStep.tsx')).toMatch(/<DayChips[\s\S]{0,200}labelledBy=\{`\$\{id\}l`\}/);
    expect(src('app/views/setup/GymDays.tsx')).toContain('<DayChips');
    expect(src('app/views/setup/GymDays.tsx')).not.toContain('DN[');
  });
  it('each letter is a 44px circle; the row wraps rather than running off the side', () => {
    const rule = (sel: string): string =>
      [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
        .filter((m) => (m[1] ?? '').split(',').some((s) => s.trim() === sel))
        .map((m) => m[2] ?? '')
        .join(';');
    expect(rule('.daychips')).toContain('flex-wrap:wrap');
    expect(rule('.daychips .chip')).toMatch(/width:var\(--tap\)/);
    expect(rule('.daychips .chip')).toMatch(/height:var\(--tap\)/);
    expect(rule('.daychips .chip.wide')).toContain('width:auto');
  });
});

describe('M5 and the page system: pages, gaps, Next in full colour', () => {
  const ALL = { exercise: true, study: true, diet: true, planner: true };
  const docs = useDocs;
  const deps = {
    saveProfile: async () => true as const,
    savePic: async () => true as const,
    makePic: async () => null,
  };
  async function fresh(areas: FirstRun['areas'] = ALL): Promise<void> {
    docs();
    F._resetFlowForTest();
    const run: FirstRun = { first: 'Sam', last: 'Kerr', handle: '', sex: 'female', born: '1996-03', areas, pic: null };
    expect(await finishFirstRun(run, false, deps)).toBe(true);
    F.skipHealth();
  }
  const gym: Partial<F.ExDraft> = {
    gym: true,
    lifts: 3,
    place: 'gym',
    equip: 'mix',
    level: 'some',
    aim: 'general',
    gymTime: '18:00',
  };
  const ready = (): F.ExDraft => {
    const d = { ...F.exDraft(), ...gym };
    return { ...d, split: F.suggested(d) };
  };
  beforeEach(() => fresh());
  it('each area’s pages, and what it is missing is its pages’ gaps in order', () => {
    expect(F.FLOW.map((a) => pagesOf(a, F.draftOf(a)).map((p) => p.key))).toEqual([
      ['ex-what'],
      ['diet-main'],
      ['study'],
      ['week'],
    ]);
    const d = { ...F.exDraft(), gym: true };
    // Part B: the gym's pages in the order asked (where first).
    expect(areaGaps('exercise', d).map((g) => g.label)).toEqual([
      'Where',
      'Experience',
      'Aim',
      'Workouts a week',
      'Your workouts',
    ]);
    // Next says the first gap, as before.
    expect(problemOf('exercise', d)).toBe('Choose where you train');
    expect(F.problemOf('exercise', d)).toBe(problemOf('exercise', d));
    expect(F.exProblem(d)).toBe('Choose where you train');
    expect(problemOf('diet', F.dietDraft())).toBe('Choose what you eat');
    expect(leftLine(areaGaps('diet', F.dietDraft()))).toBe('3 left: What do you eat?, Allergies, How you’ll log food');
    expect(leftLine([])).toBeNull();
    expect(areaGaps('exercise', ready())).toEqual([]);
  });
  it('Next: on a page with gaps nothing moves and the first is said; on the last page the area is saved', () => {
    F.flowView();
    expect(F.pageOf('exercise', F.exDraft())).toBe('ex-what');
    expect(F.nextFrom('exercise', F.exDraft())).toMatchObject({ q: 'ex-what', problem: 'Choose Gym, Cardio or both' });
    // The page shown is held while it is answered (the screen pins it).
    F.pinPage('exercise', 'ex-what');
    expect(F.pageOf('exercise', { ...F.exDraft(), gym: true })).toBe('ex-what');
    expect(F.nextFrom('exercise', { ...F.exDraft(), gym: true })).toBeNull();
    expect(F.pageOf('exercise', { ...F.exDraft(), gym: true })).toBe('gym-where');
    expect(F.nextFrom('exercise', { ...F.exDraft(), gym: true })).toMatchObject({
      q: 'place',
      problem: 'Choose where you train',
    });
    expect(F.flowView()).toBe('exercise');
    F.goPage('exercise', 'gym-days');
    expect(F.nextFrom('exercise', ready())).toBeNull();
    // Yoga batch C: "Stretch at the end of sessions?" is the area's last page.
    expect(F.pageOf('exercise', ready())).toBe('ex-stretch');
    expect(F.nextFrom('exercise', ready())).toBeNull();
    expect(F.flowView()).toBe('diet');
  });
  it('Back: the area before at its last page, else Your health; opened from the last look, Save and see your plan', () => {
    expect(F.backOf('diet', F.dietDraft())).toEqual({ k: 'area', area: 'exercise' });
    expect(F.backOf('exercise', F.exDraft())).toEqual({ k: 'health' });
    F.flowView();
    expect(F.nextFrom('exercise', ready())).toBeNull();
    // In the first run an area gone back to is not "from the last look".
    F.openArea('exercise', 'last');
    expect(F.pageOf('exercise', ready())).toBe('ex-stretch');
    expect(F.fromLast('exercise')).toBe(false);
  });
  it('the page: no "of 1", what is left above Next, Next never switched off', () => {
    const h = renderToStaticMarkup(el('views/setup/Flow.tsx', 'SetupFlow', { view: 'exercise' }));
    expect(h).toContain('data-page="ex-what"');
    expect(h).not.toContain('id="fl-prog"');
    expect(h).toContain('<p id="fl-left" class="left">1 left: What do you want to plan?</p>');
    expect(h).toMatch(/<button type="button" class="btn" aria-describedby="fl-left">Next<\/button>/);
    expect(h).not.toMatch(/aria-disabled="true"[^>]*>Next</);
  });
  it('a page of several: "Exercise · 3 of 7", the question as a heading that takes the focus, Save and see your plan', () => {
    const h = renderToStaticMarkup(
      el('views/setup/Page.tsx', 'PageFrame', {
        area: 'exercise',
        page: 'gym-level',
        at: 3,
        of: 7,
        q: 'How much have you lifted?',
        back: { label: 'Back', go: () => {} },
        gaps: [
          { q: 'level', label: 'Experience', problem: 'Choose your experience' },
          { q: 'aim', label: 'Aim', problem: 'Choose what you want from training' },
        ],
        said: { q: 'level', label: 'Experience', problem: 'Choose your experience' },
        tries: 1,
        next: () => {},
        saveAndSee: () => {},
        children: null,
      }),
    );
    expect(h).toContain('aria-labelledby="fl-q"');
    expect(h).toContain('<p id="fl-prog" class="stepline">Exercise · 3 of 7</p>');
    expect(h).toContain(
      '<h2 id="fl-q" class="qh" tabindex="-1" aria-describedby="fl-prog">How much have you lifted?</h2>',
    );
    expect(h).toContain('<p class="err" role="alert">Choose your experience</p>');
    expect(h).toContain('2 left: Experience, Aim');
    expect(h).toContain('aria-label="Back"');
    expect(h).toMatch(/class="btn tonal">Save and see your plan</);
  });
  it('one question: buttons that are pressed or not, named by the question (no radio group for the arrow keys)', () => {
    const h = renderToStaticMarkup(
      el('components/ui.tsx', 'OptionList', {
        items: [
          { v: 'gym', l: 'Gym' },
          { v: 'home', l: 'Home' },
        ],
        value: 'home',
        onPick: () => {},
      }),
    );
    expect(h).toMatch(/^<div class="list group optlist" role="group" aria-labelledby="fl-q">/);
    expect(h).not.toContain('radio');
    expect(h).toMatch(/aria-pressed="false"><span class="lbl"><span class="what">Gym</);
    expect(h).toMatch(
      /aria-pressed="true"><span class="lbl"><span class="what">Home<\/span><\/span><span class="mark">/,
    );
  });
  it('Next, Create my plan and See my plan are never dimmed (2.45:1 text): full colour, accent-ink on accent', () => {
    const css = src('app/styles.css');
    expect(css).not.toMatch(/\.about \.btn\[aria-disabled/);
    expect(src('app/views/onboarding/about.tsx')).not.toContain('aria-disabled={!!problem');
    expect(src('app/views/setup/Flow.tsx')).not.toContain('aria-disabled');
    expect(css).toMatch(/\.btn\{[^}]*background:var\(--accent\);color:var\(--accent-ink\)/);
  });
});

describe('M4: progress people can read and hear', () => {
  const docs = useDocs;
  const ALL4: SetupArea[] = ['exercise', 'diet', 'study', 'planner'];
  it('parts: About you, Your health (only if asked), each area chosen, Habits, Your plan', () => {
    expect(partsOf(ALL4, true).map((x) => x.name)).toEqual([
      'About you',
      'Your health',
      'Exercise',
      'Nutrition',
      'Study',
      'Your week',
      'Habits',
      'Your plan',
    ]);
    expect(partsOf(['study', 'planner'], false).map((x) => x.name)).toEqual([
      'About you',
      'Study',
      'Your week',
      'Habits',
      'Your plan',
    ]);
  });
  it('where you are, in words and as the bar fills', () => {
    const p = progressOf('exercise', { i: 3, n: 7 }, ALL4, true);
    expect(p).toMatchObject({ parts: 8, k: 3, text: 'Exercise, page 3 of 7. Part 3 of 8.' });
    expect(p.fill).toEqual([1, 1, 3 / 7, 0, 0, 0, 0, 0]);
    expect(progressOf('study', null, ['study', 'planner'], false)).toMatchObject({
      parts: 5,
      k: 2,
      text: 'Study. Part 2 of 5.',
      fill: [1, 1, 0, 0, 0],
    });
    expect(progressOf('plan', null, ['study'], false)).toMatchObject({ parts: 4, k: 4, fill: [1, 1, 1, 1] });
    // About you before anything is ticked: all four areas and Your health are counted.
    // About you in two pages from part C (20 Dec).
    expect(aboutProgress({ exercise: false, diet: false, study: false, planner: false }).text).toBe(
      'About you, page 1 of 2. Part 1 of 8.',
    );
    expect(aboutProgress({ exercise: false, diet: false, study: true, planner: false }).text).toBe(
      'About you, page 1 of 2. Part 1 of 4.',
    );
  });
  it('a progressbar with its words on every set-up screen; no hand-built bar is left', async () => {
    docs();
    F._resetFlowForTest();
    const run: FirstRun = {
      first: 'Sam',
      last: 'Kerr',
      handle: '',
      sex: 'female',
      born: '1996-03',
      areas: { exercise: true, study: true, diet: true, planner: true },
      pic: null,
    };
    expect(
      await finishFirstRun(run, false, {
        saveProfile: async () => true as const,
        savePic: async () => true as const,
        makePic: async () => null,
      }),
    ).toBe(true);
    const bar = (view: string): string =>
      renderToStaticMarkup(el('views/setup/Flow.tsx', 'SetupFlow', { view })).match(
        /<div class="flowbar" role="progressbar"[^>]*>/,
      )?.[0] ?? '';
    expect(bar('health')).toContain('aria-valuetext="Your health. Part 2 of 8."');
    F.skipHealth();
    expect(bar('exercise')).toBe(
      '<div class="flowbar" role="progressbar" aria-label="Set-up" aria-valuemin="0" aria-valuemax="8" aria-valuenow="3" aria-valuetext="Exercise. Part 3 of 8.">',
    );
    expect(bar('habits')).toContain('aria-valuetext="Habits. Part 7 of 8."');
    expect(bar('last')).toContain('aria-valuetext="Your plan. Part 8 of 8."');
    for (const f of ['Flow.tsx', 'Health.tsx', 'Page.tsx'])
      expect(src(`app/views/setup/${f}`), f).not.toContain('className="flowbar" aria-hidden');
    expect(src('app/views/onboarding/about.tsx')).toContain('<Progress p={aboutProgress(areas, page)} />');
  });
});
