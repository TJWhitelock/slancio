// Sheets for food on the day on screen: logging a meal (a recent meal, or typed), extra food, MyFitnessPal totals.
import { useState, type ReactNode } from 'react';
import { fmtD, num, today } from '../../../shared/model/dates.ts';
import { SLOTN } from '../../../shared/model/defaults.ts';
import { ALLERGEN_NAME, ALLERGENS, type Allergen } from '../../../shared/model/prefs.ts';
import { FOOD_TAGS, type FoodTag, ownTags } from '../../../shared/model/diet.ts';
import type { Slot } from '../../../shared/model/types.ts';
import * as A from '../../lib/actions.ts';
import { cfg, readDay } from '../../lib/docs.ts';
import { isFrozen, macrosOnDay } from '../../lib/dated.ts';
import { aimLine, aimsOn } from '../../lib/aims.ts';
import { addedRecipe } from '../../lib/ideas.ts';
import { recentMeals } from '../../lib/mealweek.ts';
import { ideaMacros } from '../../lib/eat.ts';
import { openRecipe, openSheet, ui } from '../../lib/ui.ts';
import { MEAL_WORDS, RECIPE_WORDS } from '../../../shared/recipes/words.ts';
import { Input, RowBtn } from '../ui.tsx';
import { TimeField } from '../pickers.tsx';
import { SheetPage } from './frame.tsx';
import { MacroFields, macroNums, macroText } from './parts.tsx';

/**
 * A meal's sheet (food rework, 22 Dec): log what you had. Its aim at the top (Track macros), one of the meals logged
 * lately, or type it (numbers optional). A recipe added to the day before the rework still opens from here until its
 * day has passed. Nothing is logged unless one of these is picked, and a day still to come can only be looked at.
 */
export function MealSheet({ slot: sl }: { slot: Slot }): ReactNode {
  const d = ui.date,
    m = readDay(d).meals?.[sl],
    logged = m?.done ? m : null,
    later = d > today(),
    kcal = cfg().settings.track.kcal,
    // With "Tick it's done" (18 Dec) no macros here: a meal is its name.
    on = macrosOnDay(d),
    macros = (x: { kcal: number; p: number }): string =>
      on ? `${kcal ? `${x.kcal} kcal · ` : ''}${x.p} g protein` : '',
    aim = !logged && d >= today() && !isFrozen(d) ? aimsOn(d, sl) : null,
    idea = logged ? null : addedRecipe(d, sl),
    recent = later || logged ? [] : recentMeals(readDay, d);
  return (
    <SheetPage title={SLOTN[sl]} done size="full">
      {logged ? (
        <>
          <p className="m0">
            Logged: <b>{logged.n}</b>
          </p>
          {/* Phase L3: meals have no set time; ticking one notes when it was had, which can be changed here. */}
          {later ? null : (
            <TimeField
              label="When did you have it?"
              value={logged.at ?? ''}
              onChange={(v) => A.setMealTime(sl, v)}
              lazy
            />
          )}
          <div className="list">
            <RowBtn title="Change what you had" chevron onClick={() => openSheet({ k: 'ate', slot: sl })} />
            <RowBtn title="Not had after all" bad onClick={() => A.unlogMeal(sl)} />
          </div>
        </>
      ) : (
        <>
          {aim ? (
            <p className="m0 num">
              <b>{aimLine(aim)}</b>
            </p>
          ) : null}
          {/* P5 (21 Dec): a recipe added to the day opens its page, at the size and portions added. */}
          {idea?.rec ? (
            <div className="list">
              <RowBtn
                title={RECIPE_WORDS.see}
                meta={
                  on
                    ? `${idea.label || idea.noKcal ? ideaMacros(idea, kcal) : `${kcal ? `${idea.kcal} kcal · ` : ''}${idea.p} g protein`}, ${RECIPE_WORDS.seeSized(MEAL_WORDS[sl])}`
                    : `${RECIPE_WORDS.seeSized(MEAL_WORDS[sl]).replace(/^s/, 'S')}`
                }
                chevron
                onClick={() => {
                  const rec = idea.rec;
                  if (rec) openRecipe({ code: rec.code, meal: sl, pct: rec.pct, portions: rec.portions });
                }}
              />
            </div>
          ) : null}
          {recent.length ? (
            <>
              <h3>Recent</h3>
              <div className="list">
                {recent.map((x) => (
                  <RowBtn key={x.n} title={x.n} meta={macros(x) || undefined} onClick={() => A.logRecent(sl, x)} />
                ))}
              </div>
            </>
          ) : null}
          {later ? null : (
            <div className="list">
              <RowBtn title="Type what you had" chevron onClick={() => openSheet({ k: 'ate', slot: sl })} />
            </div>
          )}
        </>
      )}
    </SheetPage>
  );
}

/** Allergen ticks for one of the person's own meals, and an explicit "Contains none of these" (Phase I, r7 #2): the
 *  ticks add to what its name suggests; only "none", with nothing ticked, turns that check off. */
