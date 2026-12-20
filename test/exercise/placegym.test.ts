// Set-up rework C6 (19 Dec; Fable's review D1): gym days placed round a fixed long or hard session. Legs never the day
// before or on a fixed key day that loads the legs; the workouts are turned round on the days first; days move only when
// the person didn't choose them; legs the day after a long session is a soft note, never counted after a hard one;
// nothing fits: equal offers, none picked. Never a silent change: the reason line says what moved.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { CardioSession } from '../../src/shared/model/cardio.ts';
import { legsDays } from '../../src/shared/model/exerciseplan.ts';
import { keyDays, nothingFitsOffers, placeGym, splitLegs } from '../../src/shared/model/gymdays.ts';
import { legsPositions, SPLITS, type SplitKey } from '../../src/shared/model/splits.ts';
import type { ExercisePlan } from '../../src/shared/model/exercise.ts';

const LONG_SAT: CardioSession = { id: 'c1', day: 6, act: 'run', type: 'long', km: 10 };
const SPIN_TUE: CardioSession = { id: 'c2', day: 2, act: 'class', type: 'easy', cls: 'spin' };
const legsOf = (k: SplitKey, n = SPLITS[k].days): boolean[] => splitLegs(k, {}, n);
const place = (k: SplitKey, fixed: CardioSession[], days?: number[], chosen = false) =>
  placeGym(legsOf(k, (days ?? SPLITS[k].weekdays).length), days ?? [...SPLITS[k].weekdays], keyDays(fixed), chosen);
const legsWd = (k: SplitKey, days: number[]): number[] =>
  days.filter((_, i) => legsOf(k, days.length)[i]).sort((a, b) => a - b);

describe('legsPositions: which days of a split are legs days (the same rule legsDays uses)', () => {
  it('matches Fable’s table for every split', () => {
    expect(legsOf('fb1')).toEqual([true]);
    expect(legsOf('fb2')).toEqual([true, true]);
    expect(legsOf('fb3')).toEqual([true, true, true]);
    expect(legsOf('ulfb3')).toEqual([false, true, true]);
    expect(legsOf('ppl3')).toEqual([false, false, true]);
    expect(legsOf('ul4')).toEqual([false, true, false, true]);
    expect(legsOf('ulppl5')).toEqual([false, true, false, false, true]);
    expect(legsOf('ppl6')).toEqual([false, false, true, false, false, true]);
  });
  it('is what legsDays reads', () => {
    for (const k of Object.keys(SPLITS) as SplitKey[]) {
      const weekdays = [...SPLITS[k].weekdays],
        plan: ExercisePlan = {
          v: 1,
          split: { id: k, aim: 'general', level: 'some', place: 'gym', weekdays, from: '2026-11-16', cadence: 4 },
        };
      expect(legsDays(plan).map((l) => l.day)).toEqual(
        legsWd(k, weekdays).sort((a, b) => weekdays.indexOf(a) - weekdays.indexOf(b)),
      );
    }
    expect(legsPositions([[{ id: 'squat' }], [{ id: 'bench' }]], 3)).toEqual([true, true, true]);
  });
});

describe('Fable’s D1 table: every split with a 10 km long run on Saturday', () => {
  it('six splits by turning the workouts round alone', () => {
    // Push, pull, legs: Push Wed, Pull Fri, Legs Mon.
    expect(place('ppl3', [LONG_SAT])).toMatchObject({ days: [3, 5, 1], fits: true, changed: 'rotated' });
    expect(place('ppl3', [LONG_SAT]).reason).toBe('Legs moved to Monday: long run on Saturday');
    // Upper, lower, full body: Lower Mon, Full Wed, Upper Fri.
    expect(place('ulfb3', [LONG_SAT])).toMatchObject({ days: [5, 1, 3], fits: true, changed: 'rotated' });
    // Upper/lower 4: Lower Mon and Thu.
    const ul4 = place('ul4', [LONG_SAT]);
    expect(ul4).toMatchObject({ fits: true, changed: 'rotated' });
    expect(legsWd('ul4', ul4.days)).toEqual([1, 4]);
    expect(ul4.reason).toBe('Legs moved to Monday and Thursday: long run on Saturday');
    // Five-day mix: legs off Friday and Saturday, upper body on the run day allowed.
    const five = place('ulppl5', [LONG_SAT]);
    expect(five).toMatchObject({ fits: true, changed: 'rotated' });
    expect([...five.days].sort()).toEqual([1, 2, 4, 5, 6]);
    expect(legsWd('ulppl5', five.days)).toEqual([1, 4]);
    // Push, pull, legs 6: legs Monday and Thursday, Pull on Saturday.
    const six = place('ppl6', [LONG_SAT]);
    expect(six).toMatchObject({ fits: true, changed: 'rotated' });
    expect(legsWd('ppl6', six.days)).toEqual([1, 4]);
    expect(SPLITS.ppl6.sessions[six.days.indexOf(6)]?.name).toMatch(/^Pull/);
    // Full body 2: already clean.
    expect(place('fb2', [LONG_SAT])).toMatchObject({ days: [1, 4], fits: true, changed: 'none', reason: null });
  });
  it('Full body 1 moves its day to midweek, saying so', () => {
    const p = place('fb1', [LONG_SAT]);
    expect(p).toMatchObject({ fits: true, changed: 'moved' });
    expect([2, 3, 4]).toContain(p.days[0]);
    expect(p.reason).toMatch(/^Legs moved to (Tuesday|Wednesday|Thursday): long run on Saturday$/);
  });
  it('Full body 3: nothing fits, the days stay with the note, and three equal offers', () => {
    const p = place('fb3', [LONG_SAT]);
    expect(p).toMatchObject({ days: [1, 3, 5], fits: false, changed: 'none' });
    expect(p.note).toBe('Three full-body days leave no clear day before your long run.');
    const offers = nothingFitsOffers(keyDays([LONG_SAT]), (k, n) => legsOf(k, n));
    expect(offers.map((o) => [o.key, o.split, o.days, o.title, o.line])).toEqual([
      ['ppl3', 'ppl3', [3, 5, 1], 'Push, pull, legs', 'Mon, Wed, Fri · legs on Monday'],
      ['fb3', 'fb3', [0, 2, 4], 'Full body', 'Sun, Tue, Thu · Sunday follows the long run'],
      ['fb2', 'fb2', [1, 4], 'Full body 2 days', 'Mon and Thu'],
    ]);
  });
});

