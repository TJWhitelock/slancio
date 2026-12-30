// O5 (30 Dec, Tom's partner): a class or set session on its usual day, moved to another day for one week only (Move…
// just this week). Stored as "<Monday>:<id>:<weekday>" in the plan, as an accepted "shorter" is; both weekly planners
// put it on the new day that week before their rules run, and the next week it is back on its usual day. Never two
// sessions in a day. Made-up data only.
import { describe, expect, it } from 'vitest';
import {
  type CardioPlan,
  type CardioSession,
  cleanCardio,
  defaultCardio,
  moveDays,
  moveIn,
  removeFixed,
  toOwn,
  weekPlan,
} from '../../src/shared/model/cardio.ts';
import { addD } from '../../src/shared/model/dates.ts';
import type { Goal } from '../../src/shared/model/goalplan.ts';
import { MON } from '../fixtures.ts';

const W = addD(MON, 28), // a Monday
  FRI = addD(W, 4);
const S = (o: Partial<CardioSession> & Pick<CardioSession, 'id' | 'act' | 'day'>): CardioSession => ({
  type: 'easy',
  ...o,
});
// Spin on Fridays at 18:30, intervals on Wednesdays: her own week.
const SPIN = S({ id: 'c1', act: 'class', cls: 'spin', day: 5, at: '18:30', mins: 45 }),
  INTS = S({ id: 'c2', act: 'run', type: 'intervals', day: 3 });
const own = (o: Partial<CardioPlan> = {}): CardioPlan => ({
  ...defaultCardio(MON),
  own: true,
  acts: ['class', 'run'],
  fixed: [SPIN, INTS],
  perWeek: 2,
  ...o,
});
// A suggested week of three runs, with the spin class set on Fridays.
const suggested = (o: Partial<CardioPlan> = {}): CardioPlan => ({
  ...defaultCardio(MON),
  acts: ['run', 'class'],
  fixed: [SPIN],
  perWeek: 4,
  ...o,
});
const moved = (p: CardioPlan, day: number | null, monday = W, id = 'c1'): CardioPlan => {
  const out = moveIn(p, monday, id, day);
  if (!out) throw new Error('not moved');
  return out;
};
const on = (p: CardioPlan, date: string, id = 'c1') => weekPlan({ plan: p, date }).sessions.find((s) => s.id === id);

describe('your own week: just this week on the new day, the next week back on the usual day', () => {
  it('Friday’s spin on Thursday this week, with its time; next week on Friday again', () => {
    const p = moved(own(), 4);
    expect(p.moved).toEqual([`${W}:c1:4`]);
    expect(p.fixed.find((s) => s.id === 'c1')?.day).toBe(5);
    expect(on(p, W)).toMatchObject({ day: 4, date: addD(W, 3), at: '18:30' });
    expect(on(p, addD(W, 7))).toMatchObject({ day: 5, date: addD(FRI, 7) });
    // The week before is as it was.
    expect(on(p, addD(W, -7))).toMatchObject({ day: 5, date: addD(FRI, -7) });
  });
  it('moved onto a day another set session holds that week: left on its usual day (never two in a day)', () => {
    const p = { ...own(), moved: [`${W}:c1:3`] };
    expect(on(p, W)).toMatchObject({ day: 5 });
    expect(weekPlan({ plan: p, date: W }).sessions.filter((s) => s.day === 3)).toHaveLength(1);
  });
  it('two set sessions swapped for the week: each on the other’s day', () => {
    const p = moved(moved(own(), 3), 5, W, 'c2');
    expect(on(p, W)?.day).toBe(3);
    expect(on(p, W, 'c2')?.day).toBe(5);
  });
});

describe('a suggested week: the class on its new day before the rules run', () => {
  it('Wednesday this week: no suggestion that day, none hard next to it; next week Friday again', () => {
    const p = moved(suggested(), 3),
      w = weekPlan({ plan: p, date: W });
    expect(on(p, W)).toMatchObject({ day: 3, fixed: true });
    expect(w.sessions.filter((s) => s.day === 3)).toHaveLength(1);
    // Spin is hard: the rules keep any key session off Tuesday and Thursday that week.
    expect(w.sessions.filter((s) => s.key && s.id !== 'c1' && (s.day === 2 || s.day === 4))).toEqual([]);
    expect(on(p, addD(W, 7))?.day).toBe(5);
    expect(weekPlan({ plan: p, date: addD(W, 7) }).sessions).toEqual(
      weekPlan({ plan: suggested(), date: addD(W, 7) }).sessions,
    );
  });
});

describe('days you can train: the class’s day this week is the one it is on', () => {
  it('Friday was on only for the class: moved to Wednesday, nothing suggested on Friday that week', () => {
    const p = suggested({ days: [1, 2, 4, 6], perWeek: 5 }),
      w = weekPlan({ plan: moved(p, 3, addD(W, 7)), date: addD(W, 7) });
    expect(w.sessions.filter((s) => s.day === 5)).toEqual([]);
    expect(w.sessions.find((s) => s.id === 'c1')?.day).toBe(3);
  });
});

describe('a goal plan: your other sessions move round its runs', () => {
  const G: Goal = { dist: 'half', date: addD(MON, 7 * 12 + 6), days: [2, 4, 6], longDay: 6, from: 60, start: MON };
  const goal = (): CardioPlan => ({ ...own({ fixed: [SPIN] }), goal: G });
  it('spin on Monday this week; onto a run’s day it stays on Friday', () => {
    expect(on(moved(goal(), 1), W)?.day).toBe(1);
    expect(on(moved(goal(), 1), addD(W, 7))?.day).toBe(5);
    const onRun = { ...goal(), moved: [`${W}:c1:4`] };
    expect(on(onRun, W)?.day).toBe(5);
    expect(weekPlan({ plan: onRun, date: W }).sessions.filter((s) => s.day === 4)).toHaveLength(1);
  });
});

