// Set-up asks how you track food (batch E, 29 Dec; review #25): one of four, nothing picked, each with its line:
// Just show my targets, Tick meals, Enter the day's totals, Meal by meal. The day's totals against meal by meal is
// Track macros' day or meal choice (macroBy). The full pages, the slim first run, Nutrition's set-up card and
// Settings › What you track › Food offer the same four. Made-up people only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { needsSetup, setupOf } from '../../src/app/lib/areas.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { defaultAnswers } from '../../src/app/lib/setup.ts';
import { cleanSetup } from '../../src/shared/model/validate.ts';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { FOOD_PICKS, type FoodPick } from '../../src/app/lib/foodlog.ts';
import { macroBy } from '../../src/app/lib/macroby.ts';
import { pagesOf } from '../../src/app/lib/pages.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { today } from '../../src/shared/model/dates.ts';
import { useDocs } from '../fixtures.ts';

/** The made-up plan (named apart from the hook rule). */
const docs = useDocs;

type Screen = FunctionComponent<Record<string, unknown>>;
const S: Record<string, Screen> = {};
async function load(file: string, name: string): Promise<void> {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
  )) as Record<string, Screen>;
  S[name] = m[name] as Screen;
}
const html = (name: string, props: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(createElement(S[name] as Screen, props));
const text = (h: string): string =>
  h
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;| /g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
const WORDS = ['Just show my targets', 'Tick meals', 'Enter the day’s totals', 'Meal by meal'];
const LINES = [
  'Your daily aims, with nothing to log.',
  'Tick each meal when you’ve had it.',
  'Calories and protein once a day, from any tracker.',
  'Add what you eat at each meal.',
];
const run: FirstRun = {
  first: 'Sam',
  last: 'Kerr',
  handle: '',
  sex: 'female',
  born: '1996-03',
  areas: { exercise: true, study: true, diet: true, planner: true },
  pic: null,
};
const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };
async function fresh(): Promise<void> {
  docs();
  F._resetFlowForTest();
  expect(await finishFirstRun(run, false, deps)).toBe(true);
}
const answered = (food: FoodPick | null): F.DietDraft => ({ ...F.dietDraft(), diet: 'any', allergens: [], food });
/** The answers, pressed or not, in the order shown. */
const answers = (h: string): string[] =>
  [...h.matchAll(/aria-pressed="(true|false)"[^>]*>\s*<span class="lbl"><span class="what"[^>]*>([^<]+)</g)].map(
    ([, on, n]) => `${n}${on === 'true' ? '*' : ''}`,
  );

beforeAll(async () => {
  await load('views/setup/DietStep.tsx', 'DietStep');
  await load('views/setup/QuickSteps.tsx', 'QuickFood');
  await load('views/settings/track.tsx', 'Track');
  await load('views/setup/AreaSetup.tsx', 'AreaSetup');
});
beforeEach(() => fresh());

describe('the question', () => {
  it('offers the four, each with its line, nothing picked, and says which ask the goal next', () => {
    const h = html('DietStep', { page: 'diet-main', d: F.dietDraft(), set: () => {} }),
      t = text(h);
    expect(answers(h)).toEqual(WORDS);
    for (const l of LINES) expect(t).toContain(l);
    expect(t).toContain('How you’ll log food');
    expect(t).toContain('With targets, totals or meal by meal, the daily goal for calories and protein is asked next.');
    // The old two choices are gone.
    expect(t).not.toContain('Tick it’s done');
    expect(t).not.toContain('Track macros');
    // Picked: that one is pressed, and the line about the goal has done its job.
    const p = html('DietStep', { page: 'diet-main', d: answered('aims'), set: () => {} });
    expect(answers(p)).toEqual(['Just show my targets*', ...WORDS.slice(1)]);
    expect(text(p)).not.toContain('is asked next');
  });
  it('the slim first run asks it on What you eat', () => {
    const h = html('QuickFood', { d: F.dietDraft(), set: () => {} });
    expect(answers(h)).toEqual(WORDS);
    expect(F.quickDietGaps('food-what', answered(null))[0]?.problem).toBe('Choose how you’ll log food');
    expect(F.quickDietGaps('food-what', { ...answered('aims'), eats: 4 })).toEqual([]);
  });
  it('is never answered for the person', () => {
    expect(F.dietDraft().food).toBeNull();
    expect(F.problemOf('diet', answered(null))).toBe('Choose how you’ll log food');
  });
});

