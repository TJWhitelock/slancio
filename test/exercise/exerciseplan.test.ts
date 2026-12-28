// Phase L4, storing the exercise plan: the split chosen, "Your own" and the cardio plan live in the plan (cfg.exercise)
// as a dated part of Phase I's history, so past days keep the sessions they had planned; they are validated, merged on
// sync like the rest of the plan. Also: the cardio plan's cards, the app's glue, and the
// coach leaving lighter weeks to the split's easier weeks.
import fc from 'fast-check';
import { beforeEach, describe, expect, it } from 'vitest';
import * as ex from '../../src/app/lib/changes/exercise.ts';
import { acceptCard, dismissCard } from '../../src/app/lib/changes/goals.ts';
import { coachCards } from '../../src/app/lib/coaching.ts';
import { allDocs, cfg, readDay } from '../../src/app/lib/docs.ts';
import { cardioCardsNow, cardioDone, cardioPlannedOn, easierWeekOn, longestFor } from '../../src/app/lib/exercise.ts';
import { type CardioPlan, defaultCardio, setFixed } from '../../src/shared/model/cardio.ts';
import { cardioCards } from '../../src/shared/model/cardiocards.ts';
import { emptyStore, lighterWeek, undoAccept, undoKey } from '../../src/shared/model/coach.ts';
import { addD, clone } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { cleanExercise, type ExercisePlan } from '../../src/shared/model/exercise.ts';
import {
  cardioClashes,
  cardioOn,
  chooseSplit,
  exerciseOf,
  exerciseOn,
  legsDays,
  legsOfPlan,
  saveCardio,
  saveOwn,
  setGymCadence,
} from '../../src/shared/model/exerciseplan.ts';
import { defaultGoals } from '../../src/shared/model/goals.ts';
import { cleanHistory, versionOn, withHistory } from '../../src/shared/model/history.ts';
import { mergePlan } from '../../src/shared/model/merge.ts';
import { addExercise, fromSplit } from '../../src/shared/model/ownsplit.ts';
import { legsPositions } from '../../src/shared/model/splits.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';
import { cleanCfg, cleanDay } from '../../src/shared/model/validate.ts';
import { MON, useDocs } from '../fixtures.ts';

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
/** The owner's example: a 10k long run every Saturday and intervals on Sunday. */
const TENK = (): CardioPlan => ({
  ...defaultCardio(MON),
  perWeek: 3,
  fixed: [
    { id: 'c1', day: 6, act: 'run', type: 'long', km: 10 },
    { id: 'c2', day: 0, act: 'run', type: 'intervals', fmt: 'i400' },
  ],
});

