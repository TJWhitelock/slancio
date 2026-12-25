// Cook with (owner's Counter mockup, 25 Dec 2026): a few things you have now, picked from the kitchen's own shop names
// (one name per product, checked by its registry, so "chickpeas" is the same product in every recipe), and the recipes
// that use them, most of yours first, then the fewest other things to buy. Nothing is saved. Shared by the import (the
// shop names of each recipe, written into its search row), the Worker (the search and GET /api/recipes/ingredients)
// and the app.
import type { RecipeRow } from './types.ts';

/** The most things Cook with takes at once. */
export const COOK_WITH_MAX = 10;
/** The longest shop name (the export check's limit for an ingredient's shop). */
export const SHOP_MAX = 120;

/** What nearly every kitchen has: never counted as something more to get, and not offered to pick (it would match
 *  nearly every recipe). The kitchen's exact shop names (its tools/shop_registry.json, 25 Dec 2026). Water is not an
 *  ingredient in today's recipes; it is here so one that lists it never counts it as something to buy. */
export const BASICS: readonly string[] = ['salt', 'ground black pepper', 'rapeseed oil', 'olive oil', 'water'];
export const isBasic = (shop: string): boolean => BASICS.includes(shop.toLowerCase());

/** A recipe's shop names with their aisles, each once (the first aisle it has), in the order its ingredients list
 *  them: what the import writes into the search row (`shops`), so the search never reads the recipe's page. */
export function shopsOf(body: { ingredients?: unknown }): [string, string][] {
  const out: [string, string][] = [];
  if (!Array.isArray(body.ingredients)) return out;
  for (const i of body.ingredients) {
    const shop = (i as { shop?: unknown })?.shop,
      aisle = (i as { aisle?: unknown })?.aisle;
    if (typeof shop === 'string' && typeof aisle === 'string' && !out.some(([s]) => s === shop))
      out.push([shop, aisle]);
  }
  return out;
}

/** How a recipe stands against what you have (`have`: shop names in lower case): how many of yours it uses, and how
 *  many other things it needs, the basics not counted. A row written before its shop names (an older import) uses
 *  none. */
export function cookCount(row: Pick<RecipeRow, 'shops'>, have: ReadonlySet<string>): { uses: number; more: number } {
  let uses = 0,
    more = 0;
  if (!Array.isArray(row.shops)) return { uses, more };
  for (const s of row.shops) {
    const name = Array.isArray(s) && typeof s[0] === 'string' ? s[0].toLowerCase() : null;
    if (name === null) continue;
    if (have.has(name)) uses++;
    else if (!BASICS.includes(name)) more++;
  }
  return { uses, more };
}
