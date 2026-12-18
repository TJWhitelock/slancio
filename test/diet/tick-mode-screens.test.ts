// "Tick it's done" (owner, 18 Dec): no macros anywhere but recipes. Every food screen and Settings page that shows
// meals is read in tick mode for protein, calories and grams; the same screens with Track macros still show them.
// Made-up data only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { setUi } from '../../src/app/lib/ui.ts';
import { today } from '../../src/shared/model/dates.ts';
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
// Figures and targets: a ready-made week may still be called "Most protein", which names food, not a figure.
const MACROS = /kcal|calorie|\b\d+ ?g\b|protein (target|a day|line)|of protein|protein:/i;
const SCREENS: [string, string, Record<string, unknown>?][] = [
  ['views/Food.tsx', 'Food'],
  ['views/Today.tsx', 'Today'],
  ['views/settings/diet.tsx', 'DietType'],
  ['views/settings/meals.tsx', 'Meals'],
  ['views/settings/mealplan.tsx', 'MealPlan'],
  ['components/sheets/gym.tsx', 'MealOptionSheet', { i: 0 }],
];

beforeAll(async () => {
  for (const [file, name] of SCREENS) await load(file, name);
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
}

describe('no macros in tick mode', () => {
  for (const [, name, props] of SCREENS)
    it(name, () => {
      docs('meals');
      setUi({ ideasView: 'ready', editingSlot: 'lunch' });
      const t = text(name, props);
      expect(t.match(MACROS)?.[0] ?? null, t).toBeNull();
    });
  it('Track macros still shows them', () => {
    docs('mfp');
    setUi({ ideasView: 'week', editingSlot: 'lunch' });
    expect(text('Food')).toMatch(/protein/i);
    expect(text('Meals')).toMatch(/g protein/);
    expect(text('MealOptionSheet', { i: 0 })).toMatch(/Protein \(g\)/);
  });
});
