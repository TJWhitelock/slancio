import { cleanDiet, DEFAULT_DIET, type Diet } from '../../shared/model/diet.ts';
import { NUTRIENTS, type Nutrient } from '../../shared/model/nutrition.ts';
import { ALLERGENS, type Allergen, cleanPrefs } from '../../shared/model/prefs.ts';
import type { Cfg } from '../../shared/model/types.ts';
import { type Done, draft, type Refused, refused } from './planchange.ts';

export { DIET_NAME, DIETS } from '../../shared/model/diet.ts';
/** The plan's diet type now. */
export const dietNow = (cfg: Cfg): Diet => cleanDiet((cfg.settings as { diet?: unknown }).diet) ?? DEFAULT_DIET;

/**
 * Changes the diet type from today (dated: past days keep theirs), with the answers' diet kept the same. Hands back
 * a Done to commit (changes/dated.ts commit()), with Undo. Refuses anything that isn't a diet type.
 */
export function setDiet(cfg: Cfg, diet: Diet, today: string): Done | Refused<'bad-diet'> {
  if (!cleanDiet(diet)) return refused('bad-diet', 'Pick a diet');
  const dr = draft(cfg, () => undefined, today);
  if (cfg.settings.diet !== diet) dr.setting('diet', diet);
  if (cfg.settings.mealPrefs.diet !== diet) dr.setting('mealPrefs', { ...cfg.settings.mealPrefs, diet });
  return dr.done({});
}
/** The meal preferences' answers, with the plan's diet type now (whatever an older copy saved). */
export const answersNow = (cfg: Cfg) => ({ ...cleanPrefs(cfg.settings.mealPrefs), diet: dietNow(cfg) });
/** Saves the allergies (kept with the meal preferences; not dated: recipes read them as they are now), as a Done to commit with Undo. Only the 14 known,
 *  each once. */
export function setAllergens(cfg: Cfg, allergens: readonly Allergen[], today: string): Done {
  const dr = draft(cfg, () => undefined, today),
    next = ALLERGENS.filter((a) => allergens.includes(a));
  if (JSON.stringify(next) !== JSON.stringify(answersNow(cfg).allergens))
    dr.setting('mealPrefs', { ...cleanPrefs(cfg.settings.mealPrefs), allergens: next });
  return dr.done({});
}

/* ----- guidance: short lines only ----- */
/** The months the vitamin D line shows: October to March (nutrition audit 14, 23 Dec). */
export const VIT_D_MONTHS: readonly number[] = [10, 11, 12, 1, 2, 3];
/** The nutrients worth watching on the diet on day `d`. Vitamin D only from October to March. */
export function nutrientsFor(diet: Diet, d: string): { list: readonly Nutrient[] } {
  const vitD = VIT_D_MONTHS.includes(Number(d.slice(5, 7)));
  return { list: NUTRIENTS[diet].filter((x) => vitD || x.k !== 'vitd') };
}
