// Cardio with several activities (batch G; Tom's review, 28 Dec, item 7; the approved mockup's frame (b)): each of
// run, ride, swim and row picked has its own sessions a week, and the week holds that many of each, under every rule
// the week already keeps: the weekly hard budget, the R10 run rules (a new runner's runs never on days next to each
// other, some running never three days in a row), one longer session, set sessions on their days, the days you can
// train, and the legs rules. The longer session goes to a run when Run is picked (the running reference's rule, race
// plans 6a), else to the activity with the most sessions (ties: Cycle, Swim, Row). Made-up data only.
import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  type CardioPlan,
  type CardioSession,
  cleanCardio,
  cleanPer,
  defaultCardio,
  hardBudget,
  isHard,
  isKey,
  loadsLegs,
  longActOf,
  type Per,
  perOf,
  perTotal,
  type Sport,
  weekPlan,
} from '../../src/shared/model/cardio.ts';
import { cfg, putPlan } from '../../src/app/lib/docs.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { cardioWeek, exerciseOn, saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { MON, useDocs } from '../fixtures.ts';

const plan = (o: Partial<CardioPlan>): CardioPlan => ({ ...defaultCardio(MON), ...o });
const week = (p: CardioPlan, legs: number[] = []) =>
  weekPlan({ plan: p, date: MON, legs: legs.map((day) => ({ day })) });
const count = (p: CardioPlan, a: Sport, legs: number[] = []) =>
  week(p, legs).sessions.filter((s) => s.act === a).length;

describe('each activity’s count, kept and checked', () => {
  it('kept for two or more activities picked, each 1 to 7, 7 at most in all', () => {
    expect(cleanPer({ cycle: 2, swim: 1, row: 1 }, ['cycle', 'swim', 'row'])).toEqual({ cycle: 2, swim: 1, row: 1 });
    // An activity not picked, a count out of range or not whole: left out.
    expect(cleanPer({ cycle: 2, swim: 1, run: 3 }, ['cycle', 'swim'])).toEqual({ cycle: 2, swim: 1 });
    expect(cleanPer({ cycle: 2, swim: 0, row: 1.5 }, ['cycle', 'swim', 'row'])).toBeUndefined();
    expect(cleanPer({ cycle: 2, swim: 8 }, ['cycle', 'swim'])).toBeUndefined();
    // One activity: one count for all says it.
    expect(cleanPer({ cycle: 3 }, ['cycle'])).toBeUndefined();
    // More than 7 in all: none.
    expect(cleanPer({ cycle: 4, swim: 4 }, ['cycle', 'swim'])).toBeUndefined();
    for (const junk of [null, 3, 'x', [1, 2], { cycle: '2', swim: 1 }])
      expect(cleanPer(junk, ['cycle', 'swim'])).toBeUndefined();
  });
  it('a stored plan keeps the counts and its total is theirs with the set sessions', () => {
    const c = cleanCardio({
      ...plan({ acts: ['cycle', 'swim'], perWeek: 2 }),
      per: { cycle: 2, swim: 1 },
      fixed: [{ id: 'c1', day: 6, act: 'class', type: 'easy', cls: 'spin' }],
    });
    expect(c?.per).toEqual({ cycle: 2, swim: 1 });
    expect(c?.perWeek).toBe(4);
  });
  it('your own week and a goal plan keep no counts', () => {
    expect(
      cleanCardio({ ...plan({ acts: ['cycle', 'swim'], own: true }), per: { cycle: 2, swim: 1 } })?.per,
    ).toBeUndefined();
  });
  it('a count is dated: it applies from the day it is saved, and the days before keep the plan they had', () => {
    useDocs();
    const later = addD(MON, 14);
    putPlan(ok(saveCardio(cfg(), plan({ acts: ['cycle', 'swim'], perWeek: 3 }), MON)));
    putPlan(
      ok(saveCardio(cfg(), { ...plan({ acts: ['cycle', 'swim'], perWeek: 3 }), per: { cycle: 2, swim: 2 } }, later)),
    );
    // Before: one count for all, as saved (re-review, N1: no counts made up on load).
    expect(exerciseOn(cfg(), addD(MON, 3))?.cardio?.per).toBeUndefined();
    expect(exerciseOn(cfg(), addD(MON, 3))?.cardio?.perWeek).toBe(3);
    expect(exerciseOn(cfg(), later)?.cardio?.per).toEqual({ cycle: 2, swim: 2 });
    expect(exerciseOn(cfg(), later)?.cardio?.perWeek).toBe(4);
  });
});
function ok<T>(r: { ok: true; cfg: T } | { ok: false; problem: string }): T {
  if (!r.ok) throw new Error(r.problem);
  return r.cfg;
}

