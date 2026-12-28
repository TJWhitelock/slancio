// Saved recipes and Logged before (batch H, 28 Dec 2026): a part of the plan (`recipes`), so they go with the account.
// One saved list, no folders; Logged before with the day last logged, no counts. Cleaning, saving and taking off,
// Log it and its Undo, a second phone (merge), another version, and a plan reset. Made-up codes only.
import { describe, expect, it } from 'vitest';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { mergeDoc, mergePlan, RECIPES_PART } from '../../src/shared/model/merge.ts';
import {
  cleanMarks,
  emptyMarks,
  isSavedIn,
  loggedOf,
  mergeMarks,
  type RecipeMarks,
  SAVED_MAX,
  savedOf,
  withLogged,
  withLoggedBack,
  withSaved,
} from '../../src/shared/model/recipemarks.ts';
import { cleanCfg, unknownVersion } from '../../src/shared/model/validate.ts';

const T = 1_766_000_000_000;

describe('saved', () => {
  it('one list, the latest first; the meal’s codes for the Saved chip; taken off by the same button', () => {
    let m = withSaved(undefined, 'r-a', 'dinner', true, T);
    m = withSaved(m, 'r-b', 'breakfast', true, T + 1);
    m = withSaved(m, 'r-c', 'dinner', true, T + 2);
    expect(m.saved.map((x) => x.c)).toEqual(['r-c', 'r-b', 'r-a']);
    expect(savedOf(m, 'dinner')).toEqual(['r-c', 'r-a']);
    expect(savedOf(m, 'lunch')).toEqual([]);
    expect(isSavedIn(m, 'r-a')).toBe(true);
    m = withSaved(m, 'r-a', 'dinner', false, T + 3);
    expect(isSavedIn(m, 'r-a')).toBe(false);
    expect(m.gone).toEqual({ 'r-a': T + 3 });
    // Saved again: back on the list, no longer gone.
    m = withSaved(m, 'r-a', 'dinner', true, T + 4);
    expect(savedOf(m, 'dinner')).toEqual(['r-a', 'r-c']);
    expect(m.gone).toBeUndefined();
    expect(isSavedIn(undefined, 'r-a')).toBe(false);
  });
  it(`keeps at most ${SAVED_MAX}, the latest`, () => {
    let m: RecipeMarks = emptyMarks();
    for (let i = 0; i < SAVED_MAX + 5; i++) m = withSaved(m, `r-${i}`, 'lunch', true, T + i);
    expect(m.saved).toHaveLength(SAVED_MAX);
    expect(m.saved[0]?.c).toBe(`r-${SAVED_MAX + 4}`);
  });
});

