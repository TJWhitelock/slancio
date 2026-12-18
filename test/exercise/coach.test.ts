// Phase K, trainer suggestions: cards worked out from the logged sets, never applied until accepted, dismissed ones
// staying away until something changes. Made-up data only.
import { describe, expect, it } from 'vitest';
import { allDays, cfg as appCfg, readDay } from '../../src/app/lib/docs.ts';
import { addD, wkStart } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import type { Cfg, Day, Exercise, SetLog } from '../../src/shared/model/types.ts';
import {
  LIGHTER_AFTER_WEEKS,
  cleanCoach,
  daysChanged,
  dismiss,
  emptyStore,
  lighterWeek,
  loadCoach,
  progression,
  saveCoach,
  seedLighter,
  smallestStep,
  stable,
  workWeight,
  stall,
  suggestions,
  swaps,
  undoAccept,
  undoKey,
  type Card,
  type CoachInput,
  type CoachStore,
} from '../../src/app/lib/coach.ts';
import {
  defaultGoals,
  finishWith,
  fromLegacy,
  keepEndDate,
  noThanks,
  setDated,
  setOngoing,
  type Goals,
} from '../../src/app/lib/goals.ts';
import * as h from '../../src/shared/model/history.ts';
import { MON, useDocs } from '../fixtures.ts';

const ex = (id: string, n: string, step: number, o: Partial<Exercise> = {}): Exercise => ({
  id,
  n,
  sets: 3,
  lo: 6,
  hi: 10,
  w: null,
  step,
  ...o,
});
function plan(tweak: (c: Cfg) => void = () => {}): Cfg {
  const c = defaultCfg();
  c.settings.start = MON;
  c.workouts = {
    a: {
      name: 'Day A',
      lower: true,
      mins: 45,
      items: [
        ex('squat', 'Back squat', 2.5),
        ex('bench', 'Bench press', 2.5),
        ex('dbpress', 'Seated dumbbell overhead press', 2, { lo: 8, hi: 12 }),
        ex('legpress', 'Leg press', 5, { lo: 8, hi: 12 }),
        ex('latpull', 'Lat pulldown', 2.5, { lo: 8, hi: 12 }),
        ex('plank', 'Plank', 0, { u: 'sec', lo: 30, hi: 45 }),
      ],
    },
  };
  c.order = ['a'];
  c.retired = {};
  c.settings.track = { ...c.settings.track, train: true };
  c.settings.taper = false;
  tweak(c);
  return c;
}
const sets = (w: number, ...reps: number[]): SetLog[] => reps.map((r) => ({ w, r }));
/** Days of logged sessions: each entry is [date, sets by exercise]. */
function log(entries: [string, Record<string, SetLog[]>][]): Record<string, Day> {
  return Object.fromEntries(entries.map(([d, s]) => [d, { gym: { choice: 'a', done: true, sets: s } }]));
}
function input(c: Cfg, days: Record<string, Day>, today: string, o: Partial<CoachInput> = {}): CoachInput {
  return {
    cfg: c,
    days: Object.keys(days),
    dayOf: (d) => days[d],
    today,
    store: emptyStore(),
    ...o,
  };
}
function freeze<T>(o: T): T {
  if (o && typeof o === 'object') {
    for (const v of Object.values(o)) freeze(v);
    Object.freeze(o);
  }
  return o;
}
const D = (n: number): string => addD(MON, n);
/** A session every Monday and Thursday for seven weeks from MON, a little heavier each week. */
function sevenWeeks(): Record<string, Day> {
  const out: [string, Record<string, SetLog[]>][] = [];
  for (let w = 0; w < 7; w++) for (const k of [0, 3]) out.push([D(w * 7 + k), { squat: sets(60 + w * 2.5, 8, 8, 8) }]);
  return log(out);
}
/** A twelve-week plan with a lighter week 2, set at its start, finished and carried on ongoing. */
function finished(): Goals {
  const g = setDated(
    defaultGoals(),
    'training',
    { start: MON, end: D(83), phases: { settleIn: 0, lighter: [2] } },
    MON,
  );
  if (!g.ok) throw new Error(g.problem);
  const f = finishWith(g.goals, 'training', 'ongoing', D(90));
  if (!f.ok) throw new Error(f.problem);
  return f.goals;
}
/** Stands in for Phase I's withHistory where the history itself isn't under test. */
const keep = (_prev: Cfg, next: Cfg): Cfg => next;
const accept = (card: Card | undefined, c: Cfg, store: CoachStore, today: string) => {
  if (!card) throw new Error('no card');
  const r = card.accept({ cfg: c, store, today, record: keep });
  if (!r.ok) throw new Error(r.problem);
  return r;
};

