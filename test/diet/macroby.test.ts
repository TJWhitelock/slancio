// Track macros (owner, 18 Dec): the day's total or meal by meal. A day gone by reads from its own record, so the past
// never changes with the switch; today follows this phone's choice; a day with totals counts them.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { macroBy, setMacroBy } from '../../src/app/lib/macroby.ts';
import { dayCounts } from '../../src/app/lib/plan.ts';
import { addD, today } from '../../src/shared/model/dates.ts';
import type { Day } from '../../src/shared/model/types.ts';
import { useDocs } from '../fixtures.ts';

describe('how a day of tracked macros is logged', () => {
  beforeEach(() => {
    const m = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
      clear: () => m.clear(),
      key: (i: number) => [...m.keys()][i] ?? null,
      get length() {
        return m.size;
      },
    });
  });
  afterEach(() => vi.unstubAllGlobals());
  it('past days by their own record, today by the choice, totals always count', () => {
    const t = today(),
      y = addD(t, -1),
      y2 = addD(t, -2);
    useDocs(
      {
        [y]: { meals: { lunch: { id: 'own', n: 'Soup', kcal: 300, p: 10, done: true, own: true } } } as Day,
        [y2]: {},
        [t]: {},
      },
      (c) => {
        c.settings.track.food = 'mfp';
      },
    );
    setMacroBy('day');
    expect([macroBy(y), macroBy(y2), macroBy(t)]).toEqual(['meal', 'day', 'day']);
    setMacroBy('meal');
    // The switch moves today only.
    expect([macroBy(y), macroBy(y2), macroBy(t)]).toEqual(['meal', 'day', 'meal']);
    // Counted meal by meal: the day's meals, not one row of totals.
    expect(dayCounts(t).meals.total).toBeGreaterThan(1);
    expect(dayCounts(y2).meals.total).toBeLessThanOrEqual(1);
    useDocs({ [t]: { mfp: { kcal: 1800, p: 90 } } as Day }, (c) => {
      c.settings.track.food = 'mfp';
    });
    expect(macroBy(t)).toBe('day');
    setMacroBy('day');
  });
});
