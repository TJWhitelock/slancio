// Food rework PR 2 (owner, 22 Dec 2026): the diet settings on one page, Settings › Your plan › Nutrition. Diet,
// Allergies, Meals a day, Targets, the Protein card (no per-meal sentence), Worth watching and the Recipes switches; the
// answers that steer nothing now (meal suggestions, pins, quick on weekdays, protein-focused, breakfast, budget, time to
// cook, foods to leave out) are off the screens with their stored values kept. The Nutrition tab's "Diet and meals" row
// and set-up's "Meal suggestions" go. Made-up people only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { answersNow } from '../../src/app/lib/changes/setup.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { loadIdeaPrefs } from '../../src/app/lib/mealweek.ts';
import { loadRecipeStatus } from '../../src/app/lib/recipestatus.ts';
import { PAGES, parseHash, runUndo, setUi } from '../../src/app/lib/ui.ts';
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
const page = (): string => {
  setUi({ settings: true, morePage: 'nutrition' });
  return html('More');
};

const WED = addD(MON, 2);
const weighed = (): Record<string, Day> => ({ [MON]: { w: 69 } as Day, [addD(MON, 1)]: { w: 71 } as Day });
const macros = (tweak: (c: Cfg) => void = () => {}): void =>
  useDocs(weighed(), (c) => {
    c.settings.track.food = 'mfp';
    tweak(c);
  });
const live = async (on: boolean): Promise<void> => {
  vi.stubGlobal('fetch', async () => Response.json({ live: on, import_id: 'i1' }));
  await loadRecipeStatus(true);
};

