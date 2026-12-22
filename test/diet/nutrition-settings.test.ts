// Food rework PR 2 (owner, 22 Dec 2026): the diet settings on one page, Settings › Your plan › Nutrition. Diet,
// Allergies, Meals a day, Targets, the Protein card (no per-meal sentence), Worth watching and the Recipes switches; the
// answers that only steer meal ideas (meal suggestions, pins, quick on weekdays, protein-focused, breakfast, budget,
// time to cook, foods to leave out) are not on it, and stay on Meal ideas' own pages until PR 4 removes them together.
// The Nutrition tab's "Diet and meals" row and set-up's "Meal suggestions" go. Made-up people only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { answersNow } from '../../src/app/lib/changes/setup.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { loadIdeaPrefs } from '../../src/app/lib/mealweek.ts';
import { loadRecipeStatus } from '../../src/app/lib/recipestatus.ts';
import { noFilters, searchBody } from '../../src/app/lib/recipes.ts';
import { checkItems } from '../../src/app/lib/checkthese.ts';
import { hashOf, PAGES, parseHash, runUndo, setUi } from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { MEAL_LIBRARY } from '../../src/shared/model/meals.ts';
import { ALLERGENS } from '../../src/shared/model/prefs.ts';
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

let shortcutsFor: (tab: 'food') => { label: string }[] = () => [];
beforeAll(async () => {
  const tb = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/components/TopBar.tsx', import.meta.url))
  )) as { shortcutsFor: typeof shortcutsFor };
  shortcutsFor = tb.shortcutsFor;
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
    expect(text(h)).toContain('Ingredients differ between brands: check the label.');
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
  it('the answers that only steer meal ideas are not on it, their stored values kept', async () => {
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
  it('the old Diet page’s address opens it', () => {
    expect(parseHash('#more/diettype')?.morePage).toBe('nutrition');
    expect(PAGES.diettype).toBeUndefined();
  });
  it('the allergies foot names recipes only once an import is live; the label line always', async () => {
    macros();
    let t = text(page());
    expect(t).toContain('Ingredients differ between brands: check the label.');
    expect(t).not.toContain('Recipes with these');
    await live(true);
    t = text(page());
    expect(t).toContain('Recipes with these are never shown. Ingredients differ between brands: check the label.');
  });
  it('the diet and an allergy picked here reach the recipe search', () => {
    macros();
    A.setDietType('vegan');
    A.saveIdeaPrefs({ ...loadIdeaPrefs(cfg()).prefs, allergens: ['sesame'] });
    const b = searchBody(noFilters('dinner'), '');
    expect(b.diet).toBe('vegan');
    expect(b.allergens).toEqual(['sesame']);
  });
});

