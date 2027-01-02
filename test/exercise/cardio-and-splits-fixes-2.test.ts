// L4 review round 2 (notes/reviews/L4-logic-r2.md): one rule for easier weeks (a week is easier or not as its Monday
// planned it), the same live, in the coach and after compaction; the legs rules across a mid-week change use each
// earlier day's own legs days; and the "this week" note names the right session.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  type CardioPlan,
  defaultCardio,
  isKey,
  loadsLegs,
  type Longest,
  type Planned,
} from '../../src/shared/model/cardio.ts';
import { cardioCards } from '../../src/shared/model/cardiocards.ts';
import { emptyStore } from '../../src/shared/model/coach.ts';
import { addD, dow, wkStart } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import {
  cardioWeek,
  chooseSplit,
  clearSplit,
  easierOn,
  exerciseJudge,
  exerciseOn,
  legsDays,
  saveCardio,
  setGymCadence,
} from '../../src/shared/model/exerciseplan.ts';
import { defaultGoals } from '../../src/shared/model/goals.ts';
import { compactHistory, type Judge, LEDGER_DAY, LEDGER_TARGETS, LEDGER_WEEK } from '../../src/shared/model/history.ts';
import type { SplitKey } from '../../src/shared/model/splits.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import { MON } from '../fixtures.ts';

/** The cardio sessions planned on a day, as its week had them (the app reads them through cardioWeek). */
const cardioOn = (c: Cfg, d: string, longest: Longest | null): Planned[] =>
  (cardioWeek(c, d, longest)?.sessions ?? []).filter((s) => s.date === d);

const D = (n: number): string => addD(MON, n);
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
const zero: Judge = {
  day: () => Array.from({ length: LEDGER_DAY + LEDGER_TARGETS }, (_, i) => (i === 8 ? 2 : 0)),
  week: () => Array.from({ length: LEDGER_WEEK }, () => 0),
};
const compact = (c: Cfg, today: string): Cfg =>
  compactHistory(c, { ...zero, exercise: exerciseJudge(c, () => null) }, { from: MON, today, target: 500 });
const days = (from: number, n: number) => Array.from({ length: n }, (_, i) => D(from + i));

describe('#1 a week is easier or not as its Monday planned it', () => {
  // Upper/lower 4 from MON, 3 + 1: the week of D(21) is the easier one.
  const split = () => ok(chooseSplit(base(), { id: 'ul4', cadence: 3 }, MON));
  it('clearSplit on the Thursday of an easier week: the whole week stays easier, live and after compaction', () => {
    const c = ok(clearSplit(split(), D(24)));
    expect(days(21, 7).map((d) => easierOn(c, d))).toEqual([true, true, true, true, true, true, true]);
    expect(days(28, 7).some((d) => easierOn(c, d))).toBe(false);
    const out = compact(c, D(60));
    expect(days(0, 56).map((d) => easierOn(out, d))).toEqual(days(0, 56).map((d) => easierOn(c, d)));
  });
  it('a cadence change on a Friday applies from the next week, live and after compaction', () => {
    const c = ok(setGymCadence(split(), 4, D(18)));
    expect(days(14, 7).map((d) => easierOn(c, d))).toEqual(Array(7).fill(false));
    expect(days(21, 7).map((d) => easierOn(c, d))).toEqual(Array(7).fill(false));
    expect(days(28, 7).map((d) => easierOn(c, d))).toEqual(Array(7).fill(true));
    const out = compact(c, D(70));
    expect(days(0, 63).map((d) => easierOn(out, d))).toEqual(days(0, 63).map((d) => easierOn(c, d)));
  });
  it('the cardio plan’s easier week follows the same rule', () => {
    // The cardio plan's own cadence (5 + 1) differs from the split's (3 + 1), which it follows while the split is there.
    let c = ok(saveCardio(split(), { ...defaultCardio(MON), perWeek: 3, cadence: 5 }, MON));
    c = ok(clearSplit(c, D(24)));
    expect(cardioWeek(c, D(26), null)?.easier).toBe(true);
    expect(cardioOn(c, D(26), null).every((s) => s.easier)).toBe(true);
  });
});

describe('#2 the legs rules across a mid-week change use each day’s own legs days', () => {
  it('PPL 3 (legs Friday), the split cleared on Saturday: no key session on Saturday', () => {
    let c = ok(chooseSplit(base(), { id: 'ppl3' }, MON));
    expect(legsDays(exerciseOn(c, MON)).map((l) => l.day)).toEqual([5]);
    c = ok(saveCardio(c, { ...defaultCardio(MON), perWeek: 3 }, MON));
    c = ok(clearSplit(c, D(5)));
    const w = cardioWeek(c, D(5), null);
    expect(w?.sessions.filter((s) => s.date === D(5) && s.key)).toEqual([]);
    // Next week, with no split, Saturday is free for the long run again.
    expect(cardioOn(c, D(12), null).map((s) => s.type)).toEqual(['long']);
  });
});

