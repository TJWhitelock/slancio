// Compacting the plan history (r4a #7, r4b #3; owner's rule: the past never changes). Over long random histories of
// plan changes and logged days, every past day and week must read exactly the same before and after compaction, after
// a second compaction on top of the first, and after the plan is saved and loaded again (validate.ts cleanHistory).
// Made-up data only.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { allDocs, cfg, readDay } from '../../src/app/lib/docs.ts';
import * as dated from '../../src/app/lib/dated.ts';
import {
  cleanHistory,
  compactHistory,
  type DatedCfg,
  freezeLimit,
  historyBytes,
  historyOf,
  ledgerOf,
  MAX_HISTORY_BYTES,
  overBudget,
  stable,
  withHistory,
} from '../../src/app/lib/history.ts';
import { addD, dow, wkStart } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import type { Block, Cfg, Day, Kind } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

const SPAN = 120; // days of history
const TODAY = addD(MON, SPAN);

function setCfg(c: Cfg): void {
  allDocs().cfg = { t: 1, data: structuredClone(c) };
}
function setDays(days: Record<string, Day>): void {
  const docs = allDocs();
  for (const [d, v] of Object.entries(days)) (docs[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} }).data[d] = v;
}

/* ----- random plans and days ----- */
const KINDS: Kind[] = ['routine', 'study', 'gym', 'optional', 'note'];
const blockArb = (w: number) =>
  fc.uniqueArray(fc.integer({ min: 0, max: KINDS.length - 1 }), { maxLength: 4 }).map((ks): Block[] =>
    ks.map((k, i) => ({
      id: `${KINDS[k]}${w}`,
      s: `${String(7 + i * 3).padStart(2, '0')}:00`,
      e: `${String(8 + i * 3).padStart(2, '0')}:00`,
      label: `Block ${k}`,
      kind: KINDS[k] as Kind,
    })),
  );
type Edit = (c: Cfg) => void;
const editArb: fc.Arbitrary<Edit> = fc.oneof(
  fc
    .tuple(
      fc.constantFrom('lifts', 'pilates', 'studyMin', 'brisk', 'protein', 'kcal', 'carbs', 'fat', 'fibre' as const),
      fc.integer({ min: 0, max: 6 }),
    )
    .map(([k, n]) => (c: Cfg) => {
      c.settings[k] = k === 'protein' ? 60 + n * 20 : k === 'kcal' ? 1500 + n * 100 : k === 'studyMin' ? n * 2 : n;
    }),
  fc
    .integer({ min: 0, max: 6 })
    .chain((w) => blockArb(w).map((b) => [w, b] as const))
    .map(([w, b]) => (c: Cfg) => {
      c.schedule[w] = b;
    }),
  fc
    .record({
      train: fc.boolean(),
      study: fc.boolean(),
      habits: fc.boolean(),
      weight: fc.boolean(),
      food: fc.constantFrom('meals' as const, 'mfp' as const, 'off' as const, 'aims' as const),
    })
    .map((t) => (c: Cfg) => {
      c.settings.track = { ...c.settings.track, ...t };
    }),
  fc.subarray([0, 1, 2, 3, 4, 5, 6]).map((w) => (c: Cfg) => {
    c.settings.weighDays = w;
  }),
  // Habits added, removed and renamed.
  fc.tuple(fc.subarray(['steps', 'read', 'water']), fc.constantFrom('', ' daily')).map(([ks, more]) => (c: Cfg) => {
    c.habits = ks.map((k) => ({ k, label: `Habit ${k}${more}` }));
  }),
  fc.boolean().map((b) => (c: Cfg) => {
    c.settings.show = { ...c.settings.show, brisk: b };
  }),
);
const dayArb: fc.Arbitrary<Day> = fc.record(
  {
    t: fc.dictionary(
      fc.constantFrom(...[0, 1, 2, 3, 4, 5, 6].flatMap((w) => KINDS.map((k) => `${k}${w}`))),
      fc.constant({ m: 30, k: 'study' as const, l: 'Study' }),
      { maxKeys: 3 },
    ),
    gym: fc.constantFrom({ choice: 'upper', done: true }, { choice: 'none' }, { choice: 'pilates', done: true }),
    off: fc.constantFrom('Holiday' as const, 'Sick day' as const),
    brisk: fc.integer({ min: 0, max: 60 }),
    hab: fc.constant({ steps: true }),
    w: fc.constant(70),
    meals: fc.integer({ min: 0, max: 80 }).map((p) => ({
      lunch: { id: 'own', n: 'Bean chilli', kcal: 500, p, done: true, own: true },
    })),
  },
  { requiredKeys: [] },
);

