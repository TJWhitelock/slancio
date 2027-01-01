// Race plans 6b, ride and pool-swim goals (mockup 10, Recommended: one grouped "What for" list). A ride's long ride
// steps up by 20% or 15 minutes (owner Q5; without a date too, owner 22 Dec) to about 80% of the event's time, past 3
// hours for the 100 and 160 km rides, with a 14-day taper for those events over 3 hours; a swim's long swim is in
// metres, 10% or 100 m (200 m past 1000 m), to the full distance without stopping. No hard session in the first four
// weeks. Made-up data only.
import { describe, expect, it } from 'vitest';
import { type CardioPlan, defaultCardio, weekPlan } from '../../src/shared/model/cardio.ts';
import { addD } from '../../src/shared/model/dates.ts';
import {
  buildGoal,
  finishedFrom,
  fitWords,
  type Goal,
  goalRuns,
  longSteps,
  shorterFit,
  taperWeeks,
  TARGET,
} from '../../src/shared/model/goalplan.ts';
import { cardioCards } from '../../src/shared/model/cardiocards.ts';
import { emptyStore } from '../../src/shared/model/coach.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { exerciseOf, saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { defaultGoals } from '../../src/shared/model/goals.ts';
import { goalKeyDays } from '../../src/shared/model/gymdays.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { MON } from '../fixtures.ts';

// Get quicker (1 Jan): only it has the hard session these tests read.
const RIDE: Goal = { dist: 'ride100', days: [2, 4, 6], longDay: 6, from: 75, start: MON, aim: 'quicker' };
const SWIM: Goal = { dist: 'swim1500', days: [1, 3, 5], longDay: 5, from: 600, start: MON, aim: 'quicker' };
const longs = (g: Goal): (number | string)[] =>
  buildGoal(g).weeks.map((w) => (w.kind === 'easier' ? `(${w.long})` : (w.long ?? w.kind)));

describe('a ride goal', () => {
  it('long rides step up by 20% or 15 minutes, past 3 hours to 4 hours for 100 km', () => {
    expect(TARGET.ride100).toBe(240);
    expect(longSteps(75, 240, 'cycle').map((s) => (s.easier ? `(${s.long})` : s.long))).toEqual([
      90,
      105,
      125,
      150,
      '(100)',
      180,
      215,
      240,
    ]);
    // Runs keep 10% or 5 minutes.
    expect(
      longSteps(75, 120)
        .slice(0, 3)
        .map((s) => s.long),
    ).toEqual([80, 85, 90]);
  });
  it('without a date, long rides step up by about a fifth past 3 hours too (owner, 22 Dec), then hold', () => {
    const g: Goal = { ...RIDE, from: 150 },
      w = buildGoal(g).weeks;
    expect(g.date).toBeUndefined();
    expect(w.map((x) => [x.kind, x.long])).toEqual([
      ['build', 180],
      ['build', 215],
      ['build', 240],
      ['hold', 240],
    ]);
    expect(longs({ ...RIDE, dist: 'ride160', from: 180 })).toEqual([215, 255, 305, 360, '(240)']);
  });
  it('a 14-day taper for the events over 3 hours, a week for the 50 km ride', () => {
    expect(taperWeeks({ dist: 'ride100' })).toBe(2);
    expect(taperWeeks({ dist: 'ride160' })).toBe(2);
    expect(taperWeeks({ dist: 'ride50' })).toBe(1);
    expect(taperWeeks({ dist: 'swim3800' })).toBe(1);
    const g: Goal = { ...RIDE, date: addD(MON, 7 * 9 + 6) };
    expect(longs(g)).toEqual([90, 105, 125, 150, '(100)', 180, 215, 240, 145, 'race']);
    expect(buildGoal(g).fit).toBe('ok');
    expect(buildGoal(g).weeks.at(-2)?.kind).toBe('taper');
  });
  it('no hard ride in the first four weeks; with three days, one a week after', () => {
    const g: Goal = { ...RIDE, date: addD(MON, 7 * 9 + 6) },
      w = buildGoal(g).weeks;
    expect(w.slice(0, 4).some((x) => x.hard)).toBe(false);
    expect(w[5]?.hard).toBe('intervals');
    expect(buildGoal({ ...g, days: [2, 6] }).weeks.some((x) => x.hard)).toBe(false);
  });
  it('the week: rides on the plan’s days, the event on its day, and the person’s runs stay as listed', () => {
    const g: Goal = { ...RIDE, date: addD(MON, 7 * 9 + 6) },
      plan: CardioPlan = {
        ...defaultCardio(MON),
        own: true,
        goal: g,
        fixed: [{ id: 'c1', day: 0, act: 'run', type: 'easy', mins: 30 }],
      };
    const wk = weekPlan({ plan, date: addD(MON, 7 * 5) });
    expect(wk.sessions.filter((s) => s.id.startsWith('g')).every((s) => s.act === 'cycle')).toBe(true);
    expect(wk.sessions.find((s) => s.type === 'long')?.desc).toBe('180 min, chatty pace');
    expect(wk.sessions.find((s) => s.id === 'c1')?.act).toBe('run');
    const race = weekPlan({ plan, date: g.date as string }).sessions.find((s) => s.id === 'race');
    expect(race?.desc).toBe('Event day: 100 km ride');
    expect(race?.act).toBe('cycle');
    // No pick-ups in a ride plan.
    expect(goalRuns(g, addD(MON, 7 * 5)).some((r) => r.pickups)).toBe(false);
  });
  it('the date check speaks of rides; a shorter route on the same date is a ride', () => {
    const g: Goal = { ...RIDE, date: addD(MON, 7 * 5 + 6) },
      b = buildGoal(g);
    expect(b.fit).toBe('short');
    expect(fitWords(g, b)).toBe(
      'There are 6 weeks to go. Stepping up from your 1 h 15 min ride gets to about 2 h 30 min by then.',
    );
    expect(shorterFit(g)).toBe('ride50');
  });
});

