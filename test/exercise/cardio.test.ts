// Phase L4, cardio plans (owner's decision, 10 Dec 14:52): ongoing, fixed sessions kept as set, the rest suggested at
// about 80% easy with one hard session a week (two at five), 3 build weeks and 1 easier week, nothing suggested longer
// than 1.1 × the longest session in the last 30 days, and clashes (hard days in a row, hard sessions next to heavy
// legs) offered as choices, never made. Research brief §2.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  type Activity,
  type CardioPlan,
  type CardioSession,
  type ClassKind,
  INTERVALS,
  type IntervalKey,
  type LegsDay,
  type Longest,
  SESSION_TYPES,
  type SessionType,
  clashes,
  cleanCardio,
  cleanLogs,
  cleanSession,
  defaultCardio,
  easeFixed,
  formatFor,
  hardBudget,
  intervalMins,
  intervalText,
  isHard,
  isKey,
  loadsLegs,
  longStep,
  longestBefore,
  moveFixed,
  removeFixed,
  sessionName,
  setFixed,
  tickLog,
  untickLog,
  weekPlan,
} from '../../src/shared/model/cardio.ts';
import { addD, dow } from '../../src/shared/model/dates.ts';

const MON = '2026-11-16';
// These tests are written for 3 + 1 blocks (the default is 4 + 1 since 18 Dec).
const plan = (p: Partial<CardioPlan> = {}): CardioPlan => ({ ...defaultCardio(MON), cadence: 3, ...p });
const days = (w: { sessions: { day: number; type: string }[] }): string =>
  w.sessions.map((s) => `${s.day}:${s.type}`).join(' ');
const SAT_LONG: CardioSession = { id: 'c1', day: 6, act: 'run', type: 'long', km: 10 };
const SUN_INTERVALS: CardioSession = { id: 'c2', day: 0, act: 'run', type: 'intervals', fmt: 'i400' };

describe('the default week (research §2.4), with nothing fixed and no legs days', () => {
  it('2 sessions: Tuesday intervals, Saturday long', () => {
    expect(days(weekPlan({ plan: plan({ perWeek: 2 }), date: MON }))).toBe('2:intervals 6:long');
  });
  it('3 sessions: Tuesday intervals, Thursday easy, Saturday long', () => {
    expect(days(weekPlan({ plan: plan({ perWeek: 3 }), date: MON }))).toBe('2:intervals 4:easy 6:long');
  });
  it('4 sessions: Tuesday intervals, Wednesday and Thursday easy, Saturday long', () => {
    expect(days(weekPlan({ plan: plan({ perWeek: 4 }), date: MON }))).toBe('2:intervals 3:easy 4:easy 6:long');
  });
  it('5 sessions: two hard (intervals Tuesday, tempo Thursday) and the long run Saturday', () => {
    const w = weekPlan({ plan: plan({ perWeek: 5 }), date: MON });
    expect(days(w)).toBe('1:recovery 2:intervals 3:easy 4:tempo 6:long');
    expect(w.hard).toBe(2);
  });
  it('1 session: one easy session, nothing hard', () => {
    const w = weekPlan({ plan: plan({ perWeek: 1 }), date: MON });
    expect(w.sessions).toHaveLength(1);
    expect(w.hard).toBe(0);
  });
  it('suggested sessions say what to do, in a few words', () => {
    const w = weekPlan({ plan: plan({ perWeek: 3 }), date: MON });
    expect(w.sessions.map((s) => s.desc)).toEqual([
      '6 × 400 m, 90 s rest',
      '30 min, chatty pace',
      '45 min, chatty pace',
    ]);
    expect(w.sessions.map((s) => s.date)).toEqual([addD(MON, 1), addD(MON, 3), addD(MON, 5)]);
    expect(w.sessions.every((s) => !s.fixed)).toBe(true);
  });
  it('hard sessions a week: none with one, one with 2–4, two with five or more', () => {
    expect([1, 2, 3, 4, 5, 6, 7].map(hardBudget)).toEqual([0, 1, 1, 1, 2, 2, 2]);
  });
});