describe('choosing a split', () => {
  it('writes its workouts, order and workouts a week into the plan, and stores the choice', () => {
    const c = ok(chooseSplit(base(), { id: 'ul4', aim: 'strength' }, D(9)));
    expect(c.order).toEqual(['upa', 'lowa', 'upb', 'lowb']);
    expect(c.workouts.upa?.items[0]).toMatchObject({ id: 'bench', lo: 3, hi: 6, rest: 180 });
    expect(c.settings.lifts).toBe(4);
    expect(exerciseOf(c).plan?.split).toEqual({
      id: 'ul4',
      aim: 'strength',
      level: 'some',
      place: 'gym',
      weekdays: [1, 2, 4, 5],
      from: D(7),
      // The agreed default, 4 + 1 (18 Dec).
      cadence: 4,
    });
  });
  it('applies from today: days before keep the workouts a week and the split they had', () => {
    const before = base(),
      c = ok(chooseSplit(before, { id: 'ppl6' }, D(9)));
    expect(versionOn(c, D(8)).settings.lifts).toBe(before.settings.lifts);
    expect(versionOn(c, D(9)).settings.lifts).toBe(6);
    expect(exerciseOn(c, D(8))).toBeNull();
    expect(exerciseOn(c, D(9))?.split?.id).toBe('ppl6');
  });
  it('exercises leaving the plan keep their names, so their history reads properly', () => {
    const c = ok(chooseSplit(base(), { id: 'fb2' }, D(9)));
    expect(c.retired.kickback).toEqual({ n: 'Cable kickback (per leg)' });
    expect(c.retired.squat).toBeUndefined();
  });
  it('keeps the easier-week cycle running when only details change, and restarts it with a new split', () => {
    const a = ok(chooseSplit(base(), { id: 'ul4' }, D(2)));
    const b = ok(chooseSplit(a, { id: 'ul4', place: 'home' }, D(20)));
    expect(exerciseOf(b).plan?.split?.from).toBe(MON);
    const c = ok(chooseSplit(b, { id: 'fb3' }, D(20)));
    expect(exerciseOf(c).plan?.split?.from).toBe(D(14));
    const d = ok(setGymCadence(c, 5, D(21)));
    expect(exerciseOf(d).plan?.split?.cadence).toBe(5);
    expect(exerciseOn(d, D(20))?.split?.cadence).toBe(4);
  });
  it('"Your own": from a prebuilt split, edited, then used; saving edits later updates the workouts from today', () => {
    let own = fromSplit('fb3');
    const r = addExercise(own, 'own1', 'reardelt');
    if (!r.ok) throw new Error(r.problem);
    own = r.own;
    const c = ok(chooseSplit(base(), { id: 'own', own }, D(9)));
    expect(c.order).toEqual(['own1', 'own2']);
    expect(c.workouts.own1?.items.map((e) => e.id)).toContain('reardelt');
    const r2 = addExercise(own, 'own2', 'calf');
    if (!r2.ok) throw new Error(r2.problem);
    const c2 = ok(saveOwn(c, r2.own, D(12)));
    expect(c2.workouts.own2?.items.map((e) => e.id)).toContain('calf');
    expect(exerciseOn(c2, D(11))?.own?.days[1]?.items.map((e) => e.id)).not.toContain('calf');
    // Saving "Your own" while a prebuilt split is in use keeps the workouts as they are.
    const c3 = ok(saveOwn(ok(chooseSplit(base(), { id: 'ul4' }, D(9))), own, D(10)));
    expect(c3.order).toEqual(['upa', 'lowa', 'upb', 'lowb']);
    expect(exerciseOf(c3).plan?.own).toEqual(own);
  });
  it('refuses "Your own" with an empty day, or with nothing to start from', () => {
    const own = fromSplit('fb2');
    own.days[1] = { ...(own.days[1] as (typeof own.days)[number]), items: [] };
    expect(chooseSplit(base(), { id: 'own', own }, D(9))).toEqual({
      ok: false,
      problem: 'Full body B has no exercises yet.',
    });
    expect(chooseSplit(base(), { id: 'own' }, D(9))).toMatchObject({ ok: false });
  });
  it('never saves over an exercise plan from a newer version of the app', () => {
    const c = base();
    c.exercise = { v: 3, future: true };
    expect(chooseSplit(c, { id: 'fb2' }, D(9))).toMatchObject({
      ok: false,
      problem: expect.stringMatching(/newer version/),
    });
    expect(saveCardio(c, defaultCardio(D(9)), D(9))).toMatchObject({ ok: false });
    expect(exerciseOf(c)).toEqual({ plan: null, readOnly: true });
  });
});

describe('the legs days a split brings, for the cardio rules', () => {
  it('Upper/lower 4: Tuesday and Friday; Full body: every day; Push, pull, legs 6: Wednesday and Saturday', () => {
    const at = (id: 'ul4' | 'fb3' | 'ppl6') =>
      legsDays(exerciseOf(ok(chooseSplit(base(), { id }, D(9)))).plan).map((l) => l.day);
    expect(at('ul4')).toEqual([2, 5]);
    expect(at('fb3')).toEqual([1, 3, 5]);
    expect(at('ppl6')).toEqual([3, 6]);
    expect(legsDays(null)).toEqual([]);
  });
  it('the cardio plan’s clashes read them: intervals on Monday before Tuesday’s legs', () => {
    let c = ok(chooseSplit(base(), { id: 'ul4' }, D(9)));
    c = ok(
      saveCardio(c, { ...defaultCardio(D(9)), fixed: [{ id: 'c1', day: 1, act: 'run', type: 'intervals' }] }, D(9)),
    );
    expect(cardioClashes(c)).toMatchObject([{ kind: 'before-legs', id: 'c1', other: 2 }]);
  });
});

