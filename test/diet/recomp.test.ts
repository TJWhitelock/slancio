// "Lose fat, build muscle" (recomposition, batch O3, 30 Dec; owner-approved): a fourth "Your weight" choice, offered
// only while weight training is planned, never under "no loss target", and not with Moderate protein on. About 5% under maintenance, never more than
// 300 kcal under; protein 1.8 g per kg; no pace. Research: nutrition 1.4.4 (maintenance to a 10–15% deficit, protein
// 1.6–2.2 g/kg, judged by waist and strength), exercise 4.3.3. Moderate protein (0.8 g per kg, never above 1.3) can't
// give that protein, so the choice isn't offered with it on (30 Dec). Made-up people only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import * as F from '../../src/app/lib/flow.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { setFoodSwitch } from '../../src/app/lib/foodprefs.ts';
import { aimOffered, aimsFor, noLossText, recompFor, recompNow } from '../../src/app/lib/noloss.ts';
import {
  bodyOf,
  keptOf,
  pacesFor,
  proteinPerKg,
  proteinWhy,
  RECOMP_LINE,
  suggestTargets,
} from '../../src/app/lib/setup.ts';
import { cleanCalc } from '../../src/shared/model/validate.ts';
import { useDocs } from '../fixtures.ts';

const jo = {
  sex: 'female' as const,
  age: 28,
  height: 165,
  weight: 60,
  day: 'sit' as const,
  sessions: 2 as const,
  lifts: true,
};
const r50 = (n: number) => Math.round(n / 50) * 50;

describe('the targets', () => {
  it('about 5% under maintenance, protein 1.8 g per kg, and no pace asked', () => {
    const keep = suggestTargets({ ...jo, aim: 'keep' }),
      r = suggestTargets({ ...jo, aim: 'recomp' });
    if (!keep || !r) throw new Error('no suggestion');
    expect(r.kcal).toBe(r50(keep.tdee * 0.95));
    expect(r.kcal).toBeLessThan(keep.kcal);
    expect(r.perKg).toBe(1.8);
    expect(r.protein).toBe(110);
    expect(pacesFor('recomp')).toEqual([]);
    expect(proteinPerKg('recomp', true, 30)).toBe(1.8);
  });
  it('never more than 300 kcal under maintenance, even where 5% is more', () => {
    // Maintenance about 9,600 kcal: 5% would be about 480 under.
    const big = {
        sex: 'male' as const,
        age: 25,
        height: 230,
        weight: 300,
        day: 'manual' as const,
        sessions: 3 as const,
        lifts: true,
      },
      r = suggestTargets({ ...big, aim: 'recomp' });
    if (!r) throw new Error('no suggestion');
    expect(r.tdee * 0.05).toBeGreaterThan(300);
    expect(r.kcal).toBeGreaterThanOrEqual(r.tdee - 300);
    expect(r.low).toBeGreaterThanOrEqual(r.tdee - 300);
  });
  it('only while lifting: the same answers without it give nothing', () => {
    // Everything else stands: no pace is needed, the age and BMI allow a loss, nothing held.
    expect(suggestTargets({ ...jo, aim: 'recomp', lifts: true })).not.toBeNull();
    expect(suggestTargets({ ...jo, aim: 'recomp', lifts: false })).toBeNull();
    expect(suggestTargets({ ...jo, aim: 'recomp', lifts: undefined })).toBeNull();
  });
  it('never under "no loss target": held (under 18), or BMI under 18.5 from what is typed', () => {
    expect(suggestTargets({ ...jo, aim: 'recomp', hold: false })).not.toBeNull();
    expect(suggestTargets({ ...jo, aim: 'recomp', hold: true })).toBeNull();
    // 165 cm: 51 kg is BMI 18.7, 50 kg BMI 18.4.
    expect(suggestTargets({ ...jo, aim: 'recomp', weight: 51 })).not.toBeNull();
    expect(suggestTargets({ ...jo, aim: 'recomp', weight: 50 })).toBeNull();
  });
  it('the same lowest figures as Lose: 1,400 for women and 1,900 for men, unless the usual need is lower', () => {
    const small = {
        sex: 'female' as const,
        age: 60,
        height: 150,
        weight: 42,
        day: 'sit' as const,
        sessions: 1 as const,
        lifts: true,
      },
      man = { ...small, sex: 'male' as const, age: 50, height: 160, weight: 55 };
    const her = suggestTargets({ ...small, aim: 'recomp' }),
      him = suggestTargets({ ...man, aim: 'recomp' });
    // Her usual need is about 1,345, under 1,400: the lowest is it, to the 50 above.
    expect(her?.kcal).toBe(1350);
    expect(her?.kcal).toBe(suggestTargets({ ...small, aim: 'lose', pace: 'gentle' })?.kcal);
    expect(her?.low).toBe(1350);
    expect(him?.kcal).toBe(1900);
    expect(him?.low).toBe(1900);
  });
  it('not with Moderate protein on: the same answers give nothing; Moderate protein’s own figure stays 0.8 g per kg', () => {
    expect(suggestTargets({ ...jo, aim: 'recomp', moderate: false })).not.toBeNull();
    expect(suggestTargets({ ...jo, aim: 'recomp', moderate: true })).toBeNull();
    const keep = suggestTargets({ ...jo, aim: 'keep', moderate: true });
    expect(keep?.perKg).toBe(0.8);
    expect(keep?.protein).toBe(50);
  });
  it('no weekly change, ever: its line says the weight may hardly change', () => {
    expect(suggestTargets({ ...jo, aim: 'recomp' })?.weekKg).toBe(0);
  });
  it('protein’s reason is the lifting-while-losing one', () => {
    const r = suggestTargets({ ...jo, aim: 'recomp' });
    if (!r) throw new Error('no suggestion');
    expect(proteinWhy(r, { ...jo, aim: 'recomp' })).toBe('1.8 g per kg, because you lift while losing fat');
  });
  it('the line under the choice says what it aims for, from the research', () => {
    expect(RECOMP_LINE).toBe('Your weight may hardly change. Watch your waist and your lifts over three months.');
  });
});

