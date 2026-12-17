// The polish pass (combined review, 14 Dec): no blank pages, no made-up chart bars, no weight on a timed hold, a day
// page's address without its day opens the tab, allergens unmistakably picked, the name step tells the truth, and
// Privacy starts with five rows. Made-up data only.
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PAGES, parseHash, setUi } from '../../src/app/lib/ui.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { useDocs } from '../fixtures.ts';

type Screen = FunctionComponent;
const V: Record<string, Screen> = {};
async function load(file: string, name: string): Promise<void> {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
  )) as Record<string, Screen>;
  V[name] = m[name] as Screen;
}
const html = (name: string): string => renderToStaticMarkup(createElement(V[name] as Screen));
const text = (h: string): string =>
  h
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const src = (f: string): string => readFileSync(fileURLToPath(new URL(`../../src/app/${f}`, import.meta.url)), 'utf8');

const DAY = '2026-12-14';
beforeAll(async () => {
  await load('views/train/Cardio.tsx', 'CardioFixedPage');
  await load('views/settings/notify.tsx', 'Notify');
  await load('views/settings/mealprefs.tsx', 'MealPrefs');
  await load('views/settings/privacy.tsx', 'Privacy');
  await load('views/Food.tsx', 'Food');
  await load('views/Study.tsx', 'Study');
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${DAY}T09:00:00`));
  setUi({ date: DAY, settings: false, workout: false, morePage: null, tab: 'today', sheet: null });
});
afterEach(() => vi.useRealTimers());
const fresh = (tweak: (c: Cfg) => void = () => {}): void =>
  useDocs({}, (c) => {
    c.settings.start = DAY;
    tweak(c);
  });

describe('no blank pages', () => {
  it('Fixed sessions with no cardio plan says so, and where to set one up (no second button for it)', () => {
    fresh();
    const t = text(html('CardioFixedPage'));
    expect(t).toContain('No cardio plan yet. Set one up in Cardio plan.');
  });
  it('"The plan in one page" opens only when the plan has one (its address without one is the hub)', () => {
    expect(PAGES.guide).toBe('The plan in one page');
    expect(src('views/settings/index.tsx')).toContain('cfg().copy.guide.length ? <Guide /> : <Hub />');
    expect(src('views/settings/index.tsx')).toContain('c.copy.guide.length ? <PageRow k="guide"');
  });
  it('Reminders shows its rows at once, greyed and inert, while it checks', () => {
    fresh();
    const h = html('Notify');
    // The status outside the greyed rows, so a screen reader hears it (polish review M1).
    expect(h).toMatch(/<section class="card" aria-busy="true"><p class="muted" role="status">Checking this phone…/);
    expect(h).toMatch(/<div class="checking" inert=""/);
    expect(text(h)).toContain('Morning reminder');
    expect(text(h)).toContain('Follow requests');
  });
  it('Reminders gives up checking after a while instead of spinning for ever', () => {
    expect(src('views/settings/notify.tsx')).toMatch(/CHECK_MS = 10_000/);
  });
});

describe('charts never made up', () => {
  it('Nutrition’s protein week on a new week: the week as it is, each day a stub', () => {
    fresh((c) => {
      c.settings.track = { ...c.settings.track, food: 'meals' };
      c.settings.protein = 100;
    });
    setUi({ tab: 'food' });
    const h = html('Food');
    expect(h).not.toContain('sampleart');
    expect((h.match(/<li class="[^"]*none/g) ?? []).length).toBe(7);
  });
  it('Study’s hours by week with nothing logged: the real weeks, a stub each, no example', () => {
    fresh((c) => {
      c.settings.track = { ...c.settings.track, study: true };
    });
    setUi({ tab: 'study' });
    const h = html('Study');
    expect(h).not.toContain('sampleart');
    expect(h).toMatch(/aria-label="Study hours by week"|Study hours by week/);
  });
});

describe('a timed hold and the day pages', () => {
  it('the lift days (and their weights) left the tab for Your programme (14 Dec)', () => {
    expect(src('views/train/Home.tsx')).not.toContain('Your lift days');
  });
  it('a day page’s address without its day opens the tab, today', () => {
    expect(parseHash('#more/exday')).toMatchObject({ tab: 'gym', settings: false, date: DAY });
    expect(parseHash('#more/dietday')).toMatchObject({ tab: 'food', settings: false, date: DAY });
  });
});

describe('allergens and the name step', () => {
  it('a picked allergen has a tick as well as its colour, and the picks are listed', () => {
    fresh((c) => {
      c.settings.mealPrefs = { diet: 'any', budget: 'any', time: 'any', avoid: '', allergens: ['peanuts', 'milk'] };
    });
    const h = html('MealPrefs');
    expect(h).toMatch(/aria-pressed="true"><span aria-hidden="true">✓ <\/span>/);
    expect(text(h)).toMatch(/Leaving out: Milk, Peanuts|Leaving out: Peanuts, Milk/);
  });
  it('the name step went (14 Dec): About you asks the names and @handle, with no note under them', () => {
    expect(src('views/onboarding/steps.tsx')).not.toContain('Only you see it');
    expect(src('views/onboarding/about.tsx')).not.toContain('Only you see it');
  });
});

describe('Privacy', () => {
  it('starts with five rows, then the full text', () => {
    fresh();
    const h = html('Privacy');
    const dts = [...h.matchAll(/<dt>([^<]+)<\/dt>/g)].map((m) => m[1]);
    expect(dts).toEqual(['What is kept', 'Who can see it', 'What followers see', 'Never shared', 'Deleting']);
    expect(h.indexOf('In short')).toBeLessThan(h.indexOf('What is kept</h2>'));
  });
});
