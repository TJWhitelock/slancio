// More → Meals → Ideas for your week: preferences, then up to three weeks of meals that fit them.
import type { ReactNode } from 'react';
import { SLOTN, SLOTS } from '../../../shared/model/defaults.ts';
import { ALLERGEN_NAME, ALLERGENS, type Allergen, type LibMeal } from '../../../shared/model/meals.ts';
import {
  type Budget,
  type CookTime,
  type Diet,
  type MealPrefs,
  misfits,
  rotations,
} from '../../../shared/model/rotations.ts';
import { Input, RadioGrid } from '../../components/ui.tsx';
import * as A from '../../lib/actions.ts';
import { cfg } from '../../lib/docs.ts';

import { Back } from './parts.tsx';

const DIETS: { v: Diet; l: string }[] = [
  { v: 'any', l: 'Anything' },
  { v: 'pescatarian', l: 'Pescatarian' },
  { v: 'vegetarian', l: 'Vegetarian' },
  { v: 'vegan', l: 'Vegan' },
];
const BUDGETS: { v: Budget; l: string }[] = [
  { v: 'tight', l: 'Tight' },
  { v: 'normal', l: 'Normal' },
  { v: 'any', l: 'Any' },
];
const TIMES: { v: CookTime; l: string }[] = [
  { v: 'quick', l: '15 min or less' },
  { v: 'some', l: '30 min or less' },
  { v: 'any', l: 'Any' },
];

function Q({ label, children }: { label: string; children: ReactNode }): ReactNode {
  return (
    <div className="q">
      <span className="ql" aria-hidden="true">
        {label}
      </span>
      {children}
    </div>
  );
}

/** Meals in the plan that the answers now rule out, allergens first and named, so it's clear why. */
export function Misfits({ meals, prefs }: { meals: LibMeal[]; prefs: MealPrefs }): ReactNode {
  const why = (x: LibMeal) => x.allergens.filter((a) => prefs.allergens.includes(a));
  const sorted = [...meals].sort((a, b) => why(b).length - why(a).length);
  return (
    <div className="note warn" role="status">
      <p className="m0">Some of your meals don't fit your answers for meal ideas:</p>
      <ul className="m0">
        {sorted.map((x) => (
          <li key={x.id}>
            {x.n}
            {why(x).length
              ? ` (contains ${why(x)
                  .map((a) => ALLERGEN_NAME[a].toLowerCase())
                  .join(', ')})`
              : ' (not your diet, budget or time, or a food you leave out)'}
          </li>
        ))}
      </ul>
      <p className="m0">Use a new week from Ideas for your week, or change them under Meals.</p>
    </div>
  );
}

