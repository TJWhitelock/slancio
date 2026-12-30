// Suggested starting food targets (lib/setup.ts), the research's method (owner, 17 Dec): resting energy by
// Mifflin-St Jeor, an activity level from your day and your sessions, a pace, the answer as a range, protein by aim
// and body. Made-up people only.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  bodyOf,
  keptOf,
  paceWords,
  palOf,
  proteinKg,
  proteinPerKg,
  proteinWhy,
  sessionsOf,
  suggestTargets,
} from '../../src/app/lib/setup.ts';
import { cleanCalc } from '../../src/shared/model/validate.ts';
import * as A from '../../src/app/lib/actions.ts';
import { setUpDiet } from '../../src/app/lib/changes/setup.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import * as F from '../../src/app/lib/flow.ts';
import { defaultAnswers, withOwn } from '../../src/app/lib/setup.ts';
import { useDocs } from '../fixtures.ts';

const jo = { sex: 'female' as const, age: 28, height: 165, weight: 60, day: 'sit' as const, sessions: 1 as const };

describe('suggested food targets', () => {
  it('matches the Mifflin-St Jeor formula, times the activity level for the day and sessions', () => {
    // 10*60 + 6.25*165 - 5*28 - 161 = 1330.25; sitting with 1–2 sessions is 1.45 + 0.05 = 1.5.
    const r = suggestTargets({ ...jo, aim: 'keep' });
    expect(r?.bmr).toBe(1330);
    expect(r?.tdee).toBe(Math.round(1330.25 * 1.5));
    expect(r?.kcal).toBe(2000);
    expect([r?.low, r?.high]).toEqual([1900, 2100]);
    expect(r?.weekKg).toBe(0);
    expect(r?.fibre).toBe(30);
  });
  it('the activity levels: the research’s day bands plus what sessions add, at most 2.2', () => {
    expect(palOf('sit', 0)).toBe(1.45);
    expect(palOf('feet', 2)).toBeCloseTo(1.75);
    expect(palOf('manual', 3)).toBeCloseTo(2.1);
    expect([0, 1, 2, 3, 4, 5, 9].map(sessionsOf)).toEqual([0, 1, 1, 2, 2, 3, 3]);
  });
  it('a pace for each aim: gentle −10%, standard about −18%, slow +5%, faster +10%; none to hold steady', () => {
    const keep = suggestTargets({ ...jo, aim: 'keep' })?.tdee ?? 0;
    const at = (aim: 'lose' | 'gain', pace: 'gentle' | 'standard' | 'slow' | 'faster') =>
      suggestTargets({ ...jo, aim, pace })?.kcal ?? 0;
    expect(at('lose', 'gentle')).toBe(Math.round((keep * 0.9) / 50) * 50);
    expect(at('lose', 'standard')).toBe(Math.max(Math.round((keep * 0.82) / 50) * 50, 1400));
    expect(at('gain', 'slow')).toBe(Math.round((keep * 1.05) / 50) * 50);
    expect(at('gain', 'faster')).toBe(Math.round((keep * 1.1) / 50) * 50);
    // Losing or building needs a pace; the wrong one for the aim is refused.
    expect(suggestTargets({ ...jo, aim: 'lose' })).toBeNull();
    expect(suggestTargets({ ...jo, aim: 'lose', pace: 'faster' })).toBeNull();
    // The likely change a week, in words.
    expect(suggestTargets({ ...jo, aim: 'lose', pace: 'gentle' })?.weekKg).toBeLessThan(0);
    expect(paceWords(-0.25)).toBe('Likely about 0.25 kg a week down.');
    expect(paceWords(0)).toBe('Your weight should stay about the same.');
  });
  it('protein by aim and body: 1.0 / 1.4 / 1.6 / 1.8 g per kg, at least 1.2 from 65, of the weight at BMI 25 from BMI 30', () => {
    expect(proteinPerKg('keep', false, 30)).toBe(1.0);
    expect(proteinPerKg('lose', false, 30)).toBe(1.4);
    expect(proteinPerKg('keep', true, 30)).toBe(1.6);
    expect(proteinPerKg('lose', true, 30)).toBe(1.8);
    expect(proteinPerKg('keep', false, 70)).toBe(1.2);
    expect(proteinKg(70, 165)).toBe(70);
    // 110 kg at 165 cm is BMI 40: protein from the weight at BMI 25, 68.1 kg.
    expect(proteinKg(110, 165)).toBe(68.1);
    expect(suggestTargets({ ...jo, aim: 'keep', lifts: true })?.protein).toBe(95);
  });
  it('says plainly which weight protein is worked from (22 Dec): the weight at BMI 25, from BMI 30', () => {
    const big = { ...jo, weight: 110, aim: 'keep' as const, lifts: false },
      r = suggestTargets(big);
    if (!r) throw new Error('no suggestion');
    expect(proteinWhy(r, big)).toContain('of 68.1 kg, the weight at BMI 25 for your height');
    const info = readFileSync(new URL('../../src/app/views/onboarding/fields.tsx', import.meta.url), 'utf8');
    expect(info).toContain(
      "'Protein is set by your weight aim and whether you lift: 1.0 to 1.8 g per kg, at least 1.2 from 65. From BMI 30 it is worked from the weight at BMI 25 for your height.'",
    );
  });
  it('never suggests fewer calories than the resting estimate', () => {
    const r = suggestTargets({
      sex: 'female',
      age: 60,
      height: 150,
      weight: 45,
      day: 'sit',
      sessions: 0,
      aim: 'lose',
      pace: 'standard',
    });
    expect(r && r.kcal >= r.bmr).toBe(true);
  });
  it('the info names the usual need as what a loss stays within 600 kcal of (final review M2)', () => {
    const info = readFileSync(new URL('../../src/app/views/onboarding/fields.tsx', import.meta.url), 'utf8');
    expect(info).toContain(
      'With Lose, they stay within 600 kcal of your usual need, and no lower than 1,400 for women or 1,900 for men, unless your usual need is lower.',
    );
    expect(info).not.toContain('within 600 kcal of that');
  });
  it('the range never shows a figure under the lowest the calculator allows (review, 17 Dec)', () => {
    const small = {
      sex: 'female' as const,
      age: 60,
      height: 150,
      weight: 45,
      day: 'sit' as const,
      sessions: 0 as const,
    };
    for (const b of [
      { ...small, aim: 'lose' as const, pace: 'standard' as const },
      { ...small, aim: 'lose' as const, pace: 'gentle' as const },
      { ...jo, aim: 'lose' as const, pace: 'standard' as const },
      { ...small, aim: 'keep' as const },
    ]) {
      const r = suggestTargets(b);
      if (!r) throw new Error('none');
      expect(r.low).toBeGreaterThanOrEqual(r.bmr);
      expect(r.low).toBeLessThanOrEqual(r.kcal);
      if (b.aim === 'lose') {
        expect(r.low).toBeGreaterThanOrEqual(Math.min(1400, r.tdee));
        expect(r.low).toBeGreaterThanOrEqual(r.tdee - 600);
      }
      expect(r.low).toBeGreaterThanOrEqual(1200);
    }
  });
  it('refuses numbers that make no sense, and adults only', () => {
    expect(
      suggestTargets({ sex: 'male', age: 15, height: 170, weight: 60, day: 'sit', sessions: 0, aim: 'keep' }),
    ).toBeNull();
    expect(
      suggestTargets({ sex: 'male', age: 30, height: 0, weight: 60, day: 'sit', sessions: 0, aim: 'keep' }),
    ).toBeNull();
  });
  it('the answers kept: the year of birth (not the age), back with the latest weight; cleaned whole or not at all', () => {
    const k = keptOf({ ...jo, aim: 'lose', pace: 'gentle' }, 2026);
    expect(k).toEqual({ born: 1998, height: 165, weight: 60, day: 'sit', sessions: 1, aim: 'lose', pace: 'gentle' });
    if (!k) throw new Error('none');
    expect(bodyOf(k, 'female', 58.4, 2027)).toMatchObject({ age: 29, weight: 58.4, pace: 'gentle' });
    expect(bodyOf(k, 'female', null, 2026)).toMatchObject({ age: 28, weight: 60 });
    expect(cleanCalc(k)).toEqual(k);
    expect(cleanCalc({ ...k, pace: 'faster' })).toBeNull();
    expect(cleanCalc({ ...k, day: 'run' })).toBeNull();
    expect(cleanCalc({ ...k, height: 5 })).toBeNull();
    expect(cleanCalc('x')).toBeNull();
    const { pace: _p, ...hold } = k;
    expect(cleanCalc({ ...hold, aim: 'keep' })).toEqual({ ...hold, aim: 'keep' });
  });
});