describe("The owner's example: a 10k long run every Saturday and intervals on Sunday (research §2.9)", () => {
  const p = plan({ perWeek: 3, fixed: [SAT_LONG, SUN_INTERVALS] });
  it('keeps both fixed sessions as set, and suggests one easy run midweek', () => {
    const w = weekPlan({ plan: p, date: MON });
    expect(w.sessions.filter((s) => s.fixed).map((s) => [s.id, s.day, s.type, s.km])).toEqual([
      ['c1', 6, 'long', 10],
      ['c2', 0, 'intervals', undefined],
    ]);
    expect(w.sessions.filter((s) => !s.fixed).map((s) => [s.day, s.type])).toEqual([[4, 'easy']]);
    expect(w.hard).toBe(1);
  });
  it('flags Saturday and Sunday as two hard days in a row: move Sunday’s intervals to Wednesday, or make Sunday easy', () => {
    expect(clashes(p)).toEqual([
      { kind: 'back-to-back', id: 'c2', day: 0, other: 6, otherId: 'c1', moveTo: 3, canEase: true },
    ]);
  });
  it('flags a run longer than the cap (10% or 0.5 km more, to 0.1 km), with the smaller step to take', () => {
    const w = weekPlan({ plan: p, date: MON, longest: { km: 8 } });
    expect(w.sessions.find((s) => s.id === 'c1')?.over).toEqual({ km: 8.8 });
    expect(weekPlan({ plan: p, date: MON, longest: { km: 9.1 } }).sessions.find((s) => s.id === 'c1')?.over).toBe(
      undefined,
    );
  });
  it('accepting either choice changes only that session', () => {
    expect(moveFixed(p, 'c2', 3)?.fixed).toEqual([SAT_LONG, { ...SUN_INTERVALS, day: 3 }]);
    expect(easeFixed(p, 'c2')?.fixed).toEqual([SAT_LONG, { id: 'c2', day: 0, act: 'run', type: 'easy' }]);
    expect(clashes(moveFixed(p, 'c2', 3) as CardioPlan)).toEqual([]);
    expect(clashes(easeFixed(p, 'c2') as CardioPlan)).toEqual([]);
    expect(moveFixed(p, 'c2', 6)).toBeNull();
    expect(moveFixed(p, 'nope', 3)).toBeNull();
  });
});

