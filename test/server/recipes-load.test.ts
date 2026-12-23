// The recipe search at the kitchen's planned size (1,000 recipes; 1,200 is the import's most): made-up recipes in bulk
// (test/recipes/loadgen.ts) through the real import job into the test database, then six dinner searches the app
// makes (dinner is the largest list; the search always takes one meal): the plain list, Moderate protein, two
// nutrient filters, Lower saturated fat with words, four cuisines picked, and the second page with 50 opened codes.
// It checks the answers are right at that size and measures each search warm (after 40 runs, so no cold start; the
// median of 31): this process's CPU time (process.cpuUsage, so other tests running at once don't count; it includes
// garbage collection and building the request and reading the answer, so it errs on the high side) less the
// database's and this test's own bookkeeping. The rows the database gives back are also turned to text and read
// again, a stand-in for what reading D1's answer costs the Worker. The Workers free plan allows 10 ms of CPU a
// request; each of these six over 1,000 recipes is held to a median of 8 ms, reading included, in every test run.
// Set SLANCIO_LOAD=1 to print the figures. Going past 1,200 recipes needs another performance step first
// (docs/recipes-import.md).
import { beforeAll, describe, expect, it } from 'vitest';
import { type Exec, importRecipes } from '../../scripts/recipe-import.ts';
import { _resetLimitsForTest, type Db } from '../../src/worker/api.ts';
import { handleRecipes } from '../../src/worker/recipes.ts';
import { _resetRecipeTablesForTest } from '../../src/worker/recipesdb.ts';
import { loadDoc } from '../recipes/loadgen.ts';
import { db, HOST, setUpServerTests, sqlite } from '../harness.ts';

setUpServerTests();

const LOUD = process.env.SLANCIO_LOAD === '1';
/** The budget for one search's median CPU time over 1,000 recipes, reading its rows included. */
const BUDGET_MS = 8;
const exec: Exec = async (sql) => sqlite.prepare(sql).all() as Record<string, unknown>[];
const USER = 'loadtest@example.com';
/** This process's CPU time so far, in milliseconds. */
const cpu = (): number => {
  const u = process.cpuUsage();
  return (u.user + u.system) / 1000;
};

/** The database, timed: the CPU its calls (and this test's copy of their rows) took, and the rows as text. */
function timedDb(): { db: Db; ms: () => number; texts: string[]; reset: () => void } {
  let spent = 0;
  const texts: string[] = [];
  const wrap = async <T>(f: () => Promise<T>, keep?: (r: T) => void): Promise<T> => {
    const t = cpu();
    try {
      const r = await f();
      keep?.(r);
      return r;
    } finally {
      spent += cpu() - t;
    }
  };
  const out: Db = {
    prepare(sql) {
      const st = db.prepare(sql);
      return {
        bind(...a: unknown[]) {
          const b = st.bind(...a);
          return {
            all: <T>() =>
              wrap(
                () => b.all<T>(),
                (r) => void texts.push(JSON.stringify(r.results)),
              ),
            first: <T>() => wrap(() => b.first<T>()),
            run: () => wrap(() => b.run()),
          };
        },
      };
    },
    batch: (l) => db.batch(l),
  };
  return {
    db: out,
    ms: () => spent,
    texts,
    reset: () => {
      spent = 0;
      texts.length = 0;
    },
  };
}

const search = async (d: Db, body: unknown) => {
  const url = new URL('/api/recipes/search', HOST);
  const req = new Request(url, {
    method: 'POST',
    headers: { Origin: url.origin, 'Content-Type': 'application/json', 'X-Slancio-Account': USER },
    body: JSON.stringify(body),
  });
  _resetLimitsForTest();
  const r = await handleRecipes(req, d, url, USER);
  return JSON.parse(await r.res.text()) as { rows: { code: string }[]; matched: number };
};

/** The searches measured: the largest list there is (dinner, any diet, nothing filtered: the search always takes one
 *  meal), and it with Moderate protein, filters, words to look for, cuisines, and a page with opened codes. */
