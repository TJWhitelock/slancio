// Leftovers batch 1 (23 Dec): the gym coach to the agreed rules. The stall card after 4 sessions (6 for lots of
// experience) with two-thirds of planned sessions done and the least disruptive choice first; the "hold" card; the
// return-after-a-break card; the "go up" card's 14-day reset, wider range and line; effort words by level. Made-up data.
import { describe, expect, it } from 'vitest';
import { addD } from '../../src/shared/model/dates.ts';
import { defaultCfg, effortLine } from '../../src/shared/model/defaults.ts';
import { setsOn } from '../../src/shared/model/exercise.ts';
import type { Cfg, Day, Exercise, SetLog } from '../../src/shared/model/types.ts';
import {
  backSets,
  emptyStore,
  progression,
  returnCard,
  stall,
  suggestions,
  type Card,
  type CoachInput,
  type CoachStore,
} from '../../src/app/lib/coach.ts';
import { exFor } from '../../src/app/lib/plan.ts';
import { trainingPhase, defaultGoals, setDated } from '../../src/app/lib/goals.ts';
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
      ],
    },
  };
  c.order = ['a'];
  c.retired = {};
  c.settings.track = { ...c.settings.track, train: true };
  c.settings.taper = false;
  c.settings.lifts = 2;
  tweak(c);
  return c;
}
const sets = (w: number, ...reps: number[]): SetLog[] => reps.map((r) => ({ w, r }));
function log(entries: [string, Record<string, SetLog[]>][]): Record<string, Day> {
  return Object.fromEntries(entries.map(([d, s]) => [d, { gym: { choice: 'a', done: true, sets: s } }]));
}
function input(c: Cfg, days: Record<string, Day>, today: string, o: Partial<CoachInput> = {}): CoachInput {
  return { cfg: c, days: Object.keys(days), dayOf: (d) => days[d], today, store: emptyStore(), ...o };
}
const D = (n: number): string => addD(MON, n);
const keep = (_prev: Cfg, next: Cfg): Cfg => next;
const run = (f: Card['accept'] | undefined, c: Cfg, store: CoachStore, today: string) => {
  if (!f) throw new Error('nothing to accept');
  const r = f({ cfg: c, store, today, record: keep });
  if (!r.ok) throw new Error(r.problem);
  return r;
};
/** Squat sessions on Mondays and Thursdays from MON, every one at 80 kg × 8, 8, 8. */
const flat = (n: number, w = 80): Record<string, Day> =>
  log(
    Array.from({ length: n }, (_, k): [string, Record<string, SetLog[]>] => [
      D(Math.floor(k / 2) * 7 + (k % 2) * 3),
      { squat: sets(w, 8, 8, 8) },
    ]),
  );
const lastOf = (d: Record<string, Day>): string => Object.keys(d).sort().at(-1) ?? MON;

describe('stall card: 4 sessions with no gain (6 for lots of experience)', () => {
  it('four sessions after the first with no gain bring it; three do not', () => {
    const five = flat(5);
    expect(stall(input(plan(), five, addD(lastOf(five), 1))).map((c) => c.id)).toEqual(['stall:squat']);
    const four = flat(4);
    expect(stall(input(plan(), four, addD(lastOf(four), 1)))).toEqual([]);
  });
  it('lots of experience: six after the first', () => {
    const six = flat(6),
      seven = flat(7);
    expect(stall(input(plan(), six, addD(lastOf(six), 1), { level: 'experienced' }))).toEqual([]);
    const [card] = stall(input(plan(), seven, addD(lastOf(seven), 1), { level: 'experienced' }));
    expect(card?.body).toBe('No added reps or weight for your last six sessions.');
  });
  it('only when two-thirds of planned sessions were done', () => {
    // Five sessions a week apart: 5 of 8.6 planned at 2 a week is under two-thirds.
    const thin = log(Array.from({ length: 5 }, (_, k) => [D(k * 7), { squat: sets(80, 8, 8, 8) }]));
    expect(stall(input(plan(), thin, D(29)))).toEqual([]);
    // At 1 a week planned it is all of them.
    expect(
      stall(
        input(
          plan((c) => (c.settings.lifts = 1)),
          thin,
          D(29),
        ),
      ),
    ).toHaveLength(1);
  });
  it('the least disruptive choice first: keep, start the reps again, then about 10% lighter', () => {
    const five = flat(5),
      t = addD(lastOf(five), 1);
    const [card] = stall(input(plan(), five, t));
    expect(card?.title).toBe('Back squat at 80 kg');
    expect(card?.body).toBe('No added reps or weight for your last four sessions.');
    expect(card?.keep).toBe('Keep 80 kg');
    expect(card?.keepFirst).toBe(true);
    expect(card?.label).toBe('Start the reps again');
    expect(card?.done).toBe('Next time: reps start again');
    expect(run(card?.accept, plan(), emptyStore(), t).store.next.squat).toEqual({ w: 80, on: t });
    expect(card?.alt?.label).toBe('Drop to 72.5 kg');
    expect(run(card?.alt?.accept, plan(), emptyStore(), t).store.next.squat).toEqual({ w: 72.5, on: t });
  });
  it('no lighter choice when one step is more than 10%', () => {
    const d = log(
      Array.from({ length: 5 }, (_, k): [string, Record<string, SetLog[]>] => [
        D(Math.floor(k / 2) * 7 + (k % 2) * 3),
        { dbpress: sets(6, 9, 9, 9) },
      ]),
    );
    const [card] = stall(input(plan(), d, D(15)));
    expect(card?.keep).toBe('Keep 6 kg');
    expect(card?.alt).toBeUndefined();
  });
});

