// Recipes added to a day, kept on this phone (P5, 21 Dec 2026): the page and sizes as the Worker gave them when the
// recipe was added, so the meal's idea, the recipe page, logging it and the shopping list work offline (the service
// worker never keeps /api/ answers). Like the ideas themselves (storage IDEAS) it is never synced. At most RECIPES_MAX
// are kept, within RECIPES_BYTES: the ones the week's choices still use first, then the latest added.
import { type Idea, type RecChoice, type RecipeIdea, setRecipeIdeas } from './mealweek.ts';
import { gramsShown, parseRecipe, type RecipeData, sizeByPct } from './recipepage.ts';
import type { Size } from '../../shared/recipes/types.ts';
import { lsGet, lsPut, RECIPES } from './storage.ts';

export const RECIPES_MAX = 30;
/** The most the kept recipes take in storage, as JSON text. */
export const RECIPES_BYTES = 1_500_000;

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
const text = (list: Kept[]): string => JSON.stringify({ v: 1, list });

/** Keeps the list within RECIPES_MAX and RECIPES_BYTES, the recipes in `use` first, then the latest; writes it. When
 *  storage is full, the oldest not in use go first, and at worst only those in use are kept. */
function keep(list: Kept[], use: ReadonlySet<string>): void {
  const order = [...list].sort((a, b) => Number(use.has(b.r.code)) - Number(use.has(a.r.code)) || b.at - a.at);
  let kept = order.slice(0, RECIPES_MAX);
  while (kept.length && text(kept).length > RECIPES_BYTES && !use.has(kept.at(-1)?.r.code ?? ''))
    kept = kept.slice(0, -1);
  while (kept.length && !lsPut(RECIPES, text(kept))) {
    let i = kept.length - 1;
    while (i >= 0 && use.has(kept[i]?.r.code ?? '')) i--;
    if (i < 0) break;
    kept = kept.filter((_, j) => j !== i);
  }
  cache = kept;
}

/** Keeps a recipe just added to a day (replacing an older copy of it). `use`: the codes the choices still use. */
export function keepRecipe(r: RecipeData, use: ReadonlySet<string>, now = Date.now()): void {
  keep([{ r, at: now }, ...all().filter((k) => k.r.code !== r.code)], use);
}
/** Drops what goes past the limits, keeping what the choices use. */
export function pruneRecipes(use: ReadonlySet<string>): void {
  keep(all(), use);
}
/** This phone's copy of a recipe, or null. */
export const keptRecipe = (code: string): RecipeData | null => all().find((k) => k.r.code === code)?.r ?? null;
/** The codes kept, latest first (for tests). */
export const keptCodes = (): string[] => all().map((k) => k.r.code);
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