describe('what each answer asks next', () => {
  it('Tick meals asks no goal; the others ask one, and Just show my targets has no No goal', () => {
    expect(F.problemOf('diet', answered('meals'))).toBeNull();
    for (const p of ['day', 'meal'] as const) {
      expect(F.problemOf('diet', answered(p))).toBe('Choose a calorie and protein goal, or No goal');
      expect(F.problemOf('diet', { ...answered(p), targets: 'none' })).toBeNull();
    }
    expect(F.problemOf('diet', answered('aims'))).toBe('Choose a calorie and protein goal');
    expect(F.problemOf('diet', { ...answered('aims'), targets: 'none' })).toBe('Choose a calorie and protein goal');
    expect(F.problemOf('diet', { ...answered('aims'), targets: 'own', kcal: 3250, protein: 125 })).toBeNull();
    const h = text(html('DietStep', { page: 'diet-main', d: answered('aims'), set: () => {} }));
    expect(h).toContain('Work them out for me');
    expect(h).not.toContain('No goal');
  });
  it('the calculator is asked for any answer with a goal worked out', () => {
    for (const p of ['aims', 'day', 'meal'] as const)
      expect(F.calcAsked({ ...answered(p), targets: 'calc' })).toBe(true);
    expect(F.calcAsked({ ...answered('meals'), targets: 'calc' })).toBe(false);
  });
  it('the slim first run asks Your targets (or, with Tick meals, Your weight: set-up audit C9) for every answer', () => {
    const keys = (food: FoodPick | null): string[] =>
      pagesOf('diet', answered(food), { planner: true, quick: true }).map((p) => p.key);
    for (const p of [null, 'meals', 'aims', 'day', 'meal'] as const)
      expect(keys(p)).toEqual(['food-what', 'food-targets']);
    expect(F.quickDiet(answered('aims')).food).toBe('aims');
    expect(F.quickDiet(answered('meals')).targets).toBe('none');
  });
});

describe('what each answer saves', () => {
  const own = { targets: 'own' as const, kcal: 3250, protein: 125, weigh: 'never' as const };
  it('Just show my targets: the aims, calories shown', () => {
    expect(F.saveArea('diet', { ...answered('aims'), ...own })).toBeNull();
    expect(cfg().settings.track.food).toBe('aims');
    expect(cfg().settings.track.kcal).toBe(true);
    expect(cfg().settings.protein).toBe(125);
  });
  it('Tick meals: no goal', () => {
    expect(F.saveArea('diet', { ...answered('meals'), ...own })).toBeNull();
    expect([cfg().settings.track.food, cfg().settings.protein]).toEqual(['meals', 0]);
  });
  it('Enter the day’s totals and Meal by meal: macros, by the day or meal by meal', () => {
    expect(F.saveArea('diet', { ...answered('meal'), ...own })).toBeNull();
    expect(cfg().settings.track.food).toBe('mfp');
    expect(macroBy(today())).toBe('meal');
    expect(F.saveArea('diet', { ...answered('day'), ...own })).toBeNull();
    expect(cfg().settings.track.food).toBe('mfp');
    expect(macroBy(today())).toBe('day');
  });
  it('a plan opened again in set-up comes back with its answer', () => {
    expect(F.saveArea('diet', { ...answered('meal'), ...own })).toBeNull();
    expect(F.draftOf('diet').food).toBe('meal');
  });
});

describe('Settings › What you track › Food', () => {
  const radios = (h: string): string[] =>
    [
      ...h.matchAll(/<input type="radio" name="track-food"( checked="")?[^>]*\/?>\s*<span class="lbl"><b>([^<]+)</g),
    ].map(([, on, n]) => `${n}${on ? '*' : ''}`);
  beforeEach(() => {
    docs({}, (c) => {
      c.settings.track.food = 'meals';
    });
    setUi({ settings: true, morePage: 'track' });
  });
  it('offers the same four, the one in use checked', () => {
    const h = html('Track');
    expect(radios(h)).toEqual(['Just show my targets', 'Tick meals*', 'Enter the day’s totals', 'Meal by meal']);
    for (const p of FOOD_PICKS) expect(text(h)).toContain(p.d);
    expect(text(h)).not.toContain('Track macros');
  });
  it('picking one changes it from today, and Show calories comes with the targets', () => {
    expect(text(html('Track'))).not.toContain('Show calories');
    A.setFood('aims');
    expect(radios(html('Track'))[0]).toBe('Just show my targets*');
    expect(text(html('Track'))).toContain('Show calories');
    A.setFood('meal');
    expect(radios(html('Track'))[3]).toBe('Meal by meal*');
    expect(cfg().settings.macroBy).toBe('meal');
  });
  it('Nutrition’s set-up card offers the same four', () => {
    const t = text(html('AreaSetup', { area: 'diet' }));
    for (const w of WORDS) expect(t).toContain(w);
    expect(t).not.toContain('Track macros');
  });
});