export function MealPlan(): ReactNode {
  const c = cfg(),
    s = c.settings,
    p = s.mealPrefs,
    set = (x: Partial<MealPrefs>) => A.saveMealPrefs({ ...p, ...x });
  if (s.track.food !== 'meals')
    return (
      <>
        <Back to="meals" label="Meals" />
        <h1>Ideas for your week</h1>
        <section className="card">
          <small>
            Ideas for your week are for planning meals. They aren't used when food is tracked as MyFitnessPal totals or
            switched off. You can change that in What you track.
          </small>
        </section>
      </>
    );
  const { list, empty } = rotations(p, s.protein);
  // Meals from an earlier week that the answers now rule out (an allergy added since, say).
  const stale = misfits(
    SLOTS.flatMap((sl) => c.meals[sl].map((x) => x.id)),
    p,
  );
  const toggle = (a: Allergen) =>
    set({ allergens: p.allergens.includes(a) ? p.allergens.filter((x) => x !== a) : [...p.allergens, a] });
  return (
    <>
      <Back to="meals" label="Meals" />
      <h1>Ideas for your week</h1>
      <small>
        Answer a few questions and pick a week of meals that fits, aiming for your {s.protein} g of protein a day. You
        can change any meal afterwards.
      </small>
      <section className="card">
        <h2>What suits you</h2>
        <Q label="What you eat">
          <RadioGrid label="What you eat" items={DIETS} value={p.diet} onPick={(v) => set({ diet: v })} wrap />
        </Q>
        <Q label="Budget">
          <RadioGrid label="Budget" items={BUDGETS} value={p.budget} onPick={(v) => set({ budget: v })} />
        </Q>
        <Q label="Time to cook">
          <RadioGrid label="Time to cook" items={TIMES} value={p.time} onPick={(v) => set({ time: v })} wrap />
        </Q>
        <Input
          label="Foods to leave out (optional)"
          value={p.avoid}
          onChange={(v) => set({ avoid: v })}
          max={200}
          placeholder="e.g. mushrooms, tuna"
        />
        <small>
          Words like fish, seafood, dairy, nuts, meat or gluten leave out the whole group. For allergies, use the
          buttons below.
        </small>
        <fieldset className="opts allergens">
          <legend>Allergies</legend>
          <div className="chips wrap">
            {ALLERGENS.map((a) => (
              <button
                key={a}
                type="button"
                className={`chip${p.allergens.includes(a) ? ' on' : ''}`}
                aria-pressed={p.allergens.includes(a)}
                onClick={() => toggle(a)}
              >
                {ALLERGEN_NAME[a]}
              </button>
            ))}
          </div>
        </fieldset>
        <small>
          Meals with an allergen you pick are never suggested. Ingredients differ between brands, so if you have an
          allergy, always check the label of everything you buy. Amounts and protein are estimates.
        </small>
      </section>
      {stale.length ? <Misfits meals={stale} prefs={p} /> : null}
      {list.length ? (
        <>
          {empty.length ? (
            <p className="note" role="status">
              Nothing fits for {empty.map((x) => SLOTN[x].toLowerCase()).join(' or ')}, so those options stay as they
              are.
            </p>
          ) : null}
          {list.map((r) => {
            const avg = Math.round(r.perDay.reduce((a, b) => a + b, 0) / 7),
              low = Math.min(...r.perDay),
              gap = s.protein - low;
            const short = empty.length
              ? ` (not counting ${empty.map((x) => SLOTN[x].toLowerCase()).join(' or ')})`
              : '';
            return (
              <section className="card" key={r.id} aria-labelledby={`rot-${r.id}`}>
                <h2 id={`rot-${r.id}`}>{r.name}</h2>
                <small>{r.why}</small>
                {r.meets ? (
                  <p className="m0">
                    About {avg} g of protein a day{short}, at least {low} g on every day.
                  </p>
                ) : (
                  <p className="note warn">
                    About {avg} g of protein a day{short}. Some days come to {low} g, up to {gap} g under your{' '}
                    {s.protein} g.{' '}
                    {gap <= 25
                      ? 'A protein snack, like a shake or yoghurt, would cover it.'
                      : 'That is more than a snack covers: try fewer limits, or a lower target in Targets and dates.'}
                  </p>
                )}
                <ul className="rows">
                  {SLOTS.filter((sl) => r.meals[sl].length).map((sl) => (
                    <li className="row" key={sl}>
                      <span className="lbl">
                        <b>{SLOTN[sl]}</b>
                        <small>{r.meals[sl].map((x) => x.n).join(' · ')}</small>
                      </span>
                    </li>
                  ))}
                </ul>
                <button type="button" className="btn" onClick={() => A.applyWeek(r.id)}>
                  Use this week
                </button>
              </section>
            );
          })}
          <small>
            Using a week replaces your meal options and the meal for each day. You can undo it straight away.
          </small>
        </>
      ) : (
        <section className="card">
          <p className="m0" role="status">
            Nothing fits all of these. Try leaving out fewer foods, or a bigger budget or more time.
          </p>
        </section>
      )}
    </>
  );
}