// Until the old meal-idea screens' removal (PR 4): Meal ideas, ready-made weeks and shopping keep their code, steered
// by pins, foods to leave out and the meal options, though since the cookbook (PR 3) nothing opens Meal ideas or the
// shopping list (their addresses open Recipes). Meals and Meal preferences keep their pages (Today's check opens Meals).
describe('the old meal-idea pages, from Meal ideas only', () => {
  const ideasPage = (): string => {
    setUi({ settings: true, morePage: 'mealplan' });
    return html('More');
  };
  it('Meal ideas opens them; Settings › Nutrition and the Nutrition tab do not', () => {
    useDocs();
    const h = ideasPage();
    expect(h).toContain('data-opener="page-mealprefs"');
    expect(h).toContain('data-opener="page-meals"');
    expect(text(h)).toContain('Pinned favourites, foods to leave out, budget');
    expect(text(h)).not.toContain('foods to leave out, allergies');
    for (const h2 of [page(), html('Food')]) {
      expect(h2).not.toContain('page-mealprefs');
      expect(h2).not.toContain('page-meals"');
    }
  });
  it('Meal suggestions is a switch on Meal ideas; off, the page says so without pointing anywhere else', () => {
    useDocs();
    expect(ideasPage()).toMatch(/role="switch" aria-checked="true"[^>]*>.*?Meal suggestions/);
    A.setMealSuggestions(false);
    const h = ideasPage();
    expect(h).toMatch(/role="switch" aria-checked="false"[^>]*>.*?Meal suggestions/);
    expect(text(h)).toContain('Meal suggestions are off, so there are no meal ideas.');
    expect(text(h)).not.toContain('Settings');
    // Shopping points to Meal ideas, where the switch is.
    setUi({ settings: true, morePage: 'shopping' });
    const sh = text(html('More'));
    expect(sh).toContain('Switch them on in Meal ideas.');
    expect(sh).not.toContain('Settings › Nutrition');
  });
  it('the cookbook (PR 3): the top bar has Recipes once an import is live, meal suggestions on or off; no Meal ideas', async () => {
    useDocs();
    A.setMealSuggestions(false);
    await live(false);
    expect(shortcutsFor('food').map((x) => x.label)).toEqual([]);
    await live(true);
    expect(shortcutsFor('food').map((x) => x.label)).toEqual(['Recipes']);
    A.setMealSuggestions(true);
    expect(shortcutsFor('food').map((x) => x.label)).toEqual(['Recipes']);
  });
  it('the ready-made weeks’ words point to where the answers are', () => {
    const milky = MEAL_LIBRARY.find((x) => x.allergens.includes('milk'));
    if (!milky) throw new Error('no meal with milk');
    useDocs({}, (c) => {
      c.settings.mealPrefs = { ...c.settings.mealPrefs, allergens: ['milk'] };
      c.meals[milky.slot] = [{ id: milky.id, n: milky.n, kcal: milky.kcal, p: milky.p }, ...c.meals[milky.slot]];
    });
    setUi({ ideasView: 'ready' });
    const t = text(ideasPage());
    expect(t).not.toContain('under Meals');
    expect(t).toContain('Pick another week below, or change them in Meals.');
    // Nothing fits (vegan, every allergy, a tight budget, 15 minutes): the way out names Meal preferences.
    useDocs({}, (c) => {
      c.settings.diet = 'vegan';
      c.settings.mealPrefs = {
        ...c.settings.mealPrefs,
        diet: 'vegan',
        allergens: [...ALLERGENS],
        budget: 'tight',
        time: 'quick',
      };
    });
    setUi({ ideasView: 'ready' });
    expect(text(ideasPage())).toContain(
      'Nothing fits all of these. In Meal preferences, try leaving out fewer foods, a bigger budget or more time.',
    );
    setUi({ ideasView: 'week' });
  });
  it('the misfit note only offers a week when one can be picked, and the Meals row no longer names allergies', async () => {
    await load('views/settings/mealplan.tsx', 'Misfits');
    const milky = MEAL_LIBRARY.find((x) => x.allergens.includes('milk'));
    if (!milky) throw new Error('no meal with milk');
    useDocs();
    const prefs = { ...cfg().settings.mealPrefs, allergens: ['milk'] };
    const note = (props: Record<string, unknown>) => text(html('Misfits', { meals: [milky], prefs, ...props }));
    // No week fits (or suggestions are off): nothing below to pick.
    expect(note({ weeks: false })).toContain('Change them in Meals.');
    expect(note({ weeks: false })).not.toContain('Pick another week');
    expect(note({ weeks: false, onMeals: true })).toContain('Change them here.');
    expect(note({ weeks: false, onMeals: true })).not.toContain('Pick a new week');
    expect(note({})).toContain('Pick another week below, or change them in Meals.');
  });
  it('Today’s check opens no Meals editor (food rework PR 3: its options change nothing on screen)', () => {
    useDocs();
    expect(checkItems().some((x) => x.page === 'meals' || x.page === 'mealprefs')).toBe(false);
  });
});

// Food rework PR 4: the Meals editor and Meal preferences pages went. Their addresses (bookmarks, the back stack) open
// Settings › Nutrition, where the diet and allergies are; their stored answers are kept as they were.
describe('the old Meals and Meal preferences addresses', () => {
  it('open Settings › Nutrition, under its own address', () => {
    expect(PAGES.meals).toBeUndefined();
    expect(PAGES.mealprefs).toBeUndefined();
    for (const h of ['#more/meals', '#more/mealprefs']) {
      const r = parseHash(h);
      expect(r?.morePage, h).toBe('nutrition');
      expect(r && hashOf({ tab: 'today', settings: true, morePage: r.morePage ?? null }), h).toBe('#more/nutrition');
    }
  });
  it('the page they land on is Settings › Nutrition, with no pins or meal options', () => {
    macros();
    setUi({ settings: true, morePage: parseHash('#more/mealprefs')?.morePage ?? null });
    const h = html('More'),
      t = text(h);
    expect(h).toMatch(/<h1[^>]*>Nutrition</);
    expect(h).toContain('aria-label="Meals a day"');
    for (const s of ['Pin a favourite', 'Pinned favourites', 'Add an option', 'Foods to leave out'])
      expect(t, s).not.toContain(s);
  });
  it('the answers they held are kept as stored (no format change)', () => {
    useDocs({}, (c) => {
      c.meals.lunch = [{ id: 'own-1', n: 'Bean wrap', kcal: 400, p: 18, has: ['egg'] }];
    });
    A.saveIdeaPrefs({
      ...loadIdeaPrefs(cfg()).prefs,
      avoid: 'mushrooms',
      budget: 'tight',
      time: 'quick',
      pins: [{ slot: 'dinner', id: 'out', days: [0] }],
    });
    const before = JSON.stringify({ p: cfg().settings.mealPrefs, m: cfg().meals });
    setUi({ settings: true, morePage: parseHash('#more/meals')?.morePage ?? null });
    html('More');
    expect(JSON.stringify({ p: cfg().settings.mealPrefs, m: cfg().meals })).toBe(before);
    expect(loadIdeaPrefs(cfg()).prefs.pins).toEqual([{ slot: 'dinner', id: 'out', days: [0] }]);
  });
});

describe('pins', () => {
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
