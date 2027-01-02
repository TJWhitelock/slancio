// Race plans 6a, B1–B3 (owner, 21 Dec, Recommended): one set of key days for a goal plan (its long run and hard
// session) read by the goal sheet, set-up and the cards; the goal's legs clash as the C7 card (Swap workouts · Move
// legs to Sunday · Keep it, Undo putting back both stores); "Gym days during this plan" (1 · 2 · 3 days · Keep my
// split, nothing picked, 1 day not offered at about 60 and over) started through startGoal in one dated change, and
// the old split offered back when the plan ends. Made-up data only.
import { describe, expect, it } from 'vitest';
import { type CardioPlan, defaultCardio } from '../../src/shared/model/cardio.ts';
import { cardioCards, splitBackOffer } from '../../src/shared/model/cardiocards.ts';
import { type Accepted, emptyStore, undoAccept } from '../../src/shared/model/coach.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { chooseSplit, exerciseOf, legsOfPlan, saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { cleanGoal, finishedFrom, type Goal } from '../../src/shared/model/goalplan.ts';
import { defaultGoals } from '../../src/shared/model/goals.ts';
import {
  goalKeyDays,
  gymDayOptions,
  placeGym,
  planKeyDays,
  startGoal,
  stopGoal,
} from '../../src/shared/model/gymdays.ts';
import { withHistory } from '../../src/shared/model/history.ts';
import type { SplitKey } from '../../src/shared/model/splits.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { MON } from '../fixtures.ts';

const ok = (r: { ok: true; cfg: Cfg } | { ok: false; problem: string }): Cfg => {
  if (!r.ok) throw new Error(r.problem);
  return r.cfg;
};
// Get quicker (1 Jan): only it has the hard session these tests read.
const G = (o: Partial<Goal> = {}): Goal => ({
  aim: 'quicker',
  dist: 'half',
  date: addD(MON, 7 * 15 + 6),
  days: [2, 4, 6],
  longDay: 6,
  from: 60,
  start: MON,
  ...o,
});
/** A person with a split on its days, the planner's gym blocks on them, and (with `goal`) a goal plan. */
function person(split: SplitKey = 'ppl3', weekdays = [1, 3, 5], goal?: Goal, born?: string): Cfg {
  const c = defaultCfg();
  c.settings.start = MON;
  c.goals = defaultGoals();
  if (born) c.settings.born = born;
  for (const d of [0, 1, 2, 3, 4, 5, 6]) c.schedule[d] = (c.schedule[d] ?? []).filter((b) => b.kind !== 'gym');
  for (const d of weekdays)
    c.schedule[d] = [
      ...(c.schedule[d] ?? []),
      { id: `g${d}`, s: '18:00', e: '19:00', label: 'Gym session', kind: 'gym' },
    ];
  const s = ok(chooseSplit(c, { id: split, weekdays, level: 'some' }, MON));
  return goal ? ok(saveCardio(s, { ...defaultCardio(MON), own: true, goal }, MON)) : s;
}
const gymDays = (c: Cfg): number[] =>
  [0, 1, 2, 3, 4, 5, 6].filter((d) => (c.schedule[d] ?? []).some((b) => b.kind === 'gym'));
const state = (c: Cfg, today = addD(MON, 1)) => ({ cfg: c, store: emptyStore(), today, record: withHistory });
const goalClash = (c: Cfg, today = addD(MON, 1)) =>
  cardioCards({ cfg: c, store: emptyStore(), today, longest: null }).filter((x) =>
    /^cardio:(before-legs|after-legs|legs-same-day):g/.test(x.id),
  );