describe('heavy legs (research §2.8)', () => {
  // Upper/lower 4: lower days Tuesday and Friday.
  const legs: LegsDay[] = [{ day: 2 }, { day: 5 }];
  it('no key session the day before or after heavy legs, nor on a legs day: with nowhere else, an easy one (Q5)', () => {
    // §2.8.6: a leg session and a hard run or ride should not share a day. The hard slot fits nowhere else, so it is
    // an easy session (G5, 31 Dec: the last fallback that stacked it on a legs day is gone).
    const w = weekPlan({ plan: plan({ perWeek: 3 }), date: MON, legs });
    expect(w.sessions.filter((s) => isKey(s) && legs.some((l) => l.day === s.day))).toEqual([]);
    expect(w.sessions.some((s) => isHard(s))).toBe(false);
    expect(days(w)).toBe('3:easy 4:easy 0:long');
    expect(w.sessions.some((s) => s.sameDayLegs)).toBe(false);
    // Said (follow-up to G5): the easy session it became, what it was, and the legs day it would have shared.
    expect(w.legsEasy).toEqual([{ day: 4, act: 'run', was: 'intervals', legs: 2 }]);
  });
  it('nothing said when the hard session fits a day of its own', () => {
    expect(weekPlan({ plan: plan({ perWeek: 3 }), date: MON, legs: [{ day: 1 }] }).legsEasy).toBeUndefined();
  });
  it('with the toggles off, the day before legs is allowed', () => {
    const w = weekPlan({
      plan: plan({ perWeek: 3, noHardBeforeLegs: false, noHardAfterLegs: false }),
      date: MON,
      legs,
    });
    expect(days(w)).toBe('3:intervals 4:easy 6:long');
  });
  it('flags a fixed hard session the day before legs (toggle on) or the day after them', () => {
    const before = plan({ fixed: [{ id: 'c1', day: 1, act: 'run', type: 'intervals' }] });
    expect(clashes(before, legs)).toMatchObject([{ kind: 'before-legs', id: 'c1', other: 2, moveTo: 0 }]);
    expect(clashes({ ...before, noHardBeforeLegs: false }, legs)).toEqual([]);
    const after = plan({ fixed: [{ id: 'c1', day: 3, act: 'cycle', type: 'tempo' }] });
    expect(clashes(after, legs)).toMatchObject([{ kind: 'after-legs', id: 'c1', other: 2 }]);
    expect(clashes({ ...after, noHardAfterLegs: false }, legs)).toEqual([]);
  });
  it('swimming and easy classes don’t load the legs', () => {
    const swim = plan({ fixed: [{ id: 'c1', day: 1, act: 'swim', type: 'intervals' }] });
    expect(clashes(swim, legs)).toEqual([]);
    expect(loadsLegs({ act: 'class', type: 'easy', cls: 'yoga' })).toBe(false);
    expect(loadsLegs({ act: 'class', type: 'easy', cls: 'spin' })).toBe(true);
  });
  it('heavy legs on the day of a fixed long or hard session is flagged whatever the times (C7, Fable’s D3)', () => {
    const p = plan({ fixed: [{ id: 'c1', day: 2, act: 'run', type: 'intervals', at: '07:00' }] });
    expect(clashes(p, [{ day: 2, at: '09:30' }, { day: 5 }])).toMatchObject([{ kind: 'legs-same-day', id: 'c1' }]);
    expect(clashes(p, [{ day: 2, at: '18:00' }, { day: 5 }])).toMatchObject([{ kind: 'legs-same-day', id: 'c1' }]);
    expect(clashes(p, [{ day: 2 }, { day: 5 }])).toMatchObject([{ kind: 'legs-same-day', id: 'c1', other: 2 }]);
    const long = plan({ fixed: [{ id: 'c1', day: 6, act: 'run', type: 'long', km: 10 }] });
    expect(clashes(long, [{ day: 6 }])).toMatchObject([{ kind: 'legs-same-day', id: 'c1', other: 6 }]);
    // An easy run, a swim or an easy class on a legs day: nothing.
    expect(clashes(plan({ fixed: [{ id: 'c1', day: 6, act: 'run', type: 'easy' }] }), [{ day: 6 }])).toEqual([]);
    expect(clashes(plan({ fixed: [{ id: 'c1', day: 6, act: 'swim', type: 'long' }] }), [{ day: 6 }])).toEqual([]);
  });
});

describe('classes', () => {
  it('spin, HIIT and circuits count as hard; yoga, pilates and others as easy', () => {
    const k = (cls: ClassKind) => isHard({ act: 'class', type: 'easy', cls });
    expect((['spin', 'hiit', 'circuits', 'yoga', 'pilates', 'other'] as ClassKind[]).map(k)).toEqual([
      true,
      true,
      true,
      false,
      false,
      false,
    ]);
  });
  it('a fixed spin class counts against the week’s hard sessions: no hard run is added', () => {
    const w = weekPlan({
      plan: plan({ perWeek: 4, fixed: [{ id: 'c1', day: 4, act: 'class', type: 'easy', cls: 'spin' }] }),
      date: MON,
    });
    expect(w.hard).toBe(1);
    expect(w.sessions.find((s) => s.day === 4)).toMatchObject({ desc: 'Hard class', fixed: true });
    expect(sessionName({ act: 'class', type: 'easy', cls: 'spin' })).toBe('Spin class');
  });
  it('a class is never made easy: only moved', () => {
    const p = plan({
      fixed: [
        { id: 'c1', day: 6, act: 'run', type: 'long' },
        { id: 'c2', day: 0, act: 'class', type: 'easy', cls: 'hiit' },
      ],
    });
    expect(clashes(p)).toMatchObject([{ id: 'c2', canEase: false, moveTo: 3 }]);
    expect(easeFixed(p, 'c2')).toBeNull();
  });
});

