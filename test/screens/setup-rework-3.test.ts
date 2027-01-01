// Exercise set-up rework, chunk 3 (19 Dec; Fable's review D4–D8, stories 21–27, M1–M4, M6, M9, M16, M20; the owner's
// answers and the approved mockups, screens 6 and 7). C8: Walk and Other in set-up, the cardio plan and on Today as
// ordinary session rows. Made-up people only.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import type { CardioExtra, CardioSession } from '../../src/shared/model/cardio.ts';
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
/** C11: a usual session for each activity (only those picked are kept). */
const USUAL = { run: { mins: 30 }, cycle: { mins: 30 }, swim: { mins: 30 }, row: { mins: 30 } };
const EVERY = [0, 1, 2, 3, 4, 5, 6];
const _run = (id: string, day: number): CardioSession => ({ id, day, act: 'run', type: 'easy', mins: 30 });
const walk: CardioExtra = { id: 'e1', act: 'walk', type: 'easy', days: EVERY };
const match: CardioExtra = { id: 'e2', act: 'other', name: 'Football', type: 'tempo', days: [0] };
const cardioDraft = (p: Partial<F.ExDraft> = {}): F.ExDraft => ({ ...F.exDraft(), cardio: 'yes', ...p });
/** The Exercise step at one of its pages (onboarding redesign, 20 Dec: Cardio as short pages). */
const _exercise = (d: F.ExDraft, page?: string): string => {
  F.keepDraft('exercise', d);
  if (page) F.goPage('exercise', page);
  return text('SetupFlow', { view: 'exercise' });
};

beforeAll(async () => {
  await load('views/setup/Flow.tsx', 'SetupFlow');
  await load('components/sheets/cardio.tsx', 'SessionEditor');
});

describe('C8: Walk and Other in set-up', () => {
  beforeEach(() => fresh());
  it('a kept draft with walks is cleaned value by value', () => {
    const m = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
    });
    F.keepDraft('exercise', cardioDraft({ cardioWay: 'own', cardioExtra: [walk, { ...match, days: [] }] }));
    F._resetFlowForTest();
    expect(F.draftOf('exercise').cardioExtra).toEqual([walk]);
  });
});

afterEach(() => vi.unstubAllGlobals());
describe('C8: the session editor (screen 7)', () => {
  const ed = (p: Record<string, unknown>): string =>
    text('SessionEditor', { taken: new Set<number>(), pick: { current: () => ({ ok: false, problem: '' }) }, ...p });
  it('a new session lists Walk and Other after the sports and the class', () => {
    expect(ed({ extras: true })).toMatch(/Running .*A class Walk Other/);
    expect(ed({})).not.toContain('Walk');
  });
  it('an Other: Name, the days with Every day, Easy (suggested) or Hard, Time (optional)', () => {
    const t = ed({ extras: true, startExtra: match });
    expect(t).toContain('Name');
    // The one day control (20 Dec): letters, each read as its full name.
    expect(t).toMatch(/M T W T F S S Every day/);
    expect(t).toContain('Easy-going Suggested');
    expect(t).toContain('Hard work (a match, a hard class)');
    expect(t).toContain('Time (optional)');
    // No sports to switch to, and nothing about building or measuring.
    expect(t).not.toContain('Running');
    expect(t).not.toContain('Keep the same');
    expect(t).not.toContain('How it’s measured');
  });
  it('a walk has no name and no Easy or Hard', () => {
    const t = ed({ extras: true, startExtra: walk });
    expect(t).not.toContain('Name');
    expect(t).not.toContain('Hard work (a match');
    expect(t).toContain('Every day');
  });
  it('hands back the walk or the Other, and names what is missing', () => {
    const pick = { current: (() => ({ ok: false, problem: '' })) as () => unknown };
    renderToStaticMarkup(
      createElement(V.SessionEditor as Screen, { taken: new Set(), pick, extras: true, startExtra: match }),
    );
    expect(pick.current()).toEqual({
      ok: true,
      x: { id: 'e2', act: 'other', name: 'Football', type: 'tempo', days: [0] },
    });
    renderToStaticMarkup(
      createElement(V.SessionEditor as Screen, {
        taken: new Set(),
        pick,
        extras: true,
        startExtra: { ...match, days: [] },
      }),
    );
    expect(pick.current()).toEqual({ ok: false, problem: 'Choose the days.' });
  });
});

describe('C9: the running question in Suggest a week', () => {
  beforeEach(() => fresh());
  const _suggest = (p: Partial<F.ExDraft> = {}): F.ExDraft =>
    cardioDraft({ cardioWay: 'suggest', cardioSet: 'no', cardioActs: ['run'], cardioPer: 3, cardioUsual: USUAL, ...p });
  it('the editor asks running’s experience (design B), history first', () => {
    const pick = { current: (() => ({ ok: false, problem: '' })) as () => unknown };
    const html = renderToStaticMarkup(
      createElement(V.SessionEditor as Screen, {
        taken: new Set(),
        pick,
        run: { onLadder: false },
        start: { id: 'c1', day: 6, act: 'run', type: 'long', km: 10, keep: true },
      }),
    );
    expect(strip(html)).toContain('Running experience');
    expect(strip(html)).toContain('Tap the step that fits you.');
    // Today's question once the history is picked.
    expect(strip(html)).not.toContain('How long can you run today');
    expect(pick.current()).toMatchObject({ ok: false, problem: 'Choose your running experience.' });
  });
});

describe('Review fixes for C5–C7 in set-up', () => {
  beforeEach(() => fresh());
  const _gymDraft = (p: Partial<F.ExDraft> = {}): F.ExDraft => ({
    ...F.exDraft(),
    gym: true,
    lifts: 3,
    place: 'gym',
    equip: 'mix',
    level: 'some',
    aim: 'general',
    split: 'ulfb3',
    ...p,
  });
  it('7. one test for lifting everywhere Your week asks about the gym', () => {
    for (const f of ['app/views/setup/AreaSetup.tsx', 'app/lib/changes/setup.ts'])
      expect(src(f)).not.toMatch(/settings\.lifts > 0/);
  });
});
