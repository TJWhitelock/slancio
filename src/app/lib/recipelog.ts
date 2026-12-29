// Log it (food rework PR 3): what logging a recipe's size logs, one portion of it, and what it adds to the day's
// totals.
import type { Portion } from './logfood.ts';
import { gramsShown, type RecipeData, sizeByPct } from './recipepage.ts';

const tenth = (x: number | null | undefined): number | null =>
  typeof x === 'number' && Number.isFinite(x) ? Math.round(x * 10) / 10 : null;

/** What logging the size shown (`pct`) logs: one portion of it, its name and figures (carbs, fat and fibre only where
 *  known). Null when the recipe has no such size. */
export function recipeLog(r: RecipeData, pct: number): Portion | null {
  const s = sizeByPct(r, pct);
  if (!s) return null;
  const n = s.nutrition,
    kcal = s.kcal,
    p = tenth(s.protein);
  return {
    n: r.body.name,
    kcal: kcal ?? 0,
    p: p ?? 0,
    mac: { c: tenth(n.carbohydrate.value), f: tenth(n.fat.value), fi: tenth(n.fibre.value) },
    ...(kcal === null && p !== null ? { noKcal: true as const } : {}),
    ...(p === null ? { label: true as const } : {}),
  };
}
/** What Log it adds to today's totals with the day’s totals: one portion's calories, protein, carbs and fat as the recipe
 *  page shows them (null: not known, so nothing is added). */
export function totalsAdd(x: Portion): { kcal: number | null; p: number | null; c: number | null; f: number | null } {
  const g = (v: number | null | undefined): number | null => (v == null || x.label ? null : gramsShown('protein', v));
  return {
    kcal: x.label || x.noKcal ? null : gramsShown('kcal', x.kcal),
    p: g(x.p),
    c: g(x.mac?.c),
    f: g(x.mac?.f),
  };
}
