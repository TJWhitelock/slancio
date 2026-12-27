// Phase K, the past never changes: random sequences of goal changes, days passing and storing, and every past day must read exactly as it did (training phase, Today's header, each area's label).
// The reviewer's round-5 property, extended to study. Made-up data only.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { addD } from '../../src/shared/model/dates.ts';
import * as G from '../../src/app/lib/goals.ts';
import { MON } from '../fixtures.ts';

type AreaT = 'training' | 'study';
type Act =
  | { t: 'adv'; n: number }
  | { t: 'dated'; area: AreaT; s: number; len: number; ph: 'standard' | 'none' }
  | { t: 'restore'; area: AreaT }
  | { t: 'ongoing'; area: AreaT }
  | { t: 'finish'; area: AreaT; c: 'again' | 'ongoing' }
  | { t: 'shown'; area: AreaT }
  | { t: 'save' };

const area = fc.constantFrom<AreaT>('training', 'study');
const act: fc.Arbitrary<Act> = fc.oneof(
  { weight: 5, arbitrary: fc.record({ t: fc.constant('adv' as const), n: fc.integer({ min: 1, max: 40 }) }) },
  {
    weight: 3,
    arbitrary: fc.record({
      t: fc.constant('dated' as const),
      area,
      s: fc.integer({ min: -300, max: 60 }),
      len: fc.integer({ min: 0, max: 400 }),
      ph: fc.constantFrom<'standard' | 'none'>('standard', 'none'),
    }),
  },
  { weight: 2, arbitrary: fc.record({ t: fc.constant('restore' as const), area }) },
  { weight: 2, arbitrary: fc.record({ t: fc.constant('ongoing' as const), area }) },
  {
    weight: 1,
    arbitrary: fc.record({
      t: fc.constant('finish' as const),
      area,
      c: fc.constantFrom<'again' | 'ongoing'>('again', 'ongoing'),
    }),
  },
  { weight: 1, arbitrary: fc.record({ t: fc.constant('shown' as const), area }) },
  { weight: 1, arbitrary: fc.constant({ t: 'save' as const }) },
);

/** Everything a past day shows that comes from goals. */
const reading = (g: G.Goals, d: string): string =>
  [
    JSON.stringify(G.trainingPhase(g, d)),
    G.todayLabel(g, d),
    G.areaLabel(g, 'training', d),
    G.areaLabel(g, 'study', d),
  ].join('|');

/** Runs the actions; returns the first past day that changed, or null. */
function run(acts: Act[], startOff: number): string | null {
  let today = addD(MON, 30),
    g = G.defaultGoals();
  const t0 = addD(MON, Math.min(startOff, 0) - 30),
    frozen = new Map<string, string>();
  const check = (label: string): string | null => {
    for (const [d, v] of frozen) {
      const now = reading(g, d);
      if (now !== v) return `${label} today=${today} day=${d} was ${v} now ${now}`;
    }
    for (let d = frozen.size ? addD(t0, frozen.size) : t0; d < today; d = addD(d, 1)) frozen.set(d, reading(g, d));
    return null;
  };
  check('start');
  let step = 0;
  for (const a of acts) {
    step++;
    let r: G.GoalChange | null = null;
    switch (a.t) {
      case 'adv':
        today = addD(today, a.n);
        break;
      case 'dated':
        r = G.setDated(g, a.area, { start: addD(today, a.s), end: addD(today, a.s + a.len), phases: a.ph }, today);
        break;
      case 'restore':
        r = G.setDated(g, a.area, undefined, today);
        break;
      case 'ongoing':
        r = G.setOngoing(g, a.area, today);
        break;
      case 'finish':
        r = G.finishWith(g, a.area, a.c, today);
        break;
      case 'shown':
        r = G.markShown(g, a.area, today);
        break;
      case 'save':
        g = G.loadGoals(JSON.parse(JSON.stringify(G.saveGoals(g)))).goals;
        break;
    }
    if (r?.ok) g = r.goals;
    const bad = check(`step ${step} ${JSON.stringify(a)}`);
    if (bad) return bad;
  }
  return null;
}

describe('the past never changes, on random sequences', () => {
  it('400 runs of up to 120 actions: every past day reads the same, for training and study', () => {
    fc.assert(
      fc.property(fc.array(act, { minLength: 10, maxLength: 120 }), fc.integer({ min: -400, max: 20 }), (acts, s) => {
        const bad = run(acts, s);
        expect(bad).toBeNull();
      }),
      // The deliberate-break script sets PHASEK_QUICK, as it runs the suite once per break.
      { numRuns: process.env.PHASEK_QUICK ? 40 : 400, seed: 5 },
    );
  }, 600000);
});
