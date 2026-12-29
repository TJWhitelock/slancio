// Recipe rules (src/shared/recipes/rules.ts): the meal split, each meal's aim, the per-meal salt and saturated-fat
// caps, Moderate protein's share and ranking, and the Filters sheet. Sizes come from the made-up golden fixtures.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  type Caps,
  DIET_ALLOWS,
  dietAllows,
  EQUIPMENT_ALLOWED,
  type FoodSwitches,
  MEAL_SPLIT,
  mealAim,
  mealShare,
  mealsOffered,
  moderateCapDg,
  moderateShareDg,
  NO_SWITCHES,
  overModerateShare,
  pickModerate,
  pickSize,
  rank,
  rowMatches,
  mealAims,
  saltCapCg,
  satFatCapDg,
  satFatUnder,
  sizeMatches,
} from '../../src/shared/recipes/rules.ts';
import type { RecipeRow, Size, Sizes } from '../../src/shared/recipes/types.ts';

const FIX = join(import.meta.dirname, 'fixtures', 'expected');
const sizesOf = (name: string): Sizes => JSON.parse(readFileSync(join(FIX, `test-bowl-${name}.json`), 'utf8')).sizes;
const at = (sz: Sizes, pct: number): Size => {
  const s = sz.stepper.find((x) => x.pct === pct);
  if (!s) throw new Error(`no size at ${pct}`);
  return s;
};
const NO_CAPS: Caps = { saltCg: null, satFatDg: null };

describe('meal split', () => {
  it('is 25/30/35/10 for 4 times a day', () => {
    expect(MEAL_SPLIT).toEqual({ breakfast: 25, lunch: 30, dinner: 35, snack: 10 });
    expect(mealShare('dinner', 4)).toEqual({ num: 35, den: 100 });
    expect(mealsOffered(4)).toEqual(['breakfast', 'lunch', 'dinner', 'snack']);
  });

  it('keeps the 25:30:35 proportions for 3 times a day, with no snack', () => {
    expect(mealShare('breakfast', 3)).toEqual({ num: 25, den: 90 });
    expect(mealShare('lunch', 3)).toEqual({ num: 30, den: 90 });
    expect(mealShare('dinner', 3)).toEqual({ num: 35, den: 90 });
    expect(mealShare('snack', 3)).toBeNull();
    expect(mealsOffered(3)).toEqual(['breakfast', 'lunch', 'dinner']);
  });

  it('offers Snack with Moderate protein on too: the Worker lists moderate snacks only (owner, 22 Dec)', () => {
    expect(mealsOffered(4)).toEqual(['breakfast', 'lunch', 'dinner', 'snack']);
    expect(mealsOffered(3)).toEqual(['breakfast', 'lunch', 'dinner']);
  });

  // Eating times (owner, 22 Dec, Q19): 5 = 20/25/30 and two snacks of 12.5; 6 = 20/25/30 and three snacks of 25/3.
  it('is 20/25/30 with two snacks of 12.5% for 5 times a day', () => {
    expect(mealShare('breakfast', 5)).toEqual({ num: 40, den: 200 });
    expect(mealShare('lunch', 5)).toEqual({ num: 50, den: 200 });
    expect(mealShare('dinner', 5)).toEqual({ num: 60, den: 200 });
    expect(mealShare('snack', 5)).toEqual({ num: 25, den: 200 });
    expect(mealsOffered(5)).toEqual(['breakfast', 'lunch', 'dinner', 'snack']);
  });

  it('is 20/25/30 with three snacks of exactly a third of 25% for 6 times a day', () => {
    expect(mealShare('breakfast', 6)).toEqual({ num: 60, den: 300 });
    expect(mealShare('lunch', 6)).toEqual({ num: 75, den: 300 });
    expect(mealShare('dinner', 6)).toEqual({ num: 90, den: 300 });
    expect(mealShare('snack', 6)).toEqual({ num: 25, den: 300 });
  });

  it("each day's shares add up to exactly the day", () => {
    const snacks = { 3: 0, 4: 1, 5: 2, 6: 3 } as const;
    for (const t of [3, 4, 5, 6] as const) {
      const sh = (['breakfast', 'lunch', 'dinner'] as const).map((m) => mealShare(m, t));
      const s = mealShare('snack', t);
      const den = sh[0]?.den ?? 0;
      const sum = sh.reduce((n, x) => n + (x?.num ?? 0), 0) + (s?.num ?? 0) * snacks[t];
      expect(sum).toBe(den);
    }
  });

  it("follows the share for the snack's caps and aims at 5 and 6", () => {
    expect(saltCapCg('snack', 6, false)).toBe(50);
    expect(saltCapCg('snack', 5, false)).toBe(75);
    expect(mealAims('snack', 6, { kcal: 2000, proteinG: 120 })).toEqual({ kcal: 167, protein: 10 });
    expect(mealAims('dinner', 5, { kcal: 2000, proteinG: 120 })).toEqual({ kcal: 600, protein: 36 });
  });
});