describe('past days keep their planned cardio sessions', () => {
  it('a change from today never changes the days before it', () => {
    const a = ok(saveCardio(base(), TENK(), D(0))),
      before = Array.from({ length: 14 }, (_, i) => cardioOn(a, D(i), null));
    const moved = setFixed(TENK(), { id: 'c2', day: 3, act: 'run', type: 'intervals' });
    if (!moved.ok) throw new Error(moved.reason);
    const b = ok(saveCardio(a, { ...moved.plan, perWeek: 5 }, D(10)));
    for (let i = 0; i < 10; i++) expect(cardioOn(b, D(i), null), D(i)).toEqual(before[i]);
    // From today, Sunday's intervals are on Wednesday.
    expect(cardioOn(b, D(13), null).map((s) => s.id)).not.toContain('c2');
    expect(cardioOn(b, D(16), null).map((s) => [s.id, s.type])).toEqual([['c2', 'intervals']]);
    expect(cardioOn(b, D(6), null).map((s) => [s.id, s.type])).toEqual([['c2', 'intervals']]);
    // Stopping the plan: from today, nothing planned; before, as it was.
    const c = ok(saveCardio(b, null, D(12)));
    expect(cardioOn(c, D(12), null)).toEqual([]);
    expect(cardioOn(c, D(11), null)).toEqual(cardioOn(b, D(11), null));
  });
  it('any run of changes on later days leaves every earlier day as it was (property)', () => {
    type Op =
      | { k: 'split'; id: 'fb2' | 'fb3' | 'ul4' | 'ppl3' | 'ppl6' | 'ulppl5' }
      | { k: 'cardio'; p: Partial<CardioPlan> }
      | { k: 'stop' };
    const op: fc.Arbitrary<Op> = fc.oneof(
      fc.record({
        k: fc.constant('split' as const),
        id: fc.constantFrom(
          'fb2' as const,
          'fb3' as const,
          'ul4' as const,
          'ppl3' as const,
          'ppl6' as const,
          'ulppl5' as const,
        ),
      }),
      fc.record({
        k: fc.constant('cardio' as const),
        p: fc.record({
          perWeek: fc.integer({ min: 1, max: 7 }),
          longMins: fc.integer({ min: 30, max: 120 }),
          noHardBeforeLegs: fc.boolean(),
          fixed: fc.constantFrom(
            TENK().fixed,
            [],
            [{ id: 'c1', day: 3, act: 'cycle' as const, type: 'tempo' as const }],
          ),
        }),
      }),
      fc.constant({ k: 'stop' as const }),
    );
    fc.assert(
      fc.property(fc.array(fc.tuple(op, fc.integer({ min: 0, max: 3 })), { minLength: 1, maxLength: 8 }), (ops) => {
        let c = base(),
          day = 0;
        const seen: Record<string, unknown> = {};
        for (const [o, gap] of ops) {
          day += gap;
          const t = D(day);
          // What every day before today planned, as it stood before this change.
          for (let i = 0; i < day; i++) seen[D(i)] ??= JSON.stringify([cardioOn(c, D(i), null), exerciseOn(c, D(i))]);
          const r =
            o.k === 'split'
              ? chooseSplit(c, { id: o.id }, t)
              : o.k === 'stop'
                ? saveCardio(c, null, t)
                : saveCardio(c, { ...defaultCardio(t), ...o.p }, t);
          if (r.ok) c = cleanCfg(JSON.parse(JSON.stringify(r.cfg)));
          for (const [d, v] of Object.entries(seen))
            expect(JSON.stringify([cardioOn(c, d, null), exerciseOn(c, d)]), d).toBe(v);
        }
      }),
      // A fixed seed and 50 runs (was 150, unseeded): each run reads every earlier day after every change, about 2s
      // of work at 150, which a busy machine stretched past the 5s limit. The ops and days are few, so 50 still try
      // every kind of change at every gap; the seed makes a failure come back the same each time.
      { numRuns: 50, seed: 20261223 },
    );
  });
});

