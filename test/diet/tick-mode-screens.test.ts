// "Tick it's done" (owner, 18 Dec): no macros anywhere but recipes. Every food screen and Settings page that shows
// meals is read in tick mode for protein, calories and grams; the same screens with Track macros still show them.
// Made-up data only. The clock is pinned: the meal ideas go round one a day, and some of their names carry a portion
// ("Cottage cheese (100 g)"), which is the food's name, not a figure (22 Dec CI: it failed on the day that idea came up).
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { setUi } from '../../src/app/lib/ui.ts';
import { addD, today } from '../../src/shared/model/dates.ts';
import { IDEA_LIBRARY } from '../../src/shared/model/meals.ts';
import type { Day } from '../../src/shared/model/types.ts';
import { useDocs as setDocs } from '../fixtures.ts';

type Screen = FunctionComponent<Record<string, unknown>>;
const S: Record<string, Screen> = {};
async function load(file: string, name: string): Promise<void> {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
  )) as Record<string, Screen>;
  S[name] = m[name] as Screen;
}
const text = (name: string, props: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(createElement(S[name] as Screen, props))
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;| /g, ' ')
    .replace(/\s+/g, ' ');
/** The ideas' own names with a portion in them ("A handful of almonds (30 g)"): they name food, not a figure. */
const PORTIONED = IDEA_LIBRARY.map((m) => m.n).filter((n) => /\d/.test(n));
const withoutNames = (t: string): string => PORTIONED.reduce((acc, n) => acc.split(n).join(' '), t);
/** A Tuesday whose snack idea is "Cottage cheese (100 g)". */
const DAY = '2026-12-22';
// Figures and targets: a ready-made week may still be called "Most protein", which names food, not a figure.
const MACROS = /kcal|calorie|\b\d+ ?g\b|protein (target|a day|line)|of protein|protein:/i;
const SCREENS: [string, string, Record<string, unknown>?][] = [
  ['views/Food.tsx', 'Food'],
  ['views/Today.tsx', 'Today'],
  ['views/settings/areas.tsx', 'NutritionSettings'],
  ['views/settings/meals.tsx', 'Meals'],
  ['views/settings/mealplan.tsx', 'MealPlan'],
  ['components/sheets/gym.tsx', 'MealOptionSheet', { i: 0 }],
];

beforeAll(async () => {
  for (const [file, name] of SCREENS) await load(file, name);
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${DAY}T13:10:00`));
});
afterEach(() => {
  vi.useRealTimers();
});
function docs(food: 'meals' | 'mfp'): void {
  const t = today(),
    day: Day = { meals: { lunch: { id: 'x', n: 'Lentil soup', kcal: 400, p: 30, done: true } } };
  setDocs({ [t]: day }, (c) => {
    c.settings.track = { ...c.settings.track, food, kcal: true };
    c.settings.kcal = 2000;
    c.settings.protein = 120;
    c.settings.start = t;
  });
  // The screens show the day the app has open, set when it loaded: the pinned day here.
  setUi({ date: t });
}

describe('no macros in tick mode', () => {
  for (const [, name, props] of SCREENS)
    it(name, () => {
      docs('meals');
      setUi({ ideasView: 'ready', editingSlot: 'lunch' });
      const t = withoutNames(text(name, props));
      expect(t.match(MACROS)?.[0] ?? null, t).toBeNull();
    });
  it('a portion in an idea’s name is not taken for a figure, on any day of the ideas’ round', () => {
    docs('meals');
    // On Meal ideas' week (the Nutrition tab shows no ideas since the food rework, 22 Dec).
    setUi({ ideasView: 'week', editingSlot: 'lunch' });
    expect(text('MealPlan')).toContain('Cottage cheese (100 g)');
    // Three weeks of days: every snack idea comes up, the week's days and a month's end with them.
    for (let i = 0; i < 21; i++) {
      vi.setSystemTime(new Date(`${addD(DAY, i)}T13:10:00`));
      docs('meals');
      for (const name of ['Food', 'Today', 'MealPlan']) {
        const t = withoutNames(text(name));
        expect(t.match(MACROS)?.[0] ?? null, `${addD(DAY, i)} ${name}: ${t}`).toBeNull();
      }
    }
  });
  it('Track macros still shows them', () => {
    docs('mfp');
    setUi({ ideasView: 'week', editingSlot: 'lunch' });
    expect(text('Food')).toMatch(/protein/i);
    expect(text('Meals')).toMatch(/g protein/);
    expect(text('MealOptionSheet', { i: 0 })).toMatch(/Protein \(g\)/);
  });
});