describe("a meal's aim", () => {
  it("is the day's calories times the meal's share, half up", () => {
    expect(mealAim('dinner', 4, { kcal: 2000, proteinG: 120 })).toEqual({ by: 'kcal', value: 700 });
    expect(mealAim('snack', 4, { kcal: 1900 })).toEqual({ by: 'kcal', value: 190 });
    expect(mealAim('breakfast', 4, { kcal: 1402 })).toEqual({ by: 'kcal', value: 351 }); // 350.5 goes up
    expect(mealAim('dinner', 3, { kcal: 2000 })).toEqual({ by: 'kcal', value: 778 }); // 777.8
    expect(mealAim('snack', 3, { kcal: 2000 })).toEqual({ by: 'none' });
  });

  it("with calories off is the protein target times the meal's share, to 0.1 g", () => {
    expect(mealAim('lunch', 4, { kcal: null, proteinG: 120 })).toEqual({ by: 'protein', value: 36 });
    expect(mealAim('lunch', 3, { proteinG: 120 })).toEqual({ by: 'protein', value: 40 });
    expect(mealAim('breakfast', 3, { proteinG: 100 })).toEqual({ by: 'protein', value: 27.8 });
  });

  it('with neither is the recipe as written for one', () => {
    expect(mealAim('dinner', 4, {})).toEqual({ by: 'none' });
    expect(mealAim('dinner', 4, { kcal: 0, proteinG: Number.NaN })).toEqual({ by: 'none' });
  });
});

describe('per-meal caps', () => {
  it("salt is the meal's share of 6 g a day (5 g with Less salt), rounded down, never over 2.00 g", () => {
    expect(['breakfast', 'lunch', 'dinner', 'snack'].map((m) => saltCapCg(m as 'lunch', 4, false))).toEqual([
      150, 180, 200, 60,
    ]);
    expect(['breakfast', 'lunch', 'dinner', 'snack'].map((m) => saltCapCg(m as 'lunch', 4, true))).toEqual([
      125, 150, 175, 50,
    ]);
    expect(['breakfast', 'lunch', 'dinner'].map((m) => saltCapCg(m as 'lunch', 3, false))).toEqual([166, 200, 200]);
    expect(['breakfast', 'lunch', 'dinner'].map((m) => saltCapCg(m as 'lunch', 3, true))).toEqual([138, 166, 194]);
    expect(saltCapCg('snack', 3, false)).toBeNull();
  });

  it("saturated fat is the meal's share of 10% of energy (7% with Lower saturated fat) at 9 kcal a gram", () => {
    // 1,400 kcal x 10% / 9 = 15.56 g a day; dinner's 35% is 5.44 g; with 7%, 3.81 g. Rounded down, in tenths.
    expect(satFatCapDg('dinner', 4, 1400, false)).toBe(54);
    expect(satFatCapDg('dinner', 4, 1400, true)).toBe(38);
    expect(satFatCapDg('snack', 4, 1400, true)).toBe(10);
    expect(satFatCapDg('breakfast', 4, 2000, false)).toBe(55);
    expect(satFatCapDg('breakfast', 3, 2000, false)).toBe(61);
  });

  it('has no saturated-fat cap with calories off', () => {
    expect(satFatCapDg('dinner', 4, null, true)).toBeNull();
    expect(satFatCapDg('dinner', 4, 0, false)).toBeNull();
  });

  it('judges "at least" saturated fat as over only when the floor is', () => {
    const e = at(sizesOf('basic'), 100).nutrition.saturates; // at least 6.9 g
    expect(e.status).toBe('at least');
    expect(satFatUnder(e, 60)).toBe('no');
    expect(satFatUnder(e, 70)).toBe('unknown');
    expect(satFatUnder(at(sizesOf('count'), 100).nutrition.saturates, 22)).toBe('yes');
    expect(satFatUnder(at(sizesOf('count'), 100).nutrition.saturates, 21)).toBe('no');
  });
});