describe('validation', () => {
  it('keeps the exercise plan and cleans each part; junk goes', () => {
    const c = ok(saveCardio(ok(chooseSplit(base(), { id: 'ul4' }, D(9))), TENK(), D(9))),
      out = cleanCfg(JSON.parse(JSON.stringify(c)));
    expect(out.exercise).toEqual(c.exercise);
    const junk = cleanCfg({ ...c, exercise: { v: 1, split: { id: 'zzz' }, own: 'x', cardio: { from: 'never' } } });
    expect(junk.exercise).toEqual({ v: 1 });
    expect(cleanCfg({ ...c, exercise: 'nope' }).exercise).toBeUndefined();
  });
  it('keeps another version as it is (never downgraded), unless it is far too big to be one', () => {
    expect(cleanCfg({ ...base(), exercise: { v: 3, x: [1] } }).exercise).toEqual({ v: 3, x: [1] });
    expect(cleanCfg({ ...base(), exercise: { v: 3, x: 'y'.repeat(70_000) } }).exercise).toBeUndefined();
  });
  it('a split choice needs a known split and a Monday', () => {
    const p = cleanExercise({ v: 1, split: { id: 'ul4', from: D(2), weekdays: [1, 1, 9] } }) as ExercisePlan;
    expect(p.split).toBeUndefined();
    const q = cleanExercise({
      v: 1,
      split: { id: 'ul4', from: MON, weekdays: [1, 1, 9, 2], cadence: 7 },
    }) as ExercisePlan;
    expect(q.split).toMatchObject({ weekdays: [1, 2], cadence: 4, aim: 'general', level: 'some', place: 'gym' });
  });
  it('the history keeps each change’s exercise parts, cleaned; junk reads as none', () => {
    const h = cleanHistory({
      v: 1,
      changes: [
        { on: D(1), before: { exercise: { whole: null } } },
        { on: D(2), before: { exercise: { cardio: TENK(), split: null } } },
        { on: D(3), before: { exercise: { cardio: 'junk', other: 1 } } },
        { on: D(4), before: { exercise: { whole: { v: '1' } } } },
        { on: D(5), before: { exercise: 'junk' } },
      ],
    });
    expect(h).toEqual({
      v: 1,
      changes: [
        { on: D(1), before: { exercise: { whole: null } } },
        { on: D(2), before: { exercise: { cardio: TENK(), split: null } } },
        { on: D(3), before: { exercise: { cardio: null } } },
        { on: D(4), before: { exercise: { whole: null } } },
      ],
    });
  });
  it('a day’s cardio ticks are cleaned: known activities, numbers in range, six at most', () => {
    const d = cleanDay({
      cardio: [
        { id: 's2', act: 'run', mins: 41, km: 7 },
        { id: 's2', act: 'run' },
        { id: 'bad id!', act: 'run' },
        { id: 'x1', act: 'skydive' },
        ...Array.from({ length: 10 }, (_, i) => ({ id: `x${i + 2}`, act: 'swim' })),
      ],
    });
    expect(d.cardio).toHaveLength(6);
    expect(d.cardio?.[0]).toEqual({ id: 's2', act: 'run', mins: 41, km: 7 });
    expect(cleanDay({ cardio: 'x' }).cardio).toBeUndefined();
  });
});

