// Cardio experience, design B (Tom, 1 Jan 11:07): the history scale, "At the moment?" with when a break began, and
// how long you can keep going today, mapped to the plan's level, a returner's easy weeks, the run/walk stage and the
// words on "What this means for you". Made-up people only.
import { describe, expect, it } from 'vitest';
import {
  abilityFrom,
  backWeeks,
  type Break,
  type Exp,
  expFromPlan,
  expGap,
  expLevel,
  expMeans,
  expOf,
  type Hist,
  HIST_RUN,
  newerOf,
  withRunExp,
} from '../../src/shared/model/experience.ts';
import {
  type CardioPlan,
  cleanCardio,
  defaultCardio,
  newAtSomething,
  runEasyNow,
  runEasyWeeksFrom,
  weekPlan,
} from '../../src/shared/model/cardio.ts';
import { addD } from '../../src/shared/model/dates.ts';
import type { RunAnswer } from '../../src/shared/model/runwalk.ts';
import * as F from '../../src/app/lib/flow.ts';
import { both, freshEach } from './helpers.ts';

freshEach();
const T = '2026-12-28';
const e = (hist: Hist, today: RunAnswer | 'under' | 'over', brk: Break | null = null): Exp => ({
  hist,
  now: hist === 'regular' || hist === 'lots' ? (brk ? 'break' : 'yes') : null,
  brk,
  today,
});
const base = (): CardioPlan => ({ ...defaultCardio(T), acts: ['run'] });

describe('running: every history and break, at every "today"', () => {
  const TODAY: [RunAnswer, number | null][] = [
    ['walk', 0],
    ['1', 1],
    ['5', 5],
    ['20', 10],
    ['30', null],
  ];
  const WANT: [Hist, Break | null, string, number][] = [
    ['beginner', null, 'new', 0],
    ['tried', null, 'new', 0],
    ['new', null, 'new', 0],
    ['regular', null, 'some', 0],
    ['regular', 'lt3', 'some', 6],
    ['regular', '3to12', 'some', 6],
    ['regular', '1y', 'new', 0],
    ['lots', null, 'lots', 0],
    ['lots', 'lt3', 'lots', 4],
    ['lots', '3to12', 'lots', 4],
    ['lots', '1y', 'lots', 6],
  ];
  for (const [hist, brk, level, weeks] of WANT)
    for (const [today, stage] of TODAY)
      it(`${hist}${brk ? `, stopped ${brk}` : ''}, today ${today}: ${level}, ${weeks} easy weeks, stage ${stage}`, () => {
        const x = e(hist, today, brk);
        expect(expLevel('run', x)).toBe(level);
        expect(backWeeks('run', x)).toBe(weeks);
        const p = withRunExp(base(), x, T);
        expect([p.runAns, p.runLevel, p.runFrom, p.runHist, p.runBreak ?? null]).toEqual([today, level, T, hist, brk]);
        expect(p.rw?.stage ?? null).toBe(stage);
        // Opened again, the same answers.
        expect(expFromPlan(p, 'run')).toEqual(x);
      });
  it('five steps, in order', () => {
    expect(HIST_RUN).toEqual(['beginner', 'tried', 'new', 'regular', 'lots']);
  });
});

describe('what is asked, in order', () => {
  it('the history first, then "At the moment?" (Regular and Experienced only), the break, then today', () => {
    expect(expGap('run', null)).toBe('hist');
    expect(expGap('run', { hist: 'new' })).toBe('today');
    expect(expGap('run', { hist: 'lots' })).toBe('now');
    expect(expGap('run', { hist: 'lots', now: 'break' })).toBe('brk');
    expect(expGap('run', { hist: 'lots', now: 'break', brk: '3to12' })).toBe('today');
    expect(expGap('run', e('lots', '20', '3to12'))).toBeNull();
  });
  it('a break on a history that doesn’t ask it is dropped; a ride’s "today" is its own', () => {
    expect(expOf('run', { hist: 'tried', now: 'break', brk: '1y', today: '5' })).toEqual({
      hist: 'tried',
      now: null,
      brk: null,
      today: '5',
    });
    expect(expOf('cycle', { hist: 'regular', now: 'yes', today: '30' }).today).toBeNull();
    expect(expOf('run', { hist: 'regular', now: 'yes', today: 'over' }).today).toBeNull();
  });
  it('running for under six months, where the history says it', () => {
    expect([newerOf(e('tried', '30')), newerOf(e('regular', '30')), newerOf(e('lots', '30', '1y'))]).toEqual([
      true,
      null,
      false,
    ]);
  });
});

