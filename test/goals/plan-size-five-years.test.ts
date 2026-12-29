// The size guarantee (Tom's decision, 29 Dec, review items 8 and 8b): five years of heavy use keeps the plan inside the
// 256 KB a saved document may be, history and all, with the app's own compaction. Heavy use: 20 habits with 20-character
// names, one renamed every week, a cardio plan of 7 sessions a week with every session logged, and every day logged
// (each habit ticked and a weigh-in). The renames take the history past its budget in the third year, so compaction
// runs for the rest. Made-up names only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cfg, putDay } from '../../src/app/lib/docs.ts';
import { editHabit } from '../../src/app/lib/changes/plan.ts';
import { habitLabel } from '../../src/app/lib/dated.ts';
import { cardioPlannedOn } from '../../src/app/lib/exercise.ts';
import { addD, dow } from '../../src/shared/model/dates.ts';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import { saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { defaultGoals } from '../../src/shared/model/goals.ts';
import { ledgerOf } from '../../src/shared/model/history.ts';
import { MAX_DOC_BYTES } from '../../src/shared/limits.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import { MON, useDocs } from '../fixtures.ts';

const at = (d: string): void => {
  vi.setSystemTime(new Date(`${d}T10:00:00`));
};
/** What sync sends for the plan (sync.ts: the payload is refused past MAX_DOC_BYTES). */
const sent = (): number => JSON.stringify({ data: cfg(), base: 1 }).length;
const HABITS = 20;
const name = (d: string, i: number): string => `Habit ${d} ${i}`.padEnd(20, 'n');
/** A habit's key, as long as the app's (`h-` and a 8-character id). */
const key = (i: number): string => `h-x${String(i).padStart(7, '0')}`;

describe('five years of heavy use', () => {
  afterEach(() => vi.useRealTimers());
  it('stays under the 256 KB a saved plan may be, every day of it', { timeout: 300_000 }, () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at(MON);
    useDocs({}, (c) => {
      c.habits = Array.from({ length: HABITS }, (_, i) => ({ k: key(i), label: name(MON, i) }));
      c.goals = defaultGoals();
      const r = saveCardio(c, { ...defaultCardio(MON), perWeek: 7 }, MON);
      if (!r.ok) throw new Error(r.problem);
      c.exercise = r.cfg.exercise;
    });
    const days = 5 * 365 + 1;
    let most = 0,
      logged = 0;
    for (let i = 0; i < days; i++) {
      const d = addD(MON, i);
      at(d);
      // A habit renamed every Monday.
      if (i > 0 && dow(d) === 1)
        expect(editHabit(key((i / 7) % HABITS), { label: name(d, (i / 7) % HABITS), t: 'tick', goal: null })).toEqual({
          ok: true,
        });
      const cardio = cardioPlannedOn(d).map((s) => ({
        id: s.id,
        act: s.act,
        ...(s.type ? { type: s.type } : {}),
        mins: s.mins ?? 30,
      }));
      logged += cardio.length;
      putDay(d, {
        hab: Object.fromEntries(cfg().habits.map((h) => [h.k, true])),
        w: 70 + (i % 10) / 10,
        ...(cardio.length ? { cardio } : {}),
      });
      most = Math.max(most, sent());
    }
    expect(logged).toBeGreaterThanOrEqual(7 * 260);
    expect(most).toBeLessThan(MAX_DOC_BYTES);
    // The ledger holds all but the last weeks, and a frozen day still reads its own habit names.
    const ledger = ledgerOf(cfg());
    expect((ledger?.until ?? '') > addD(MON, days - 120)).toBe(true);
    expect(habitLabel(addD(MON, 8), key(1))).toBe(name(addD(MON, 7), 1));
    // The plan's own cleaner keeps it all, as on a load or a sync.
    expect(JSON.stringify(cleanCfg(JSON.parse(JSON.stringify(cfg())))).length).toBe(JSON.stringify(cfg()).length);
  });
});
