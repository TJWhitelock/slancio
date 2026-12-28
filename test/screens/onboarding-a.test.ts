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
import { aboutProgress, partsOf, progressOf } from '../../src/app/lib/pages.ts';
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
  for (const f of ['components/sheets/cardio.tsx', 'views/setup/Flow.tsx', 'views/setup/Page.tsx', 'components/ui.tsx'])
    M[f] = await load(f);
});

const src = (p: string): string => readFileSync(fileURLToPath(new URL(`../../src/${p}`, import.meta.url)), 'utf8');
describe('M3: one day control, letters that wrap, 44px to tap', () => {
  const strip = (h: string): string => h.replace(/\s+/g, ' ');
  const css = src('app/styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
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
  it('Days you could train uses the same control', () => {
    expect(src('app/views/setup/YourWeek.tsx')).toMatch(/<DayChips[\s\S]{0,200}labelledBy=\{`\$\{id\}d`\}/);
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
    const run: FirstRun = {
      first: 'Sam',
      last: 'Kerr',
      handle: '',
      sex: 'female',
      born: '1996-03',
      areas,
      planBy: 'days',
      pic: null,
    };
    expect(await finishFirstRun(run, false, deps)).toBe(true);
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
  const _ready = (): F.ExDraft => {
    const d = { ...F.exDraft(), ...gym };
    return { ...d, split: F.suggested(d) };
  };
  beforeEach(() => fresh());
  it('a page of several: the question as a heading that takes the focus, what is left after Next, Save and see your plan', () => {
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
        tried: true,
        next: () => {},
        saveAndSee: () => {},
        children: null,
      }),
    );
    expect(h).toContain('aria-labelledby="fl-q"');
    // Readiness R3: no "3 of 7" under the title.
    expect(h).not.toContain('id="fl-prog"');
    expect(h).toContain('<h2 id="fl-q" class="qh" tabindex="-1">How much have you lifted?</h2>');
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
  it('parts: About you, each area chosen, Habits, Your plan', () => {
    expect(partsOf(ALL4).map((x) => x.name)).toEqual([
      'About you',
      'Exercise',
      'Nutrition',
      'Study',
      'Your week',
      'Habits',
      'Your plan',
    ]);
    expect(partsOf(['study', 'planner']).map((x) => x.name)).toEqual([
      'About you',
      'Study',
      'Your week',
      'Habits',
      'Your plan',
    ]);
  });
  it('where you are, in words and as the bar fills', () => {
    const p = progressOf('exercise', { i: 3, n: 7 }, ALL4);
    expect(p).toMatchObject({ parts: 7, k: 2, text: 'Exercise, page 3 of 7. Part 2 of 7.' });
    expect(p.fill).toEqual([1, 3 / 7, 0, 0, 0, 0, 0]);
    expect(progressOf('study', null, ['study', 'planner'])).toMatchObject({
      parts: 5,
      k: 2,
      text: 'Study. Part 2 of 5.',
      fill: [1, 1, 0, 0, 0],
    });
    expect(progressOf('plan', null, ['study'])).toMatchObject({ parts: 4, k: 4, fill: [1, 1, 1, 1] });
    // About you before anything is ticked: all four areas are counted.
    // About you in two pages from part C (20 Dec).
    expect(aboutProgress({ exercise: false, diet: false, study: false, planner: false }).text).toBe(
      'About you, page 1 of 2. Part 1 of 7.',
    );
    expect(aboutProgress({ exercise: false, diet: false, study: true, planner: false }).text).toBe(
      'About you, page 1 of 2. Part 1 of 4.',
    );
  });
  // No progress bar at all (owner, 23 Dec, point 3): progressOf and aboutProgress stay (above) but no screen draws one.
  it('no progressbar on any set-up screen, and no hand-built bar', async () => {
    docs();
    F._resetFlowForTest();
    const run: FirstRun = {
      first: 'Sam',
      last: 'Kerr',
      handle: '',
      sex: 'female',
      born: '1996-03',
      areas: { exercise: true, study: true, diet: true, planner: true },
      planBy: 'days',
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
    expect(bar('exercise')).toBe('');
    expect(bar('habits')).toBe('');
    expect(bar('last')).toBe('');
    for (const f of ['Flow.tsx', 'Page.tsx'])
      expect(src(`app/views/setup/${f}`), f).not.toContain('className="flowbar" aria-hidden');
    expect(src('app/views/onboarding/about.tsx')).not.toContain('<Progress');
  });
});