describe('which activity takes the longer session', () => {
  it('a run whenever Run is picked (the running reference), whatever the counts', () => {
    expect(longActOf({ acts: ['cycle', 'run'], per: { cycle: 3, run: 1 } })).toBe('run');
  });
  it('else the activity with the most sessions; of two with as many, Cycle, then Swim, then Row', () => {
    expect(longActOf({ acts: ['swim', 'cycle', 'row'], per: { swim: 2, cycle: 1, row: 1 } })).toBe('swim');
    expect(longActOf({ acts: ['row', 'swim'], per: { row: 2, swim: 2 } })).toBe('swim');
    expect(longActOf({ acts: ['row', 'cycle'], per: { row: 1, cycle: 1 } })).toBe('cycle');
    // No counts: the first picked, as before.
    expect(longActOf({ acts: ['row', 'cycle'] })).toBe('row');
  });
  it('the week’s long session is that activity’s', () => {
    const w = week(plan({ acts: ['cycle', 'swim', 'row'], per: { cycle: 1, swim: 2, row: 1 }, perWeek: 4 }));
    expect(w.sessions.find((s) => s.type === 'long')?.act).toBe('swim');
  });
});

describe('the week holds each activity’s sessions', () => {
  it('Cycle 2, Swim 1, Row 1 (the mockup): two rides, a swim and a row, the long one a ride', () => {
    const p = plan({ acts: ['cycle', 'swim', 'row'], per: { cycle: 2, swim: 1, row: 1 }, perWeek: 4 }),
      w = week(p);
    expect(w.sessions.map((s) => s.act).sort()).toEqual(['cycle', 'cycle', 'row', 'swim']);
    expect(w.sessions.find((s) => s.type === 'long')?.act).toBe('cycle');
    expect(w.hard).toBe(hardBudget(4));
  });
  it('without counts, the activities take the easy sessions in turn, as before', () => {
    const w = week(plan({ acts: ['cycle', 'swim', 'row'], perWeek: 4 }));
    expect(w.sessions).toHaveLength(4);
  });
  it('Run 2 and Cycle 2: the long session a run, the hard one a ride (race plans 6a, E1)', () => {
    const w = week(plan({ acts: ['run', 'cycle'], per: { run: 2, cycle: 2 }, perWeek: 4 }));
    expect(w.sessions.filter((s) => s.act === 'run')).toHaveLength(2);
    expect(w.sessions.filter((s) => s.act === 'cycle')).toHaveLength(2);
    expect(w.sessions.find((s) => s.type === 'long')?.act).toBe('run');
    expect(w.sessions.filter((s) => s.hard).map((s) => s.act)).toEqual(['cycle']);
    expect(w.hardTo).toBe('cycle');
  });
  it('a new runner’s runs keep a day between them: a ride takes the day a run can’t, and the run its own', () => {
    const p = plan({
        acts: ['run', 'cycle'],
        per: { run: 2, cycle: 2 },
        perWeek: 4,
        runLevel: 'new',
        runFrom: MON,
        days: [1, 2, 3, 4],
      }),
      w = week(p),
      runs = w.sessions.filter((s) => s.act === 'run').map((s) => s.day);
    expect(runs).toHaveLength(2);
    for (const d of runs) expect(runs).not.toContain((d + 1) % 7);
    expect(w.sessions.filter((s) => s.act === 'cycle')).toHaveLength(2);
  });
  it('a set session counts on top: the counts are each activity’s suggested sessions', () => {
    const p = plan({
        acts: ['cycle', 'swim'],
        per: { cycle: 2, swim: 1 },
        perWeek: 4,
        fixed: [{ id: 'c1', day: 3, act: 'class', type: 'easy', cls: 'yoga' }],
      }),
      w = week(p);
    expect(w.sessions.filter((s) => s.act === 'cycle')).toHaveLength(2);
    expect(w.sessions.filter((s) => s.act === 'swim')).toHaveLength(1);
    expect(w.sessions.find((s) => s.act === 'class')?.day).toBe(3);
  });
  it('fewer days than sessions: never two in a day, and every activity picked still gets one where it can', () => {
    const p = plan({ acts: ['cycle', 'swim', 'row'], per: { cycle: 3, swim: 1, row: 1 }, perWeek: 5, days: [2, 4, 6] }),
      w = week(p);
    expect(w.sessions).toHaveLength(3);
    expect(new Set(w.sessions.map((s) => s.day)).size).toBe(3);
    expect(count(p, 'cycle')).toBeLessThanOrEqual(3);
  });
});

