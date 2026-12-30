// The ledger's new numbers at their edges (review, 30 Dec): the period switch, the eating times and the areas still to
// set up, frozen in the targets runs. A change made on a Monday, a change kept on the ledger's `until` Monday, and a
// second compaction after the plan's start moved earlier (history.ts joinAt): every day in the span reads the same
// after compaction, and again after a save and load. Made-up data only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dated } from '../../src/app/lib/changes/dated.ts';
import { toggleShow } from '../../src/app/lib/changes/plan.ts';
import { daySlotsOf, ledgerJudge, waitingOn } from '../../src/app/lib/dated.ts';
import { allDocs, cfg, save } from '../../src/app/lib/docs.ts';
import { eatsOn, setEats, slotNameOn } from '../../src/app/lib/eats.ts';
import { cleanHistory, compactHistory, type DatedCfg, historyOf, ledgerOf } from '../../src/app/lib/history.ts';
import { periodOn } from '../../src/app/lib/period.ts';
import { addD, dow } from '../../src/shared/model/dates.ts';
import type { EatingTimes } from '../../src/shared/recipes/rules.ts';
import type { Cfg, Day, SetupArea } from '../../src/shared/model/types.ts';
import { cleanCfg, cleanSetup } from '../../src/shared/model/validate.ts';
import { MON, useDocs } from '../fixtures.ts';

const D = (n: number): string => addD(MON, n);
const AREAS: SetupArea[] = ['exercise', 'study', 'diet', 'planner'];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});
const at = (d: string): void => void vi.setSystemTime(new Date(`${d}T10:00:00`));

/** A snack and a period day every few days, from two weeks before the plan's start. */
function days(): Record<string, Day> {
  const out: Record<string, Day> = {};
  for (let i = -14; i <= 70; i += 3)
    out[D(i)] = {
      period: true,
      meals: { snack: { id: 'own', n: 'Fruit', kcal: 90, p: 1, done: true, own: true } },
      gym: { choice: 'none' },
    };
  return out;
}
const plan = (c: Cfg): void => {
  c.settings.track = { ...c.settings.track, train: true, study: true, food: 'meals' };
  c.settings.show = { ...c.settings.show, period: false };
  c.settings.eats = 5;
  c.settings.setup = { ...cleanSetup(c.settings.setup), todo: ['exercise', 'diet'], planner: true };
};
/** One change of all three, made on day `d`. */
function change(d: string, eats: EatingTimes, todo: SetupArea[]): void {
  at(d);
  toggleShow('period');
  setEats(eats);
  dated(() => {
    cfg().settings.setup = { ...cleanSetup(cfg().settings.setup), todo };
  });
  save('cfg');
}
/** What each day from `a` to `b` reads of the three. */
function read(a: string, b: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (let d = a; d <= b; d = addD(d, 1))
    out[d] = [periodOn(d), eatsOn(d), daySlotsOf(d), slotNameOn('snack', d), AREAS.map((x) => waitingOn(x, d))];
  return out;
}
function compact(from: string, today: string): void {
  at(today);
  allDocs().cfg = { t: 1, data: compactHistory(cfg(), ledgerJudge(today), { from, today, target: 0 }) };
}
function saveAndLoad(): void {
  const saved = JSON.parse(JSON.stringify(cfg())) as DatedCfg;
  allDocs().cfg = { t: 1, data: { ...cleanCfg(saved), history: cleanHistory(saved.history) } as Cfg };
}
/** Compacted, then saved and loaded: every day from `a` to `b` reads as before. */
function kept(a: string, b: string, from: string, today: string): void {
  at(today);
  const before = read(a, b);
  compact(from, today);
  at(today);
  expect(read(a, b)).toEqual(before);
  saveAndLoad();
  expect(read(a, b)).toEqual(before);
}

describe('the ledger’s new numbers at their edges (review, 30 Dec)', () => {
  it('a change made on a Monday: the Monday and the Sunday before it each keep their own', () => {
    useDocs(days(), plan);
    const monday = D(42);
    expect(dow(monday)).toBe(1);
    change(monday, 4, []);
    kept(MON, D(70), MON, D(70));
    expect(historyOf(cfg())?.changes ?? []).toEqual([]);
    expect(ledgerOf(cfg())?.until).toBe(D(49));
    const t = ledgerOf(cfg())?.targets ?? {};
    expect(t[monday]?.slice(8)).toEqual([1, 4, 0]);
    expect(t[MON]?.slice(8)).toEqual([0, 5, 0]);
    // The set-up is dated from 16 Dec: the days before it never waited; from then to the change they did.
    expect(t[D(30)]?.slice(8)).toEqual([0, 5, 1 | 4]);
  });

  it('a change kept on the ledger’s until Monday: frozen up to it, the change itself still in the history', () => {
    useDocs(days(), plan);
    change(D(42), 4, []);
    change(D(49), 6, ['study']);
    // Today's limit is the Monday D(49): the change on it stays, the one before goes.
    kept(MON, D(55), MON, D(55));
    expect(ledgerOf(cfg())?.until).toBe(D(49));
    expect((historyOf(cfg())?.changes ?? []).map((c) => c.on)).toEqual([D(49)]);
    at(D(55));
    expect([periodOn(D(48)), eatsOn(D(48)), waitingOn('study', D(48))]).toEqual([true, 4, false]);
    expect([periodOn(D(49)), eatsOn(D(49)), waitingOn('study', D(49))]).toEqual([false, 6, true]);
  });

  it('a second compaction after the start moved earlier: the days before the ledger join it, nothing moves', () => {
    useDocs(days(), plan);
    change(D(3), 4, ['exercise', 'diet']);
    compact(MON, D(20));
    expect(ledgerOf(cfg())?.until).toBe(D(7));
    change(D(40), 6, []);
    // The plan's start moved two weeks earlier (it isn't dated): those days are judged by the change still kept.
    at(D(41));
    cfg().settings.start = D(-14);
    save('cfg');
    kept(D(-14), D(70), D(-14), D(70));
    expect(ledgerOf(cfg())?.from).toBe(D(-14));
    expect(historyOf(cfg())?.changes ?? []).toEqual([]);
  });
});