describe('set-up keeps the answers (on unless switched off), and Settings works them out again', () => {
  const draft = (keep?: boolean) => ({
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
    aim: 'lose' as const,
    pace: 'gentle' as const,
    weigh: 'never' as const,
    ...(keep === undefined ? {} : { keep }),
  });
  it('asked, nothing set (owner, 20 Dec); a pace is asked for once an aim is chosen; No keeps nothing', () => {
    useDocs({}, (c) => {
      c.settings.sex = 'female';
    });
    expect(F.problemOf('diet', { ...draft(true), pace: null })).toBe('Choose how fast');
    expect(F.problemOf('diet', draft())).toBe('Choose whether to keep your height and weight');
    expect(F.saveArea('diet', draft(true))).toBeNull();
    expect(cfg().settings.calc).toMatchObject({
      height: 170,
      weight: 70,
      day: 'feet',
      sessions: 2,
      aim: 'lose',
      pace: 'gentle',
    });
    expect(F.saveArea('diet', draft(false))).toBeNull();
    expect(cfg().settings.calc).toBeUndefined();
  });
  it('Work my targets out again: sets the targets together and keeps (or clears) the answers, with Undo', () => {
    useDocs({}, (c) => {
      c.settings.sex = 'female';
    });
    A.setFoodTargets({ kcal: 1300, protein: 90, carbs: 150, fat: 45, fibre: 30, kept: null });
    // The calculator's own answer needs no "Use anyway?".
    expect(cfg().settings.kcal).toBe(1300);
    expect(cfg().settings.protein).toBe(90);
    expect(cfg().settings.calc).toBeUndefined();
    const k = { born: 1996, height: 170, weight: 70, day: 'sit' as const, sessions: 0 as const, aim: 'keep' as const };
    A.setFoodTargets({ kcal: 2000, protein: 70, carbs: 250, fat: 65, fibre: 30, kept: k });
    expect(cfg().settings.calc).toEqual(k);
  });
  it('own numbers typed after the calculator let its kept answers go; not touching them keeps them', () => {
    useDocs({}, (c) => {
      c.settings.sex = 'female';
      c.settings.calc = { born: 1996, height: 170, weight: 70, day: 'sit', sessions: 0, aim: 'keep' };
    });
    const k = { born: 1996, height: 170, weight: 70, day: 'feet' as const, sessions: 1 as const, aim: 'keep' as const };
    const a = { ...defaultAnswers(), kcal: 2100, kcalOk: 2100, calcKept: k };
    expect(withOwn(a, 'protein', 120)).toMatchObject({ protein: 120, calcKept: null, kcal: 2100 });
    setUpDiet(withOwn(a, 'protein', 120));
    expect(cfg().settings.calc).toBeUndefined();
    useDocs({}, (c) => {
      c.settings.sex = 'female';
      c.settings.calc = k;
    });
    setUpDiet({ ...defaultAnswers(), kcal: 2100, kcalOk: 2100 });
    expect(cfg().settings.calc).toEqual(k);
  });
});
