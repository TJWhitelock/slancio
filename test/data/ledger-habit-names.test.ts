// Habit names on frozen days (review item 8, Tom's decision 29 Dec: per-habit name lists). Once a day is frozen into
// the history's ledger it keeps the name each habit had that day. The ledger keeps each habit's names as its own list
// (`habitNames`: [first day, name], '' for not in that day's plan), so a rename costs one short entry instead of a
// copy of every habit's name, and the plan stays inside the 256 KB a saved document may be. Made-up names only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cfg } from '../../src/app/lib/docs.ts';
import { editHabit } from '../../src/app/lib/changes/plan.ts';
import { habitLabel } from '../../src/app/lib/dated.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import {
  cleanHistory,
  compactHistory,
  type DatedCfg,
  type History,
  type Judge,
  LEDGER_DAY,
  LEDGER_TARGETS,
  LEDGER_WEEK,
  ledgerHabitName,
  ledgerOf,
} from '../../src/shared/model/history.ts';
import { mergePlan } from '../../src/shared/model/merge.ts';
import { MAX_DOC_BYTES } from '../../src/shared/limits.ts';
import type { Cfg, Habit } from '../../src/shared/model/types.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import { MON, useDocs } from '../fixtures.ts';

const D = (n: number): string => addD(MON, n);
const idx = (d: string): number => Math.round((Date.parse(d) - Date.parse(MON)) / 86_400_000);
/** A judge that counts nothing and gives each day the habits `habitsOn` says it had. */
const judgeOf = (habitsOn: (i: number) => Habit[]): Judge => ({
  day: () => Array.from({ length: LEDGER_DAY + LEDGER_TARGETS }, (_, i) => (i === 8 ? 2 : 0)),
  week: () => Array.from({ length: LEDGER_WEEK }, () => 0),
  habits: (d) => habitsOn(idx(d)),
});
/** Freezes week by week, as the app does over time: each step drops one change and freezes up to the next Monday. */
function freezeWeeks(c: Cfg, judge: Judge, opts: { from?: string; first?: number; weeks: number }): Cfg {
  let cur = c as DatedCfg;
  cur.history ??= { v: 1, changes: [] };
  const first = opts.first ?? 0;
  for (let w = first; w < first + opts.weeks; w++) {
    (cur.history as History).changes = [{ on: D(w * 7 + 1), before: { settings: { protein: 1 } } }];
    cur = compactHistory(cur, judge, { from: opts.from ?? MON, today: D(10_000), target: 0 }) as DatedCfg;
  }
  return cur;
}
const ledgerKb = (c: Cfg): number => JSON.stringify(ledgerOf(c)).length / 1024;
/** `n` habits with `chars`-long names, one renamed every `every` days, for `days` days. */
function renames(n: number, chars: number, every: number): (i: number) => Habit[] {
  const memo: Habit[][] = [];
  return (i) => {
    for (let j = memo.length; j <= i; j++) {
      const prev =
        memo[j - 1] ?? Array.from({ length: n }, (_, k) => ({ k: `h-k${k}`, label: `H${k}`.padEnd(chars, 'n') }));
      memo[j] =
        j > 0 && j % every === 0
          ? prev.map((h, k) => (k === (j / every) % n ? { ...h, label: `${j} ${k}`.padEnd(chars, 'r') } : h))
          : prev;
    }
    return memo[i] ?? [];
  };
}

describe('a rename costs one short entry, not a copy of every name (review item 8)', () => {
  it('12 habits, 20-character names, one renamed every day for a year: under 20 KB', () => {
    const c = freezeWeeks(defaultCfg(), judgeOf(renames(12, 20, 1)), { weeks: 52 });
    expect(ledgerKb(c)).toBeLessThan(20);
    expect(ledgerOf(c)?.habitNames?.['h-k0']?.length).toBeGreaterThan(20);
  });
  it('50 habits, 20-character names, one renamed every week for 2 years: under 10 KB', () => {
    expect(ledgerKb(freezeWeeks(defaultCfg(), judgeOf(renames(50, 20, 7)), { weeks: 104 }))).toBeLessThan(10);
  });
  it('12 habits, 60-character names, one renamed every day for a year: under 35 KB', () => {
    expect(ledgerKb(freezeWeeks(defaultCfg(), judgeOf(renames(12, 60, 1)), { weeks: 52 }))).toBeLessThan(35);
  });
  it('no renames: freezing more weeks adds nothing to the names', () => {
    const judge = judgeOf(renames(12, 20, 100_000)),
      c = freezeWeeks(defaultCfg(), judge, { weeks: 4 }),
      was = JSON.stringify(ledgerOf(c)?.habitNames);
    expect(Object.values(ledgerOf(c)?.habitNames ?? {}).map((l) => l.length)).toEqual(Array(12).fill(1));
    expect(JSON.stringify(ledgerOf(freezeWeeks(c, judge, { first: 4, weeks: 10 }))?.habitNames)).toBe(was);
  });
});

