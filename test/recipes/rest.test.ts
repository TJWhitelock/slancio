// When a rest line shows (src/shared/recipes/render.ts restShown), as the kitchen's scaler decides it (tools/scale.py
// rest_shown, is_cut_piece; kitchen-batch-4 0ca0c67, 23 Dec 2026): a cut piece of fresh produce (a piece in the veg
// aisle, not a handful, no "juice of" or "zest of", its rest line naming no pack) is treated like a pack, so its rest
// line shows only when part of a piece is left; any other piece's always shows. The golden fixture test-bowl-pieces
// (scale.test.ts) pins the same rule on whole previews; these are the kitchen's own unit cases, on a made-up bowl.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { render, restShown } from '../../src/shared/recipes/render.ts';
import { Parsed } from '../../src/shared/recipes/scale.ts';
import type { RecipeV2 } from '../../src/shared/recipes/types.ts';

const BOWL = JSON.parse(
  readFileSync(join(import.meta.dirname, 'fixtures', 'recipes', 'test-bowl-basic.json'), 'utf8'),
) as RecipeV2 & { rest: Record<string, string> };
const LINE = 'Wrap the rest of food F, keep it in the fridge and use it within 3 days.';

type Ing = Record<string, unknown>;
/** The bowl with its first ingredient (key `grain`) made a piece in an aisle, with a rest line. */
function bowlWith(unit: Ing, grams: number, aisle = 'veg', line = LINE): Parsed {
  const r = structuredClone(BOWL);
  const first = r.ingredients[0] as unknown as Ing;
  first.unit = { kind: 'piece', ...unit };
  first.grams = grams;
  first.aisle = aisle;
  r.rest = { ...r.rest, grain: line };
  const p = new Parsed(r);
  expect(p.errors).toEqual([]);
  return p;
}
const HALF = { share: '1/2', piece_g: 160, word: 'food F piece', plural: 'food F pieces' };
const shown = (p: Parsed, portions: number, grain?: number): boolean =>
  restShown(p, 'grain', grain === undefined ? p.authored() : { ...p.authored(), grain }, portions);

describe('a cut piece of fresh produce is treated like a pack', () => {
  it('its rest line shows only when part of a piece is left', () => {
    const p = bowlWith(HALF, 80);
    expect(shown(p, 1)).toBe(true); // half a piece: the rest is cut
    expect(shown(p, 2)).toBe(false); // one whole piece
    expect(shown(p, 4)).toBe(false); // two whole pieces
    expect(shown(p, 1, 9)).toBe(true); // three quarters
    expect(render(p, p.authored(), 100, 1).rest).toContain(LINE);
    expect(render(p, p.authored(), 100, 2).rest).not.toContain(LINE);
  });

  it('not a piece from another aisle (a raw chicken breast: the rest of the pack is food safety): always shown', () => {
    for (const aisle of ['meat', 'chilled', 'bakery', 'cupboard', 'dairy', 'frozen'])
      expect(shown(bowlWith(HALF, 80, aisle), 2), aisle).toBe(true);
  });

  it('not one whose rest line names a pack: always shown', () => {
    for (const line of [
      'Keep the rest of food F covered in the fridge, or sooner if the pack says so.',
      'Keep the rest of food F in their bag.',
      'Cook the rest by the use-by date.',
      'Keep the rest in the TIN.',
      'Tip the rest into a pot.',
    ])
      expect(shown(bowlWith(HALF, 80, 'veg', line), 2), line).toBe(true);
    // A word that only contains one is not one ("potato", "canned", "bagged" are not pack words).
    expect(shown(bowlWith(HALF, 80, 'veg', 'Keep the rest of the potato wrapped.'), 2)).toBe(false);
  });

  it('not a handful (the bag is still part-used) or a "juice of" / "zest of" piece: always shown', () => {
    for (const [unit, grams] of [
      [{ word: 'handful', plural: 'handfuls', one: 'a handful', share: '1', piece_g: 60 }, 60],
      [{ word: 'food F piece', plural: 'food F pieces', prefix: 'juice of', share: '1/2', piece_g: 30 }, 15],
      [{ word: 'food F piece', plural: 'food F pieces', prefix: 'zest of', share: '1/2', piece_g: 30 }, 15],
    ] as const) {
      const p = bowlWith(unit, grams);
      expect(shown(p, 2), JSON.stringify(unit)).toBe(true);
      expect(shown(p, 4), JSON.stringify(unit)).toBe(true);
    }
  });
});

describe('a yield note ("trimmed; a 135 g piece gives about 90 g")', () => {
  const yieldBowl = (aisle: string): Parsed =>
    (() => {
      const r = structuredClone(BOWL);
      const first = r.ingredients[0] as unknown as Ing;
      first.unit = { kind: 'grams', g: 90, note: 'trimmed; a 135 g piece gives about 90 g' };
      first.grams = 90;
      first.aisle = aisle;
      r.rest = { ...r.rest, grain: LINE };
      const p = new Parsed(r);
      expect(p.errors).toEqual([]);
      return p;
    })();
  it('hides the rest line at a whole number of yields, outside the meat aisle', () => {
    const p = yieldBowl('cupboard');
    expect(shown(p, 1)).toBe(false);
    expect(shown(p, 2)).toBe(false);
    expect(shown(p, 1, 6000)).toBe(true);
  });
  it('never hides it in the meat aisle (meat and fish): raw meat left in a pack needs its line at every size', () => {
    const p = yieldBowl('meat');
    for (const n of [1, 2, 4]) expect(shown(p, n), String(n)).toBe(true);
    expect(shown(p, 1, 6000)).toBe(true);
  });
});
