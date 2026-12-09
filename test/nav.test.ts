// Phase B: where each address goes. The hash names the tab, Settings, or a Settings page, and old addresses still work.
import { describe, expect, it, vi } from 'vitest';
import { go, hashOf, hashTitle, PAGES, pageName, parseHash, TAB_PAGES, ui } from '../src/app/lib/ui.ts';

describe('addresses', () => {
  it('opens each tab from its own hash, with the old ids kept for saved links', () => {
    for (const t of ['today', 'study', 'gym', 'food', 'progress'] as const)
      expect(parseHash(`#${t}`)).toEqual({ tab: t, settings: false, morePage: null, workout: false });
  });
  it('opens workout mode from its own hash, over Train, so a reload mid-workout comes back to it', () => {
    expect(parseHash('#workout')).toEqual({ tab: 'gym', settings: false, morePage: null, workout: true });
    expect(hashOf({ tab: 'gym', settings: false, morePage: null, workout: true })).toBe('#workout');
    // Settings opened over the workout names Settings; closing the workout names the tab.
    expect(hashOf({ tab: 'gym', settings: true, morePage: null, workout: true })).toBe('#more');
    expect(hashOf({ tab: 'gym', settings: false, morePage: null, workout: false })).toBe('#gym');
    expect(hashTitle('#workout')).toBe('Workout');
  });
  it('still opens the old Home and body links', () => {
    expect(parseHash('#home')).toMatchObject({ tab: 'today', settings: false });
    // Log body is no longer a segment (F review r1a #3): the old link opens the Body log page on Progress.
    expect(parseHash('#body')).toMatchObject({ tab: 'progress', settings: true, morePage: 'body' });
  });
  it('opens Settings and each of its pages, and the old page names', () => {
    expect(parseHash('#more')).toEqual({ settings: true, morePage: null });
    for (const p of Object.keys(PAGES))
      if (!(p in TAB_PAGES)) expect(parseHash(`#more/${p}`)).toEqual({ settings: true, morePage: p });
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
    expect(hashOf({ tab: 'food', settings: false, morePage: null })).toBe('#food');
    expect(hashOf({ tab: 'food', settings: true, morePage: null })).toBe('#more');
    expect(hashOf({ tab: 'food', settings: true, morePage: 'habits' })).toBe('#more/habits');
    for (const h of ['#today', '#gym', '#workout', '#more', '#more/habits', '#food/shopping', '#more/appearance']) {
      const r = parseHash(h);
      expect(hashOf({ tab: 'today', settings: false, morePage: null, ...r }), h).toBe(h);
    }
  });
  it('names where Back goes', () => {
    expect(hashTitle('#food')).toBe('Eat');
    expect(hashTitle('#gym')).toBe('Train');
    expect(hashTitle('#more')).toBe('Settings');
    expect(hashTitle('#more/meals')).toBe('Meals');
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
    expect(hashOf({ tab: 'gym', settings: true, morePage: 'programme' })).toBe('#gym/programme');
    expect(hashOf({ tab: 'today', settings: true, morePage: 'mealplan' })).toBe('#food/ideas');
    expect(hashOf({ tab: 'food', settings: true, morePage: 'shopping' })).toBe('#food/shopping');
  });
  it('still opens the old Settings addresses and the old page keys, on the tab the page lives in', () => {
    expect(parseHash('#more/programme')).toEqual({ tab: 'gym', settings: true, morePage: 'programme' });
    expect(parseHash('#more/mealplan')).toEqual({ tab: 'food', settings: true, morePage: 'mealplan' });
    expect(parseHash('#more/shopping')).toEqual({ tab: 'food', settings: true, morePage: 'shopping' });
    expect(parseHash('#more/look')).toEqual({ settings: true, morePage: 'habits' });
    for (const k of ['programme', 'mealplan', 'shopping', 'look', 'habits']) expect(pageName(k), k).not.toBeNull();
    // Rewritten to the new address.
    for (const [old, now] of [
      ['#more/programme', '#gym/programme'],
      ['#more/mealplan', '#food/ideas'],
      ['#more/shopping', '#food/shopping'],
    ] as const)
      expect(hashOf({ tab: 'today', settings: false, morePage: null, ...parseHash(old) }), old).toBe(now);
  });
  it('names Back after the tab for a page that lives in one', () => {
    expect(hashTitle('#gym/programme')).toBe('Pick a programme');
    expect(hashTitle('#food/shopping')).toBe('Shopping list');
    expect(hashTitle('#food/ideas')).toBe('Meal ideas');
  });
  it('ignores tab addresses that name no page', () => {
    for (const h of ['#gym/nothing', '#food/constructor', '#food/__proto__', '#today/programme', '#gym/ideas'])
      expect(parseHash(h), h).toBeNull();
  });
  it('opens the week view on Progress, and keeps the old body link', () => {
    expect(parseHash('#progress/week')).toEqual({
      tab: 'progress',
      progressView: 'week',
      settings: false,
      morePage: null,
      workout: false,
    });
    expect(parseHash('#progress/trends')).toEqual({
      tab: 'progress',
      progressView: 'stats',
      settings: false,
      morePage: null,
      workout: false,
    });
    expect(parseHash('#progress/body')).toEqual({ tab: 'progress', settings: true, morePage: 'body' });
    expect(hashOf({ tab: 'progress', settings: true, morePage: 'body' })).toBe('#progress/body');
    expect(hashTitle('#progress/body')).toBe('Body log');
    // The Progress tab's own hash names its view, however it is reached (F review r2 #1).
    expect(hashOf({ tab: 'progress', settings: false, morePage: null, progressView: 'stats' })).toBe(
      '#progress/trends',
    );
    expect(hashOf({ tab: 'progress', settings: false, morePage: null, progressView: 'week' })).toBe('#progress/week');
    expect(hashOf({ tab: 'food', settings: false, morePage: null, progressView: 'stats' })).toBe('#food');
  });
});

describe('going to Progress', () => {
  it('puts the view on show in the address: #progress/trends for Trends (G review r1b #7)', () => {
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
      ui.progressView = 'stats';
      go('progress');
      expect(calls.at(-1)).toBe('#progress/trends');
      ui.progressView = 'week';
      go('today');
      go('progress');
      expect(calls.at(-1)).toBe('#progress/week');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