describe('moveIn: one move per session per week; its usual day takes it away', () => {
  it('a second move replaces the first; Back to Friday (or null) takes it away', () => {
    const p = moved(moved(own(), 4), 6);
    expect(p.moved).toEqual([`${W}:c1:6`]);
    expect(moved(p, 5).moved).toBeUndefined();
    expect(moved(p, null).moved).toBeUndefined();
    // Another week's move stays.
    const two = moved(moved(own(), 4, addD(W, -7)), 6);
    expect(moved(two, null).moved).toEqual([`${addD(W, -7)}:c1:4`]);
  });
  it('not a set session, or not a weekday: null', () => {
    expect(moveIn(own(), W, 'c9', 4)).toBeNull();
    expect(moveIn(own({ fixed: [{ ...SPIN, any: true }] }), W, 'c1', 4)).toBeNull();
    expect(moveIn(own(), W, 'c1', 7)).toBeNull();
  });
});

describe('the cleaner', () => {
  it('stored and read back as it was', () => {
    const p = moved(own(), 4);
    expect(cleanCardio(JSON.parse(JSON.stringify(p)))).toEqual(p);
  });
  it('well formed, a set session’s id, a weekday 0 to 6, one per session per week (the last given)', () => {
    const c = cleanCardio({
      ...own({ fixed: [SPIN, INTS, S({ id: 'c3', act: 'cycle', day: 1, any: true })] }),
      moved: [
        `${W}:c1:4`,
        'nope',
        `${W}:c9:4`,
        `${W}:c1:7`,
        `${W}:c3:2`,
        '2026-02-30:c1:3',
        `${W}:c1:-1`,
        `${W}:c1:2`,
        `${W}:c2:1`,
        42,
      ],
    });
    expect(c?.moved).toEqual([`${W}:c1:2`, `${W}:c2:1`]);
    expect(cleanCardio({ ...own(), moved: ['nope'] })?.moved).toBeUndefined();
  });
  it('a session removed takes its moves with it (its id may be used again)', () => {
    expect(removeFixed(moved(own(), 4), 'c1')?.moved).toBeUndefined();
  });
});

describe('a suggested week made your own: the class keeps its usual day, and this week’s move', () => {
  it('Friday as set, moved to Tuesday this week under its new id; the list is the usual week', () => {
    // A build week (the week before it is easier, which reads the week before that).
    const B = addD(W, 7);
    for (const wk of [W, B]) {
      const o = toOwn({ plan: moved(suggested(), 2, wk), date: wk }),
        spin = o.fixed.find((s) => s.act === 'class');
      expect(spin?.day, wk).toBe(5);
      expect(o.fixed.map((s) => s.day)).toEqual(toOwn({ plan: suggested(), date: wk }).fixed.map((s) => s.day));
      expect(o.moved).toEqual([`${wk}:${spin?.id}:2`]);
      expect(on(o, wk, spin?.id)?.day).toBe(2);
    }
  });
});

describe('moveDays: today to Sunday, a day with a session taken, a rule said', () => {
  it('Tuesday: Wednesday has the intervals; next to them and to Sunday’s legs it says so', () => {
    const p = own(),
      week = weekPlan({ plan: p, date: W }).sessions,
      spin = week.find((s) => s.id === 'c1');
    if (!spin) throw new Error('no spin');
    const days = moveDays(p, week, spin, [{ day: 0 }], addD(W, 1));
    expect(days.map((x) => [x.date, x.taken?.id ?? '', x.note ?? '', x.next?.id ?? ''])).toEqual([
      [addD(W, 1), '', 'day-before', 'c2'],
      [addD(W, 2), 'c2', '', ''],
      [addD(W, 3), '', 'day-after', 'c2'],
      [addD(W, 5), '', 'before-legs', ''],
      [addD(W, 6), '', 'legs-same-day', ''],
    ]);
  });
  it('your own week: an any-day session says nothing (it is placed round the rest each week)', () => {
    const ride = S({ id: 'c3', act: 'cycle', type: 'tempo', day: 1, any: true }),
      p = own({ fixed: [SPIN, ride] }),
      week = weekPlan({ plan: p, date: W }).sessions,
      spin = week.find((s) => s.id === 'c1'),
      at = week.find((s) => s.id === 'c3');
    if (!spin || !at) throw new Error('no week');
    const days = moveDays(p, week, spin, [], W);
    expect(days.filter((x) => x.next?.id === 'c3')).toEqual([]);
    expect(days.find((x) => x.date === at.date)?.taken?.id).toBe('c3');
  });
  it('an easy class: no rule to say; a walk never takes the day', () => {
    const yoga = { ...SPIN, cls: 'yoga' as const },
      p = own({ fixed: [yoga, INTS], extra: [{ id: 'e1', act: 'walk', type: 'easy', days: [6] }] }),
      week = weekPlan({ plan: p, date: W }).sessions,
      s = week.find((x) => x.id === 'c1');
    if (!s) throw new Error('no class');
    const days = moveDays(p, week, s, [{ day: 0 }], W);
    expect(days.filter((x) => x.note)).toEqual([]);
    expect(days.filter((x) => x.taken).map((x) => x.taken?.id)).toEqual(['c2']);
    expect(days.map((x) => x.date)).toContain(addD(W, 5));
  });
});
