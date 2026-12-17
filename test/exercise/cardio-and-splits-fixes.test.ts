// L4 review round 1 (notes/reviews/L4-logic-r1.md): a cardio change mid-week keeps the week valid and the days before it
// as they were; junk versions never count as newer; "Your own" weekdays match its days; history compaction never
// rewrites what past days read; Pick a programme and the coach's days card clear the split; and the nits.
import fc from 'fast-check';
import { beforeEach, describe, expect, it } from 'vitest';
import { applyProgramme } from '../../src/app/lib/changes/plan.ts';
import { judgeFor } from '../../src/app/lib/changes/dated.ts';
import * as ex from '../../src/app/lib/changes/exercise.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { cardioCardsNow, cardioWeekOf } from '../../src/app/lib/exercise.ts';
import { type CardioPlan, defaultCardio, loadsLegs, hardBudget, weekPlan } from '../../src/shared/model/cardio.ts';
import { cardioCards } from '../../src/shared/model/cardiocards.ts';
import { daysChanged, emptyStore, lighterWeek, undoAccept } from '../../src/shared/model/coach.ts';
import { addD, diffD } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { cleanExercise } from '../../src/shared/model/exercise.ts';
import {
  cardioOn,
  cardioWeek,
  chooseSplit,
  clearSplit,
  easierOn,
  exerciseJudge,
  exerciseOf,
  exerciseOn,
  legsDays,
  saveCardio,
  saveOwn,
} from '../../src/shared/model/exerciseplan.ts';
import { defaultGoals } from '../../src/shared/model/goals.ts';
import {
  compactHistory,
  historyBytes,
  type Judge,
  LEDGER_DAY,
  LEDGER_TARGETS,
  LEDGER_WEEK,
  ledgerExercise,
  withHistory,
} from '../../src/shared/model/history.ts';
import { mergePlan } from '../../src/shared/model/merge.ts';
import { addDay, addExercise, fromSplit, type OwnSplit, setNumbers } from '../../src/shared/model/ownsplit.ts';
import { buildSplit, splitSets } from '../../src/shared/model/splits.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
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
const week = (c: Cfg, from: number) => Array.from({ length: 7 }, (_, i) => cardioOn(c, D(from + i), null)).flat();