describe('3 build weeks and 1 easier week', () => {
  it('the 4th week is about a quarter lighter, with the hard session kept but shorter', () => {
    const p = plan({ perWeek: 4 }),
      build = weekPlan({ plan: p, date: MON }),
      easy = weekPlan({ plan: p, date: addD(MON, 21) });
    expect(build.easier).toBe(false);
    expect(easy.easier).toBe(true);
    expect(easy.totals.mins / build.totals.mins).toBeGreaterThanOrEqual(0.65);
    expect(easy.totals.mins / build.totals.mins).toBeLessThanOrEqual(0.8);
    expect(easy.hard).toBe(build.hard);
    const hb = build.sessions.find((s) => s.hard),
      he = easy.sessions.find((s) => s.hard);
    expect(he?.mins ?? 0).toBeLessThan(hb?.mins ?? 0);
    expect(weekPlan({ plan: p, date: addD(MON, 28) }).easier).toBe(false);
  });
  it('the interval format changes each block', () => {
    expect([1, 2, 3, 4, 5].map((b) => formatFor('run', b))).toEqual(['i400', 'i4x4', 'i1k', 'i30', 'i400']);
    expect(formatFor('swim', 3)).toBe('swim100');
    expect(weekPlan({ plan: plan(), date: addD(MON, 28) }).sessions.find((s) => s.hard)?.fmt).toBe('i4x4');
  });
});

describe('never longer than 1.1 × the longest session in the last 30 days, or 5 minutes or 0.5 km more (research §2.5, [17]; running.md row 6)', () => {
  it('caps the long and easy sessions, with 5 minutes more always allowed (final review S2)', () => {
    const w = weekPlan({ plan: plan({ perWeek: 3, longMins: 90 }), date: MON, longest: { mins: 40 } });
    for (const s of w.sessions) expect(s.mins ?? 0).toBeLessThanOrEqual(45);
    expect(w.sessions.find((s) => s.type === 'long')?.mins).toBe(45);
    const long = (mins: number) =>
      weekPlan({ plan: plan({ perWeek: 3, longMins: 120 }), date: MON, longest: { mins } }).sessions.find(
        (s) => s.type === 'long',
      )?.mins;
    // 5 more below 50 minutes; 10% (down to the 5) from there.
    expect([30, 45, 50, 60, 80].map(long)).toEqual([35, 50, 55, 65, 85]);
  });
  it('shortens intervals to fit, and suggests an easy session when even two repeats won’t', () => {
    const w = weekPlan({ plan: plan({ perWeek: 3 }), date: MON, longest: { mins: 35 } });
    expect(w.sessions.find((s) => s.hard)?.mins).toBeLessThanOrEqual(40);
    const tiny = weekPlan({ plan: plan({ perWeek: 3 }), date: MON, longest: { mins: 15 } });
    expect(tiny.hard).toBe(0);
    for (const s of tiny.sessions) expect(s.mins ?? 0).toBeLessThanOrEqual(20);
  });
  it('caps a suggested run distance: 10% or 0.5 km more, whichever is larger, to 0.1 km (final review S2; L1 review M1)', () => {
    const km = (k: number) =>
      weekPlan({ plan: plan({ perWeek: 3, longKm: 30 }), date: MON, longest: { km: k } }).sessions.find(
        (s) => s.type === 'long',
      )?.km;
    expect([3, 4.2, 8, 10, 15].map(km)).toEqual([3.5, 4.7, 8.8, 11, 16.5]);
    // Never lower than the old 1.1 × figure, never above the larger of 1.1 × and 0.5 km more.
    for (let t = 10; t <= 250; t += 3) {
      const k = t / 10,
        cap = km(k) ?? 0;
      expect(cap, `${k}`).toBeGreaterThanOrEqual(Math.floor(k * 1.1 * 10) / 10);
      expect(cap, `${k}`).toBeLessThanOrEqual(Math.max(k * 1.1, k + 0.5) + 1e-9);
    }
  });
  it('the longest session is read from the 30 days before (not the day itself), classes aside', () => {
    const logs: Record<string, { id: string; act: Activity; mins?: number; km?: number }[]> = {
      [addD(MON, -1)]: [{ id: 's1', act: 'run', mins: 50, km: 8 }],
      [addD(MON, -30)]: [{ id: 's1', act: 'run', mins: 70 }],
      [addD(MON, -31)]: [{ id: 's1', act: 'run', mins: 120 }],
      [addD(MON, -2)]: [{ id: 'x', act: 'class', mins: 90 }],
      [MON]: [{ id: 's1', act: 'run', mins: 200 }],
    };
    expect(longestBefore(MON, (d) => logs[d])).toMatchObject({ mins: 70, km: 8 });
    expect(longestBefore(MON, () => undefined)).toBeNull();
  });
  it('after each block the long session can grow by about 10%, within the cap and any ceiling', () => {
    const p = plan({ longMins: 50 });
    expect(longStep(p, addD(MON, 28), { mins: 60 })).toEqual({ longMins: 55 });
    expect(longStep(p, addD(MON, 28), { mins: 50 })).toEqual({ longMins: 55 });
    expect(longStep(p, addD(MON, 28), { mins: 45 })).toBeNull();
    expect(longStep(p, addD(MON, 35), { mins: 60 })).toBeNull();
    expect(longStep(p, addD(MON, 28), null)).toBeNull();
    expect(longStep(p, addD(MON, 28), { mins: 90 }, { mins: 50 })).toBeNull();
    expect(longStep(plan({ longKm: 8 }), addD(MON, 28), { km: 9 })).toEqual({ longKm: 8.8 });
  });
  it('a long session under 50 minutes (or 5 km) still steps up: 5 minutes or 0.5 km always allowed (L1 review S2)', () => {
    expect(longStep(plan({ longMins: 40 }), addD(MON, 28), { mins: 45 })).toEqual({ longMins: 45 });
    expect(longStep(plan({ longMins: 30 }), addD(MON, 28), { mins: 30 })).toEqual({ longMins: 35 });
    expect(longStep(plan({ longKm: 3 }), addD(MON, 28), { km: 3.5 })).toEqual({ longKm: 3.5 });
    // The cap still holds: a longest of 30 minutes caps a 40-minute plan at 35, under what it has.
    expect(longStep(plan({ longMins: 40 }), addD(MON, 28), { mins: 30 })).toBeNull();
  });
});

