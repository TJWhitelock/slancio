// Set-up audit F8, C6, C7, C8, C9, C10 (1 Jan), Nutrition in the slim first run: the fat-loss aim asked once (Your
// weight; Exercise's aims leave "Lose fat, build muscle" to it), and a recomp picked there reaches the training aim;
// "How fast?" with Lose, nothing picked; "How often will you weigh in?" with a weight aim, nothing picked; "Keep my
// height and weight" off unless ticked; Fine-tune opens on "Work them out for me" with the aim; Tick meals with recomp
// still gets protein; kg and st/lb convert. The calorie formula is unchanged (178 cm, 80 kg, 29, male, sitting, 5 or
// more sessions: 3,102). Made-up people; the clock is pinned.
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { cfg } from '../../src/app/lib/docs.ts';
import { finishFirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { ctxNow, pagesOf } from '../../src/app/lib/pages.ts';
import { suggestTargets } from '../../src/app/lib/setup.ts';
import { cleanAnswers } from '../../src/shared/model/trainer.ts';
import { ABLE, dayFirst, freshEach } from './helpers.ts';

freshEach();
const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };
async function begin(exercise = true): Promise<void> {
  F.startQuick();
  expect(
    await finishFirstRun(
      {
        first: 'Tom',
        last: '',
        handle: '',
        sex: 'male',
        born: '1997-06',
        areas: { exercise, study: false, diet: true, planner: false },
        pic: null,
      },
      false,
      deps,
    ),
  ).toBe(true);
  dayFirst();
  if (exercise)
    expect(
      F.saveArea('exercise', {
        ...F.exDraft(),
        ...ABLE,
        cardioSet: 'no',
        gym: true,
        place: 'gym',
        level: 'some',
        aim: 'muscle',
        lifts: 3,
        liftAvail: [1, 3, 5],
        liftMins: 45,
      }),
    ).toBeNull();
}
const food = (o: Partial<F.DietDraft> = {}): F.DietDraft => ({
  ...F.draftOf('diet'),
  eats: 4,
  diet: 'any',
  allergens: [],
  food: 'day',
  height: 178,
  weight: 80,
  day: 'sit',
  ...o,
});
const gapQs = (d: F.DietDraft): string[] =>
  pagesOf('diet', d, ctxNow()).flatMap((p) => p.gaps(d as never, ctxNow()).map((g) => g.q));

describe('the formula is the agreed one (C8 checked)', () => {
  it('178 cm, 80 kg, 29, male, sitting, 5 or more sessions: 3,102 to keep steady', () => {
    const r = suggestTargets({
      sex: 'male',
      age: 29,
      height: 178,
      weight: 80,
      day: 'sit',
      sessions: 3,
      aim: 'keep',
      pace: null,
      lifts: true,
      hold: false,
      moderate: false,
    });
    expect(Math.abs((r?.kcal ?? 0) - 3102)).toBeLessThanOrEqual(10);
  });
});

describe('How fast and weigh-ins, nothing picked (C8, C7)', () => {
  it('Lose asks How fast? and How often will you weigh in?, with nothing chosen for the person', async () => {
    await begin();
    const d = food({ aim: 'lose' });
    expect(gapQs(d)).toEqual(['pace', 'weigh']);
    expect(F.quickDiet(d).pace).toBeNull();
    const ok = food({ aim: 'lose', pace: 'standard', weigh: 'weekly', weighDays: [1] });
    expect(gapQs(ok)).toEqual([]);
  });
  it('Keep steady asks neither', async () => {
    await begin();
    expect(gapQs(food({ aim: 'keep' }))).toEqual([]);
  });
  it('height and weight kept only when ticked; the aim and pace are kept either way', async () => {
    await begin();
    expect(F.saveArea('diet', food({ aim: 'lose', pace: 'gentle', weigh: 'weekly', weighDays: [1] }))).toBeNull();
    expect(cfg().settings.calc).toBeUndefined();
    expect(cfg().settings.worked).toEqual({ aim: 'lose', pace: 'gentle' });
    expect(cfg().settings.weighDays).toEqual([1]);
  });
});

describe('Fine-tune says Slancio worked them out (C6)', () => {
  it('opened from Settings: "Work them out for me", with the aim', async () => {
    await begin();
    expect(F.saveArea('diet', food({ aim: 'lose', pace: 'gentle', weigh: 'never' }))).toBeNull();
    F.finishFlow();
    F._resetFlowForTest();
    const d = F.draftOf('diet');
    expect([d.targets, d.aim, d.pace]).toEqual(['calc', 'lose', 'gentle']);
  });
});

