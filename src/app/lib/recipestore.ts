// Recipes added to a day before the food rework (P5, 21 Dec 2026), as this phone kept them: the page and sizes as the
// Worker gave them, read only. Like the ideas themselves (storage IDEAS) it is never synced. Also how a recipe's size
// becomes a meal idea, and what Log it logs and adds to the day's totals.
import { type Idea, type RecChoice, type RecipeIdea, setRecipeIdeas } from './mealweek.ts';
import { gramsShown, parseRecipe, type RecipeData, sizeByPct } from './recipepage.ts';
import type { Size } from '../../shared/recipes/types.ts';
import { lsGet, RECIPES } from './storage.ts';

interface Kept {
  r: RecipeData;
  /** When it was last added (ms), for the latest first. */
  at: number;
}
function read(): Kept[] {
  try {
    const v = JSON.parse(lsGet(RECIPES) ?? 'null') as unknown;
    if (!v || typeof v !== 'object' || (v as { v?: unknown }).v !== 1) return [];
    const list = (v as { list?: unknown }).list;
    if (!Array.isArray(list)) return [];
    const out: Kept[] = [];
    for (const x of list) {
      const r = x && typeof x === 'object' ? parseRecipe((x as { r?: unknown }).r) : null,
        at = (x as { at?: unknown }).at;
      if (r && typeof at === 'number' && !out.some((k) => k.r.code === r.code)) out.push({ r, at });
    }
    return out;
  } catch {
    return [];
  }
}
let cache: Kept[] | null = null;
const all = (): Kept[] => (cache ??= read());
/** This phone's copy of a recipe, or null. */
export const keptRecipe = (code: string): RecipeData | null => all().find((k) => k.r.code === code)?.r ?? null;
/** For tests: read the store again. */
export function _rereadRecipesForTest(): void {
  cache = null;
}

const tenth = (x: number | null | undefined): number | null =>
  typeof x === 'number' && Number.isFinite(x) ? Math.round(x * 10) / 10 : null;

/** One portion of a recipe's size as a meal idea: its name and figures (carbs, fat and fibre only where known). */
function sizeIdea(r: RecipeData, s: Size, rec: RecChoice): RecipeIdea {
  const n = s.nutrition,
    kcal = s.kcal,
    p = tenth(s.protein);
  return {
    id: `recipe-${r.code}`,
    n: r.body.name,
    kcal: kcal ?? 0,
    p: p ?? 0,
    mins: r.body.prep_mins + r.body.cook_mins,
    taste: null,
    from: 'recipe',
    rec: { ...rec },
    mac: { c: tenth(n.carbohydrate.value), f: tenth(n.fat.value), fi: tenth(n.fibre.value) },
    ...(kcal === null && p !== null ? { noKcal: true as const } : {}),
    ...(p === null ? { label: true as const } : {}),
    diet: r.body.diet,
    allergens: [...r.body.allergens.contains],
  };
}
/** A recipe added to a meal, as its idea: one portion of the size kept. */
export function ideaOfRecipe(rec: RecChoice): RecipeIdea | null {
  const r = keptRecipe(rec.code);
  if (!r) return null;
  const s = sizeByPct(r, rec.pct) ?? r.sizes.stepper[r.sizes.authored_index] ?? null;
  return s ? sizeIdea(r, s, rec) : null;
}
/** Log it (food rework PR 3): what logging the size shown (`pct`) logs, one portion of it, as "I had the idea" logged
 *  it. Null when the recipe has no such size. Keeps nothing on the phone. */
export function recipeLog(r: RecipeData, pct: number): RecipeIdea | null {
  const s = sizeByPct(r, pct);
  return s ? sizeIdea(r, s, { code: r.code, pct, portions: 1 }) : null;
}
/** What Log it adds to today's totals with the day’s totals: one portion's calories, protein, carbs and fat as the recipe
 *  page shows them (null: not known, so nothing is added). */
export function totalsAdd(idea: Idea): { kcal: number | null; p: number | null; c: number | null; f: number | null } {
  const g = (x: number | null | undefined): number | null =>
    x == null || idea.label ? null : gramsShown('protein', x);
  return {
    kcal: idea.label || idea.noKcal ? null : gramsShown('kcal', idea.kcal),
    p: g(idea.p),
    c: g(idea.mac?.c),
    f: g(idea.mac?.f),
  };
}
setRecipeIdeas(ideaOfRecipe);