describe('progression: every set at the top of the range two sessions running', () => {
  const two = log([
    [D(0), { squat: sets(60, 10, 10, 10), bench: sets(50, 10, 10, 9), dbpress: sets(14, 12, 12, 12) }],
    [D(3), { squat: sets(60, 10, 10, 11), bench: sets(50, 10, 10, 10), dbpress: sets(14, 12, 12, 12) }],
  ]);
  it('suggests the smallest step: 2.5 kg on a lower-body barbell lift, the next dumbbell', () => {
    const cards = progression(input(plan(), two, D(4)));
    expect(cards.map((c) => c.id)).toEqual(['progression:squat', 'progression:dbpress']);
    expect(cards[0]?.kind).toBe('progression');
    expect(cards[0]?.body).toContain('62.5 kg');
    expect(cards[1]?.body).toContain('16 kg');
  });
  it('each exercise goes up by its own step: 5 kg on a 5 kg leg press stack', () => {
    const d = log([
      [D(0), { legpress: sets(100, 12, 12, 12), bench: sets(50, 10, 10, 10) }],
      [D(3), { legpress: sets(100, 12, 12, 12), bench: sets(50, 10, 10, 10) }],
    ]);
    const cards = progression(input(plan(), d, D(4)));
    expect(cards.find((c) => c.id === 'progression:legpress')?.body).toContain('105 kg');
    expect(cards.find((c) => c.id === 'progression:bench')?.body).toContain('52.5 kg');
    const small = progression(
      input(
        plan((c) => {
          const e = c.workouts.a?.items[1];
          if (e) e.step = 0.5;
        }),
        d,
        D(4),
      ),
    );
    expect(small.find((c) => c.id === 'progression:bench')?.body).toContain('50.5 kg');
  });
  it('a lower-body barbell lift goes up by its own step too', () => {
    const d = log([
      [D(0), { squat: sets(100, 10, 10, 10) }],
      [D(3), { squat: sets(100, 10, 10, 10) }],
    ]);
    const c = plan((x) => {
      const e = x.workouts.a?.items[0];
      if (e) e.step = 1;
    });
    expect(progression(input(c, d, D(4)))[0]?.body).toContain('101 kg');
  });
  it('with no step in the data, a sensible step for the equipment', () => {
    expect(smallestStep(ex('x', 'Dumbbell shrug', 0))).toBe(2);
    expect(smallestStep(ex('x', 'Kettlebell swing', 0))).toBe(4);
    expect(smallestStep(ex('x', 'Cable curl', 0))).toBe(5);
    expect(smallestStep(ex('x', 'Chest press machine', Number.NaN))).toBe(5);
    expect(smallestStep(ex('x', 'Barbell row', 0))).toBe(2.5);
    expect(smallestStep(ex('x', 'Barbell row', 1.25))).toBe(1.25);
    // A weight logged on an exercise with no step gets a card at the equipment's step.
    const c = plan((x) => x.workouts.a?.items.push(ex('shrug', 'Dumbbell shrug', 0)));
    const d = log([
      [D(0), { shrug: sets(20, 10, 10, 10) }],
      [D(3), { shrug: sets(20, 10, 10, 10) }],
    ]);
    expect(progression(input(c, d, D(4)))[0]?.body).toContain('22 kg');
  });
  it('nothing for assisted exercises, where more weight makes it easier', () => {
    const c = plan((x) => x.workouts.a?.items.push(ex('dip', 'Assisted dip', 0)));
    const d = log([
      [D(0), { dip: sets(20, 10, 10, 10) }],
      [D(3), { dip: sets(20, 10, 10, 10) }],
    ]);
    expect(progression(input(c, d, D(4)))).toEqual([]);
  });
  it('warm-up sets don’t block it, and back-off sets don’t bring it: it needs the planned sets at the top weight', () => {
    const warm = log([
      [D(0), { squat: [{ w: 40, r: 5 }, ...sets(60, 10, 10, 10)] }],
      [D(3), { squat: [{ w: 40, r: 5 }, ...sets(60, 10, 10, 10)] }],
    ]);
    expect(progression(input(plan(), warm, D(4))).map((c) => c.id)).toEqual(['progression:squat']);
    const backoff = log([
      [D(0), { squat: [...sets(60, 10), ...sets(50, 12, 12)] }],
      [D(3), { squat: [...sets(60, 10), ...sets(50, 12, 12)] }],
    ]);
    expect(progression(input(plan(), backoff, D(4)))).toEqual([]);
  });
  it('a dumbbell jump over 10% suggests more reps or a slower lowering first', () => {
    const d = log([
      [D(0), { dbpress: sets(8, 12, 12, 12) }],
      [D(3), { dbpress: sets(8, 12, 12, 12) }],
    ]);
    expect(progression(input(plan(), d, D(4)))[0]?.body).toMatch(/three-second lowering/);
  });
  it('a jump over a quarter of the weight (a step set by hand) suggests no new weight: more reps or a set first (K-int r1a #9)', () => {
    const c = plan((x) => {
      const e = x.workouts.a?.items[0];
      if (e) e.step = 20;
    });
    const d = log([
      [D(0), { squat: sets(40, 10, 10, 10) }],
      [D(3), { squat: sets(40, 10, 10, 10) }],
    ]);
    const [card] = progression(input(c, d, D(4)));
    expect(card?.note).toBe(true);
    expect(card?.body).not.toContain('60 kg');
    expect(card?.body).toMatch(/add a set, two or three more reps, or a slow three-second lowering/);
    // Nothing to accept: it only notes it, and a weight is never set by it.
    const r = card?.accept({ cfg: c, store: emptyStore(), today: D(4), record: keep });
    expect(r?.ok).toBe(false);
  });
  it('not after one session, not with a set short, not with fewer sets, not at a new weight', () => {
    const one = log([[D(3), { squat: sets(60, 10, 10, 10) }]]);
    expect(progression(input(plan(), one, D(4)))).toEqual([]);
    const short = log([
      [D(0), { squat: sets(60, 10, 10, 10) }],
      [D(3), { squat: sets(60, 10, 9, 10) }],
    ]);
    expect(progression(input(plan(), short, D(4)))).toEqual([]);
    const fewer = log([
      [D(0), { squat: sets(60, 10, 10, 10) }],
      [D(3), { squat: sets(60, 10, 10) }],
    ]);
    expect(progression(input(plan(), fewer, D(4)))).toEqual([]);
    const moved = log([
      [D(0), { squat: sets(57.5, 10, 10, 10) }],
      [D(3), { squat: sets(60, 10, 10, 10) }],
    ]);
    expect(progression(input(plan(), moved, D(4)))).toEqual([]);
  });
  it('nothing for timed holds or bodyweight exercises', () => {
    const d = log([
      [D(0), { plank: sets(0, 45, 45, 45) }],
      [D(3), { plank: sets(0, 45, 45, 45) }],
    ]);
    expect(progression(input(plan(), d, D(4)))).toEqual([]);
  });
  it('holds in the exam fortnight and in a lighter week', () => {
    const exam = plan((c) => {
      c.settings.taper = true;
      c.settings.exam = D(10);
    });
    expect(progression(input(exam, two, D(4)))).toEqual([]);
    const store = { ...emptyStore(), lighter: [wkStart(D(4))] };
    expect(progression(input(plan(), two, D(4), { store }))).toEqual([]);
  });
  it('holds in the plan’s own lighter week; a finished plan’s past lighter weeks are left out of stalls', () => {
    const g = setDated(defaultGoals(), 'training', { start: MON, end: D(26 * 7 - 1) }, MON);
    if (!g.ok) throw new Error(g.problem);
    const top = log([
      [D(50), { squat: sets(60, 10, 10, 10) }],
      [D(52), { squat: sets(60, 10, 10, 10) }],
    ]);
    // Week 9 (from D(56)) is the plan's lighter week.
    expect(progression(input(plan(), top, D(57)))).toHaveLength(1);
    expect(progression(input(plan(), top, D(57), { goals: g.goals }))).toEqual([]);
    const fin = finished();
    const d = log([
      [D(0), { squat: sets(80, 8, 8, 8) }],
      [D(3), { squat: sets(80, 8, 8, 8) }],
      [D(7), { squat: sets(80, 8, 8) }],
      [D(10), { squat: sets(80, 8, 8) }],
      [D(14), { squat: sets(80, 8, 8, 8) }],
    ]);
    expect(stall(input(plan(), d, D(120)))).toHaveLength(1);
    expect(stall(input(plan(), d, D(120), { goals: fin }))).toEqual([]);
  });
  it('sessions in a lighter week or the exam fortnight say nothing about progress, even at full sets', () => {
    const top = (n: number): [string, Record<string, SetLog[]>] => [D(n), { squat: sets(60, 10, 10, 10) }];
    // Accepted lighter week (from D(14)), then the next week.
    const store = { ...emptyStore(), lighter: [D(14)] };
    expect(progression(input(plan(), log([top(0), top(14)]), D(21)))).toHaveLength(1);
    expect(progression(input(plan(), log([top(0), top(14)]), D(21), { store }))).toEqual([]);
    // The exam fortnight (exam on D(20)), looked at after the exam.
    const exam = plan((c) => {
      c.settings.taper = true;
      c.settings.exam = D(20);
    });
    expect(progression(input(exam, log([top(7), top(10)]), D(21)))).toEqual([]);
    // A finished plan's lighter week (week 2), looked at long after.
    const fin = finished();
    expect(progression(input(plan(), log([top(7), top(10)]), D(120)))).toHaveLength(1);
    expect(progression(input(plan(), log([top(7), top(10)]), D(120), { goals: fin }))).toEqual([]);
  });
  it('accepted on the day of the last session, the card waits for the next one', () => {
    const two = log([
      [D(0), { squat: sets(60, 10, 10, 10) }],
      [D(3), { squat: sets(60, 10, 10, 10) }],
    ]);
    const [card] = progression(input(plan(), two, D(3)));
    const r = accept(card, plan(), emptyStore(), D(3));
    expect(progression(input(plan(), two, D(3), { store: r.store }))).toEqual([]);
  });
  it('the exam fortnight is the 14 days up to the exam', () => {
    const two = log([
      [D(0), { squat: sets(60, 10, 10, 10) }],
      [D(3), { squat: sets(60, 10, 10, 10) }],
    ]);
    const exam = (n: number) =>
      plan((c) => {
        c.settings.taper = true;
        c.settings.exam = D(4 + n);
      });
    expect(progression(input(exam(13), two, D(4)))).toEqual([]);
    expect(progression(input(exam(14), two, D(4)))).toHaveLength(1);
  });
  it('accepting sets the next weight; nothing changes until then; undo puts it back', () => {
    const c = freeze(plan()),
      i = freeze(input(c, two, D(4)));
    const cards = progression(i);
    expect(i.store).toEqual(emptyStore());
    const r = accept(cards[0], c, i.store, D(4));
    expect(r.store.next.squat).toEqual({ w: 62.5, on: D(4) });
    expect(r.cfg).toEqual(c);
    expect(r.touches).toEqual({ cfg: false, store: true });
    expect(undoAccept({ cfg: r.cfg, store: r.store }, r.undo)).toEqual({ cfg: c, store: emptyStore() });
    // Once accepted, the card waits for the next session.
    expect(progression(input(c, two, D(5), { store: r.store })).map((x) => x.id)).toEqual(['progression:dbpress']);
  });
});

