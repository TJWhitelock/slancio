// The health review's exercise parts (21 Dec; Tom's answers, all Recommended): Q9, an Asthma tick on training
// question 5 that gives hard sessions a 10-minute warm-up with a few short faster bits (no inhaler line, no What
// changes line); Q5, the gym under the Easy gate (training question 3 or 4 Yes).
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import * as ex from '../../src/app/lib/changes/exercise.ts';
import { hardLines } from '../../src/app/lib/cardiowords.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { applyGates, gatesDue, gatesOf, previewOf } from '../../src/app/lib/health.ts';
import { exerciseOf } from '../../src/shared/model/exerciseplan.ts';
import { atHome, buildSplit, perSide, SPLIT_KEYS, sessionMins } from '../../src/shared/model/splits.ts';
import { cleanAnswers, recommend } from '../../src/shared/model/trainer.ts';
import { EXERCISES, HOME_KITS, type HomeKit } from '../../src/shared/model/library.ts';
import * as W from '../../src/app/lib/healthwords.ts';
import { cleanHealth, type Health } from '../../src/shared/model/healthanswers.ts';
import { useDocs } from '../fixtures.ts';

const T = '2026-12-20';
const him = { sex: 'male' as const, born: '1990-03' };
const g = (h: Partial<Health>) => gatesOf({ v: 1, ...h }, him, T);
const V: Record<string, FunctionComponent<Record<string, unknown>>> = {};
beforeAll(async () => {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/setup/Health.tsx', import.meta.url))
  )) as Record<string, FunctionComponent<Record<string, unknown>>>;
  V.HealthQuestions = m.HealthQuestions as FunctionComponent<Record<string, unknown>>;
});
const html = (p: Record<string, unknown>): string =>
  renderToStaticMarkup(createElement(V.HealthQuestions as FunctionComponent<Record<string, unknown>>, p));

describe('Q9: the Asthma tick', () => {
  it('is kept as a tick, and junk is not said', () => {
    expect(cleanHealth({ v: 1, asthma: true })).toEqual({ v: 1, asthma: true });
    expect(cleanHealth({ v: 1, asthma: 'yes' })).toEqual({ v: 1 });
  });
  it('is the third tick on "Anything else your training should allow for?"', () => {
    useDocs({});
    const out = html({ d: { v: 1, asthma: true }, set: () => {}, areas: { exercise: true, diet: false } });
    const group = out.slice(out.indexOf('aria-labelledby="hq-else"'), out.indexOf('id="hq-else-h"')),
      ticks = [...group.matchAll(/aria-pressed="(true|false)"[^>]*>([^<]+)</g)].map((m) => [m[2], m[1]]);
    expect(ticks).toEqual([
      [W.TICK_HYPER, 'false'],
      [W.TICK_MECFS, 'false'],
      ['Asthma', 'true'],
    ]);
  });
  it('gives hard sessions the longer warm-up with short faster bits, and nothing else', () => {
    expect(g({ asthma: true }).asthma).toBe(true);
    expect(g({}).asthma).toBe(false);
    const hard = { act: 'run' as const, type: 'intervals' as const, hard: true },
      easy = { act: 'run' as const, type: 'easy' as const, hard: false };
    expect(hardLines(hard, g({ asthma: true }))).toEqual(['Warm up for 10 minutes, with a few short faster bits.']);
    expect(hardLines(hard, g({}))).toEqual([]);
    expect(hardLines(easy, g({ asthma: true }))).toEqual([]);
    // No inhaler line, and no What changes line (the mockup: none was given).
    expect(JSON.stringify(Object.values(W))).not.toMatch(/inhaler/i);
    expect(previewOf({ v: 1, asthma: true }, him, T, { exercise: true, diet: true }).lines).toEqual([]);
  });
});

