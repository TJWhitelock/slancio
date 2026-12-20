// Review fixes for the health questions (20 Dec): the 200 kcal ends with the due month; no claim the answer doesn't
// make; BMI from the draft and the latest weigh-in; the gates after an import, a sync or on opening; no runs in the
// cardio editor 6 to 12 weeks after the birth; a line when the stop ends; cleaning, hidden answers and merging.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import * as ex from '../../src/app/lib/changes/exercise.ts';
import { profileText, restoreFrom } from '../../src/app/lib/changes/files.ts';
import { dayTargets } from '../../src/app/lib/dated.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import * as F from '../../src/app/lib/flow.ts';
import {
  aimsFor,
  answersFrom,
  applyGates,
  gatesDue,
  gatesOf,
  kcalWanted,
  NO_GATES,
  previewOf,
} from '../../src/app/lib/health.ts';
import * as W from '../../src/app/lib/healthwords.ts';
import { suggestTargets } from '../../src/app/lib/setup.ts';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import { addD, today } from '../../src/shared/model/dates.ts';
import { exerciseOf, exerciseOn } from '../../src/shared/model/exerciseplan.ts';
import { defaultGoals } from '../../src/shared/model/goals.ts';
import { cleanHealth, type Health } from '../../src/shared/model/healthanswers.ts';
import { mergePlan } from '../../src/shared/model/merge.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

const docs = useDocs;
const T = '2026-12-20';
const her = { sex: 'female' as const, born: '1996-03' };
const g = (h: Partial<Health>, t = T) => gatesOf({ v: 1, ...h }, her, t);
const OFF = { kcal: false, weigh: false, body: false, goUp: false, loss: false };
const V: Record<string, FunctionComponent<Record<string, unknown>>> = {};
beforeAll(async () => {
  for (const [file, name] of [
    ['views/settings/health.tsx', 'HealthAnswers'],
    ['views/settings/trainer.tsx', 'TrainerQuestions'],
  ] as const) {
    const m = (await import(
      /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
    )) as Record<string, FunctionComponent<Record<string, unknown>>>;
    V[name] = m[name] as FunctionComponent<Record<string, unknown>>;
  }
});
const text = (name: string, p: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(createElement(V[name] as FunctionComponent<Record<string, unknown>>, p))
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, '’')
    .replace(/\s+/g, ' ');

describe('1. the 200 kcal ends with the due month', () => {
  const p = { baby: 'pregnant' as const, due: '2027-06', limit: true };
  it('added through the due month, gone after it; the other gates stay', () => {
    expect(g(p, '2027-06-30').add).toBe(200);
    const after = g(p, '2027-07-01');
    expect(after.add).toBe(0);
    expect(after.addFrom).toBeNull();
    expect(after.duePassed).toBe(true);
    expect([after.noLoss, after.easy, after.stop]).toEqual([true, true, true]);
    expect(g(p, '2027-06-30').duePassed).toBe(false);
  });
  it('the target gives the 200 back', () => {
    expect(kcalWanted(2200, { v: 1, ...p, added: 200 }, g(p, '2027-07-01'), 'female')).toBe(2000);
  });
  it('Settings says once that the due month has passed (nothing elsewhere)', () => {
    docs({}, (c) => {
      c.settings.sex = 'female';
      c.settings.health = { v: 1, baby: 'pregnant', due: addD(today(), -70).slice(0, 7) };
    });
    expect(text('HealthAnswers')).toContain(W.DUE_PASSED);
    docs({}, (c) => {
      c.settings.sex = 'female';
      c.settings.health = { v: 1, baby: 'pregnant', due: addD(today(), 90).slice(0, 7) };
    });
    expect(text('HealthAnswers')).not.toContain(W.DUE_PASSED);
  });
});

describe('2. no claim the answer does not make', () => {
  it('the hypermobility line is the lock-out cue only', () => {
    expect(W.HYPER).not.toMatch(/go up|twice/i);
    expect(W.HYPER).toContain(W.LOCK_CUE);
  });
});

