// Compaction over long random timelines (from the round 5 review's probe): from early October, across the October and
// March clock changes and a year end, plan edits, logs on any of the last two weeks' days (frozen ones included),
// moving the plan's start (earlier or later), saving and loading, and compacting to several budgets. After every
// compaction no past reading changes; a frozen day or week never changes afterwards, whatever is logged or restarted;
// the last seven days are never frozen. Made-up data only.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { allDocs, cfg } from '../../src/app/lib/docs.ts';
import * as dated from '../../src/app/lib/dated.ts';
import {
  cleanHistory,
  compactHistory,
  type DatedCfg,
  freezeLimit,
  historyOf,
  ledgerDay,
  ledgerOf,
  stable,
  withHistory,
} from '../../src/app/lib/history.ts';
import { addD, earlier, wkStart } from '../../src/shared/model/dates.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import type { Block, Cfg, Day, Kind } from '../../src/shared/model/types.ts';
import { useDocs } from '../fixtures.ts';

const T0 = process.env.T0 ?? '2026-10-07'; // a Wednesday before the October clock change
const SPAN = Number(process.env.SPAN ?? 200); // through 1 Jan and the March clock change
const tally = { runs: 0, compactions: 0, dropped: 0, frozen: 0, logsOnFrozen: 0, startEdits: 0 };

const setCfg = (c: Cfg): void => {
  allDocs().cfg = { t: 1, data: structuredClone(c) };
};
const setDay = (d: string, v: Day): void => {
  (allDocs()[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} }).data[d] = structuredClone(v);
};
const loggedDays = (): string[] =>
  Object.keys(allDocs())
    .filter((k): k is `m-${string}` => k.startsWith('m-'))
    .flatMap((k) => Object.keys(allDocs()[k]?.data ?? {}))
    .sort();

const KINDS: Kind[] = ['routine', 'study', 'gym', 'optional', 'note'];
const blocks = (w: number, ks: number[]): Block[] =>
  ks.map((k, i) => ({
    id: `${KINDS[k]}${w}${i % 2 ? 'b' : ''}`,
    s: `${String(6 + i * 4).padStart(2, '0')}:00`,
    e: k === 2 && i === 3 ? '01:00' : `${String(8 + i * 4).padStart(2, '0')}:30`,
    label: `Block ${k}`,
    kind: KINDS[k] as Kind,
  }));
type Edit = (c: Cfg) => void;
const editArb: fc.Arbitrary<Edit> = fc.oneof(
  fc
    .tuple(
      fc.constantFrom('lifts', 'pilates', 'studyMin', 'brisk', 'protein', 'kcal', 'carbs', 'fat', 'fibre' as const),
      fc.integer({ min: 0, max: 6 }),
    )
    .map(([k, n]) => (c: Cfg) => {
      c.settings[k] = k === 'protein' ? 60 + n * 20 : k === 'kcal' ? 1500 + n * 100 : k === 'studyMin' ? n * 3 : n;
    }),
  fc
    .tuple(fc.integer({ min: 0, max: 6 }), fc.uniqueArray(fc.integer({ min: 0, max: 4 }), { maxLength: 4 }))
    .map(([w, ks]) => (c: Cfg) => {
      c.schedule[w] = blocks(w, ks);
    }),
  fc
    .record({
      train: fc.boolean(),
      study: fc.boolean(),
      habits: fc.boolean(),
      weight: fc.boolean(),
      kcal: fc.boolean(),
      food: fc.constantFrom('meals' as const, 'mfp' as const, 'off' as const, 'aims' as const),
    })
    .map((t) => (c: Cfg) => {
      c.settings.track = { ...c.settings.track, ...t };
    }),
  fc.subarray([0, 1, 2, 3, 4, 5, 6]).map((w) => (c: Cfg) => {
    c.settings.weighDays = w;
  }),
  fc.subarray(['steps', 'read', 'water']).map((ks) => (c: Cfg) => {
    c.habits = ks.map((k) => ({ k, label: `Habit ${k}` }));
  }),
  fc.tuple(fc.constantFrom('brisk', 'weigh', 'steps'), fc.boolean()).map(([k, b]) => (c: Cfg) => {
    c.settings.show = { ...c.settings.show, [k]: b };
  }),
);
const dayArb: fc.Arbitrary<Day> = fc.record(
  {
    t: fc.dictionary(
      fc.constantFrom(...[0, 1, 2, 3, 4, 5, 6].flatMap((w) => KINDS.flatMap((k) => [`${k}${w}`, `${k}${w}b`]))),
      fc.constant({ m: 30, k: 'study' as const, l: 'Study' }),
      { maxKeys: 4 },
    ),
    gym: fc.constantFrom({ choice: 'upper', done: true }, { choice: 'none' }, { choice: 'pilates', done: true }),
    off: fc.constantFrom('Holiday' as const, 'Sick day' as const),
    brisk: fc.integer({ min: 0, max: 60 }),
    hab: fc.constant({ steps: true }),
    w: fc.constant(70),
    mfp: fc.integer({ min: 0, max: 200 }).map((p) => ({ kcal: 1800, p, c: null, f: null, fi: null })),
    meals: fc.integer({ min: 0, max: 80 }).map((p) => ({
      lunch: { id: 'own', n: 'Bean chilli', kcal: 500, p, done: true, own: true },
    })),
  },
  { requiredKeys: [] },
);
type Step =
  | { k: 'edit'; e: Edit }
  | { k: 'log'; back: number; day: Day }
  | { k: 'start'; back: number }
  | { k: 'save' }
  | { k: 'compact'; target: number }
  | { k: 'next'; n: number };