/* ---------- property-style: any picks, counts, days, legs days, set sessions and run levels ---------- */
const SPORTS: Sport[] = ['run', 'cycle', 'swim', 'row'];
const arbPlan = fc
  .record({
    acts: fc.subarray(SPORTS, { minLength: 2 }),
    counts: fc.array(fc.integer({ min: 1, max: 3 }), { minLength: 4, maxLength: 4 }),
    days: fc.subarray([0, 1, 2, 3, 4, 5, 6], { minLength: 1 }),
    legs: fc.subarray([0, 1, 2, 3, 4, 5, 6], { maxLength: 3 }),
    longDay: fc.option(fc.constantFrom(0, 6, 5), { nil: undefined }),
    noLong: fc.boolean(),
    level: fc.option(fc.constantFrom('new' as const, 'some' as const, 'lots' as const), { nil: undefined }),
    set: fc.option(
      fc.record({
        day: fc.integer({ min: 0, max: 6 }),
        act: fc.constantFrom<CardioSession['act']>('class', 'cycle', 'run'),
        type: fc.constantFrom<CardioSession['type']>('easy', 'long', 'tempo'),
      }),
      { nil: undefined },
    ),
    week: fc.integer({ min: 0, max: 9 }),
  })
  .map((x) => {
    const per: Per = {};
    x.acts.forEach((a, i) => {
      per[a] = x.counts[i] ?? 1;
    });
    // Seven at most in all, as kept (the biggest count comes down first).
    while (perTotal(per) > 7) {
      const a = [...SPORTS].sort((m, n) => (per[n] ?? 0) - (per[m] ?? 0))[0];
      if (!a || (per[a] ?? 0) <= 1) break;
      per[a] = (per[a] ?? 1) - 1;
    }
    const fixed: CardioSession[] = x.set
      ? [
          {
            id: 'c1',
            day: x.set.day,
            act: x.set.act,
            type: x.set.act === 'class' ? 'easy' : x.set.type,
            ...(x.set.act === 'class' ? { cls: 'spin' as const } : {}),
          },
        ]
      : [];
    const p: CardioPlan = plan({
      acts: x.acts,
      per,
      perWeek: Math.min(7, perTotal(per) + fixed.length),
      fixed,
      days: x.days,
      ...(x.noLong ? { noLong: true as const } : x.longDay != null ? { longDay: x.longDay } : {}),
      ...(x.level && x.acts.includes('run') ? { runLevel: x.level, runFrom: MON } : {}),
    });
    return { p, legs: x.legs, date: addD(MON, 7 * x.week) };
  });