describe('ride, swim and row: three steps, today in minutes (a swim in metres)', () => {
  it('under 30 minutes or 400 m is New whatever the history; Regular is Some; a break under a year: 4 easy weeks', () => {
    expect(expLevel('swim', e('regular', 'under'))).toBe('new');
    expect(expLevel('swim', e('regular', 'over'))).toBe('some');
    expect(expLevel('cycle', e('new', 'over'))).toBe('new');
    expect(expLevel('row', e('beginner', 'over'))).toBe('new');
    expect(backWeeks('row', e('regular', 'over', '3to12'))).toBe(4);
    expect(expLevel('row', e('regular', 'over', '1y'))).toBe('new');
    expect(backWeeks('row', e('regular', 'over', '1y'))).toBe(0);
  });
  it('kept with the history and break; opened again as answered', () => {
    const ab = abilityFrom('swim', e('regular', 'over', 'lt3'), undefined, T);
    expect(ab).toEqual({ ans: 'over', hist: 'regular', brk: 'lt3', level: 'some', from: T });
    const p = { ...base(), acts: ['swim' as const], ability: { swim: ab as NonNullable<typeof ab> } };
    expect(expFromPlan(p, 'swim')).toEqual(e('regular', 'over', 'lt3'));
    // The swim's questions in metres.
    expect(expMeans('swim', e('beginner', 'under'))?.start).toBe(
      'Your swims start under 400 m, where you are today. Distance plans start from 400 m.',
    );
  });
  it('a swim back after a break: no hard session for four weeks, then as planned', () => {
    const ab = abilityFrom('swim', e('regular', 'over', 'lt3'), undefined, T);
    const p = { ...base(), acts: ['swim' as const], ability: { swim: ab as NonNullable<typeof ab> } };
    expect(newAtSomething(p, T)).toBe(true);
    expect(newAtSomething(p, addD(T, 21))).toBe(true);
    expect(newAtSomething(p, addD(T, 28))).toBe(false);
  });
});

describe('Tom’s example: Experienced, 6 months off, about 20 minutes today', () => {
  const tom = e('lots', '20', '3to12');
  it('"What this means for you"', () => {
    expect(expMeans('run', tom)).toEqual({
      name: 'Experienced, returning',
      start: 'Your runs start from about 20 minutes, where you are today: run 20 min, walk 2 min, run 5 min.',
      plan: 'Run/walk stages up to 30 minutes, with no long or harder runs until they’re done. Easy runs only for your first four weeks back, then harder runs where your week has room, as for an experienced runner.',
    });
  });
  it('the plan: no hard run for four weeks, then the Lots rules (off the ladder)', () => {
    const p = { ...withRunExp(base(), { ...tom, today: '30' }, T), perWeek: 4 };
    expect(runEasyNow(p, addD(T, 21))).toBe(true);
    expect(runEasyNow(p, addD(T, 28))).toBe(false);
    expect(runEasyWeeksFrom(p, T)).toBe(4);
    expect(runEasyWeeksFrom(p, addD(T, 14))).toBe(2);
    const hard = (d: string) => weekPlan({ plan: p, date: d }).sessions.filter((s) => s.hard).length;
    expect(hard(addD(T, 21))).toBe(0);
    expect(hard(addD(T, 28))).toBeGreaterThan(0);
  });
  it('a new runner at 30 minutes today: six easy weeks', () => {
    const p = { ...withRunExp(base(), e('new', '30'), T), perWeek: 4 };
    expect(runEasyWeeksFrom(p, T)).toBe(6);
    expect(runEasyNow(p, addD(T, 35))).toBe(true);
    expect(runEasyNow(p, addD(T, 42))).toBe(false);
  });
  it('an experienced runner running now: no easy weeks', () => {
    const p = withRunExp(base(), e('lots', '30'), T);
    expect(runEasyNow(p, T)).toBe(false);
    expect(expMeans('run', e('lots', '30'))?.plan).toBe(
      'Harder runs where your week has room; runs can go on days in a row.',
    );
  });
});

describe('stored plans (beta: no old answers kept)', () => {
  it('"About 10 minutes" and the old ride minutes are left out; the history and break kept', () => {
    const c = cleanCardio({
      ...base(),
      runAns: '10',
      runHist: 'lots',
      runBreak: '3to12',
      ability: { cycle: { ans: '20', level: 'new', from: T } },
    });
    expect(c?.runAns).toBeUndefined();
    expect([c?.runHist, c?.runBreak]).toEqual(['lots', '3to12']);
    expect(c?.ability).toBeUndefined();
  });
});

describe('set-up: the Cardio page asks it and the plan keeps it', () => {
  it('Next names what is missing, each by its question', () => {
    const d = both({
      cardioActs: ['run', 'swim'],
      cardioExp: {
        run: { hist: 'lots', now: null, brk: null, today: null },
        swim: { hist: null, now: null, brk: null, today: null },
      },
    });
    expect(F.exGaps('ex-cardio', d).map((g) => g.problem)).toEqual(
      expect.arrayContaining(['Choose whether you’re running at the moment', 'Choose your swimming experience']),
    );
  });
  it('saved: the run’s and the swim’s answers, as the plan keeps them', () => {
    const d = both({
      cardioActs: ['run', 'swim'],
      cardioPerAct: { run: 2, swim: 1 },
      cardioExp: { run: e('lots', '20', '3to12'), swim: e('regular', 'over') },
    });
    const p = F.fillCardio(F.fillExercise(d), T);
    expect([p.runAns, p.runLevel, p.runHist, p.runBreak, p.rw?.stage]).toEqual(['20', 'lots', 'lots', '3to12', 10]);
    expect(p.ability?.swim).toMatchObject({ ans: 'over', hist: 'regular', level: 'some' });
  });
  it('Run unticked takes its answers with it', () => {
    const d = both({ cardioActs: ['run'], cardioExp: { run: e('tried', '5') } });
    expect(F.toggleAct(d, 'run').cardioExp?.run).toBeUndefined();
  });
});