describe('Q5: the gym under the Easy gate (question 3 or 4 Yes)', () => {
  const HOLDS = ['plank', 'sideplank', 'hollow'];
  it('is question 3 or 4 Yes; pregnancy alone keeps the cardio rule only', () => {
    expect(g({ cond: true }).lift8).toBe(true);
    expect(g({ meds: true }).lift8).toBe(true);
    expect(g({ cond: false, meds: false }).lift8).toBe(false);
    expect(gatesOf({ v: 1, baby: 'pregnant' }, { sex: 'female', born: '1996-03' }, T).lift8).toBe(false);
  });
  it('What changes gains one line, after the cardio one', () => {
    expect(previewOf({ v: 1, cond: true }, him, T, { exercise: true, diet: false }).lines).toEqual([
      W.EASY,
      'Sets kept to 8 reps or more.',
    ]);
    expect(previewOf({ v: 1, cond: true }, him, T, { exercise: false, diet: true }).lines).toEqual([]);
  });
  it('every split, aim and level: sets of 8 or more, no long whole-body holds, a 10-minute cool-down', () => {
    for (const k of SPLIT_KEYS)
      for (const aim of ['strength', 'muscle', 'general', 'run'] as const)
        for (const level of ['new', 'back', 'some', 'experienced'] as const)
          for (const [place, kit] of [
            ['gym', undefined],
            ['home', undefined],
            ['home', []],
          ] as const) {
            const b = buildSplit(k, { aim, level, place, lift8: true, ...(kit ? { kit } : {}) }),
              plain = buildSplit(k, { aim, level, place, ...(kit ? { kit } : {}) });
            for (const key of b?.order ?? []) {
              const w = b?.workouts[key],
                items = w?.items ?? [];
              for (const e of items.filter((x) => x.u !== 'sec'))
                expect([k, aim, e.id, e.lo >= 8]).toEqual([k, aim, e.id, true]);
              expect(items.filter((e) => HOLDS.includes(e.id)).map((e) => e.id)).toEqual([]);
              // The cool-down on top of the session's sets (a set a side counted longer from the home kit).
              const sets = items.reduce((n, e) => n + e.sets, 0),
                side = kit ? items.reduce((n, e) => n + (perSide(e.n) ? e.sets : 0), 0) : 0;
              expect(w?.mins).toBe(sessionMins(sets, side) + 10);
              if (!kit) expect(w?.mins).toBe((plain?.workouts[key]?.mins ?? 0) + 10);
            }
          }
  });
  it('every kit, split, aim and level at home: no timed hold, and nothing under 8 reps', () => {
    const KITS: HomeKit[][] = Array.from({ length: 1 << HOME_KITS.length }, (_, m) =>
      HOME_KITS.filter((_, i) => m & (1 << i)),
    );
    for (const kit of KITS)
      for (const k of SPLIT_KEYS)
        for (const aim of ['strength', 'muscle', 'general', 'run'] as const)
          for (const level of ['new', 'back', 'some', 'experienced'] as const)
            for (const older of level === 'back' ? [false, true] : [false]) {
              const b = buildSplit(k, { aim, level, place: 'home', kit, older, lift8: true });
              const bad = (b?.order ?? [])
                .flatMap((key) => b?.workouts[key]?.items ?? [])
                .filter((e) => e.u === 'sec' || EXERCISES[e.id]?.sec || e.lo < 8)
                .map((e) => `${e.id} ${e.lo}`);
              expect([kit.join(), k, aim, level, bad]).toEqual([kit.join(), k, aim, level, []]);
            }
  });
  it('a held version at home becomes a version done for reps', () => {
    expect(atHome('latpull', ['bar'], { level: 'new', lift8: true })).toBe('negpull');
    expect(atHome('seatedrow', [], { level: 'some', lift8: true })).toBe('yraise');
    expect(atHome('plank', [], { level: 'experienced', lift8: true })).toBe('deadbug');
    expect(atHome('seatedrow', [], { level: 'some' })).toBe('towelrow');
  });
  it('with nothing to pull on, the gap line names the floor raise only', () => {
    const a = cleanAnswers({ days: 3, level: 'some', aim: 'general', place: 'home', kit: [] }),
      gaps = (ctx = {}) => recommend(a, 30, ctx).cards.find((c) => c.id === 'fb3')?.gaps ?? [];
    expect(gaps({ lift8: true })[0]).toBe(
      'Nothing to pull on here, so the pull is a floor raise. Your back gets less work than your chest.',
    );
    expect(gaps()[0]).toBe(
      'Nothing to pull on here, so the pull is a towel row hold and a floor raise. Your back gets less work than your chest.',
    );
  });
  it('the split cards say so too', () => {
    const a = {
      days: 3,
      length: 45 as const,
      level: 'some' as const,
      aim: 'strength' as const,
      place: 'gym' as const,
      avoid: [],
    };
    const c = recommend(a, 30, { lift8: true }).cards.find((x) => x.id === 'fb3');
    expect(c?.workouts.flatMap((w) => w.items)).not.toContain('Plank');
    expect(
      recommend(a, 30)
        .cards.find((x) => x.id === 'fb3')
        ?.workouts.flatMap((w) => w.items),
    ).toContain('Plank');
  });
  it('a split chosen with the answer is built for it; one built before is rebuilt from today', () => {
    useDocs({}, (c) => {
      c.settings.health = { v: 1, cond: true };
    });
    expect(ex.chooseSplit({ id: 'fb3', aim: 'strength', level: 'some' }).ok).toBe(true);
    expect(exerciseOf(cfg()).plan?.split?.lift8).toBe(true);
    const lows = () =>
      Object.values(cfg().workouts).flatMap((w) => w.items.filter((e) => e.u !== 'sec' && e.lo < 8).map((e) => e.id));
    expect(lows()).toEqual([]);
    expect(gatesDue()).toBe(false);
    // Built before the answer: rebuilt from today when the answers are put in step.
    useDocs({});
    expect(ex.chooseSplit({ id: 'fb3', aim: 'strength', level: 'some' }).ok).toBe(true);
    expect(lows().length).toBeGreaterThan(0);
    cfg().settings.health = { v: 1, meds: true };
    expect(gatesDue()).toBe(true);
    applyGates();
    expect(lows()).toEqual([]);
    expect(exerciseOf(cfg()).plan?.split?.lift8).toBe(true);
    expect(gatesDue()).toBe(false);
  });
  it('the workout cue', () => {
    expect(W.BREATHE_CUE).toBe('Breathe out as you lift. Don’t hold your breath.');
    expect(W.SETS8).toBe('Sets kept to 8 reps or more.');
    expect(W.COOL_DOWN).toBe('Cool-down');
  });
});