const stepArb: fc.Arbitrary<Step> = fc.oneof(
  { weight: 5, arbitrary: editArb.map((e) => ({ k: 'edit' as const, e })) },
  {
    weight: 5,
    arbitrary: fc
      .tuple(fc.integer({ min: 0, max: 14 }), dayArb)
      .map(([back, day]) => ({ k: 'log' as const, back, day })),
  },
  { weight: 1, arbitrary: fc.integer({ min: -40, max: 20 }).map((back) => ({ k: 'start' as const, back })) },
  { weight: 2, arbitrary: fc.constant({ k: 'save' as const }) },
  {
    weight: 2,
    arbitrary: fc.constantFrom(0, 1500, 8000, 40000).map((target) => ({ k: 'compact' as const, target })),
  },
  { weight: 6, arbitrary: fc.integer({ min: 1, max: 4 }).map((n) => ({ k: 'next' as const, n })) },
);

/** Every past reading, now = today. */
function judged(today: string, from: string): Record<string, string> {
  const out: Record<string, string> = {};
  const put = (k: string, v: unknown) => {
    out[k] = stable(v);
  };
  for (let d = from; d < today; d = addD(d, 1)) {
    put(`${d} dayCounts`, dated.dayCounts(d));
    put(`${d} onPlan`, dated.onPlan(d));
    put(`${d} trackingOn`, dated.trackingOn(d));
    put(`${d} macroRows`, dated.macroRows(d));
    put(`${d} proteinDay`, dated.proteinDay(d));
    put(`${d} studyDueOn`, dated.studyDueOn(d));
  }
  for (let ws = wkStart(from); ws < today; ws = addD(ws, 7)) {
    put(`${ws} weekStats`, dated.weekStats(ws));
    put(`${ws} weekTargets`, dated.weekTargets(ws, today));
    put(`${ws} weekOnPlan`, dated.weekOnPlan(ws, today));
    put(`${ws} weekDays`, dated.weekDays(ws));
    put(`${ws} proteinWeek`, dated.proteinWeek(ws, today));
    put(`${ws} goodWeek`, dated.weekScore(ws, today)?.good ?? false);
  }
  return out;
}
/** What a frozen day or week must keep forever, whatever is logged later. */
function frozenReading(d: string, week: boolean): string {
  if (!week)
    return stable([
      dated.dayCounts(d),
      dated.onPlan(d),
      dated.studyDueOn(d),
      dated.trackingOn(d),
      dated.macroRows(d).map((r) => r.t),
    ]);
  const s = dated.weekStats(d);
  return stable([
    s.liftTarget,
    s.classTarget,
    s.studyTarget,
    s.briskTarget,
    dated.weekScore(d, '2099-01-01')?.good ?? false,
    dated.proteinWeek(d, '2099-01-01').target,
    dated.weekDays(d).parts,
    dated.weekOnPlan(d, '2099-01-01').on,
    dated.weekOnPlan(d, '2099-01-01').of,
    dated.weekDays(d).days.map((x) => x.before),
  ]);
}
const firstDiff = (a: Record<string, string>, b: Record<string, string>): string | null => {
  for (const k of Object.keys(a)) if (a[k] !== b[k]) return `${k}: ${a[k]} -> ${b[k]}`;
  for (const k of Object.keys(b)) if (!(k in a)) return `new ${k}`;
  return null;
};