describe('Settings › Work out my targets starts from the answers saved (walkthrough N5)', () => {
  it('his aim and pace, and the sessions from his plan; height and weight empty when they were not kept', async () => {
    await begin();
    expect(F.saveArea('diet', food({ aim: 'lose', pace: 'standard', weigh: 'never' }))).toBeNull();
    F.finishFlow();
    const { CalcSheet } = (await import(
      /* @vite-ignore */ new URL('../../src/app/components/sheets/settings.tsx', import.meta.url).pathname
    )) as { CalcSheet: FunctionComponent };
    const h = renderToStaticMarkup(createElement(CalcSheet))
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ');
    const n = F.planSessions()?.n ?? 0;
    expect(n).toBeGreaterThan(0);
    expect(h).toMatch(/Your weight,? Lose\b/);
    expect(h).not.toMatch(/Your weight,? Keep steady/);
    expect(h).toMatch(/How fast\?,? Standard/);
    expect(h).not.toMatch(/Exercise sessions a week,? None/);
  });
});

describe('Change on Food after set-up reopens set-up’s own pages, and Save saves (walkthrough N6)', () => {
  it('What you eat and Your targets, from the saved answers; nothing changed saves without height and weight', async () => {
    await begin();
    expect(F.saveArea('diet', food({ aim: 'lose', pace: 'standard', weigh: 'never' }))).toBeNull();
    F.finishFlow();
    const before = { kcal: cfg().settings.kcal, protein: cfg().settings.protein };
    expect(before.kcal).toBeGreaterThan(0);
    F.openFromLook('diet', 'food-what');
    expect(ctxNow().quick).toBe(true);
    const d = F.draftOf('diet');
    expect(pagesOf('diet', d, ctxNow()).map((p) => p.key)).toEqual(['food-what', 'food-targets']);
    // Height and weight weren't kept: not asked while nothing that works the targets out changes.
    expect([d.height, d.weight]).toEqual([null, null]);
    expect(gapQs(d)).toEqual([]);
    expect(F.saveArea('diet', d)).toBeNull();
    expect({ kcal: cfg().settings.kcal, protein: cfg().settings.protein }).toEqual(before);
    expect(cfg().settings.worked).toEqual({ aim: 'lose', pace: 'standard' });
  });
  it('a new aim needs them to work the targets out again, and the page says why in one line', async () => {
    await begin();
    expect(F.saveArea('diet', food({ aim: 'lose', pace: 'standard', weigh: 'never' }))).toBeNull();
    F.finishFlow();
    F.openFromLook('diet', 'food-targets');
    const d = { ...F.draftOf('diet'), aim: 'keep' as const, pace: null };
    expect(gapQs(d)).toContain('body');
    expect(F.bodyWhy(d)).toBe('Your height and weight weren’t kept, so they’re asked again to work out new targets.');
    expect(F.bodyWhy(F.draftOf('diet'))).toBeNull();
  });
  it('a new day to day needs them too, said in one line (review S2)', async () => {
    await begin();
    expect(F.saveArea('diet', food({ aim: 'lose', pace: 'standard', weigh: 'never' }))).toBeNull();
    F.finishFlow();
    F.openFromLook('diet', 'food-targets');
    const d = { ...F.draftOf('diet'), day: 'active' as const };
    expect(gapQs(d)).toContain('body');
    expect(F.bodyWhy(d)).toBe('Your height and weight weren’t kept, so they’re asked again to work out new targets.');
  });
  it('Tick meals to a day’s totals keeps no made-up calories: height and weight are asked (review S2)', async () => {
    await begin();
    expect(
      F.saveArea('diet', food({ food: 'meals', aim: 'lose', height: null, weight: null, weigh: 'never' })),
    ).toBeNull();
    F.finishFlow();
    F.openFromLook('diet', 'food-what');
    const d = { ...F.draftOf('diet'), food: 'day' as const };
    expect(F.keptTargets(d)).toBe(false);
    expect(gapQs(d)).toContain('body');
  });
  it('Tick meals with Lose fat, build muscle, nothing changed: the protein target stays, nothing asked (review S1)', async () => {
    await begin();
    const m = food({ food: 'meals', aim: 'recomp', height: 165, weight: 62, day: null, weigh: 'never' });
    expect(F.saveArea('diet', m)).toBeNull();
    F.finishFlow();
    const protein = cfg().settings.protein;
    expect(protein).toBeGreaterThan(90);
    F.openFromLook('diet', 'food-what');
    const d = F.draftOf('diet');
    expect([d.food, d.aim, d.height, d.weight]).toEqual(['meals', 'recomp', null, null]);
    expect(gapQs(d)).toEqual([]);
    expect(F.bodyWhy(d)).toBeNull();
    expect(F.saveArea('diet', d)).toBeNull();
    expect(cfg().settings.protein).toBe(protein);
    expect(cfg().settings.worked).toEqual({ aim: 'recomp' });
    F.openFromLook('diet', 'food-targets');
    const { SetupFlow } = (await import(
      /* @vite-ignore */ new URL('../../src/app/views/setup/Flow.tsx', import.meta.url).pathname
    )) as { SetupFlow: FunctionComponent<{ view: string }> };
    const h = renderToStaticMarkup(createElement(SetupFlow, { view: 'diet' })).replace(/<[^>]+>/g, ' ');
    expect(h).toContain('Your protein target stays as it is. Enter these only to work it out again.');
  });
  it('Tick meals changed to Lose fat, build muscle: height and weight asked, with why (review S1)', async () => {
    await begin();
    expect(F.saveArea('diet', food({ food: 'meals', aim: 'keep', height: null, weight: null }))).toBeNull();
    F.finishFlow();
    F.openFromLook('diet', 'food-targets');
    const d = { ...F.draftOf('diet'), aim: 'recomp' as const, weigh: 'never' as const };
    expect(gapQs(d)).toEqual(['body']);
    expect(F.bodyWhy(d)).toBe('Your height and weight weren’t kept, so they’re asked again to work out new targets.');
  });
});

