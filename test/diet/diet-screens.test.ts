// Phase L6 (screens): the diet type picker (Settings › Nutrition since 22 Dec, the Diet set-up card), the Meal
// suggestions switch (on Meal ideas since 22 Dec) and what the Diet tab shows with it off, ideas that follow the diet
// (pins flagged, protein-only and "Check the pack" ideas), "What's in it" ticks for the person's own meals, the protein suggestion (shown, used
// only on "Use it", with Undo) and the nutrients note. Past days keep their diet and ideas. Made-up data only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { allDocs, cfg, readDay } from '../../src/app/lib/docs.ts';
import { dietNow, dietOn, suggestionsOn } from '../../src/app/lib/diet.ts';
import { ideaMacros, weightNow } from '../../src/app/lib/eat.ts';
import { ideaPrefs, mealIdeas } from '../../src/app/lib/ideas.ts';
import { ideaPool, type IdeaPrefs, mealRow } from '../../src/app/lib/mealweek.ts';
import { runUndo, setUi, toastMsg, toastUndo } from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { fitsDiet } from '../../src/shared/model/diet.ts';
import { targetsOn } from '../../src/shared/model/history.ts';
import { OILY_FISH_LINE, PROTEIN_HIGH_LINE } from '../../src/shared/model/nutrition.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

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
/** The diet choices of a radiogroup named `label`, in order, with the checked one marked *. */
const radios = (h: string, label: string): string[] => {
  const g = h.split(`role="radiogroup" aria-label="${label}"`)[1]?.split('</div>')[0] ?? '';
  return [...g.matchAll(/role="radio" aria-checked="(true|false)".*?<span class="what">([^<]+)</g)].map(
    ([, on, n]) => `${n}${on === 'true' ? '*' : ''}`,
  );
};

const WED = addD(MON, 2),
  TUE = addD(MON, 1);
const setNow = (d: string, hm = '12:00'): void => {
  vi.setSystemTime(new Date(`${d}T${hm}:00`));
};
const FROM_TODAY = 'Changes apply from today. Days gone by keep what they had.';
/** A weigh-in a day from Monday to Tuesday, so the week's average is 70 kg. */
const weighIns = (): Record<string, Day> => ({ [MON]: { w: 69 } as Day, [TUE]: { w: 71 } as Day });
// Track macros, meal by meal: these tests are about the macros an idea or a meal shows (18 Dec: "Tick it's done" shows
// none).
const plan = (tweak: (c: Cfg) => void = () => {}, days: Record<string, Day> = weighIns()): void =>
  useDocs(days, (c) => {
    c.settings.track.food = 'mfp';
    c.settings.macroBy = 'meal';
    tweak(c);
  });
const stamp = (): number => allDocs().cfg?.t ?? 0;

beforeAll(async () => {
  await load('views/settings/areas.tsx', 'NutritionSettings');
  await load('views/settings/mealprefs.tsx', 'MealPrefs');
  await load('views/settings/mealplan.tsx', 'MealPlan');
  await load('views/settings/shopping.tsx', 'Shopping');
  await load('views/Food.tsx', 'Food');
  await load('views/setup/AreaSetup.tsx', 'AreaSetup');
  await load('components/sheets/food.tsx', 'MealSheet');
  await load('components/sheets/food.tsx', 'AteSheet');
  await load('components/sheets/gym.tsx', 'MealOptionSheet');
  await load('components/sheets/plan.tsx', 'PinSheet');
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  setNow(WED);
  plan();
  setUi({ date: WED, tab: 'food', settings: false, morePage: null, workout: false, sheet: null, editingSlot: 'lunch' });
});
afterEach(() => vi.useRealTimers());