describe('compaction over long random timelines (r5b probe)', () => {
  it('never changes the past', () => {
    fc.assert(
      fc.property(fc.array(stepArb, { minLength: 150, maxLength: 260 }), (steps) => {
        tally.runs++;
        useDocs({}, (c) => {
          c.settings.start = T0;
        });
        setCfg(cleanCfg(JSON.parse(JSON.stringify(cfg()))));
        let today = T0;
        const end = addD(T0, SPAN);
        const frozen = new Map<string, string>();
        const earliest = () => {
          const l = loggedDays()[0];
          const s = cfg().settings.start || today;
          return l ? earlier(l, s) : s;
        };
        const checkFrozen = (why: string) => {
          for (const [k, v] of frozen) {
            const [d, w] = k.split(' ');
            expect(frozenReading(d as string, w === 'w'), `${why}: frozen ${k} changed`).toBe(v);
          }
        };
        for (const st of steps) {
          if (today >= end) break;
          if (st.k === 'edit') {
            const next = structuredClone(cfg());
            st.e(next);
            setCfg(withHistory(structuredClone(cfg()), next, today));
          } else if (st.k === 'log') {
            const d = addD(today, -st.back);
            if (ledgerDay(cfg(), d)) tally.logsOnFrozen++;
            setDay(d, st.day);
          } else if (st.k === 'start') {
            const c = structuredClone(cfg());
            c.settings.start = addD(today, -st.back - 20);
            setCfg(c);
            tally.startEdits++;
          } else if (st.k === 'save') {
            const saved = JSON.parse(JSON.stringify(cfg())) as DatedCfg;
            const loaded = { ...cleanCfg(saved), history: cleanHistory(saved.history) } as DatedCfg;
            expect(stable(loaded.history), 'save and load changed the history').toBe(stable(saved.history));
            setCfg(loaded);
          } else if (st.k === 'compact') {
            const from = earliest(),
              was = judged(today, wkStart(from)),
              n = historyOf(cfg())?.changes.length ?? 0;
            const next = compactHistory(cfg(), dated.ledgerJudge(today), { from, today, target: st.target });
            setCfg(next);
            tally.compactions++;
            tally.dropped += n - (historyOf(cfg())?.changes.length ?? 0);
            const d = firstDiff(was, judged(today, wkStart(from)));
            expect(d, `compaction on ${today}`).toBeNull();
            const l = ledgerOf(cfg());
            if (l) {
              expect(l.until <= freezeLimit(today), 'froze an open day').toBe(true);
              for (let x = 0; x < 7; x++) expect(ledgerDay(cfg(), addD(today, -x))).toBeNull();
              for (let x = l.from; x < l.until; x = addD(x, 1))
                if (!frozen.has(`${x} d`)) {
                  frozen.set(`${x} d`, frozenReading(x, false));
                  tally.frozen++;
                }
              for (let x = l.from; x < l.until; x = addD(x, 7))
                if (!frozen.has(`${x} w`)) frozen.set(`${x} w`, frozenReading(x, true));
            }
            checkFrozen(`after compaction on ${today}`);
          } else {
            today = addD(today, st.n);
          }
        }
        checkFrozen('at the end');
      }),
      { numRuns: Number(process.env.RUNS ?? 12), seed: Number(process.env.SEED ?? 5), endOnFailure: true },
    );
    expect(tally.compactions).toBeGreaterThan(10);
  }, 600_000);
});
