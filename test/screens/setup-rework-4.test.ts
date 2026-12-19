// Exercise set-up rework, chunk 4 (19 Dec; Fable's review Q1–Q3, M8, M10, M13, M14; the owner's answers and the
// approved mockups, screens 6, 8, 9, 11, 13 and 14). Made-up people only.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { today } from '../../src/shared/model/dates.ts';
import { type CardioSession, weekPlan } from '../../src/shared/model/cardio.ts';
import { exerciseOf } from '../../src/shared/model/exerciseplan.ts';
import { useDocs } from '../fixtures.ts';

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
const long: CardioSession = { id: 'c1', day: 6, act: 'run', type: 'long', km: 10 };
const cardioDraft = (p: Partial<F.ExDraft> = {}): F.ExDraft => ({ ...F.exDraft(), cardio: 'yes', ...p });
const suggest = (p: Partial<F.ExDraft> = {}): F.ExDraft =>
  cardioDraft({
    cardioWay: 'suggest',
    cardioActs: ['run'],
    cardioRun: '30',
    cardioRunFor: '3to12',
    cardioPer: 3,
    cardioUsual: { run: { km: 5 } },
    ...p,
  });
const gym = (p: Partial<F.ExDraft> = {}): Partial<F.ExDraft> => ({
  gym: true,
  lifts: 3,
  place: 'gym',
  level: 'some',
  aim: 'general',
  split: 'ppl3',
  ...p,
});
const exercise = (d: F.ExDraft): string => {
  F.keepDraft('exercise', d);
  return text('SetupFlow', { view: 'exercise' });
};

beforeAll(async () => {
  await load('views/setup/Flow.tsx', 'SetupFlow');
});

describe('C12: the suggested week, read-only, and Edit as my own week', () => {
  beforeEach(() => fresh());
  it('shown under the questions once they are answered, the legs from the placed gym days', () => {
    const d = suggest({ ...gym(), cardioList: [long] }),
      t = exercise(d);
    expect(t).toContain('Suggested week');
    expect(t).toContain('Edit as my own week');
    // Push, pull, legs placed round the Saturday long run: legs on Monday.
    expect(t).toMatch(/Mon Legs/);
    expect(t).toMatch(/Sat Long run 10 km/);
    expect(t).toMatch(/Run 5 km · easy/);
    // Not before the questions are answered.
    expect(exercise(suggest({ cardioPer: null }))).not.toContain('Suggested week');
    expect(exercise({ ...suggest(), cardioWay: 'own' })).not.toContain('Suggested week');
  });
  it('the preview and the saved week come from one place: what is shown is what is saved', () => {
    const d = suggest({ ...gym(), cardioList: [long] }),
      shown = F.suggestPreview(d);
    expect(F.saveArea('exercise', d)).toBeNull();
    const c = exerciseOf(cfg()).plan?.cardio;
    expect(c).toBeTruthy();
    const w = weekPlan({ plan: c as never, date: today(), legs: F.draftLegsDays(d) });
    for (const s of w.sessions) expect(shown?.find((r) => r.day === s.day)?.items.length).toBeGreaterThan(0);
    expect(src('app/lib/flow.ts')).toMatch(/\? draftCardio\(d, t\)/);
  });
  it('Edit as my own week: this week’s sessions become My own week’s list, each editable', () => {
    const d = suggest({ ...gym(), cardioList: [long] }),
      own = F.editAsOwn(d);
    expect(own.cardioWay).toBe('own');
    expect(own.cardioList?.map((s) => s.day).sort()).toEqual(
      (F.suggestPreview(d) ?? [])
        .filter((r) => r.items.some((x) => !/^(Push|Pull|Legs)$/.test(x)))
        .map((r) => r.day)
        .sort(),
    );
    expect(own.cardioList?.find((s) => s.day === 6)).toMatchObject({ type: 'long', km: 10 });
    const t = exercise(own);
    expect(t).toContain('Run 10 km');
    expect(t).toContain('Run 5 km');
  });
});

describe('C12: switching My own week to Suggest a week', () => {
  beforeEach(() => fresh());
  it('says what goes before anything changes, only when something would', () => {
    const any: CardioSession = { id: 'c2', day: 2, act: 'swim', type: 'easy', mins: 30, any: true };
    expect(F.switchLoses(cardioDraft({ cardioWay: 'own', cardioList: [long, any] }))).toBe(true);
    expect(F.switchLoses(cardioDraft({ cardioWay: 'own', cardioList: [{ ...long, keep: true }] }))).toBe(true);
    expect(F.switchLoses(cardioDraft({ cardioWay: 'own', cardioList: [long] }))).toBe(false);
    const s = src('app/views/setup/Flow.tsx');
    expect(s).toContain('Any-day sessions and ‘keep the same’ go when you switch.');
    expect(s).toContain('Keep my own week');
  });
  it('train/Cardio.tsx: Make your own week starts with this week’s sessions', () => {
    expect(src('app/views/train/Cardio.tsx')).toMatch(/const own = toOwn\(/);
  });
});