describe('a pool-swim goal', () => {
  it('long swims in metres: 10% or 100 m, 200 m past 1000 m, to the full distance', () => {
    expect(longSteps(600, 1500, 'swim').map((s) => (s.easier ? `(${s.long})` : s.long))).toEqual([
      700,
      800,
      900,
      1000,
      '(650)',
      1200,
      1400,
      1500,
    ]);
  });
  it('the week: swims by the metre, the long one without stopping', () => {
    const g: Goal = { ...SWIM, date: addD(MON, 7 * 9 + 5) },
      plan: CardioPlan = { ...defaultCardio(MON), own: true, goal: g };
    // Week 1 is an easy week at 600 m (one spare week); week 2 is the first step.
    const wk = weekPlan({ plan, date: addD(MON, 7) });
    const long = wk.sessions.find((s) => s.type === 'long');
    expect(long?.act).toBe('swim');
    expect(long?.km).toBe(0.7);
    expect(long?.desc).toBe('700 m without stopping, easy');
    const easy = wk.sessions.find((s) => s.type === 'easy');
    expect(easy?.desc).toBe('400 m, easy');
    expect(weekPlan({ plan, date: g.date as string }).sessions.find((s) => s.id === 'race')?.desc).toBe(
      'Event day: 1500 m swim',
    );
  });
  it('the date check in metres', () => {
    const g: Goal = { ...SWIM, date: addD(MON, 7 * 4 + 5) },
      b = buildGoal(g);
    expect(b.fit).toBe('short');
    expect(fitWords(g, b)).toBe(
      'There are 5 weeks to go. Stepping up from your 600 m swim gets to about 1000 m by then.',
    );
  });
});

describe('a ride or swim plan’s cards and key days', () => {
  function withPlan(p: CardioPlan): Cfg {
    const c = defaultCfg();
    c.settings.start = MON;
    c.goals = defaultGoals();
    const r = saveCardio(c, p, MON);
    if (!r.ok) throw new Error(r.problem);
    return r.cfg;
  }
  const plan = (g: Goal): CardioPlan => ({
    ...defaultCardio(MON),
    own: true,
    fixed: [{ id: 'c1', act: 'run', day: 3, type: 'easy', mins: 30 }],
    goal: g,
  });
  it('Plan finished: keep these rides, with the run kept as it was; or stop the plan', () => {
    const g: Goal = { ...RIDE, date: addD(MON, 7 * 9 + 6) },
      c = withPlan(plan(g)),
      t = finishedFrom(g) ?? '',
      card = cardioCards({ cfg: c, store: emptyStore(), today: t, longest: null })[0];
    expect(card).toMatchObject({
      id: 'cardio:goal:done',
      body: 'Rides on Tuesday, Thursday and Saturday, with a 1 h 15 min long ride.',
      label: 'Keep these rides as my week',
    });
    expect(card?.alt?.label).toBe('Stop the plan');
    const r = card?.accept({ cfg: c, store: emptyStore(), today: t, record: (_a, b) => b });
    if (!r?.ok) throw new Error('not accepted');
    const kept = exerciseOf(r.cfg).plan?.cardio;
    expect(kept?.goal).toBeUndefined();
    expect(kept?.fixed.map((s) => `${s.act}:${s.day}`)).toEqual(['run:3', 'cycle:2', 'cycle:4', 'cycle:6']);
  });
  it('no “No runs logged” rebuild for a ride plan', () => {
    const g: Goal = { ...RIDE, date: addD(MON, 7 * 9 + 6) },
      c = withPlan(plan(g)),
      t = addD(MON, 21);
    expect(
      cardioCards({ cfg: c, store: emptyStore(), today: t, longest: null, runs: { last: null, longest: 70 } }).map(
        (x) => x.id,
      ),
    ).not.toContain('cardio:goal:gap');
  });
  it('key days by their own names', () => {
    expect(goalKeyDays({ ...RIDE, date: addD(MON, 7 * 9 + 6) }).map((k) => k.name)).toEqual(['hard ride', 'long ride']);
    expect(goalKeyDays({ ...SWIM }).map((k) => k.name)).toEqual(['hard swim', 'long swim']);
  });
});
