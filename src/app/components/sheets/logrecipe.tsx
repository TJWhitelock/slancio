// Log it (food rework PR 3, 22 Dec 2026; mockup F2 D-2): the recipe on screen logged to one of today's meals, at the
// size shown, one portion of it. The meal (as many as the eating times: 3 or 4 a day), one line with that portion's
// figures (Track macros only: "Tick it's done" logs a name), a meal logged already said first, then the button. Undo
// is in the toast. Nothing about a day ahead, and nothing kept on the phone.
import { type ReactNode, useState } from 'react';
import { today } from '../../../shared/model/dates.ts';
import { SLOTN } from '../../../shared/model/defaults.ts';
import type { Slot } from '../../../shared/model/types.ts';
import { MEAL_WORDS, RECIPE_WORDS } from '../../../shared/recipes/words.ts';
import * as A from '../../lib/actions.ts';
import { macrosOnDay } from '../../lib/dated.ts';
import { readDay } from '../../lib/docs.ts';
import { gramsText, shownRecipe } from '../../lib/recipepage.ts';
import { caloriesOn, logMeals } from '../../lib/recipes.ts';
import { keptRecipe, recipeLog } from '../../lib/recipestore.ts';
import { RadioGrid } from '../ui.tsx';
import { SheetPage } from './frame.tsx';

export function LogRecipeSheet(p: { code: string; meal: Slot; pct: number }): ReactNode {
  const meals = logMeals(),
    [slot, setSlot] = useState<Slot>(meals.includes(p.meal) ? p.meal : (meals[0] ?? 'dinner'));
  const r = shownRecipe(p.code) ?? keptRecipe(p.code),
    idea = r ? recipeLog(r, p.pct) : null;
  if (!idea)
    return (
      <SheetPage title={RECIPE_WORDS.logIt}>
        <p className="m0">{RECIPE_WORDS.error}</p>
      </SheetPage>
    );
  const t = today(),
    macros = macrosOnDay(t),
    had = readDay(t).meals?.[slot],
    figs = macros
      ? [
          ...(caloriesOn() && !idea.noKcal && !idea.label ? [`${idea.kcal} kcal`] : []),
          // As the page shows it ("51 g"); the log keeps the tenth.
          ...(idea.label ? [] : [`${gramsText('protein', idea.p)} protein`]),
        ]
      : [];
  return (
    <SheetPage title={RECIPE_WORDS.logIt} cancel>
      <h3>{RECIPE_WORDS.meal}</h3>
      <div className="rcsegbox">
        <RadioGrid
          className="seg tap"
          label={RECIPE_WORDS.meal}
          items={meals.map((s) => ({ v: s, l: SLOTN[s] }))}
          value={slot}
          onPick={setSlot}
        />
      </div>
      {figs.length ? (
        <p className="rcsum" role="status">
          <b>
            Today’s {MEAL_WORDS[slot]}: {figs.join(' · ')}
          </b>
        </p>
      ) : null}
      {had?.done ? (
        <div className="callout warn">
          <p>{RECIPE_WORDS.replaces(had.n)}</p>
        </div>
      ) : null}
      <div className="rcshow">
        <button type="button" className="btn" onClick={() => A.logRecipe(slot, idea, macros)}>
          {RECIPE_WORDS.logAs(`today’s ${MEAL_WORDS[slot]}`)}
        </button>
      </div>
    </SheetPage>
  );
}
