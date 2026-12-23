import { cleanDiet, type Diet, legacyDiet } from '../../shared/model/diet.ts';
import { historyOf, versionOn } from '../../shared/model/history.ts';
import { NUTRIENTS, type Nutrient, OILY_FISH_LINE } from '../../shared/model/nutrition.ts';
import { cleanPrefs } from '../../shared/model/prefs.ts';
import type { Cfg } from '../../shared/model/types.ts';
import { type Done, draft, type Refused, refused } from './planchange.ts';

export { DIET_NAME, DIETS } from '../../shared/model/diet.ts';
/** The key in settings.show for the "Meal suggestions" switch. */
export const SUGGESTIONS = 'mealIdeas';

/** The plan's diet type now (a plan held in memory before it was ever cleaned reads as an old plan would). */
export const dietNow = (cfg: Cfg): Diet =>
  cleanDiet((cfg.settings as { diet?: unknown }).diet) ?? legacyDiet(cfg.settings.mealPrefs?.diet);
/** The diet type in effect on a date: past days keep the one they had. */
export const dietOn = (cfg: Cfg, d: string): Diet =>
  historyOf(cfg) ? (cleanDiet((versionOn(cfg, d).settings as { diet?: unknown }).diet) ?? dietNow(cfg)) : dietNow(cfg);
/** Whether meal suggestions show on a date (on unless switched off). Read for every meal row, so a plan with no
 *  history reads it straight from the plan. */
export const suggestionsOn = (cfg: Cfg, d: string): boolean =>
  (historyOf(cfg) ? versionOn(cfg, d).settings.show : cfg.settings.show)?.[SUGGESTIONS] !== false;

/**
 * Changes the diet type from today (dated: past days keep theirs), with the answers' diet kept the same. Hands back
 * a Done to commit (changes/dated.ts commit()), with Undo. The ideas then follow the new diet from today: call
 * ideas.ts freshIdeas() after committing, as saving the meal preferences does. Pins that no longer fit are kept and
 * flagged (mealweek.ts pinFlags), never deleted. Refuses anything that isn't a diet type.
 */
export function setDiet(cfg: Cfg, diet: Diet, today: string): Done | Refused<'bad-diet'> {
  if (!cleanDiet(diet)) return refused('bad-diet', 'Pick a diet');
  const dr = draft(cfg, () => undefined, today);
  if (cfg.settings.diet !== diet) dr.setting('diet', diet);
  if (cfg.settings.mealPrefs.diet !== diet) dr.setting('mealPrefs', { ...cfg.settings.mealPrefs, diet });
  return dr.done({});
}
/** Switches meal suggestions on or off from today (dated with the other rows shown), with Undo. */
export function setSuggestions(cfg: Cfg, on: boolean, today: string): Done {
  const dr = draft(cfg, () => undefined, today);
  if ((cfg.settings.show[SUGGESTIONS] !== false) !== on) {
    const show = { ...cfg.settings.show };
    if (on) delete show[SUGGESTIONS];
    else show[SUGGESTIONS] = false;
    dr.setting('show', show);
  }
  return dr.done({});
}
/** The answers to suggest weeks of meals from, with the plan's diet type now (whatever an older copy saved). */
export const answersNow = (cfg: Cfg) => ({ ...cleanPrefs(cfg.settings.mealPrefs), diet: dietNow(cfg) });

/* ----- guidance: proposals and short lines only ----- */
/** The months the vitamin D line shows: October to March (nutrition audit 14, 23 Dec). */
export const VIT_D_MONTHS: readonly number[] = [10, 11, 12, 1, 2, 3];
/** The nutrients worth watching on the diet on day `d`, and the oily fish line where fish is eaten. Vitamin D only from
 *  October to March. */
export function nutrientsFor(diet: Diet, d: string): { list: readonly Nutrient[]; fishLine: string | null } {
  const vitD = VIT_D_MONTHS.includes(Number(d.slice(5, 7)));
  return {
    list: NUTRIENTS[diet].filter((x) => vitD || x.k !== 'vitd'),
    fishLine: diet === 'any' || diet === 'pescatarian' ? OILY_FISH_LINE : null,
  };
}
