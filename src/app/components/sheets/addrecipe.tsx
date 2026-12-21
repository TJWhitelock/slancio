// Add to a day (P5, 21 Dec 2026; the approved mockup, screen 4): the recipe on screen, at the size and portions shown,
// added as a meal's idea on a day from today to six days on. The day, the meal, one line with that meal's figures for
// one portion, and what it would replace, said before adding: a meal logged already (the log stays; the recipe becomes
// the idea only), a pinned favourite (for that day only), another recipe, or eating out. Then back on Meal ideas with
// Undo. Nothing is logged, days gone by never change, and Today gains nothing new.
import { type ReactNode, useState } from 'react';
import { addD, dayFull, dayName, dow, today } from '../../../shared/model/dates.ts';
import { SLOTN, SLOTS } from '../../../shared/model/defaults.ts';
import type { Slot } from '../../../shared/model/types.ts';
import { MEAL_WORDS, RECIPE_WORDS } from '../../../shared/recipes/words.ts';
import * as A from '../../lib/actions.ts';
import { cfg, readDay } from '../../lib/docs.ts';
import { mealIdeas } from '../../lib/ideas.ts';
import { recipeConflict } from '../../lib/mealweek.ts';
import { caloriesOn } from '../../lib/recipes.ts';
import { shownRecipe, sizeByPct } from '../../lib/recipepage.ts';
import { keptRecipe } from '../../lib/recipestore.ts';
import { RadioGrid } from '../ui.tsx';
import { SheetPage } from './frame.tsx';

/** "today’s dinner", "Tuesday’s dinner". */
export function whenWords(d: string, slot: Slot): string {
  return `${d === today() ? 'today’s' : `${dayFull(dow(d))}’s`} ${MEAL_WORDS[slot]}`;
}
const g = (x: number | null): string => String(Math.round((x ?? 0) * 10) / 10);

export function AddRecipeSheet(p: { code: string; meal: Slot; pct: number; portions: 1 | 2 | 4 }): ReactNode {
  const r = shownRecipe(p.code) ?? keptRecipe(p.code),
    size = r ? sizeByPct(r, p.pct) : null,
    days = Array.from({ length: 7 }, (_, i) => addD(today(), i));
  const [d, setD] = useState(days[0] ?? today()),
    [slot, setSlot] = useState<Slot>(p.meal);
  if (!r || !size)
    return (
      <SheetPage title={RECIPE_WORDS.add}>
        <p className="m0">{RECIPE_WORDS.error}</p>
      </SheetPage>
    );
  const m = mealIdeas(),
    clash = recipeConflict(cfg(), m.prefs, readDay, m.st, d, slot),
    isToday = d === today(),
    dayWord = isToday ? 'today' : dayFull(dow(d)),
    when = whenWords(d, slot),
    head = `${isToday ? 'Today’s' : dayFull(dow(d))} ${MEAL_WORDS[slot]}`,
    figs = [...(caloriesOn() && size.kcal !== null ? [`${size.kcal} kcal`] : []), `${g(size.protein)} g protein`];
  return (
    <SheetPage title={RECIPE_WORDS.add} cancel size="full">
      <h3>{RECIPE_WORDS.day}</h3>
      <RadioGrid
        label={RECIPE_WORDS.day}
        wrap
        className="chips rcdays"
        items={days.map((x, i) => ({
          v: x,
          l: `${i === 0 ? RECIPE_WORDS.today : dayName(dow(x))}\n${i === 0 ? `${dayName(dow(x))} ` : ''}${Number(x.slice(8))}`,
          aria: `${i === 0 ? 'Today, ' : ''}${dayFull(dow(x))} ${Number(x.slice(8))}`,
        }))}
        value={d}
        onPick={setD}
      />
      <h3>{RECIPE_WORDS.meal}</h3>
      <div className="rcsegbox">
        <RadioGrid
          className="seg tap"
          label={RECIPE_WORDS.meal}
          items={SLOTS.map((s) => ({ v: s, l: SLOTN[s] }))}
          value={slot}
          onPick={setSlot}
        />
      </div>
      <p className="rcsum" role="status">
        <b>
          {head}: {figs.join(' · ')}
        </b>
      </p>
      {clash ? (
        <div className="callout warn">
          <p>
            <b>
              {clash.k === 'logged'
                ? RECIPE_WORDS.logged
                : clash.k === 'pin'
                  ? RECIPE_WORDS.pin
                  : clash.k === 'recipe'
                    ? RECIPE_WORDS.recipe
                    : RECIPE_WORDS.out}
            </b>
          </p>
          <p>
            {clash.k === 'logged'
              ? RECIPE_WORDS.loggedLine(MEAL_WORDS[slot], isToday ? 'today' : `on ${dayWord}`, clash.n)
              : clash.k === 'out'
                ? RECIPE_WORDS.outOnly(dayWord)
                : RECIPE_WORDS.onlyThis(clash.n, isToday ? 'day' : dayWord)}
          </p>
        </div>
      ) : null}
      <div className="rcshow">
        <button
          type="button"
          className="btn"
          onClick={() => A.addRecipeToDay(d, slot, { code: r.code, pct: size.pct, portions: p.portions }, r, when)}
        >
          {RECIPE_WORDS.addTo(when)}
        </button>
      </div>
    </SheetPage>
  );
}
