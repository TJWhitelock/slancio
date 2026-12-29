// The recipe page while cooking (UX review, 23 Dec 2026): the one-line figures for your portion and the rest under
// Nutrition, durations in bold in the method, and the ticks and step kept on this phone for that recipe until the next
// day (never synced). Made-up text only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cookNow, durationParts, type Figure, headline, otherFigures, setCook } from '../../src/app/lib/recipepage.ts';
import { noteRecent, openedCodes, RECENT_MAX, recentFor } from '../../src/app/lib/recipes.ts';
import { BOOKKEEPING, COOK, RECENT } from '../../src/app/lib/storage.ts';

const F = (key: Figure['key'], value: string, label: string): Figure => ({ key, value, label });

describe('the figures for your portion', () => {
  const figs = [
    F('kcal', '702', 'kcal, about'),
    F('protein', '51 g', 'protein'),
    F('carbohydrate', '72 g', 'carbs, about'),
    F('fat', '23 g', 'fat'),
    F('fibre', '9.5 g', 'fibre, at least'),
    F('salt', '–', 'salt not known'),
  ];
  it('kcal and protein on one line, saying "about" and "at least" where the figure is one', () => {
    expect(headline(figs)).toBe('about 702 kcal · 51 g protein');
    expect(headline(figs.filter((f) => f.key !== 'kcal'))).toBe('51 g protein');
    expect(headline([F('kcal', '–', 'kcal not known'), F('protein', '30 g', 'protein, at least')])).toBe(
      'kcal not known · at least 30 g protein',
    );
  });
  it('the other figures in one line under Nutrition', () => {
    expect(otherFigures(figs)).toBe('carbs about 72 g · fat 23 g · fibre at least 9.5 g · salt not known');
  });
  it('a pre-training recipe: carbs on the one line too, as on its list row, and not again under Nutrition', () => {
    expect(headline(figs, true)).toBe('about 702 kcal · 51 g protein · about 72 g carbs');
    expect(otherFigures(figs, true)).toBe('fat 23 g · fibre at least 9.5 g · salt not known');
  });
});

describe('durations in the method', () => {
  const bold = (t: string): string[] =>
    durationParts(t)
      .filter((p) => p.b)
      .map((p) => p.t);
  it('picks out times, ranges included, and leaves the rest as it is', () => {
    expect(bold('Fry for 5 to 6 minutes, then rest for 1 minute.')).toEqual(['5 to 6 minutes', '1 minute']);
    expect(bold('Microwave for 90 seconds, stir, then 2–3 mins more.')).toEqual(['90 seconds', '2–3 mins']);
    expect(bold('Bake for 1 hour or 1.5 hours.')).toEqual(['1 hour', '1.5 hours']);
    expect(bold('Add 2 eggs and 150 g of rice.')).toEqual([]);
    const t = 'Heat the oil for 2 minutes until hot.';
    expect(
      durationParts(t)
        .map((p) => p.t)
        .join(''),
    ).toBe(t);
  });
});

describe('ticks and the step, kept on this phone until the next day', () => {
  beforeEach(() => {
    const m = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
    });
  });
  afterEach(() => vi.unstubAllGlobals());
  it('per recipe, for the day only, and never a document', () => {
    expect(BOOKKEEPING.has(COOK)).toBe(true);
    expect(cookNow('t-a', '2026-12-16')).toEqual({ ing: [], step: 0 });
    setCook('t-a', '2026-12-16', { ing: ['oil', 'rice'], step: 2 });
    setCook('t-b', '2026-12-16', { ing: ['beans'], step: 0 });
    expect(cookNow('t-a', '2026-12-16')).toEqual({ ing: ['oil', 'rice'], step: 2 });
    expect(cookNow('t-b', '2026-12-16')).toEqual({ ing: ['beans'], step: 0 });
    // The next day: gone.
    expect(cookNow('t-a', '2026-12-17')).toEqual({ ing: [], step: 0 });
    setCook('t-c', '2026-12-17', { ing: [], step: 1 });
    expect(cookNow('t-a', '2026-12-16')).toEqual({ ing: [], step: 0 });
  });
  it('anything it can’t read is nothing ticked', () => {
    localStorage.setItem(COOK, '{"day":"2026-12-16","by":{"t-a":{"ing":"x","step":-3}}}');
    expect(cookNow('t-a', '2026-12-16')).toEqual({ ing: [], step: 0 });
    localStorage.setItem(COOK, 'not json');
    expect(cookNow('t-a', '2026-12-16')).toEqual({ ing: [], step: 0 });
  });
});

describe('recent recipes, kept on this phone', () => {
  let store: Map<string, string>;
  beforeEach(() => {
    store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
  });
  afterEach(() => vi.unstubAllGlobals());
  it('Recent (28 Dec): the meal’s last 10 opened, newest first, each once; only codes and meals on the phone, never a document', () => {
    expect(BOOKKEEPING.has(RECENT)).toBe(true);
    expect(recentFor('dinner')).toEqual([]);
    for (const c of ['t-a', 't-b', 't-c', 't-a', 't-d']) noteRecent(c, c === 't-b' ? 'lunch' : 'dinner');
    expect(recentFor('dinner')).toEqual(['t-d', 't-a', 't-c']);
    expect(recentFor('lunch')).toEqual(['t-b']);
    expect(JSON.parse(store.get(RECENT) ?? '{}')).toEqual({
      list: [
        { c: 't-d', m: 'dinner' },
        { c: 't-a', m: 'dinner' },
        { c: 't-c', m: 'dinner' },
        { c: 't-b', m: 'lunch' },
      ],
    });
    for (let i = 0; i < 15; i++) noteRecent(`t-${i}`, 'dinner');
    expect(recentFor('dinner')).toHaveLength(RECENT_MAX);
    expect(recentFor('dinner')[0]).toBe('t-14');
  });
  it('keeps the last 50 opened, whatever the meal, for the list to put after the rest of their band', () => {
    for (let i = 0; i < 60; i++) noteRecent(`t-${i}`, i % 2 ? 'lunch' : 'dinner');
    const opened = openedCodes();
    expect(opened).toHaveLength(50);
    expect(opened[0]).toBe('t-59');
    expect(opened.at(-1)).toBe('t-10');
    noteRecent('t-30', 'dinner');
    expect(openedCodes().slice(0, 2)).toEqual(['t-30', 't-59']);
    expect(openedCodes()).toHaveLength(50);
  });
  it('anything it can’t read is left out', () => {
    store.set(
      RECENT,
      JSON.stringify({
        list: [
          { c: 't-a', m: 'dinner' },
          { c: 'bad code!', m: 'dinner' },
          3,
          't-b',
          { c: 't-c', m: 'supper' },
          { c: 't-a', m: 'lunch' },
        ],
      }),
    );
    expect(recentFor('dinner')).toEqual(['t-a']);
    expect(recentFor('lunch')).toEqual([]);
    noteRecent('bad code!', 'dinner');
    expect(openedCodes()).toEqual(['t-a']);
    store.set(RECENT, 'not json');
    expect(openedCodes()).toEqual([]);
  });
});