describe('a planned calorie deficit (AR "Plateau"): holding steady is the aim, so no stall or hold card', () => {
  it('with the calculator’s aim to lose weight, neither card', () => {
    const five = flat(5),
      t = addD(lastOf(five), 1);
    expect(stall(input(plan(), five, t))).toHaveLength(1);
    const lose = plan((c) => {
      c.settings.calc = { born: 1990, height: 170, weight: 70, day: 'sit', sessions: 2, aim: 'lose', pace: 'gentle' };
    });
    expect(stall(input(lose, five, t))).toEqual([]);
  });
  it('Lose fat, build muscle keeps both (batch O3): a small planned deficit, judged by the lifts going up', () => {
    const five = flat(5),
      t = addD(lastOf(five), 1),
      recomp = plan((c) => {
        c.settings.calc = { born: 1990, height: 170, weight: 70, day: 'sit', sessions: 2, aim: 'recomp' };
      });
    expect(stall(input(recomp, five, t)).map((c) => c.id)).toEqual(['stall:squat']);
    const down = log([
      [D(0), { squat: sets(80, 8, 8, 8) }],
      [D(3), { squat: sets(80, 6, 6, 6) }],
      [D(7), { squat: sets(80, 6, 7, 6) }],
    ]);
    expect(stall(input(recomp, down, D(8))).map((c) => c.id)).toEqual(['hold:squat']);
  });
});

describe('hold card: first-set reps down by 2 or more at the same weight, two sessions running', () => {
  const down = log([
    [D(0), { squat: sets(80, 8, 8, 8) }],
    [D(3), { squat: sets(80, 6, 6, 6) }],
    [D(7), { squat: sets(80, 6, 7, 6) }],
  ]);
  it('offers keep or ease, keep first', () => {
    const [card] = stall(input(plan(), down, D(8)));
    expect(card?.id).toBe('hold:squat');
    expect(card?.title).toBe('Keep or ease Back squat?');
    expect(card?.body).toBe('Your first set at 80 kg has been two or more reps down for two sessions running.');
    expect(card?.keep).toBe('Keep 80 kg');
    expect(card?.keepFirst).toBe(true);
    expect(card?.label).toBe('Ease to 72.5 kg');
    expect(run(card?.accept, plan(), emptyStore(), D(8)).store.next.squat).toEqual({ w: 72.5, on: D(8) });
  });
  it('not after one session down, nor down by one', () => {
    const once = log([
      [D(0), { squat: sets(80, 8, 8, 8) }],
      [D(3), { squat: sets(80, 6, 6, 6) }],
      [D(7), { squat: sets(80, 8, 8, 8) }],
    ]);
    expect(stall(input(plan(), once, D(8)))).toEqual([]);
    const one = log([
      [D(0), { squat: sets(80, 8, 8, 8) }],
      [D(3), { squat: sets(80, 7, 7, 7) }],
      [D(7), { squat: sets(80, 7, 7, 7) }],
    ]);
    expect(stall(input(plan(), one, D(8)))).toEqual([]);
  });
});