describe('B1: one set of key days', () => {
  it('a goal plan’s long run and hard session, as a build week lays them out', () => {
    expect(goalKeyDays(G())).toEqual([
      { day: 2, long: false, name: 'hard run' },
      { day: 6, long: true, name: 'long run' },
    ]);
    // A newer runner has no hard session: only the long run.
    expect(goalKeyDays(G({ newer: true, dist: '10k', from: 40 }))).toEqual([{ day: 6, long: true, name: 'long run' }]);
  });
  it('planKeyDays: the goal’s key runs and the other set-day sessions; without a goal, the set-day sessions', () => {
    const fixed: CardioPlan['fixed'] = [{ id: 'c1', day: 4, act: 'class', type: 'easy', cls: 'spin' }];
    expect(planKeyDays({ fixed, goal: G() }).map((k) => k.day)).toEqual([2, 6, 4]);
    expect(planKeyDays({ fixed }).map((k) => k.day)).toEqual([4]);
  });
  it('property: every layout offered keeps the rules placeGym reads, and starting it leaves no clash card', () => {
    let seed = 7;
    const rnd = (n: number): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    const splits: [SplitKey, number[]][] = [
      ['ppl3', [1, 3, 5]],
      ['fb3', [1, 3, 5]],
      ['ul4', [1, 2, 4, 5]],
      ['fb2', [1, 4]],
    ];
    for (let k = 0; k < 40; k++) {
      const [split, wd] = splits[rnd(splits.length)] ?? ['ppl3', [1, 3, 5]],
        pool = [0, 1, 2, 3, 4, 5, 6].filter(() => rnd(2) === 1),
        days = pool.length >= 3 ? pool : [2, 4, 6],
        g = G({ days, longDay: days[rnd(days.length)] ?? days[0] ?? 6, from: 45 + 5 * rnd(10) }),
        c = person(split, wd, g),
        plan = exerciseOf(c).plan,
        keys = planKeyDays({ fixed: [], goal: g }),
        opts = gymDayOptions(c, g, addD(MON, 1)),
        keep = opts.find((o) => o.n === 0);
      // Keep my split is placeGym on the days the split has, turned round only.
      expect(keep?.days).toEqual(placeGym(legsOfPlan(plan), wd, keys, true, true).days);
      for (const o of opts.filter((x) => x.fits)) {
        const started = ok(startGoal(c, { ...defaultCardio(MON), own: true, goal: g }, o, addD(MON, 1)));
        expect(goalClash(started).filter((x) => x.id.includes('same-day') || x.id.includes('after-legs'))).toEqual([]);
      }
    }
  });
});

describe('B2: the goal’s legs clash card', () => {
  it('Friday legs before Saturday’s long run: Swap workouts · Move legs to … · Keep it; the run never moves', () => {
    const c = person('ppl3', [1, 3, 5], G()),
      [card, ...rest] = goalClash(c);
    expect(rest).toEqual([]);
    expect(card).toMatchObject({
      id: 'cardio:after-legs:g6',
      title: 'Legs the day before your long run',
      body: 'Friday is legs and Saturday is your long run.',
      keep: 'Keep it',
    });
    // No turn of Monday, Wednesday and Friday keeps the rules (Tuesday is the hard run), so the move comes first.
    expect(card?.label).toBe('Move legs to Thursday');
    // With Monday, Thursday and Friday, the swap first and the move as well.
    const two = goalClash(person('ppl3', [1, 4, 5], G()))[0];
    expect(two?.label).toMatch(/^Swap workouts: .*legs Thursday/);
    expect(card?.note).toBeUndefined();
    expect(`${card?.body}${card?.title}`).not.toMatch(/slow|heavy/i);
  });
  it('accepting changes the split’s days and the planner together; Undo puts both back', () => {
    const c = person('ppl3', [1, 3, 5], G()),
      card = goalClash(c)[0];
    if (!card) throw new Error('no card');
    const r = card.accept(state(c)) as Accepted;
    expect(r.ok).toBe(true);
    const moved = exerciseOf(r.cfg).plan?.split?.weekdays ?? [];
    expect(moved).not.toEqual([1, 3, 5]);
    expect(gymDays(r.cfg)).toEqual([...moved].sort());
    expect(goalClash(r.cfg)).toEqual([]);
    const back = undoAccept({ cfg: r.cfg, store: r.store }, r.undo);
    expect(exerciseOf(back.cfg).plan?.split?.weekdays).toEqual([1, 3, 5]);
    expect(gymDays(back.cfg)).toEqual([1, 3, 5]);
  });
});