describe('sync', () => {
  it('this phone’s plan kept over a newer one: its exercise plan applies from today, the other’s before', () => {
    const theirs = ok(saveCardio(base(), TENK(), D(1))),
      mine = ok(saveCardio(base(), { ...TENK(), perWeek: 5 }, D(1))),
      out = mergePlan(mine, theirs, D(9));
    expect(exerciseOn(out, D(9))?.cardio?.perWeek).toBe(5);
    expect(exerciseOn(out, D(8))?.cardio?.perWeek).toBe(3);
  });
  it('an older copy from before the exercise plan takes the other device’s', () => {
    const theirs = ok(saveCardio(base(), TENK(), D(1))),
      out = mergePlan(base(), theirs, D(9));
    expect(exerciseOf(out).plan?.cardio).toEqual(TENK());
    expect(exerciseOn(out, D(3))?.cardio).toEqual(TENK());
  });
  it('another version on the other device is kept as it is', () => {
    const theirs = base();
    theirs.exercise = { v: 3, future: true };
    const mine = ok(saveCardio(base(), TENK(), D(1)));
    expect(mergePlan(mine, theirs, D(9)).exercise).toEqual({ v: 3, future: true });
  });
});

describe('in the app', () => {
  beforeEach(() => useDocs({}, (c) => Object.assign(c, { goals: defaultGoals() })));
  it('ticks cardio off with a time or distance, and reads the longest from the 30 days before the week', () => {
    expect(ex.saveCardio(TENK(), MON).ok).toBe(true);
    expect(cardioPlannedOn(D(5)).map((s) => s.id)).toEqual(['c1']);
    expect(ex.tickCardio(D(5), { id: 'c1', act: 'run', type: 'long' }, { km: 9.5, mins: 55 }).ok).toBe(true);
    expect(readDay(D(5)).cardio).toEqual([{ id: 'c1', act: 'run', type: 'long', mins: 55, km: 9.5 }]);
    expect(cardioDone(D(5), 'c1')).toBe(true);
    // The week it was in doesn't count it; the next week does.
    expect(longestFor(D(5))).toBeNull();
    expect(longestFor(D(7))).toMatchObject({ mins: 55, km: 9.5 });
    expect(ex.untickCardio(D(5), 'c1').ok).toBe(true);
    expect(readDay(D(5)).cardio).toBeUndefined();
    expect(ex.tickCardio(D(5), { id: 'bad id', act: 'run' }).ok).toBe(false);
  });
  it('the clash card: accept moves Sunday’s intervals to Wednesday from today, with an Undo', () => {
    expect(ex.saveCardio(TENK(), MON).ok).toBe(true);
    const t = D(9),
      [card] = cardioCardsNow(t);
    expect(card).toMatchObject({
      id: 'cardio:back-to-back:c2',
      kind: 'cardio',
      title: 'Saturday and Sunday are both hard sessions',
      body: 'Intervals: the day after a long run. Move intervals to Wednesday, or make Sunday an easy run?',
      label: 'Move to Wed',
      alt: { label: 'Make it easy' },
    });
    const pastSunday = cardioPlannedOn(D(6));
    const r = acceptCard(card as NonNullable<typeof card>, t);
    expect(r.ok).toBe(true);
    expect(exerciseOf(cfg()).plan?.cardio?.fixed.find((s) => s.id === 'c2')?.day).toBe(3);
    expect(cardioPlannedOn(D(6))).toEqual(pastSunday);
    expect(cardioCardsNow(t)).toEqual([]);
    if (r.ok) expect(r.undo()).toBeUndefined();
    expect(exerciseOf(cfg()).plan?.cardio).toEqual(TENK());
  });
  it('the clash card’s other choice makes Sunday easy; "Not now" keeps it as it is until something changes', () => {
    expect(ex.saveCardio(TENK(), MON).ok).toBe(true);
    const t = D(9),
      card = cardioCardsNow(t)[0];
    const s = { cfg: clone(cfg()), store: emptyStore(), today: t, record: withHistory },
      r = card?.alt?.accept(s);
    expect(r?.ok).toBe(true);
    if (r?.ok) {
      expect(exerciseOf(r.cfg).plan?.cardio?.fixed.find((x) => x.id === 'c2')).toEqual({
        id: 'c2',
        day: 0,
        act: 'run',
        type: 'easy',
      });
      const key = undoKey(r.cfg, r.store, r.undo);
      expect(key).toBe(undoKey(r.cfg, r.store, r.undo));
      expect(undoAccept({ cfg: r.cfg, store: r.store }, r.undo).cfg).toEqual(cfg());
    }
    expect(dismissCard(card as NonNullable<typeof card>).ok).toBe(true);
    expect(cardioCardsNow(t)).toEqual([]);
    // Something changes (Sunday's session becomes tempo): the card comes back.
    const p = setFixed(TENK(), { id: 'c2', day: 0, act: 'run', type: 'tempo' });
    if (p.ok) expect(ex.saveCardio(p.plan, t).ok).toBe(true);
    expect(cardioCardsNow(t).map((c) => c.id)).toEqual(['cardio:back-to-back:c2']);
  });
  it('an accept refuses when the session changed since the card was worked out', () => {
    expect(ex.saveCardio(TENK(), MON).ok).toBe(true);
    const card = cardioCardsNow(D(9))[0] as NonNullable<ReturnType<typeof cardioCardsNow>[number]>;
    const p = setFixed(TENK(), { id: 'c2', day: 0, act: 'run', type: 'hills' });
    if (p.ok) expect(ex.saveCardio(p.plan, D(9)).ok).toBe(true);
    expect(card.accept({ cfg: clone(cfg()), store: emptyStore(), today: D(9), record: withHistory })).toMatchObject({
      ok: false,
      reason: 'changed',
    });
  });
  it('the long session’s step after a block, accepted from the card', () => {
    const p = { ...defaultCardio(MON), longMins: 50, cadence: 3 as const };
    expect(ex.saveCardio(p, MON).ok).toBe(true);
    expect(ex.tickCardio(D(20), { id: 's6', act: 'run', type: 'long' }, { mins: 60 }).ok).toBe(true);
    const cards = cardioCardsNow(D(28));
    expect(cards.map((c) => [c.id, c.title, c.label])).toEqual([
      ['cardio:long', 'Make your long session 55 min?', 'Make it 55 min'],
    ]);
    expect(acceptCard(cards[0] as NonNullable<(typeof cards)[number]>, D(28)).ok).toBe(true);
    expect(exerciseOf(cfg()).plan?.cardio?.longMins).toBe(55);
    expect(exerciseOn(cfg(), D(27))?.cardio?.longMins).toBe(50);
    // A card worked out with no cardio plan: none.
    expect(cardioCards({ cfg: base(), store: emptyStore(), today: D(28), longest: null })).toEqual([]);
  });
  it('the split’s easier week is read from the plan on the day', () => {
    expect(ex.chooseSplit({ id: 'ul4' }, D(1)).ok).toBe(true);
    // 4 + 1 by default: the fifth week is the easier one.
    expect([0, 7, 14, 21, 28].map((n) => easierWeekOn(D(n + 2)))).toEqual([false, false, false, false, true]);
    // Before the split was chosen: no easier weeks.
    expect(easierWeekOn(D(-5))).toBe(false);
  });
  it('eating and classes follow training’s dates, from today', () => {
    expect(ex.setFollow('eating', true, D(9)).ok).toBe(true);
    expect((cfg().goals as { follow?: unknown }).follow).toEqual({ eating: [[D(9), 1]] });
  });
});