describe('kept and cleaned', () => {
  it('kept with no pace, back as it was; a pace with it is dropped', () => {
    const k = keptOf({ ...jo, aim: 'recomp', pace: 'gentle' }, 2026);
    expect(k).toEqual({ born: 1998, height: 165, weight: 60, day: 'sit', sessions: 2, aim: 'recomp' });
    if (!k) throw new Error('none');
    expect(cleanCalc(k)).toEqual(k);
    expect(cleanCalc({ ...k, pace: 'gentle' })).toEqual(k);
    expect(bodyOf(k, 'female', 59, 2026)).toMatchObject({ aim: 'recomp', pace: null, weight: 59 });
  });
});

describe('where it is offered', () => {
  const body = { height: 170, weight: 70 };
  it('a fourth choice with weight training planned; not without it, nor under "no loss target"', () => {
    expect(aimsFor(false, body, true)).toEqual(['lose', 'keep', 'gain', 'recomp']);
    expect(aimsFor(false, body, false)).toEqual(['lose', 'keep', 'gain']);
    expect(aimsFor(false, body)).toEqual(['lose', 'keep', 'gain']);
    expect(aimsFor(true, body, true)).toEqual(['keep', 'gain']);
    expect(aimsFor(false, { height: 170, weight: 50 }, true)).toEqual(['keep', 'gain']);
    expect(aimOffered('recomp', false, body, true)).toBe(true);
    expect(aimOffered('recomp', false, body, false)).toBe(false);
    expect(aimOffered(null, false, body, true)).toBe(false);
  });
  it('offered while lifting with Moderate protein off; not with it on, nor without lifting', () => {
    expect(recompFor(true, false)).toBe(true);
    expect(recompFor(true, true)).toBe(false);
    expect(recompFor(false, false)).toBe(false);
    expect(aimsFor(false, body, recompFor(true, true))).toEqual(['lose', 'keep', 'gain']);
    expect(aimOffered('recomp', false, body, recompFor(true, true))).toBe(false);
  });
  it('now: from weight training planned and the Moderate protein switch', () => {
    useDocs({}, (c) => {
      c.settings.lifts = 3;
      c.settings.track.train = true;
    });
    expect(recompNow()).toBe(true);
    cfg().settings.foodPrefs = { moderateProtein: true };
    expect(recompNow()).toBe(false);
    useDocs({}, (c) => {
      c.settings.lifts = 0;
    });
    expect(recompNow()).toBe(false);
  });
  it('the held line names only what "no loss target" takes away: Lose alone with Moderate protein on', () => {
    expect(noLossText(1400, recompFor(true, true))).toBe(
      'Lose isn’t offered, and calorie targets stay at 1,400 kcal or more.',
    );
  });
  it('the held line names both losing choices while lifting', () => {
    expect(noLossText(1400)).toBe('Lose isn’t offered, and calorie targets stay at 1,400 kcal or more.');
    expect(noLossText(1400, true)).toBe(
      'Neither Lose nor Lose fat, build muscle is offered, and calorie targets stay at 1,400 kcal or more.',
    );
  });
});