describe('#1 a cardio change mid-week', () => {
  it('the days before the change count as fixed for the week: no two hard days in a row, the hard budget kept', () => {
    const a = ok(saveCardio(base(), { ...defaultCardio(MON), perWeek: 3 }, MON));
    expect(week(a, 0).map((s) => [s.day, s.type])).toEqual([
      [2, 'intervals'],
      [4, 'easy'],
      [6, 'long'],
    ]);
    // On Wednesday: an easy swim fixed on Tuesday, and four sessions a week.
    const b = ok(
      saveCardio(
        a,
        {
          ...defaultCardio(MON),
          perWeek: 4,
          acts: ['run', 'swim'],
          fixed: [{ id: 'c1', day: 2, act: 'swim', type: 'easy' }],
        },
        D(2),
      ),
    );
    const w = week(b, 0);
    // Tuesday is as it was (the past never changes).
    expect(cardioOn(b, D(1), null)).toEqual(cardioOn(a, D(1), null));
    expect(w.filter((s) => s.hard)).toHaveLength(1);
    for (const s of w)
      if (s.key)
        for (const o of w) if (o !== s && o.key) expect(Math.abs(((o.day + 6) % 7) - ((s.day + 6) % 7))).not.toBe(1);
    // Next week is plan B's own week.
    expect(week(b, 7).find((s) => s.day === 2)).toMatchObject({ act: 'swim', fixed: true });
  });
  it('the new plan’s suggestions go only on the days still to come in the week', () => {
    const a = ok(saveCardio(base(), { ...defaultCardio(MON), perWeek: 1 }, MON)),
      b = ok(saveCardio(a, { ...defaultCardio(MON), perWeek: 4 }, D(4))),
      w = cardioWeek(b, D(4), null);
    expect(w?.sessions.map((s) => s.date)).toEqual([D(3), D(4), D(5), D(6)]);
    expect(w?.changed).toBe(D(4));
  });
  it('a fixed session of the new plan next to one already done this week is flagged for this week only', () => {
    const a = ok(saveCardio(base(), { ...defaultCardio(MON), perWeek: 3 }, MON));
    const b = ok(
      saveCardio(
        a,
        { ...defaultCardio(MON), perWeek: 3, fixed: [{ id: 'c1', day: 3, act: 'run', type: 'tempo' }] },
        D(2),
      ),
    );
    const w = cardioWeek(b, D(3), null);
    expect(w?.across).toMatchObject([{ kind: 'back-to-back', id: 'c1', day: 3, other: 2 }]);
    const cards = cardioCards({ cfg: b, store: emptyStore(), today: D(2), longest: null });
    expect(cards.find((c) => c.id === `cardio:week:${D(2)}:c1`)).toMatchObject({
      note: true,
      title: 'Tuesday and Wednesday are both hard sessions this week',
    });
    // Next week there's nothing across a change.
    expect(cardioWeek(b, D(10), null)?.across).toEqual([]);
    expect(cardioCards({ cfg: b, store: emptyStore(), today: D(9), longest: null }).map((c) => c.id)).not.toContain(
      `cardio:week:${D(2)}:c1`,
    );
  });
  it('any changes on any days: past days never change, and nothing suggested breaks a rule in the week shown (property)', () => {
    const planArb: fc.Arbitrary<Partial<CardioPlan>> = fc.record({
      perWeek: fc.integer({ min: 1, max: 7 }),
      acts: fc.constantFrom(
        ['run'] as CardioPlan['acts'],
        ['run', 'swim'] as CardioPlan['acts'],
        ['cycle'] as CardioPlan['acts'],
      ),
      fixed: fc.constantFrom(
        [] as CardioPlan['fixed'],
        [{ id: 'c1', day: 6, act: 'run' as const, type: 'long' as const }],
        [{ id: 'c1', day: 3, act: 'run' as const, type: 'tempo' as const }],
        [
          { id: 'c1', day: 2, act: 'swim' as const, type: 'easy' as const },
          { id: 'c2', day: 0, act: 'run' as const, type: 'intervals' as const },
        ],
      ),
    });
    fc.assert(
      fc.property(
        fc.array(fc.tuple(planArb, fc.integer({ min: 0, max: 3 }), fc.boolean()), { minLength: 1, maxLength: 6 }),
        fc.boolean(),
        (ops, split) => {
          let c = split ? ok(chooseSplit(base(), { id: 'ul4' }, MON)) : base(),
            day = 0;
          const seen: Record<string, string> = {};
          for (const [p, gap, stop] of ops) {
            day += gap;
            for (let i = 0; i < day; i++) seen[D(i)] ??= JSON.stringify(cardioOn(c, D(i), null));
            const r = saveCardio(c, stop ? null : { ...defaultCardio(D(day)), ...p }, D(day));
            if (r.ok) c = r.cfg;
            for (const [d, v] of Object.entries(seen)) expect(JSON.stringify(cardioOn(c, d, null)), d).toBe(v);
          }
          // Every week shown: suggestions next to nothing hard, within the budget of the latest plan in it.
          for (let m = 0; m <= day + 7; m += 7) {
            const w = cardioWeek(c, D(m), null);
            if (!w) continue;
            const legs = new Set(legsDays(exerciseOn(c, D(m + 6))).map((l) => l.day));
            for (const s of w.sessions) {
              if (s.fixed || !s.key) continue;
              for (const o of w.sessions) {
                if (o === s || !o.key || Math.abs(diffD(o.date, s.date)) !== 1) continue;
                // Next to a key session: only a fixed one of a plan that started later in the week, and then it is
                // flagged for this week.
                expect(o.fixed && o.date > s.date, `${s.date} next to ${o.date}`).toBe(true);
                expect(w.across.map((x) => x.id)).toContain(o.id);
              }
              if (loadsLegs(s) && legs.size && exerciseOn(c, s.date)?.cardio?.noHardBeforeLegs)
                expect(legs.has((s.day + 1) % 7)).toBe(false);
            }
            // The latest plan in the week adds hard sessions only up to its budget, counting everything else.
            const last = exerciseOn(c, D(m + 6))?.cardio;
            if (last) {
              const from = w.changed ?? w.monday,
                mine = w.sessions.filter((s) => !s.fixed && s.hard && s.date >= from).length,
                others = w.sessions.filter((s) => s.hard).length - mine;
              expect(mine).toBeLessThanOrEqual(Math.max(0, hardBudget(last.perWeek) - others));
            }
            expect(new Set(w.sessions.map((s) => s.day)).size).toBe(w.sessions.length);
          }
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe('#2 junk versions', () => {
  it('only a number above 1 is a newer version; anything else is junk', () => {
    for (const v of [0, -1, '1', null, 1.5, '2', true]) expect(cleanExercise({ v, x: 1 }), String(v)).toBeUndefined();
    expect(cleanExercise({ v: 3, x: 1 })).toEqual({ v: 3, x: 1 });
  });
  it('junk from the other device never overwrites a valid plan', () => {
    const mine = ok(saveCardio(base(), defaultCardio(MON), MON)),
      theirs = base();
    theirs.exercise = { v: '1', junk: true };
    expect(mergePlan(mine, theirs, D(9)).exercise).toEqual(mine.exercise);
  });
});

describe('#3 "Your own" weekdays', () => {
  it('as many weekdays as days: Full body 2 with two days added trains four days, like Upper/lower 4', () => {
    let own = fromSplit('fb2');
    for (const n of ['C', 'D']) {
      const r = addDay(own, n);
      if (!r.ok) throw new Error(r.problem);
      own = r.own;
      const e = addExercise(own, own.days.at(-1)?.key as string, 'squat');
      if (!e.ok) throw new Error(e.problem);
      own = e.own;
    }
    const c = ok(chooseSplit(base(), { id: 'own', own }, MON));
    expect(c.settings.lifts).toBe(4);
    expect(exerciseOf(c).plan?.split?.weekdays).toEqual([1, 2, 4, 5]);
    expect(legsDays(exerciseOf(c).plan).map((l) => l.day)).toEqual([1, 2, 4, 5]);
  });
  it('refuses weekdays that don’t match the days a week', () => {
    expect(chooseSplit(base(), { id: 'ul4', weekdays: [1, 3] }, MON)).toMatchObject({ ok: false });
    expect(chooseSplit(base(), { id: 'ul4', weekdays: [1, 2, 3, 3] }, MON)).toMatchObject({ ok: false });
    expect(ok(chooseSplit(base(), { id: 'ul4', weekdays: [0, 2, 3, 6] }, MON)).settings.lifts).toBe(4);
  });
  it('saving "Your own" with a day fewer takes weekdays for the new number of days', () => {
    const own = fromSplit('ul4');
    const c = ok(chooseSplit(base(), { id: 'own', own }, MON));
    const three: OwnSplit = { ...own, days: own.days.slice(0, 3) };
    expect(exerciseOf(ok(saveOwn(c, three, D(2)))).plan?.split?.weekdays).toEqual([1, 3, 5]);
  });
});

describe('#4 compaction never rewrites what past days read', () => {
  const zero: Judge = {
    day: () =>
      [0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, ...Array.from({ length: LEDGER_TARGETS }, () => 0)].slice(
        0,
        LEDGER_DAY + LEDGER_TARGETS,
      ),
    week: () => Array.from({ length: LEDGER_WEEK }, () => 0),
  };
  it('changes store only the part that changed, compactly', () => {
    let c = ok(chooseSplit(base(), { id: 'own', own: fromSplit('ppl6') }, MON));
    c = ok(saveCardio(c, defaultCardio(MON), D(1)));
    const before = historyBytes(c);
    // A cardio change records only the cardio plan.
    c = ok(saveCardio(c, { ...defaultCardio(MON), perWeek: 5 }, D(2)));
    expect(historyBytes(c) - before).toBeLessThan(600);
    // 60 edits to "Your own" on 60 days stay well inside the history's budget.
    let own = exerciseOf(c).plan?.own as OwnSplit;
    for (let i = 0; i < 60; i++) {
      const r = setNumbers(own, 'own1', 0, { sets: 2 + (i % 3) });
      if (r.ok) own = r.own;
      c = ok(saveOwn(c, own, D(3 + i)));
    }
    expect(historyBytes(c)).toBeLessThan(60_000);
  });
  it('60+ edits, then compaction: every past day keeps its cardio sessions, easier week and split', () => {
    let c = base();
    const ids = ['fb2', 'fb3', 'ul4', 'ppl3', 'ulppl5', 'ppl6'] as const;
    for (let i = 0; i < 66; i++) {
      const t = D(i * 2);
      if (i % 3 === 0)
        c = ok(
          chooseSplit(c, { id: ids[i % ids.length] as (typeof ids)[number], cadence: (3 + (i % 3)) as 3 | 4 | 5 }, t),
        );
      else if (i % 3 === 1) c = ok(saveCardio(c, { ...defaultCardio(t), perWeek: 1 + (i % 7), longMins: 40 + i }, t));
      else
        c = ok(
          saveCardio(
            c,
            {
              ...defaultCardio(t),
              perWeek: 2 + (i % 5),
              fixed: [{ id: 'c1', day: i % 7, act: 'run', type: 'intervals' }],
            },
            t,
          ),
        );
    }
    const today = D(140),
      read = (x: Cfg) =>
        Array.from({ length: 140 }, (_, i) => [
          cardioOn(x, D(i), null),
          easierOn(x, D(i)),
          exerciseOn(x, D(i))?.split ?? null,
        ]);
    const before = read(c);
    const judge: Judge = { ...zero, exercise: exerciseJudge(c, () => null) };
    const out = compactHistory(c, judge, { from: MON, today, target: 2_000 });
    expect(historyBytes(out)).toBeLessThan(historyBytes(c));
    expect(ledgerExercise(out, D(10))).not.toBeNull();
    expect(read(out)).toEqual(before);
    // And it survives storing.
    expect(read(cleanCfg(JSON.parse(JSON.stringify(out))))).toEqual(before);
  });
  it('the app compacts with a judge that freezes the exercise plan too', () => {
    useDocs({}, (c) => Object.assign(c, { goals: defaultGoals() }));
    expect(typeof judgeFor(D(9)).exercise).toBe('function');
  });
});

describe('#5 Pick a programme and the coach’s days card clear the split, from today', () => {
  beforeEach(() => useDocs({}, (c) => Object.assign(c, { goals: defaultGoals() })));
  it('clearSplit: from today no split (no easier weeks, no legs days); before, as it was', () => {
    const c = ok(saveCardio(ok(chooseSplit(base(), { id: 'ul4' }, MON)), defaultCardio(MON), MON)),
      out = ok(clearSplit(c, D(9)));
    expect(exerciseOf(out).plan?.split).toBeUndefined();
    expect(exerciseOf(out).plan?.cardio).toEqual(exerciseOf(c).plan?.cardio);
    expect(exerciseOn(out, D(8))?.split?.id).toBe('ul4');
    expect(easierOn(out, D(21))).toBe(false);
  });
  it('Pick a programme', () => {
    const r = chooseSplit(cfg(), { id: 'ul4' }, MON);
    if (r.ok) Object.assign(cfg(), r.cfg);
    expect(applyProgramme({ id: 'fb3', lifts: 3 }, 45, 'gym').ok).toBe(true);
    expect(exerciseOf(cfg()).plan?.split).toBeUndefined();
  });
  it('the coach’s days card, with an Undo that brings the split back', () => {
    let c = ok(chooseSplit(base(), { id: 'ul4' }, MON));
    c.settings.prog = 'fb3';
    c.settings.lifts = 4;
    c = cleanCfg(JSON.parse(JSON.stringify(c)));
    const [card] = daysChanged({ cfg: c, days: [], dayOf: () => undefined, today: D(9), store: emptyStore() });
    expect(card?.kind).toBe('days');
    const r = card?.accept({ cfg: structuredClone(c), store: emptyStore(), today: D(9), record: withHistory });
    if (!r?.ok) throw new Error('refused');
    expect(exerciseOf(r.cfg).plan?.split).toBeUndefined();
    expect(exerciseOn(r.cfg, D(8))?.split?.id).toBe('ul4');
    expect(exerciseOf(undoAccept({ cfg: r.cfg, store: r.store }, r.undo).cfg).plan?.split?.id).toBe('ul4');
  });
});

describe('nits', () => {
  it('#8 a stall card for next week waits when the split’s easier week comes within two weeks', () => {
    const c = base();
    c.workouts = buildSplit('fb2')?.workouts ?? {};
    c.order = ['fba', 'fbb'];
    const days: Record<string, Day> = {};
    const set = [
      { w: 60, r: 8 },
      { w: 60, r: 8 },
      { w: 60, r: 8 },
    ];
    for (const n of [0, 3, 7, 10, 14, 17])
      days[D(n)] = { gym: { choice: 'fba', done: true, sets: { squat: set, bench: set } } };
    const input = {
      cfg: c,
      days: Object.keys(days),
      dayOf: (d: string) => days[d],
      today: D(23),
      store: emptyStore(),
      goals: defaultGoals(),
    };
    expect(lighterWeek(input).map((x) => x.id)).toEqual(['lighter']);
    expect(lighterWeek({ ...input, easier: (d) => d >= D(56) && d < D(63) })).toHaveLength(1);
    expect(lighterWeek({ ...input, easier: (d) => d >= D(28) && d < D(35) })).toEqual([]);
  });
  it('#9 the cardio plan follows the gym split’s calendar: one set of easier weeks', () => {
    let c = ok(chooseSplit(base(), { id: 'ul4', cadence: 4 }, MON));
    c = ok(saveCardio(c, { ...defaultCardio(D(10)), cadence: 5 }, D(10)));
    const easierCardio = [0, 1, 2, 3, 4, 5].map((w) => cardioWeek(c, D(w * 7 + 14), null)?.easier);
    const easierGym = [0, 1, 2, 3, 4, 5].map((w) => easierOn(c, D(w * 7 + 14)));
    expect(easierCardio).toEqual(easierGym);
    expect(easierGym).toEqual([false, false, true, false, false, false]);
  });
  it('#10 an easier week shortens fixed sessions, behind one flag', async () => {
    const m = await import('../../src/shared/model/cardio.ts');
    expect(m.EASIER_SHORTENS_FIXED).toBe(true);
    const p = {
      ...defaultCardio(MON),
      fixed: [{ id: 'c1', day: 6, act: 'run' as const, type: 'long' as const, km: 10 }],
    };
    expect(weekPlan({ plan: p, date: D(21) }).sessions.find((s) => s.id === 'c1')?.km).toBe(7.5);
  });
  it('#12 PPL 3 legs has a calf raise; five sessions: Monday recovery, Wednesday easy (research §2.4)', () => {
    expect(buildSplit('ppl3')?.workouts.legs?.items.map((e) => e.id)).toContain('calf');
    expect(splitSets('ppl3').calves).toBeGreaterThan(0);
    const w = weekPlan({ plan: { ...defaultCardio(MON), perWeek: 5 }, date: MON });
    expect(w.sessions.map((s) => `${s.day}:${s.type}`)).toEqual([
      '1:recovery',
      '2:intervals',
      '3:easy',
      '4:tempo',
      '6:long',
    ]);
  });
  it('#13 a split choice’s start must be a real date', () => {
    expect(cleanExercise({ v: 1, split: { id: 'ul4', from: '2027-02-29' } })).toEqual({ v: 1 });
  });
  it('#11 the long-session card reads the same longest session as the week’s cap (before its Monday)', () => {
    useDocs({}, (c) => Object.assign(c, { goals: defaultGoals() }));
    expect(ex.saveCardio({ ...defaultCardio(MON), longMins: 50 }, MON).ok).toBe(true);
    expect(ex.tickCardio(D(23), { id: 's6', act: 'run', type: 'long' }, { mins: 46 }).ok).toBe(true);
    // Logged on the Monday the card shows: the week's cap doesn't count it, so neither does the card.
    expect(ex.tickCardio(D(28), { id: 'x1', act: 'run' }, { mins: 60 }).ok).toBe(true);
    expect(cardioCardsNow(D(29)).map((c) => c.id)).not.toContain('cardio:long');
    expect(cardioWeekOf(D(29))?.sessions.find((s) => s.type === 'long')?.mins).toBe(50);
  });
});