describe('the week builder with several activities, for any plan (property-style)', () => {
  const runs = 400;
  const built = (x: { p: CardioPlan; legs: number[]; date: string }) =>
    weekPlan({ plan: x.p, date: x.date, legs: x.legs.map((day) => ({ day })) });
  it('never two sessions on a day, and suggestions only on the days you can train', () => {
    fc.assert(
      fc.property(arbPlan, (x) => {
        const w = built(x),
          days = w.sessions.map((s) => s.day);
        expect(new Set(days).size).toBe(days.length);
        for (const s of w.sessions.filter((y) => !y.fixed)) expect(x.p.days).toContain(s.day);
      }),
      { numRuns: runs },
    );
  });
  it('no activity gets more than its count, and nothing is added past the counts and the set sessions', () => {
    fc.assert(
      fc.property(arbPlan, (x) => {
        const w = built(x),
          mine = w.sessions.filter((s) => !s.fixed);
        for (const a of SPORTS) expect(mine.filter((s) => s.act === a).length).toBeLessThanOrEqual(x.p.per?.[a] ?? 0);
        expect(mine.length).toBeLessThanOrEqual(perTotal(x.p.per ?? {}));
      }),
      { numRuns: runs },
    );
  });
  it('with room (every day on, nothing set, no legs days, no run rule), each activity gets exactly its count', () => {
    fc.assert(
      fc.property(arbPlan, (x) => {
        const p: CardioPlan = { ...x.p, fixed: [], perWeek: perTotal(x.p.per ?? {}) };
        delete p.days;
        delete p.runLevel;
        delete p.runFrom;
        const w = weekPlan({ plan: p, date: x.date });
        for (const a of SPORTS) expect(w.sessions.filter((s) => s.act === a).length).toBe(p.per?.[a] ?? 0);
      }),
      { numRuns: runs },
    );
  });
  it('the weekly hard budget holds, set sessions counted', () => {
    fc.assert(
      fc.property(arbPlan, (x) => {
        const w = built(x),
          n = Math.min(7, x.p.perWeek, new Set([...(x.p.days ?? []), ...x.p.fixed.map((s) => s.day)]).size),
          setHard = x.p.fixed.filter((s) => isHard(s)).length;
        expect(w.sessions.filter((s) => !s.fixed && s.hard).length).toBeLessThanOrEqual(
          Math.max(0, hardBudget(n) - setHard),
        );
      }),
      { numRuns: runs },
    );
  });
  it('no suggested key session next to another key session, nor next to heavy legs when it loads the legs (but the long one on the day asked: F3, H3)', () => {
    fc.assert(
      fc.property(arbPlan, (x) => {
        const w = built(x),
          legs = new Set(x.legs);
        for (const s of w.sessions.filter((y) => !y.fixed && isKey(y))) {
          for (const o of w.sessions.filter((y) => y !== s && isKey(y)))
            expect(Math.min((s.day - o.day + 7) % 7, (o.day - s.day + 7) % 7)).toBeGreaterThan(1);
          if (loadsLegs(s) && !(s.type === 'long' && s.day === x.p.longDay)) {
            // The day before legs: hard sessions only (Tom, 1 Jan: a long one there is the soft note).
            if (isHard(s)) expect(legs.has((s.day + 1) % 7)).toBe(false);
            expect(legs.has((s.day + 6) % 7)).toBe(false);
          }
        }
      }),
      { numRuns: runs },
    );
  });
  it('a new runner’s suggested runs are never next to a run; some running, never three run days in a row', () => {
    fc.assert(
      fc.property(arbPlan, (x) => {
        const w = built(x),
          on = new Set(w.sessions.filter((s) => s.act === 'run').map((s) => s.day)),
          mine = w.sessions.filter((s) => !s.fixed && s.act === 'run');
        for (const s of mine) {
          const b = (s.day + 6) % 7,
            a = (s.day + 1) % 7;
          if (x.p.runLevel === 'new') expect(on.has(b) || on.has(a)).toBe(false);
          if (x.p.runLevel === 'some') {
            expect(on.has(b) && on.has((b + 6) % 7)).toBe(false);
            expect(on.has(b) && on.has(a)).toBe(false);
            expect(on.has(a) && on.has((a + 1) % 7)).toBe(false);
          }
        }
      }),
      { numRuns: runs },
    );
  });
  it('one longer session at most, of the activity the rule names, and none with None', () => {
    fc.assert(
      fc.property(arbPlan, (x) => {
        const w = built(x),
          long = w.sessions.filter((s) => s.act !== 'class' && s.type === 'long');
        expect(long.length).toBeLessThanOrEqual(1);
        const mine = long.filter((s) => !s.fixed);
        if (x.p.noLong) expect(mine).toHaveLength(0);
        if (mine[0]) expect(mine[0].act).toBe(longActOf(x.p));
      }),
      { numRuns: runs },
    );
  });
  it('the same plan always gives the same week, and the plan given is never changed', () => {
    fc.assert(
      fc.property(arbPlan, (x) => {
        const before = structuredClone(x.p);
        expect(built(x)).toEqual(built(x));
        expect(x.p).toEqual(before);
      }),
      { numRuns: 100 },
    );
  });
});

/* ---------- review of batch G: M1, S2, S3 ---------- */
describe('a plan of several activities with one count: its count shared out to start from (review, M1)', () => {
  it('as evenly as it goes, the spare ones to the earlier activities; set sessions not counted', () => {
    expect(perOf(plan({ acts: ['swim', 'cycle'], perWeek: 4 }))).toEqual({ cycle: 2, swim: 2 });
    expect(perOf(plan({ acts: ['row', 'swim', 'cycle'], perWeek: 5 }))).toEqual({ cycle: 2, swim: 2, row: 1 });
    const fixed: CardioSession[] = [{ id: 'c1', day: 6, act: 'class', type: 'easy', cls: 'yoga' }];
    expect(perOf(plan({ acts: ['cycle', 'swim'], perWeek: 4, fixed }))).toEqual({ cycle: 2, swim: 1 });
  });
  it('fewer sessions than activities: none (it stays one count for all); saved counts as saved', () => {
    expect(perOf(plan({ acts: ['cycle', 'swim', 'row'], perWeek: 2 }))).toBeNull();
    expect(perOf({ ...plan({ acts: ['cycle', 'swim'], perWeek: 4 }), per: { cycle: 3, swim: 1 } })).toEqual({
      cycle: 3,
      swim: 1,
    });
  });
  it('saved counts missing an activity picked are not kept: one count for all, as before', () => {
    expect(
      cleanCardio({ ...plan({ acts: ['run', 'cycle', 'swim'], perWeek: 4 }), per: { cycle: 2, swim: 2 } })?.per,
    ).toBeUndefined();
  });
});

