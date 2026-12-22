// Phase B: where each address goes. The hash names the tab, Settings, or a Settings page, and old addresses still work.
import { describe, expect, it, vi } from 'vitest';
import { DAY_PAGES, go, hashOf, hashTitle, PAGES, pageName, parseHash, TAB_PAGES, ui } from '../../src/app/lib/ui.ts';

describe('addresses', () => {
  it('opens each tab from its own hash, with the old ids kept for saved links', () => {
    // Phase L1: Progress is no longer a tab (its address opens You: test/screens/layout.test.ts).
    for (const t of ['today', 'study', 'gym', 'food'] as const)
      expect(parseHash(`#${t}`)).toEqual({ tab: t, settings: false, morePage: null, workout: false });
  });
  it('opens workout mode from its own hash, over Train, so a reload mid-workout comes back to it', () => {
    expect(parseHash('#workout')).toEqual({ tab: 'gym', settings: false, morePage: null, workout: true });
    expect(hashOf({ tab: 'gym', settings: false, morePage: null, workout: true })).toBe('#workout');
    // Settings opened over the workout names Settings; closing the workout names the tab.
    expect(hashOf({ tab: 'gym', settings: true, morePage: null, workout: true })).toBe('#more');
    expect(hashOf({ tab: 'gym', settings: false, morePage: null, workout: false })).toBe('#exercise');
    expect(hashTitle('#workout')).toBe('Workout');
  });
  it('still opens the old Home and body links', () => {
    expect(parseHash('#home')).toMatchObject({ tab: 'today', settings: false });
    // Log body is no longer a segment (F review r1a #3): the old link opens the Body log page, on You since L1.
    expect(parseHash('#body')).toMatchObject({ settings: true, morePage: 'body' });
  });
  it('opens Settings and each of its pages, and the old page names', () => {
    expect(parseHash('#more')).toEqual({ settings: true, morePage: null });
    // Social's pages open over Today at their own addresses (#friends, #friends/find); a profile needs its handle,
    // and a post its id (#friends/post/<id>, stage 3).
    const friends = ['friends', 'findpeople', 'notifications', 'friend', 'friendpost'];
    for (const p of Object.keys(PAGES))
      if (!(p in TAB_PAGES) && !(p in DAY_PAGES) && !friends.includes(p))
        expect(parseHash(`#more/${p}`)).toEqual({ settings: true, morePage: p });
    expect(parseHash('#more/friends')).toMatchObject({ tab: 'feed', settings: true, morePage: 'friends' });
    // Find people went (14 Dec): its old address opens Friends, where its search is.
    expect(parseHash('#more/findpeople')).toMatchObject({ tab: 'feed', settings: true, morePage: 'friends' });
    expect(parseHash('#more/notifications')).toMatchObject({ tab: 'feed', settings: true, morePage: 'notifications' });
    expect(parseHash('#more/friend')).toEqual({ settings: true, morePage: null });
    expect(parseHash('#more/friendpost')).toEqual({ settings: true, morePage: null });
    // A day page needs its day, which only its own address has (#exercise/day/2026-12-07, L1 r1): without one, its
    // tab today (combined review, 14 Dec), never Settings.
    for (const p of Object.keys(DAY_PAGES))
      expect(parseHash(`#more/${p}`)).toMatchObject({ tab: DAY_PAGES[p], settings: false, morePage: null });
    // (You and its pages have their own addresses, #you and #you/week, which #more/you and the like still reach.)
    expect(parseHash('#more/look')).toEqual({ settings: true, morePage: 'habits' });
    expect(pageName('look')).toBe('habits');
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
    for (const h of [
      '#today',
      '#exercise',
      '#workout',
      '#more',
      '#more/habits',
      '#diet/shopping',
      '#more/appearance',
    ]) {
      const r = parseHash(h);
      expect(hashOf({ tab: 'today', settings: false, morePage: null, ...r }), h).toBe(h);
    }
  });
  it('names where Back goes', () => {
    expect(hashTitle('#food')).toBe('Nutrition');
    expect(hashTitle('#gym')).toBe('Exercise');
    expect(hashTitle('#more')).toBe('Settings');
    // Meals is one page with Nutrition's settings (food rework, 22 Dec).
    expect(hashTitle('#more/meals')).toBe('Nutrition');
    expect(hashTitle('#more/look')).toBe('Habits');
  });
  it('opens Appearance as a Settings page', () => {
    expect(PAGES.appearance).toBe('Appearance');
    expect(parseHash('#more/appearance')).toEqual({ settings: true, morePage: 'appearance' });
  });
});

describe('Phase F: features live in their tabs, and the old addresses still open them', () => {
  it('opens Pick a programme from Train, and meal ideas and the shopping list from Eat', () => {
    expect(parseHash('#gym/programme')).toEqual({ tab: 'gym', settings: true, morePage: 'programme' });
    expect(parseHash('#food/ideas')).toEqual({ tab: 'food', settings: true, morePage: 'mealplan' });
    expect(parseHash('#food/shopping')).toEqual({ tab: 'food', settings: true, morePage: 'shopping' });
    expect(hashOf({ tab: 'gym', settings: true, morePage: 'programme' })).toBe('#exercise/programme');
    expect(hashOf({ tab: 'today', settings: true, morePage: 'mealplan' })).toBe('#diet/ideas');
    expect(hashOf({ tab: 'food', settings: true, morePage: 'shopping' })).toBe('#diet/shopping');
  });
  it('still opens the old Settings addresses and the old page keys, on the tab the page lives in', () => {
    expect(parseHash('#more/programme')).toEqual({ tab: 'gym', settings: true, morePage: 'programme' });
    expect(parseHash('#more/mealplan')).toEqual({ tab: 'food', settings: true, morePage: 'mealplan' });
    expect(parseHash('#more/shopping')).toEqual({ tab: 'food', settings: true, morePage: 'shopping' });
    expect(parseHash('#more/look')).toEqual({ settings: true, morePage: 'habits' });
    for (const k of ['programme', 'mealplan', 'shopping', 'look', 'habits']) expect(pageName(k), k).not.toBeNull();
    // Rewritten to the new address.
    for (const [old, now] of [
      ['#more/programme', '#exercise/programme'],
      ['#more/mealplan', '#diet/ideas'],
      ['#more/shopping', '#diet/shopping'],
    ] as const)
      expect(hashOf({ tab: 'today', settings: false, morePage: null, ...parseHash(old) }), old).toBe(now);
  });
  it('names Back after the tab for a page that lives in one', () => {
    expect(hashTitle('#gym/programme')).toBe('Your programme');
    expect(hashTitle('#food/shopping')).toBe('Shopping list');
    expect(hashTitle('#food/ideas')).toBe('Meal ideas');
  });
  it('ignores tab addresses that name no page', () => {
    for (const h of ['#gym/nothing', '#food/constructor', '#food/__proto__', '#today/programme', '#gym/ideas'])
      expect(parseHash(h), h).toBeNull();
  });
  it('opens the old Progress views and the old body link on You (Phase L1)', () => {
    expect(parseHash('#progress/week')).toEqual({ settings: true, morePage: 'week' });
    expect(parseHash('#progress/trends')).toEqual({ settings: true, morePage: 'trends' });
    expect(parseHash('#progress/body')).toEqual({ settings: true, morePage: 'body' });
    expect(hashOf({ tab: 'today', settings: true, morePage: 'body' })).toBe('#you/body');
    expect(hashTitle('#progress/body')).toBe('Body log');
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
