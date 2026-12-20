// Health answers, food (backlog C1–C4, owner, 20 Dec, every Recommended answer): no "Lose fat" and targets held at
// 1,400 / 1,900 for pregnancy, breastfeeding (unless switched back on after six weeks), eating now or in the past,
// under 18 and a BMI under 18.5; 330 kcal a day more while breastfeeding and 200 from the start of the last three
// months of pregnancy (Q13), on maintenance and the floors. The target changes from today; days gone by keep theirs.
// Made-up plans only.
import { beforeEach, describe, expect, it } from 'vitest';
import * as plan from '../../src/app/lib/changes/plan.ts';
import { dayTargets } from '../../src/app/lib/dated.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { applyFood, foodDue, gatesOf, holdFloor, kcalRule, kcalWanted, lateFrom } from '../../src/app/lib/health.ts';
import { kcalCheck, kcalFloor } from '../../src/app/lib/kcalfloor.ts';
import { suggestTargets } from '../../src/app/lib/setup.ts';
import { addD, today } from '../../src/shared/model/dates.ts';
import type { Health } from '../../src/shared/model/healthanswers.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

const T = '2026-12-20';
const her = { sex: 'female' as const, born: '1996-03' };
const g = (h: Partial<Health>, p: Partial<Cfg['settings']> = {}, t = T) => gatesOf({ v: 1, ...h }, { ...her, ...p }, t);

describe('which answers hold the targets (no "Lose fat")', () => {
  it('pregnant, eating now or in the past, under 18 and BMI under 18.5; nothing said changes nothing', () => {
    expect(g({}).noLoss).toBe(false);
    expect(g({ baby: 'no', eat: 'no', cond: true }).noLoss).toBe(false);
    expect(g({ baby: 'pregnant' }).noLoss).toBe(true);
    expect(g({ eat: 'now' }).noLoss).toBe(true);
    expect(g({ eat: 'past' }).noLoss).toBe(true);
    expect(g({}, { born: '2010-01' }).noLoss).toBe(true);
    expect(g({}, { calc: { born: 1996, height: 170, weight: 52, day: 'sit', sessions: 0, aim: 'keep' } }).noLoss).toBe(
      true,
    );
    expect(g({}, { calc: { born: 1996, height: 170, weight: 60, day: 'sit', sessions: 0, aim: 'keep' } }).noLoss).toBe(
      false,
    );
  });
  it('the pregnancy answers count only on a plan that says female', () => {
    expect(g({ baby: 'pregnant' }, { sex: 'male' }).noLoss).toBe(false);
    expect(g({ baby: 'pregnant' }, { sex: 'unsaid' }).easy).toBe(false);
  });
  it('breastfeeding: held, unless "Offer Lose fat" is on and six weeks have passed', () => {
    const feed = { baby: 'had' as const, feed: true, ago: 'u6' as const, agoOn: T };
    expect(g(feed).noLoss).toBe(true);
    expect(g({ ...feed, lossOk: true }).noLoss).toBe(true);
    expect(g({ ...feed, lossOk: true }).lossOffer).toBe(false);
    expect(g({ ...feed, lossOk: true }, {}, addD(T, 42)).noLoss).toBe(false);
    expect(g({ ...feed, ago: 'w6' }).lossOffer).toBe(true);
    expect(g({ ...feed, ago: 'w6', lossOk: true }).noLoss).toBe(false);
  });
});

describe('calories added', () => {
  it('330 a day while breastfeeding', () => {
    expect(g({ baby: 'had', feed: true }).add).toBe(330);
    expect(g({ baby: 'had', feed: false }).add).toBe(0);
  });
  it('200 a day from the first of the month three before the due month', () => {
    expect(lateFrom('2027-06')).toBe('2027-03-01');
    expect(lateFrom('2027-02')).toBe('2026-11-01');
    const p = { baby: 'pregnant' as const, due: '2027-06' };
    expect(g(p)).toMatchObject({ add: 0, addFrom: '2027-03-01' });
    expect(g(p, {}, '2027-03-01')).toMatchObject({ add: 200, addFrom: null });
    expect(g({ baby: 'pregnant' })).toMatchObject({ add: 0, addFrom: null });
  });
});

