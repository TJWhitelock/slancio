// "Your health" in the first run (backlog C1–C4, owner, 20 Dec, Mockups 1 and 2): one optional screen straight after
// About you when Exercise or Nutrition is planned, nothing selected; Next saves what is answered; Skip stores that it was
// skipped, so it never comes back; existing plans see only the Settings row (Q1). Made-up people only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { cfg } from '../../src/app/lib/docs.ts';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { previewOf } from '../../src/app/lib/health.ts';
import * as W from '../../src/app/lib/healthwords.ts';
import { type Health, healthGiven } from '../../src/shared/model/healthanswers.ts';
import { useDocs } from '../fixtures.ts';

const docs = useDocs;

const NONE = { exercise: false, diet: false, study: false, planner: false };
const run = (o: Partial<FirstRun> = {}): FirstRun => ({
  first: 'Sam',
  last: 'Kerr',
  handle: '',
  sex: 'female',
  born: '1996-03',
  areas: { ...NONE, exercise: true, diet: true },
  pic: null,
  ...o,
});
const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };
async function fresh(o: Partial<FirstRun> = {}): Promise<void> {
  docs();
  F._resetFlowForTest();
  expect(await finishFirstRun(run(o), false, deps)).toBe(true);
}
const OFF = { kcal: false, weigh: false, body: false, goUp: false, loss: false };
const V: Record<string, FunctionComponent<Record<string, unknown>>> = {};
const text = (name: string, p: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(createElement(V[name] as FunctionComponent<Record<string, unknown>>, p))
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, '’')
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ');
const html = (name: string, p: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(createElement(V[name] as FunctionComponent<Record<string, unknown>>, p));
beforeAll(async () => {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/setup/Health.tsx', import.meta.url))
  )) as Record<string, FunctionComponent<Record<string, unknown>>>;
  for (const k of ['HealthStep', 'HealthQuestions', 'WhatChanges'])
    V[k] = m[k] as FunctionComponent<Record<string, unknown>>;
});

describe('when it is asked', () => {
  it('straight after About you, before the first area, with Exercise or Nutrition planned', async () => {
    await fresh();
    expect(F.flowView()).toBe('health');
    await fresh({ areas: { ...NONE, diet: true } });
    expect(F.flowView()).toBe('health');
  });
  it('not for Study or Your week alone', async () => {
    await fresh({ areas: { ...NONE, study: true } });
    expect(F.flowView()).toBe('study');
  });
  it('not for a plan already in use (Q1: the Settings row only)', () => {
    useDocs();
    F._resetFlowForTest();
    expect(F.flowView()).toBeNull();
  });
  it('Skip stores that it was skipped, so it never comes back', async () => {
    await fresh();
    F.skipHealth();
    expect(healthGiven(cfg().settings.health)).toBe(false);
    expect(cfg().settings.health).toBeDefined();
    expect(F.flowView()).toBe('exercise');
    F._resetFlowForTest();
    expect(F.flowView()).toBe('exercise');
  });
  it('Next saves what is answered, then the first area; Back from it opens the answers again', async () => {
    await fresh();
    F.saveHealthStep({ v: 1, cond: true, eat: 'no' }, OFF);
    const { at: _at, ...saved } = cfg().settings.health ?? { v: 1 };
    expect(saved).toEqual({ v: 1, cond: true, eat: 'no' });
    expect(F.flowView()).toBe('exercise');
    F.openHealth();
    expect(F.flowView()).toBe('health');
    F.openArea('exercise');
    expect(F.flowView()).toBe('exercise');
  });
  it('Eating, now: calories, weigh-ins, measurements and photos off from the start', async () => {
    await fresh();
    F.saveHealthStep({ v: 1, eat: 'now' }, OFF);
    const t = cfg().settings.track;
    expect([t.kcal, t.weight, t.body]).toEqual([false, false, false]);
  });
  it('Eating, in the past: as the switches say', async () => {
    await fresh();
    F.saveHealthStep({ v: 1, eat: 'past' }, { ...OFF, weigh: true });
    const t = cfg().settings.track;
    expect([t.kcal, t.weight, t.body]).toEqual([false, true, false]);
  });
});

describe('the screen', () => {
  it('says its one line, asks with nothing selected, and offers Next and Skip', async () => {
    await fresh();
    const t = text('HealthStep'),
      h = html('HealthStep');
    expect(t).toContain(W.TITLE);
    expect(t).toContain(W.INTRO);
    for (const q of [W.Q_CHEST, W.Q_TOLD, W.Q_COND, W.Q_MEDS, W.Q_ELSE, W.Q_BABY, W.Q_EAT]) expect(t).toContain(q);
    expect(h).not.toContain('aria-pressed="true"');
    expect(t).toContain(`${W.NEXT} ${W.SKIP}`);
    // Nothing answered, nothing changes: no preview.
    expect(t).not.toContain(W.CHANGES);
    // No "Rather not say" (Q6): Yes and No only.
    expect(t).not.toMatch(/rather not/i);
  });
  it('the training questions only with Exercise; the pregnancy question only for a plan that says female', async () => {
    await fresh({ areas: { ...NONE, diet: true } });
    expect(text('HealthStep')).not.toContain(W.Q_CHEST);
    await fresh({ sex: 'male' });
    expect(text('HealthStep')).not.toContain(W.Q_BABY);
  });
  it('follow-ups open under Pregnant and Had a baby', async () => {
    await fresh();
    const areas = { exercise: true, diet: true },
      q = (d: Health) => text('HealthQuestions', { d, set: () => {}, areas });
    expect(q({ v: 1, baby: 'pregnant' })).toContain(`${W.Q_LIMIT}`);
    expect(q({ v: 1, baby: 'pregnant' })).toContain(W.DUE_SUB);
    expect(q({ v: 1, baby: 'had' })).toContain(W.Q_AGO);
    expect(q({ v: 1, baby: 'had' })).toContain(W.Q_FEED);
    expect(q({ v: 1, baby: 'no' })).not.toContain(W.Q_AGO);
  });
});

describe('What changes (Mockup 2)', () => {
  const her = { sex: 'female' as const, born: '1996-03' },
    both = { exercise: true, diet: true },
    p = (h: Partial<Health>) => previewOf({ v: 1, ...h }, her, '2026-12-20', both);
  it('a stop', () => {
    expect(p({ chest: true }).lines).toEqual([W.STOP]);
  });
  it('Eating, now', () => {
    expect(p({ eat: 'now' })).toEqual({
      lines: [W.STOP, W.HIDE_NOW, W.noLoss(null)],
      switches: [],
      note: W.HIDE_NOW_NOTE,
    });
  });
  it('pregnant, with a due month', () => {
    expect(p({ baby: 'pregnant', limit: false, due: '2027-06' }).lines).toEqual([
      W.EASY,
      W.noLoss(1400),
      'From March: 200 kcal more a day.',
    ]);
  });
  it('Eating, in the past: switches, off to start with', () => {
    expect(p({ eat: 'past' })).toEqual({
      lines: [W.noLoss(null)],
      switches: ['kcal', 'weigh', 'body', 'goUp'],
      note: W.HIDE_PAST_NOTE,
    });
  });
  it('shows above Next with its switches', async () => {
    await fresh();
    const t = text('WhatChanges', {
      d: { v: 1, eat: 'past' },
      sw: OFF,
      setSw: () => {},
      areas: both,
    });
    expect(t).toContain(W.CHANGES);
    expect(t).toContain(W.SW_GO_UP);
    expect(t).toContain(W.HIDE_PAST_NOTE);
  });
});