describe('the diet type picker', () => {
  it('Settings › Nutrition offers Vegetarian, Vegan, Pescatarian and Anything, the one in use checked', () => {
    const h = html('NutritionSettings');
    expect(radios(h, 'Diet')).toEqual(['Vegetarian*', 'Vegan', 'Pescatarian', 'Anything']);
    // "Changes apply from today" is said once, on the Settings hub (13 Dec).
    expect(text(h)).not.toContain(FROM_TODAY);
  });
  it('Meal preferences has a row to the picker on Settings › Nutrition (22 Dec), not the old "all vegetarian" line', () => {
    const t = text(html('MealPrefs'));
    expect(t).not.toContain('Built-in ideas are all vegetarian.');
    expect(radios(html('MealPrefs'), 'Diet')).toEqual([]);
    expect(html('MealPrefs')).toMatch(/data-opener="page-nutrition".*?Diet and allergies.*?Vegetarian/);
    expect(html('MealPrefs')).not.toContain('aria-label="What you eat"');
    expect(t).not.toContain(FROM_TODAY);
  });
  it('the Diet set-up card no longer repeats that changes apply from today (the Settings hub says it once)', () => {
    expect(text(html('AreaSetup', { area: 'diet' }))).not.toContain(FROM_TODAY);
  });
  it('picking a diet applies from today with Undo: days gone by keep their diet and their ideas', () => {
    const pool = (d: string): string[] =>
      ideaPool(cfg(), ideaPrefs(), 'dinner', 3, d)
        .filter((i) => !fitsDiet('vegetarian', i.tags ?? []))
        .map((i) => i.n);
    expect(pool(TUE)).toEqual([]);
    A.setDietType('any');
    expect(dietNow(cfg())).toBe('any');
    expect(dietOn(cfg(), WED)).toBe('any');
    expect(dietOn(cfg(), TUE)).toBe('vegetarian');
    // Today's ideas may now have meat or fish; Tuesday's never.
    expect(pool(WED).length).toBeGreaterThan(0);
    expect(pool(TUE)).toEqual([]);
    expect(toastMsg).toBe('Diet: Anything');
    runUndo();
    expect(dietNow(cfg())).toBe('vegetarian');
    expect(pool(WED)).toEqual([]);
  });
  it('the picker on Meal preferences changes the diet with Undo too (no silent save)', () => {
    // The page's picker calls the same action as Settings › Diet.
    A.setDietType('vegan');
    expect(toastUndo).not.toBeNull();
    expect(cfg().settings.mealPrefs.diet).toBe('vegan');
  });
});

describe('the Meal suggestions switch', () => {
  it('is not on Settings › Nutrition (food rework, 22 Dec: it is on Meal ideas)', () => {
    A.setMealSuggestions(false);
    expect(text(html('NutritionSettings'))).not.toContain('Meal suggestions');
    expect(suggestionsOn(cfg(), WED)).toBe(false);
  });
  it('off: the Diet tab shows no ideas, no "No idea fits", no shuffle, no Meal ideas or Shopping list rows', () => {
    A.setMealSuggestions(false);
    const h = html('Food'),
      t = text(h);
    expect(t).not.toContain('Idea:');
    expect(t).not.toContain('No idea fits');
    expect(h).not.toContain('Another idea for');
    expect(t).not.toContain('Meal ideas');
    expect(t).not.toContain('Shopping list');
    expect(t).not.toContain('See meal ideas');
    // Logging still works: the meals are there to log (each with its aim since 22 Dec), and Add food.
    expect(t).toContain('Breakfast Aim 500 kcal');
    expect(t).toContain('Add food');
    // The meal's sheet: no idea and no "Eating out" (that only picks ideas), but typing what you had.
    const ms = text(html('MealSheet', { slot: 'lunch' }));
    expect(ms).not.toContain('I had the idea');
    expect(ms).not.toContain('Eating out');
    expect(ms).toContain('Type what you had');
    expect(A.logAte('lunch', { n: 'Bean chilli', kcal: 500, p: 25 })).toBe(true);
    expect(readDay(WED).meals?.lunch?.n).toBe('Bean chilli');
  });
  it('on: the ideas are on Meal ideas, not the Diet tab (food rework, 22 Dec: the tab shows aims)', () => {
    const h = html('Food'),
      t = text(h);
    expect(h).not.toContain('Another idea for');
    expect(t).not.toContain('Idea:');
    expect(t).not.toContain('Shopping list');
    setUi({ ideasView: 'week' });
    expect(html('MealPlan')).toContain('Another idea for breakfast');
  });
  it('off: Meal ideas and Shopping list say suggestions are off', () => {
    A.setMealSuggestions(false);
    expect(text(html('MealPlan'))).toContain('Meal suggestions are off');
    expect(text(html('Shopping'))).toContain('Meal suggestions are off');
  });
  it('off from today: days gone by keep their ideas', () => {
    A.setMealSuggestions(false);
    expect(suggestionsOn(cfg(), TUE)).toBe(true);
    expect(suggestionsOn(cfg(), WED)).toBe(false);
    const m = mealIdeas();
    expect(mealRow(cfg(), m.prefs, readDay, TUE, 'dinner', m.st).idea).not.toBeNull();
  });
});