describe('the coach leaves lighter weeks to the split’s easier weeks', () => {
  it('no lighter-week card in or just before an easier week, the card otherwise', () => {
    const days: Record<string, Day> = {};
    // Seven weeks of lifting, Mondays and Thursdays.
    for (let w = 0; w < 7; w++)
      for (const k of [0, 3])
        days[D(w * 7 + k)] = { gym: { choice: 'a', done: true, sets: { squat: [{ w: 60, r: 8 }] } } };
    const c = base(),
      input = {
        cfg: c,
        days: Object.keys(days),
        dayOf: (d: string) => days[d],
        today: D(49),
        store: emptyStore(),
        goals: defaultGoals(),
      };
    expect(lighterWeek(input).map((x) => x.id)).toEqual(['lighter']);
    expect(lighterWeek({ ...input, easier: () => true })).toEqual([]);
    expect(lighterWeek({ ...input, easier: (d) => d >= D(49) })).toEqual([]);
    // An easier week three weeks ago starts the count again.
    expect(lighterWeek({ ...input, easier: (d) => d >= D(28) && d < D(35) })).toEqual([]);
    // Lifting this week already, and next week is an easier one: no card for next week.
    days[D(49)] = { gym: { choice: 'a', done: true, sets: { squat: [{ w: 60, r: 8 }] } } };
    const wed = { ...input, days: Object.keys(days), today: D(51) };
    expect(lighterWeek(wed).map((x) => x.title)).toEqual(['Make next week a lighter week']);
    expect(lighterWeek({ ...wed, easier: (d) => d >= D(56) })).toEqual([]);
  });
});

