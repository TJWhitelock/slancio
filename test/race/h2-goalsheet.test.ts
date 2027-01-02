// Review of H2 (30 Dec), should-fix 2: a run/walk starter with a ride, pool swim or row planned can open Train for
// something, but a run plan starts from a 20-minute run (goalplan.ts MIN_FROM): the sheet leaves the run distances out
// and says so in one line. Anyone else sees them as before. Made-up data only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { setUi } from '../../src/app/lib/ui.ts';
import { type CardioPlan, type CardioSession, defaultCardio } from '../../src/shared/model/cardio.ts';
import { saveCardio } from '../../src/shared/model/exerciseplan.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { MON, useDocs as setDocs } from '../fixtures.ts';

type Screen = FunctionComponent<Record<string, unknown>>;
let GoalSheet: Screen, CardioPlanPage: Screen;
beforeAll(async () => {
  const at = (f: string) => fileURLToPath(new URL(`../../src/app/${f}`, import.meta.url));
  GoalSheet = ((await import(/* @vite-ignore */ at('components/sheets/goal.tsx'))) as Record<string, Screen>)
    .GoalSheet as Screen;
  CardioPlanPage = ((await import(/* @vite-ignore */ at('views/train/Cardio.tsx'))) as Record<string, Screen>)
    .CardioPlanPage as Screen;
});
const text = (s: () => Screen = () => GoalSheet): string =>
  renderToStaticMarkup(createElement(s(), {}))
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, ' ');
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${MON}T08:00:00`));
  setUi({ date: MON, sheet: null });
});
afterEach(() => vi.useRealTimers());

const RW: CardioSession = { id: 'c1', act: 'run', day: 2, type: 'easy', rw: true };
const RIDE: CardioSession = { id: 'c2', act: 'cycle', day: 4, type: 'easy', mins: 30 };
function withPlan(p: Partial<CardioPlan>): void {
  setDocs({}, (c: Cfg) => {
    c.settings.start = MON;
    const r = saveCardio(c, { ...defaultCardio(MON), own: true, perWeek: p.fixed?.length ?? 1, ...p }, MON);
    if (!r.ok) throw new Error(r.problem);
    Object.assign(c, r.cfg);
  });
}
const LINE = 'Run events open once your run/walk sessions reach a run of 20 minutes.';

describe('Train for something for a run/walk starter (review of H2)', () => {
  it('on the run/walk start under 20 minutes, rides too: no run distances, and the one line', () => {
    withPlan({ fixed: [RW, RIDE], rw: { stage: 3, since: MON } });
    const t = text();
    expect(t).toContain(`What for ${LINE} Ride 50 km ride 100 km ride 160 km ride Pool swim`);
    expect(t).not.toMatch(/\b(5k|10k|Half marathon|Marathon)\b/);
    expect(t).toContain(LINE);
  });
  it('run only (no row opens the sheet for them now, but it holds): the same', () => {
    withPlan({ fixed: [RW], rw: { stage: 9, since: MON } });
    const t = text();
    expect(t).not.toMatch(/\b(5k|10k)\b/);
    expect(t).toContain(LINE);
  });
  it('stage 10 (a 20-minute run), or off the ladder: the run distances, and no line', () => {
    for (const p of [{ fixed: [RW, RIDE], rw: { stage: 10, since: MON } }, { fixed: [RIDE] }]) {
      withPlan(p);
      const t = text();
      expect(t).toContain('What for Run 5k 10k Half marathon Marathon Ride');
      expect(t).not.toContain(LINE);
    }
  });
});

// Review of H2 (re-check nit): the cardio plan's Train for something row lists only what can be picked.
describe('the cardio plan’s Train for something row (review of H2)', () => {
  const page = () => text(() => CardioPlanPage);
  const RIDES = 'Train for something A ride, pool swim or row, with or without a date';
  it('a run/walk starter who rides: “A ride, pool swim or row”, in your own week and a suggested one', () => {
    withPlan({ fixed: [RW, RIDE], rw: { stage: 3, since: MON } });
    expect(page()).toContain(RIDES);
    expect(page()).not.toContain('A run, ride');
    setDocs({}, (c: Cfg) => {
      c.settings.start = MON;
      const r = saveCardio(c, { ...defaultCardio(MON), acts: ['run', 'cycle'], rw: { stage: 3, since: MON } }, MON);
      if (!r.ok) throw new Error(r.problem);
      Object.assign(c, r.cfg);
    });
    expect(page()).toContain(RIDES);
    expect(page()).not.toContain('A run, ride');
  });
  it('anyone else: runs listed as before', () => {
    for (const p of [{ fixed: [RW, RIDE], rw: { stage: 10, since: MON } }, { fixed: [RIDE] }]) {
      withPlan(p);
      expect(page()).toContain('Train for something A run, ride, pool swim or row, with or without a date');
    }
  });
});

// Persona round 2, item 11: the long run's day chips are only the days you could run; one line says so.
describe('the long run’s day chips say why other days are missing (persona round 2)', () => {
  const LONG = 'Only days you could run are offered.';
  it('three days you could run: their chips, and the line', () => {
    setDocs({}, (c: Cfg) => {
      c.settings.start = MON;
      c.settings.cardioAvail = [2, 4, 6];
    });
    const t = text();
    // The round letters (walkthrough F6 leftover), the days it can't go on shown but not picked.
    expect(t).toContain(`Long run on M T W T F S S ${LONG}`);
  });
  it('every day: nothing is missing, so no line', () => {
    setDocs({}, (c: Cfg) => {
      c.settings.start = MON;
      c.settings.cardioAvail = [1, 2, 3, 4, 5, 6, 0];
    });
    const t = text();
    expect(t).toContain('Long run on M T W T F S S');
    expect(t).not.toContain(LONG);
  });
});

describe('Train for something starts from set-up’s answers (walkthrough C3)', () => {
  it('every day at set-up: all seven days ticked, gym days included', () => {
    setDocs({}, (c: Cfg) => {
      c.settings.start = MON;
      c.settings.cardioAvail = [1, 2, 3, 4, 5, 6, 0];
    });
    const h = renderToStaticMarkup(createElement(GoalSheet, {})),
      days = h.slice(h.indexOf('aria-label="Days you could run"'));
    expect([...days.slice(0, days.indexOf('</div>')).matchAll(/aria-pressed="true"/g)]).toHaveLength(7);
  });
  it('a goal set up already: its longest run and how long, behind "From your set-up", not asked again', () => {
    withPlan({
      fixed: [],
      runHist: 'lots',
      runAns: '20',
      goal: { dist: '5k', days: [2, 6, 0], longDay: 0, from: 20, start: MON },
    } as Partial<CardioPlan>);
    const t = text();
    expect(t).toMatch(/From your set-up .*longest 20 min/);
    expect(t).not.toContain('Your longest run in the last 30 days, in minutes');
    expect(t).not.toContain('How long you’ve been running');
  });
});
