import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import * as A from '../../src/app/lib/actions.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import { useDocs } from '../fixtures.ts';

type Screen = FunctionComponent<Record<string, unknown>>;
const V: Record<string, Screen> = {};
async function load(file: string, name: string): Promise<void> {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
  )) as Record<string, Screen>;
  V[name] = m[name] as Screen;
}
const html = (name: string, props: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(createElement(V[name] as Screen, props));

beforeAll(async () => {
  await load('views/setup/Flow.tsx', 'SetupFlow');
  await load('views/settings/areas.tsx', 'ExerciseSettings');
});

// Called under another name: Biome's hooks rule reads useDocs inside a plain function as a React hook.
const docs = useDocs;
async function _fresh(): Promise<void> {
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
  const deps = {
    saveProfile: async () => true as const,
    savePic: async () => true as const,
    makePic: async () => null,
  };
  expect(await finishFirstRun(run, false, deps)).toBe(true);
}
const _gym = (p: Partial<F.ExDraft> = {}): F.ExDraft => ({
  ...F.exDraft(),
  gym: true,
  lifts: 3,
  place: 'gym',
  equip: 'mix',
  level: 'some',
  aim: 'general',
  split: 'ppl3',
  ...p,
});
const _ctx = { planner: false };

describe('the set-up page', () => {
  it('opened again, the page has the answer saved', () => {
    useDocs();
    F._resetFlowForTest();
    A.setStretchEnd(10);
    expect(F.draftOf('exercise').stretch).toBe(10);
  });
});

describe('Settings › Exercise', () => {
  it('the same question, none selected until answered, with the library (no help screen: readiness P15)', () => {
    useDocs();
    let h = html('ExerciseSettings');
    expect(h).toContain('Stretch at the end of sessions?');
    expect(h).toContain('For flexibility. Optional.');
    expect(h).not.toMatch(/aria-checked="true"[^>]*>(No|5 minutes|10 minutes)</);
    expect(h).toContain('Stretches');
    expect(h).not.toContain('What stretching does');
    A.setStretchEnd(5);
    h = html('ExerciseSettings');
    expect(h).toMatch(/aria-checked="true"[^>]*>5 minutes</);
  });
  it('“Tick Stretch for today too?” is there only with a Stretch habit, none selected until answered', () => {
    useDocs();
    expect(html('ExerciseSettings')).not.toContain('Tick Stretch for today too?');
    useDocs({}, (c) => {
      c.habits.push({ k: 'hs', label: 'Stretch', sub: '', routine: 'stretch' });
    });
    let h = html('ExerciseSettings');
    expect(h).toContain('Tick Stretch for today too?');
    expect(h).not.toMatch(/aria-checked="true"[^>]*>(Yes, always|No, keep them separate)</);
    A.setStretchTick('never');
    h = html('ExerciseSettings');
    expect(h).toMatch(/aria-checked="true"[^>]*>No, keep them separate</);
  });
});

describe('stored', () => {
  it('the size is No (0), 5 or 10; the tick answer is always or never; anything else is dropped', () => {
    const c = defaultCfg(),
      s = c.settings as unknown as Record<string, unknown>;
    s.stretchEnd = 5;
    s.stretchTick = 'always';
    expect(cleanCfg(c).settings.stretchEnd).toBe(5);
    expect(cleanCfg(c).settings.stretchTick).toBe('always');
    s.stretchEnd = 0;
    s.stretchTick = 'never';
    expect(cleanCfg(c).settings.stretchEnd).toBe(0);
    expect(cleanCfg(c).settings.stretchTick).toBe('never');
    s.stretchEnd = 7;
    s.stretchTick = 'sometimes';
    expect(cleanCfg(c).settings.stretchEnd).toBeUndefined();
    expect(cleanCfg(c).settings.stretchTick).toBeUndefined();
  });
  it('No answer, no step, and nothing is set for the person', () => {
    expect(defaultCfg().settings.stretchEnd).toBeUndefined();
    expect(defaultCfg().settings.stretchTick).toBeUndefined();
  });
});
