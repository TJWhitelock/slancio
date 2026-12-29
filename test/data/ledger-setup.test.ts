// A dated setting that frozen days read (29 Dec audit, beside the period switch): the set-up, which hides the rows of an
// area still to set up that day (a workout settled, a meal logged). Once a day is frozen into the history's ledger it
// reads it from the ledger, so compaction dropping the change never redraws a day gone by. Made-up data only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dated } from '../../src/app/lib/changes/dated.ts';
import { isFrozen, ledgerJudge, waitingOn } from '../../src/app/lib/dated.ts';
import { allDocs, cfg, save } from '../../src/app/lib/docs.ts';
import { cleanHistory, compactHistory, type DatedCfg, historyOf } from '../../src/app/lib/history.ts';
import { addD } from '../../src/shared/model/dates.ts';
import type { Cfg, Day, SetupArea } from '../../src/shared/model/types.ts';
import { cleanCfg, cleanSetup } from '../../src/shared/model/validate.ts';
import { MON, useDocs } from '../fixtures.ts';

/** Ten weeks in; the change made in the seventh week (the set-up is dated from 16 Dec, MON + 30). */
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

describe('frozen days keep which areas were still to set up (29 Dec audit)', () => {
  const AREAS: SetupArea[] = ['exercise', 'study', 'diet', 'planner'];
  const setUp = (todo: SetupArea[]): void => {
    dated(() => {
      cfg().settings.setup = { ...cleanSetup(cfg().settings.setup), todo };
    });
    save('cfg');
  };
  /** Every area on, a workout settled and a meal logged on some days (rows a waiting area hides). */
  const days: Record<string, Day> = {};
  for (const i of [32, 36, 41, 50, 62])
    days[addD(MON, i)] = {
      gym: { choice: 'none' },
      meals: { lunch: { id: 'own', n: 'Soup', kcal: 300, p: 12, done: true, own: true } },
    };
  const plan = (todo: SetupArea[]) => (c: Cfg) => {
    c.settings.track = { ...c.settings.track, train: true, study: true, food: 'meals' };
    c.settings.setup = { ...cleanSetup(c.settings.setup), todo, planner: true };
  };
  it('still to set up, then set up: each day keeps its rows hidden or shown, compacted, saved and loaded', () => {
    useDocs(days, plan(['exercise', 'study', 'diet', 'planner']));
    at(CHANGED);
    setUp([]);
    at(TODAY);
    expect(waitingOn('exercise', addD(MON, 32))).toBe(true);
    expect(waitingOn('exercise', addD(MON, 50))).toBe(false);
    keptThrough((d) => AREAS.map((a) => waitingOn(a, d)));
  });
  it('set up, then switched on again to set up: the days before stay as they were', () => {
    useDocs(days, plan([]));
    at(CHANGED);
    setUp(['exercise', 'diet']);
    at(TODAY);
    expect(waitingOn('diet', addD(MON, 32))).toBe(false);
    expect(waitingOn('diet', addD(MON, 50))).toBe(true);
    keptThrough((d) => AREAS.map((a) => waitingOn(a, d)));
  });
});