/** A plan with a long history: edits on random days, each recorded from its day, and random logged days. */
const historyArb = fc.record({
  edits: fc.array(fc.tuple(fc.integer({ min: 1, max: SPAN - 1 }), editArb), { minLength: 20, maxLength: 70 }),
  days: fc.dictionary(
    fc.integer({ min: -3, max: SPAN }).map((i) => addD(MON, i)),
    dayArb,
    { maxKeys: 90 },
  ),
});
function useHistory(h: { edits: [number, Edit][]; days: Record<string, Day> }): void {
  useDocs({});
  setDays(h.days);
  let c = structuredClone(cfg());
  for (const [i, edit] of [...h.edits].sort((a, b) => a[0] - b[0])) {
    const next = structuredClone(c);
    edit(next);
    c = withHistory(c, next, addD(MON, i));
  }
  setCfg(c);
}

/* ----- everything a past day or week reads ----- */
const PAST = Array.from({ length: SPAN }, (_, i) => addD(MON, i)).filter((d) => d < TODAY);
const WEEKS = [...new Set(PAST.map(wkStart))];
/** Every judged reading of every past day and week, by name ("2026-11-16 dayCounts"), as JSON. */
function judged(): Record<string, string> {
  const out: Record<string, string> = {},
    put = (k: string, v: unknown) => {
      out[k] = stable(v);
    };
  for (const d of PAST) {
    put(`${d} dayCounts`, dated.dayCounts(d));
    put(`${d} onPlan`, dated.onPlan(d));
    put(`${d} trackingOn`, dated.trackingOn(d));
    put(
      `${d} macro targets`,
      dated.macroRows(d).map((r) => r.t),
    );
    put(`${d} proteinDay`, dated.proteinDay(d));
    put(`${d} studyDueOn`, dated.studyDueOn(d));
    // Today's figures for the day: protein, brisk and whether it shows (I-int r2 #1).
    put(`${d} figureTargets`, dated.figureTargets(d));
    // Today's study figure and Eat's hero (I-int r3 #1, #2), and the habits' names on the day's rows.
    put(`${d} studyPlanned`, dated.studyPlanned(d));
    put(`${d} dayTargets`, dated.dayTargets(d));
    // A habit done, for whether the day was active.
    put(`${d} anyHabit`, dated.anyHabit(readDay(d), d));
    put(
      `${d} habitLabel`,
      ['steps', 'read', 'water'].map((k) => dated.habitLabel(d, k)),
    );
  }
  for (const ws of WEEKS) {
    put(`${ws} weekStats`, dated.weekStats(ws));
    put(`${ws} weekTargets`, dated.weekTargets(ws, TODAY));
    put(`${ws} weekOnPlan`, dated.weekOnPlan(ws, TODAY));
    put(`${ws} weekDays`, dated.weekDays(ws));
    put(`${ws} proteinWeek`, dated.proteinWeek(ws, TODAY));
    put(`${ws} goodWeek`, dated.weekScore(ws, TODAY)?.good ?? false);
    // The week view's study row (I-int r2 #1).
    put(`${ws} weekStudy`, dated.weekStudy(ws));
  }
  return out;
}
/** The first reading that differs, or null: short enough to read in a failure. */
function firstDiff(a: Record<string, string>, b: Record<string, string>): string | null {
  for (const k of Object.keys(a)) if (a[k] !== b[k]) return `${k}: ${a[k]} -> ${b[k]}`;
  return null;
}
/** Saves the plan and loads it again, as the app does (validate.ts: cleanCfg, and cleanHistory for the history).
 *  Returns the history as saved and as loaded. */