describe('the working weight: the heaviest with at least half the planned sets', () => {
  it('ignores a top single, ramp-up sets and back-off sets', () => {
    const w = (...xs: number[]) => xs.map((x) => ({ w: x, r: 8 }));
    expect(workWeight(w(70, 60, 60, 60), 3, 6)).toBe(60);
    expect(workWeight(w(40, 50, 60, 60, 60), 3, 6)).toBe(60);
    expect(workWeight(w(60, 60, 60, 50, 50), 3, 6)).toBe(60);
    expect(workWeight(w(60, 60, 50), 3, 6)).toBe(60);
    expect(workWeight(w(60, 50, 50), 3, 6)).toBe(50);
    expect(workWeight(w(70, 60, 60, 60, 60), 5, 6)).toBe(60);
    // No weight with enough sets: the one with the most, the heavier on a tie.
    expect(workWeight(w(50, 55, 60), 3, 6)).toBe(60);
    expect(workWeight(w(50, 55, 55, 60), 6, 6)).toBe(55);
  });
  it('sets below the bottom of the rep range don’t count, unless none reach it', () => {
    const s = (w: number, ...r: number[]) => r.map((x) => ({ w, r: x }));
    // Two top singles with three planned sets: the working weight is still the 8s.
    expect(workWeight([...s(70, 1, 1), ...s(60, 8, 8, 8)], 3, 6)).toBe(60);
    expect(workWeight([...s(100, 2, 2), ...s(85, 6, 6, 6, 6)], 4, 6)).toBe(85);
    // Nothing reaches the range: every set counts.
    expect(workWeight([...s(70, 3, 3), ...s(60, 4)], 3, 6)).toBe(70);
  });
  it('a top single doesn’t stop progression at the working weight', () => {
    const d = log([
      [D(0), { squat: [{ w: 70, r: 1 }, ...sets(60, 10, 10, 10)] }],
      [D(3), { squat: [{ w: 70, r: 1 }, ...sets(60, 10, 10, 10)] }],
    ]);
    const [card] = progression(input(plan(), d, D(4)));
    expect(card?.body).toContain('at 60 kg');
    expect(card?.body).toContain('try 62.5 kg');
  });
  it('ramped sets: the working weight is the one with the work', () => {
    const d = log([
      [D(0), { squat: [...sets(40, 10), ...sets(50, 5), ...sets(60, 10, 10, 10)] }],
      [D(3), { squat: [...sets(40, 10), ...sets(50, 5), ...sets(60, 10, 10, 10)] }],
    ]);
    expect(progression(input(plan(), d, D(4)))[0]?.body).toContain('try 62.5 kg');
  });
  it('a stall with a top single drops from the working weight, not the single', () => {
    const top = (n: number): [string, Record<string, SetLog[]>] => [
      D(n),
      { squat: [{ w: 70, r: 1 }, ...sets(60, 8, 8, 8)] },
    ];
    const [card] = stall(input(plan(), log([top(0), top(2), top(4), top(6)]), D(7)));
    expect(card?.body).toContain('stayed at 60 kg');
    expect(card?.body).toContain('Drop to 55 kg');
  });
  it('any set at the working weight short of the top blocks progression', () => {
    const d = log([
      [D(0), { squat: sets(60, 10, 6, 10, 10) }],
      [D(3), { squat: sets(60, 10, 10, 10) }],
    ]);
    expect(progression(input(plan(), d, D(4)))).toEqual([]);
    const extra = log([
      [D(0), { squat: sets(60, 10, 10, 10, 6) }],
      [D(3), { squat: sets(60, 10, 10, 10) }],
    ]);
    expect(progression(input(plan(), extra, D(4)))).toEqual([]);
  });
});

