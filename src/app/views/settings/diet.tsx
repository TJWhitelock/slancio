// Settings › Diet (Phase L2's page; Phase L6's screens): the diet type, from today, and the pieces Meal preferences and
// the Diet set-up card share with it.
import { WeightInput } from '../../components/UnitInputs.tsx';
import { fmtWeight } from '../../lib/units.ts';
import { type ReactNode, useState } from 'react';
import { DIET_NAME, DIETS, dietNow, nutrientsFor, proteinGuide, suggestionsOn } from '../../lib/diet.ts';
import { weightNow } from '../../lib/eat.ts';
import { PROTEIN_HIGH_LINE, SUPPLEMENT_LINE } from '../../../shared/model/nutrition.ts';
import { today } from '../../../shared/model/dates.ts';
import { go } from '../../lib/ui.ts';
import { cfg } from '../../lib/docs.ts';
import { loadIdeaPrefs } from '../../lib/mealweek.ts';
import * as A from '../../lib/actions.ts';
import { ChoiceRows, RowBtn } from '../../components/ui.tsx';
import { NavBar } from '../../components/NavBar.tsx';
import { Group, Switch } from './parts.tsx';

/** The diet type as choice rows: picking another applies it from today, with Undo (the same diet again does
 *  nothing). */
export function DietPicker(): ReactNode {
  const d = dietNow(cfg());
  return (
    <ChoiceRows label="Diet" className="group">
      {DIETS.map((v) => (
        <RowBtn
          key={v}
          title={DIET_NAME[v]}
          checked={v === d}
          onClick={() => {
            if (v !== d) A.setDietType(v);
          }}
        />
      ))}
    </ChoiceRows>
  );
}

/**
 * Protein (Phase L6): the figure the research suggests for this plan and weight (1.6 g/kg with workouts, 1.4 for cardio
 * only), shown as a suggestion beside the target, with "Use it". Nothing changes unless it is tapped. The weight is the
 * latest weekly average; with no weigh-ins it can be typed here for the sum, and is never kept. A target above 2.0 g/kg
 * shows the research's safety line.
 */
export function ProteinCard(): ReactNode {
  const c = cfg(),
    known = weightNow(),
    [typed, setTyped] = useState<number | null>(null),
    kg = known ?? typed ?? Number.NaN,
    g = proteinGuide(c, kg),
    // No training in the plan: nothing to suggest from (the sum needs workouts or cardio).
    none = !proteinGuide(c, 70);
  return (
    <section className="card" aria-labelledby="dp-h">
      <h2 id="dp-h">Protein</h2>
      <p id="dp-target" className="m0 num">
        Your target: <b>{c.settings.protein} g a day</b>
      </p>
      {none ? (
        <small>Suggestions are for plans with workouts or cardio.</small>
      ) : (
        <>
          {known == null ? (
            <>
              <WeightInput kg={typed} onChange={setTyped} label="Your weight" />
              <small>Only used for this suggestion. It isn't saved.</small>
            </>
          ) : null}
          {g ? (
            <>
              <p className="m0 num">
                Suggested: <b>{g.perDay} g a day</b>, {g.perKg} g for each kg
                {known == null ? '' : ` of your ${fmtWeight(known)} average`}. About {g.perMeal} g at each meal or
                snack.
              </p>
              {g.differs ? (
                <button type="button" id="dp-use" className="btn sm self-start" onClick={() => A.takeProtein(g.perDay)}>
                  Use it
                </button>
              ) : (
                <small>Your target is the suggestion.</small>
              )}
              <small>A suggestion only: your target changes only if you use it. Not medical advice.</small>
              {g.high ? <p className="callout warn m0">{PROTEIN_HIGH_LINE}</p> : null}
            </>
          ) : null}
        </>
      )}
    </section>
  );
}

/** The nutrients worth watching on the diet now (Phase L6, research §4.3): one short line each, not a lesson, with the
 *  supplement line where one mentions a supplement and the oily fish line where fish is eaten. */
export function Nutrients(): ReactNode {
  const n = nutrientsFor(dietNow(cfg())),
    supp = n.list.some((x) => /supplement/i.test(x.line));
  return (
    <section className="sgroup" aria-labelledby="dn-h">
      <h2 className="over" id="dn-h">
        Worth watching
      </h2>
      {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
      <ul className="rows group" role="list">
        {n.list.map((x) => (
          <li key={x.k} className="row plain">
            <span className="lbl">
              <span className="what">{x.name}</span>
              <small>{x.line}</small>
            </span>
          </li>
        ))}
      </ul>
      {supp ? <small className="foot">{SUPPLEMENT_LINE}</small> : null}
      {n.fishLine ? <small className="foot">{n.fishLine}</small> : null}
    </section>
  );
}

/** Diet → Diet: the diet type, from today. */
export function DietType(): ReactNode {
  const c = cfg(),
    on = suggestionsOn(c, today()),
    pins = loadIdeaPrefs(c).prefs.pins.length;
  return (
    <>
      <NavBar title="Diet" />
      <section className="sgroup" aria-labelledby="dt-h">
        <h2 className="over" id="dt-h">
          Your diet
        </h2>
        <DietPicker />
        <small className="foot">Meal ideas, ready-made weeks and shopping follow it.</small>
      </section>
      <Group id="dt-ideas" title="Meal ideas">
        <Switch
          id="dt-sugg"
          title="Meal suggestions"
          sub="Ideas for each meal. Off: you just log what you eat"
          on={on}
          flip={() => A.setMealSuggestions(!on)}
        />
        {on && c.settings.track.food === 'meals' ? (
          <RowBtn
            title="Meal preferences"
            // How many are pinned, as Settings' row said before it moved here (14 Dec).
            value={pins ? `${pins} pinned` : undefined}
            meta="Pinned favourites, foods to leave out, allergies"
            chevron
            opener="page-mealprefs"
            onClick={() => go('more', 'mealprefs')}
          />
        ) : null}
      </Group>
      <ProteinCard />
      <Nutrients />
    </>
  );
}