function saveAndLoad(): { saved: unknown; loaded: unknown } {
  const saved = JSON.parse(JSON.stringify(cfg())) as DatedCfg,
    loaded = { ...cleanCfg(saved), history: cleanHistory(saved.history) };
  setCfg(loaded as Cfg);
  return { saved: saved.history, loaded: loaded.history };
}
const compact = (target: number, today = TODAY): Cfg =>
  compactHistory(cfg(), dated.ledgerJudge(today), { from: cfg().settings.start, today, target });

describe('compacting the history never re-judges a past day or week (r4a #7, r4b #3)', () => {
  const tally = { runs: 0, dropped: 0, frozenDays: 0 };
  it('over long random histories: the same before, after, after a second compaction, and after save and load', () => {
    fc.assert(
      fc.property(historyArb, (h) => {
        useHistory(h);
        const before = judged(),
          changes = historyOf(cfg())?.changes.length ?? 0;
        // A small budget, so most of the history must go.
        const once = compact(1500);
        setCfg(once);
        expect(firstDiff(before, judged())).toBeNull();
        const l = ledgerOf(once);
        tally.runs++;
        tally.dropped += changes - (historyOf(once)?.changes.length ?? 0);
        tally.frozenDays += l ? PAST.filter((d) => d >= l.from && d < l.until).length : 0;
        // Nothing still open is frozen, and a change still kept is never older than the freeze.
        if (l) expect(l.until <= freezeLimit(TODAY)).toBe(true);
        // A second compaction on top, to nothing.
        setCfg(compact(0));
        expect(firstDiff(before, judged())).toBeNull();
        // Saved and loaded again: the ledger comes back exactly.
        const { saved, loaded } = saveAndLoad();
        expect(loaded).toEqual(saved);
        expect(firstDiff(before, judged())).toBeNull();
      }),
      { numRuns: 25, seed: Number(process.env.SEED ?? 11) },
    );
    // The runs really compacted something.
    expect(tally.dropped).toBeGreaterThan(tally.runs * 10);
    expect(tally.frozenDays).toBeGreaterThan(tally.runs * 50);
  }, 120_000);

  it('a change made after compaction is recorded on top and leaves the frozen days alone', () => {
    useHistory({
      edits: [
        [10, (c) => void (c.settings.lifts = 4)],
        [40, (c) => void (c.settings.protein = 150)],
        [70, (c) => void (c.schedule[1] = [])],
      ],
      days: { [addD(MON, 7)]: { gym: { choice: 'upper', done: true } } },
    });
    const before = judged();
    setCfg(compact(0));
    const l = ledgerOf(cfg());
    expect(l?.from).toBe(MON);
    expect(l?.until).toBe(wkStart(addD(MON, 77)));
    expect(historyOf(cfg())?.changes).toEqual([]);
    expect(dated.weekStats(addD(MON, 7)).liftTarget).toBe(3);
    // Today, the plan changes again.
    const next = structuredClone(cfg());
    next.settings.lifts = 6;
    setCfg(withHistory(cfg(), next, TODAY));
    expect(historyOf(cfg())?.changes).toHaveLength(1);
    expect(ledgerOf(cfg())).toEqual(l);
    expect(firstDiff(before, judged())).toBeNull();
  });

  it('a frozen day stays judged as it was, even if its record or the plan’s start changes later', () => {
    const missed = addD(MON, 2),
      on = addD(MON, 7),
      meal = { id: 'own', n: 'Bean chilli', kcal: 500, p: 30, done: true, own: true };
    useHistory({
      edits: [[60, (c) => void (c.settings.lifts = 4)]],
      days: {
        [missed]: {},
        // A Monday with everything done: on plan. With three days off after it, a good week.
        [on]: {
          t: { a: { m: 0, k: 'routine', l: 'Wake up' }, s: { m: 90, k: 'study', l: 'Study' } },
          gym: { choice: 'upper', done: true },
          meals: { breakfast: meal, lunch: meal, dinner: meal, snack: meal },
          hab: { steps: true },
          brisk: 20,
          w: 70,
        },
        [addD(MON, 8)]: { off: 'Holiday' },
        [addD(MON, 9)]: { off: 'Holiday' },
        [addD(MON, 10)]: { off: 'Holiday' },
      },
    });
    const weeks = [MON, addD(MON, 7)],
      read = () =>
        stable([
          [missed, on].map((d) => [dated.onPlan(d), dated.dayCounts(d)]),
          weeks.map((ws) => [
            dated.weekOnPlan(ws, TODAY).on,
            dated.weekOnPlan(ws, TODAY).of,
            dated.weekOnPlan(ws, TODAY).days.map((x) => x.state),
            dated.weekScore(ws, TODAY)?.good ?? false,
          ]),
        ]);
    setCfg(compact(0));
    expect(ledgerOf(cfg())?.until).toBe(wkStart(addD(MON, 63)));
    const was = read();
    expect(dated.onPlan(missed)).toBe(false);
    // Later: the plan starts again from a later date (setting up again, Phase K's "run again"), and an old missed
    // day is marked as a holiday.
    const later = structuredClone(cfg());
    later.settings.start = addD(MON, 70);
    setCfg(later);
    setDays({ [missed]: { off: 'Holiday' } });
    expect(read()).toBe(was);
  });
  it('the plan’s start moved earlier than the ledger: those days are frozen before more changes go (r5b #2)', () => {
    useDocs({});
    const edit = (on: string, f: (c: Cfg) => void) => {
      const n = structuredClone(cfg());
      f(n);
      setCfg(withHistory(structuredClone(cfg()), n, on));
    };
    edit(addD(MON, 10), (c) => void (c.settings.lifts = 5));
    edit(addD(MON, 40), (c) => void (c.schedule[1] = [])); // Mondays: nothing planned from MON+40
    setCfg(compact(0, addD(MON, 30)));
    expect([ledgerOf(cfg())?.from, ledgerOf(cfg())?.until]).toEqual([MON, addD(MON, 14)]);
    // The person sets the plan's start three weeks earlier.
    const c = structuredClone(cfg());
    c.settings.start = addD(MON, -21);
    setCfg(c);
    const old = addD(MON, -14),
      today = addD(MON, 60),
      was = [stable(dated.dayCounts(old)), dated.onPlan(old), stable(dated.weekStats(old))];
    expect(dated.dayCounts(old).total).toBeGreaterThan(0);
    const targets = [MON, addD(MON, 3), addD(MON, 13)].map((d) => stable(dated.macroRows(d)));
    setCfg(compactHistory(cfg(), dated.ledgerJudge(today), { from: addD(MON, -21), today, target: 0 }));
    expect(ledgerOf(cfg())?.from).toBe(addD(MON, -21));
    expect([stable(dated.dayCounts(old)), dated.onPlan(old), stable(dated.weekStats(old))]).toEqual(was);
    // The days frozen before keep their targets runs.
    expect([MON, addD(MON, 3), addD(MON, 13)].map((d) => stable(dated.macroRows(d)))).toEqual(targets);
  });
  it('a week after the real date is frozen with its score, judged by the compaction’s own today (r5b #4, 14 Dec)', () => {
    const ws = addD(MON, 63), // a Monday in January 2027, after the real date
      meal = { id: 'own', n: 'Bean chilli', kcal: 500, p: 30, done: true, own: true };
    expect(ws > '2026-12-31').toBe(true);
    useHistory({
      edits: [[90, (c) => void (c.settings.lifts = 4)]],
      days: {
        [ws]: {
          t: { a: { m: 0, k: 'routine', l: 'Wake up' }, s: { m: 90, k: 'study', l: 'Study' } },
          gym: { choice: 'upper', done: true },
          meals: { breakfast: meal, lunch: meal, dinner: meal, snack: meal },
          hab: { steps: true },
          brisk: 20,
          w: 70,
        },
        [addD(ws, 1)]: { off: 'Holiday' },
        [addD(ws, 2)]: { off: 'Holiday' },
        [addD(ws, 3)]: { off: 'Holiday' },
      },
    });
    // Since 14 Dec a week is judged by its score (kept in the ledger as it was): the same after compaction.
    const was = [dated.weekScore(ws, TODAY)?.good ?? false, dated.weekScore(ws, TODAY)?.pct];
    setCfg(compact(0));
    expect(dated.isFrozen(ws)).toBe(true);
    expect([dated.weekScore(ws, TODAY)?.good ?? false, dated.weekScore(ws, TODAY)?.pct]).toEqual(was);
  });
  it('never freezes the last seven days, and does nothing when only recent changes are left', () => {
    useHistory({ edits: [[SPAN - 3, (c) => void (c.settings.lifts = 5)]], days: {} });
    const c = cfg();
    expect(compact(0)).toBe(c);
    expect(freezeLimit('2026-12-08')).toBe('2026-11-30'); // a Tuesday: six days back is Wednesday 2 Dec
    expect(freezeLimit('2026-12-14')).toBe('2026-12-07'); // a Monday: six days back is Tuesday 8 Dec
  });

  it('has a budget of about 150 KB inside a 256 KB plan, and says when it is over', () => {
    expect(MAX_HISTORY_BYTES).toBe(150_000);
    useHistory({ edits: [[5, (c) => void (c.settings.lifts = 4)]], days: {} });
    expect(overBudget(cfg())).toBe(false);
    expect(overBudget(cfg(), historyBytes(cfg()) - 1)).toBe(true);
    // A starter plan and a full history still fit in a saved plan (256 KB).
    expect(JSON.stringify(defaultCfg()).length + MAX_HISTORY_BYTES).toBeLessThan(262_144);
  });

  it('loads a damaged ledger safely: junk goes, rows of the wrong length or out of range go', () => {
    const ok = { from: MON, until: addD(MON, 14), days: {}, targets: {}, weeks: {} };
    const clean = (ledger: unknown) => (cleanHistory({ v: 1, changes: [], ledger }) as { ledger?: unknown })?.ledger;
    for (const junk of [
      null,
      1,
      'x',
      [],
      { ...ok, from: 'x' },
      { ...ok, until: addD(MON, 3) },
      { ...ok, from: addD(MON, 21) },
    ])
      expect(clean(junk)).toBeUndefined();
    expect(
      clean({
        ...ok,
        days: {
          [MON]: [1, 2, 0, 0, 0, 0, 0, 0, 1, 0, 60, 1],
          [addD(MON, 1)]: [1, 2],
          // The length before the study planned and the habit were kept (I-int r3 #3: none was ever saved).
          [addD(MON, 2)]: [1, 2, 0, 0, 0, 0, 0, 0, 1, 0],
          [addD(MON, 30)]: [0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
        },
        targets: {
          [MON]: [100, 2000, 0, 0, 0, Number.NaN, 150, 1],
          [addD(MON, 2)]: [100, 2000, 0, 0, 0, 7],
          [addD(MON, 3)]: [100, 2000, 0, 0, 0, 7, 150, 1, 0, 4, 0],
          [addD(MON, 4)]: [100, 2000, 0, 0, 0, 7, 150],
          // The length before the period switch was kept (29 Dec: beta, no old formats).
          [addD(MON, 5)]: [100, 2000, 0, 0, 0, 7, 150, 1],
        },
        weeks: {
          // The length before the cardio target was kept (30 Dec: beta, no old formats).
          [MON]: [3, 0, 5, 150, 100, 7, 1, 5],
          [addD(MON, 1)]: [3, 0, 5, 150, 100, 7, 1, 5, 2],
          [addD(MON, 7)]: [3, 0, 5, 150, 100, 7, 1, 5, 2],
        },
        // The old copy of every habit's name per change: dropped (review item 8, 29 Dec).
        names: { [MON]: { steps: 'Daily steps' } },
        habitNames: {
          steps: [
            [MON, 'Daily steps'],
            [addD(MON, 30), 'Steps'],
          ],
          'not a key': [[MON, 'x']],
          read: [[MON, '']],
          water: [[MON, 7]],
          walk: 'x',
        },
      }),
    ).toEqual({
      ...ok,
      days: { [MON]: [1, 2, 0, 0, 0, 0, 0, 0, 1, 0, 60, 1] },
      targets: { [addD(MON, 3)]: [100, 2000, 0, 0, 0, 7, 150, 1, 0, 4, 0] },
      weeks: { [addD(MON, 7)]: [3, 0, 5, 150, 100, 7, 1, 5, 2] },
      // Each habit's names: real keys, real names, by dates in the ledger's span (ledger-habit-names.test.ts has more).
      habitNames: { steps: [[MON, 'Daily steps']] },
    });
    // A ledger with no changes left is still a history.
    expect(historyOf({ ...defaultCfg(), history: { v: 1, changes: [], ledger: ok } } as DatedCfg)).not.toBeNull();
    expect(dow(MON)).toBe(1);
  });
});

describe('tracking macros meal by meal survives compaction (18 Dec)', () => {
  it('a day logged meal by meal reads so before and after it is frozen, and after save and load', async () => {
    const { macroBy } = await import('../../src/app/lib/macroby.ts');
    const meal = { id: 'own', n: 'Bean chilli', kcal: 500, p: 30, done: true, own: true },
      byMeal = addD(MON, 3),
      byDay = addD(MON, 10);
    useHistory({
      edits: [
        [0, (c) => void (c.settings.track.food = 'mfp')],
        [2, (c) => void (c.settings.macroBy = 'meal')],
        [9, (c) => void delete c.settings.macroBy],
      ],
      days: { [byMeal]: { meals: { lunch: meal } }, [byDay]: { meals: { lunch: meal } } },
    });
    const was = [byMeal, byDay].map((d) => [macroBy(d), stable(dated.dayCounts(d))]);
    expect(was.map((x) => x[0])).toEqual(['meal', 'day']);
    const today = addD(MON, 60);
    setCfg(compactHistory(cfg(), dated.ledgerJudge(today), { from: MON, today, target: 0 }));
    expect((ledgerOf(cfg())?.until ?? '') > byDay).toBe(true);
    expect([byMeal, byDay].map((d) => [macroBy(d), stable(dated.dayCounts(d))])).toEqual(was);
    setCfg(cleanCfg(JSON.parse(JSON.stringify(cfg()))));
    expect([byMeal, byDay].map((d) => [macroBy(d), stable(dated.dayCounts(d))])).toEqual(was);
  });
});

describe('eating times survive compaction (22 Dec)', () => {
  it('a day at 5 a day and a day at 4 keep their meal counts once frozen, and after save and load', () => {
    const snack = { id: 'own', n: 'Apple', kcal: 95, p: 1, done: true, own: true },
      atFive = addD(MON, 3),
      atFour = addD(MON, 10);
    useHistory({
      edits: [
        [0, (c) => void (c.settings.track.food = 'meals')],
        [2, (c) => void (c.settings.eats = 5)],
        [9, (c) => void delete c.settings.eats],
      ],
      days: { [atFive]: { meals: { amsnack: snack } }, [atFour]: { meals: { lunch: snack } } },
    });
    const was = [atFive, atFour].map((d) => stable(dated.dayCounts(d)));
    expect([atFive, atFour].map((d) => dated.dayCounts(d).meals)).toEqual([
      { done: 1, total: 5 },
      { done: 1, total: 4 },
    ]);
    const today = addD(MON, 60);
    setCfg(compactHistory(cfg(), dated.ledgerJudge(today), { from: MON, today, target: 0 }));
    expect((ledgerOf(cfg())?.until ?? '') > atFour).toBe(true);
    expect([atFive, atFour].map((d) => stable(dated.dayCounts(d)))).toEqual(was);
    expect(dated.recordTimeline(atFive).some((x) => x.k === 'meal' && x.slot === 'amsnack')).toBe(true);
    setCfg(cleanCfg(JSON.parse(JSON.stringify(cfg()))));
    expect([atFive, atFour].map((d) => stable(dated.dayCounts(d)))).toEqual(was);
  });
});