export function AllergenTicks(p: {
  on: Allergen[];
  none: boolean;
  set: (on: Allergen[], none: boolean) => void;
}): ReactNode {
  return (
    <fieldset className="opts allergens">
      <legend>Allergens in it</legend>
      <div className="chips wrap">
        {ALLERGENS.map((a) => (
          <button
            key={a}
            type="button"
            className={`chip${p.on.includes(a) ? ' on' : ''}`}
            aria-pressed={p.on.includes(a)}
            onClick={() => p.set(p.on.includes(a) ? p.on.filter((x) => x !== a) : [...p.on, a], false)}
          >
            {ALLERGEN_NAME[a]}
          </button>
        ))}
      </div>
      <label className="row cbx">
        <span className="lbl">
          <span className="what">Contains none of these</span>
        </span>
        <input
          type="checkbox"
          checked={p.none && !p.on.length}
          onChange={(e) => p.set(e.target.checked ? [] : p.on, e.target.checked)}
        />
      </label>
      <small>
        Used to keep it out of ideas for anyone with that allergy. Leave them all unticked if you're not sure.
      </small>
    </fieldset>
  );
}

/** The tags in plain words, for the ticks. */
const HAS_NAME: Record<FoodTag, string> = {
  meat: 'Meat',
  poultry: 'Poultry',
  fish: 'Fish',
  shellfish: 'Shellfish',
  egg: 'Eggs',
  dairy: 'Dairy',
  honey: 'Honey',
  gelatine: 'Gelatine',
};
/**
 * "What's in it" for one of the person's own meals (Phase L6): meat, fish, eggs, dairy and the rest, so its ideas follow
 * the diet. `on` is what was ticked, or null when nothing has been: then the ticks show what its name suggests and
 * nothing is stored, so the name keeps being read. L6ui r1: they show exactly what the ideas use (ownTags), so the
 * allergens ticked below count too (Milk is Dairy) and "Contains none of these" takes no dairy or egg from the name.
 */
export function HasTicks(p: {
  n: string;
  on: FoodTag[] | null;
  allergens: Allergen[];
  none: boolean;
  set: (v: FoodTag[]) => void;
}): ReactNode {
  const shown = ownTags({ n: p.n, allergens: p.allergens, none: p.none, has: p.on ?? undefined });
  return (
    <fieldset className="opts allergens">
      <legend>What's in it</legend>
      <div className="chips wrap">
        {FOOD_TAGS.map((t) => (
          <button
            key={t}
            type="button"
            className={`chip tap${shown.includes(t) ? ' on' : ''}`}
            aria-pressed={shown.includes(t)}
            onClick={() => p.set(shown.includes(t) ? shown.filter((x) => x !== t) : [...shown, t])}
          >
            {HAS_NAME[t]}
          </button>
        ))}
      </div>
      <small>
        {p.on ? 'Meal ideas use these to follow your diet.' : 'Ticked from its name. Change any that are wrong.'}
      </small>
    </fieldset>
  );
}

export function MfpSheet(): ReactNode {
  const cur = readDay(ui.date).mfp;
  const [v, setV] = useState(macroText(cur ?? {}));
  return (
    <SheetPage title="The day’s totals" save={{ l: 'Save', on: () => A.saveMfp(macroNums(v)) }} size="full">
      <small>
        Copy them from MyFitnessPal or another tracker, or add them up. They count for {fmtD(ui.date)} in place of its
        meals.
      </small>
      <MacroFields v={v} set={setV} />
      {cur ? (
        <button type="button" className="btn text bad" onClick={A.clearMfp}>
          Clear totals
        </button>
      ) : null}
    </SheetPage>
  );
}

/** "Type what you had": the name, and the numbers if known (left blank, the day's totals say they are an estimate).
 *  Food rework (22 Dec): no "Keep it as one of my options" any more (the options only fed the ideas). */
export function AteSheet({ slot: sl }: { slot: Slot }): ReactNode {
  const cur = readDay(ui.date).meals?.[sl],
    m = cur?.done ? cur : undefined;
  const [n, setN] = useState(m?.n ?? ''),
    [v, setV] = useState(macroText(m && !m.nomac ? m : {}));
  return (
    <SheetPage
      title="What you had"
      save={{
        l: 'Save',
        on: () => A.logAte(sl, { n, ...macroNums(v) }),
      }}
      size="full"
    >
      <p className="over">{SLOTN[sl]}</p>
      <Input label="What you ate" value={n} onChange={setN} placeholder="e.g. Pesto pasta with halloumi" />
      {/* Macros only with Track macros (18 Dec). */}
      {macrosOnDay(ui.date) ? (
        <>
          <h3>Macros</h3>
          <small>If you know them.</small>
          <MacroFields v={v} set={setV} />
        </>
      ) : null}
    </SheetPage>
  );
}

export function FoodSheet(): ReactNode {
  const [n, setN] = useState(''),
    [k, setK] = useState(''),
    [p, setP] = useState('');
  return (
    <SheetPage title="Add food" save={{ l: 'Add', on: () => A.addFood(n, num(k), num(p)) }}>
      <Input label="What was it" value={n} onChange={setN} placeholder="e.g. latte, restaurant meal" />
      {/* Calories and protein only with Track macros (18 Dec): with "Tick it's done" a name is all. */}
      {macrosOnDay(ui.date) ? (
        <div className="grid2">
          {cfg().settings.track.kcal ? (
            <Input type="number" label="Calories" value={k} onChange={setK} mode="numeric" />
          ) : null}
          <Input type="number" label="Protein (g)" value={p} onChange={setP} mode="numeric" />
        </div>
      ) : null}
    </SheetPage>
  );
}
