// Health answers, training (backlog C1–C4, owner, 20 Dec, every Recommended answer): a stop (chest pain or faintness,
// supervised only, pregnant and told to limit exercise, ME/CFS, Eating now) means no split, suggested cardio, goals,
// run/walk start, coach or cardio cards, with your own week and logging still working; a condition, medicine or
// pregnancy means no hard cardio suggested, with "Make it easy / Keep" on a hard session the person set; 6 to 12 weeks
// after the birth, no runs and gym Experience New or Back only. Changes apply from today. Made-up plans only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import * as ex from '../../src/app/lib/changes/exercise.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import * as F from '../../src/app/lib/flow.ts';
import { cardioWanted, cardsAllowed, gatesOf, NO_GATES, saveHealth } from '../../src/app/lib/health.ts';
import * as W from '../../src/app/lib/healthwords.ts';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import { type CardioPlan, defaultCardio, weekPlan } from '../../src/shared/model/cardio.ts';
import { easyCards } from '../../src/shared/model/cardiocards.ts';
import type { Card } from '../../src/shared/model/coach.ts';
import { addD, today, wkStart } from '../../src/shared/model/dates.ts';
import { defaultGoals } from '../../src/shared/model/goals.ts';
import type { Health } from '../../src/shared/model/healthanswers.ts';
import { exerciseOf, exerciseOn } from '../../src/shared/model/exerciseplan.ts';
import { MON, useDocs } from '../fixtures.ts';

const T = '2026-12-20';
const her = { sex: 'female' as const, born: '1996-03' };
const g = (h: Partial<Health>, t = T) => gatesOf({ v: 1, ...h }, her, t);
const OFF = { kcal: false, weigh: false, body: false, goUp: false, loss: false };
const docs = useDocs;

describe('the gates', () => {
  it('a stop: chest pain or faintness, supervised only, ME/CFS, pregnant and told to limit, Eating now', () => {
    for (const h of [
      { chest: true },
      { told: true },
      { mecfs: true },
      { baby: 'pregnant', limit: true },
      { eat: 'now' },
    ])
      expect(g(h as Partial<Health>).stop, JSON.stringify(h)).toBe(true);
    for (const h of [{ chest: false }, { cond: true }, { baby: 'pregnant' }, { eat: 'past' }, { hyper: true }])
      expect(g(h as Partial<Health>).stop, JSON.stringify(h)).toBe(false);
  });
  it('easy: a condition, medicine, or pregnant', () => {
    expect(g({ cond: true }).easy).toBe(true);
    expect(g({ meds: true }).easy).toBe(true);
    expect(g({ baby: 'pregnant' }).easy).toBe(true);
    expect(g({ cond: false, meds: false }).easy).toBe(false);
  });
  it('after the birth: a stop until six weeks (walks stay), then no runs until twelve, by themselves', () => {
    const u6 = { baby: 'had' as const, ago: 'u6' as const, agoOn: T };
    expect(g(u6)).toMatchObject({ stop: true, until: addD(T, 42), noRun: null });
    expect(g(u6, addD(T, 42))).toMatchObject({ stop: false, until: null, noRun: addD(T, 84) });
    expect(g(u6, addD(T, 84))).toMatchObject({ stop: false, noRun: null });
    expect(g({ baby: 'had', ago: 'w6', agoOn: T })).toMatchObject({ stop: false, noRun: addD(T, 42) });
    expect(g({ baby: 'had', ago: 'o12', agoOn: T })).toMatchObject({ stop: false, noRun: null });
  });
  it('no "go up" cards: Eating, in the past, unless switched on; and under any stop', () => {
    expect(g({ eat: 'past' }).noGoUp).toBe(true);
    expect(g({ eat: 'past', goUp: true }).noGoUp).toBe(false);
    expect(g({ chest: true }).noGoUp).toBe(true);
    expect(g({}).noGoUp).toBe(false);
  });
});

