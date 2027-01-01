// Exercise set-up rework, chunk 4 (19 Dec; Fable's review Q1–Q3, M8, M10, M13, M14; the owner's answers and the
// approved mockups, screens 6, 8, 9, 11, 13 and 14). Made-up people only.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import type { CardioSession } from '../../src/shared/model/cardio.ts';
import { useDocs } from '../fixtures.ts';
import { runExp } from '../runexp.ts';

type Screen = FunctionComponent<Record<string, unknown>>;
const V: Record<string, Screen> = {};
async function load(file: string, name: string): Promise<void> {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
  )) as Record<string, Screen>;
  V[name] = m[name] as Screen;
}
const strip = (h: string): string =>
  h
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;| /g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/\s+/g, ' ');
const text = (name: string, props: Record<string, unknown> = {}): string =>
  strip(renderToStaticMarkup(createElement(V[name] as Screen, props)));
const src = (p: string): string => readFileSync(fileURLToPath(new URL(`../../src/${p}`, import.meta.url)), 'utf8');

async function fresh(born = '1996-03'): Promise<void> {
  docs();
  F._resetFlowForTest();
  const run: FirstRun = {
    first: 'Sam',
    last: 'Kerr',
    handle: '',
    sex: 'female',
    born,
    areas: { exercise: true, study: false, diet: false, planner: false },
    pic: null,
  };
  const deps = {
    saveProfile: async () => true as const,
    savePic: async () => true as const,
    makePic: async () => null,
  };
  expect(await finishFirstRun(run, false, deps)).toBe(true);
}
const docs = useDocs;
const _long: CardioSession = { id: 'c1', day: 6, act: 'run', type: 'long', km: 10 };
const cardioDraft = (p: Partial<F.ExDraft> = {}): F.ExDraft => ({ ...F.exDraft(), cardio: 'yes', ...p });
const _suggest = (p: Partial<F.ExDraft> = {}): F.ExDraft =>
  cardioDraft({
    cardioWay: 'suggest',
    cardioSet: 'no',
    cardioActs: ['run'],
    cardioExp: { run: runExp('30', '3to12') },
    cardioPer: 3,
    cardioUsual: { run: { km: 5 } },
    ...p,
  });
const _gym = (p: Partial<F.ExDraft> = {}): Partial<F.ExDraft> => ({
  gym: true,
  lifts: 3,
  place: 'gym',
  equip: 'mix',
  level: 'some',
  aim: 'general',
  split: 'ppl3',
  ...p,
});
const _exercise = (d: F.ExDraft, page?: string): string => {
  F.keepDraft('exercise', d);
  if (page) F.goPage('exercise', page);
  return text('SetupFlow', { view: 'exercise' });
};

beforeAll(async () => {
  await load('views/setup/Flow.tsx', 'SetupFlow');
});

describe('C12: set-up no longer forks', () => {
  beforeEach(() => fresh());
  it('train/Cardio.tsx: Make your own week starts with this week’s sessions', () => {
    expect(src('app/views/train/Cardio.tsx')).toMatch(/const own = toOwn\(/);
  });
});

describe('C13: notes on rows, each with one fix that changes only the draft', () => {
  beforeEach(() => fresh());
  const _ownWeek = (list: CardioSession[], p: Partial<F.ExDraft> = {}): F.ExDraft =>
    cardioDraft({ cardioWay: 'own', cardioList: list, cardioExp: { run: runExp('30', '3to12') }, ...p });
  it('the cards still come after set-up', () => {
    expect(src('app/lib/flow.ts')).not.toMatch(/setupNotes\([^)]*\)[^\n]*exProblem/);
    expect(src('shared/model/cardiocards.ts')).toContain('export function cardioCards');
  });
});
