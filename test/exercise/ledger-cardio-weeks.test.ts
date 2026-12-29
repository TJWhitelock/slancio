// Frozen cardio weeks (review item 8b, Tom's decision 29 Dec). Once a week is frozen into the history's ledger, its
// planned cardio sessions are kept as a whole week, and only when the week differs from the week before
// (`ex.cardioWeeks`: [Monday, the sessions of each day Monday to Sunday]). A frozen day reads the last week on or before
// its own. Every past day reads exactly what it did before it was frozen. Made-up plans only.
import { describe, expect, it } from 'vitest';
import { addD, wkStart } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { defaultCardio, type Frozen } from '../../src/shared/model/cardio.ts';
import {
  cardioWeek,
  chooseSplit,
  easierOn,
  exerciseJudge,
  exerciseOn,
  saveCardio,
} from '../../src/shared/model/exerciseplan.ts';
import { defaultGoals } from '../../src/shared/model/goals.ts';
import {
  cleanHistory,
  compactHistory,
  type DatedCfg,
  type History,
  type Judge,
  LEDGER_DAY,
  LEDGER_TARGETS,
  LEDGER_WEEK,
  ledgerExercise,
  ledgerOf,
  stable,
} from '../../src/shared/model/history.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import { MON } from '../fixtures.ts';

const D = (n: number): string => addD(MON, n);
const ok = (r: { ok: true; cfg: Cfg } | { ok: false; problem: string }): Cfg => {
  if (!r.ok) throw new Error(r.problem);
  return r.cfg;
};
const base = (): Cfg => {
  const c = defaultCfg();
  c.settings.start = MON;
  c.goals = defaultGoals();
  return c;
};
const zero = {
  day: () => Array.from({ length: LEDGER_DAY + LEDGER_TARGETS }, (_, i) => (i === 8 ? 2 : 0)),
  week: () => Array.from({ length: LEDGER_WEEK }, () => 0),
};
/** Freezes week by week, as the app does over time: each step freezes up to the next Monday, dropping the changes
 *  before it (a do-nothing one when there are none). `judgeOf` gives the judge for the plan as it is then (the app's
 *  reads the plan given, history and all). */
function freezeWeeks(c: Cfg, opts: { from?: string; first?: number; weeks: number; judgeOf?: (c: Cfg) => Judge }): Cfg {
  let cur = c as DatedCfg;
  const first = opts.first ?? 0;
  for (let w = first; w < first + opts.weeks; w++) {
    const h = (cur.history ??= { v: 1, changes: [] }) as History,
      upTo = D(w * 7 + 7);
    if (!h.changes.some((x) => x.on < upTo)) h.changes.unshift({ on: D(w * 7 + 1), before: {} });
    const judge = opts.judgeOf?.(cur) ?? { ...zero, exercise: exerciseJudge(cur, () => null) };
    // Six days after the Monday it freezes up to: the last seven days stay open (history.ts freezeLimit).
    cur = compactHistory(cur, judge, { from: opts.from ?? MON, today: addD(upTo, 6), target: 0 }) as DatedCfg;
  }
  return cur;
}
/** Everything a day reads from the exercise plan: its cardio sessions as its week has them, whether the week is an
 *  easier one, and the split. */
const read = (c: Cfg, days: number) =>
  Array.from({ length: days }, (_, i) => {
    const d = D(i);
    return stable([
      d,
      (cardioWeek(c, d, null)?.sessions ?? []).filter((s) => s.date === d),
      easierOn(c, d),
      exerciseOn(c, d)?.split ?? null,
    ]);
  });