describe('picking a size within the caps', () => {
  it('picks the nearest size when nothing is capped', () => {
    const p = pickSize(sizesOf('basic'), { by: 'kcal', value: 700 }, NO_CAPS);
    expect([p?.size.pct, p?.reason]).toEqual([90, 'sized']);
  });

  it("keeps the scaler's reason when the 2 g limit stops a bigger size", () => {
    const p = pickSize(
      sizesOf('salty'),
      { by: 'kcal', value: 500 },
      { saltCg: saltCapCg('dinner', 4, false), satFatDg: null },
    );
    expect([p?.size.pct, p?.size.kcal, p?.reason]).toEqual([130, 409, 'up:salt']);
  });

  it("leaves out sizes over the meal's salt share, and says so", () => {
    const p = pickSize(
      sizesOf('salty'),
      { by: 'kcal', value: 450 },
      { saltCg: saltCapCg('lunch', 4, false), satFatDg: null },
    );
    expect([p?.size.pct, p?.size.kcal, p?.reason]).toEqual([110, 343, 'up:salt-share']);
  });

  it('leaves the recipe out when every size is over a cap', () => {
    expect(
      pickSize(sizesOf('salty'), { by: 'kcal', value: 300 }, { saltCg: saltCapCg('lunch', 4, true), satFatDg: null }),
    ).toBeNull();
    expect(pickSize(sizesOf('count'), { by: 'kcal', value: 300 }, { saltCg: null, satFatDg: 10 })).toBeNull();
  });

  it("leaves out sizes over the meal's saturated-fat share, and says so", () => {
    const p = pickSize(sizesOf('count'), { by: 'kcal', value: 400 }, { saltCg: null, satFatDg: 30 });
    expect([p?.size.pct, p?.reason, p?.satFatUnknown]).toEqual([100, 'up:satfat-share', false]);
  });

  it('marks a size whose saturated fat is only "at least" under the cap', () => {
    const p = pickSize(sizesOf('basic'), { by: 'kcal', value: 650 }, { saltCg: 200, satFatDg: 70 });
    expect([p?.size.pct, p?.satFatUnknown]).toEqual([80, true]);
  });

  it('with no aim gives the recipe as written, and a fixed dish stays fixed', () => {
    expect(pickSize(sizesOf('basic'), { by: 'none' }, NO_CAPS)?.size.pct).toBe(100);
    expect(pickSize(sizesOf('fixed'), { by: 'kcal', value: 600 }, NO_CAPS)?.reason).toBe('fixed');
    expect(pickSize(sizesOf('fixed'), { by: 'none' }, NO_CAPS)?.reason).toBe('fixed');
  });
});

