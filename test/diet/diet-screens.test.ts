// Phase L6 (screens): the diet type picker (Settings › Nutrition since 22 Dec, the Diet set-up card), what the Diet
// tab shows with meal suggestions off (their switch went with Meal ideas in food rework PR 4; the stored value is
// kept), meals whose calories aren't known, the protein suggestion (gone) and the nutrients note. Made-up data only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { cfg, readDay } from '../../src/app/lib/docs.ts';
import { commit } from '../../src/app/lib/changes/dated.ts';
import { dietNow, setSuggestions, suggestionsOn } from '../../src/app/lib/diet.ts';
import { setUi, toastMsg, toastUndo } from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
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
// Track macros, meal by meal: these tests are about the macros a meal shows (18 Dec: "Tick it's done" shows
// none).
const plan = (tweak: (c: Cfg) => void = () => {}, days: Record<string, Day> = weighIns()): void =>
  useDocs(days, (c) => {
    c.settings.track.food = 'mfp';
    c.settings.macroBy = 'meal';
    tweak(c);
  });
beforeAll(async () => {
  await load('views/settings/areas.tsx', 'NutritionSettings');
  await load('views/Food.tsx', 'Food');
  await load('views/setup/AreaSetup.tsx', 'AreaSetup');
  await load('components/sheets/food.tsx', 'MealSheet');
  await load('components/sheets/food.tsx', 'AteSheet');
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  setNow(WED);
  plan();
  setUi({ date: WED, tab: 'food', settings: false, morePage: null, workout: false, sheet: null });
});
afterEach(() => vi.useRealTimers());

describe('the diet type picker', () => {
  it('Settings › Nutrition offers Vegetarian, Vegan, Pescatarian and No limits, the one in use checked', () => {
    const h = html('NutritionSettings');
    expect(radios(h, 'Diet')).toEqual(['Vegetarian*', 'Vegan', 'Pescatarian', 'No limits']);
    // "Changes apply from today" is said once, on the Settings hub (13 Dec).
    expect(text(h)).not.toContain(FROM_TODAY);
  });
  it('the Diet set-up card no longer repeats that changes apply from today (the Settings hub says it once)', () => {
    expect(text(html('AreaSetup', { area: 'diet' }))).not.toContain(FROM_TODAY);
  });
  it('picking a diet applies from today: a tap on the old one puts it back', () => {
    A.setDietType('any');
    expect(dietNow(cfg())).toBe('any');
    // The radio shows it, and a tap on the old one puts it back: no message (toast plan Q3).
    expect(toastMsg).toBe('');
    A.setDietType('vegetarian');
    expect(dietNow(cfg())).toBe('vegetarian');
  });
  it('picking a diet keeps the meal preferences’ diet in step, saved on the tap with no Undo bar', () => {
    A.setDietType('vegan');
    expect(toastUndo).toBeNull();
    expect(cfg().settings.mealPrefs.diet).toBe('vegan');
  });
});

// The switch itself went with Meal ideas (food rework PR 4); its stored value is kept and still read.
const suggestionsOff = (): void => {
  commit(setSuggestions(cfg(), false, WED));
};
describe('Meal suggestions, as stored', () => {
  it('is not on Settings › Nutrition (food rework, 22 Dec)', () => {
    suggestionsOff();
    expect(text(html('NutritionSettings'))).not.toContain('Meal suggestions');
    expect(suggestionsOn(cfg(), WED)).toBe(false);
  });
  it('off: the Diet tab shows no Meal ideas or Shopping list rows, and logging still works', () => {
    suggestionsOff();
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
  it('on: the Diet tab shows no ideas either (the tab shows aims)', () => {
    const h = html('Food'),
      t = text(h);
    expect(h).not.toContain('Another idea for');
    expect(t).not.toContain('Idea:');
    expect(t).not.toContain('Shopping list');
  });
  it('off from today: days gone by keep it on', () => {
    suggestionsOff();
    expect(suggestionsOn(cfg(), TUE)).toBe(true);
    expect(suggestionsOn(cfg(), WED)).toBe(false);
  });
});

describe('meals whose calories aren’t known', () => {
  const meal = (n: string, p: number) => ({ id: 'own', n, kcal: 0, p, done: true, at: '12:05', nokcal: true });
  it('the meal sheet shows the meal’s aim', () => {
    A.setDietType('pescatarian');
    const ms = text(html('MealSheet', { slot: 'snack' }));
    expect(ms).not.toContain('kcal not known');
    expect(ms).toContain('Aim 200 kcal');
  });
  it('a meal logged with protein only says its calories are not known, never 0 kcal', () => {
    plan(undefined, { ...weighIns(), [WED]: { meals: { snack: meal('Made-up tin', 19) } } as unknown as Day });
    const t = text(html('Food'));
    expect(t).toContain('Calories not known for one meal');
    expect(t).toContain('19 g protein · kcal not known');
    expect(t).not.toContain('0 kcal · 19 g protein');
  });
  it('two meals with no known calories are counted in words (final review r1 N3)', () => {
    plan(undefined, {
      ...weighIns(),
      [WED]: { meals: { lunch: meal('Made-up tin', 19), snack: meal('Made-up pot', 12) } } as unknown as Day,
    });
    const t = text(html('Food'));
    expect(t).toContain('Calories not known for two meals');
    expect(t).not.toContain('for 2 meals');
  });
});

describe('the protein suggestion', () => {
  it('is gone (readiness R14): "Work out my targets" covers it', () => {
    for (const p of [() => plan(), () => plan(() => {}, {})]) {
      p();
      const h = html('NutritionSettings'),
        t = text(h);
      expect(t).not.toContain('Suggested:');
      expect(t).not.toContain('Your target:');
      expect(h).not.toContain('Your weight in kg');
      expect(h).not.toContain('id="dp-h"');
    }
    plan((c) => {
      c.settings.protein = 160;
    });
    expect(text(html('NutritionSettings'))).not.toContain('Higher targets');
  });
});

describe('the nutrients note', () => {
  it('names the nutrients for the diet, one short line each; no GP or pharmacist line, and no pregnancy question', () => {
    A.setDietType('vegan');
    let t = text(html('NutritionSettings'));
    expect(t).toContain('B12');
    expect(t).toContain('Fortified foods; a supplement may be needed.');
    expect(t).not.toMatch(/GP|pharmacist|dietitian/);
    A.setDietType('any');
    t = text(html('NutritionSettings'));
    expect(t).toContain('Two portions of fish a week, one of them oily.');
    expect(t).not.toMatch(/GP|pharmacist|dietitian/);
    // No health question, and no advice that hangs on one (final walkthrough, 23 Dec).
    for (const d of ['any', 'pescatarian', 'vegetarian', 'vegan'] as const) {
      A.setDietType(d);
      expect(text(html('NutritionSettings'))).not.toMatch(/pregnan|breastfe/i);
    }
  });
});