describe('stall: no better reps or load for 3 sessions', () => {
  const stuck = log([
    [D(0), { squat: sets(80, 8, 8, 8) }],
    [D(3), { squat: sets(80, 8, 8, 8) }],
    [D(7), { squat: sets(80, 8, 8, 7) }],
    [D(10), { squat: sets(80, 8, 8, 8) }],
  ]);
  it('suggests dropping about 10%, to a weight the step allows', () => {
    const cards = stall(input(plan(), stuck, D(11)));
    expect(cards.map((c) => c.id)).toEqual(['stall:squat']);
    expect(cards[0]?.body).toContain('72.5 kg');
    expect(cards[0]?.body).toMatch(/9% lighter/);
    const r = accept(cards[0], plan(), emptyStore(), D(11));
    expect(r.store.next.squat).toEqual({ w: 72.5, on: D(11) });
  });
  it('any improvement in reps or load in the three means no stall', () => {
    const better = log([
      [D(0), { squat: sets(80, 8, 8, 8) }],
      [D(3), { squat: sets(80, 8, 8, 8) }],
      [D(7), { squat: sets(80, 8, 8, 7) }],
      [D(10), { squat: sets(80, 8, 8, 9) }],
    ]);
    expect(stall(input(plan(), better, D(11)))).toEqual([]);
    const heavier = log([
      [D(0), { squat: sets(80, 8, 8, 8) }],
      [D(3), { squat: sets(80, 8, 8, 8) }],
      [D(7), { squat: sets(82.5, 6, 6, 6) }],
      [D(10), { squat: sets(80, 8, 8, 8) }],
    ]);
    expect(stall(input(plan(), heavier, D(11)))).toEqual([]);
  });
  it('a lift at the top of its range is progressing, not stalled', () => {
    const top = log([
      [D(0), { squat: sets(60, 10, 10, 10) }],
      [D(3), { squat: sets(60, 10, 10, 10) }],
      [D(7), { squat: sets(60, 10, 10, 10) }],
      [D(10), { squat: sets(60, 10, 10, 10) }],
    ]);
    expect(stall(input(plan(), top, D(11)))).toEqual([]);
    expect(progression(input(plan(), top, D(11))).map((c) => c.id)).toEqual(['progression:squat']);
  });
  it('three sessions with no improvement on the one before them: four in all; three are not enough', () => {
    const four = log([
      [D(0), { squat: sets(80, 8, 8, 8) }],
      [D(3), { squat: sets(80, 8, 8, 7) }],
      [D(7), { squat: sets(80, 8, 8, 8) }],
      [D(10), { squat: sets(80, 8, 8, 8) }],
    ]);
    expect(stall(input(plan(), four, D(11))).map((c) => c.id)).toEqual(['stall:squat']);
    const three = log([
      [D(0), { squat: sets(80, 8, 8, 8) }],
      [D(3), { squat: sets(80, 8, 8, 7) }],
      [D(7), { squat: sets(80, 8, 8, 8) }],
    ]);
    expect(stall(input(plan(), three, D(8)))).toEqual([]);
  });
  it('after an accepted drop, the next session at the new weight is not a stall', () => {
    const flat = log([
      [D(0), { squat: sets(60, 8, 8, 8) }],
      [D(3), { squat: sets(60, 8, 8, 8) }],
      [D(7), { squat: sets(60, 8, 8, 8) }],
      [D(10), { squat: sets(60, 8, 8, 8) }],
    ]);
    const card = stall(input(plan(), flat, D(11)))[0];
    expect(card?.body).toContain('Drop to 55 kg');
    const r = accept(card, plan(), emptyStore(), D(11));
    const more = { ...flat, ...log([[D(14), { squat: sets(55, 8, 8, 8) }]]) };
    expect(stall(input(plan(), more, D(15), { store: r.store }))).toEqual([]);
    // The same with no accepted weight: a drop the person chose is building back, not a stall.
    expect(stall(input(plan(), more, D(15)))).toEqual([]);
  });
  it('a session on the day a weight was accepted came before it, so it doesn’t count', () => {
    const flat = log([
      [D(0), { squat: sets(80, 8, 8, 8) }],
      [D(3), { squat: sets(80, 8, 8, 8) }],
      [D(7), { squat: sets(80, 8, 8, 8) }],
      [D(10), { squat: sets(80, 8, 8, 8) }],
      [D(14), { squat: sets(80, 8, 8, 8) }],
      [D(17), { squat: sets(80, 8, 8, 8) }],
      [D(21), { squat: sets(80, 8, 8, 8) }],
    ]);
    const store = { ...emptyStore(), next: { squat: { w: 80, on: D(10) } } };
    expect(stall(input(plan(), flat, D(22), { store }))).toEqual([]);
  });
  it('only sessions after an accepted weight count', () => {
    const flat = log([
      [D(0), { squat: sets(80, 8, 8, 8) }],
      [D(3), { squat: sets(80, 8, 8, 8) }],
      [D(7), { squat: sets(80, 8, 8, 8) }],
      [D(10), { squat: sets(80, 8, 8, 8) }],
      [D(14), { squat: sets(80, 8, 8, 8) }],
    ]);
    const store = { ...emptyStore(), next: { squat: { w: 80, on: D(10) } } };
    expect(stall(input(plan(), flat, D(15), { store }))).toEqual([]);
    expect(stall(input(plan(), flat, D(15))).map((c) => c.id)).toEqual(['stall:squat']);
  });
  it('lighter and exam weeks are not stalls: their sessions are left out, and nothing is said while holding', () => {
    const d = log([
      [D(0), { squat: sets(80, 8, 8, 8) }],
      [D(3), { squat: sets(80, 8, 8, 8) }],
      [D(7), { squat: sets(80, 8, 8) }],
      [D(10), { squat: sets(80, 8, 8) }],
      [D(14), { squat: sets(80, 8, 8, 8) }],
    ]);
    const store = { ...emptyStore(), lighter: [D(7)] };
    expect(stall(input(plan(), d, D(15)))).toHaveLength(1);
    expect(stall(input(plan(), d, D(15), { store }))).toEqual([]);
    // The exam fortnight: sessions in it are left out too.
    const exam = plan((c) => {
      c.settings.taper = true;
      c.settings.exam = D(20);
    });
    expect(stall(input(exam, d, D(15)))).toEqual([]);
    const exam2 = plan((c) => {
      c.settings.taper = true;
      c.settings.exam = D(13);
    });
    expect(stall(input(exam2, d, D(15)))).toEqual([]);
    // While a lighter week is on, no stall card, and no early lighter week from them.
    const flat = log([
      [D(0), { squat: sets(80, 8, 8, 8), bench: sets(60, 8, 8, 8) }],
      [D(3), { squat: sets(80, 8, 8, 8), bench: sets(60, 8, 8, 8) }],
      [D(7), { squat: sets(80, 8, 8, 8), bench: sets(60, 8, 8, 8) }],
      [D(10), { squat: sets(80, 8, 8, 8), bench: sets(60, 8, 8, 8) }],
    ]);
    const now = { ...emptyStore(), lighter: [D(14)] };
    expect(stall(input(plan(), flat, D(15)))).toHaveLength(2);
    expect(stall(input(plan(), flat, D(15), { store: now }))).toEqual([]);
  });
  it('after a lighter week the count starts again: no drop and no lighter week straight after one', () => {
    const store = { ...emptyStore(), lighter: [D(14)] };
    const b = { squat: sets(60, 8, 8, 8), bench: sets(50, 8, 8, 8) },
      h = { squat: sets(60, 8), bench: sets(50, 8) };
    const d = log([
      [D(0), b],
      [D(3), b],
      [D(7), b],
      [D(14), h],
      [D(17), h],
      [D(21), b],
    ]);
    expect(stall(input(plan(), d, D(22), { store }))).toEqual([]);
    expect(lighterWeek(input(plan(), d, D(22), { store }))).toEqual([]);
    // Three more flat sessions after it: a stall again.
    const more = {
      ...d,
      ...log([
        [D(24), b],
        [D(28), b],
        [D(31), b],
      ]),
    };
    expect(stall(input(plan(), more, D(32), { store }))).toHaveLength(2);
  });
  it('after an exam with the taper on, the count starts again too', () => {
    const d = log([
      [D(0), { squat: sets(80, 8, 8, 8) }],
      [D(3), { squat: sets(80, 8, 8, 8) }],
      [D(7), { squat: sets(80, 8, 8, 8) }],
      [D(10), { squat: sets(80, 8, 8, 8) }],
      [D(31), { squat: sets(80, 8, 8, 8) }],
    ]);
    const exam = plan((c) => {
      c.settings.taper = true;
      c.settings.exam = D(30);
    });
    expect(stall(input(plan(), d, D(32)))).toHaveLength(1);
    expect(stall(input(exam, d, D(32)))).toEqual([]);
  });
  it('the exam taper counts as a lighter week: no lighter-week card straight after the exam', () => {
    const exam = D(7 * 8 + 2);
    const e: [string, Record<string, SetLog[]>][] = [];
    for (let w = 0; w < 10; w++) for (const k of [0, 3]) e.push([D(w * 7 + k), { squat: sets(60 + w * 2.5, 8, 8, 8) }]);
    const taper = plan((c) => {
      c.settings.taper = true;
      c.settings.exam = exam;
    });
    expect(lighterWeek(input(plan(), log(e), addD(exam, 1)))).toHaveLength(1);
    expect(lighterWeek(input(taper, log(e), addD(exam, 1)))).toEqual([]);
  });
  it('a taper week is one with four or more days in the exam fortnight', () => {
    // Exam on a Thursday (D(59)): its week has four days in the fortnight, so it is the last taper week, and the
    // count restarts after it. Five weeks later the count is five: no card yet.
    const e: [string, Record<string, SetLog[]>][] = [];
    for (let w = 0; w < 15; w++) for (const k of [0, 3]) e.push([D(w * 7 + k), { squat: sets(60 + w * 2.5, 8, 8, 8) }]);
    const taper = plan((c) => {
      c.settings.taper = true;
      c.settings.exam = D(59);
    });
    expect(lighterWeek(input(taper, log(e), D(98)))).toEqual([]);
    const [card] = lighterWeek(input(taper, log(e), D(105)));
    expect(card?.body).toMatch(/six weeks/);
  });
  it('an exam on a Wednesday: its own week has three days in the fortnight, so it isn’t a taper week', () => {
    const e: [string, Record<string, SetLog[]>][] = [];
    for (let w = 0; w < 15; w++) for (const k of [0, 3]) e.push([D(w * 7 + k), { squat: sets(60 + w * 2.5, 8, 8, 8) }]);
    const taper = plan((c) => {
      c.settings.taper = true;
      c.settings.exam = D(58);
    });
    // The last taper week is D(49)'s, so the count restarts on D(56): six weeks by D(98).
    const [card] = lighterWeek(input(taper, log(e), D(98)));
    expect(card?.body).toMatch(/six weeks/);
  });
  it('stalls bring a lighter week only from three weeks after the last one', () => {
    const store = { ...emptyStore(), lighter: [D(0)] };
    const flat = { squat: sets(80, 8, 8, 8), bench: sets(60, 8, 8, 8) };
    const e: [string, Record<string, SetLog[]>][] = [7, 10, 14, 17, 21, 24].map((k) => [D(k), flat]);
    // Two weeks on: the lifts have stalled, but no lighter week yet.
    const two = log(e.filter(([d]) => d < D(21)));
    expect(stall(input(plan(), two, D(21), { store }))).toHaveLength(2);
    expect(lighterWeek(input(plan(), two, D(21), { store, level: 'new' }))).toEqual([]);
    // Three weeks on: it comes.
    expect(lighterWeek(input(plan(), log(e), D(28), { store, level: 'new' }))).toHaveLength(1);
  });
  it('a goal set with a start in the past: its back-dated lighter weeks were never taken', () => {
    // Set on D(42), starting on MON with a lighter week 4 (D(21)) that never happened.
    const g = setDated(
      defaultGoals(),
      'training',
      { start: MON, end: D(20 * 7 - 1), phases: { settleIn: 0, lighter: [4] } },
      D(42),
    );
    if (!g.ok) throw new Error(g.problem);
    const [card] = lighterWeek(input(plan(), sevenWeeks(), D(49), { goals: g.goals }));
    expect(card?.body).toMatch(/seven weeks/);
  });
  it('a goal put away on the Monday of its lighter week: that week was never lighter', () => {
    const g = setDated(
      defaultGoals(),
      'training',
      { start: MON, end: D(20 * 7 - 1), phases: { settleIn: 0, lighter: [4] } },
      MON,
    );
    if (!g.ok) throw new Error(g.problem);
    const on = setOngoing(g.goals, 'training', D(21));
    if (!on.ok) throw new Error(on.problem);
    const [card] = lighterWeek(input(plan(), sevenWeeks(), D(49), { goals: on.goals }));
    expect(card?.body).toMatch(/seven weeks/);
    // Put away the day after: it was.
    const late = setOngoing(g.goals, 'training', D(22));
    if (!late.ok) throw new Error(late.problem);
    expect(lighterWeek(input(plan(), sevenWeeks(), D(49), { goals: late.goals }))).toEqual([]);
  });
  it('a goal switched to ongoing: its later lighter weeks never count as taken', () => {
    const g = setDated(defaultGoals(), 'training', { start: MON, end: D(26 * 7 - 1) }, MON);
    if (!g.ok) throw new Error(g.problem);
    // Stopped in week 7; the plan's lighter week 9 never happened.
    const on = setOngoing(g.goals, 'training', D(45));
    if (!on.ok) throw new Error(on.problem);
    const e: [string, Record<string, SetLog[]>][] = [];
    for (let w = 0; w < 15; w++) for (const k of [0, 3]) e.push([D(w * 7 + k), { squat: sets(60 + w * 2.5, 8, 8, 8) }]);
    const [card] = lighterWeek(input(plan(), log(e), D(105), { goals: on.goals }));
    expect(card?.body).toMatch(/fifteen weeks/);
    // Sessions in what would have been week 9 count towards a stall.
    const st = log([
      [D(49), { bench: sets(60, 8, 8, 8) }],
      [D(52), { bench: sets(60, 8, 8, 8) }],
      [D(56), { bench: sets(60, 8, 8, 8) }],
      [D(59), { bench: sets(60, 8, 8, 8) }],
      [D(63), { bench: sets(60, 8, 8, 8) }],
    ]);
    expect(stall(input(plan(), st, D(64), { goals: on.goals }))).toHaveLength(1);
  });
  it('when 10% is less than one step, it suggests rebuilding the reps at the same weight', () => {
    const d = log([
      [D(0), { dbpress: sets(6, 9, 9, 9) }],
      [D(3), { dbpress: sets(6, 9, 9, 9) }],
      [D(7), { dbpress: sets(6, 9, 9, 8) }],
      [D(10), { dbpress: sets(6, 9, 9, 9) }],
    ]);
    const card = stall(input(plan(), d, D(11)))[0];
    expect(card?.body).toMatch(/stay at 6 kg/i);
    expect(card?.body).toMatch(/from eight reps/);
    expect(card?.body).not.toMatch(/lighter\)/);
    const r = accept(card, plan(), emptyStore(), D(11));
    expect(r.store.next.dbpress).toEqual({ w: 6, on: D(11) });
  });
  it('building back up after a drop is not a stall', () => {
    const d = log([
      [D(0), { squat: sets(80, 8, 8, 8) }],
      [D(3), { squat: sets(80, 8, 8, 8) }],
      [D(7), { squat: sets(80, 8, 8, 8) }],
      [D(10), { squat: sets(72.5, 8, 8, 8) }],
      [D(14), { squat: sets(75, 8, 8, 8) }],
      [D(17), { squat: sets(77.5, 8, 8, 8) }],
    ]);
    expect(stall(input(plan(), d, D(18)))).toEqual([]);
  });
});