const CASES: [string, Record<string, unknown>][] = [
  [
    'dinner, aim 700 kcal',
    { diet: 'any', allergens: [], aim: { by: 'kcal', value: 700 }, filters: { meal: 'dinner' } },
  ],
  [
    'dinner, Moderate protein',
    { diet: 'any', allergens: [], aim: { by: 'kcal', value: 700 }, moderateDg: 250, filters: { meal: 'dinner' } },
  ],
  [
    'dinner, two nutrient filters',
    {
      diet: 'any',
      allergens: [],
      aim: { by: 'kcal', value: 700 },
      caps: { saltCg: 175, satFatDg: 200 },
      filters: {
        meal: 'dinner',
        nutrients: [
          { key: 'protein', atLeast: 20 },
          { key: 'salt', atMost: 1.5 },
        ],
      },
    },
  ],
  [
    'dinner, Lower saturated fat, words',
    { diet: 'any', allergens: [], lowerSatFat: true, q: 'bowl', filters: { meal: 'dinner' } },
  ],
  [
    'dinner, four cuisines',
    {
      diet: 'any',
      allergens: [],
      aim: { by: 'kcal', value: 700 },
      filters: { meal: 'dinner', cuisines: ['italian', 'chinese', 'british', 'indian'] },
    },
  ],
  [
    'dinner, page 2, 50 opened',
    {
      diet: 'any',
      allergens: [],
      aim: { by: 'kcal', value: 700 },
      offset: 20,
      seen: Array.from({ length: 50 }, (_, i) => `t-load-${String(i * 2).padStart(4, '0')}`),
      filters: { meal: 'dinner' },
    },
  ],
];

/** Each case run `runs` times after a warm-up: the median Worker CPU time (all but the database's), the median time to
 *  read its rows back, the median wall time, and the rows' size. */
async function measure(n: number, runs = 31) {
  const t = timedDb();
  const out: { name: string; worker: number; decode: number; total: number; kb: number; matched: number }[] = [];
  for (const [name, body] of CASES) {
    for (let i = 0; i < 40; i++) await search(t.db, body);
    const w: number[] = [],
      tot: number[] = [],
      dec: number[] = [];
    let kb = 0,
      matched = 0;
    for (let i = 0; i < runs; i++) {
      t.reset();
      const c0 = cpu(),
        s0 = performance.now();
      const o = await search(t.db, body);
      tot.push(performance.now() - s0);
      w.push(cpu() - c0 - t.ms());
      matched = o.matched;
      kb = t.texts.reduce((a, x) => a + x.length, 0) / 1024;
      // What reading the rows back costs: the same rows as text, read again.
      const d0 = cpu();
      for (const x of t.texts) JSON.parse(x);
      dec.push(cpu() - d0);
    }
    const med = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] as number;
    out.push({ name, worker: med(w), decode: med(dec), total: med(tot), kb, matched });
  }
  if (LOUD) {
    console.info(`\n${n} recipes:`);
    for (const o of out)
      console.info(
        `  ${o.name.padEnd(36)} CPU ${o.worker.toFixed(2)} ms (+ reading rows ${o.decode.toFixed(2)} ms), wall ${o.total.toFixed(2)} ms, rows ${o.kb.toFixed(0)} KB, matched ${o.matched}`,
      );
  }
  return out;
}

async function load(n: number): Promise<void> {
  for (const tb of ['recipes', 'recipe_imports']) sqlite.exec(`DELETE FROM ${tb}`);
  sqlite.exec('UPDATE recipe_live SET import_id = NULL');
  _resetRecipeTablesForTest();
  const r = await importRecipes(exec, loadDoc(n), { now: new Date(Date.UTC(2026, 11, 23, 9)) });
  if (!r.ok) throw new Error(r.problems.slice(0, 5).join('\n'));
}

describe('search at size', () => {
  beforeAll(() => _resetRecipeTablesForTest());
  for (const n of [161, 1000])
    it(`answers every search over ${n} made-up recipes`, { timeout: 120_000 }, async () => {
      await load(n);
      const m = await measure(n);
      const dinners = loadDoc(n).recipes.filter((e) => e.row.meal === 'dinner').length;
      expect(m[0]?.matched).toBe(dinners);
      if (n === 1000) for (const o of m) expect(o.worker + o.decode, o.name).toBeLessThanOrEqual(BUDGET_MS);
    });
});
