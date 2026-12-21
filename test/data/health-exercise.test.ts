// The health review's exercise parts (21 Dec; Tom's answers, all Recommended): Q9, an Asthma tick on training
// question 5 that gives hard sessions a 10-minute warm-up with a few short faster bits (no inhaler line, no What
// changes line); Q5, the gym under the Easy gate (training question 3 or 4 Yes).
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { hardLines } from '../../src/app/lib/cardiowords.ts';
import { gatesOf, previewOf } from '../../src/app/lib/health.ts';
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