describe('each frozen day reads the name its habit had that day', () => {
  const steps: Habit = { k: 'h-steps', label: 'Steps' },
    read: Habit = { k: 'h-read', label: 'Read' };
  // Read is renamed on day 9, removed on day 16 and back on day 24 (Undo puts back the plan as it was: same key and
  // name); Steps never changes.
  const plan = (i: number): Habit[] =>
    i < 9
      ? [steps, read]
      : i < 16
        ? [steps, { ...read, label: 'Read 20 pages' }]
        : i < 24
          ? [steps]
          : [steps, { ...read, label: 'Read 20 pages' }];
  it('renamed, removed and back through Undo, each day as it was, also after a save and load', () => {
    const c = freezeWeeks(defaultCfg(), judgeOf(plan), { weeks: 5 });
    expect(ledgerOf(c)?.habitNames).toEqual({
      'h-steps': [[MON, 'Steps']],
      'h-read': [
        [MON, 'Read'],
        [D(9), 'Read 20 pages'],
        [D(16), ''],
        [D(24), 'Read 20 pages'],
      ],
    });
    // The old copy of every name per change is gone.
    expect(ledgerOf(c)).not.toHaveProperty('names');
    const truth = (i: number, k: string): string | null => plan(i).find((h) => h.k === k)?.label ?? null;
    for (const x of [c, cleanCfg(JSON.parse(JSON.stringify(c)))])
      for (let i = 0; i < 35; i++)
        for (const k of ['h-steps', 'h-read', 'h-never'])
          expect([D(i), k, ledgerHabitName(x, D(i), k)]).toEqual([D(i), k, truth(i, k)]);
    // Not frozen: no name from the ledger.
    expect(ledgerHabitName(c, D(35), 'h-steps')).toBeNull();
    expect(ledgerHabitName(c, D(-1), 'h-steps')).toBeNull();
  });
  it('the plan’s start moved earlier: the days before the old first day read their own names', () => {
    // Day 28 is the ledger's first day at first. A habit removed on day 28, one removed on day 28 and back on day 35,
    // one renamed on day 10 and day 40, and one added on day 35.
    const habitsOn = (i: number): Habit[] => [
      ...(i < 28 ? [{ k: 'h-old', label: 'Old one' }] : []),
      ...(i < 28 || i >= 35 ? [{ k: 'h-gap', label: 'Gap' }] : []),
      { k: 'h-a', label: i < 10 ? 'A first' : i < 40 ? 'A second' : 'A third' },
      ...(i >= 35 ? [{ k: 'h-late', label: 'Late' }] : []),
    ];
    const judge = judgeOf(habitsOn);
    let c = freezeWeeks(defaultCfg(), judge, { from: D(28), first: 4, weeks: 4 });
    expect(ledgerOf(c)?.from).toBe(D(28));
    // Then the start moves to MON: days 0 to 27 are frozen too.
    c = freezeWeeks(c, judge, { from: MON, first: 8, weeks: 1 });
    expect(ledgerOf(c)?.from).toBe(MON);
    for (let i = 0; i < 63; i++)
      for (const k of ['h-old', 'h-gap', 'h-a', 'h-late'])
        expect([i, k, ledgerHabitName(c, D(i), k)]).toEqual([i, k, habitsOn(i).find((h) => h.k === k)?.label ?? null]);
    // Each list stays in date order, each date once, and the habits gone on the old first day end there.
    for (const list of Object.values(ledgerOf(c)?.habitNames ?? {}))
      expect(list.map((e) => e[0])).toEqual([...new Set(list.map((e) => e[0]))].sort());
    expect(ledgerOf(c)?.habitNames?.['h-old']).toEqual([
      [MON, 'Old one'],
      [D(28), ''],
    ]);
    expect(ledgerOf(c)?.habitNames?.['h-gap']).toEqual([
      [MON, 'Gap'],
      [D(28), ''],
      [D(35), 'Gap'],
    ]);
  });
  it('a save and load, and a merge with another phone, keep the names', () => {
    const c = freezeWeeks(defaultCfg(), judgeOf(plan), { weeks: 5 }),
      names = ledgerOf(c)?.habitNames;
    expect(names).toBeDefined();
    expect(ledgerOf(cleanCfg(JSON.parse(JSON.stringify(c))))?.habitNames).toEqual(names);
    expect(ledgerOf(mergePlan(defaultCfg(), c, D(40)))?.habitNames).toEqual(names);
  });
});