describe('return after a break, lifting (AR line 44)', () => {
  const last = log([[D(0), { squat: sets(80, 8, 8, 8), dbpress: sets(6, 10, 10, 10) }]]);
  it('15 to 28 days: about 10% lighter and one set fewer for a week, never applied without the tap', () => {
    const [card] = returnCard(input(plan(), last, D(21)));
    expect(card?.title).toBe('Back after three weeks');
    expect(card?.body).toBe('Start about 10% lighter, with one set fewer, for a week?');
    expect(card?.label).toBe('Start lighter');
    expect(card?.keep).toBe('Keep my weights');
    expect(card?.done).toBe('Lighter start planned');
    expect(returnCard(input(plan(), last, D(15)))[0]?.title).toBe('Back after two weeks');
    const r = run(card?.accept, plan(), emptyStore(), D(21));
    // A 2 kg step on 6 kg is more than the cut: that lift keeps its weight.
    expect(r.store.next).toEqual({ squat: { w: 72.5, on: D(21) }, [`back:${D(21)}`]: { w: 1, on: D(21) } });
    // Offered once: accepted or kept, it stays away until the next break.
    expect(returnCard(input(plan(), last, D(21), { store: r.store }))).toEqual([]);
    const kept = { ...emptyStore(), dismissed: { [card?.id ?? '']: card?.sig ?? '' } };
    expect(returnCard(input(plan(), last, D(22), { store: kept }))).toEqual([]);
  });
  it('8 to 14 days: same weights, one set fewer for a week; 7 days or fewer, nothing', () => {
    expect(returnCard(input(plan(), last, D(7)))).toEqual([]);
    const [card] = returnCard(input(plan(), last, D(10)));
    expect(card?.title).toBe('Back after one week');
    expect(card?.body).toBe('Same weights, with one set fewer, for a week?');
    expect(card?.label).toBe('One set fewer');
    expect(card?.keep).toBe('Keep as planned');
    expect(run(card?.accept, plan(), emptyStore(), D(10)).store.next).toEqual({
      [`back:${D(10)}`]: { w: 1, on: D(10) },
    });
    expect(returnCard(input(plan(), last, D(14)))[0]?.body).toBe('Same weights, with one set fewer, for a week?');
  });
  it('29 days to 12 weeks: about 25% lighter and half the sets for a week; over 12 weeks, nothing', () => {
    const [card] = returnCard(input(plan(), last, D(35)));
    expect(card?.title).toBe('Back after five weeks');
    expect(card?.body).toBe('Start about 25% lighter, with half the sets, for a week?');
    const r = run(card?.accept, plan(), emptyStore(), D(35));
    // Each to the nearest step: 4.5 kg is between the 4 and 6 kg dumbbells.
    expect(r.store.next).toEqual({
      squat: { w: 60, on: D(35) },
      dbpress: { w: 4, on: D(35) },
      [`back:${D(35)}`]: { w: 2, on: D(35) },
    });
    expect(returnCard(input(plan(), last, D(84)))).toHaveLength(1);
    expect(returnCard(input(plan(), last, D(85)))).toEqual([]);
  });
  it('each lift gets lighter by whole steps, rounded down, at least one: never much more than the line says', () => {
    const d = log([[D(0), { squat: sets(85, 8, 8, 8), bench: sets(14, 8, 8, 8), dbpress: sets(12, 10, 10, 10) }]]);
    const c = plan((x) => {
      const b = x.workouts.a?.items[1];
      if (b) b.step = 2;
    });
    // 10%: 85 kg down 3 steps (7.5 kg); 12 kg down one 2 kg step (17%, within twice the 10%); 14 kg one step.
    const [ten] = returnCard(input(c, d, D(21)));
    const a = run(ten?.accept, c, emptyStore(), D(21)).store.next;
    expect([a.squat?.w, a.bench?.w, a.dbpress?.w]).toEqual([77.5, 12, 10]);
    // 25%: 14 kg down one step to 12 kg (rounding to the nearest would give 10 kg, 29% lighter).
    const [quarter] = returnCard(input(c, d, D(35)));
    const b = run(quarter?.accept, c, emptyStore(), D(35)).store.next;
    expect([b.squat?.w, b.bench?.w, b.dbpress?.w]).toEqual([65, 12, 10]);
  });
  it('comes first, and no stall card while it is offered', () => {
    const five = flat(5),
      t = addD(lastOf(five), 21);
    const all = suggestions(input(plan(), five, t));
    expect(all[0]?.id).toBe('back:return');
    expect(all.some((c) => c.kind === 'stall')).toBe(false);
  });
  it('the set cut runs for 7 days from the day it was accepted', () => {
    const store = { ...emptyStore(), next: { [`back:${D(21)}`]: { w: 2, on: D(21) } } };
    expect(backSets(store, D(20))).toBe(0);
    expect(backSets(store, D(21))).toBe(2);
    expect(backSets(store, D(27))).toBe(2);
    expect(backSets(store, D(28))).toBe(0);
  });
  it('gone once today has any lifting logged: the session done is never cut, nor judged by weights from before', () => {
    expect(returnCard(input(plan(), last, D(21)))).toHaveLength(1);
    const today = { ...last, ...log([[D(21), { bench: sets(50, 8) }]]) };
    expect(returnCard(input(plan(), today, D(21)))).toEqual([]);
  });
  it('a second break never changes the first one’s week: each is kept under its own date', () => {
    const [first] = returnCard(input(plan(), last, D(21)));
    const s1 = run(first?.accept, plan(), emptyStore(), D(21)).store;
    const again = { ...last, ...log([[D(22), { squat: sets(72.5, 8, 8, 8) }]]) };
    const [second] = returnCard(input(plan(), again, D(60), { store: s1 }));
    expect(second?.title).toBe('Back after five weeks');
    const s2 = run(second?.accept, plan(), s1, D(60)).store;
    expect([backSets(s2, D(22)), backSets(s2, D(27)), backSets(s2, D(60)), backSets(s2, D(66))]).toEqual([1, 1, 2, 2]);
  });
  it('in the workout: one set fewer, or about half, from that day only', () => {
    const T = addD(MON, 23);
    const wk = (w: number | null, d: string): number[] => {
      useDocs({}, (c) => {
        c.coach = w ? { ...emptyStore(), next: { [`back:${T}`]: { w, on: T } } } : emptyStore();
      });
      return exFor('lowerA', d).map((e) => e.sets);
    };
    const normal = wk(null, T);
    expect(normal.length).toBeGreaterThan(0);
    expect(wk(1, addD(T, -1))).toEqual(wk(null, addD(T, -1)));
    expect(wk(1, T)).toEqual(normal.map((n) => Math.max(1, n - 1)));
    expect(wk(2, T)).toEqual(normal.map((n) => setsOn(n, true)));
    expect(wk(2, addD(T, 7))).toEqual(wk(null, addD(T, 7)));
  });
});

