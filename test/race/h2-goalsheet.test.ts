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
let GoalSheet: Screen;
beforeAll(async () => {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/components/sheets/goal.tsx', import.meta.url))
  )) as Record<string, Screen>;
  GoalSheet = m.GoalSheet as Screen;
});
const text = (): string =>
  renderToStaticMarkup(createElement(GoalSheet, {}))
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