describe('lighter week', () => {
  /** A session every Monday and Thursday for `weeks` weeks from MON. */
  function weeksOf(weeks: number, skip: number[] = []): Record<string, Day> {
    const out: [string, Record<string, SetLog[]>][] = [];
    for (let w = 0; w < weeks; w++) {
      if (skip.includes(w)) continue;
      for (const k of [0, 3]) out.push([D(w * 7 + k), { squat: sets(60 + w * 2.5, 8, 8, 8) }]);
    }
    return log(out);
  }
  it(`due after ${LIGHTER_AFTER_WEEKS} weeks of training`, () => {
    expect(lighterWeek(input(plan(), weeksOf(5), D(35)))).toEqual([]);
    const cards = lighterWeek(input(plan(), weeksOf(6), D(42)));
    expect(cards.map((c) => c.kind)).toEqual(['lighter']);
    expect(cards[0]?.title).toBe('Make this week a lighter week');
    expect(cards[0]?.body).toMatch(/half the sets/);
  });
  it('next week when this week already has a session', () => {
    const d = { ...weeksOf(6), ...log([[D(42), { squat: sets(75, 8, 8, 8) }]]) };
    const cards = lighterWeek(input(plan(), d, D(43)));
    expect(cards[0]?.title).toBe('Make next week a lighter week');
    const r = accept(cards[0], plan(), emptyStore(), D(43));
    expect(r.store.lighter).toEqual([D(49)]);
  });
  it('a week with no training counts as a break, and so does an accepted lighter week', () => {
    expect(lighterWeek(input(plan(), weeksOf(8, [3]), D(56)))).toEqual([]);
    const store = { ...emptyStore(), lighter: [D(14)] };
    expect(lighterWeek(input(plan(), weeksOf(8), D(56), { store }))).toEqual([]);
  });
  it('not by time for new lifters, nor when the plan’s own lighter week comes within 8 weeks', () => {
    expect(lighterWeek(input(plan(), weeksOf(8), D(56), { level: 'new' }))).toEqual([]);
    const g = setDated(defaultGoals(), 'training', { start: MON, end: D(26 * 7 - 1) }, MON);
    if (!g.ok) throw new Error(g.problem);
    // Week 7 of the plan is not one of its lighter weeks (9 and 18), but the plan has them, so none by time.
    expect(lighterWeek(input(plan(), weeksOf(6), D(42)))).toHaveLength(1);
    expect(lighterWeek(input(plan(), weeksOf(6), D(42), { goals: g.goals }))).toEqual([]);
  });
  it('counts from the last lighter week, planned or taken', () => {
    // A plan with one lighter week, in week 4: the count starts again after it.
    const one: Goals = {
      ...defaultGoals(),
      training: { kind: 'dated', start: MON, end: D(20 * 7 - 1), phases: { settleIn: 0, lighter: [4] } },
    };
    expect(lighterWeek(input(plan(), weeksOf(7), D(49)))).toHaveLength(1);
    expect(lighterWeek(input(plan(), weeksOf(7), D(49), { goals: one }))).toEqual([]);
    expect(lighterWeek(input(plan(), weeksOf(10), D(70), { goals: one }))).toHaveLength(1);
    // A long kept plan whose lighter weeks are 17 weeks apart: the coach fills the gap.
    const c = defaultCfg();
    c.settings.start = MON;
    c.settings.weeks = 52;
    const kept = keepEndDate(fromLegacy(c, MON), MON);
    if (!kept.ok) throw new Error(kept.problem);
    expect(lighterWeek(input(plan(), weeksOf(6), D(42), { goals: kept.goals }))).toHaveLength(1);
    // Taken: an accepted lighter week restarts the count, as before.
    const store = { ...emptyStore(), lighter: [D(14)] };
    expect(lighterWeek(input(plan(), weeksOf(8), D(56), { store }))).toEqual([]);
  });
  it('an old plan’s past lighter weeks seed the store, so the count goes on from them', () => {
    const c = plan((x) => {
      x.settings.weeks = 26;
    });
    const goals = fromLegacy(c, D(84));
    const seeded = seedLighter(freeze(emptyStore()), goals);
    expect(seeded.lighter).toEqual([D(56)]);
    expect(lighterWeek(input(plan(), weeksOf(12), D(84)))).toHaveLength(1);
    expect(lighterWeek(input(plan(), weeksOf(12), D(84), { store: seeded }))).toEqual([]);
    // Seeding again, even weeks later (say after "No thanks"), adds nothing: only weeks up to the migration count.
    expect(seedLighter(seeded, goals)).toEqual(seeded);
    const no = noThanks(goals);
    if (!no.ok) throw new Error(no.problem);
    expect(seedLighter(seeded, no.goals).lighter).toEqual([D(56)]);
    expect(seedLighter(emptyStore(), fromLegacy(c, D(200))).lighter).toEqual([D(56), D(119)]);
    // Goals that were never migrated seed nothing.
    expect(seedLighter(emptyStore(), defaultGoals())).toEqual(emptyStore());
  });
  it('several lifts stalling together bring it early, even for new lifters, but not within three weeks', () => {
    const d = log([
      [D(0), { squat: sets(80, 8, 8, 8), bench: sets(60, 8, 8, 8) }],
      [D(7), { squat: sets(80, 8, 8, 8), bench: sets(60, 8, 8, 8) }],
      [D(14), { squat: sets(80, 8, 8, 7), bench: sets(60, 8, 8, 7) }],
      [D(21), { squat: sets(80, 8, 8, 8), bench: sets(60, 8, 8, 8) }],
    ]);
    const cards = lighterWeek(input(plan(), d, D(22), { level: 'new' }));
    expect(cards.map((c) => c.kind)).toEqual(['lighter']);
    expect(cards[0]?.body).toMatch(/Back squat and Bench press/);
    // The same stalls two weeks after a lighter week: not yet.
    const closer = log([
      [D(0), { squat: sets(80, 8, 8, 8), bench: sets(60, 8, 8, 8) }],
      [D(3), { squat: sets(80, 8, 8, 8), bench: sets(60, 8, 8, 8) }],
      [D(7), { squat: sets(80, 8, 8, 7), bench: sets(60, 8, 8, 7) }],
      [D(10), { squat: sets(80, 8, 8, 8), bench: sets(60, 8, 8, 8) }],
    ]);
    expect(stall(input(plan(), closer, D(11)))).toHaveLength(2);
    expect(lighterWeek(input(plan(), closer, D(11), { level: 'new' }))).toEqual([]);
  });
  it('dismissed, it stays away until it is overdue or more lifts stall', () => {
    const i = input(plan(), weeksOf(6), D(42));
    const card = lighterWeek(i)[0];
    if (!card) throw new Error('no card');
    const { store, undo } = dismiss(i.store, card);
    expect(undo).toEqual(emptyStore());
    expect(lighterWeek({ ...i, store })).toEqual([]);
    expect(lighterWeek(input(plan(), weeksOf(7), D(49), { store }))).toEqual([]);
    expect(lighterWeek(input(plan(), weeksOf(8), D(56), { store })).length).toBe(1);
  });
});

