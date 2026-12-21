// Sheets for food on the day on screen: logging a meal (its idea, a recent meal, or typed), extra food, MyFitnessPal
// totals.
import { useState, type ReactNode } from 'react';
import { addD, fmtD, num, today } from '../../../shared/model/dates.ts';
import { SLOTN } from '../../../shared/model/defaults.ts';
import { ALLERGEN_NAME, ALLERGENS, type Allergen } from '../../../shared/model/prefs.ts';
import { FOOD_TAGS, type FoodTag, ownTags } from '../../../shared/model/diet.ts';
import type { Slot } from '../../../shared/model/types.ts';
import * as A from '../../lib/actions.ts';
import { cfg, readDay } from '../../lib/docs.ts';
import { macrosOnDay } from '../../lib/dated.ts';
import { mealIdeas, rowFor } from '../../lib/ideas.ts';
import { recentMeals } from '../../lib/mealweek.ts';
import { ideaMacros } from '../../lib/eat.ts';
import { go, openRecipe, openSheet, setUi, ui } from '../../lib/ui.ts';
import { MEAL_WORDS, RECIPE_WORDS } from '../../../shared/recipes/words.ts';
import { Input, RowBtn } from '../ui.tsx';
import { TimeField } from '../pickers.tsx';
import { SheetPage } from './frame.tsx';
import { MacroFields, macroNums, macroText } from './parts.tsx';

/** Whether day `d` is one whose meal ideas can be changed: today to six days on. */
const inWindow = (d: string): boolean => d >= today() && d <= addD(today(), 6);

/**
 * A meal's sheet (Phase I, meals as ideas): log what you had. "I had the idea" in one tap, one of the meals logged
 * lately, or type it (numbers optional). "Eating out" for the day, or back to eating in. Nothing is logged unless one
 * of these is picked, and a day still to come is only planned.
 */
export function MealSheet({ slot: sl }: { slot: Slot }): ReactNode {
  const d = ui.date,
    m = mealIdeas(),
    row = rowFor(d, sl, m),
    noun = SLOTN[sl].toLowerCase(),
    later = d > today(),
    kcal = cfg().settings.track.kcal,
    // With "Tick it's done" (18 Dec) no macros here: a meal is its name.
    on = macrosOnDay(d),
    macros = (x: { kcal: number; p: number }): string =>
      on ? `${kcal ? `${x.kcal} kcal · ` : ''}${x.p} g protein` : '';
  const idea = row.idea,
    recent = later || row.logged ? [] : recentMeals(readDay, d).filter((x) => x.n !== idea?.n);
  return (
    <SheetPage title={SLOTN[sl]} done size="full">
      {row.logged ? (
        <>
          <p className="m0">
            Logged: <b>{row.logged.n}</b>
          </p>
          {/* Phase L3: meals have no set time; ticking one notes when it was had, which can be changed here. */}
          {later ? null : (
            <TimeField
              label="When did you have it?"
              value={row.logged.at ?? ''}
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
          {idea ? (
            later ? (
              <p className="m0">{idea.out ? 'Eating out.' : `Idea: ${idea.n}.`} You can log it on the day.</p>
            ) : (
              <button type="button" className="btn wide" onClick={() => A.logIdea(sl, idea)}>
                {idea.out ? 'I ate out' : 'I had the idea'}
                {idea.out ? null : <small className="btnsub">{idea.n}</small>}
              </button>
            )
          ) : null}
          {on && idea && !idea.out && !idea.rec ? <small className="num">{ideaMacros(idea, kcal)}</small> : null}
          {idea?.note ? <small>{idea.note}</small> : null}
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
          {/* Eating out only picks the ideas: none while meal suggestions are off (Phase L6). */}
          {inWindow(d) && !('quiet' in row) ? (
            <div className="list">
              {idea?.out ? (
                <RowBtn
                  title={d === today() ? 'Eating in today' : 'Eating in that day'}
                  onClick={() => A.eatingOut(d, sl, false)}
                />
              ) : (
                <RowBtn
                  title={d === today() ? 'Eating out today' : 'Eating out that day'}
                  meta="Nothing is logged until you say so"
                  onClick={() => A.eatingOut(d, sl, true)}
                />
              )}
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
      <div className="list">
        <RowBtn
          title={`Edit ${noun} options…`}
          chevron
          onClick={() => {
            setUi({ editingSlot: sl, sheet: null });
            go('more', 'meals');
          }}
        />
      </div>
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
 *  It can be kept as one of the meal's options, with its allergens. */
export function AteSheet({ slot: sl }: { slot: Slot }): ReactNode {
  const cur = readDay(ui.date).meals?.[sl],
    m = cur?.done ? cur : undefined;
  const [n, setN] = useState(m?.n ?? ''),
    [v, setV] = useState(macroText(m && !m.nomac ? m : {})),
    [keep, setKeep] = useState(false),
    [al, setAl] = useState<{ on: Allergen[]; none: boolean }>({ on: [], none: false }),
    [has, setHas] = useState<FoodTag[] | null>(null);
  return (
    <SheetPage
      title="What you had"
      save={{
        l: 'Save',
        on: () =>
          A.logAte(sl, {
            n,
            ...macroNums(v),
            keep,
            ...(keep ? { allergens: al.on, none: al.none, ...(has ? { has } : {}) } : {}),
          }),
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
      <label className="row cbx">
        <span className="lbl">
          <span className="what">Keep it as one of my {SLOTN[sl].toLowerCase()} options</span>
        </span>
        <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
      </label>
      {keep ? (
        <>
          <HasTicks n={n} on={has} allergens={al.on} none={al.none} set={setHas} />
          <AllergenTicks on={al.on} none={al.none} set={(on, none) => setAl({ on, none })} />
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