describe('nothing hard suggested (CardioPlan.easyOnly)', () => {
  const plan = (p: Partial<CardioPlan> = {}): CardioPlan => ({ ...defaultCardio(MON), cadence: 3, perWeek: 4, ...p });
  it('a suggested week has no hard session', () => {
    expect(weekPlan({ plan: plan(), date: MON }).hard).toBe(1);
    expect(weekPlan({ plan: plan({ easyOnly: true }), date: MON }).hard).toBe(0);
  });
  it('a fixed hard session the person set stays as they set it', () => {
    const fixed = [{ id: 'c1', day: 2, act: 'run' as const, type: 'tempo' as const, mins: 40 }];
    expect(weekPlan({ plan: plan({ easyOnly: true, fixed }), date: MON }).hard).toBe(1);
  });
  it('the cardio plan these gates want', () => {
    const goalPlan = { ...plan(), goal: { kind: '5k' } } as unknown as CardioPlan;
    expect(cardioWanted(plan(), NO_GATES)).toBeNull();
    expect(cardioWanted(plan(), { ...NO_GATES, easy: true })?.easyOnly).toBe(true);
    expect(cardioWanted(plan({ easyOnly: true }), NO_GATES)?.easyOnly).toBeUndefined();
    const stopped = cardioWanted(goalPlan, { ...NO_GATES, stop: true });
    expect(stopped?.own).toBe(true);
    expect(stopped?.goal).toBeUndefined();
    expect(cardioWanted(plan({ acts: ['run', 'cycle'] }), { ...NO_GATES, noRun: T })?.acts).toEqual(['cycle']);
    expect(cardioWanted(plan({ acts: ['run'] }), { ...NO_GATES, noRun: T })?.own).toBe(true);
  });
});

describe('saved from today', () => {
  const setUp = (): void => {
    docs({ [MON]: { t: {} } as never }, (c) => {
      Object.assign(c, { goals: defaultGoals() });
      c.settings.sex = 'female';
      c.settings.born = '1996-03';
    });
    expect(ex.chooseSplit({ id: 'ul4' }, MON).ok).toBe(true);
    expect(ex.saveCardio({ ...defaultCardio(MON), perWeek: 4 }, MON).ok).toBe(true);
  };
  it('a condition: nothing hard suggested from today; the days gone by keep their plan', () => {
    setUp();
    saveHealth({ v: 1, cond: true }, OFF);
    expect(exerciseOf(cfg()).plan?.cardio?.easyOnly).toBe(true);
    expect(exerciseOn(cfg(), MON)?.cardio?.easyOnly).toBeUndefined();
    expect(exerciseOf(cfg()).plan?.split?.id).toBe('ul4');
    // Answered No later: hard sessions are suggested again.
    saveHealth({ v: 1, cond: false }, OFF);
    expect(exerciseOf(cfg()).plan?.cardio?.easyOnly).toBeUndefined();
  });
  it('a stop: the suggested split goes and cardio is your own week, from today', () => {
    setUp();
    saveHealth({ v: 1, chest: true }, OFF);
    const p = exerciseOf(cfg()).plan;
    expect(p?.split).toBeUndefined();
    expect(p?.cardio?.own).toBe(true);
    expect(exerciseOn(cfg(), MON)?.split?.id).toBe('ul4');
    expect(exerciseOn(cfg(), MON)?.cardio?.own).toBeUndefined();
    expect(wkStart(today()) >= MON).toBe(true);
  });
});

describe('the set-up card for an area switched on later', () => {
  it('follows the answers from today: nothing hard suggested while easy', async () => {
    const { setUpExercise, answersNow } = await import('../../src/app/lib/changes/setup.ts');
    docs({}, (c) => {
      Object.assign(c, { goals: defaultGoals() });
      c.settings.sex = 'female';
      c.settings.health = { v: 1, meds: true };
    });
    expect(setUpExercise({ ...answersNow(), cardio: 3, cardioAct: 'run' }).ok).toBe(true);
    expect(exerciseOf(cfg()).plan?.cardio?.easyOnly).toBe(true);
  });
});