describe('a frozen week’s cardio is kept only when it differs from the week before', () => {
  it('7 sessions a week for a year: one entry per change of week, and under 15 KB', () => {
    const c = ok(saveCardio(base(), { ...defaultCardio(MON), perWeek: 7 }, MON)),
      weeks = Array.from({ length: 52 }, (_, w) =>
        stable((cardioWeek(c, D(w * 7), null)?.sessions ?? []).map((s) => [s.day, s.id, s.type, s.mins, s.desc])),
      ),
      changes = weeks.filter((w, i) => i === 0 || w !== weeks[i - 1]).length;
    const out = freezeWeeks(c, { weeks: 52 }),
      ex = ledgerOf(out)?.ex;
    expect(ledgerOf(out)?.until).toBe(D(364));
    expect(ex?.cardioWeeks.map((e) => e[0])).toHaveLength(changes);
    expect(changes).toBeLessThan(30);
    // The old copy of each day's sessions is gone.
    expect(ex).not.toHaveProperty('cardio');
    expect(JSON.stringify(ex).length / 1024).toBeLessThan(15);
  });
  it('every past day reads exactly what it did, after a second compaction, and after a save and load', () => {
    // A steady plan, changed now and then: more sessions, a split, the plan removed for a fortnight, back again.
    let c = ok(saveCardio(base(), { ...defaultCardio(MON), perWeek: 7 }, MON));
    c = ok(chooseSplit(c, { id: 'ul4', cadence: 3 }, D(23)));
    c = ok(saveCardio(c, { ...defaultCardio(D(44)), perWeek: 4, longMins: 60 }, D(44)));
    c = ok(saveCardio(c, null, D(58)));
    c = ok(saveCardio(c, { ...defaultCardio(D(72)), perWeek: 3 }, D(73)));
    const before = read(c, 126);
    const once = freezeWeeks(c, { weeks: 8 });
    expect(read(once, 126)).toEqual(before);
    const twice = freezeWeeks(once, { first: 8, weeks: 10 });
    expect(ledgerOf(twice)?.until).toBe(D(126));
    expect(read(twice, 126)).toEqual(before);
    expect(read(cleanCfg(JSON.parse(JSON.stringify(twice))), 126)).toEqual(before);
    // The weeks with no plan are kept as empty weeks, so they don't read the week before them.
    const empty = ledgerOf(twice)?.ex?.cardioWeeks.find((e) => e[0] === wkStart(D(63)));
    expect(empty?.[1]).toEqual([[], [], [], [], [], [], []]);
  });
  it('the plan’s start moved earlier: the weeks before the old first week read their own sessions', () => {
    // As frozen: one run on Mondays for the first four weeks, none in weeks 5 and 6, then two a week. The ledger starts
    // on day 28 first (the plan's start was then), then the start moves back to MON.
    const run = (id: string): Frozen => [id, 'run', 'easy', '', 30, 0, '', 0, 'Easy run', ''],
      truth = (d: string): Frozen[] => {
        const i = Math.round((Date.parse(d) - Date.parse(MON)) / 86_400_000);
        if (i < 28) return i % 7 === 0 ? [run('a')] : [];
        if (i < 42) return [];
        return i % 7 === 0 || i % 7 === 3 ? [run('b')] : [];
      },
      judgeOf = (): Judge => ({ ...zero, exercise: (d) => ({ cardio: truth(d), easier: false, split: null }) });
    let out = freezeWeeks(base(), { from: D(28), first: 4, weeks: 4, judgeOf });
    expect(ledgerOf(out)?.from).toBe(D(28));
    out = freezeWeeks(out, { from: MON, first: 8, weeks: 1, judgeOf });
    expect(ledgerOf(out)?.from).toBe(MON);
    for (let i = 0; i < 63; i++) expect([i, ledgerExercise(out, D(i))?.cardio]).toEqual([i, truth(D(i))]);
    // In date order, each Monday once, and the old first week (none) kept as an empty week.
    const weeks = ledgerOf(out)?.ex?.cardioWeeks ?? [];
    expect(weeks.map((e) => e[0])).toEqual([MON, D(28), D(42)]);
    expect(weeks[1]?.[1]).toEqual([[], [], [], [], [], [], []]);
  });
});

describe('the cleaner (as on every load and sync)', () => {
  const ok2 = { from: MON, until: D(28), days: {}, targets: {}, weeks: {} };
  const clean = (ex: unknown) => (cleanHistory({ v: 1, changes: [], ledger: { ...ok2, ex } }) as History).ledger?.ex;
  const run = ['c1', 'run', 'easy', '', 30, 0, '', 0, 'Easy run', ''];
  it('keeps whole weeks by Monday, in order, and drops junk and the old copy of each day', () => {
    const out = clean({
      cardio: { [MON]: [run] },
      easier: [],
      split: {},
      cardioWeeks: [
        [MON, [[run], [], [], [], [], [], []]],
        // Not a Monday, out of order, out of the span, or not seven days: dropped.
        [D(8), [[run], [], [], [], [], [], []]],
        [D(7), [[], [run], [], [], [], [], []]],
        [MON, [[], [], [run], [], [], [], []]],
        [D(28), [[run], [], [], [], [], [], []]],
        [D(14), [[run], [], []]],
        [D(14), 'x'],
        // A junk session is dropped from its day.
        [D(21), [[run, ['nope']], [], [], [], [], [], [7]]],
      ],
    });
    expect(out).not.toHaveProperty('cardio');
    expect(out?.cardioWeeks).toEqual([
      [MON, [[run], [], [], [], [], [], []]],
      [D(7), [[], [run], [], [], [], [], []]],
      [D(21), [[run], [], [], [], [], [], []]],
    ]);
  });
});
