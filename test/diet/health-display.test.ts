// Health answers, what shows (backlog C1–C4, owner, 20 Dec, Mockups 4 and 6, Q5 and Q12): the Nutrition step under
// pregnancy (no "Lose fat", one line under Aim) and under Eating, now (protein only, no weigh-ins, one line); What you
// track with locked rows under Eating, now; calories, weigh-ins and measurements can't be switched on there. Made-up
// people only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import * as plan from '../../src/app/lib/changes/plan.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import * as W from '../../src/app/lib/healthwords.ts';
import type { Health } from '../../src/shared/model/healthanswers.ts';
import { useDocs } from '../fixtures.ts';

const docs = useDocs;
const OFF = { kcal: false, weigh: false, body: false, goUp: false, loss: false };
const run: FirstRun = {
  first: 'Sam',
  last: 'Kerr',
  handle: '',
  sex: 'female',
  born: '1996-03',
  areas: { exercise: false, diet: true, study: false, planner: false },
  pic: null,
};
const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };
const V: Record<string, FunctionComponent<Record<string, unknown>>> = {};
const text = (name: string, p: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(createElement(V[name] as FunctionComponent<Record<string, unknown>>, p))
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, '’')
    .replace(/\s+/g, ' ');
const html = (name: string, p: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(createElement(V[name] as FunctionComponent<Record<string, unknown>>, p));
beforeAll(async () => {
  for (const [file, name] of [
    ['views/setup/Flow.tsx', 'SetupFlow'],
    ['views/settings/track.tsx', 'Track'],
  ] as const) {
    const m = (await import(
      /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
    )) as Record<string, FunctionComponent<Record<string, unknown>>>;
    V[name] = m[name] as FunctionComponent<Record<string, unknown>>;
  }
});
/** The Nutrition step at a page (onboarding redesign, 20 Dec: the calculator as pages). */
async function nutrition(h: Health, d: Partial<F.DietDraft> = {}, page?: string): Promise<string> {
  docs();
  F._resetFlowForTest();
  expect(await finishFirstRun(run, false, deps)).toBe(true);
  F.saveHealthStep(h, OFF);
  F.keepDraft('diet', { ...F.dietDraft(), food: 'mfp', ...d });
  if (page) F.goPage('diet', page);
  return text('SetupFlow', { view: 'diet' });
}

describe('the Nutrition step (Mockup 4)', () => {
  it('pregnant: no "Lose fat", one line under Aim, weigh-ins stay', async () => {
    const t = await nutrition({ v: 1, baby: 'pregnant' }, { targets: 'calc' }, 'calc-aim');
    expect(t).toContain('Hold steady');
    expect(t).not.toContain('Lose fat Hold');
    expect(t).toContain(W.noLoss(1400));
    F.goPage('diet', 'calc-result');
    expect(text('SetupFlow', { view: 'diet' })).toContain('How often do you want to weigh in?');
  });
  it('Eating, now: protein only, no weigh-ins, one line', async () => {
    const t = await nutrition({ v: 1, eat: 'now' }, { targets: 'own' });
    expect(t).toContain('A daily goal for protein');
    expect(t).toContain('I know my number');
    expect(t).not.toContain('Calories and protein');
    expect(t).not.toContain('How often do you want to weigh in?');
    expect(t).toContain(W.DIET_HIDDEN);
  });
  it('Eating, now: saves protein only, with calories off', async () => {
    await nutrition({ v: 1, eat: 'now' });
    const d = { ...F.dietDraft(), diet: 'any' as const, allergens: [], food: 'mfp' as const, targets: 'own' as const };
    expect(F.dietProblem(d)).toBe('Enter your protein');
    expect(F.saveArea('diet', { ...d, protein: 110 })).toBeNull();
    const s = cfg().settings;
    expect([s.kcal, s.protein, s.track.kcal, s.track.weight]).toEqual([0, 110, false, false]);
  });
  it('Eating, in the past with weigh-ins switched back on: weigh-ins asked, calories not', async () => {
    docs();
    F._resetFlowForTest();
    expect(await finishFirstRun(run, false, deps)).toBe(true);
    F.saveHealthStep({ v: 1, eat: 'past' }, { ...OFF, weigh: true });
    F.keepDraft('diet', { ...F.dietDraft(), food: 'mfp' });
    const t = text('SetupFlow', { view: 'diet' });
    expect(t).toContain('A daily goal for protein');
    expect(t).not.toContain(W.DIET_HIDDEN);
    // Weigh-ins with the calculator (owner, 20 Dec).
    F.keepDraft('diet', { ...F.dietDraft(), food: 'mfp', targets: 'calc' });
    F.goPage('diet', 'calc-result');
    expect(text('SetupFlow', { view: 'diet' })).toContain('How often do you want to weigh in?');
  });
});

describe('What you track (Mockup 6, Q12)', () => {
  const eatingNow = (): void =>
    docs({}, (c) => {
      c.settings.track.food = 'mfp';
      c.settings.health = { v: 1, eat: 'now' };
    });
  it('weigh-ins, measurements and calories are locked, each saying why, with the foot', () => {
    eatingNow();
    const t = text('Track'),
      h = html('Track');
    expect(t.split(W.LOCKED).length - 1).toBe(3);
    expect(t).toContain(W.LOCKED_FOOT);
    expect(h.match(/aria-disabled="true"/g)?.length).toBe(3);
    // Daily habits stay free.
    expect(t).toMatch(/Daily habits Steps, brisk minutes and your own habits (?!Off)/);
  });
  it('none can be switched on while the answer is given', () => {
    eatingNow();
    plan.setTrack({ weight: true, body: true, kcal: true });
    const tr = cfg().settings.track;
    expect([tr.weight, tr.body, tr.kcal]).toEqual([false, false, false]);
  });
  it('free switches without the answer', () => {
    docs({}, (c) => {
      c.settings.track.food = 'mfp';
    });
    expect(text('Track')).not.toContain(W.LOCKED);
    plan.setTrack({ weight: true });
    expect(cfg().settings.track.weight).toBe(true);
  });
});