describe('3. BMI under 18.5 from the draft', () => {
  const body = { sex: 'female' as const, age: 30, day: 'sit' as const, sessions: 1 as const };
  it('the calculator offers no Lose fat result for it', () => {
    expect(suggestTargets({ ...body, height: 170, weight: 52, aim: 'lose', pace: 'gentle' })).toBeNull();
    expect(suggestTargets({ ...body, height: 170, weight: 52, aim: 'keep' })).not.toBeNull();
    expect(suggestTargets({ ...body, height: 170, weight: 60, aim: 'lose', pace: 'gentle' })).not.toBeNull();
  });
  it('the aims and the step follow the draft’s height and weight, with Keep these answers off', () => {
    expect(aimsFor(NO_GATES, { height: 170, weight: 52 })).toEqual(['keep', 'gain']);
    expect(aimsFor(NO_GATES, { height: 170, weight: 60 })).toEqual(['lose', 'keep', 'gain']);
    docs({}, (c) => {
      c.settings.sex = 'female';
      c.settings.born = '1996-03';
    });
    const d: F.DietDraft = {
      ...F.dietDraft(),
      diet: 'any',
      allergens: [],
      food: 'mfp',
      targets: 'calc',
      height: 170,
      weight: 52,
      day: 'sit',
      sessions: 1,
      aim: 'lose',
      pace: 'gentle',
      keep: false,
      weigh: 'never',
    };
    expect(F.dietProblem(d)).toBe('Choose your aim');
    expect(F.dietProblem({ ...d, aim: 'keep', pace: null })).toBeNull();
  });
});

describe('4. the gates after an import, a sync or on opening, from today', () => {
  const plan = (): void => {
    docs({ [MON]: { t: {} } as never }, (c) => {
      Object.assign(c, { goals: defaultGoals() });
      c.settings.sex = 'female';
    });
    expect(ex.chooseSplit({ id: 'ul4' }, MON).ok).toBe(true);
    expect(ex.saveCardio({ ...defaultCardio(MON), perWeek: 4 }, MON).ok).toBe(true);
  };
  it('a profile imported under a stop: no suggested split, your own week; past days keep theirs', () => {
    plan();
    const file = profileText(today());
    cfg().settings.health = { v: 1, chest: true };
    cfg().exercise = { v: 1 } as never;
    expect(restoreFrom(file).ok).toBe(true);
    const p = exerciseOf(cfg()).plan;
    expect(p?.split).toBeUndefined();
    expect(p?.cardio?.own).toBe(true);
    expect(gatesDue()).toBe(false);
    expect(exerciseOn(cfg(), MON)?.split).toBeUndefined();
  });
  it('a profile imported under Eating, now: calories, weigh-ins and measurements off', () => {
    plan();
    cfg().settings.track = { ...cfg().settings.track, weight: true, body: true, kcal: true, food: 'mfp' };
    const file = profileText(today());
    cfg().settings.health = { v: 1, eat: 'now' };
    cfg().settings.track = { ...cfg().settings.track, weight: false, body: false, kcal: false };
    expect(restoreFrom(file).ok).toBe(true);
    const tr = cfg().settings.track;
    expect([tr.weight, tr.body, tr.kcal]).toEqual([false, false, false]);
  });
  it('a plan that breaks a gate (from another phone, say) is put right on opening, from today', () => {
    plan();
    const before = dayTargets(MON).kcal;
    cfg().settings.health = { v: 1, meds: true };
    expect(gatesDue()).toBe(true);
    applyGates();
    expect(exerciseOf(cfg()).plan?.cardio?.easyOnly).toBe(true);
    expect(exerciseOn(cfg(), MON)?.cardio?.easyOnly).toBeUndefined();
    expect(gatesDue()).toBe(false);
    expect(dayTargets(MON).kcal).toBe(before);
  });
});

describe('5. no runs in the cardio editor 6 to 12 weeks after the birth', () => {
  it('the editor, the activities and Suggest a week leave Run out', async () => {
    const { runsOffered, suggestedFor } = await import('../../src/app/lib/health.ts');
    const gate = { ...NO_GATES, noRun: T };
    expect(runsOffered(gate, false)).toBe(false);
    expect(runsOffered(NO_GATES, false)).toBe(true);
    expect(runsOffered(NO_GATES, true)).toBe(false);
    const own = { ...defaultCardio(MON), own: true as const, acts: ['run' as const, 'cycle' as const] };
    expect(suggestedFor(own, gate).acts).toEqual(['cycle']);
    expect(suggestedFor({ ...own, acts: ['run'] }, gate).own).toBe(true);
    expect(suggestedFor(own, NO_GATES).own).toBeUndefined();
  });
});

