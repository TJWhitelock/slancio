// Review fixes for set-up C5–C7 (an independent review of chunk 2, 19 Dec), and the owner's decision the same day:
// the person's "No hard session the day before legs" wins over the research while it is on. Made-up data only.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { CardioSession } from '../../src/shared/model/cardio.ts';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import { cardioCards } from '../../src/shared/model/cardiocards.ts';
import { emptyStore } from '../../src/shared/model/coach.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { chooseSplit, saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { defaultGoals } from '../../src/shared/model/goals.ts';
import {
  applyGymDays,
  gymOverlaps,
  gymSchedule,
  inSessionOrder,
  isCyclic,
  type KeyDay,
  moveFor,
  placeGym,
  swapFor,
} from '../../src/shared/model/gymdays.ts';
import type { Block, Cfg } from '../../src/shared/model/types.ts';
import { MON } from '../fixtures.ts';

const ok = (r: { ok: true; cfg: Cfg } | { ok: false; problem: string }): Cfg => {
  if (!r.ok) throw new Error(r.problem);
  return r.cfg;
};
const base = (): Cfg => {
  const c = defaultCfg();
  c.settings.start = MON;
  c.goals = defaultGoals();
  return c;
};
const LONG_SAT: KeyDay = { day: 6, long: true, name: 'long run' };
const SPIN_TUE: KeyDay = { day: 2, long: false, name: 'spin class' };
// Push, pull, legs: legs is the third workout.
const PPL = [false, false, true];

describe('1. a move keeps the workouts in turn round the week', () => {
  it('the owner’s Mon, Fri, Sat: Saturday’s workout to Thursday is out of turn, so not offered', () => {
    // [1, 5, 4] would float as push Monday, pull Thursday, legs Friday: legs the day before the run.
    expect(moveFor(PPL, [1, 5, 6], [LONG_SAT], 6, 6)).toBeNull();
    expect(isCyclic([1, 5, 4])).toBe(false);
  });
  it('Mon, Wed, Fri: Friday’s workout to Thursday keeps the turn, and is offered', () => {
    expect(moveFor(PPL, [1, 3, 5], [LONG_SAT], 5, 5)).toBe(4);
  });
  it('applyGymDays refuses an order the rotation can’t keep', () => {
    const c0 = ok(chooseSplit(base(), { id: 'ppl3', weekdays: [1, 5, 6] }, MON));
    expect(applyGymDays(c0, [1, 5, 4], MON)).toEqual({ ok: false, problem: 'Those days are out of order.' });
    expect(applyGymDays(c0, [5, 6, 1], MON).ok).toBe(true);
  });
  it('property: every layout placeGym, swapFor and moveFor give is in turn; placeGym fits when a turn fits', () => {
    const key = fc.record({ day: fc.integer({ min: 0, max: 6 }), long: fc.boolean(), name: fc.constant('x') });
    fc.assert(
      fc.property(
        fc.shuffledSubarray([0, 1, 2, 3, 4, 5, 6], { minLength: 1, maxLength: 6 }),
        fc.array(fc.boolean(), { minLength: 6, maxLength: 6 }),
        fc.array(key, { maxLength: 3 }),
        fc.boolean(),
        fc.boolean(),
        (picked, flags, keys, chosen, afterHard) => {
          const days = inSessionOrder(picked, picked),
            legs = flags.slice(0, days.length),
            p = placeGym(legs, days, keys, chosen, afterHard);
          expect(isCyclic(p.days)).toBe(true);
          // A turn of the days that keeps every rule is found.
          const turns = days.map((_, k) => [...days.slice(k), ...days.slice(0, k)]);
          const anyFits = turns.some(
            (r) =>
              placeGym(legs, r, keys, true, afterHard).changed === 'none' &&
              placeGym(legs, r, keys, true, afterHard).fits,
          );
          if (anyFits) expect(p.fits).toBe(true);
          const s = swapFor(legs, days, keys, days[0] ?? 0, afterHard);
          if (s) expect(isCyclic(s)).toBe(true);
          const from = days.at(-1) ?? 0,
            to = moveFor(legs, days, keys, from, from, [], afterHard);
          if (to != null) expect(isCyclic(days.map((d) => (d === from ? to : d)))).toBe(true);
        },
      ),
    );
  });
});

