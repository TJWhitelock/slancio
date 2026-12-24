// The slim sizes (src/shared/recipes/slim.ts): the search picks, filters and ranks on them exactly as on the full
// sizes, for every made-up recipe (its sizes and its sizes with no protein floor), across aims, caps and nutrient
// filters; and they are a small part of the full sizes' bytes.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkExport } from '../../src/shared/recipes/exportcheck.ts';
import {
  type Caps,
  type MealAim,
  type NutrientFilter,
  pickSize,
  rank,
  sizeMatches,
} from '../../src/shared/recipes/rules.ts';
import { known } from '../../src/shared/recipes/scale.ts';
import { fromSlim, isSlim, slimSizes } from '../../src/shared/recipes/slim.ts';
import { NUTRIENTS, type Sizes } from '../../src/shared/recipes/types.ts';

const DOC = {
  ...JSON.parse(readFileSync(join(import.meta.dirname, 'export', 'made-up-export.json'), 'utf8')),
  cofid_sha256: 'ab'.repeat(32),
};
const checked = checkExport(DOC);
if (!checked.ok) throw new Error(checked.problems.join('\n'));
const ALL: [string, Sizes][] = checked.recipes.flatMap((e) => [
  [e.code, { ...e.sizes, evaluated: [] }] as [string, Sizes],
  ...(e.sizes_nofloor ? [[`${e.code} (no floor)`, { ...e.sizes_nofloor, evaluated: [] }] as [string, Sizes]] : []),
]);
/** Slim, then through JSON (as the database keeps it), then back. */
const round = (sz: Sizes): Sizes => {
  const j = JSON.parse(JSON.stringify(slimSizes(sz)));
  expect(isSlim(j)).toBe(true);
  return fromSlim(j);
};

const AIMS: MealAim[] = [
  { by: 'none' },
  ...[90, 150, 220, 300, 420, 560, 700, 850, 1100, 1500].map((value) => ({ by: 'kcal' as const, value })),
  ...[4, 9.5, 15, 22.3, 30, 41, 60].map((value) => ({ by: 'protein' as const, value })),
];
const CAPS: Caps[] = [
  { saltCg: 200, satFatDg: null },
  { saltCg: 150, satFatDg: null },
  { saltCg: 60, satFatDg: null },
  { saltCg: 200, satFatDg: 25 },
  { saltCg: 120, satFatDg: 60 },
  { saltCg: 200, satFatDg: 5 },
];
const FILTERS: NutrientFilter[][] = [
  [],
  ...NUTRIENTS.flatMap((key) => [
    [{ key, atLeast: key === 'kcal' ? 300 : 8 }],
    [{ key, atMost: key === 'kcal' ? 500 : 3 }],
  ]),
  [
    { key: 'protein', atLeast: 20 },
    { key: 'salt', atMost: 1.5 },
    { key: 'saturates', atMost: 4 },
  ],
];

describe('the slim sizes', () => {
  it('cover every made-up recipe and its sizes with no floor', () => {
    expect(ALL.length).toBeGreaterThan(checked.recipes.length);
  });

  it('pick the same size, for the same reason, under every aim and cap', () => {
    for (const [code, sz] of ALL) {
      const slim = round(sz);
      for (const aim of AIMS)
        for (const caps of CAPS) {
          let a: ReturnType<typeof pickSize> | 'throws', b: ReturnType<typeof pickSize> | 'throws';
          try {
            a = pickSize(sz, aim, caps);
          } catch {
            a = 'throws';
          }
          try {
            b = pickSize(slim, aim, caps);
          } catch {
            b = 'throws';
          }
          const view = (p: typeof a) =>
            p === 'throws' || p === null
              ? p
              : [p.index, p.reason, p.satFatUnknown, p.size.pct, p.size.kcal, p.size.protein, p.size.salt_most_cg];
          expect(view(b), `${code} ${JSON.stringify(aim)} ${JSON.stringify(caps)}`).toEqual(view(a));
        }
    }
  });

  it('pass and fail every nutrient filter the same way, and rank the same', () => {
    for (const [code, sz] of ALL) {
      const slim = round(sz);
      sz.stepper.forEach((z, i) => {
        const s = slim.stepper[i];
        if (!s) throw new Error(code);
        for (const f of FILTERS) expect(sizeMatches(s, f), `${code} ${JSON.stringify(f)}`).toBe(sizeMatches(z, f));
        for (const k of NUTRIENTS) expect(known(s.nutrition[k]), `${code} ${k}`).toBe(known(z.nutrition[k]));
      });
    }
    // Lower saturated fat with calories off ranks on the saturated fat known: the same order either way.
    const sw = { lowerSatFat: true, lessSalt: false, moderateProtein: false };
    const items = (slim: boolean) =>
      ALL.map(([code, sz]) => {
        const picked = pickSize(slim ? round(sz) : sz, { by: 'none' }, { saltCg: 200, satFatDg: null });
        if (!picked) throw new Error(code);
        return { row: { code }, picked };
      });
    expect(rank(items(true), { by: 'none' }, sw).map((x) => x.row.code)).toEqual(
      rank(items(false), { by: 'none' }, sw).map((x) => x.row.code),
    );
  });

  it('are a small part of the full sizes, and refuse what is not a slim form', () => {
    for (const [code, sz] of ALL) {
      const full = JSON.stringify(sz).length,
        slim = JSON.stringify(slimSizes(sz)).length;
      expect(slim * 3, code).toBeLessThan(full);
    }
    for (const bad of [
      null,
      [],
      {},
      { c: [1, 1], a: 0, u: 'max', d: 'min', s: [] },
      { c: [], a: 0, u: 'x', d: 'y', s: [[1]] },
    ])
      expect(isSlim(bad)).toBe(false);
  });
});
