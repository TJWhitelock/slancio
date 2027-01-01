// G3a (31 Dec, fine-comb L1): before the plan's start, Exercise names the plan's first workout (the one its first gym
// day will have). Since the first-week fix (31 Dec) no day before the start holds a workout of its own (G1's walk back
// went), and the first workout is A. Made-up data only; the clock is pinned.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cfg } from '../../src/app/lib/docs.ts';
import { startWorkout, suggestion } from '../../src/app/lib/plan.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import type { Block } from '../../src/shared/model/types.ts';
import { useDocs } from '../fixtures.ts';

const docs = useDocs;
const MON = '2027-01-04',
  TUE = '2027-01-05',
  THU = '2027-01-07', // the plan's start
  FRI = '2027-01-08';
type Screen = FunctionComponent<Record<string, unknown>>;
const S: Record<string, Screen> = {};
beforeAll(async () => {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/train/Home.tsx', import.meta.url))
  )) as Record<string, Screen>;
  S.Train = m.Train as Screen;
  S.ExerciseDayPage = m.ExerciseDayPage as Screen;
});
const heading = (name: string): string =>
  /<h2 id="next-h" class="exn">([^<]*)<\/h2>/.exec(renderToStaticMarkup(createElement(S[name] as Screen)))?.[1] ?? '';
const at = (d: string): void => {
  vi.setSystemTime(new Date(`${d}T10:00:00`));
  setUi({ date: d, tab: 'gym', sheet: null });
};
beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }));
afterEach(() => vi.useRealTimers());

const gym: Block = { id: 'g', s: '18:30', e: '19:30', label: 'Gym session', kind: 'gym' };
/** Weights Tue/Thu/Sat from Thursday 7 Jan. */
function usePlan(start = THU): void {
  docs({}, (c) => {
    c.settings.start = start;
    c.settings.track = { ...c.settings.track, train: true };
    for (let d = 0; d < 7; d++) c.schedule[d] = [2, 4, 6].includes(d) ? [{ ...gym }] : [];
  });
}
const name = (k: string): string => cfg().workouts[k]?.name ?? '';

describe('before the start, Exercise names the first workout', () => {
  it('on a pre-start gym day (Tuesday): Thursday’s workout, the first (A); Tuesday has no workout of its own', () => {
    usePlan();
    at(TUE);
    const first = suggestion(THU).choice;
    expect(startWorkout()).toBe(first);
    expect(first).toBe(cfg().order[0]);
    expect(heading('Train')).toBe(name(first));
  });
  it('on a pre-start rest day (Monday): the same', () => {
    usePlan();
    at(MON);
    expect(heading('Train')).toBe(name(suggestion(THU).choice));
  });
  it('a start that isn’t a gym day: the first gym day’s workout from it', () => {
    usePlan(FRI);
    at(TUE);
    expect(heading('Train')).toBe(name(suggestion('2027-01-09').choice));
  });
  it('the pre-start day’s own page names the plan’s first workout (first-week fix: no walk back before the start)', () => {
    usePlan();
    at(TUE);
    setUi({ date: TUE });
    expect(heading('ExerciseDayPage')).toBe(name(suggestion(TUE).choice));
  });
});
