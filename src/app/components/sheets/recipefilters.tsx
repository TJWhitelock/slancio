// The Recipes list's Filters sheet (P4, 21 Dec 2026; the approved mockup, screen 2; the cookbook pass, 23 Dec): Cuisine
// (the cuisines the meal has, the big four first, More… past 8; owner, 23 Dec); Ready in;
// Diet (Vegetarian, Vegan: only those that narrow the diet in Settings); at least or at most of each nutrient for your
// portion; Equipment (Microwave only, No-cook) and Keeps (Freezes, Packed lunch); Before training (once the live
// recipes have one); the three switches, for this list only
// (they start from Settings › Nutrition and never change it); and diet and allergies, shown when there are any, always
// on and not switchable here. The meal is on the list itself. Nothing applies until "Show N", which says how many
// recipes it will show; Cancel leaves everything as it was. Clear takes the filters off, the switches too.
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { DIET_NAME } from '../../../shared/model/diet.ts';
import { FOOD_SWITCHES } from '../../../shared/model/foodprefs.ts';
import { mealsOffered, type NutrientFilter } from '../../../shared/recipes/rules.ts';
import { FILTER_WORDS, LIST_WORDS, MEAL_WORDS, NUTRIENT_WORDS, SWITCH_WORDS } from '../../../shared/recipes/words.ts';
import { timesNow } from '../../lib/foodprefs.ts';
import { fuelLive } from '../../lib/recipestatus.ts';
import { CUISINES, type Cuisine } from '../../../shared/recipes/browse.ts';
import {
  aimNow,
  clearedFilters,
  cuisineOrder,
  dietChoices,
  FILTER_NUTRIENTS,
  type FilterNutrient,
  keptCuisines,
  type ListFilters,
  listFilters,
  listQuery,
  listSwitches,
  READY_CHOICES,
  type ReadyIn,
  searchBody,
  searchRecipes,
  setListFilters,
} from '../../lib/recipes.ts';
import { closeSheet } from '../../lib/ui.ts';
import { dietAlways, nutrientText } from '../../views/Recipes.tsx';
import { Switch } from '../../views/settings/parts.tsx';
import { RadioGrid, RowBtn } from '../ui.tsx';
import { SheetPage, Step } from './frame.tsx';

type Mode = 'any' | 'least' | 'most';
/** How many cuisines show before More…. */
const CUISINES_SHOWN = 8;

/** One nutrient's step: Any, At least or At most, and the figure. */
function NutrientStep(p: {
  k: FilterNutrient;
  f: NutrientFilter | undefined;
  set: (f: NutrientFilter | null) => void;
}) {
  const [mode, setMode] = useState<Mode>(p.f ? (p.f.atLeast !== undefined ? 'least' : 'most') : 'any'),
    [text, setText] = useState(p.f ? String(p.f.atLeast ?? p.f.atMost ?? '') : ''),
    unit = p.k === 'kcal' ? 'kcal' : 'g',
    places = p.k === 'kcal' ? 0 : p.k === 'salt' ? 2 : 1;
  const apply = (m: Mode, t: string): void => {
    const v = Number(t.replace(',', '.'));
    if (m === 'any') p.set(null);
    else if (t.trim() && Number.isFinite(v) && v >= 0 && v <= (p.k === 'kcal' ? 5000 : 500)) {
      const r = Math.round(v * 10 ** places) / 10 ** places;
      p.set(m === 'least' ? { key: p.k, atLeast: r } : { key: p.k, atMost: r });
    }
  };
  return (
    <>
      <RadioGrid
        className="seg tap"
        label={NUTRIENT_WORDS[p.k]}
        items={[
          { v: 'any', l: LIST_WORDS.any },
          { v: 'least', l: FILTER_WORDS.atLeast },
          { v: 'most', l: FILTER_WORDS.atMost },
        ]}
        value={mode}
        onPick={(m) => {
          setMode(m);
          apply(m, text);
        }}
      />
      {mode === 'any' ? null : (
        <label className="f">
          <span>
            {mode === 'least' ? FILTER_WORDS.atLeast : FILTER_WORDS.atMost} ({unit})
          </span>
          <input
            type="text"
            inputMode={places ? 'decimal' : 'numeric'}
            autoComplete="off"
            maxLength={7}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              apply(mode, e.target.value);
            }}
          />
        </label>
      )}
    </>
  );
}