describe('swap an exercise', () => {
  it('when something hurts: stop and swap, see a GP or physio if it continues, and never a diagnosis', () => {
    const c = plan();
    const cards = swaps(input(c, {}, D(4), { hurts: ['squat', 'bench'] }));
    expect(cards.map((x) => x.id)).toEqual(['swap:squat', 'swap:bench']);
    for (const k of cards) {
      expect(k.body).toMatch(/\bStop\b/);
      expect(k.body).toMatch(/swap/i);
      expect(k.body).toMatch(/GP or physio/);
      expect(`${k.title} ${k.body}`).not.toMatch(
        /injur|strain|sprain|tear|torn|tendon|tendin|arthritis|diagnos|condition|damage|disc|inflam|pull(ed)? muscle/i,
      );
    }
    expect(cards[0]?.body).toContain('Goblet squat');
  });
  it('says the swap is from now on, and to see a GP or physio if the pain carries on; the Undo comes with the change, not the card (K-int r1a #3)', () => {
    const [hurt] = swaps(input(plan(), {}, D(4), { hurts: ['squat'] }));
    expect(hurt?.body).toBe(
      'Stop Back squat for today, and swap it for Goblet squat from now on. Goblet squat works the same muscles. If ' +
        'the pain carries on, see a GP or physio.',
    );
    const none = plan((x) => x.workouts.a?.items.push(ex('myown', 'My own move', 0)));
    const [left] = swaps(input(none, {}, D(4), { hurts: ['myown'] }));
    expect(left?.body).toMatch(/leave it out from now on\. /);
    expect(left?.body).toMatch(/If the pain carries on, see a GP or physio\.$/);
    const [avoid] = swaps(input(plan(), {}, D(4), { avoid: ['lat pulldown'] }));
    expect(avoid?.body).toMatch(/from now on; it works/);
    for (const c of [hurt, left, avoid]) expect(c?.body).not.toContain('Undo');
  });
  it('accepting replaces it in the workouts, keeps the sets and reps, retires the old name, and can be undone', () => {
    const c = freeze(plan());
    const card = swaps(input(c, {}, D(4), { hurts: ['squat'] }))[0];
    const r = accept(card, c, emptyStore(), D(4));
    const items = r.cfg.workouts.a?.items ?? [];
    expect(items[0]).toEqual({ id: 'gobletsquat', n: 'Goblet squat', sets: 3, lo: 6, hi: 10, w: null, step: 2 });
    expect(r.cfg.retired.squat).toEqual({ n: 'Back squat' });
    expect(r.touches).toEqual({ cfg: true, store: false });
    expect(undoAccept({ cfg: r.cfg, store: r.store }, r.undo)).toEqual({ cfg: c, store: emptyStore() });
  });
  it('with no alternative, the swap is leaving it out', () => {
    // An exercise added by hand isn't in the library, so it has no alternative.
    const c = plan((x) => x.workouts.a?.items.push(ex('myown', 'My own move', 0)));
    const card = swaps(input(c, {}, D(4), { hurts: ['myown'] }))[0];
    expect(card?.body).toMatch(/leave it out/);
    const r = accept(card, c, emptyStore(), D(4));
    expect(r.cfg.workouts.a?.items.map((e) => e.id)).not.toContain('myown');
  });
  it('for things to avoid, only when there is an alternative', () => {
    const mine = plan((x) => x.workouts.a?.items.push(ex('myown', 'My own move', 0)));
    const cards = swaps(input(mine, {}, D(4), { avoid: ['lat pulldown', 'my own move'] }));
    expect(cards.map((x) => x.id)).toEqual(['swap:latpull']);
    expect(cards[0]?.body).not.toMatch(/GP|physio|hurt/);
  });
  it('an exercise paired only by filling the same slot works similar muscles, not the same ones', () => {
    const home = plan((c) => {
      c.settings.progPlace = 'home';
      c.workouts.a?.items.push(ex('slrdl', 'Dumbbell single-leg Romanian deadlift (per leg)', 2));
    });
    const [card] = swaps(input(home, {}, D(4), { hurts: ['slrdl'] }));
    expect(card?.body).toContain('Dumbbell Romanian deadlift works similar muscles.');
    const [gym] = swaps(input(plan(), {}, D(4), { hurts: ['squat'] }));
    expect(gym?.body).toContain('works the same muscles');
  });
  it('refuses when the exercise has gone since', () => {
    const card = swaps(input(plan(), {}, D(4), { hurts: ['squat'] }))[0];
    const gone = plan((c) => {
      if (c.workouts.a) c.workouts.a.items = c.workouts.a.items.slice(1);
    });
    expect(card?.accept({ cfg: gone, store: emptyStore(), today: D(4), record: keep })).toMatchObject({
      ok: false,
      reason: 'changed',
    });
  });
});

