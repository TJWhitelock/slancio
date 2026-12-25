// The recipe search at the kitchen's planned size (1,000 recipes; 1,200 is the import's most): made-up recipes in bulk
// (test/recipes/loadgen.ts) through the real import job into the test database, then the dinner searches the app
// makes (dinner is the largest list; the search always takes one meal): the plain list, Moderate protein, two
// nutrient filters, Lower saturated fat with words, four cuisines picked, one protein with a leave-out word, ten
// things to cook with, and the second page with 50 opened codes.
// Each is measured warm (after 40 runs, so no cold start; the median of 31): this process's CPU time
// (process.cpuUsage, so other tests running at once don't count; it includes garbage collection and building the
// request and reading the answer, so it errs on the high side) less the database's and this test's own bookkeeping,
// plus a stand-in for reading D1's rows (the same rows as text, read again).
//
// What every test run holds, on any machine: over 1,000 recipes, each search on the slim sizes (slim.ts) gives the
// same answer as on the full sizes (an import from before them) and takes at most half the time, both measured in the
// same run on the same machine. A CI runner isn't Cloudflare's hardware, so no fixed number of milliseconds is held
// there. With SLANCIO_LOAD=1 it also prints the figures and holds each slim search to 8 ms (the Workers free plan
// allows 10 ms of CPU a request), for a run on a known machine. Going past 1,200 recipes needs another performance
// step first (docs/recipes-import.md).
import { beforeAll, describe, expect, it } from 'vitest';
import { type Exec, importRecipes } from '../../scripts/recipe-import.ts';
import { _resetLimitsForTest, type Db } from '../../src/worker/api.ts';
import { handleRecipes } from '../../src/worker/recipes.ts';
import { _resetRecipeTablesForTest } from '../../src/worker/recipesdb.ts';
import { loadDoc } from '../recipes/loadgen.ts';
import { db, HOST, setUpServerTests, sqlite } from '../harness.ts';

setUpServerTests();

const LOUD = process.env.SLANCIO_LOAD === '1';
/** With SLANCIO_LOAD=1: the budget for one search's median CPU time over 1,000 recipes, reading its rows included. */
const BUDGET_MS = 8;
/** Every run: the slim sizes' time as a share of the full sizes', at most. */
const RATIO_MAX = 0.5;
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