describe('fixed sessions and logs', () => {
  it('one fixed session a day; a new one gets the next id; perWeek grows to fit', () => {
    const p = plan({ perWeek: 1 });
    const a = setFixed(p, { day: 6, act: 'run', type: 'long', km: 10 });
    expect(a).toMatchObject({ ok: true, plan: { perWeek: 1, fixed: [{ id: 'c1', day: 6 }] } });
    if (!a.ok) return;
    const b = setFixed(a.plan, { day: 0, act: 'run', type: 'intervals' });
    expect(b).toMatchObject({ ok: true, plan: { perWeek: 2, fixed: [{ id: 'c1' }, { id: 'c2', day: 0 }] } });
    expect(setFixed(a.plan, { day: 6, act: 'run', type: 'easy' })).toEqual({ ok: false, reason: 'day-taken' });
    expect(setFixed(a.plan, { id: 'c1', day: 5, act: 'run', type: 'long' })).toMatchObject({
      ok: true,
      plan: { fixed: [{ id: 'c1', day: 5 }] },
    });
    expect(setFixed(a.plan, { day: 9, act: 'run', type: 'easy' })).toEqual({ ok: false, reason: 'bad-session' });
    expect(removeFixed(a.plan, 'c1')?.fixed).toEqual([]);
  });
  it('ticks a session off with an optional time and distance; unticks it', () => {
    const l = tickLog(undefined, { id: 's2', act: 'run', type: 'intervals' }, { mins: 41, km: 7.456 });
    expect(l).toEqual([{ id: 's2', act: 'run', type: 'intervals', mins: 41, km: 7.46 }]);
    expect(tickLog(l ?? [], { id: 's2', act: 'run' })).toEqual([{ id: 's2', act: 'run' }]);
    expect(untickLog(l ?? [], 's2')).toEqual([]);
    expect(tickLog([], { id: '__proto__', act: 'run' })).toBeNull();
  });
  it('cleans stored sessions, plans and logs', () => {
    expect(cleanSession({ id: 'c1', day: 3, act: 'cycle', type: 'hills', mins: 4 })).toEqual({
      id: 'c1',
      day: 3,
      act: 'cycle',
      type: 'intervals',
    });
    expect(cleanSession({ id: 'c1', day: 3, act: 'run', type: 'intervals', fmt: 'swim100' })).toEqual({
      id: 'c1',
      day: 3,
      act: 'run',
      type: 'intervals',
    });
    expect(cleanSession({ id: 'x', day: 3, act: 'run' })).toBeNull();
    const c = cleanCardio({
      from: '2026-11-18',
      acts: ['run', 'skate', 'run'],
      perWeek: 0,
      fixed: [SAT_LONG, { ...SUN_INTERVALS, day: 6 }, { ...SUN_INTERVALS, id: 'c1' }, 'junk'],
      easyMins: 5000,
      cadence: 9,
      noHardBeforeLegs: false,
      longKm: 'far',
    });
    expect(c).toEqual({
      from: MON,
      acts: ['run'],
      perWeek: 3,
      fixed: [SAT_LONG],
      easyMins: 30,
      longMins: 45,
      // Junk takes the default, 4 + 1.
      cadence: 4,
      noHardBeforeLegs: false,
      noHardAfterLegs: true,
    });
    expect(cleanCardio({ from: 'soon' })).toBeUndefined();
    expect(cleanCardio(defaultCardio(MON))).toEqual(defaultCardio(MON));
    expect(
      cleanLogs([
        { id: 'a', act: 'run', mins: -3 },
        { id: 'a', act: 'swim' },
        { id: 'b', act: 'fly' },
      ]),
    ).toEqual([{ id: 'a', act: 'run' }]);
  });
  it('interval words and minutes', () => {
    expect(intervalText('i4x4')).toBe('4 × 4 min, 3 min easy');
    expect(intervalText('i1k', 3)).toBe('3 × 1 km, 2 min rest');
    expect(intervalText('hills')).toBe('8 × 45 s uphill, walk or jog down');
    // Running batch 3: 10 easy minutes before, 5 after (it was 10 and 10).
    expect(intervalMins('i4x4')).toBe(40);
    for (const k of Object.keys(INTERVALS) as IntervalKey[]) {
      expect(intervalMins(k)).toBeGreaterThanOrEqual(25);
      expect(intervalMins(k)).toBeLessThanOrEqual(60);
    }
  });
});

