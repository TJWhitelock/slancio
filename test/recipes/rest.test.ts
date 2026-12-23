// When a rest line shows (src/shared/recipes/render.ts restShown), as the kitchen's scaler decides it (tools/scale.py
// rest_shown, is_cut_fruit; its batch 4 change of 23 Dec 2026): a piece of fruit (a UK food code starting 14-, not a
// handful, no "juice of" or "zest of") is treated like a pack, so its rest line shows only when part of a fruit is
// left; any other piece's always shows. The kitchen's own cases, on a made-up bowl with a made-up food code.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { render, restShown } from '../../src/shared/recipes/render.ts';
import { Parsed } from '../../src/shared/recipes/scale.ts';
import type { RecipeV2 } from '../../src/shared/recipes/types.ts';

const BOWL = JSON.parse(
  readFileSync(join(import.meta.dirname, 'fixtures', 'recipes', 'test-bowl-basic.json'), 'utf8'),
) as RecipeV2 & { rest: Record<string, string> };
/** A made-up fruit code: the 14- group (fruit) with letters, so it is no real food's. */
const FRUIT = '14-F1';

type Ing = Record<string, unknown>;
/** The bowl with its first ingredient (key `grain`) made a piece, with this code, as the kitchen's file has it
 *  (`cofid`) or as the import check's has it (`food.code`). */
function bowlWith(unit: Ing, code: string, grams: number, where: 'cofid' | 'food' = 'cofid'): Parsed {
  const r = structuredClone(BOWL) as RecipeV2 & { rest: Record<string, string> };
  const first = r.ingredients[0] as unknown as Ing;
  first.unit = { kind: 'piece', ...unit };
  first.grams = grams;
  if (where === 'cofid') first.cofid = code;
  else {
    delete first.cofid;
    first.food = { code, name: 'Food F', per_100g: {} };
  }
  r.rest = { ...r.rest, grain: 'Wrap the rest of food F.' };
  const p = new Parsed(r);
  expect(p.errors).toEqual([]);
  return p;
}
const HALF = { share: '1/2', piece_g: 100, word: 'food F piece', plural: 'food F pieces' };

describe('a piece of fruit is treated like a pack', () => {
  for (const where of ['cofid', 'food'] as const)
    it(`its rest line shows only when part of a fruit is left (code in ${where})`, () => {
      const p = bowlWith(HALF, FRUIT, 50, where);
      expect(restShown(p, 'grain', p.authored(), 1)).toBe(true); // half a fruit: the rest is cut
      expect(restShown(p, 'grain', p.authored(), 2)).toBe(false); // one whole fruit
      expect(restShown(p, 'grain', p.authored(), 4)).toBe(false); // two whole fruit
      expect(restShown(p, 'grain', { ...p.authored(), grain: 9 }, 1)).toBe(true); // three quarters
      // The rendered page says the same.
      expect(render(p, p.authored(), 100, 1).rest).toContain('Wrap the rest of food F.');
      expect(render(p, p.authored(), 100, 2).rest).not.toContain('Wrap the rest of food F.');
    });

  it('not a handful (the bag is still part-used), a "juice of" piece, or a piece that is not fruit: always shown', () => {
    for (const [unit, code, grams] of [
      [{ word: 'handful', plural: 'handfuls', one: 'a handful', share: '1', piece_g: 60 }, FRUIT, 60],
      [{ word: 'food F piece', plural: 'food F pieces', prefix: 'juice of', share: '1/2', piece_g: 30 }, FRUIT, 15],
      [HALF, '13-F1', 50],
    ] as const) {
      const p = bowlWith(unit, code, grams);
      expect(restShown(p, 'grain', p.authored(), 2), JSON.stringify(unit)).toBe(true);
      expect(restShown(p, 'grain', p.authored(), 4), JSON.stringify(unit)).toBe(true);
    }
  });
});