describe('the cards', () => {
  const card = (id: string, kind: Card['kind']): Card =>
    ({ id, kind, title: id, body: '', sig: '', accept: () => ({ ok: false }) }) as unknown as Card;
  const all = [card('progression:squat', 'progression'), card('cardio:long', 'cardio'), card('sets', 'sets')];
  it('none under a stop; no "go up" while those cards are off; Make it easy first while easy', () => {
    expect(cardsAllowed(all, { ...NO_GATES, stop: true })).toEqual([]);
    expect(cardsAllowed(all, { ...NO_GATES, noGoUp: true }).map((c) => c.id)).toEqual(['sets']);
    expect(cardsAllowed(all, NO_GATES).length).toBe(3);
    const easy = card('cardio:easy:c1', 'cardio');
    expect(cardsAllowed(all, { ...NO_GATES, easy: true }, [easy])[0]?.id).toBe('cardio:easy:c1');
  });
  it('"Make it easy / Keep" on each hard session the person set, never a class', () => {
    docs({}, (c) => Object.assign(c, { goals: defaultGoals() }));
    expect(
      ex.saveCardio(
        {
          ...defaultCardio(MON),
          own: true,
          fixed: [
            { id: 'c1', day: 2, act: 'run', type: 'tempo', mins: 40 },
            { id: 'c2', day: 4, act: 'class', type: 'easy', cls: 'hiit' },
            { id: 'c3', day: 6, act: 'run', type: 'easy', mins: 30 },
          ],
        },
        MON,
      ).ok,
    ).toBe(true);
    const w = { title: W.easyCard, body: W.EASY_CARD_BODY, make: W.EASY_DO, keep: W.EASY_KEEP };
    const cards = easyCards({ cfg: cfg(), store: { v: 1, accepted: {}, dismissed: {} } as never }, w);
    expect(cards.map((c) => [c.id, c.label, c.keep])).toEqual([['cardio:easy:c1', 'Make it easy', 'Keep']]);
    const kept = easyCards(
      { cfg: cfg(), store: { v: 1, accepted: {}, dismissed: { 'cardio:easy:c1': cards[0]?.sig } } as never },
      w,
    );
    expect(kept).toEqual([]);
  });
});

describe('the Exercise step (Mockup 3)', () => {
  const run = (o: Partial<FirstRun> = {}): FirstRun => ({
    first: 'Sam',
    last: 'Kerr',
    handle: '',
    sex: 'female',
    born: '1996-03',
    areas: { exercise: true, diet: false, study: false, planner: false },
    pic: null,
    ...o,
  });
  const deps = {
    saveProfile: async () => true as const,
    savePic: async () => true as const,
    makePic: async () => null,
  };
  let Flow: FunctionComponent<Record<string, unknown>>;
  beforeAll(async () => {
    const m = (await import(
      /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/setup/Flow.tsx', import.meta.url))
    )) as Record<string, FunctionComponent<Record<string, unknown>>>;
    Flow = m.SetupFlow as FunctionComponent<Record<string, unknown>>;
  });
  const text = (): string =>
    renderToStaticMarkup(createElement(Flow, { view: 'exercise' }))
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ');
  it('under a stop: the stop line, then your own week only', async () => {
    docs();
    F._resetFlowForTest();
    expect(await finishFirstRun(run(), false, deps)).toBe(true);
    F.saveHealthStep({ v: 1, told: true }, OFF);
    const t = text();
    expect(t).toContain(W.STOP);
    expect(t).toContain('Your own week');
    expect(t).not.toContain('What do you want to plan?');
    // A suggested split is never saved: only your own week.
    expect(F.exProblem({ ...F.exDraft(), gym: true, lifts: 3 })).toBe('Add a cardio session');
  });
  it('6 to 12 weeks after the birth: Experience New or Back only, with the date the rest return', async () => {
    docs();
    F._resetFlowForTest();
    expect(await finishFirstRun(run(), false, deps)).toBe(true);
    F.saveHealthStep({ v: 1, baby: 'had', ago: 'w6', agoOn: today() }, OFF);
    expect(F.levelsOffered()).toEqual(['new', 'back']);
    expect(
      F.exProblem({ ...F.exDraft(), gym: true, lifts: 3, place: 'gym', equip: 'mix', level: 'some', aim: 'general' }),
    ).toBe('Choose your experience');
  });
});
