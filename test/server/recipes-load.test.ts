// The recipe search at the kitchen's planned size (1,000 recipes; 2,000 is the import's most): made-up recipes in bulk
// (test/recipes/loadgen.ts) through the real import job into the test database, then the searches the app makes.
// It checks the answers are right at that size and measures the Worker's own time per search: everything but the
// database's (the Workers free plan allows 10 ms of CPU a request; time waiting for D1 isn't counted). The rows the
// database gives back are also turned to text and read again, as a stand-in for what reading D1's answer costs the
// Worker. Set SLANCIO_LOAD=1 to print the figures and hold each meal's search to the 10 ms budget.
import { beforeAll, describe, expect, it } from 'vitest';
import { type Exec, importRecipes } from '../../scripts/recipe-import.ts';
import { _resetLimitsForTest, type Db } from '../../src/worker/api.ts';
import { handleRecipes } from '../../src/worker/recipes.ts';
import { _resetRecipeTablesForTest } from '../../src/worker/recipesdb.ts';
import { loadDoc } from '../recipes/loadgen.ts';
import { db, HOST, setUpServerTests, sqlite } from '../harness.ts';

setUpServerTests();

const LOUD = process.env.SLANCIO_LOAD === '1';
const exec: Exec = async (sql) => sqlite.prepare(sql).all() as Record<string, unknown>[];
const USER = 'loadtest@example.com';

/** The database, timed: how long its calls took, and how many bytes of rows they gave back. */
function timedDb(): { db: Db; ms: () => number; texts: string[]; reset: () => void } {
  let spent = 0;
  const texts: string[] = [];
  const wrap = <T>(f: () => Promise<T>): Promise<T> => {
    const t = performance.now();
    return f().finally(() => {
      spent += performance.now() - t;
    });
  };
  const out: Db = {
    prepare(sql) {
      const st = db.prepare(sql);
      return {
        bind(...a: unknown[]) {
          const b = st.bind(...a);
          return {
            all: <T>() =>
              wrap(() => b.all<T>()).then((r) => {
                texts.push(JSON.stringify(r.results));
                return r;
              }),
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

/** The searches measured: the app's largest list (dinner, any diet, nothing filtered) and the API's (no meal). */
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
  ['every meal (no meal given)', { diet: 'any', allergens: [], aim: { by: 'kcal', value: 600 } }],
];

/** Each case run `runs` times after a warm-up: the median Worker time (all but the database's) and the rows' bytes. */
async function measure(n: number, runs = 31) {
  const t = timedDb();
  const out: {
    name: string;
    meal: boolean;
    worker: number;
    decode: number;
    total: number;
    kb: number;
    matched: number;
  }[] = [];
  for (const [name, body] of CASES) {
    for (let i = 0; i < 20; i++) await search(t.db, body);
    const w: number[] = [],
      tot: number[] = [],
      dec: number[] = [];
    let kb = 0,
      matched = 0;
    for (let i = 0; i < runs; i++) {
      t.reset();
      const s = performance.now();
      const o = await search(t.db, body);
      const all = performance.now() - s;
      matched = o.matched;
      w.push(all - t.ms());
      tot.push(all);
      kb = t.texts.reduce((a, x) => a + x.length, 0) / 1024;
      // What reading the rows back costs: the same rows as text, read again.
      const d0 = performance.now();
      for (const x of t.texts) JSON.parse(x);
      dec.push(performance.now() - d0);
    }
    const med = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] as number;
    const meal = Boolean((body.filters as { meal?: string } | undefined)?.meal);
    out.push({ name, meal, worker: med(w), decode: med(dec), total: med(tot), kb, matched });
  }
  if (LOUD) {
    console.info(`\n${n} recipes:`);
    for (const o of out)
      console.info(
        `  ${o.name.padEnd(30)} worker ${o.worker.toFixed(2)} ms (+ reading rows ${o.decode.toFixed(2)} ms), total ${o.total.toFixed(2)} ms, rows ${o.kb.toFixed(0)} KB, matched ${o.matched}`,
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
      // The app always asks for one meal; a search with none (the API allows it) is printed, not held to the budget.
      if (LOUD) for (const o of m.filter((x) => x.meal)) expect(o.worker + o.decode, o.name).toBeLessThan(10);
    });
});
