// Exercise set-up rework (19 Dec, the owner approved the plan and the 14 recommended mockups; Fable's review D9, D10 and
// story 8). C1: Where is Gym or Home, "Back after 3 months or more", one home-kit line, "Gentler start at 65 and over"
// on the Experience row, an eased session keeps its distance, time and time of day, and two drawing fixes (sub-lines
// at caption size, activity chips 44px tall). Made-up people only.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { today } from '../../src/shared/model/dates.ts';
import { type CardioPlan, defaultCardio, easeFixed } from '../../src/shared/model/cardio.ts';
import { choose, cleanAnswers } from '../../src/shared/model/trainer.ts';
import { useDocs } from '../fixtures.ts';

type Screen = FunctionComponent<Record<string, unknown>>;
const V: Record<string, Screen> = {};
async function load(file: string, name: string): Promise<void> {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
  )) as Record<string, Screen>;
  V[name] = m[name] as Screen;
}
const text = (name: string, props: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(createElement(V[name] as Screen, props))
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;| /g, ' ')
    .replace(/\s+/g, ' ');
const src = (p: string): string => readFileSync(fileURLToPath(new URL(`../../src/${p}`, import.meta.url)), 'utf8');
const css = src('app/styles.css');

const year = Number(today().slice(0, 4)),
  docs = useDocs;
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
const gymDraft = (p: Partial<F.ExDraft> = {}): F.ExDraft => ({ ...F.exDraft(), gym: true, lifts: 3, ...p });
const exercise = (d: F.ExDraft): string => {
  F.keepDraft('exercise', d);
  return text('SetupFlow', { view: 'exercise' });
};
const KIT = 'Home uses dumbbells and a bench.';

beforeAll(async () => {
  await load('views/setup/Flow.tsx', 'SetupFlow');
  await load('views/settings/trainer.tsx', 'TrainerQuestions');
});

describe('C1: Where is Gym or Home', () => {
  beforeEach(() => fresh());
  it('"Both" is gone: the place is Gym or Home, and the answers say which', () => {
    // @ts-expect-error: "Both" is no longer an answer.
    const both: F.Place = 'both';
    expect(both).toBe('both');
    expect(F.trainerOf(gymDraft({ place: 'home' })).place).toBe('home');
    expect(F.trainerOf(gymDraft({ place: 'gym' })).place).toBe('gym');
    expect(src('app/views/setup/Flow.tsx')).not.toMatch(/l: 'Both'/);
  });
  it('the home-kit line shows under the Where row once Home is picked, and not for Gym', () => {
    expect(exercise(gymDraft({ place: 'home' }))).toContain(`Where ${KIT} Home`);
    expect(exercise(gymDraft({ place: 'gym' }))).not.toContain(KIT);
    expect(exercise(gymDraft())).not.toContain(KIT);
  });
  it('the Where sheet carries the same line before the choice', () => {
    // The sheet's body is drawn in the browser (e2e/setup.spec.ts); here: the field passes it as its note.
    expect(src('app/views/setup/Flow.tsx')).toMatch(/note=\{HOME_KIT\}/);
    expect(src('app/components/pickers.tsx')).toMatch(/note\?: string/);
  });
  it('the split card says the same line for home, and no pull-up bar', () => {
    const notes = choose(cleanAnswers({ days: 3, place: 'home', level: 'some', aim: 'general' }), 'fb3').card.notes;
    expect(notes).toContain(KIT);
    expect(notes.join(' ')).not.toMatch(/pull-up bar|bodyweight versions/);
    expect(choose(cleanAnswers({ days: 3, place: 'gym' }), 'fb3').card.notes).not.toContain(KIT);
  });
});

describe('C1: Experience', () => {
  it('"Back after 3 months or more" in set-up and in Settings', async () => {
    await fresh();
    expect(exercise(gymDraft({ place: 'gym', level: 'back' }))).toContain('Experience Back after 3 months or more');
    const s = text('TrainerQuestions', { a: cleanAnswers({ days: 3 }), set: () => {} });
    expect(s).toContain('Back after 3 months or more');
    expect(s).not.toMatch(/Back after a break/);
  });
  it('"Gentler start at 65 and over" under the row only for someone 65 or over', async () => {
    await fresh(`${year - 70}-01`);
    expect(exercise(gymDraft({ place: 'gym', level: 'some' }))).toContain(
      'Experience Gentler start at 65 and over Some',
    );
    await fresh(`${year - 40}-01`);
    expect(exercise(gymDraft({ place: 'gym', level: 'some' }))).not.toContain('Gentler start');
  });
});

describe('C1: making a fixed session easy keeps its distance, time and time of day', () => {
  it('drops only the format and the hard type', () => {
    const p: CardioPlan = {
      ...defaultCardio(today()),
      own: true,
      fixed: [{ id: 'c1', day: 5, act: 'run', type: 'intervals', fmt: 'i400', km: 8, mins: 50, at: '07:00' }],
    };
    expect(easeFixed(p, 'c1')?.fixed).toEqual([
      { id: 'c1', day: 5, act: 'run', type: 'easy', km: 8, mins: 50, at: '07:00' },
    ]);
  });
});

describe('C1: drawing fixes the mockups found', () => {
  it('sub-lines under set-up rows are caption size, not heading size', () => {
    const rule = css.match(/\.fgroup div\.f > span small\.fsub\{[^}]*\}/)?.[0] ?? '';
    expect(rule).toContain('font-size:var(--t-cap)');
  });
  it('activity chips in set-up and the session editor are 44px tall', () => {
    expect(css).toMatch(/\.chips\.tap \.chip\{min-height:var\(--tap\)\}/);
    expect(src('app/views/setup/Flow.tsx')).toMatch(
      /className="chips tap" role="group" aria-labelledby="fl-cardio-acts"/,
    );
    expect(src('app/components/sheets/cardio.tsx')).toMatch(/label="Activity"[\s\S]{0,800}className="chips tap"/);
  });
});
