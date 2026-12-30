// Log it (food rework PR 3, 22 Dec 2026; mockup F2 D-2): the recipe on screen logged today, at the size shown, one
// portion of it. Meal by meal: the meal (today's meals: as many as the eating times, 3 to 6), one line with that portion's
// figures (macros only: "Tick meals" logs a name), a meal logged already said first, then the button. With
// macros counted by the day's totals (Enter the day’s totals, or totals entered): no meal to pick, what it adds
// to today's totals, then the button. Undo is in the toast. Nothing about a day ahead, and nothing kept on the phone.
import { type ReactNode, useReducer, useState } from 'react';
import { today } from '../../../shared/model/dates.ts';
import { slotName } from '../../../shared/model/defaults.ts';
import type { DaySlot } from '../../../shared/model/types.ts';
import { RECIPE_WORDS } from '../../../shared/recipes/words.ts';
import * as A from '../../lib/actions.ts';
import { blocksFor, macrosOnDay, withOwnSleep } from '../../lib/dated.ts';
import { readDay } from '../../lib/docs.ts';
import { macroBy } from '../../lib/macroby.ts';
import { mealWindows } from '../../lib/mealtimes.ts';
import { gramsText, shownRecipe } from '../../lib/recipepage.ts';
import { caloriesOn, logMeals, startSlot } from '../../lib/recipes.ts';
import { recipeLog, totalsAdd } from '../../lib/recipelog.ts';
import { RadioGrid } from '../ui.tsx';
import { SheetPage } from './frame.tsx';

/** "dinner", "morning snack": the meal's name in a sentence. */
const mealWord = (s: DaySlot, day: readonly DaySlot[]): string => slotName(s, day).toLowerCase();

export function LogRecipeSheet(p: { code: string; meal: DaySlot; pct: number }): ReactNode {
  const meals = logMeals(),
    [slot, setSlot] = useState<DaySlot>(() =>
      startSlot(meals, p.meal, new Date(), mealWindows(withOwnSleep(today(), blocksFor(today()).base))),
    ),
    // Drawn again when the meal it would replace changed while the sheet was open (past midnight, or another phone).
    [, redraw] = useReducer((n: number) => n + 1, 0);
  const r = shownRecipe(p.code),
    portion = r ? recipeLog(r, p.pct) : null;
  if (!portion)
    return (
      <SheetPage title={RECIPE_WORDS.logIt}>
        <p className="m0">{RECIPE_WORDS.error}</p>
      </SheetPage>
    );
  const t = today(),
    macros = macrosOnDay(t),
    totals = macros && macroBy(t) === 'day';
  if (totals) {
    const a = totalsAdd(portion),
      figs = [
        ...(caloriesOn() && a.kcal != null ? [`${a.kcal} kcal`] : []),
        ...(a.p != null ? [`${a.p} g protein`] : []),
        ...(a.c != null ? [`carbs ${a.c} g`] : []),
        ...(a.f != null ? [`fat ${a.f} g`] : []),
      ];
    return (
      <SheetPage title={RECIPE_WORDS.logIt} cancel>
        {figs.length ? (
          <p className="rcsum" role="status">
            <b>{RECIPE_WORDS.adds(figs.join(' · '))}</b>
          </p>
        ) : null}
        <div className="rcshow">
          <button type="button" className="btn" onClick={() => A.logRecipe(slot, portion, null, p.code, r?.body.meal)}>
            {RECIPE_WORDS.addTotals}
          </button>
        </div>
      </SheetPage>
    );
  }
  const had = readDay(t).meals?.[slot],
    shown = had?.done ? had.n : null,
    figs = macros
      ? [
          ...(caloriesOn() && !portion.noKcal && !portion.label ? [`${portion.kcal} kcal`] : []),
          // As the page shows it ("51 g"); the log keeps the tenth.
          ...(portion.label ? [] : [`${gramsText('protein', portion.p)} protein`]),
        ]
      : [];
  return (
    <SheetPage title={RECIPE_WORDS.logIt} cancel>
      <h3>{RECIPE_WORDS.meal}</h3>
      <div className="rcsegbox">
        <RadioGrid
          className="seg tap"
          label={RECIPE_WORDS.meal}
          items={meals.map((s) => ({ v: s, l: slotName(s, meals) }))}
          {...(meals.length > 4 ? { cols: 2 } : {})}
          value={slot}
          onPick={setSlot}
        />
      </div>
      {figs.length ? (
        <p className="rcsum" role="status">
          <b>
            Today’s {mealWord(slot, meals)}: {figs.join(' · ')}
          </b>
        </p>
      ) : null}
      {/* A meal ticked with no name (Had it) loses nothing to a recipe: no warning. */}
      {shown ? (
        <div className="callout warn">
          <p>{RECIPE_WORDS.replaces(shown)}</p>
        </div>
      ) : null}
      <div className="rcshow">
        <button
          type="button"
          className="btn"
          onClick={() => {
            // Checked again as it logs: a meal it would replace that this sheet didn't name stops it, and is said.
            if (!A.logRecipe(slot, portion, shown, p.code, r?.body.meal)) redraw();
          }}
        >
          {RECIPE_WORDS.logAs(`today’s ${mealWord(slot, meals)}`)}
        </button>
      </div>
    </SheetPage>
  );
}
