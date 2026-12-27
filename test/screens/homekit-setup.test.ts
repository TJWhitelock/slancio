// "What do you have at home?" in set-up (home-kit plan, 20 Dec, section 3; owner's answers 1, 5 and 9; mockups 1 and
// 3): a page after Where = Home, eight rows, nothing picked, pick all that apply, Nothing clears the rest, one line,
// the optional heaviest dumbbell, Next held until one is picked, the split chosen again on a change, and the kit kept.
// Made-up people only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { areaGaps, pagesOf } from '../../src/app/lib/pages.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { exerciseOf } from '../../src/shared/model/exerciseplan.ts';
import { flipKit } from '../../src/app/lib/kit.ts';
import { useDocs as docs } from '../fixtures.ts';

type Mod = Record<string, unknown>;
const M: Record<string, Mod> = {};
beforeAll(async () => {
  M.flow = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/setup/Flow.tsx', import.meta.url))
  )) as Mod;
});
async function fresh(): Promise<void> {
  docs();
  F._resetFlowForTest();
  const run: FirstRun = {
    first: 'Sam',
    last: 'Kerr',
    handle: '',
    sex: 'female',
    born: '1996-03',
    areas: { exercise: true, study: false, diet: false, planner: false },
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
}
const text = (d: Partial<F.ExDraft>, page: string): string => {
  F.keepDraft('exercise', { ...F.exDraft(), ...d } as never);
  F.goPage('exercise', page);
  return renderToStaticMarkup(
    createElement(M.flow?.SetupFlow as FunctionComponent<Record<string, unknown>>, { view: 'exercise' }),
  )
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, '’')
    .replace(/\s+/g, ' ');
};
const home: Partial<F.ExDraft> = { gym: true, place: 'home' };

describe('the page', () => {
  beforeEach(() => fresh());
  it('comes straight after Where, for Home only', () => {
    const keys = (d: Partial<F.ExDraft>) => pagesOf('exercise', { ...F.exDraft(), ...d }).map((p) => p.key);
    expect(keys(home).slice(0, 4)).toEqual(['ex-what', 'gym-where', 'gym-kit', 'gym-level']);
    expect(keys({ gym: true, place: 'gym' })).not.toContain('gym-kit');
  });
  it('eight rows, nothing picked, and one line', () => {
    const t = text(home, 'gym-kit');
    expect(t).toContain(
      'What do you have at home? Pick all that apply. A sturdy chair and a rucksack count. Nothing Resistance bands Pull-up bar Dumbbells Kettlebell Bench Sturdy chair or step Rucksack you can fill',
    );
    expect(t).not.toMatch(/Heaviest dumbbell/);
    expect(F.exDraft().kit).toBeNull();
  });
  it('Next says what is missing until one is picked', () => {
    expect(areaGaps('exercise', { ...F.exDraft(), ...home }).map((g) => g.problem)[0]).toBe(
      'Choose what you have at home',
    );
    expect(areaGaps('exercise', { ...F.exDraft(), ...home, kit: [] }).map((g) => g.problem)[0]).not.toBe(
      'Choose what you have at home',
    );
  });
  it('Nothing clears the others; any other clears Nothing', () => {
    expect(flipKit(['bench', 'bar'], 'none')).toEqual([]);
    expect(flipKit([], 'bar')).toEqual(['bar']);
    expect(flipKit(null, 'none')).toEqual([]);
    expect(flipKit(['bar'], 'bar')).toEqual(null);
    expect(flipKit(['bar', 'bench'], 'bar')).toEqual(['bench']);
    expect(flipKit([], 'none')).toEqual(null);
  });
  it('Dumbbells ticked: the optional heaviest dumbbell', () => {
    expect(text({ ...home, kit: ['dumbbells'] }, 'gym-kit')).toContain('Heaviest dumbbell (each), kg');
  });
});

describe('saving', () => {
  beforeEach(() => fresh());
  it('builds the plan from the kit and keeps it for Settings', () => {
    const d: F.ExDraft = {
      ...F.exDraft(),
      ...home,
      kit: ['chair', 'rucksack'],
      dbMax: null,
      level: 'some',
      aim: 'general',
      lifts: 3,
      split: 'fb3',
    };
    expect(F.saveArea('exercise', d)).toBeNull();
    expect(cfg().settings.homeKit).toEqual(['chair', 'rucksack']);
    expect(exerciseOf(cfg()).plan?.split?.kit).toEqual(['chair', 'rucksack']);
    expect((cfg().trainer as { kit?: unknown } | undefined)?.kit).toEqual(['chair', 'rucksack']);
    const ids = Object.values(cfg().workouts).flatMap((w) => w.items.map((e) => e.id));
    expect(ids).toContain('rucksquat');
    expect(ids).not.toContain('gobletsquat');
  });
  it('a plan from before reads as dumbbells and a bench when opened again', () => {
    const d: F.ExDraft = {
      ...F.exDraft(),
      ...home,
      kit: ['dumbbells', 'bench'],
      level: 'some',
      aim: 'general',
      lifts: 3,
      split: 'fb3',
    };
    expect(F.saveArea('exercise', d)).toBeNull();
    // As a plan from before the kit was asked: no kit anywhere.
    delete (cfg().trainer as { kit?: unknown } | undefined)?.kit;
    const s = exerciseOf(cfg()).plan?.split;
    if (s) delete s.kit;
    delete cfg().settings.homeKit;
    F._resetFlowForTest();
    expect(F.draftOf('exercise').kit).toEqual(['dumbbells', 'bench']);
  });
});
