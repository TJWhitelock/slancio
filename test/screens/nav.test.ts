// Phase B: where each address goes. The hash names the tab, Settings, or a Settings page.
import { describe, expect, it, vi } from 'vitest';
import { DAY_PAGES, go, hashOf, hashTitle, PAGES, pageName, parseHash, TAB_PAGES, ui } from '../../src/app/lib/ui.ts';

describe('addresses', () => {
  it('opens each tab from its own hash', () => {
    for (const [h, t] of [
      ['today', 'today'],
      ['study', 'study'],
      ['exercise', 'gym'],
      ['diet', 'food'],
    ] as const)
      expect(parseHash(`#${h}`)).toEqual({ tab: t, settings: false, morePage: null, workout: false });
  });
  it('opens workout mode from its own hash, over Train, so a reload mid-workout comes back to it', () => {
    expect(parseHash('#workout')).toEqual({ tab: 'gym', settings: false, morePage: null, workout: true });
    expect(hashOf({ tab: 'gym', settings: false, morePage: null, workout: true })).toBe('#workout');
    // Settings opened over the workout names Settings; closing the workout names the tab.
    expect(hashOf({ tab: 'gym', settings: true, morePage: null, workout: true })).toBe('#more');
    expect(hashOf({ tab: 'gym', settings: false, morePage: null, workout: false })).toBe('#exercise');
    expect(hashTitle('#workout')).toBe('Workout');
  });
  it('opens Settings and each of its pages, and the old page names', () => {
    expect(parseHash('#more')).toEqual({ settings: true, morePage: null });
    // Social's pages open over Today at their own addresses (#friends, #friends/followers); a profile needs its handle,
    // and a post its id (#friends/post/<id>, stage 3).
    const friends = ['friends', 'notifications', 'friend', 'friendpost'];
    for (const p of Object.keys(PAGES))
      if (!(p in TAB_PAGES) && !(p in DAY_PAGES) && !friends.includes(p))
        expect(parseHash(`#more/${p}`)).toEqual({ settings: true, morePage: p });
    expect(parseHash('#more/friends')).toMatchObject({ tab: 'feed', settings: true, morePage: 'friends' });
    expect(parseHash('#more/notifications')).toMatchObject({ tab: 'feed', settings: true, morePage: 'notifications' });
    expect(parseHash('#more/friend')).toEqual({ settings: true, morePage: null });
    expect(parseHash('#more/friendpost')).toEqual({ settings: true, morePage: null });
    // A day page needs its day, which only its own address has (#exercise/day/2026-12-07, L1 r1): without one, its
    // tab today (combined review, 14 Dec), never Settings.
    for (const p of Object.keys(DAY_PAGES))
      expect(parseHash(`#more/${p}`)).toMatchObject({ tab: DAY_PAGES[p], settings: false, morePage: null });
    expect(pageName('habits')).toBe('habits');
  });
  it('opens the Settings hub for a page it does not know, and ignores anything else', () => {
    expect(parseHash('#more/nothing')).toEqual({ settings: true, morePage: null });
    for (const p of ['constructor', 'toString', '__proto__', 'hasOwnProperty'])
      expect(parseHash(`#more/${p}`), p).toEqual({ settings: true, morePage: null });
    for (const h of ['', '#', '#nothing', '#__proto__', '#more/../gym'])
      expect(parseHash(h), h).not.toMatchObject({ tab: 'gym' });
    expect(parseHash('#nothing')).toBeNull();
  });
  it('writes the address back in its current form', () => {
    expect(hashOf({ tab: 'food', settings: false, morePage: null })).toBe('#diet');
    expect(hashOf({ tab: 'food', settings: true, morePage: null })).toBe('#more');
    expect(hashOf({ tab: 'food', settings: true, morePage: 'habits' })).toBe('#more/habits');
    for (const h of ['#today', '#exercise', '#workout', '#more', '#more/habits', '#diet/recipes', '#more/appearance']) {
      const r = parseHash(h);
      expect(hashOf({ tab: 'today', settings: false, morePage: null, ...r }), h).toBe(h);
    }
  });
  it('names where Back goes', () => {
    expect(hashTitle('#diet')).toBe('Nutrition');
    expect(hashTitle('#exercise')).toBe('Exercise');
    expect(hashTitle('#more')).toBe('Settings');
    expect(hashTitle('#more/nutrition')).toBe('Nutrition');
    expect(hashTitle('#more/habits')).toBe('Habits');
  });
  it('opens Appearance as a Settings page', () => {
    expect(PAGES.appearance).toBe('Appearance');
    expect(parseHash('#more/appearance')).toEqual({ settings: true, morePage: 'appearance' });
  });
});

describe('Phase F: features live in their tabs', () => {
  it('opens Your programme from Exercise, and Recipes from Nutrition', () => {
    expect(parseHash('#exercise/programme')).toEqual({ tab: 'gym', settings: true, morePage: 'programme' });
    expect(parseHash('#diet/recipes')).toEqual({ tab: 'food', settings: true, morePage: 'recipes' });
    expect(hashOf({ tab: 'gym', settings: true, morePage: 'programme' })).toBe('#exercise/programme');
    expect(hashOf({ tab: 'today', settings: true, morePage: 'recipes' })).toBe('#diet/recipes');
  });
  it('opens a page that lives in a tab from a Settings address too, on its tab, written as the tab’s', () => {
    expect(parseHash('#more/programme')).toEqual({ tab: 'gym', settings: true, morePage: 'programme' });
    for (const k of ['programme', 'habits']) expect(pageName(k), k).not.toBeNull();
    for (const k of ['mealplan', 'shopping', 'look', 'findpeople', 'diettype']) expect(pageName(k), k).toBeNull();
    expect(hashOf({ tab: 'today', settings: false, morePage: null, ...parseHash('#more/programme') })).toBe(
      '#exercise/programme',
    );
  });
  it('names Back after the tab for a page that lives in one', () => {
    expect(hashTitle('#exercise/programme')).toBe('Your programme');
    expect(hashTitle('#diet/recipes')).toBe('Recipes');
  });
  it('ignores tab addresses that name no page', () => {
    for (const h of [
      '#exercise/nothing',
      '#diet/constructor',
      '#diet/__proto__',
      '#today/programme',
      '#exercise/ideas',
    ])
      expect(parseHash(h), h).toBeNull();
  });
});

describe('going to a tab', () => {
  it('puts the tab in the address under its new name: #exercise for Train, #diet for Eat (Phase L1)', () => {
    const calls: string[] = [];
    const loc = { hash: '#today' };
    vi.stubGlobal('location', loc);
    vi.stubGlobal('history', {
      state: null,
      replaceState: (_s: unknown, _t: string, h: string) => {
        calls.push(h);
        loc.hash = h;
      },
    });
    try {
      go('gym');
      expect(calls.at(-1)).toBe('#exercise');
      go('food');
      expect(calls.at(-1)).toBe('#diet');
      go('today');
      expect(calls.at(-1)).toBe('#today');
      expect(ui.tab).toBe('today');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