describe('the "go up" card, finished (audit 14)', () => {
  const top = (n: number): [string, Record<string, SetLog[]>] => [D(n), { squat: sets(60, 10, 10, 10) }];
  it('the count starts again after 14 days without the lift', () => {
    expect(progression(input(plan(), log([top(0), top(14)]), D(15)))).toHaveLength(1);
    expect(progression(input(plan(), log([top(0), top(15)]), D(16)))).toEqual([]);
    expect(progression(input(plan(), log([top(0), top(3)]), D(17)))).toHaveLength(1);
    expect(progression(input(plan(), log([top(0), top(3)]), D(18)))).toEqual([]);
  });
  it('ends with the line about fewer reps', () => {
    const [card] = progression(input(plan(), log([top(0), top(3)]), D(4)));
    expect(card?.body).toBe(
      'You did ten reps on every set at 60 kg two sessions running. Next time, try 62.5 kg and build the reps back ' +
        'up from six. Fewer reps at the new weight is normal.',
    );
  });
  it('a step over 10%: the range widens first', () => {
    const d = log([
      [D(0), { dbpress: sets(10, 12, 12, 12) }],
      [D(3), { dbpress: sets(10, 12, 12, 12) }],
    ]);
    const [card] = progression(input(plan(), d, D(4)));
    expect(card?.title).toBe('Ready for more on Seated dumbbell overhead press');
    expect(card?.body).toBe('The next weight, 12 kg, is a big jump. Build to fifteen reps first, then move up.');
    expect(card?.done).toBe('Rep range changed');
    const r = run(card?.accept, plan(), emptyStore(), D(4));
    expect(r.cfg.workouts.a?.items.find((e) => e.id === 'dbpress')?.hi).toBe(15);
    expect(r.store.next).toEqual({});
    // At the wider top two sessions running: the weight goes up.
    const wide = log([
      [D(7), { dbpress: sets(10, 15, 15, 15) }],
      [D(10), { dbpress: sets(10, 15, 15, 15) }],
    ]);
    const [up] = progression(input(r.cfg, wide, D(11)));
    expect(up?.title).toBe('Time to go up on Seated dumbbell overhead press');
  });
});

describe('effort words by level (AR line 42)', () => {
  it('new and back: 2 to 4; others 2 or 3; an easier week 3 or more', () => {
    expect(effortLine('new', false)).toBe('Stop each set with 2 to 4 reps left.');
    expect(effortLine('back', false)).toBe('Stop each set with 2 to 4 reps left.');
    expect(effortLine('some', false)).toBe('Stop each set with 2 or 3 reps left.');
    expect(effortLine('experienced', false)).toBe('Stop each set with 2 or 3 reps left.');
    expect(effortLine(undefined, false)).toBe('Stop each set with 2 or 3 reps left.');
    expect(effortLine('new', true)).toBe('Stop each set with 3 or more reps left.');
  });
  it('the Settle in tip leaves the reps to the effort line', () => {
    const g = setDated(
      defaultGoals(),
      'training',
      { start: MON, end: D(83), phases: { settleIn: 1, lighter: [] } },
      MON,
    );
    if (!g.ok) throw new Error(g.problem);
    expect(trainingPhase(g.goals, D(1))).toMatchObject({ name: 'Settle in', tip: 'Use your current weights.' });
  });
});