describe('the cleaner (as on every load and sync)', () => {
  const ok = { from: MON, until: D(28), days: {}, targets: {}, weeks: {} };
  const clean = (ledger: unknown) => (cleanHistory({ v: 1, changes: [], ledger }) as History | undefined)?.ledger;
  it('keeps good lists, drops junk, and drops the old copy of every name', () => {
    const out = clean({
      ...ok,
      names: { [MON]: { 'h-a': 'Steps' } },
      habitNames: {
        'h-a': [
          [MON, 'Steps'],
          [D(3), 'Daily steps'],
          [D(5), ''],
          [D(9), 'x'.repeat(80)],
        ],
        // Must start with a name; '' alone is nothing.
        'h-b': [
          [D(2), ''],
          [D(4), 'Water'],
        ],
        // Dates must be real, in the ledger's span and in order, each once.
        'h-c': [
          [D(1), 'Read'],
          [D(1), 'Again'],
          [D(0), 'Back'],
          ['2026-02-30', 'Nope'],
          [D(28), 'After'],
          [D(-1), 'Before'],
          [D(6), 'Book'],
        ],
        // Junk entries and lists.
        'h-d': [[MON, 7], [MON], 'x', [D(2), 'Walk', 'extra'], [D(3), null]],
        'h-e': 'Steps',
        'not a key': [[MON, 'Steps']],
      },
    });
    expect(out).not.toHaveProperty('names');
    expect(out?.habitNames).toEqual({
      'h-a': [
        [MON, 'Steps'],
        [D(3), 'Daily steps'],
        [D(5), ''],
        [D(9), 'x'.repeat(60)],
      ],
      'h-b': [[D(4), 'Water']],
      'h-c': [
        [D(1), 'Read'],
        [D(6), 'Book'],
      ],
    });
    // None left: no field.
    expect(clean({ ...ok, habitNames: { 'h-a': [[D(2), '']] } })).not.toHaveProperty('habitNames');
  });
});

describe('the plan stays inside a saved document (app, real compaction)', () => {
  afterEach(() => vi.useRealTimers());
  it('one habit renamed every day for 500 days', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${MON}T10:00:00`));
    useDocs({}, (c) => {
      c.habits = Array.from({ length: 12 }, (_, i) => ({ k: `h-k${i}`, label: `Habit ${i}`.padEnd(20, 'n') }));
    });
    let most = 0;
    for (let i = 1; i <= 500; i++) {
      const d = D(i);
      vi.setSystemTime(new Date(`${d}T10:00:00`));
      expect(editHabit(`h-k${i % 12}`, { label: `${d} ${i % 12}`.padEnd(20, 'r'), t: 'tick', goal: null })).toEqual({
        ok: true,
      });
      most = Math.max(most, JSON.stringify({ data: cfg(), base: 1 }).length);
    }
    expect(most).toBeLessThan(MAX_DOC_BYTES);
    expect(ledgerKb(cfg())).toBeLessThan(40);
    // A frozen day still reads its own name.
    expect((ledgerOf(cfg())?.until ?? '') > D(13)).toBe(true);
    expect(habitLabel(D(13), 'h-k1')).toBe(`${D(13)} 1`.padEnd(20, 'r'));
  }, 120_000);
});