// Nutrition's set-up card (batch E review, should-fix 3; Tom, 29 Dec): the card for an area still to set up asks the
// diet and how food is tracked with nothing picked, shows the targets only with an answer that shows them, refuses Just show my targets
// with no goal (as set-up does), and never says "0 g protein" on a blank plan.
describe('Nutrition’s set-up card', () => {
  const card = (): string => html('AreaSetup', { area: 'diet' });
  const pressed = (h: string): string[] =>
    [...h.matchAll(/aria-checked="true"[^>]*>(?:(?!<\/button>).)*?<span class="what">([^<]+)</g)].map(
      (m) => m[1] ?? '',
    );
  it('nothing picked on a new plan, and no targets or calories until an answer shows them', () => {
    const h = card(),
      t = text(h);
    for (const w of WORDS) expect(t).toContain(w);
    // Nothing picked (Tom, 29 Dec): no diet, not even No limits, and no answer to how food is tracked.
    expect(pressed(h)).toEqual([]);
    expect(t).toContain('No limits');
    expect(t).not.toContain('Food targets');
    expect(t).not.toContain('Show calories');
    expect(t).not.toMatch(/\b0 g protein/);
  });
  it('a diet the person chose comes back: picked in Settings, then Nutrition off and on again (29 Dec)', () => {
    expect(setupOf(cfg()).dietChosen).toBeUndefined();
    A.setDietType('vegan');
    expect(setupOf(cfg()).dietChosen).toBe(true);
    A.setArea('diet', false);
    A.setArea('diet', true);
    expect(needsSetup('diet')).toBe(true);
    expect(pressed(card())).toEqual(['Vegan']);
    // A new plan's default (Vegetarian) is no choice: blank, as above.
    docs();
    expect(pressed(card())).toEqual([]);
  });
  it('set-up records the diet as chosen, even when it is the one the plan had; the cleaner keeps it', () => {
    docs({}, (c) => {
      c.settings.diet = 'vegetarian';
    });
    expect(A.finishSetup('diet', { ...defaultAnswers(), diet: 'vegetarian' })).toBe(true);
    expect(setupOf(cfg()).dietChosen).toBe(true);
    expect(cleanSetup({ ...setupOf(cfg()) }).dietChosen).toBe(true);
    expect(cleanSetup({ dietChosen: 'yes' }).dietChosen).toBeUndefined();
  });
  it('a blank plan never reads 0 g protein', async () => {
    const { FoodPart } = await import(
      /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/onboarding/steps.tsx', import.meta.url))
    );
    const { answersNow } = await import('../../src/app/lib/changes/setup.ts');
    const t = text(renderToStaticMarkup(createElement(FoodPart, { a: answersNow(), set: () => {}, setA: () => {} })));
    expect(cfg().settings.protein).toBe(0);
    expect(t).not.toMatch(/\b0 g protein|0 g carbs/);
    expect(t).toContain('Food targets');
  });
  it('Done needs an answer, and Just show my targets needs a goal', async () => {
    const { dietCardProblem } = await import('../../src/app/lib/setup.ts');
    const { answersNow } = await import('../../src/app/lib/changes/setup.ts');
    const a = answersNow();
    // The diet first, as the card asks it (Tom, 29 Dec: nothing picked); then how food is logged.
    const { diet: _none, ...blank } = a;
    expect(dietCardProblem('meals', blank)).toBe('Choose what you eat');
    expect(dietCardProblem(null, blank)).toBe('Choose what you eat');
    expect(dietCardProblem(null, a)).toBe('Choose how you’ll log food');
    expect(dietCardProblem('aims', { ...a, protein: 0, kcal: 0 })).toBe(
      'Work out your targets, or set your own, to show them',
    );
    expect(dietCardProblem('aims', { ...a, protein: 125, kcal: 3250 })).toBeNull();
    expect(dietCardProblem('meals', { ...a, protein: 0, kcal: 0 })).toBeNull();
    expect(dietCardProblem('day', { ...a, protein: 0, kcal: 0 })).toBeNull();
  });
});

// Calories stay as the person had them (batch E review, nit 2): Tick meals in set-up doesn't switch them off, so
// a later switch to a mode with targets shows calories as before.
describe('calories through a change of mode', () => {
  it('Tick meals keeps Show calories as it was', () => {
    cfg().settings.track.kcal = true;
    expect(
      F.saveArea('diet', { ...answered('meals'), targets: 'own', kcal: 3250, protein: 125, weigh: 'never' }),
    ).toBeNull();
    expect(cfg().settings.track.kcal).toBe(true);
    A.setFood('aims');
    expect(cfg().settings.track.kcal).toBe(true);
  });
});
