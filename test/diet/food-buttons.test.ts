// The buttons follow how food is tracked (batch E, 29 Dec; review #25): Tom's partner enters the day's totals once, at
// the end of the day, so with "Enter the day's totals" the card's one button is "Enter today's totals" and the + sheet's
// Food row opens the totals; "Meal by meal" says "Add food" and the + sheet adds food; "Tick meals" is as it was. The
// Food page's Daily total / Per meal switch went: the four answers in Settings are the one place to choose it. Made-up
// people only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { setUi, type Sheet } from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

const setDocs = useDocs;
type Screen = FunctionComponent<Record<string, unknown>>;
let Food: Screen;
let addPaths: (d: string) => { l: string; meta?: string; to?: Sheet }[];
const text = (h: string): string =>
  h
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;| /g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
const at = <T>(file: string): Promise<T> =>
  import(/* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))) as Promise<T>;
const TODAY = addD(MON, 9);

function plan0(tweak: (c: Cfg) => void): void {
  setDocs({}, (c) => {
    c.settings.protein = 125;
    c.settings.kcal = 3250;
    c.settings.track.kcal = true;
    tweak(c);
  });
  setUi({ date: TODAY, tab: 'food', settings: false, morePage: null, sheet: null });
}
const totals = (c: Cfg): void => {
  c.settings.track.food = 'mfp';
  delete c.settings.macroBy;
};
const byMeal = (c: Cfg): void => {
  c.settings.track.food = 'mfp';
  c.settings.macroBy = 'meal';
};
const ticks = (c: Cfg): void => {
  c.settings.track.food = 'meals';
};
const foodRow = (): { l: string; meta?: string; to?: Sheet } | undefined => addPaths(TODAY).find((x) => x.l === 'Food');
const page = (): string => renderToStaticMarkup(createElement(Food));

beforeAll(async () => {
  Food = (await at<{ Food: Screen }>('views/Food.tsx')).Food;
  addPaths = (await at<{ addPaths: typeof addPaths }>('components/sheets/day.tsx')).addPaths;
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T12:00:00`));
});
afterEach(() => vi.useRealTimers());

describe('Enter the day’s totals', () => {
  beforeEach(() => plan0(totals));
  it('the card’s one button is “Enter today’s totals”, with no Add food and no meals to log', () => {
    const t = text(page());
    expect(t).toContain('0 of 125 g');
    expect(t).toContain('Enter today’s totals');
    expect(t).not.toContain('Add food');
    expect(t).toContain('Aim per meal');
  });
  it('the + sheet’s Food row opens the totals', () => {
    expect(foodRow()).toMatchObject({ meta: 'The day’s totals', to: { k: 'mfp' } });
  });
});

describe('Meal by meal', () => {
  beforeEach(() => plan0(byMeal));
  it('the card says Add food, with each meal under it', () => {
    const t = text(page());
    expect(t).toContain('Add food');
    expect(t).not.toContain('Enter today’s totals');
    expect(t).toContain('Meals today');
  });
  it('the + sheet’s Food row adds food, as the card does', () => {
    expect(foodRow()).toMatchObject({ meta: 'A snack, drink or meal out', to: { k: 'food' } });
  });
});

describe('Tick meals', () => {
  it('as it was: the meals ticked, and the + sheet adds food', () => {
    plan0(ticks);
    const t = text(page());
    expect(t).toMatch(/0 of \d meals/);
    expect(t).not.toContain('Add food');
    expect(foodRow()).toMatchObject({ to: { k: 'food' } });
  });
});

describe('the Food page has no Daily total / Per meal switch', () => {
  for (const [name, tw] of [
    ['totals', totals],
    ['meal by meal', byMeal],
  ] as const)
    it(name, () => {
      plan0(tw);
      const h = page();
      expect(h).not.toContain('How you log today');
      expect(text(h)).not.toContain('Daily total');
      expect(text(h)).not.toContain('Per meal');
    });
});

// "Anything else" (review #22, Tom: "remove it all"): the +10/+20/+30 g protein chips, the add-again chips and "+ Add a
// snack, drink or meal out" go. Food is added from the card's Add food, a meal, or the + sheet; what was added with no
// meal still shows with the meals, with Remove.
describe('the Food page without “Anything else”', () => {
  const added = { food: [{ n: 'Latte', kcal: 120, p: 8 }] };
  for (const [name, tw] of [
    ['tick meals', ticks],
    ['meal by meal', byMeal],
    ['totals', totals],
  ] as const)
    it(`${name}: no section, no protein chips, no add link`, () => {
      plan0(tw);
      const h = page(),
        t = text(h);
      expect(t).not.toContain('Anything else');
      expect(t).not.toMatch(/\+\d+ g protein/);
      expect(t).not.toContain('Add a snack, drink or meal out');
      expect(h).not.toContain('Quick protein');
      expect(h).not.toContain('Add again');
    });
  it('food added with no meal still shows with the meals, with Remove', () => {
    setDocs({ [TODAY]: added }, byMeal);
    setUi({ date: TODAY, tab: 'food' });
    const h = page();
    expect(text(h)).toMatch(/Latte 120 kcal · 8 g protein/);
    expect(h).toContain('aria-label="Remove Latte"');
    // In the meals' own list, not a section of its own.
    expect(h.split('aria-labelledby="mp-h"')[1]?.split('</section>')[0]).toContain('Remove Latte');
  });
  it('with the day’s totals entered, it says that food added isn’t counted', () => {
    setDocs({ [TODAY]: { ...added, mfp: { kcal: 2000, p: 110, c: null, f: null, fi: null } } }, totals);
    setUi({ date: TODAY, tab: 'food' });
    const t = text(page());
    expect(t).toContain('Latte');
    expect(t).toContain('This day’s totals count, so food added isn’t counted.');
  });
  it('the quick adds’ code is gone', async () => {
    const A = await at<Record<string, unknown>>('lib/actions.ts'),
      eat = await at<Record<string, unknown>>('lib/eat.ts');
    expect(A.quickFood).toBeUndefined();
    expect(eat.recentFoods).toBeUndefined();
    expect(eat.QUICK).toBeUndefined();
  });
});

// The aims read as UK numbers (the approved mockup: "1,140"): a thousands comma in the meal rows and the table.
describe('the aims’ calories', () => {
  it('have a thousands comma', async () => {
    const { aimLine } = await at<{ aimLine: (a: { kcal: number | null; protein: number | null }) => string }>(
      'lib/aims.ts',
    );
    expect(aimLine({ kcal: 1138, protein: 44 })).toBe('Aim 1,138 kcal · 44 g protein');
    plan0(totals);
    expect(text(page())).toMatch(/Dinner 1,138 44 g/);
  });
});
