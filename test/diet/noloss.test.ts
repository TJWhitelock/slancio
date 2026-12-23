// "No loss target" (kept on 22 Dec when the health answers went): worked out only from what the person entered. Under
// 18 (from Born) or BMI under 18.5 (the calculator's kept height with the latest weigh-in, else its weight; or a height
// and weight being typed): no "Lose fat", and a typed target held at 1,400 / 1,900 with no "use anyway". The plain
// floors for everyone else. Made-up plans only.
import { describe, expect, it } from 'vitest';
import * as plan from '../../src/app/lib/changes/plan.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { kcalCheck, kcalFloor } from '../../src/app/lib/kcalfloor.ts';
import { aimsFor, holdFloor, kcalRuleNow, noLossFor, noLossOf } from '../../src/app/lib/noloss.ts';
import { suggestTargets } from '../../src/app/lib/setup.ts';
import { today } from '../../src/shared/model/dates.ts';
import { useDocs } from '../fixtures.ts';

const T = '2026-12-20';
const calc = { born: 1996, height: 170, weight: 60, day: 'sit' as const, sessions: 0 as const, aim: 'keep' as const };

describe('who has no loss target', () => {
  it('under 18 from Born, and BMI under 18.5 from the calculator; nobody else', () => {
    expect(noLossOf({ born: '1996-03' }, T)).toBe(false);
    expect(noLossOf({ born: '2010-01' }, T)).toBe(true);
    expect(noLossOf({ born: '1996-03', calc: { ...calc, weight: 52 } }, T)).toBe(true);
    expect(noLossOf({ born: '1996-03', calc }, T)).toBe(false);
  });
  it('BMI from the latest weigh-in when there is one, else the calculator’s weight', () => {
    expect(noLossOf({ born: '1996-03', calc }, T, 52)).toBe(true);
    expect(noLossOf({ born: '1996-03', calc: { ...calc, weight: 52 } }, T, 60)).toBe(false);
  });
  it('a height and weight being typed count before anything is kept', () => {
    expect(noLossFor(false, { height: 170, weight: 52 })).toBe(true);
    expect(aimsFor(false, { height: 170, weight: 52 })).toEqual(['keep', 'gain']);
    expect(aimsFor(false, { height: 170, weight: 60 })).toEqual(['lose', 'keep', 'gain']);
    expect(aimsFor(true)).toEqual(['keep', 'gain']);
  });
});

describe('the floors on a typed target', () => {
  it('held: the lowest suggested is the floor, with no "use anyway"', () => {
    const r = { hold: true };
    expect(kcalFloor('female', r)).toEqual({ stop: 1400, check: 1400 });
    expect(kcalCheck(1399, 'female', r)).toBe('stop');
    expect(kcalCheck(1400, 'female', r)).toBe('ok');
    expect(kcalFloor('male', r)).toEqual({ stop: 1900, check: 1900 });
    expect(holdFloor('female')).toBe(1400);
  });
  it('the plain floors otherwise', () => {
    expect(kcalFloor('female')).toEqual({ stop: 1200, check: 1400 });
    expect(kcalFloor('female', { hold: false })).toEqual({ stop: 1200, check: 1400 });
  });
  it('the plan’s rule follows Born: a typed 1,300 refused under 18, asked about otherwise', () => {
    useDocs({}, (c) => {
      c.settings.sex = 'female';
      c.settings.born = `${Number(today().slice(0, 4)) - 16}-01`;
    });
    expect(kcalRuleNow()).toEqual({ hold: true });
    const was = cfg().settings.kcal;
    plan.setNumSetting('kcal', '1300', { lowOk: true });
    expect(cfg().settings.kcal).toBe(was);
    useDocs({}, (c) => {
      c.settings.sex = 'female';
      c.settings.born = '1996-03';
    });
    expect(kcalRuleNow()).toEqual({ hold: false });
    plan.setNumSetting('kcal', '1300', { lowOk: true });
    expect(cfg().settings.kcal).toBe(1300);
  });
});

describe('the calculator', () => {
  const body = {
    sex: 'female' as const,
    age: 30,
    height: 165,
    weight: 62,
    day: 'sit' as const,
    sessions: 1 as const,
    aim: 'keep' as const,
  };
  it('offers no Lose fat when held', () => {
    expect(suggestTargets({ ...body, aim: 'lose', pace: 'gentle', hold: true })).toBeNull();
    expect(suggestTargets({ ...body, aim: 'lose', pace: 'gentle' })).not.toBeNull();
  });
  it('never goes under the held floor', () => {
    const small = { ...body, height: 150, weight: 45, age: 60 };
    expect(suggestTargets({ ...small, hold: true })?.kcal).toBeGreaterThanOrEqual(1400);
  });
});
