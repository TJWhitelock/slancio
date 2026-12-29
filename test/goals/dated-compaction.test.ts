// A plan change made just as the plan's history is compacted is kept (review of the no-habit-limit change, 28 Dec, M1).
// Compaction used to put a new plan object in place after the change had taken the old one, so the change went into
// an object no longer saved and was silently lost. Made-up people only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cfg } from '../../src/app/lib/docs.ts';
import { addHabit, editHabit } from '../../src/app/lib/changes/plan.ts';
import { compactIfDue } from '../../src/app/lib/changes/dated.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { overBudget } from '../../src/shared/model/history.ts';
import { MON, useDocs } from '../fixtures.ts';

const at = (d: string): void => {
  vi.setSystemTime(new Date(`${d}T10:00:00`));
};

describe('a plan change across a history compaction', () => {
  afterEach(() => vi.useRealTimers());
  it('compaction keeps the plan object, so whatever holds it still holds the saved plan', () => {
    vi.useFakeTimers();
    at(MON);
    useDocs({}, (c) => {
      c.habits = Array.from({ length: 12 }, (_, i) => ({ k: `h${i}`, label: `Habit ${i}`, sub: 'x'.repeat(150) }));
    });
    let d = MON;
    // Renames, one a day, until the history is over its budget.
    for (let i = 0; !overBudget(cfg()); i++) {
      d = addD(MON, i);
      at(d);
      editHabit(`h${i % 12}`, { label: `Habit ${i % 12} on ${d}`, sub: 'y'.repeat(150), t: 'tick', goal: null });
    }
    at(addD(d, 1));
    const held = cfg();
    compactIfDue();
    expect(cfg()).toBe(held);
    expect(overBudget(cfg())).toBe(false);
  });
  it('a rename a day for 250 days, and an add a day for 38 (up to the ceiling): every one kept', () => {
    vi.useFakeTimers();
    at(MON);
    useDocs({}, (c) => {
      c.habits = Array.from({ length: 12 }, (_, i) => ({ k: `h${i}`, label: `Habit ${i}`, sub: '' }));
    });
    const lost: string[] = [];
    for (let i = 0; i < 250; i++) {
      const d = addD(MON, i),
        k = `h${i % 12}`,
        label = `Habit ${i % 12} on ${d}`;
      at(d);
      expect(editHabit(k, { label, sub: 'z'.repeat(150), t: 'tick', goal: null })).toEqual({ ok: true });
      if (cfg().habits.find((h) => h.k === k)?.label !== label) lost.push(`rename ${d}`);
      if (i >= 212) {
        const n = cfg().habits.length;
        expect(addHabit({ label: `New on ${d}`, sub: 'n'.repeat(150), t: 'tick', goal: null })).toEqual({ ok: true });
        if (cfg().habits.length !== n + 1) lost.push(`add ${d}`);
      }
    }
    expect(lost).toEqual([]);
    expect(cfg().habits).toHaveLength(50);
  });
});
