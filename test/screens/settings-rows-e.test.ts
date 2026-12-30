// Settings' summaries (review #28, batch E): the Nutrition row says the diet, how food is tracked and, with targets,
// the protein ("No limits · targets only · 125 g protein"); "What you track" lists what is on, not "4 of 4 areas".
// The set-up's last look says how food is tracked too. Made-up people only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { setUi } from '../../src/app/lib/ui.ts';
import type { Cfg, FoodTrack } from '../../src/shared/model/types.ts';
import { useDocs } from '../fixtures.ts';

const setDocs = useDocs;
type Screen = FunctionComponent<Record<string, unknown>>;
let More: Screen;
let nutritionValue: () => string;
let trackValue: () => string;
const text = (h: string): string =>
  h
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;| /g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
const at = <T>(file: string): Promise<T> =>
  import(/* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))) as Promise<T>;

function plan0(food: FoodTrack, tweak: (c: Cfg) => void = () => {}): void {
  setDocs({}, (c) => {
    c.settings.diet = 'any';
    c.settings.track = { train: true, study: true, habits: true, food, weight: true, body: false, kcal: true };
    c.settings.protein = 125;
    c.settings.kcal = 3250;
    tweak(c);
  });
  setUi({ settings: true, morePage: null, sheet: null });
}
const hub = (): string => text(renderToStaticMarkup(createElement(More)));

beforeAll(async () => {
  More = (await at<{ More: Screen }>('views/settings/index.tsx')).More;
  ({ nutritionValue } = await at<{ nutritionValue: () => string }>('views/settings/areas.tsx'));
  ({ trackValue } = await at<{ trackValue: () => string }>('views/settings/track.tsx'));
});

describe('the Nutrition row', () => {
  it('says the diet, how food is tracked and, with targets, the protein', () => {
    plan0('aims');
    expect(nutritionValue()).toBe('No limits · targets only · 125 g protein');
    expect(hub()).toContain('No limits · targets only · 125 g protein');
    plan0('mfp');
    expect(nutritionValue()).toBe('No limits · day’s totals · 125 g protein');
    plan0('mfp', (c) => {
      c.settings.macroBy = 'meal';
      c.settings.diet = 'vegan';
    });
    expect(nutritionValue()).toBe('Vegan · meal by meal · 125 g protein');
    // Ticking meals weighs nothing: no protein.
    plan0('meals', (c) => {
      c.settings.diet = 'vegetarian';
    });
    expect(nutritionValue()).toBe('Vegetarian · tick meals');
  });
  it('no protein part without a protein target', () => {
    plan0('aims', (c) => {
      c.settings.protein = 0;
    });
    expect(nutritionValue()).toBe('No limits · targets only');
  });
});

describe('the What you track row', () => {
  it('lists what is on, not a count of areas', () => {
    plan0('aims');
    expect(trackValue()).toBe('Workouts, food, study, habits');
    expect(hub()).not.toMatch(/\d of \d areas/);
    expect(hub()).toContain('Workouts, food, study, habits');
  });
  it('follows the switches, measurements included', () => {
    plan0('off', (c) => {
      c.settings.track.train = false;
      c.settings.track.body = true;
    });
    expect(trackValue()).toBe('Study, habits, measurements');
    plan0('meals', (c) => {
      c.settings.track = { ...c.settings.track, train: false, study: false, habits: false };
    });
    expect(trackValue()).toBe('Food');
    plan0('off', (c) => {
      c.settings.track = { ...c.settings.track, train: false, study: false, habits: false };
    });
    expect(trackValue()).toBe('Nothing');
  });
});

describe('the last look’s Nutrition line', () => {
  // The allergies after the diet word (batch D, frame f).
  it('says how food is tracked, and the targets only when they are shown', async () => {
    const { dietSummary } = await at<{ dietSummary: () => string }>('views/setup/Flow.tsx');
    plan0('aims');
    expect(dietSummary()).toBe('No limits · No allergies · targets only · 3,250 kcal · 125 g protein');
    plan0('aims', (c) => {
      c.settings.track.kcal = false;
    });
    expect(dietSummary()).toBe('No limits · No allergies · targets only · 125 g protein');
    plan0('meals');
    expect(dietSummary()).toBe('No limits · No allergies · tick meals');
    plan0('mfp', (c) => {
      c.settings.protein = 0;
      c.settings.kcal = 0;
    });
    expect(dietSummary()).toBe('No limits · No allergies · day’s totals · No targets');
  });
});

// An area never set up says so (batch E review, nit 3): nobody chose "tick meals" on a plan still to set up.
describe('the Nutrition row before Nutrition is set up', () => {
  it('reads Not set up', () => {
    plan0('meals', (c) => {
      c.settings.setup = { todo: ['diet'], planner: false, nudge: true, planBy: 'times', planChosen: 'times' };
    });
    expect(nutritionValue()).toBe('Not set up');
  });
});
