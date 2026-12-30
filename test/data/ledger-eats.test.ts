// A dated setting that frozen days read (29 Dec audit, beside the period switch): the eating times, which set a day's
// meal rows and their names ("Afternoon snack" beside another snack). Once a day is frozen into the history's ledger it
// reads them from the ledger, so compaction dropping the change never redraws a day gone by. Made-up data only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { daySlotsOf, isFrozen, ledgerJudge } from '../../src/app/lib/dated.ts';
import { allDocs, cfg } from '../../src/app/lib/docs.ts';
import { daySlots, eatsOn, setEats, slotNameOn } from '../../src/app/lib/eats.ts';
import { cleanHistory, compactHistory, type DatedCfg, historyOf } from '../../src/app/lib/history.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { slotsFor } from '../../src/shared/model/defaults.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import { MON, useDocs } from '../fixtures.ts';

/** Ten weeks in; the change made in the seventh week. */
const TODAY = addD(MON, 70);
const CHANGED = addD(MON, 45);
const DAYS = Array.from({ length: 71 }, (_, i) => addD(MON, i));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});
const at = (d: string): void => void vi.setSystemTime(new Date(`${d}T10:00:00`));
/** Compacts everything that can go, as the app does (changes/dated.ts compactIfDue). */
function compactAll(): void {
  at(TODAY);
  allDocs().cfg = { t: 1, data: compactHistory(cfg(), ledgerJudge(TODAY), { from: MON, today: TODAY, target: 0 }) };
  expect(historyOf(cfg())?.changes ?? []).toEqual([]);
  expect(isFrozen(addD(CHANGED, -1))).toBe(true);
}
function saveAndLoad(): void {
  const saved = JSON.parse(JSON.stringify(cfg())) as DatedCfg;
  allDocs().cfg = { t: 1, data: { ...cleanCfg(saved), history: cleanHistory(saved.history) } as Cfg };
}
/** `f` for every day, as it reads now, after compaction, and after a save and load: always the same. */
function keptThrough(f: (d: string) => unknown): void {
  const read = (): Record<string, unknown> => {
    at(TODAY);
    return Object.fromEntries(DAYS.map((d) => [d, f(d)]));
  };
  const before = read();
  compactAll();
  expect(read()).toEqual(before);
  saveAndLoad();
  expect(read()).toEqual(before);
}

describe('frozen days keep the eating times they had (29 Dec audit)', () => {
  const snacks: Record<string, Day> = {};
  for (const i of [3, 10, 20, 40, 60])
    snacks[addD(MON, i)] = { meals: { snack: { id: 'own', n: 'Fruit', kcal: 90, p: 1, done: true, own: true } } };
  for (const [from, to] of [
    [5, 4],
    [4, 6],
    [6, 3],
  ] as const)
    it(`${from} a day, then ${to}: each day's meal rows and the snack's name stay as they were`, () => {
      useDocs(snacks, (c) => {
        c.settings.track = { ...c.settings.track, food: 'meals' };
        if (from !== 4) c.settings.eats = from;
      });
      at(CHANGED);
      setEats(to);
      at(TODAY);
      expect(daySlots(MON).length).toBe(from);
      expect(daySlots(TODAY).length).toBe(to);
      keptThrough((d) => [daySlots(d), slotNameOn('snack', d)]);
    });
  it('a frozen day with 5 a day keeps “Afternoon snack” after a change to 4 is compacted away', () => {
    useDocs(snacks, (c) => {
      c.settings.track = { ...c.settings.track, food: 'meals' };
      c.settings.eats = 5;
    });
    at(CHANGED);
    setEats(4);
    compactAll();
    expect(slotNameOn('snack', addD(MON, 3))).toBe('Afternoon snack');
    expect(slotNameOn('snack', addD(MON, 60))).toBe('Snack');
  });
  it('a frozen day’s eatsOn says the same as its meal rows (review, 30 Dec)', () => {
    useDocs(snacks, (c) => {
      c.settings.track = { ...c.settings.track, food: 'meals' };
      c.settings.eats = 6;
    });
    at(CHANGED);
    setEats(3);
    compactAll();
    const plain = DAYS.filter((d) => !snacks[d]);
    expect(plain.map((d) => slotsFor(eatsOn(d)))).toEqual(plain.map((d) => daySlotsOf(d)));
    expect(eatsOn(MON)).toBe(6);
  });
});