describe('Moderate protein', () => {
  it("a meal's share is 0.8 g per kg a day times the meal's share", () => {
    expect(moderateShareDg('dinner', 4, 75)).toBe(210);
    expect(moderateShareDg('breakfast', 4, 55)).toBe(110);
    expect(moderateShareDg('lunch', 4, 65)).toBe(156);
    expect(moderateShareDg('snack', 4, 85)).toBe(68);
    expect(moderateShareDg('dinner', 3, 75)).toBe(233);
    expect(moderateShareDg('snack', 3, 75)).toBeNull();
  });

  it('never lets the protein target go above 1.3 g per kg', () => {
    expect(moderateCapDg(150, 75)).toBe(975);
    expect(moderateCapDg(60, 75)).toBe(600);
  });

  it('ranks by closeness to the share and never drops a recipe for being over it', () => {
    const share = moderateShareDg('dinner', 4, 75) as number; // 21.0 g
    const items = ['basic', 'narrow', 'salty'].map((code) => {
      const picked = pickModerate(sizesOf(code), share, NO_CAPS);
      if (!picked) throw new Error(code);
      return { row: { code }, picked };
    });
    const sw: FoodSwitches = { ...NO_SWITCHES, moderateProtein: true };
    const ranked = rank(items, { by: 'kcal', value: 700 }, sw, share);
    expect(ranked.map((r) => [r.row.code, r.picked.size.protein])).toEqual([
      ['salty', 23.6],
      ['narrow', 25.5],
      ['basic', 47.6],
    ]);
    // All three are more than 10% over the share at their smallest size, so each says so.
    expect(ranked.map((r) => overModerateShare(r.picked, share))).toEqual([true, true, true]);
    // A share the smallest size is within 10% of is not "over".
    const near = pickModerate(sizesOf('salty'), 220, NO_CAPS);
    expect(near && overModerateShare(near, 220)).toBe(false);
  });
});