describe('6. when the stop ends by itself', () => {
  it('one line says workouts and suggestions can be set up again; nothing is rebuilt', () => {
    const h = { v: 1 as const, baby: 'had' as const, ago: 'u6' as const, agoOn: T };
    const both = { exercise: true, diet: true };
    expect(previewOf(h, her, T, both).lines).not.toContain(W.SET_UP_AGAIN);
    expect(previewOf(h, her, addD(T, 42), both).lines).toContain(W.SET_UP_AGAIN);
    expect(g(h, addD(T, 42)).stop).toBe(false);
  });
});

describe('7. BMI from the latest weigh-in', () => {
  it('uses it when there is one, else the calculator’s weight', () => {
    const calc = {
      born: 1996,
      height: 170,
      weight: 60,
      day: 'sit' as const,
      sessions: 0 as const,
      aim: 'keep' as const,
    };
    expect(gatesOf({ v: 1 }, { ...her, calc }, T).noLoss).toBe(false);
    expect(gatesOf({ v: 1 }, { ...her, calc }, T, 52).noLoss).toBe(true);
    expect(gatesOf({ v: 1 }, { ...her, calc: { ...calc, weight: 52 } }, T, 60).noLoss).toBe(false);
  });
});

describe('8. cleaning, hidden answers and merging', () => {
  it('a day said in the future is today; a due month at most 10 months on', () => {
    const now = new Date('2026-12-20T12:00:00Z');
    expect(cleanHealth({ v: 1, baby: 'had', ago: 'u6', agoOn: '2027-03-01' }, now)?.agoOn).toBe('2026-12-20');
    expect(cleanHealth({ v: 1, baby: 'pregnant', due: '2028-05' }, now)?.due).toBe('2027-10');
    expect(cleanHealth({ v: 1, baby: 'pregnant', due: '2027-06' }, now)?.due).toBe('2027-06');
  });
  it('"told to limit exercise" does nothing while Exercise is off, and is dropped when hidden', () => {
    expect(gatesOf({ v: 1, baby: 'pregnant', limit: true }, { ...her, exercise: false }, T).stop).toBe(false);
    docs({}, (c) => {
      c.settings.sex = 'female';
      c.settings.track.train = false;
    });
    expect(answersFrom({ v: 1, baby: 'pregnant', limit: true }, OFF, T).limit).toBeUndefined();
    docs({}, (c) => {
      c.settings.sex = 'male';
    });
    expect(answersFrom({ v: 1, baby: 'pregnant', eat: 'no' }, OFF, T)).toMatchObject({ v: 1, eat: 'no' });
    expect(answersFrom({ v: 1, baby: 'pregnant', eat: 'no' }, OFF, T).baby).toBeUndefined();
  });
  it('merging: real answers beat a skipped screen, and the newer real answers win', () => {
    docs();
    const base = JSON.parse(JSON.stringify(cfg())) as Cfg,
      w = (h: Health): Cfg => ({ ...base, settings: { ...base.settings, health: h } });
    expect(mergePlan(w({ v: 1 }), w({ v: 1, eat: 'no', at: 5 }), T).settings.health).toMatchObject({ eat: 'no' });
    expect(mergePlan(w({ v: 1, eat: 'no', at: 5 }), w({ v: 1 }), T).settings.health).toMatchObject({ eat: 'no' });
    expect(mergePlan(w({ v: 1, eat: 'no', at: 5 }), w({ v: 1, eat: 'past', at: 9 }), T).settings.health).toMatchObject({
      eat: 'past',
    });
    expect(mergePlan(w({ v: 1, eat: 'no', at: 9 }), w({ v: 1, eat: 'past', at: 5 }), T).settings.health).toMatchObject({
      eat: 'no',
    });
  });
});

describe('9. Settings › Exercise programme’s Experience, 6 to 12 weeks after the birth', () => {
  it('New or Back after 3 months or more only', async () => {
    const { startAnswers } = (await import(
      /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/settings/trainer.tsx', import.meta.url))
    )) as { startAnswers: () => unknown };
    docs({}, (c) => {
      c.settings.sex = 'female';
      c.settings.health = { v: 1, baby: 'had', ago: 'w6', agoOn: today() };
    });
    const t = text('TrainerQuestions', { a: startAnswers(), set: () => {} });
    expect(t).toContain('New to lifting');
    expect(t).toContain('Back after 3 months or more');
    expect(t).not.toContain('Some experience');
    expect(t).toContain(W.levelsFrom(addD(today(), 42)));
  });
});
