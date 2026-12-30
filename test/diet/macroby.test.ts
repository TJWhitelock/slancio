// Track macros (owner, 18 Dec): the day's total or meal by meal. The choice is dated: a switch applies from today, a
// day gone by keeps how it was logged (also once compacted), and a day with totals counts them.
import { describe, expect, it } from 'vitest';
import { setFood } from '../../src/app/lib/changes/plan.ts';
import { macroBy } from '../../src/app/lib/macroby.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { addD, today } from '../../src/shared/model/dates.ts';
import type { Day } from '../../src/shared/model/types.ts';
import { useDocs } from '../fixtures.ts';

describe('how a day of tracked macros is logged', () => {
  it('a switch applies from today; the past keeps its own; totals always count', () => {
    const t = today(),
      y = addD(t, -1);
    useDocs({ [y]: {}, [t]: {} }, (c) => {
      c.settings.track.food = 'mfp';
    });
    expect([macroBy(y), macroBy(t), macroBy(addD(t, 3))]).toEqual(['day', 'day', 'day']);
    setFood('meal');
    expect(cfg().settings.macroBy).toBe('meal');
    expect([macroBy(y), macroBy(t), macroBy(addD(t, 3))]).toEqual(['day', 'meal', 'meal']);
    setFood('day');
    expect(cfg().settings.macroBy).toBeUndefined();
    expect(macroBy(t)).toBe('day');
    useDocs({ [t]: { mfp: { kcal: 1800, p: 90, c: null, f: null, fi: null } } as Day }, (c) => {
      c.settings.track.food = 'mfp';
      c.settings.macroBy = 'meal';
    });
    expect(macroBy(t)).toBe('day');
  });
});
