// Review fixes for C8–C11 (independent review of chunk 3, 19 Dec). Made-up data only.
import fc from 'fast-check';
import { beforeEach, describe, expect, it } from 'vitest';
import * as F from '../../src/app/lib/flow.ts';
import {
  type CardioExtra,
  type CardioSession,
  clashes,
  defaultCardio,
  totalsBy,
} from '../../src/shared/model/cardio.ts';
import { firstSession, inSessionOrder, moveFor, placeGym, swapFor } from '../../src/shared/model/gymdays.ts';
import { MON, useDocs } from '../fixtures.ts';
import { runExp } from '../runexp.ts';

const _suggest = (p: Partial<F.ExDraft> = {}): F.ExDraft => ({
  ...F.exDraft(),
  cardio: 'yes',
  cardioWay: 'suggest',
  cardioSet: 'no',
  cardioActs: ['run'],
  cardioExp: { run: runExp('30', '3to12') },
  cardioPer: 3,
  ...p,
});
const match: CardioExtra = { id: 'e1', act: 'other', name: 'Football', type: 'tempo', days: [0] };

describe('3. clashes() with a hard Other', () => {
  const plan = (o = {}) => ({ ...defaultCardio(MON), fixed: [] as CardioSession[], extra: [match], ...o });
  it('legs the same day and the day before; each Other once', () => {
    expect(clashes(plan(), [{ day: 0 }]).map((c) => [c.kind, c.id])).toEqual([['legs-same-day', 'e1']]);
    expect(clashes(plan(), [{ day: 6 }]).map((c) => [c.kind, c.id])).toEqual([['after-legs', 'e1']]);
    const both = clashes(plan({ extra: [{ ...match, days: [0, 3] }] }), [{ day: 1 }, { day: 4 }]);
    expect(both.map((c) => c.id)).toEqual(['e1']);
    for (const c of both) expect([c.moveTo, c.canEase]).toEqual([null, false]);
  });
  it('next to a fixed hard session, the fixed one is the one to change', () => {
    const iv: CardioSession = { id: 'c1', day: 1, act: 'run', type: 'intervals', fmt: 'i4x4' };
    expect(clashes(plan({ fixed: [iv] })).map((c) => [c.kind, c.id, c.otherId])).toEqual([
      ['back-to-back', 'c1', 'e1'],
    ]);
  });
});

describe('5. totals: Others by name and classes by kind, never added together', () => {
  it('one line each', () => {
    const t = totalsBy([
      { act: 'other', name: 'Football', mins: 60 },
      { act: 'other', name: 'Tennis', mins: 45 },
      { act: 'other', name: 'Football', mins: 30 },
      { act: 'class', cls: 'spin', mins: 45 },
      { act: 'class', cls: 'yoga', mins: 60 },
    ] as never);
    expect(t.map((x) => [x.act, x.mins])).toEqual([
      ['other', 90],
      ['other', 45],
      ['class', 45],
      ['class', 60],
    ]);
  });
});

describe('6. low', () => {
  beforeEach(() => useDocs());
  it('property: each workout lands on its own date (the workouts float in turn round the calendar)', () => {
    const key = fc.record({ day: fc.integer({ min: 0, max: 6 }), long: fc.boolean(), name: fc.constant('x') });
    /** The session each weekday gets in the first week, starting on `start`, as the floating rotation gives it. */
    const onDates = (days: readonly number[], start: number): Map<number, number> => {
      const out = new Map<number, number>();
      let k = firstSession(days, days.length, start);
      for (let i = 0; i < 7; i++) {
        const d = (start + i) % 7;
        if (days.includes(d)) out.set(d, k++ % days.length);
      }
      return out;
    };
    const lands = (days: readonly number[]): void => {
      for (let start = 0; start < 7; start++) {
        const got = onDates(days, start);
        days.forEach((d, i) => {
          expect(got.get(d)).toBe(i);
        });
      }
    };
    fc.assert(
      fc.property(
        fc.shuffledSubarray([0, 1, 2, 3, 4, 5, 6], { minLength: 1, maxLength: 6 }),
        fc.array(fc.boolean(), { minLength: 6, maxLength: 6 }),
        fc.array(key, { maxLength: 3 }),
        fc.boolean(),
        fc.boolean(),
        (picked, flags, keys, chosen, afterHard) => {
          const days = inSessionOrder(picked, picked),
            legs = flags.slice(0, days.length);
          lands(placeGym(legs, days, keys, chosen, afterHard).days);
          const s = swapFor(legs, days, keys, days[0] ?? 0, afterHard);
          if (s) lands(s);
          const from = days.at(-1) ?? 0,
            to = moveFor(legs, days, keys, from, from, [], afterHard);
          if (to != null) lands(days.map((d) => (d === from ? to : d)));
        },
      ),
    );
    // Monday's workout moved to Sunday: still in turn, Sunday first.
    lands([0, 3, 5]);
  });
});