describe('the fat-loss aim asked once (F8)', () => {
  it('Exercise’s aims leave "Lose fat, build muscle" to Nutrition when it is planned', async () => {
    await begin();
    expect(F.liftAims().map((a) => a.v)).not.toContain('recomp');
  });
  it('without Nutrition, Exercise still offers it', async () => {
    F.startQuick();
    await finishFirstRun(
      {
        first: 'Sam',
        last: '',
        handle: '',
        sex: 'female',
        born: '1990-01',
        areas: { exercise: true, study: false, diet: false, planner: false },
        pic: null,
      },
      false,
      deps,
    );
    expect(F.liftAims().map((a) => a.v)).toContain('recomp');
  });
  it('recomp picked on Your weight reaches the training aim', async () => {
    await begin();
    expect(F.saveArea('diet', food({ aim: 'recomp', weigh: 'never' }))).toBeNull();
    expect(cleanAnswers(cfg().trainer ?? {}).aim).toBe('recomp');
    // Settings says what the training page showed, and where it came from (review: the partner's row).
    const { ExerciseSettings } = (await import(
      /* @vite-ignore */ new URL('../../src/app/views/settings/areas.tsx', import.meta.url).pathname
    )) as { ExerciseSettings: FunctionComponent };
    const h = renderToStaticMarkup(createElement(ExerciseSettings))
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ');
    expect(h).toContain('Your training Gym · Some · Build muscle · from your weight aim');
    expect(h).not.toContain('Lose fat, build muscle');
  });
});

describe('Tick meals with recomp still gets protein (C9)', () => {
  it('Your targets shows for Tick meals; recomp asks height and weight, and keeps a protein target', async () => {
    await begin();
    const d = food({ food: 'meals', height: null, weight: null, day: null });
    expect(pagesOf('diet', d, ctxNow()).map((p) => p.key)).toContain('food-targets');
    expect(gapQs(d)).toEqual(['aim']);
    expect(gapQs({ ...d, aim: 'recomp' })).toEqual(['body', 'weigh']);
    expect(F.saveArea('diet', { ...d, aim: 'recomp', height: 165, weight: 62, weigh: 'never', body: true })).toBeNull();
    const s = cfg().settings;
    expect(s.track.food).toBe('meals');
    expect(s.protein).toBeGreaterThan(90);
    expect(s.track.body).toBe(true);
    expect(s.worked).toEqual({ aim: 'recomp' });
  });
  it('Tick meals with Keep steady: no targets, nothing more asked', async () => {
    await begin();
    const d = food({ food: 'meals', aim: 'keep', height: null, weight: null });
    expect(gapQs(d)).toEqual([]);
  });
  it('Tick meals keeps the weight aim it asked, for every aim, so Settings › Nutrition shows it (review of the merge)', async () => {
    for (const [aim, words] of [
      ['lose', 'Lose'],
      ['keep', 'Keep steady'],
      ['gain', 'Gain'],
    ] as const) {
      await begin();
      const d = food({
        food: 'meals',
        aim,
        height: null,
        weight: null,
        weigh: 'never',
        ...(aim === 'keep' ? {} : { pace: null }),
      });
      expect(F.saveArea('diet', d)).toBeNull();
      expect(cfg().settings.worked?.aim).toBe(aim);
      const { NutritionSettings } = (await import(
        /* @vite-ignore */ new URL('../../src/app/views/settings/areas.tsx', import.meta.url).pathname
      )) as { NutritionSettings: FunctionComponent };
      const h = renderToStaticMarkup(createElement(NutritionSettings))
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ');
      expect(h).toContain(`Weight aim ${words}`);
    }
  });
});

describe('units convert (C10)', () => {
  it('70 kg to st and lb and back keeps 70', () => {
    const d = food({ weight: 70, wUnit: 'kg' }),
      st = F.weightIn(d, 'st');
    expect([st.st, st.lb, st.weight]).toEqual([11, 0.3, 70]);
    const kg = F.weightIn(st, 'kg');
    expect([kg.weight, kg.wUnit]).toEqual([70, 'kg']);
  });
  it('178 cm to feet and inches and back keeps 178', () => {
    const d = food({ height: 178, hUnit: 'cm' }),
      ft = F.heightIn(d, 'ft');
    expect([ft.ft, ft.inch, ft.height]).toEqual([5, 10.1, 178]);
    expect(F.heightIn(ft, 'cm').height).toBe(178);
  });
});