/* ---------- property tests ---------- */
const actArb = fc.constantFrom<Activity>('run', 'cycle', 'swim', 'row', 'class');
const sessionArb = (id: string): fc.Arbitrary<CardioSession> =>
  fc
    .record({
      day: fc.integer({ min: 0, max: 6 }),
      act: actArb,
      type: fc.constantFrom<SessionType>(...SESSION_TYPES),
      cls: fc.constantFrom<ClassKind>('spin', 'hiit', 'circuits', 'yoga', 'pilates', 'other'),
      mins: fc.option(fc.integer({ min: 10, max: 150 }), { nil: undefined }),
      km: fc.option(fc.integer({ min: 2, max: 30 }), { nil: undefined }),
    })
    .map((x) => cleanSession({ ...x, id }) as CardioSession);
const planArb: fc.Arbitrary<CardioPlan> = fc
  .record({
    acts: fc.uniqueArray(actArb, { minLength: 1, maxLength: 5 }),
    perWeek: fc.integer({ min: 1, max: 7 }),
    fixed: fc.tuple(sessionArb('c1'), sessionArb('c2'), sessionArb('c3'), fc.integer({ min: 0, max: 3 })),
    easyMins: fc.integer({ min: 15, max: 90 }),
    longMins: fc.integer({ min: 30, max: 180 }),
    longKm: fc.option(fc.integer({ min: 3, max: 30 }), { nil: undefined }),
    cadence: fc.constantFrom(3 as const, 4 as const, 5 as const),
    noHardBeforeLegs: fc.boolean(),
    noHardAfterLegs: fc.boolean(),
  })
  .map((r) => {
    const fixed: CardioSession[] = [];
    for (const s of r.fixed.slice(0, r.fixed[3]) as CardioSession[])
      if (!fixed.some((x) => x.day === s.day)) fixed.push(s);
    return cleanCardio({ ...r, from: MON, fixed }) as CardioPlan;
  });
const legsArb = fc
  .uniqueArray(fc.integer({ min: 0, max: 6 }), { maxLength: 4 })
  .map((ds) => ds.map((day) => ({ day })));
