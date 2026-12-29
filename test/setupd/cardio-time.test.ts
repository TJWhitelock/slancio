// "Cardio start time" (Tom's review, 28 Dec: the agreed batch A follow-up, built in batch D): planned cardio can have a
// time of its own, beside the gym's Start time. With none set the automatic rule stays (the free time after work, or
// 09:00 on a day without work). Set sessions keep their own times. Made-up data only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type CardioPlan, cleanCardio, defaultCardio, toOwn, weekPlan } from '../../src/shared/model/cardio.ts';
import { saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { cfg, putPlan } from '../../src/app/lib/docs.ts';
import { placeDay } from '../../src/app/lib/planner.ts';
import { MON, useDocs } from '../fixtures.ts';

const plan = (o: Partial<CardioPlan> = {}): CardioPlan => ({
  ...defaultCardio(MON),
  acts: ['run'],
  perWeek: 3,
  ...o,
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${MON}T10:00:00`));
});
afterEach(() => vi.useRealTimers());

describe('the plan keeps one start time for planned cardio', () => {
  it('kept when it is a time, dropped when it is not', () => {
    expect(cleanCardio(plan({ at: '06:30' }))?.at).toBe('06:30');
    for (const bad of ['6:30', '24:00', '', 'soon', 630])
      expect(cleanCardio({ ...plan(), at: bad } as unknown as CardioPlan)?.at, String(bad)).toBeUndefined();
  });
  it('every suggested session takes it; a set session keeps its own time', () => {
    const w = weekPlan({
      plan: plan({
        at: '06:30',
        perWeek: 3,
        fixed: [{ id: 'c1', day: 6, act: 'cycle', type: 'easy', at: '10:00' }],
      }),
      date: MON,
    });
    const mine = w.sessions.filter((s) => !s.fixed);
    expect(mine.length).toBeGreaterThan(0);
    for (const s of mine) expect(s.at).toBe('06:30');
    expect(w.sessions.find((s) => s.fixed)?.at).toBe('10:00');
  });
  it('none set: the sessions have no time of their own', () => {
    for (const s of weekPlan({ plan: plan(), date: MON }).sessions) expect(s.at).toBeUndefined();
  });
});

/** A 10k goal plan on Tuesday, Thursday and Saturday, beside a Wednesday swim set at 07:15 and a Sunday spin class. */
const goalPlan = (o: Partial<CardioPlan> = {}): CardioPlan =>
  plan({
    own: true,
    acts: ['run', 'swim'],
    fixed: [
      { id: 'c1', day: 3, act: 'swim', type: 'easy', at: '07:15' },
      { id: 'c2', day: 0, act: 'class', type: 'easy', cls: 'spin' },
    ],
    goal: { dist: '10k', days: [2, 4, 6], longDay: 6, from: 50, start: MON },
    ...o,
  });
describe('goal plans and your own week take it too (review of batch D, must-fix 1)', () => {
  it('a goal plan’s runs take it; a set session keeps its own time, and a class has none made up', () => {
    const w = weekPlan({ plan: goalPlan({ at: '06:30' }), date: addD(MON, 7) });
    const runs = w.sessions.filter((s) => s.act === 'run');
    expect(runs.length).toBe(3);
    for (const r of runs) expect(r.at, r.id).toBe('06:30');
    expect(w.sessions.find((s) => s.id === 'c1')?.at).toBe('07:15');
    expect(w.sessions.find((s) => s.id === 'c2')?.at).toBeUndefined();
  });
  it('your own week: each session with no time of its own takes it; one with its own keeps it; a walk or match none', () => {
    const w = weekPlan({
      plan: plan({
        own: true,
        at: '06:30',
        fixed: [
          { id: 'c1', day: 1, act: 'run', type: 'easy', keep: true },
          { id: 'c2', day: 3, act: 'cycle', type: 'long', at: '10:00' },
        ],
        extra: [{ id: 'e1', act: 'other', name: 'Football', type: 'tempo', days: [6] }],
      }),
      date: MON,
    });
    expect(w.sessions.find((s) => s.id === 'c1')?.at).toBe('06:30');
    expect(w.sessions.find((s) => s.id === 'c2')?.at).toBe('10:00');
    expect(w.sessions.find((s) => s.id === 'e1')?.at).toBeUndefined();
  });
  it('a suggested week made your own keeps the time', () => {
    const own = toOwn({ plan: plan({ at: '06:30' }), date: MON });
    expect(own.own).toBe(true);
    const w = weekPlan({ plan: own, date: MON });
    expect(w.sessions.length).toBeGreaterThan(0);
    for (const s of w.sessions) expect(s.at, s.id).toBe('06:30');
  });
  it('none set: a goal plan’s runs and your own week’s sessions have no time made up', () => {
    for (const s of weekPlan({ plan: goalPlan(), date: addD(MON, 7) }).sessions.filter((x) => x.act === 'run'))
      expect(s.at).toBeUndefined();
  });
  it('the week (Today, Your first week and the reminders read it) places a goal plan’s runs at it', () => {
    useDocs();
    const r = saveCardio(cfg(), goalPlan({ at: '06:30' }), MON);
    if (!r.ok) throw new Error(r.problem);
    putPlan(r.cfg);
    const runs = [7, 8, 9, 10, 11, 12, 13].flatMap((i) =>
      placeDay(addD(MON, i)).filter((p) => p.kind === 'cardio' && p.cardio?.act === 'run'),
    );
    expect(runs.length).toBe(3);
    for (const p of runs) expect([p.s, p.found]).toEqual(['06:30', false]);
  });
});

describe('the week places planned cardio at it', () => {
  const put = (p: CardioPlan): void => {
    const r = saveCardio(cfg(), p, MON);
    if (!r.ok) throw new Error(r.problem);
    putPlan(r.cfg);
  };
  it('at the time set, as the session’s own (not one the Planner found)', () => {
    useDocs();
    put(plan({ at: '06:30' }));
    const all = [0, 1, 2, 3, 4, 5, 6].flatMap((i) => placeDay(addD(MON, i)).filter((p) => p.kind === 'cardio'));
    expect(all.length).toBeGreaterThan(0);
    for (const p of all) {
      expect(p.s).toBe('06:30');
      expect(p.found).toBe(false);
    }
  });
  it('none set: the automatic rule (after Monday’s work, mid-morning without work)', () => {
    useDocs();
    put(plan());
    const all = [0, 1, 2, 3, 4, 5, 6].flatMap((i) => placeDay(addD(MON, i)).filter((p) => p.kind === 'cardio'));
    expect(all.length).toBeGreaterThan(0);
    for (const p of all) expect(p.found).toBe(true);
    expect(all.map((p) => p.s)).not.toContain('06:30');
  });
});