describe('a mid-week change keeps the week’s counts (review, S3)', () => {
  it('Cycle 2 and Swim 2 changed after any day: two of each across the week', () => {
    const q = cleanCardio({
        ...plan({ acts: ['cycle', 'swim'], perWeek: 4 }),
        per: { cycle: 2, swim: 2 },
      }) as CardioPlan,
      full = weekPlan({ plan: q, date: MON });
    for (let a = 1; a < 6; a++) {
      const closed = Array.from({ length: a }, (_, i) => (i + 1) % 7),
        locked = full.sessions.filter((s) => closed.includes(s.day)),
        all = [...locked, ...weekPlan({ plan: q, date: MON, locked, closed }).sessions];
      expect(
        all.filter((s) => s.act === 'cycle'),
        `after ${a}`,
      ).toHaveLength(2);
      expect(
        all.filter((s) => s.act === 'swim'),
        `after ${a}`,
      ).toHaveLength(2);
    }
  });
  it('for any plan and any day it changes on: never more of an activity than its count across the week', () => {
    fc.assert(
      fc.property(arbPlan, fc.integer({ min: 1, max: 6 }), (x, k) => {
        const legs = x.legs.map((day) => ({ day })),
          full = weekPlan({ plan: x.p, date: x.date, legs }),
          closed = [1, 2, 3, 4, 5, 6, 0].slice(0, k),
          locked = full.sessions.filter((s) => closed.includes(s.day)),
          rest = weekPlan({ plan: x.p, date: x.date, legs, locked, closed }).sessions,
          all = [...locked, ...rest].filter((s) => !s.fixed);
        for (const a of SPORTS) expect(all.filter((s) => s.act === a).length).toBeLessThanOrEqual(x.p.per?.[a] ?? 0);
        // Nothing new on a day before the change.
        for (const s of rest) expect(closed).not.toContain(s.day);
      }),
      { numRuns: 300 },
    );
  });
});

/* ---------- re-review N1: a plan with one count builds exactly as before batch G ---------- */
describe('a plan of several activities with one count keeps its weeks (re-review, N1)', () => {
  // The weeks the plan code before batch G (ec075a9d) built for these plans, kept as they were
  // (test/exercise/batch-g-old-weeks.json, made by building each plan with that code).
  const OLD = JSON.parse(readFileSync(new URL('./batch-g-old-weeks.json', import.meta.url), 'utf8')) as Record<
    string,
    string[]
  >;
  it('loaded and cleaned, every one builds the week it built before, in past and later weeks alike', () => {
    expect(Object.keys(OLD)).toHaveLength(108);
    for (const [key, want] of Object.entries(OLD)) {
      const [acts = '', n = '0', wk = '0'] = key.split('/'),
        list = acts.split('+') as Sport[],
        p = cleanCardio({
          ...plan({ acts: list, perWeek: Number(n) }),
          ...(list.includes('run') ? { runLevel: 'some' as const, runFrom: MON } : {}),
        }) as CardioPlan;
      expect(p.per, key).toBeUndefined();
      const got = weekPlan({ plan: p, date: addD(MON, Number(wk)) }).sessions.map(
        (s) => `${s.day}:${s.act}:${s.type}:${s.mins ?? ''}`,
      );
      expect(got, key).toEqual(want);
    }
  });
  it('a past week read through the dated history is the one it had', () => {
    useDocs();
    putPlan(ok(saveCardio(cfg(), plan({ acts: ['cycle', 'swim'], perWeek: 4 }), MON)));
    // A later change (counts set from today) never reaches the weeks before it.
    putPlan(
      ok(
        saveCardio(
          cfg(),
          { ...plan({ acts: ['cycle', 'swim'], perWeek: 4 }), per: { cycle: 1, swim: 3 } },
          addD(MON, 14),
        ),
      ),
    );
    const past = cardioWeek(cfg(), addD(MON, 7), null)?.sessions.map(
      (s) => `${s.day}:${s.act}:${s.type}:${s.mins ?? ''}`,
    );
    expect(past).toEqual(OLD['cycle+swim/4/7']);
  });
});