describe('B3: Gym days during this plan', () => {
  it('four rows, 1 · 2 · 3 days and Keep my split, each with its days and a line', () => {
    const c = person('ppl3', [1, 4, 5]),
      opts = gymDayOptions(c, G(), addD(MON, 1));
    expect(opts.map((o) => [o.n, o.split])).toEqual([
      [1, 'fb1'],
      [2, 'fb2'],
      [3, 'ppl3'],
      [0, 'ppl3'],
    ]);
    for (const o of opts) {
      expect(o.meta).toMatch(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \w+/);
      expect(o.line.length).toBeGreaterThan(0);
    }
    // Keep my split: the same days, turned round so Friday is no longer legs.
    const keep = opts.find((o) => o.n === 0);
    expect([...(keep?.days ?? [])].sort()).toEqual([1, 4, 5]);
    expect(keep?.fits).toBe(true);
    expect(keep?.line).toBe('Your days, turned round to fit round your runs.');
    expect(keep?.meta).not.toMatch(/Fri Legs/);
  });
  it('1 day is not offered at about 60 and over', () => {
    const c = person('ppl3', [1, 3, 5], undefined, '1960-01');
    expect(gymDayOptions(c, G(), addD(MON, 1)).map((o) => o.n)).toEqual([2, 3, 0]);
    expect(gymDayOptions(person('ppl3', [1, 3, 5], undefined, '1970-01'), G(), addD(MON, 1)).map((o) => o.n)).toEqual([
      1, 2, 3, 0,
    ]);
  });
  it('no split, no rows', () => {
    const c = defaultCfg();
    c.settings.start = MON;
    expect(gymDayOptions(c, G(), MON)).toEqual([]);
  });
  it('startGoal with 2 days: full body on the days shown, the blocks with them, one dated change, the split kept to offer back', () => {
    const c = person('ppl3', [1, 3, 5]),
      two = gymDayOptions(c, G(), addD(MON, 1)).find((o) => o.n === 2);
    if (!two) throw new Error('no option');
    const t = addD(MON, 1),
      r = ok(startGoal(c, { ...defaultCardio(MON), own: true, goal: G() }, two, t)),
      p = exerciseOf(r).plan;
    expect(p?.split?.id).toBe('fb2');
    expect(p?.split?.weekdays).toEqual(two.days);
    expect(gymDays(r)).toEqual([...two.days].sort());
    expect(p?.cardio?.goal?.gym).toMatchObject({ n: 2, was: { id: 'ppl3', weekdays: [1, 3, 5] } });
    const changes = (r as Cfg & { history?: { changes: { on: string }[] } }).history?.changes ?? [];
    expect(changes.filter((x) => x.on === t)).toHaveLength(1);
  });
  it('Keep my split only turns the workouts round: the same days, the same split', () => {
    const c = person('ppl3', [1, 4, 5]),
      keep = gymDayOptions(c, G(), addD(MON, 1)).find((o) => o.n === 0);
    if (!keep) throw new Error('no option');
    const r = ok(startGoal(c, { ...defaultCardio(MON), own: true, goal: G() }, keep, addD(MON, 1)));
    expect(exerciseOf(r).plan?.split?.id).toBe('ppl3');
    expect(exerciseOf(r).plan?.cardio?.goal?.gym).toEqual({ n: 0 });
    expect(gymDays(r)).toEqual([1, 4, 5]);
    expect(goalClash(r)).toEqual([]);
  });
  it('nothing picked: the gym as it was', () => {
    const c = person('ppl3', [1, 3, 5]),
      r = ok(startGoal(c, { ...defaultCardio(MON), own: true, goal: G() }, null, addD(MON, 1)));
    expect(exerciseOf(r).plan?.split?.weekdays).toEqual([1, 3, 5]);
    expect(exerciseOf(r).plan?.cardio?.goal?.gym).toBeUndefined();
  });
  it('Switch back restores the old split exactly: a swapped exercise, its workouts and its easier-week cycle', () => {
    const g = G(),
      c = person('ppl3', [1, 3, 5]),
      k = c.order[0] ?? '',
      first = c.workouts[k]?.items[0];
    if (!first) throw new Error('no exercise');
    // The person's own swap in the old split (as the coach's Swap from now writes it).
    c.workouts[k] = {
      ...(c.workouts[k] as Cfg['workouts'][string]),
      items: [{ ...first, id: 'mySwap', n: 'My swap' }],
    };
    const before = structuredClone({ workouts: c.workouts, order: c.order, split: exerciseOf(c).plan?.split });
    const t0 = addD(MON, 22),
      two = gymDayOptions(c, g, t0).find((o) => o.n === 2);
    if (!two) throw new Error('no option');
    const r = ok(startGoal(c, { ...defaultCardio(MON), own: true, goal: g }, two, t0));
    expect(exerciseOf(r).plan?.split?.from).not.toBe(before.split?.from);
    // Kept through cleaning (format 28), as a save reads it back.
    const gym = exerciseOf(r).plan?.cardio?.goal?.gym;
    expect(gym?.was?.kept?.workouts).toEqual(before.workouts);
    expect(cleanGoal(JSON.parse(JSON.stringify(exerciseOf(r).plan?.cardio?.goal)))?.gym).toEqual(gym);
    const t = finishedFrom(g) ?? '',
      card = cardioCards({ cfg: r, store: emptyStore(), today: t, longest: null })[0],
      a = card?.accept(state(r, t)) as Accepted;
    expect(a.ok).toBe(true);
    expect(a.cfg.workouts).toEqual(before.workouts);
    expect(a.cfg.order).toEqual(before.order);
    expect(exerciseOf(a.cfg).plan?.split).toEqual(before.split);
  });
  it('Stop training for this asks Back to Push, pull, legs? too: Switch back puts it back as it was, Keep leaves full body', () => {
    const g = G(),
      c = person('ppl3', [1, 3, 5]),
      t0 = addD(MON, 1),
      two = gymDayOptions(c, g, t0).find((o) => o.n === 2);
    if (!two) throw new Error('no option');
    const r = ok(startGoal(c, { ...defaultCardio(MON), own: true, goal: g }, two, t0)),
      p = exerciseOf(r).plan,
      offer = p?.cardio?.goal ? splitBackOffer(p, p.cardio.goal) : null;
    expect(offer).toMatchObject({
      title: 'Back to Push, pull, legs?',
      body: 'Monday, Wednesday and Friday, as before the plan.',
      keep: 'Keep full body',
    });
    const { goal: _g, ...rest } = p?.cardio ?? defaultCardio(MON),
      stopped = { ...rest, own: true as const },
      t = addD(MON, 30),
      back = ok(stopGoal(r, stopped, true, t));
    expect(exerciseOf(back).plan?.cardio?.goal).toBeUndefined();
    expect(exerciseOf(back).plan?.split).toEqual(exerciseOf(c).plan?.split);
    expect(back.workouts).toEqual(c.workouts);
    expect(gymDays(back)).toEqual([1, 3, 5]);
    const changes = (back as Cfg & { history?: { changes: { on: string }[] } }).history?.changes ?? [];
    expect(changes.filter((x) => x.on === t)).toHaveLength(1);
    const kept = ok(stopGoal(r, stopped, false, t));
    expect(exerciseOf(kept).plan?.cardio?.goal).toBeUndefined();
    expect(exerciseOf(kept).plan?.split?.id).toBe('fb2');
    // Without a switched split there is nothing to offer.
    const same = person('ppl3', [1, 3, 5], g);
    expect(splitBackOffer(exerciseOf(same).plan, g)).toBeNull();
  });
  it('when the plan ends: "Back to Push, pull, legs?" first, then What next', () => {
    const g = G(),
      c = person('ppl3', [1, 3, 5]),
      two = gymDayOptions(c, g, addD(MON, 1)).find((o) => o.n === 2);
    if (!two) throw new Error('no option');
    const r = ok(startGoal(c, { ...defaultCardio(MON), own: true, goal: g }, two, addD(MON, 1))),
      t = finishedFrom(g) ?? '',
      [card, ...rest] = cardioCards({ cfg: r, store: emptyStore(), today: t, longest: null });
    expect(rest).toEqual([]);
    expect(card).toMatchObject({
      id: 'cardio:goal:split',
      title: 'Back to Push, pull, legs?',
      body: 'Monday, Wednesday and Friday, as before the plan.',
      label: 'Switch back',
      keep: 'Keep full body',
    });
    const a = card?.accept(state(r, t)) as Accepted;
    expect(a.ok).toBe(true);
    expect(exerciseOf(a.cfg).plan?.split).toMatchObject({ id: 'ppl3', weekdays: [1, 3, 5] });
    expect(gymDays(a.cfg)).toEqual([1, 3, 5]);
    // Then What next.
    expect(cardioCards({ cfg: a.cfg, store: emptyStore(), today: t, longest: null })[0]?.id).toBe('cardio:goal:done');
    // Undo puts the full-body split and its days back.
    const back = undoAccept({ cfg: a.cfg, store: a.store }, a.undo);
    expect(exerciseOf(back.cfg).plan?.split?.id).toBe('fb2');
    expect(gymDays(back.cfg)).toEqual([...two.days].sort());
  });
});