describe('other weeks', () => {
  it('a Tuesday spin and a Saturday long run: legs the day after the spin is fine', () => {
    const p = place('ppl3', [SPIN_TUE, LONG_SAT]);
    expect(p.fits).toBe(true);
    expect(legsWd('ppl3', p.days)).toEqual([3]);
    expect(p.reason).toBe('Legs moved to Wednesday: long run on Saturday');
  });
  it('the owner’s Mon, Fri and Sat, chosen: Legs Mon, Push Fri, Pull Sat', () => {
    const p = place('ppl3', [LONG_SAT], [1, 5, 6], true);
    expect(p).toMatchObject({ days: [5, 6, 1], fits: true, changed: 'rotated' });
    expect(p.reason).toBe('Legs moved to Monday: long run on Saturday');
  });
  it('days the person chose are never moved: only turned round, else a note', () => {
    const p = place('fb3', [LONG_SAT], [1, 3, 5], true);
    expect(p).toMatchObject({ days: [1, 3, 5], fits: false, changed: 'none' });
    expect(p.note).toBe('Legs on Friday, long run on Saturday');
    expect(place('fb1', [LONG_SAT], [6], true).note).toBe('Legs on Saturday, the same day as your long run');
  });
  it('legs the day after a long session is a soft note, kept only when the days can’t do better', () => {
    // Chosen Sun, Tue, Thu, full body: Sunday follows the long run.
    const p = place('fb3', [LONG_SAT], [0, 2, 4], true);
    expect(p).toMatchObject({ days: [0, 2, 4], fits: true, soft: [0] });
    expect(p.note).toBe('Sunday follows the long run');
  });
  it('a swim or an easy class loads no legs, and an any-day session isn’t placed round', () => {
    expect(keyDays([{ id: 'c1', day: 6, act: 'swim', type: 'long', mins: 60 }])).toEqual([]);
    expect(keyDays([{ id: 'c1', day: 6, act: 'class', type: 'easy', cls: 'yoga' }])).toEqual([]);
    expect(keyDays([{ ...LONG_SAT, any: true }])).toEqual([]);
    expect(keyDays([{ id: 'c1', day: 3, act: 'run', type: 'easy', mins: 30 }])).toEqual([]);
    expect(place('ppl3', [])).toMatchObject({ days: [1, 3, 5], fits: true, changed: 'none', reason: null, note: null });
  });
});

describe('property: never legs the day before or on a key day, unless the person chose it', () => {
  const session = fc.record({
    day: fc.integer({ min: 0, max: 6 }),
    kind: fc.constantFrom('long', 'intervals', 'tempo', 'spin'),
  });
  it('holds for every split and any one or two key days', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...(Object.keys(SPLITS) as SplitKey[])),
        fc.uniqueArray(session, { minLength: 1, maxLength: 2, selector: (s) => s.day }),
        fc.boolean(),
        fc.shuffledSubarray([0, 1, 2, 3, 4, 5, 6]),
        (k, ss, chosen, pool) => {
          const fixed: CardioSession[] = ss.map((s, i) =>
            s.kind === 'spin'
              ? { id: `c${i + 1}`, day: s.day, act: 'class', type: 'easy', cls: 'spin' }
              : { id: `c${i + 1}`, day: s.day, act: 'run', type: s.kind as CardioSession['type'] },
          );
          const n = SPLITS[k].days,
            days = chosen ? pool.slice(0, n) : [...SPLITS[k].weekdays];
          if (days.length < n) return;
          const p = place(k, fixed, days, chosen),
            legs = legsWd(k, p.days),
            bad = legs.some((l) => fixed.some((f) => f.day === l || f.day === (l + 1) % 7));
          expect(new Set(p.days).size).toBe(n);
          if (p.fits) expect(bad).toBe(false);
          else expect(p.days).toEqual(days);
          if (chosen) expect([...p.days].sort()).toEqual([...days].sort());
          if (p.changed !== 'none') expect(p.reason ?? '').toMatch(/^Legs moved to .+: .+ on [A-Z][a-z]+day/);
        },
      ),
    );
  });
});
