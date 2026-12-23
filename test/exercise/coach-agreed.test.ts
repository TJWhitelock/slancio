// Leftovers batch 1 (23 Dec): the gym coach to the agreed rules. The stall card after 4 sessions (6 for lots of
// experience) with two-thirds of planned sessions done and the least disruptive choice first; the "hold" card; the
// return-after-a-break card; the "go up" card's 14-day reset, wider range and line; effort words by level. Made-up data.
import { describe, expect, it } from 'vitest';
import { addD } from '../../src/shared/model/dates.ts';
import { defaultCfg, effortLine } from '../../src/shared/model/defaults.ts';
import type { Cfg, Day, Exercise, SetLog } from '../../src/shared/model/types.ts';
import {
  emptyStore,
  progression,
  stall,
  type Card,
  type CoachInput,
  type CoachStore,
} from '../../src/app/lib/coach.ts';
import { trainingPhase, defaultGoals, setDated } from '../../src/app/lib/goals.ts';
import { MON } from '../fixtures.ts';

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
    expect(card?.body).toBe('Back squat has stayed at 80 kg for your last six sessions, which happens to everyone.');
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
    expect(card?.body).toBe('Back squat has stayed at 80 kg for your last four sessions, which happens to everyone.');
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