describe('ideas that follow the diet', () => {
  const pinned = (id: string, slot: 'snack' | 'dinner' = 'snack'): void => {
    const p: IdeaPrefs = ideaPrefs();
    A.saveIdeaPrefs({ ...p, pins: [{ slot, id, days: [0, 1, 2, 3, 4, 5, 6] }] });
  };
  it('a protein-only idea shows its protein and "kcal not known"; a pack idea "Check the pack"', () => {
    expect(ideaMacros({ kcal: 0, p: 12, noKcal: true }, true)).toBe('12 g protein · kcal not known');
    expect(ideaMacros({ kcal: 0, p: 12, noKcal: true }, false)).toBe('12 g protein');
    expect(ideaMacros({ kcal: 0, p: 0, label: true }, true)).toBe('Check the pack');
    expect(ideaMacros({ kcal: 450, p: 30 }, true)).toBe('About 450 kcal · 30 g protein');
    expect(ideaMacros({ kcal: 450, p: 30 }, false)).toBe('About 30 g protein');
    // The meal sheet no longer shows the idea or its figures (food rework, 22 Dec): its aim instead.
    A.setDietType('pescatarian');
    pinned('lib-pf-tuna');
    const ms = text(html('MealSheet', { slot: 'snack' }));
    expect(ms).not.toContain('kcal not known');
    expect(ms).toContain('Aim 200 kcal');
  });
  it('a meal logged from a protein-only idea says its calories are not known, never 0 kcal', () => {
    A.setDietType('pescatarian');
    pinned('lib-pf-tuna');
    const idea = mealIdeas();
    const r = mealRow(cfg(), idea.prefs, readDay, WED, 'snack', idea.st).idea;
    if (!r) throw new Error('no idea');
    A.logIdea('snack', r);
    const t = text(html('Food'));
    expect(t).toContain('Calories not known for one meal');
    expect(t).toContain('19 g protein · kcal not known');
    expect(t).not.toContain('0 kcal · 19 g protein');
  });
  it('two meals with no known calories are counted in words (final review r1 N3)', () => {
    const meal = (n: string, p: number) => ({ id: 'own', n, kcal: 0, p, done: true, at: '12:05', nokcal: true });
    plan(undefined, {
      ...weighIns(),
      [WED]: { meals: { lunch: meal('Made-up tin', 19), snack: meal('Made-up pot', 12) } } as unknown as Day,
    });
    const t = text(html('Food'));
    expect(t).toContain('Calories not known for two meals');
    expect(t).not.toContain('for 2 meals');
  });
  it('a pin the diet leaves out is shown, flagged with the diet, and can be removed', () => {
    A.setDietType('pescatarian');
    pinned('lib-salmon-bagel', 'snack');
    // A breakfast library meal with fish, pinned at breakfast while Pescatarian.
    const p = ideaPrefs();
    A.saveIdeaPrefs({ ...p, pins: [{ slot: 'breakfast', id: 'lib-salmon-bagel', days: [1, 2] }] });
    A.setDietType('vegetarian');
    const t = text(html('MealPrefs'));
    expect(t).toContain("Doesn't fit Vegetarian · Has fish");
    expect(html('MealPrefs')).toMatch(/aria-label="Remove [^"]+ \(Breakfast, Mon and Tue\)"/);
  });
  it('a pin can be changed: its sheet opens with the pin in it', () => {
    const p = ideaPrefs(),
      id = ideaPool(cfg(), p, 'dinner', 3)[0]?.id ?? '';
    A.saveIdeaPrefs({ ...p, pins: [{ slot: 'dinner', id, days: [3] }] });
    const t = text(html('PinSheet', { i: 0 }));
    expect(t).toContain('Change pin');
    // Wednesday is ticked, and only it.
    expect(
      [
        ...html('PinSheet', { i: 0 }).matchAll(/class="what">(\w+)<\/span><\/span><input type="checkbox" checked=""/g),
      ].map((m) => m[1]),
    ).toEqual(['Wednesday']);
    expect(text(html('MealPrefs'))).toContain('Dinner · Wed');
    // The pin's row opens its sheet, named for screen readers as "Change …".
    expect(html('MealPrefs')).toMatch(
      /aria-haspopup="dialog"[^>]*><span class="lbl"><span class="what"><span class="sr">Change <\/span>/,
    );
  });
});