describe('the floors on a typed target', () => {
  it('held: the lowest suggested is the floor, with no "use anyway"', () => {
    const r = kcalRule(g({ baby: 'pregnant' }));
    expect(kcalFloor('female', r)).toEqual({ stop: 1400, check: 1400 });
    expect(kcalCheck(1399, 'female', r)).toBe('stop');
    expect(kcalCheck(1400, 'female', r)).toBe('ok');
    expect(kcalFloor('male', r)).toEqual({ stop: 1900, check: 1900 });
    expect(holdFloor(g({ baby: 'pregnant' }), 'female')).toBe(1400);
  });
  it('breastfeeding adds 330 to both floors', () => {
    const r = kcalRule(g({ baby: 'had', feed: true, ago: 'w6', agoOn: T, lossOk: true }));
    expect(kcalFloor('female', r)).toEqual({ stop: 1530, check: 1730 });
    expect(kcalFloor('female', kcalRule(g({ baby: 'had', feed: true })))).toEqual({ stop: 1730, check: 1730 });
  });
  it('the plain floors are unchanged without answers', () => {
    expect(kcalFloor('female')).toEqual({ stop: 1200, check: 1400 });
    expect(kcalFloor('female', kcalRule(g({})))).toEqual({ stop: 1200, check: 1400 });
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
  it('adds the calories to maintenance', () => {
    const plain = suggestTargets(body),
      more = suggestTargets({ ...body, extra: 330 });
    expect((more?.tdee ?? 0) - (plain?.tdee ?? 0)).toBe(330);
    expect(more?.kcal).toBe(Math.round(((plain?.tdee ?? 0) + 330) / 50) * 50);
  });
  it('never goes under the held floor plus what is added', () => {
    const small = { ...body, height: 150, weight: 45, age: 60 };
    expect(suggestTargets({ ...small, hold: true, extra: 200 })?.kcal).toBeGreaterThanOrEqual(1600);
  });
});

describe('the calorie target, from today', () => {
  const her2 = (kcal: number, h?: Health): void =>
    useDocs({ [MON]: { t: {} } as never }, (c) => {
      c.settings.sex = 'female';
      c.settings.born = '1996-03';
      c.settings.kcal = kcal;
      c.settings.track.food = 'mfp';
      c.settings.track.kcal = true;
      if (h) c.settings.health = h;
    });
  beforeEach(() => her2(2000));
  it('a target under the held floor goes up to it from today; the days gone by keep theirs', () => {
    her2(1300, { v: 1, eat: 'past' });
    expect(foodDue()).toBe(true);
    applyFood();
    expect(cfg().settings.kcal).toBe(1400);
    expect(dayTargets(MON).kcal).toBe(1300);
    expect(dayTargets(today()).kcal).toBe(1400);
    expect(foodDue()).toBe(false);
  });
  it('breastfeeding adds 330 once, and takes it back when no longer said', () => {
    her2(2000, { v: 1, baby: 'had', feed: true });
    applyFood();
    expect(cfg().settings.kcal).toBe(2330);
    expect(cfg().settings.health?.added).toBe(330);
    applyFood();
    expect(cfg().settings.kcal).toBe(2330);
    (cfg().settings.health as Health).feed = false;
    applyFood();
    expect(cfg().settings.kcal).toBe(2000);
    expect(cfg().settings.health?.added).toBeUndefined();
    expect(dayTargets(MON).kcal).toBe(2000);
  });
  it('the last three months add 200 on the first opening from their first day', () => {
    const due = `${addD(today(), 62).slice(0, 7)}`;
    her2(2000, { v: 1, baby: 'pregnant', due });
    expect(foodDue()).toBe(true);
    applyFood();
    expect(cfg().settings.kcal).toBe(2200);
    const later = `${addD(today(), 200).slice(0, 7)}`;
    her2(2000, { v: 1, baby: 'pregnant', due: later });
    expect(foodDue()).toBe(false);
  });
  it('no target, nothing to add', () => {
    her2(0, { v: 1, baby: 'had', feed: true });
    expect(kcalWanted(0, cfg().settings.health, g({ baby: 'had', feed: true }), 'female')).toBeNull();
    expect(foodDue()).toBe(false);
  });
  it('a typed target is held to the floor, with no override, and counts what is added as in it', () => {
    her2(2000, { v: 1, baby: 'pregnant' });
    expect(plan.setNumSetting('kcal', '1300', { lowOk: true })).toBe(true);
    expect(cfg().settings.kcal).toBe(2000);
    plan.setNumSetting('kcal', '1500');
    expect(cfg().settings.kcal).toBe(1500);
    her2(2000, { v: 1, baby: 'had', feed: true, added: 330 });
    plan.setNumSetting('kcal', '2100');
    expect(cfg().settings.health?.added).toBe(330);
    applyFood();
    expect(cfg().settings.kcal).toBe(2100);
  });
});
