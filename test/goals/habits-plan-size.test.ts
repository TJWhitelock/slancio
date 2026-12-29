// One plan at the habits' ceiling inside the 256 KB a saved document may be (review of the no-habit-limit change, 28
// Dec, S1): the most habits, each with the longest name and a full note, added one a day, then one renamed with a new
// note each month for a year. This one case only: more renames grow the history past the limit whatever the ceiling
// (ledger.names, tracked separately as review item #8). Made-up people only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cfg } from '../../src/app/lib/docs.ts';
import { addHabit, editHabit } from '../../src/app/lib/changes/plan.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { MAX_DOC_BYTES, MAX_HABITS } from '../../src/shared/limits.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import { MON, useDocs } from '../fixtures.ts';

const at = (d: string): void => {
  vi.setSystemTime(new Date(`${d}T10:00:00`));
};
/** What sync sends for the plan (sync.ts: the payload is refused past MAX_DOC_BYTES). */
const sent = (): number => JSON.stringify({ data: cfg(), base: 1 }).length;
const name = (i: number, d: string): string => `${i} ${d} `.padEnd(60, 'n');
const note = (d: string): string => `${d} `.padEnd(160, 's');

describe('the plan with the most habits', () => {
  afterEach(() => vi.useRealTimers());
  it('stays well under the 256 KB a saved plan may be, history and all', () => {
    expect(MAX_HABITS).toBe(50);
    vi.useFakeTimers();
    at(MON);
    useDocs();
    cfg().habits = [];
    let most = 0,
      d = MON;
    // One added a day, each with the longest name and a full note.
    for (let i = 0; i < MAX_HABITS; i++) {
      d = addD(MON, i);
      at(d);
      expect(addHabit({ label: name(i, d), sub: note(d), t: 'count', goal: 10_000 })).toEqual({ ok: true });
      most = Math.max(most, sent());
    }
    // Then one renamed, with a new note, each month for a year.
    for (let i = 0; i < 12; i++) {
      d = addD(d, 30);
      at(d);
      const h = cfg().habits[i % MAX_HABITS];
      if (!h) throw new Error('no habit');
      expect(editHabit(h.k, { label: name(i, d), sub: note(d), t: 'count', goal: 10_000 })).toEqual({ ok: true });
      most = Math.max(most, sent());
    }
    expect(cfg().habits).toHaveLength(MAX_HABITS);
    // Every habit survives the plan's own cleaner, as on a load or a sync.
    expect(cleanCfg(cfg()).habits).toHaveLength(MAX_HABITS);
    // About 235 KB at the most here, while the 50th is added.
    expect(most).toBeLessThan(MAX_DOC_BYTES);
  });
});