describe('"What\'s in it" for the person\'s own meals', () => {
  const option = (n: string): number => {
    const i = A.addMealOption();
    const o = cfg().meals.lunch[i];
    if (o) o.n = n;
    return i;
  };
  it('the option sheet has ticks in plain words, pre-filled from its name', () => {
    const i = option('Tuna salad'),
      h = html('MealOptionSheet', { i });
    expect(text(h)).toContain("What's in it");
    for (const w of ['Meat', 'Poultry', 'Fish', 'Shellfish', 'Eggs', 'Dairy', 'Honey', 'Gelatine'])
      expect(h).toContain(`>${w}</button>`);
    expect(h).toMatch(/aria-pressed="true"[^>]*>Fish</);
    expect(h).not.toMatch(/aria-pressed="true"[^>]*>Meat</);
  });
  it('ticks saved on the option decide its ideas: "Has meat" keeps it out of a Vegetarian plan', () => {
    const i = option('Friday special');
    const n = (): string[] => ideaPool(cfg(), ideaPrefs(), 'lunch', 3).map((x) => x.n);
    expect(n()).toContain('Friday special');
    A.saveMealOption(i, 'Friday special', 500, 30, { allergens: [], none: false }, ['meat']);
    expect(cfg().meals.lunch[i]?.has).toEqual(['meat']);
    expect(n()).not.toContain('Friday special');
  });
  it('Save with the ticks untouched stores none, and Save with nothing changed writes nothing', () => {
    const i = option('Tuna salad');
    A.saveMealOption(i, 'Tuna salad', 0, 0, { allergens: [], none: false });
    expect(cfg().meals.lunch[i]?.has).toBeUndefined();
    const t = stamp();
    A.saveMealOption(i, 'Tuna salad', 0, 0, { allergens: [], none: false });
    expect(stamp()).toBe(t);
  });
  // L6ui r1 S1: the ticks show what the ideas use (ownTags), not the name alone.
  const shownTicks = (h: string): string[] =>
    [
      ...(h
        .split('<legend>What&#x27;s in it</legend>')[1]
        ?.split('</fieldset>')[0]
        ?.matchAll(/aria-pressed="true"[^>]*>(\w+)</g) ?? []),
    ].map((m) => m[1] ?? '');
  const offered = (n: string): boolean =>
    [0, 1, 2, 3, 4, 5, 6].some((w) => ideaPool(cfg(), ideaPrefs(), 'lunch', w).some((x) => x.n === n));
  it('"Contains none of these": a Vegan plan may offer it, so the ticks don\'t show Dairy read from its name', () => {
    const i = option('Cheese toastie');
    A.saveMealOption(i, 'Cheese toastie', 400, 18, { allergens: [], none: true });
    A.setDietType('vegan');
    expect(offered('Cheese toastie')).toBe(true);
    expect(shownTicks(html('MealOptionSheet', { i }))).toEqual([]);
  });
  it('an allergen ticked counts in the ticks as it does in the ideas: Milk shows Dairy, Eggs shows Eggs', () => {
    const i = option('Bean wrap');
    A.saveMealOption(i, 'Bean wrap', 400, 18, { allergens: ['milk'], none: false });
    expect(shownTicks(html('MealOptionSheet', { i }))).toEqual(['Dairy']);
    A.setDietType('vegan');
    expect(offered('Bean wrap')).toBe(false);
    // Ticks already chosen still show the allergen's tag: the ideas add it too.
    A.saveMealOption(i, 'Bean wrap', 400, 18, { allergens: ['eggs'], none: false }, ['meat']);
    expect(shownTicks(html('MealOptionSheet', { i }))).toEqual(['Meat', 'Eggs']);
  });
  it('"Keep it as one of my options" offers the ticks too, and keeps them with the option', () => {
    // The sheet shows the ticks once "Keep" is ticked (the e2e test ticks it); the action keeps them.
    expect(A.logAte('lunch', { n: 'Ham sandwich', p: 20, keep: true, has: ['meat'] })).toBe(true);
    expect(cfg().meals.lunch.at(-1)?.has).toEqual(['meat']);
  });
});