const longestArb: fc.Arbitrary<Longest | null> = fc.option(
  fc.record({ mins: fc.integer({ min: 5, max: 200 }), km: fc.integer({ min: 1, max: 40 }) }, { requiredKeys: [] }),
  { nil: null },
);
const dateArb = fc.integer({ min: 0, max: 200 }).map((n) => addD(MON, n));
const next = (d: number) => (d + 1) % 7,
  prev = (d: number) => (d + 6) % 7;

describe('the suggestion engine (property)', () => {
  it('never breaks a rule with what it suggests', () => {
    fc.assert(
      fc.property(planArb, legsArb, longestArb, dateArb, (p, legs, longest, date) => {
        const w = weekPlan({ plan: p, date, legs, longest }),
          legSet = new Set(legs.map((l) => l.day)),
          suggested = w.sessions.filter((s) => !s.fixed);
        // One session a day, as many as asked for (or as fit around the fixed ones), every date in the week.
        expect(new Set(w.sessions.map((s) => s.day)).size).toBe(w.sessions.length);
        const want = p.acts.some((a) => a !== 'class') ? Math.min(7, p.perWeek) : p.fixed.length;
        expect(w.sessions.length).toBe(Math.max(want, p.fixed.length));
        for (const s of w.sessions) expect(dow(s.date)).toBe(s.day);
        for (const s of suggested) {
          // Suggestions are never classes.
          expect(s.act).not.toBe('class');
          if (!s.key) continue;
          // No key session next to another key session.
          for (const o of w.sessions)
            if (o !== s && o.key)
              expect(o.day === next(s.day) || o.day === prev(s.day), `${s.day} next to ${o.day}`).toBe(false);
          // Legs rules, for sessions that load the legs.
          if (loadsLegs(s)) {
            // Hard sessions only (Tom, 1 Jan: a long one the day before legs is the soft note).
            if (p.noHardBeforeLegs && s.hard) expect(legSet.has(next(s.day))).toBe(false);
            if (p.noHardAfterLegs) expect(legSet.has(prev(s.day))).toBe(false);
          }
        }
        // About 80% easy: suggestions add hard sessions only up to the week's budget.
        const fixedHard = w.sessions.filter((s) => s.fixed && s.hard).length,
          hardSuggested = suggested.filter((s) => s.hard).length;
        expect(hardSuggested).toBeLessThanOrEqual(Math.max(0, hardBudget(Math.min(7, p.perWeek)) - fixedHard));
        // Nothing suggested longer than 1.1 × the longest in the last 30 days, or 5 minutes or 0.5 km more.
        for (const s of suggested) {
          if (longest?.mins) expect(s.mins ?? 0).toBeLessThanOrEqual(Math.max(longest.mins * 1.1, longest.mins + 5));
          if (longest?.km) expect(s.km ?? 0).toBeLessThanOrEqual(Math.max(longest.km * 1.1, longest.km + 0.5) + 1e-9);
        }
        // At most one long session.
        expect(w.sessions.filter((s) => s.type === 'long' && s.act !== 'class').length).toBeLessThanOrEqual(
          Math.max(1, p.fixed.filter((s) => s.type === 'long' && s.act !== 'class').length),
        );
      }),
      { numRuns: 2000 },
    );
  });
  it('respects fixed sessions: each on its day with its activity and type, never moved, whatever else', () => {
    fc.assert(
      fc.property(planArb, legsArb, longestArb, dateArb, (p, legs, longest, date) => {
        const w = weekPlan({ plan: p, date, legs, longest });
        for (const f of p.fixed) {
          const s = w.sessions.find((x) => x.id === f.id);
          expect(s).toMatchObject({ day: f.day, act: f.act, type: f.type, fixed: true });
          if (f.cls) expect(s?.cls).toBe(f.cls);
          if (!w.easier && f.km != null) expect(s?.km).toBe(f.km);
          if (!w.easier && f.mins != null && !isHard(f)) expect(s?.mins).toBe(f.mins);
        }
        expect(w.sessions.filter((s) => s.fixed)).toHaveLength(p.fixed.length);
      }),
      { numRuns: 1000 },
    );
  });
  it('is deterministic and never changes what it is given', () => {
    fc.assert(
      fc.property(planArb, legsArb, longestArb, dateArb, (p, legs, longest, date) => {
        const input = { plan: p, date, legs, longest },
          before = structuredClone(input),
          a = weekPlan(input);
        expect(input).toEqual(before);
        expect(weekPlan(structuredClone(input))).toEqual(a);
        // Every day of the week gives the same week.
        expect(weekPlan({ ...input, date: a.monday })).toEqual(a);
        expect(clashes(p, legs)).toEqual(clashes(structuredClone(p), structuredClone(legs)));
        expect(input).toEqual(before);
      }),
      { numRuns: 1000 },
    );
  });
  it('an easier week is never longer than the build week before it', () => {
    fc.assert(
      fc.property(planArb, legsArb, (p, legs) => {
        const q = { ...p, from: MON },
          easyMon = addD(MON, q.cadence * 7),
          build = weekPlan({ plan: q, date: addD(easyMon, -7), legs }),
          easy = weekPlan({ plan: q, date: easyMon, legs });
        expect(easy.easier).toBe(true);
        expect(build.easier).toBe(false);
        expect(easy.totals.mins).toBeLessThanOrEqual(build.totals.mins);
        expect(easy.totals.km).toBeLessThanOrEqual(build.totals.km);
      }),
      { numRuns: 500 },
    );
  });
  it('every clash offers a move that breaks nothing (or none), and accepting it clears that clash', () => {
    fc.assert(
      fc.property(planArb, legsArb, (p, legs) => {
        for (const c of clashes(p, legs)) {
          expect(p.fixed.some((s) => s.id === c.id)).toBe(true);
          const s = p.fixed.find((x) => x.id === c.id) as CardioSession;
          expect(isKey(s)).toBe(true);
          if (c.moveTo != null) {
            const moved = moveFixed(p, c.id, c.moveTo) as CardioPlan;
            expect(moved).not.toBeNull();
            expect(clashes(moved, legs).some((x) => x.id === c.id)).toBe(false);
          }
          if (c.canEase) expect(clashes(easeFixed(p, c.id) as CardioPlan, legs).some((x) => x.id === c.id)).toBe(false);
        }
      }),
      { numRuns: 1000 },
    );
  });
});