describe('2. the person’s setting wins: no legs the day after a fixed hard session while it is on', () => {
  // Legs on the middle day: Wednesday, the day after a Tuesday spin class.
  const legsMid = [false, true, false];
  it('on: the workouts turn so legs isn’t Wednesday, and the reason says why', () => {
    const p = placeGym(legsMid, [1, 3, 5], [SPIN_TUE], false, true);
    expect(p.fits).toBe(true);
    expect(p.days.filter((_, i) => legsMid[i])).not.toContain(3);
    expect(p.reason).toMatch(/spin class on Tuesday/);
  });
  it('off: the research’s best slot, the day after a hard session, is kept', () => {
    const p = placeGym(legsMid, [1, 3, 5], [SPIN_TUE], false, false);
    expect(p.changed).toBe('none');
    expect(p.days).toEqual([1, 3, 5]);
  });
  it('days the person chose that break it: a note naming it, never moved', () => {
    const p = placeGym([true], [3], [SPIN_TUE], true, true);
    expect(p.days).toEqual([3]);
    expect(p.note).toBe('Legs on Wednesday, the day after your spin class');
  });
  it('no card straight after a layout the app chose', () => {
    let c = ok(chooseSplit(base(), { id: 'ppl3', weekdays: [1, 3, 5] }, MON));
    const spin: CardioSession = { id: 'c1', day: 2, act: 'class', type: 'easy', cls: 'spin' };
    c = ok(saveCardio(c, { ...defaultCardio(MON), own: true, fixed: [spin], perWeek: 1 }, MON));
    const cards = cardioCards({ cfg: c, store: emptyStore(), today: addD(MON, 1), longest: null });
    // Push, pull, legs on Mon, Wed, Fri puts legs on Friday: no clash, so no card.
    expect(cards.filter((x) => /legs/.test(x.id))).toEqual([]);
  });
});

describe('4. gym blocks follow the nearest day, weekday to weekday, weekend to weekend', () => {
  const gym = (id: string, s: string): Block => ({
    id,
    s,
    e: `${String(Number(s.slice(0, 2)) + 1).padStart(2, '0')}:00`,
    label: 'Gym session',
    kind: 'gym',
  });
  it('Mon and Thu to Fri and Sun: Friday takes Thursday’s block, Sunday takes Monday’s', () => {
    const sch: Record<number, Block[]> = { 1: [gym('g1', '07:00')], 4: [gym('g4', '18:00')] };
    const out = gymSchedule(sch, [5, 0], [1, 4]);
    expect(out[5]?.map((b) => b.id)).toEqual(['g4']);
    expect(out[0]?.map((b) => b.id)).toEqual(['g1']);
    expect(out[5]?.[0]?.s).toBe('18:00');
  });
  it('a moved block that meets another plan or work is flagged, not stopped', () => {
    const sch: Record<number, Block[]> = {
      4: [gym('g4', '18:00'), { id: 's1', s: '18:30', e: '19:30', label: 'Study', kind: 'study' }],
      1: [gym('g1', '07:00')],
    };
    expect(gymOverlaps(sch)).toEqual([4]);
    expect(gymOverlaps(sch, (d) => (d === 1 ? [{ s: '06:30', e: '15:00' }] : []))).toEqual([1, 4]);
  });
});

describe('5. a move only to a day that is free', () => {
  it('never onto a set-day cardio session or a day turned off', () => {
    expect(moveFor(PPL, [1, 3, 5], [LONG_SAT], 5, 5, [4])).not.toBe(4);
    expect(moveFor(PPL, [1, 3, 5], [LONG_SAT], 5, 5, [0, 2, 4])).toBeNull();
  });
  it('the legs card leaves out a move onto a set-day session', () => {
    let c = ok(chooseSplit(base(), { id: 'ppl3', weekdays: [1, 3, 5] }, MON));
    const long: CardioSession = { id: 'c1', day: 6, act: 'run', type: 'long', km: 10 },
      thu: CardioSession = { id: 'c2', day: 4, act: 'swim', type: 'easy', mins: 30 };
    c = ok(saveCardio(c, { ...defaultCardio(MON), own: true, fixed: [long, thu], perWeek: 2 }, MON));
    const card = cardioCards({ cfg: c, store: emptyStore(), today: addD(MON, 1), longest: null }).find((x) =>
      x.id.startsWith('cardio:after-legs'),
    );
    expect(card?.alt?.label ?? '').not.toMatch(/Thursday/);
  });
});