/** Made-up shop names the length of the kitchen's (about 20 characters). */
const SHOP_POOL = Array.from({ length: 300 }, (_, i) => `food ${String(i).padStart(3, '0')} made-up item`);
/** The searches measured: the largest list there is (dinner, any diet, nothing filtered: the search always takes one
 *  meal), and it with Moderate protein, filters, words to look for, cuisines, one protein with a leave-out word
 *  and the most protein first, and a page with opened codes. */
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
    // Filters (25 Dec): every dinner is read and its leave-out word worked out in the query (so the counts keep the
    // options the words leave none of); one protein picked sizes every dinner the word allows, for the protein counts;
    // the most protein first.
    'dinner, one protein, out, most protein',
    {
      diet: 'any',
      allergens: [],
      aim: { by: 'kcal', value: 700 },
      filters: { meal: 'dinner', proteins: ['chicken'], avoid: ['herb'], sort: 'protein' },
    },
  ],
  [
    // Cook with (25 Dec): ten things you have, each dinner's shop names (in its search row) counted against them, the
    // most of yours first.
    'dinner, cook with 10',
    {
      diet: 'any',
      allergens: [],
      aim: { by: 'kcal', value: 700 },
      filters: {
        meal: 'dinner',
        // Ten of the most used: most dinners use one or more, so nearly all are sized.
        cookWith: SHOP_POOL.slice(0, 20).filter((_, i) => i % 2 === 0),
      },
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

type Measured = {
  name: string;
  worker: number;
  decode: number;
  total: number;
  kb: number;
  matched: number;
  codes: string[];
};
const med = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] as number;
const live = (id: string) => sqlite.prepare('UPDATE recipe_live SET import_id = ? WHERE one = 1').run(id);

/** Each case after a warm-up, `runs` rounds of one search on each import (named by label), taking turns in a round
 *  and swapping who goes first each round, so whatever else the machine does falls on both alike: per import, the
 *  median Worker CPU time (all but the database's), the median time to read its rows back, the median wall time, the
 *  rows' size, and the answer. */
async function measure(n: number, imports: Record<string, string>, runs = 31): Promise<Record<string, Measured[]>> {
  const t = timedDb();
  const labels = Object.keys(imports);
  const out: Record<string, Measured[]> = Object.fromEntries(labels.map((l) => [l, []]));
  for (const [name, body] of CASES) {
    for (const l of labels) {
      live(imports[l] as string);
      for (let i = 0; i < 40; i++) await search(t.db, body);
    }
    const got = Object.fromEntries(
      labels.map((l) => [
        l,
        { w: [] as number[], tot: [] as number[], dec: [] as number[], kb: 0, matched: 0, codes: [] as string[] },
      ]),
    );
    for (let i = 0; i < runs; i++)
      for (const l of i % 2 ? [...labels].reverse() : labels) {
        const g = got[l] as (typeof got)[string];
        live(imports[l] as string);
        t.reset();
        const c0 = cpu(),
          s0 = performance.now();
        const o = await search(t.db, body);
        g.tot.push(performance.now() - s0);
        g.w.push(cpu() - c0 - t.ms());
        g.matched = o.matched;
        g.codes = o.rows.map((r) => r.code);
        g.kb = t.texts.reduce((a, x) => a + x.length, 0) / 1024;
        // What reading the rows back costs: the same rows as text, read again.
        const d0 = cpu();
        for (const x of t.texts) JSON.parse(x);
        g.dec.push(cpu() - d0);
      }
    for (const l of labels) {
      const g = got[l] as (typeof got)[string];
      (out[l] as Measured[]).push({
        name,
        worker: med(g.w),
        decode: med(g.dec),
        total: med(g.tot),
        kb: g.kb,
        matched: g.matched,
        codes: g.codes,
      });
    }
  }
  if (LOUD)
    for (const l of labels) {
      console.info(`\n${n} recipes, ${l}:`);
      for (const o of out[l] as Measured[])
        console.info(
          `  ${o.name.padEnd(36)} CPU ${o.worker.toFixed(2)} ms (+ reading rows ${o.decode.toFixed(2)} ms), wall ${o.total.toFixed(2)} ms, rows ${o.kb.toFixed(0)} KB, matched ${o.matched}`,
        );
    }
  return out;
}

/** `n` made-up recipes through the import job; the import id. */
async function load(n: number): Promise<string> {
  for (const tb of ['recipes', 'recipe_imports']) sqlite.exec(`DELETE FROM ${tb}`);
  sqlite.exec('UPDATE recipe_live SET import_id = NULL');
  _resetRecipeTablesForTest();
  const r = await importRecipes(exec, loadDoc(n), { now: new Date(Date.UTC(2026, 11, 23, 9)) });
  if (!r.ok) throw new Error(r.problems.slice(0, 5).join('\n'));
  // Each recipe's shop names as the kitchen's run (Cook with review, 25 Dec): 9 to 11 a recipe, each the length of a
  // real name, from a pool of 300 (the made-up bowls have only 2 to 10 short ones).
  const rows = sqlite.prepare('SELECT code, summary FROM recipes WHERE import_id = ?').all(r.id) as {
    code: string;
    summary: string;
  }[];
  const up = sqlite.prepare('UPDATE recipes SET summary = ? WHERE import_id = ? AND code = ?');
  rows.forEach((x, i) => {
    // Three from the 20 most used (onions, garlic and the like, as in a real kitchen), the rest from the other 280.
    const shops = Array.from({ length: 9 + (i % 3) }, (_, j) => [
      j < 3 ? SHOP_POOL[(i * 3 + j * 7) % 20] : SHOP_POOL[20 + ((i * 7 + j * 31) % 280)],
      'cupboard',
    ]);
    up.run(JSON.stringify({ ...JSON.parse(x.summary), shops }), r.id, x.code);
  });
  return r.id;
}

describe('search at size', () => {
  beforeAll(() => _resetRecipeTablesForTest());
  it('answers every search over 161 made-up recipes', { timeout: 120_000 }, async () => {
    const id = await load(161);
    const m = (await measure(161, { 'slim sizes': id }))['slim sizes'] as Measured[];
    expect(m[0]?.matched).toBe(loadDoc(161).recipes.filter((e) => e.row.meal === 'dinner').length);
  });
  it('over 1,000: the slim sizes give the same answers in at most half the time of the full sizes', {
    timeout: 240_000,
  }, async () => {
    const id = await load(1000);
    // The same recipes as an import from before the slim sizes (none written): the search reads the full sizes.
    const old = `${id}-old`;
    sqlite.prepare("INSERT INTO recipe_imports (id, state, created, n) VALUES (?, 'ready', 1, 1000)").run(old);
    sqlite
      .prepare(
        'INSERT INTO recipes (import_id, code, meal, diet, name, summary, body, sizes, sizes_nofloor) SELECT ?, code, meal, diet, name, summary, body, sizes, sizes_nofloor FROM recipes WHERE import_id = ?',
      )
      .run(old, id);
    const m = await measure(1000, { 'slim sizes': id, 'full sizes (an import from before slim)': old });
    const slim = m['slim sizes'] as Measured[],
      full = m['full sizes (an import from before slim)'] as Measured[];
    expect(slim[0]?.matched).toBe(loadDoc(1000).recipes.filter((e) => e.row.meal === 'dinner').length);
    slim.forEach((o, i) => {
      const f = full[i] as Measured;
      expect(o.codes, o.name).toEqual(f.codes);
      expect(o.matched, o.name).toBe(f.matched);
      const ratio = (o.worker + o.decode) / (f.worker + f.decode);
      if (LOUD) console.info(`  ${o.name.padEnd(36)} slim / full ${ratio.toFixed(2)}`);
      expect(ratio, o.name).toBeLessThanOrEqual(RATIO_MAX);
      if (LOUD) expect(o.worker + o.decode, o.name).toBeLessThanOrEqual(BUDGET_MS);
    });
  });
});