describe('ranking without Moderate protein', () => {
  const items = ['basic', 'count', 'pouch', 'salty'].map((code) => {
    const picked = pickSize(sizesOf(code), { by: 'kcal', value: 500 }, NO_CAPS);
    if (!picked) throw new Error(code);
    return { row: { code }, picked };
  });

  it('puts the nearest to the aim first, ties by code', () => {
    expect(rank(items, { by: 'kcal', value: 500 }, NO_SWITCHES).map((r) => r.row.code)).toEqual([
      'pouch',
      'salty',
      'basic',
      'count',
    ]);
  });

  it('fairly, among near-equal fits (within a tenth of the aim): not opened first, then a per-person order, not by code', () => {
    // Twenty made-up recipes, all the same distance band from the aim (the same sizes), coded a to t.
    const base = items[0] as (typeof items)[number];
    const same = Array.from({ length: 20 }, (_, i) => ({ ...base, row: { code: String.fromCharCode(97 + i) } }));
    const aim = { by: 'kcal', value: 500 } as const;
    const order = (seed: string, seen: string[] = []) =>
      rank(same, aim, NO_SWITCHES, null, { seed, seen: new Set(seen) }).map((r) => r.row.code);
    const alex = order('alex@example.com');
    // Stable for one person, not the codes' order, and another person's differs.
    expect(order('alex@example.com')).toEqual(alex);
    expect(alex).not.toEqual([...alex].sort());
    expect(order('sam@example.com')).not.toEqual(alex);
    expect([...alex].sort()).toEqual(same.map((x) => x.row.code));
    // What was opened goes after the rest of its band, in the same per-person order.
    const opened = alex.slice(0, 3);
    const after = order('alex@example.com', opened);
    expect(after.slice(-3)).toEqual(opened);
    expect(after.slice(0, -3)).toEqual(alex.slice(3));
  });

  it('a pre-training recipe is ranked by the calorie aim whatever the protein mode (Moderate protein, a protein aim)', () => {
    const aim = { by: 'kcal', value: 500 } as const;
    const one = items.find((x) => x.row.code === 'pouch') as (typeof items)[number];
    // Its protein is far from a tiny moderate share; its kcal is the nearest of all to 500.
    const fuel = { ...one, row: { code: 'zfuel', fuel: 'meal-3-4h' as const } };
    const mixed = [...items, fuel];
    const mod = rank(mixed, aim, { ...NO_SWITCHES, moderateProtein: true }, 1, { seed: 's', seen: new Set() });
    const off = rank(mixed, aim, NO_SWITCHES, null, { seed: 's', seen: new Set() });
    // With the switch on it stands where it stands with it off, among the nearest band by kcal.
    const band = (r: typeof mixed) => r.findIndex((x) => x.row.code === 'zfuel');
    expect(band(off)).toBeLessThanOrEqual(1);
    expect(band(mod)).toBeLessThanOrEqual(1);
  });

  it('with calories off a pre-training recipe is ranked by the same yardstick as the rest, not always first', () => {
    const one = items.find((x) => x.row.code === 'pouch') as (typeof items)[number];
    // The same recipe and code, as a pre-training recipe or not: it lands in the same place (like with like).
    const fuel = { ...one, row: { code: 'zcopy', fuel: 'meal-3-4h' as const } };
    const plain = { ...one, row: { code: 'zcopy' } };
    const fair = { seed: 's', seen: new Set<string>() };
    const at = (r: { row: { code: string } }[]) => r.findIndex((x) => x.row.code === 'zcopy');
    for (const [aim, sw, share] of [
      [{ by: 'protein', value: 90 }, NO_SWITCHES, null],
      [{ by: 'protein', value: 5 }, NO_SWITCHES, null],
      [{ by: 'protein', value: 30 }, { ...NO_SWITCHES, moderateProtein: true }, 120],
      [{ by: 'protein', value: 30 }, { ...NO_SWITCHES, moderateProtein: true, lowerSatFat: true }, 120],
      [{ by: 'none' }, { ...NO_SWITCHES, lowerSatFat: true }, null],
    ] as const)
      expect(at(rank([...items, fuel], aim, sw, share, fair)), JSON.stringify([aim, sw])).toBe(
        at(rank([...items, plain], aim, sw, share, fair)),
      );
    // A protein aim far above every size: the pre-training copy (the pouch's size) isn't put first.
    const far = rank([...items, fuel], { by: 'protein', value: 90 }, NO_SWITCHES, null, fair);
    expect(at(far)).toBeGreaterThan(0);
  });

  it("the person's own order does not keep sibling codes together (one batch's codes stay spread out)", () => {
    // Made-up codes shaped like a kitchen batch: 10 groups of 6 siblings ("t-g2-04").
    const codes = Array.from({ length: 60 }, (_, i) => `t-g${Math.floor(i / 6)}-${String(i % 6).padStart(2, '0')}`);
    const base = items[0] as (typeof items)[number];
    const same = codes.map((code) => ({ ...base, row: { code } }));
    let pairs = 0,
      sibling = 0;
    for (let w = 0; w < 52; w++) {
      const top = rank(same, { by: 'kcal', value: 500 }, NO_SWITCHES, null, {
        seed: `alex@example.com\n2026-W${w}`,
        seen: new Set(),
      })
        .slice(0, 20)
        .map((x) => x.row.code);
      for (let i = 1; i < top.length; i++) {
        pairs++;
        if ((top[i] as string).slice(0, 4) === (top[i - 1] as string).slice(0, 4)) sibling++;
      }
    }
    // At random about 8.5% of neighbours share a group (5 of 59 others); well under 20% here.
    expect(sibling / pairs).toBeLessThan(0.2);
  });

  it('fairly, a nearer band still comes first, opened or not', () => {
    const aim = { by: 'kcal', value: 500 } as const;
    const fair = rank(items, aim, NO_SWITCHES, null, { seed: 'alex@example.com', seen: new Set(['pouch']) });
    const kcal = (code: string) => items.find((x) => x.row.code === code)?.picked.size.kcal ?? 0;
    const band = (code: string) => Math.floor((Math.abs(kcal(code) - 500) * 10) / 500);
    const bands = fair.map((r) => band(r.row.code));
    expect(bands).toEqual([...bands].sort((x, y) => x - y));
    // The pouch (opened) is alone in the nearest band, so still first.
    expect(band('pouch')).toBeLessThan(Math.min(...['basic', 'count', 'salty'].map(band)));
    expect(fair[0]?.row.code).toBe('pouch');
  });

  it('with Lower saturated fat and calories off puts lower saturated fat first and drops nothing', () => {
    const off = ['basic', 'count', 'pouch', 'salty'].map((code) => {
      const picked = pickSize(sizesOf(code), { by: 'protein', value: 30 }, NO_CAPS);
      if (!picked) throw new Error(code);
      return { row: { code }, picked };
    });
    const ranked = rank(off, { by: 'protein', value: 30 }, { ...NO_SWITCHES, lowerSatFat: true });
    expect(ranked.map((r) => r.row.code)).toEqual(['salty', 'pouch', 'count', 'basic']);
    expect(ranked).toHaveLength(4);
  });
});