describe('days changed', () => {
  const onProgramme = (lifts: number) =>
    plan((c) => {
      c.settings.prog = 'fb3';
      c.settings.progLen = 45;
      c.settings.progPlace = 'gym';
      c.settings.lifts = lifts;
    });
  it('suggests the version of the split for that many days', () => {
    expect(daysChanged(input(onProgramme(3), {}, D(4)))).toEqual([]);
    const two = daysChanged(input(onProgramme(2), {}, D(4)));
    expect(two.map((c) => c.id)).toEqual(['days:fb2']);
    expect(two[0]?.title).toMatch(/Full Body 2/);
    const four = daysChanged(input(onProgramme(4), {}, D(4)));
    expect(four.map((c) => c.id)).toEqual(['days:ul4']);
    expect(daysChanged(input(onProgramme(4), {}, D(4), { level: 'new' }))).toEqual([]);
  });
  it('in words, and says the walking or cardio days once', () => {
    const [card] = daysChanged(input(onProgramme(5), {}, D(4)));
    expect(card?.title).toBe('Five days a week: switch to Upper/Lower 4?');
    expect(card?.body.match(/walking or cardio/g)).toHaveLength(1);
    expect(card?.body).not.toMatch(/\d+ (days|workouts)/);
  });
  it('accepting brings back a retired exercise the new programme uses', () => {
    const c = onProgramme(4);
    c.retired = { ...c.retired, rdl: { n: 'Romanian deadlift' } };
    const r = accept(daysChanged(input(c, {}, D(4)))[0], c, emptyStore(), D(4));
    const used = Object.values(r.cfg.workouts).flatMap((w) => w.items.map((e) => e.id));
    expect(used).toContain('rdl');
    expect(r.cfg.retired.rdl).toBeUndefined();
  });
  it('accepting builds the programme as Pick a programme does, with undo', () => {
    const c = freeze(onProgramme(4));
    const r = accept(daysChanged(input(c, {}, D(4)))[0], c, emptyStore(), D(4));
    expect(r.cfg.order).toEqual(['ul4ua', 'ul4la', 'ul4ub', 'ul4lb']);
    expect(r.cfg.settings.prog).toBe('ul4');
    expect(r.cfg.settings.lifts).toBe(4);
    // Exercises the new programme doesn't use keep their names for their history; the rest stay in use.
    expect(Object.keys(r.cfg.retired)).toEqual(['dbpress']);
    expect(undoAccept({ cfg: r.cfg, store: r.store }, r.undo)).toEqual({ cfg: c, store: emptyStore() });
  });
  it('every accept goes through the history hook it is given', () => {
    const c = onProgramme(4);
    const seen: string[] = [];
    const card = daysChanged(input(c, {}, D(4)))[0];
    const r = card?.accept({
      cfg: c,
      store: emptyStore(),
      today: D(4),
      record: (_p, n, d) => {
        seen.push(d);
        return n;
      },
    });
    expect(r?.ok).toBe(true);
    expect(seen).toEqual([D(4)]);
  });
  it('with Phase I’s withHistory, the new weekly target applies from today only', () => {
    // Five days on a three-day programme: Upper/Lower 4 plus a day of walking, so four workouts a week.
    const c = freeze(onProgramme(5));
    const card = daysChanged(input(c, {}, D(30)))[0];
    expect(card?.id).toBe('days:ul4');
    const r = card?.accept({ cfg: c, store: emptyStore(), today: D(30), record: h.withHistory });
    if (!r?.ok) throw new Error('refused');
    expect(r.cfg.settings.lifts).toBe(4);
    expect(h.versionOn(r.cfg, D(29)).settings.lifts).toBe(5);
    expect(h.versionOn(r.cfg, D(30)).settings.lifts).toBe(4);
    expect(h.versionOn(r.cfg, D(60)).settings.lifts).toBe(4);
    // Undo puts the plan back exactly, with no history (it had none).
    expect(undoAccept({ cfg: r.cfg, store: r.store }, r.undo)).toEqual({ cfg: c, store: emptyStore() });
    // A later change to the history alone must block the undo too.
    const later = { ...r.cfg, history: { v: 1, changes: [] } } as Cfg;
    expect(undoKey(later, r.store, r.undo)).not.toBe(undoKey(r.cfg, r.store, r.undo));
  });
  it('nothing outside 2 to 6 days, or when training isn’t tracked', () => {
    for (const lifts of [0, 1, 7]) expect(daysChanged(input(onProgramme(lifts), {}, D(4)))).toEqual([]);
    const off = plan((c) => {
      c.settings.prog = 'fb3';
      c.settings.lifts = 2;
      c.settings.track = { ...c.settings.track, train: false };
    });
    expect(daysChanged(input(off, {}, D(4)))).toEqual([]);
  });
  it('nothing for your own workouts', () => {
    expect(
      daysChanged(
        input(
          plan((c) => {
            c.settings.lifts = 5;
          }),
          {},
          D(4),
        ),
      ),
    ).toEqual([]);
  });
});

describe('dismissing', () => {
  const two = log([
    [D(0), { squat: sets(60, 10, 10, 10) }],
    [D(3), { squat: sets(60, 10, 10, 10) }],
  ]);
  it('a dismissed card stays away for that exercise until a new session changes things', () => {
    const i = input(plan(), two, D(4));
    const card = progression(i)[0];
    if (!card) throw new Error('no card');
    const d = dismiss(i.store, card);
    expect(progression({ ...i, store: d.store })).toEqual([]);
    expect(suggestions({ ...i, store: d.store })).toEqual([]);
    const more = { ...two, ...log([[D(7), { squat: sets(60, 10, 10, 10) }]]) };
    expect(progression(input(plan(), more, D(8), { store: d.store })).length).toBe(1);
    expect(d.undo).toEqual(emptyStore());
  });
  it('dismissing never changes the store it is given', () => {
    const i = input(plan(), two, D(4));
    const card = progression(i)[0];
    if (!card) throw new Error('no card');
    const s = freeze(emptyStore());
    expect(() => dismiss(s, card)).not.toThrow();
  });
});