describe('set-up', () => {
  const draft = {
    ...F.dietDraft(),
    diet: 'any' as const,
    allergens: [],
    food: 'day' as const,
    targets: 'calc' as const,
    age: 30,
    height: 170,
    weight: 70,
    day: 'feet' as const,
    sessions: 2 as const,
    aim: 'recomp' as const,
    pace: null,
    weigh: 'never' as const,
    keep: true,
  };
  it('lifting: no pace asked; the aim is kept with the targets', () => {
    useDocs({}, (c) => {
      c.settings.sex = 'female';
      c.settings.lifts = 3;
      c.settings.track.train = true;
    });
    expect(F.dietGaps('calc-aim', draft)).toEqual([]);
    expect(F.saveArea('diet', draft)).toBeNull();
    expect(cfg().settings.calc).toMatchObject({ aim: 'recomp' });
    expect(cfg().settings.calc?.pace).toBeUndefined();
    expect(cfg().settings.protein).toBe(125);
  });
  it('weight training gone: the aim is asked again from the three, nothing chosen', () => {
    useDocs({}, (c) => {
      c.settings.sex = 'female';
      c.settings.lifts = 0;
    });
    expect(F.dietGaps('calc-aim', draft).map((g) => g.problem)).toEqual(['Choose Lose, Keep steady or Gain']);
    expect(F.calcResult(draft)).toBeNull();
  });
  it('Moderate protein on: the aim is asked again from the three, nothing worked out', () => {
    useDocs({}, (c) => {
      c.settings.sex = 'female';
      c.settings.lifts = 3;
      c.settings.track.train = true;
      c.settings.foodPrefs = { moderateProtein: true };
    });
    expect(F.dietGaps('calc-aim', draft).map((g) => g.problem)).toEqual(['Choose Lose, Keep steady or Gain']);
    expect(F.calcResult(draft)).toBeNull();
    expect(F.quickDietGaps('food-targets', draft).map((g) => g.problem)).toContain('Choose Lose, Keep steady or Gain');
  });
  it('Moderate protein turned on after: the aim and calories stay as they were', () => {
    useDocs({}, (c) => {
      c.settings.sex = 'female';
      c.settings.lifts = 3;
      c.settings.track.train = true;
    });
    expect(F.saveArea('diet', draft)).toBeNull();
    const kcal = cfg().settings.kcal;
    setFoodSwitch('moderateProtein', true);
    expect(cfg().settings.calc).toMatchObject({ aim: 'recomp' });
    expect(cfg().settings.kcal).toBe(kcal);
  });
  it('the slim run’s Your targets asks no pace for it', () => {
    useDocs({}, (c) => {
      c.settings.sex = 'female';
      c.settings.lifts = 3;
      c.settings.track.train = true;
    });
    expect(F.quickDiet(draft).pace).toBeNull();
    expect(F.quickDietGaps('food-targets', draft)).toEqual([]);
  });
});

describe('set-up’s protein reason with Moderate protein on', () => {
  // Lifting, Keep steady: the reason is Moderate protein’s, as the Settings calculator says, not lifting’s.
  const draft = {
    ...F.dietDraft(),
    diet: 'any' as const,
    allergens: [],
    food: 'day' as const,
    targets: 'calc' as const,
    age: 30,
    height: 170,
    weight: 70,
    day: 'feet' as const,
    sessions: 2 as const,
    aim: 'keep' as const,
    pace: null,
    weigh: 'never' as const,
    keep: true,
  };
  const draw = async (file: string, name: string, p: Record<string, unknown>): Promise<string> => {
    const m = (await import(
      /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/views/setup/${file}`, import.meta.url))
    )) as Record<string, FunctionComponent<Record<string, unknown>>>;
    const C = m[name];
    if (!C) throw new Error(`no ${name}`);
    return renderToStaticMarkup(createElement(C, p));
  };
  const moderate = () =>
    useDocs({}, (c) => {
      c.settings.sex = 'female';
      c.settings.born = '1996-03';
      c.settings.lifts = 3;
      c.settings.track.train = true;
      c.settings.foodPrefs = { moderateProtein: true };
    });
  it('the full pages’ Your targets', async () => {
    moderate();
    const h = await draw('DietStep.tsx', 'DietStep', { page: 'calc-result', d: draft, set: () => {} });
    expect(h).toContain('0.8 g per kg, as Moderate protein is on');
    expect(h).not.toContain('because you lift');
  });
  it('the slim run’s Your targets', async () => {
    moderate();
    const h = await draw('QuickSteps.tsx', 'QuickTargets', { d: draft, set: () => {} });
    expect(h).toContain('0.8 g per kg, as Moderate protein is on');
    expect(h).not.toContain('because you lift');
  });
});