describe('filters', () => {
  const row = (
    r: Partial<RecipeRow>,
  ): Pick<RecipeRow, 'meal' | 'minutes' | 'overnight' | 'equipment' | 'keeps'> &
    Partial<Pick<RecipeRow, 'diet' | 'cuisine' | 'family' | 'fuel'>> => ({
    meal: 'dinner',
    minutes: 25,
    overnight: false,
    equipment: ['hob'],
    keeps: ['now'],
    ...r,
  });

  it('Meal and Ready in (an overnight recipe is never "ready in")', () => {
    expect(rowMatches(row({}), { meal: 'dinner', readyIn: 30 })).toBe(true);
    expect(rowMatches(row({}), { meal: 'lunch' })).toBe(false);
    expect(rowMatches(row({}), { readyIn: 20 })).toBe(false);
    expect(rowMatches(row({ minutes: 5, overnight: true }), { readyIn: 60 })).toBe(false);
    expect(rowMatches(row({ minutes: 5, overnight: true }), {})).toBe(true);
  });

  it('Diet narrows within the diet in Settings only: Vegetarian allows vegan recipes too (UX review, 23 Dec)', () => {
    const d = (diet: RecipeRow['diet']) => [
      rowMatches(row({ diet }), { diet: 'vegetarian' }),
      rowMatches(row({ diet }), { diet: 'vegan' }),
    ];
    expect(d('meat')).toEqual([false, false]);
    expect(d('fish')).toEqual([false, false]);
    expect(d('vegetarian')).toEqual([true, false]);
    expect(d('vegan')).toEqual([true, true]);
    expect(rowMatches(row({ diet: 'meat' }), {})).toBe(true);
  });

  it('cuisines, dish family and Before training (a fuel band); a recipe imported without them never matches one', () => {
    const r = row({ cuisine: 'italian', family: 'pasta', fuel: null });
    expect(rowMatches(r, { cuisines: ['italian', 'thai'] })).toBe(true);
    expect(rowMatches(r, { cuisines: ['thai'] })).toBe(false);
    expect(rowMatches(r, { cuisines: [] })).toBe(true);
    expect(rowMatches(r, { families: ['pasta', 'soup'] })).toBe(true);
    expect(rowMatches(r, { families: ['curry'] })).toBe(false);
    expect(rowMatches(r, { fuel: true })).toBe(false);
    expect(rowMatches(row({ fuel: 'snack-1-3h', family: 'pre-training' }), { fuel: true })).toBe(true);
    expect(rowMatches(row({ fuel: 'meal-3-4h' }), { fuel: true, families: ['pasta'] })).toBe(false);
    // An older import: no fields at all.
    for (const f of [{ cuisines: ['italian' as const] }, { families: ['pasta' as const] }, { fuel: true as const }])
      expect(rowMatches(row({}), f)).toBe(false);
    expect(rowMatches(row({}), {})).toBe(true);
  });

  it('Microwave only and No-cook both allow a kettle; No-cook a blender too, so shakes count', () => {
    expect(EQUIPMENT_ALLOWED).toEqual({ 'microwave-only': ['microwave', 'kettle'], 'no-cook': ['kettle', 'blender'] });
    const eq = (equipment: RecipeRow['equipment']) => [
      rowMatches(row({ equipment }), { equipment: 'microwave-only' }),
      rowMatches(row({ equipment }), { equipment: 'no-cook' }),
    ];
    expect(eq(['microwave', 'kettle'])).toEqual([true, false]);
    expect(eq(['microwave'])).toEqual([true, false]);
    expect(eq(['kettle'])).toEqual([true, true]);
    expect(eq([])).toEqual([true, true]);
    expect(eq(['hob'])).toEqual([false, false]);
    expect(eq(['microwave', 'toaster'])).toEqual([false, false]);
    expect(eq(['blender'])).toEqual([false, true]);
    expect(eq(['blender', 'kettle'])).toEqual([false, true]);
    expect(eq(['blender', 'microwave'])).toEqual([false, false]);
  });

  it('Keeps: Freezes and Packed lunch', () => {
    expect(rowMatches(row({ keeps: ['freezes', 'fridge'] }), { keeps: ['freezes'] })).toBe(true);
    expect(rowMatches(row({ keeps: ['packs'] }), { keeps: ['packed-lunch'] })).toBe(true);
    expect(rowMatches(row({ keeps: ['packs'] }), { keeps: ['packed-lunch', 'freezes'] })).toBe(false);
    expect(rowMatches(row({ keeps: ['now'] }), { keeps: ['packed-lunch'] })).toBe(false);
  });

  it('diet and allergies always apply', () => {
    expect(DIET_ALLOWS.pescatarian).toEqual(['fish', 'vegetarian', 'vegan']);
    expect(dietAllows({ diet: 'fish', allergens: [] }, 'pescatarian', [])).toBe(true);
    expect(dietAllows({ diet: 'meat', allergens: [] }, 'pescatarian', [])).toBe(false);
    expect(dietAllows({ diet: 'vegan', allergens: [] }, 'vegetarian', [])).toBe(true);
    expect(dietAllows({ diet: 'vegetarian', allergens: ['eggs'] }, 'any', ['eggs'])).toBe(false);
    expect(dietAllows({ diet: 'vegetarian', allergens: ['milk'] }, 'any', ['eggs'])).toBe(true);
  });

  it('nutrients for your portion: yes, no, or not known for an "at least" figure', () => {
    const s = at(sizesOf('basic'), 100); // 743 kcal, 53.6 g protein, saturates at least 6.9 g
    expect(sizeMatches(s, [{ key: 'kcal', atMost: 700 }])).toBe('no');
    expect(sizeMatches(s, [{ key: 'kcal', atLeast: 700, atMost: 750 }])).toBe('yes');
    expect(sizeMatches(s, [{ key: 'protein', atLeast: 53.6 }])).toBe('yes');
    expect(sizeMatches(s, [{ key: 'protein', atLeast: 53.7 }])).toBe('no');
    expect(sizeMatches(s, [{ key: 'saturates', atMost: 8 }])).toBe('unknown');
    expect(sizeMatches(s, [{ key: 'saturates', atMost: 6 }])).toBe('no');
    expect(sizeMatches(s, [{ key: 'saturates', atLeast: 6 }])).toBe('yes');
    expect(sizeMatches(s, [{ key: 'salt', atMost: 1.71 }])).toBe('yes');
    expect(sizeMatches(s, [{ key: 'salt', atMost: 1.7 }])).toBe('no');
    expect(sizeMatches(s, [])).toBe('yes');
  });
});