describe('Your week (27 Dec, D10): the day of the longer session, or none', () => {
  it('the long session goes on the day picked when no rule stops it', () => {
    expect(days(weekPlan({ plan: plan({ perWeek: 3, longDay: 0 }), date: MON }))).toBe('2:intervals 4:easy 0:long');
    expect(days(weekPlan({ plan: plan({ perWeek: 2, longDay: 6 }), date: MON }))).toBe('2:intervals 6:long');
  });
  it('None: no long session at all, the slot an easy one', () => {
    const w = weekPlan({ plan: plan({ perWeek: 3, noLong: true }), date: MON });
    expect(w.sessions.some((s) => s.type === 'long')).toBe(false);
    expect(w.sessions).toHaveLength(3);
  });
  it('the day asked beats the legs switches (F3, H3): heavy legs on Monday keeps the long session on Sunday', () => {
    const w = weekPlan({ plan: plan({ perWeek: 3, longDay: 0 }), date: MON, legs: [{ day: 1 }] });
    expect(w.sessions.find((s) => s.type === 'long')?.day).toBe(0);
    // No day asked: the switches still keep it off the day before legs.
    const free = weekPlan({ plan: plan({ perWeek: 3 }), date: MON, legs: [{ day: 0 }] });
    expect(free.sessions.find((s) => s.type === 'long')?.day).not.toBe(6);
  });
  it('kept by the cleaner, and a bad day or flag dropped', () => {
    const base = { ...defaultCardio(MON) };
    expect(cleanCardio({ ...base, longDay: 0 })?.longDay).toBe(0);
    expect(cleanCardio({ ...base, longDay: 6 })?.longDay).toBe(6);
    expect(cleanCardio({ ...base, noLong: true })?.noLong).toBe(true);
    for (const bad of [7, -1, 2.5, '6', null]) expect(cleanCardio({ ...base, longDay: bad })?.longDay).toBeUndefined();
    expect(cleanCardio({ ...base, noLong: 'yes' })?.noLong).toBeUndefined();
    // Both given: None wins, so the plan never says both.
    const both = cleanCardio({ ...base, longDay: 6, noLong: true });
    expect([both?.longDay, both?.noLong]).toEqual([undefined, true]);
  });
});