describe('suggestions never apply anything', () => {
  it('gathers every kind, from frozen inputs, and changes nothing', () => {
    const d = log([
      [D(0), { squat: sets(60, 10, 10, 10), bench: sets(80, 8, 8, 8) }],
      [D(3), { squat: sets(60, 10, 10, 10), bench: sets(80, 8, 8, 8) }],
      [D(7), { squat: sets(62.5, 8, 8, 8), bench: sets(80, 8, 8, 7) }],
      [D(10), { squat: sets(62.5, 8, 8, 8), bench: sets(80, 8, 8, 8) }],
    ]);
    const c = plan((x) => {
      x.settings.prog = 'fb3';
      x.settings.lifts = 2;
    });
    const i = freeze(input(c, d, D(11), { hurts: ['latpull'] }));
    const before = JSON.stringify(i);
    const all = suggestions(i);
    expect(JSON.stringify(i)).toBe(before);
    expect(new Set(all.map((x) => x.kind))).toEqual(new Set(['swap', 'stall', 'days']));
    for (const k of all) expect(typeof k.accept).toBe('function');
  });
  it('the words are kind, UK English and never mention pain unless pain was mentioned', () => {
    const d = log([
      [D(0), { squat: sets(60, 10, 10, 10), bench: sets(80, 8, 8, 8) }],
      [D(3), { squat: sets(60, 10, 10, 10), bench: sets(80, 8, 8, 8) }],
      [D(7), { squat: sets(60, 10, 10, 10), bench: sets(80, 8, 8, 7) }],
      [D(10), { squat: sets(60, 10, 10, 10), bench: sets(80, 8, 8, 8) }],
    ]);
    const c = plan((x) => {
      x.settings.prog = 'fb3';
      x.settings.lifts = 4;
    });
    const all = suggestions(input(c, d, D(11), { avoid: ['lat pulldown'] }));
    expect(all.length).toBeGreaterThanOrEqual(4);
    for (const k of all) {
      const t = `${k.title} ${k.body}`;
      expect(t).not.toMatch(/\b(program|color|favorite|optimiz\w*|fail\w*|lazy|should have|weak|missed)\b/i);
      expect(t).not.toMatch(/pain|hurt|GP|physio/i);
      // One style: straight apostrophes, as the app's own copy, and counts in words.
      expect(t).not.toMatch(/[‘’]/);
      expect(t).not.toMatch(/\b\d+ (days?|weeks?|sessions?|sets?|reps?)\b/);
    }
  });
});

describe('the store: versioned and junk-tolerant', () => {
  it('junk gives an empty store; a newer version gives null (don’t save over it)', () => {
    for (const raw of [undefined, null, 1, 'x', [], {}]) expect(loadCoach(raw)).toEqual(emptyStore());
    expect(loadCoach({ v: 2 })).toBeNull();
    for (const v of ['2', 'one', null]) expect(loadCoach({ v })).toBeNull();
    // The validator keeps another version exactly as it is.
    const newer = { v: 2, next: { squat: { w: 50, on: '2026-12-01' } }, future: 1 };
    expect(cleanCoach(newer)).toBe(newer);
    expect(saveCoach(emptyStore())).toEqual(emptyStore());
  });
  it('cleans each part', () => {
    const s = cleanCoach({
      v: 1,
      dismissed: { 'progression:squat': '2026-11-19:60', bad: 3, ['x'.repeat(100)]: 'y' },
      next: { squat: { w: 62.5, on: '2026-11-20' }, bench: { w: -1, on: '2026-11-20' }, rdl: { w: 50, on: 'soon' } },
      lighter: ['2026-11-25', '2026-11-23', '2026-11-23', 'x', 7],
    });
    expect(s).toEqual({
      v: 1,
      dismissed: { 'progression:squat': '2026-11-19:60' },
      next: { squat: { w: 62.5, on: '2026-11-20' } },
      lighter: ['2026-11-23'],
    });
  });
  it('unreal dates and unsafe keys are dropped', () => {
    const s = cleanCoach(
      JSON.parse(
        '{"v":1,"next":{"__proto__":{"w":5,"on":"2026-01-01"},"squat":{"w":60,"on":"2026-02-30"},"bench":{"w":50,"on":"2026-02-27"}},' +
          '"dismissed":{"__proto__":"x","constructor":"y","stall:squat":"z"},"lighter":["2026-02-30","2026-03-02"]}',
      ),
    ) as CoachStore;
    expect(s.next).toEqual({ bench: { w: 50, on: '2026-02-27' } });
    expect(Object.getPrototypeOf(s.next)).toBe(Object.prototype);
    expect((s.next as Record<string, unknown>).w).toBeUndefined();
    expect(Object.keys(s.dismissed)).toEqual(['stall:squat']);
    expect(s.lighter).toEqual(['2026-03-02']);
  });
  it('round-trips through save and load', () => {
    const s: CoachStore = { v: 1, dismissed: { a: 'b' }, next: { squat: { w: 60, on: MON } }, lighter: [MON] };
    expect(loadCoach(JSON.parse(JSON.stringify(saveCoach(s))))).toEqual(s);
  });
});

describe('undo guard', () => {
  it('the key changes when what an undo would put back has changed since', () => {
    const c = plan();
    const card = swaps(input(c, {}, D(4), { hurts: ['squat'] }))[0];
    const r = accept(card, c, emptyStore(), D(4));
    const k = undoKey(r.cfg, r.store, r.undo);
    expect(undoKey(r.cfg, r.store, r.undo)).toBe(k);
    const later = structuredClone(r.cfg);
    if (later.workouts.a) later.workouts.a.name = 'Renamed';
    expect(undoKey(later, r.store, r.undo)).not.toBe(k);
  });
  it('the same values in another key order give the same key', () => {
    const c = plan();
    const card = swaps(input(c, {}, D(4), { hurts: ['squat'] }))[0];
    const r = accept(card, c, emptyStore(), D(4));
    const flip = <T>(o: T): T =>
      o && typeof o === 'object' && !Array.isArray(o)
        ? (Object.fromEntries(
            Object.entries(o)
              .reverse()
              .map(([k, v]) => [k, flip(v)]),
          ) as T)
        : Array.isArray(o)
          ? (o.map(flip) as T)
          : o;
    expect(undoKey(flip(r.cfg), flip(r.store), r.undo)).toBe(undoKey(r.cfg, r.store, r.undo));
    expect(stable({ b: 1, a: [{ d: 2, c: 3 }] })).toBe('{"a":[{"c":3,"d":2}],"b":1}');
  });
});

describe('on the app’s own store', () => {
  it('reads real logged days through readDay and allDays', () => {
    useDocs(
      log([
        [D(0), { squat: sets(60, 10, 10, 10) }],
        [D(3), { squat: sets(60, 10, 10, 10) }],
      ]),
      (c) => {
        c.workouts = plan().workouts;
        c.order = ['a'];
        c.settings.taper = false;
      },
    );
    const cards = progression({ cfg: appCfg(), days: allDays(), dayOf: readDay, today: D(4), store: emptyStore() });
    expect(cards.map((c) => c.id)).toEqual(['progression:squat']);
  });
});