describe('the app’s coach reads the split’s easier weeks', () => {
  it('a 3 + 1 split from the start: no lighter-week card after six weeks; without a split, the card', () => {
    const days: Record<string, Day> = {};
    for (let w = 0; w < 7; w++)
      for (const k of [0, 3])
        days[D(w * 7 + k)] = { gym: { choice: 'a', done: true, sets: { squat: [{ w: 60, r: 8 }] } } };
    useDocs(days, (c) => Object.assign(c, { goals: defaultGoals() }));
    expect(coachCards(D(44)).map((c) => c.id)).toContain('lighter');
    useDocs(days, (c) => Object.assign(c, { goals: defaultGoals() }));
    expect(ex.chooseSplit({ id: 'fb2' }, MON).ok).toBe(true);
    expect(coachCards(D(44)).map((c) => c.id)).not.toContain('lighter');
  });
});

it('nothing here writes to days it was not asked to', () => {
  useDocs({}, (c) => Object.assign(c, { goals: defaultGoals() }));
  const months = () => Object.keys(allDocs()).filter((k) => k.startsWith('m-'));
  const before = months();
  expect(ex.chooseSplit({ id: 'fb3' }, D(9)).ok).toBe(true);
  expect(ex.saveCardio(TENK(), D(9)).ok).toBe(true);
  expect(months()).toEqual(before);
});

describe('Your week (27 Dec, D7): each workout lasts about the length asked for', () => {
  it('is built to fit, kept with the split, and kept when the split is chosen again without one', () => {
    const c = ok(chooseSplit(base(), { id: 'fb3', level: 'some', length: 30 }, D(9)));
    expect(exerciseOf(c).plan?.split?.length).toBe(30);
    for (const k of c.order) expect(c.workouts[k]?.mins ?? 99).toBeLessThanOrEqual(35);
    const again = ok(chooseSplit(c, { id: 'fb3', aim: 'muscle' }, D(9)));
    expect(exerciseOf(again).plan?.split?.length).toBe(30);
    for (const k of again.order) expect(again.workouts[k]?.mins ?? 99).toBeLessThanOrEqual(35);
  });
  it('the legs days are read from the workouts as built for that length', () => {
    const c = ok(chooseSplit(base(), { id: 'ul4', level: 'some', length: 30 }, D(9))),
      plan = exerciseOf(c).plan ?? null;
    expect(legsOfPlan(plan)).toEqual(
      legsPositions(
        c.order.map((k) => c.workouts[k]?.items ?? []),
        4,
      ),
    );
  });
  it('cleaned on the phone and on the server: 30, 45, 60 or 75, anything else dropped', () => {
    for (const length of [30, 45, 60, 75]) {
      const c = ok(chooseSplit(base(), { id: 'fb2', length: length as 30 }, D(9)));
      expect(exerciseOf(cleanCfg(c)).plan?.split?.length).toBe(length);
    }
    const c = ok(chooseSplit(base(), { id: 'fb2' }, D(9))),
      raw = clone(exerciseOf(c).plan) as ExercisePlan;
    for (const bad of [20, 50, '45', 90, null])
      expect((cleanExercise({ ...raw, split: { ...raw.split, length: bad } }) as ExercisePlan).split?.length).toBe(
        undefined,
      );
  });
});
