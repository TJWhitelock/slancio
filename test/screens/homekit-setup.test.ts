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
const _text = (d: Partial<F.ExDraft>, page: string): string => {
  F.keepDraft('exercise', { ...F.exDraft(), ...d } as never);
  F.goPage('exercise', page);
  return renderToStaticMarkup(
    createElement(M.flow?.SetupFlow as FunctionComponent<Record<string, unknown>>, { view: 'exercise' }),
  )
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, '’')
    .replace(/\s+/g, ' ');
};
const _home: Partial<F.ExDraft> = { gym: true, place: 'home' };

describe('the page', () => {
  beforeEach(() => fresh());
  it('Nothing clears the others; any other clears Nothing', () => {
    expect(flipKit(['bench', 'bar'], 'none')).toEqual([]);
    expect(flipKit([], 'bar')).toEqual(['bar']);
    expect(flipKit(null, 'none')).toEqual([]);
    expect(flipKit(['bar'], 'bar')).toEqual(null);
    expect(flipKit(['bar', 'bench'], 'bar')).toEqual(['bench']);
    expect(flipKit([], 'none')).toEqual(null);
  });
});