describe('logged before', () => {
  it('first with the day last logged; logged again moves it up with the new day; no counts', () => {
    let m = withLogged(undefined, 'r-a', 'dinner', '2026-12-20');
    m = withLogged(m, 'r-b', 'dinner', '2026-12-21');
    m = withLogged(m, 'r-c', 'lunch', '2026-12-22');
    expect(loggedOf(m, 'dinner')).toEqual([
      { c: 'r-b', m: 'dinner', d: '2026-12-21' },
      { c: 'r-a', m: 'dinner', d: '2026-12-20' },
    ]);
    m = withLogged(m, 'r-a', 'dinner', '2026-12-28');
    expect(loggedOf(m, 'dinner').map((x) => [x.c, x.d])).toEqual([
      ['r-a', '2026-12-28'],
      ['r-b', '2026-12-21'],
    ]);
    expect(JSON.stringify(m)).not.toMatch(/count|times|n"/);
  });
  it('Undo of Log it puts the entry back as it was: gone if it was new, its earlier day if not', () => {
    const before = withLogged(undefined, 'r-a', 'dinner', '2026-12-20');
    const after = withLogged(before, 'r-a', 'dinner', '2026-12-28');
    expect(withLoggedBack(after, 'r-a', { c: 'r-a', m: 'dinner', d: '2026-12-20' })).toEqual(before);
    const fresh = withLogged(before, 'r-b', 'dinner', '2026-12-28');
    expect(withLoggedBack(fresh, 'r-b', null)).toEqual(before);
  });
});

describe('stored in the plan', () => {
  it('cleaning keeps codes, meals, times and days only; drops what it can’t read; nothing stored, nothing kept', () => {
    const c = cleanCfg({
      ...defaultCfg(),
      recipes: {
        v: 1,
        saved: [
          { c: 'r-a', m: 'dinner', at: T },
          { c: 'bad code', m: 'dinner', at: T },
          { c: 'r-b', m: 'supper', at: T },
          { c: 'r-c', m: 'lunch', at: -1 },
          { c: 'r-a', m: 'dinner', at: T - 5 },
        ],
        logged: [
          { c: 'r-a', m: 'dinner', d: '2026-12-20', name: 'kept out' },
          { c: 'r-d', m: 'dinner', d: '20 Dec' },
        ],
        gone: { 'r-x': T, 'no good!': T, 'r-y': 'soon' },
      },
    });
    expect(c.recipes).toEqual({
      v: 1,
      saved: [{ c: 'r-a', m: 'dinner', at: T }],
      logged: [{ c: 'r-a', m: 'dinner', d: '2026-12-20' }],
      gone: { 'r-x': T },
    });
    expect(cleanCfg({ ...defaultCfg(), recipes: 'junk' })).not.toHaveProperty('recipes');
    expect(cleanCfg(defaultCfg())).not.toHaveProperty('recipes');
    expect(cleanMarks({ v: 1 })).toEqual({ v: 1, saved: [], logged: [] });
  });
  it('another version is kept as it is, and the Worker refuses to save over it (unknownVersion)', () => {
    const other = { v: 2, lists: ['r-a'] };
    const c = cleanCfg({ ...defaultCfg(), recipes: other });
    expect(c.recipes).toEqual(other);
    expect(unknownVersion(c)).toBe(true);
    expect(unknownVersion(cleanCfg({ ...defaultCfg(), recipes: emptyMarks() }))).toBe(false);
  });
});

describe('two phones', () => {
  it('both phones’ saves are kept, less any taken off on either after it was saved; logged keeps the latest day', () => {
    let mine = withSaved(undefined, 'r-a', 'dinner', true, T);
    mine = withSaved(mine, 'r-b', 'dinner', true, T + 1);
    mine = withLogged(mine, 'r-l', 'lunch', '2026-12-20');
    let theirs = withSaved(undefined, 'r-a', 'dinner', true, T);
    theirs = withSaved(theirs, 'r-c', 'dinner', true, T + 2);
    // Taken off on the other phone after this phone saved it.
    theirs = withSaved(theirs, 'r-a', 'dinner', false, T + 5);
    theirs = withLogged(theirs, 'r-l', 'lunch', '2026-12-26');
    const m = mergeMarks(mine, theirs);
    expect(m.saved.map((x) => x.c)).toEqual(['r-c', 'r-b']);
    expect(loggedOf(m, 'lunch')).toEqual([{ c: 'r-l', m: 'lunch', d: '2026-12-26' }]);
    // Saved again after it was taken off elsewhere: it stays.
    const again = withSaved(mine, 'r-a', 'dinner', true, T + 9);
    expect(savedOf(mergeMarks(again, theirs), 'dinner')).toContain('r-a');
  });
  it('mergePlan: a phone with none takes the other’s; with both, merged', () => {
    const base = cleanCfg(defaultCfg()),
      theirs = cleanCfg({ ...defaultCfg(), recipes: withSaved(undefined, 'r-a', 'dinner', true, T) });
    expect(mergePlan(base, theirs, '2026-12-28').recipes).toEqual(theirs.recipes);
    const mine = cleanCfg({ ...defaultCfg(), recipes: withSaved(undefined, 'r-b', 'dinner', true, T + 1) });
    expect(savedOf(mergePlan(mine, theirs, '2026-12-28').recipes, 'dinner')).toEqual(['r-b', 'r-a']);
  });
});

describe('a plan conflict with only recipes changed here (batch H review, 28 Dec)', () => {
  it('takes the other device’s plan with both phones’ marks: a newer allergy and calories stay', () => {
    const stale = cleanCfg({ ...defaultCfg(), recipes: withSaved(undefined, 't-here', 'dinner', true, T + 9) });
    const newer = cleanCfg(defaultCfg());
    newer.settings.kcal = 2500;
    newer.settings.mealPrefs = { ...newer.settings.mealPrefs, allergens: ['milk'] };
    newer.recipes = withLogged(undefined, 't-there', 'lunch', '2026-12-27');
    const m = mergeDoc('cfg', stale, newer, [RECIPES_PART]);
    const c = m.data as typeof newer;
    expect(m.how).toBe('days');
    expect(c.settings.kcal).toBe(2500);
    expect(c.settings.mealPrefs.allergens).toEqual(['milk']);
    expect(savedOf(c.recipes, 'dinner')).toEqual(['t-here']);
    expect(loggedOf(c.recipes, 'lunch').map((x) => x.c)).toEqual(['t-there']);
    // Another version there is kept as it is; any other change here still keeps this phone's plan, as before.
    const other = { ...newer, recipes: { v: 2 } as unknown as RecipeMarks };
    expect((mergeDoc('cfg', stale, other, [RECIPES_PART]).data as typeof newer).recipes).toEqual({ v: 2 });
    expect(mergeDoc('cfg', stale, newer, ['*'])).toEqual({ data: stale, how: 'mine' });
  });
});