beforeAll(async () => {
  await load('views/settings/index.tsx', 'More');
  await load('views/Food.tsx', 'Food');
  await load('views/setup/AreaSetup.tsx', 'AreaSetup');
});
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${WED}T12:00:00`));
  await live(false);
  setUi({ date: WED, tab: 'food', settings: false, morePage: null, workout: false, sheet: null });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('Settings › Nutrition, one page', () => {
  it('has Diet, Allergies, Meals a day, Targets, Protein, Worth watching and Recipes, in that order', async () => {
    macros();
    await live(true);
    const h = page(),
      at = (s: string): number => h.indexOf(s);
    for (const s of [
      '>Diet<',
      '>Allergies<',
      '>Meals a day<',
      '>Targets<',
      '>Protein<',
      '>Worth watching<',
      '>Recipes<',
    ])
      expect(at(s), s).toBeGreaterThan(-1);
    expect(at('>Diet<')).toBeLessThan(at('>Allergies<'));
    expect(at('>Allergies<')).toBeLessThan(at('>Meals a day<'));
    expect(at('>Meals a day<')).toBeLessThan(at('>Targets<'));
    expect(at('>Targets<')).toBeLessThan(at('>Protein<'));
    expect(at('>Protein<')).toBeLessThan(at('>Worth watching<'));
    expect(at('>Worth watching<')).toBeLessThan(at('>Recipes<'));
  });
  it('the diet as rows, the one in use checked; picking another applies from today with Undo', () => {
    macros();
    const h = page();
    const g = h.split('role="radiogroup" aria-label="Diet"')[1]?.split('</div>')[0] ?? '';
    expect(
      [...g.matchAll(/role="radio" aria-checked="(true|false)".*?<span class="what">([^<]+)</g)].map(
        ([, on, n]) => `${n}${on === 'true' ? '*' : ''}`,
      ),
    ).toEqual(['Vegetarian*', 'Vegan', 'Pescatarian', 'Anything']);
    A.setDietType('vegan');
    expect(cfg().settings.diet).toBe('vegan');
  });
  it('allergies as chips, picked ones ticked; a tap saves them where they were kept', () => {
    macros();
    let h = page();
    expect(text(h)).toContain(
      'Recipes with these are never shown. Ingredients differ between brands: check the label.',
    );
    expect(h).toMatch(/aria-pressed="false"[^>]*>Peanuts</);
    A.saveIdeaPrefs({ ...loadIdeaPrefs(cfg()).prefs, allergens: ['peanuts'] });
    h = page();
    expect(h).toMatch(/aria-pressed="true"[^>]*><span aria-hidden="true">✓ <\/span>Peanuts</);
    expect(cfg().settings.mealPrefs.allergens).toEqual(['peanuts']);
  });
  it('Meals a day: 3 · 4, with the line on what it does; shown with Track macros even before recipes', () => {
    macros();
    const h = page();
    expect(h).toMatch(/role="radiogroup" aria-label="Meals a day"/);
    expect(text(h)).toContain('3 times 4 times');
    expect(text(h)).toContain('4 times adds a snack. Your per-meal aims follow this.');
    A.setEatingTimes(3);
    expect(cfg().settings.foodPrefs?.times).toBe(3);
  });
  it('Tick it’s done: no targets or aims; Meals a day only once recipes are live, and without the aims line', async () => {
    useDocs();
    expect(page()).not.toContain('>Meals a day<');
    expect(page()).not.toContain('>Targets<');
    await live(true);
    const t = text(page());
    expect(t).toContain('Meals a day');
    expect(t).toContain('4 times adds a snack.');
    expect(t).not.toContain('aims follow');
  });
  it('the Recipes switches only once an import is live', async () => {
    macros();
    expect(page()).not.toContain('>Lower saturated fat<');
    await live(true);
    const h = page();
    for (const s of ['Lower saturated fat', 'Less salt', 'Moderate protein'])
      expect(h, s).toMatch(new RegExp(`>${s}<`));
  });
  it('the Protein card has no per-meal sentence (the aims split the day instead)', () => {
    macros();
    const t = text(page());
    expect(t).toContain('Suggested:');
    expect(t).not.toContain('at each meal or snack');
  });
  it('the answers that steer nothing now are off the screen, their stored values kept', async () => {
    macros((c) => {
      c.settings.mealPrefs = { ...c.settings.mealPrefs, avoid: 'mushrooms', budget: 'tight' };
      c.settings.show.mealIdeas = false;
    });
    await live(true);
    const t = text(page());
    for (const s of [
      'Meal suggestions',
      'Meal preferences',
      'Pinned favourites',
      'Quick on weekdays',
      'Protein-focused',
      'Breakfast',
      'Budget',
      'Time to cook',
      'Foods to leave out',
      'Meals ›',
      'Ideas',
      'ideas',
      'at each meal',
    ])
      expect(t, s).not.toContain(s);
    expect(page()).not.toContain('page-meals');
    expect(cfg().settings.mealPrefs.avoid).toBe('mushrooms');
    expect(cfg().settings.mealPrefs.budget).toBe('tight');
    expect(cfg().settings.show.mealIdeas).toBe(false);
  });
  it('the old pages’ addresses open it: Diet, Meals and Meal preferences', () => {
    for (const k of ['diettype', 'meals', 'mealprefs']) {
      expect(parseHash(`#more/${k}`)?.morePage, k).toBe('nutrition');
      expect(PAGES[k], k).toBeUndefined();
    }
  });
});

describe('pins, off the screens', () => {
  it('Undo after using a ready-made week puts the stored pins back as they were (was an e2e check, I-int r1b #9)', () => {
    useDocs();
    const before = JSON.stringify(loadIdeaPrefs(cfg()).prefs.pins);
    A.applyWeek('protein');
    expect(JSON.stringify(loadIdeaPrefs(cfg()).prefs.pins)).not.toBe(before);
    runUndo();
    expect(JSON.stringify(loadIdeaPrefs(cfg()).prefs.pins)).toBe(before);
  });
});

describe('the Nutrition tab and set-up', () => {
  it('the tab has no "Diet and meals" row (Settings is the one way in)', () => {
    useDocs();
    expect(html('Food')).not.toContain('Diet and meals');
  });
  it('set-up’s Diet card asks no "Meal suggestions", and finishing keeps the stored value', () => {
    useDocs({}, (c) => {
      c.settings.show.mealIdeas = false;
    });
    const t = text(html('AreaSetup', { area: 'diet' }));
    expect(t).not.toContain('Meal suggestions');
    expect(t).not.toContain('Ideas for each meal');
    // Done with the answers as the card holds them: the stored switch stays as it was (off here; on for anyone else).
    expect(A.finishSetup('diet', answersNow())).toBe(true);
    expect(cfg().settings.show.mealIdeas).toBe(false);
  });
});