describe('the protein suggestion', () => {
  it('shows the figure as a suggestion with "Use it", from the average weight, and never sets it by itself', () => {
    expect(weightNow()).toBe(70);
    const before = stamp(),
      t = text(html('NutritionSettings'));
    // 1.6 g/kg of 70 kg = 112 g, to the nearest 5.
    expect(t).toContain('Suggested: 110 g a day');
    expect(t).toContain('Use it');
    expect(cfg().settings.protein).toBe(100);
    expect(stamp()).toBe(before);
  });
  it('"Use it" sets the target from today with Undo; days gone by keep theirs', () => {
    A.takeProtein(110);
    expect(cfg().settings.protein).toBe(110);
    expect(targetsOn(cfg(), TUE).protein).toBe(100);
    expect(toastMsg).toBe('Protein target: 110 g a day');
    runUndo();
    expect(cfg().settings.protein).toBe(100);
  });
  it('a target above 2.0 g/kg shows the safety line', () => {
    plan((c) => {
      c.settings.protein = 160;
    });
    expect(text(html('NutritionSettings'))).toContain(PROTEIN_HIGH_LINE);
    plan();
    expect(text(html('NutritionSettings'))).not.toContain(PROTEIN_HIGH_LINE);
  });
  it('with no weigh-ins it asks for a weight (not saved); with no training it suggests nothing', () => {
    plan(() => {}, {});
    expect(weightNow()).toBeNull();
    const h = html('NutritionSettings');
    expect(h).toContain('Your weight in kg');
    expect(text(h)).not.toContain('Suggested:');
    plan((c) => {
      c.settings.track.train = false;
    });
    expect(text(html('NutritionSettings'))).not.toContain('Suggested:');
  });
});

describe('the nutrients note', () => {
  it('names the nutrients for the diet, one short line each, with the fish line where it applies; no GP or pharmacist line', () => {
    A.setDietType('vegan');
    let t = text(html('NutritionSettings'));
    expect(t).toContain('B12');
    expect(t).toContain('Fortified foods; a supplement may be needed.');
    expect(t).not.toMatch(/GP|pharmacist|dietitian/);
    expect(t).not.toContain(OILY_FISH_LINE);
    A.setDietType('any');
    t = text(html('NutritionSettings'));
    expect(t).toContain('Two portions of fish a week, one of them oily.');
    expect(t).toContain(OILY_FISH_LINE);
    expect(t).not.toMatch(/GP|pharmacist|dietitian/);
  });
});