export function RecipeFiltersSheet(): ReactNode {
  const [d, setD] = useState<ListFilters>(() => listFilters()),
    [step, setStep] = useState<FilterNutrient | null>(null),
    [n, setN] = useState<number | null>(null),
    // The cuisines offered (with a recipe under the other filters): the list's answer for what it shows now (none while
    // it is still asking, so another meal's never show), then the sheet's own answer's.
    [avail, setAvail] = useState<Cuisine[]>(() => keptCuisines(JSON.stringify(searchBody(listFilters(), listQuery())))),
    // Picked when the sheet opened, or tapped since: they stay until it closes, so a chip never goes from under the
    // finger or the keyboard focus.
    [touched, setTouched] = useState<Cuisine[]>(() => listFilters().cuisines),
    [allCuisines, setAllCuisines] = useState(false),
    focusCuisine = useRef<Cuisine | null>(null),
    cuisineGroup = useRef<HTMLDivElement>(null);
  const offered = mealsOffered(timesNow()),
    meal = offered.includes(d.meal) ? d.meal : (offered[0] ?? 'dinner'),
    draft = { ...d, meal },
    sw = listSwitches(d),
    always = dietAlways(),
    diets = dietChoices(),
    key = JSON.stringify(searchBody(draft, listQuery()));
  // How many it will show, asked again a moment after each change.
  useEffect(() => {
    const stop = new AbortController();
    setN(null);
    const t = setTimeout(async () => {
      const r = await searchRecipes(JSON.parse(key), stop.signal);
      if (!stop.signal.aborted && r.k === 'ok') {
        setN(r.a.matched);
        setAvail(r.a.cuisines);
      }
    }, 200);
    return () => {
      clearTimeout(t);
      stop.abort();
    };
  }, [key]);
  const nf = (k: FilterNutrient): NutrientFilter | undefined => d.nutrients.find((x) => x.key === k);
  const setNutrient = (k: FilterNutrient, f: NutrientFilter | null): void =>
    setD((x) => ({ ...x, nutrients: [...x.nutrients.filter((y) => y.key !== k), ...(f ? [f] : [])] }));
  const show = (): void => {
    setListFilters(draft);
    closeSheet();
  };
  const asWritten = aimNow(meal).by === 'none';
  // Cuisine (owner, 23 Dec): the big four first, then the rest by name; past 8, More… shows the rest. One picked
  // that the meal no longer has stays, so it can be taken off.
  const cuisines = cuisineOrder([...new Set([...avail, ...touched, ...d.cuisines])]),
    shownCuisines =
      allCuisines || cuisines.length <= CUISINES_SHOWN
        ? cuisines
        : cuisines.filter((c, i) => i < CUISINES_SHOWN || touched.includes(c) || d.cuisines.includes(c));
  // More…: the keyboard and screen reader go on to the first cuisine it showed.
  useEffect(() => {
    const c = focusCuisine.current;
    if (!c || !allCuisines) return;
    focusCuisine.current = null;
    cuisineGroup.current?.querySelector<HTMLButtonElement>(`[data-cuisine="${c}"]`)?.focus();
  }, [allCuisines]);
  return (
    <SheetPage
      title={FILTER_WORDS.title}
      size="full"
      save={{ l: 'Clear', on: () => setD({ ...clearedFilters(meal), family: d.family }) }}
    >
      {cuisines.length ? (
        <>
          <h3 id="rf-cuisine">{FILTER_WORDS.cuisine}</h3>
          <div className="chips tap" role="group" aria-labelledby="rf-cuisine" ref={cuisineGroup}>
            {shownCuisines.map((c) => (
              <button
                type="button"
                key={c}
                data-cuisine={c}
                className={`chip${d.cuisines.includes(c) ? ' on' : ''}`}
                aria-pressed={d.cuisines.includes(c)}
                onClick={() => {
                  setTouched((t) => (t.includes(c) ? t : [...t, c]));
                  setD((x) => ({
                    ...x,
                    cuisines: x.cuisines.includes(c) ? x.cuisines.filter((y) => y !== c) : [...x.cuisines, c],
                  }));
                }}
              >
                {CUISINES[c]}
              </button>
            ))}
            {shownCuisines.length < cuisines.length ? (
              <button
                type="button"
                className="chip"
                onClick={() => {
                  focusCuisine.current = cuisines.find((c) => !shownCuisines.includes(c)) ?? null;
                  setAllCuisines(true);
                }}
              >
                {FILTER_WORDS.more}
              </button>
            ) : null}
          </div>
        </>
      ) : null}
      <h3>{FILTER_WORDS.readyIn}</h3>
      <div className="rcsegbox">
        <RadioGrid
          className="seg tap"
          label={FILTER_WORDS.readyIn}
          items={[...READY_CHOICES.map((m) => ({ v: m as number, l: `${m} min` })), { v: 0, l: LIST_WORDS.any }]}
          value={d.readyIn ?? 0}
          onPick={(v) => setD((x) => ({ ...x, readyIn: v ? (v as ReadyIn) : null }))}
        />
      </div>
      {diets.length ? (
        <>
          <h3>{FILTER_WORDS.diet}</h3>
          <div className="chips tap">
            {diets.map((x) => (
              <button
                type="button"
                key={x}
                className={`chip${d.diet === x ? ' on' : ''}`}
                aria-pressed={d.diet === x}
                onClick={() => setD((y) => ({ ...y, diet: y.diet === x ? null : x }))}
              >
                {DIET_NAME[x]}
              </button>
            ))}
          </div>
        </>
      ) : null}
      <h3>{asWritten ? LIST_WORDS.forAsWritten : LIST_WORDS.forPortion(MEAL_WORDS[meal])}</h3>
      <div className="list">
        {FILTER_NUTRIENTS.map((k) => {
          const f = nf(k);
          return (
            <RowBtn
              key={k}
              title={NUTRIENT_WORDS[k]}
              value={f ? nutrientText(f, false).slice(NUTRIENT_WORDS[k].length + 1) : LIST_WORDS.any}
              className={f ? 'rcon' : undefined}
              chevron
              opener={`rf-${k}`}
              onClick={() => setStep(k)}
            />
          );
        })}
      </div>
      {FILTER_NUTRIENTS.map((k) => (
        <Step key={k} open={step === k} title={NUTRIENT_WORDS[k]} onBack={() => setStep(null)}>
          <NutrientStep k={k} f={nf(k)} set={(f) => setNutrient(k, f)} />
        </Step>
      ))}
      <h3>{FILTER_WORDS.equipment}</h3>
      <div className="chips tap">
        {(['microwave-only', 'no-cook'] as const).map((e) => (
          <button
            type="button"
            key={e}
            className={`chip${d.equipment === e ? ' on' : ''}`}
            aria-pressed={d.equipment === e}
            onClick={() => setD((x) => ({ ...x, equipment: x.equipment === e ? null : e }))}
          >
            {e === 'no-cook' ? FILTER_WORDS.noCook : FILTER_WORDS.microwaveOnly}
          </button>
        ))}
      </div>
      <small>{FILTER_WORDS.kettleNote}</small>
      <h3>{FILTER_WORDS.keeps}</h3>
      <div className="chips tap">
        {(['freezes', 'packed-lunch'] as const).map((k) => (
          <button
            type="button"
            key={k}
            className={`chip${d.keeps.includes(k) ? ' on' : ''}`}
            aria-pressed={d.keeps.includes(k)}
            onClick={() =>
              setD((x) => ({ ...x, keeps: x.keeps.includes(k) ? x.keeps.filter((y) => y !== k) : [...x.keeps, k] }))
            }
          >
            {k === 'freezes' ? FILTER_WORDS.freezes : FILTER_WORDS.packedLunch}
          </button>
        ))}
      </div>
      {fuelLive() ? (
        <>
          <h3>{FILTER_WORDS.training}</h3>
          <div className="chips tap">
            <button
              type="button"
              className={`chip${d.fuel ? ' on' : ''}`}
              aria-pressed={d.fuel}
              onClick={() => setD((x) => ({ ...x, fuel: !x.fuel }))}
            >
              {FILTER_WORDS.beforeTraining}
            </button>
          </div>
          <small>{FILTER_WORDS.beforeTrainingLine}</small>
        </>
      ) : null}
      <div className="list">
        {FOOD_SWITCHES.map((k) => (
          <Switch
            key={k}
            id={`rf-${k}`}
            title={SWITCH_WORDS[k].label}
            sub={SWITCH_WORDS[k].detail}
            on={sw[k]}
            flip={() => setD((x) => ({ ...x, sw: { ...x.sw, [k]: !listSwitches(x)[k] } }))}
          />
        ))}
      </div>
      {always ? (
        <div className="callout">
          <p>
            <b>{LIST_WORDS.always}</b>
          </p>
          <p>{always}</p>
        </div>
      ) : null}
      <div className="rcshow">
        <button type="button" className="btn" onClick={show}>
          {n === null ? 'Show' : LIST_WORDS.show(n)}
        </button>
      </div>
    </SheetPage>
  );
}