describe('#3 the "this week" note names the session it is about', () => {
  it('an earlier change’s clash is kept with its own session, and not shown once its day has gone', () => {
    const tue = { id: 'c1', day: 2, act: 'run' as const, type: 'intervals' as const };
    let c = ok(saveCardio(base(), { ...defaultCardio(MON), perWeek: 2, fixed: [tue] }, MON));
    c = ok(
      saveCardio(
        c,
        { ...defaultCardio(MON), perWeek: 2, fixed: [{ id: 'c1', day: 3, act: 'run', type: 'tempo' }] },
        D(2),
      ),
    );
    const card = cardioCards({ cfg: c, store: emptyStore(), today: D(2), longest: null }).find((x) =>
      x.id.startsWith('cardio:week:'),
    );
    // A set session the person called hard, with no name, is named by its activity (walkthrough W11): "run".
    expect(card).toMatchObject({ id: `cardio:week:${D(2)}:c1`, body: expect.stringMatching(/ run on Wednesday/) });
    c = ok(
      saveCardio(
        c,
        { ...defaultCardio(MON), perWeek: 2, fixed: [{ id: 'c1', day: 6, act: 'run', type: 'intervals' }] },
        D(3),
      ),
    );
    expect(cardioWeek(c, D(3), null)?.across).toMatchObject([{ id: 'c1', date: D(2), session: { type: 'tempo' } }]);
    expect(cardioCards({ cfg: c, store: emptyStore(), today: D(3), longest: null }).map((x) => x.id)).not.toContain(
      `cardio:week:${D(2)}:c1`,
    );
  });
});

describe('fuzz: split and cardio changes on any days', () => {
  type Op =
    | { k: 'split'; id: SplitKey }
    | { k: 'clear' }
    | { k: 'cadence'; n: 3 | 4 | 5 }
    | { k: 'cardio'; p: Partial<CardioPlan> }
    | { k: 'stop' };
  const op: fc.Arbitrary<Op> = fc.oneof(
    fc.record({
      k: fc.constant('split' as const),
      id: fc.constantFrom<SplitKey>('fb2', 'fb3', 'ppl3', 'ul4', 'ulppl5', 'ppl6'),
    }),
    fc.constant({ k: 'clear' as const }),
    fc.record({ k: fc.constant('cadence' as const), n: fc.constantFrom(3 as const, 4 as const, 5 as const) }),
    fc.record({
      k: fc.constant('cardio' as const),
      p: fc.record({
        perWeek: fc.integer({ min: 1, max: 7 }),
        noHardAfterLegs: fc.boolean(),
        noHardBeforeLegs: fc.boolean(),
        fixed: fc.constantFrom(
          [] as CardioPlan['fixed'],
          [{ id: 'c1', day: 6, act: 'run' as const, type: 'long' as const }],
          [{ id: 'c1', day: 2, act: 'class' as const, type: 'easy' as const, cls: 'spin' as const }],
        ),
      }),
    }),
    fc.constant({ k: 'stop' as const }),
  );
  it('past days never change (cardio, easier week, split), the legs rules hold for suggestions, and compaction changes nothing', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(op, fc.integer({ min: 0, max: 4 })), { minLength: 1, maxLength: 10 }), (ops) => {
        let c = base(),
          day = 0;
        const read = (x: Cfg, d: string) => [cardioOn(x, d, null), easierOn(x, d), exerciseOn(x, d)?.split ?? null];
        const seen: Record<string, ReturnType<typeof read>> = {};
        for (const [o, gap] of ops) {
          day += gap;
          const t = D(day);
          for (let i = 0; i < day; i++) seen[D(i)] ??= read(c, D(i));
          const r =
            o.k === 'split'
              ? chooseSplit(c, { id: o.id }, t)
              : o.k === 'clear'
                ? clearSplit(c, t)
                : o.k === 'cadence'
                  ? setGymCadence(c, o.n, t)
                  : o.k === 'stop'
                    ? saveCardio(c, null, t)
                    : saveCardio(c, { ...defaultCardio(t), ...o.p }, t);
          if (r.ok) c = r.cfg;
          for (const [d, v] of Object.entries(seen)) expect(read(c, d), d).toEqual(v);
        }
        // Every week: the easier flag is the same on all seven days; suggested key sessions keep off the day after
        // heavy legs of the day before's own plan.
        for (let m = 0; m <= day + 7; m += 7) {
          const ws = wkStart(D(m)),
            flags = days(m - (m % 7), 7).map((d) => easierOn(c, d));
          expect(new Set(flags).size, ws).toBe(1);
          for (const s of cardioWeek(c, D(m), null)?.sessions ?? []) {
            if (s.fixed || !isKey(s) || !loadsLegs(s)) continue;
            const y = addD(s.date, -1),
              plan = exerciseOn(c, s.date);
            if (y < ws || !plan?.cardio?.noHardAfterLegs) continue;
            const legsY = legsDays(exerciseOn(c, y)).map((l) => l.day);
            expect(legsY.includes(dow(y)), `${s.date} ${s.type} after legs`).toBe(false);
          }
        }
        const out = compact(c, D(day + 30));
        for (let i = 0; i < day + 14; i++) expect(read(out, D(i)), D(i)).toEqual(read(c, D(i)));
        expect(read(cleanCfg(JSON.parse(JSON.stringify(out))), D(day))).toEqual(read(c, D(day)));
      }),
      { numRuns: 250 },
    );
  }, 120000);
});
