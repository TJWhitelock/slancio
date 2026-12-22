// Eat → Meal ideas (Phase I): the week of ideas, the Meal suggestions switch and the ways to the meal preferences and
// the meal options (their one way in until food rework PR 4 removes them with this page), and ready-made weeks.
import { type ReactNode, useEffect } from 'react';
import { LIST_WORDS } from '../../../shared/recipes/words.ts';
import { loadRecipeStatus, recipeStatus } from '../../lib/recipestatus.ts';
import { Search } from '../../components/icons.tsx';
import { addD, dayFull, dow, fmtS, today } from '../../../shared/model/dates.ts';
import { SLOTN, SLOTS } from '../../../shared/model/defaults.ts';
import { ALLERGEN_NAME, type LibMeal } from '../../../shared/model/meals.ts';
import { type MealPrefs, misfits, rotations } from '../../../shared/model/rotations.ts';
import { RadioGrid, RowBtn } from '../../components/ui.tsx';
import { suggestionsOn } from '../../lib/diet.ts';
import { Group, Switch } from './parts.tsx';
import * as A from '../../lib/actions.ts';
import { cfg, readDay } from '../../lib/docs.ts';
import { mealIdeas } from '../../lib/ideas.ts';
import { ideaWeek } from '../../lib/mealweek.ts';
import { go, setUi, ui } from '../../lib/ui.ts';
import { NavBar } from '../../components/NavBar.tsx';
import { MealRow } from '../today/Timeline.tsx';

/** Meals in the plan that the answers now rule out, allergens first and named, so it's clear why. */
export function Misfits({
  meals,
  prefs,
  onMeals = false,
  weeks = true,
}: {
  meals: LibMeal[];
  prefs: MealPrefs;
  /** Shown on the Meals page itself (else on Meal ideas' ready-made weeks). */
  onMeals?: boolean;
  /** Whether a ready-made week can be picked (some fit, and meal suggestions are on). */
  weeks?: boolean;
}): ReactNode {
  const why = (x: LibMeal) => x.allergens.filter((a) => prefs.allergens.includes(a));
  const sorted = [...meals].sort((a, b) => why(b).length - why(a).length);
  return (
    <div className="callout warn" role="status">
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
      <p className="m0">
        {!weeks
          ? onMeals
            ? 'Change them here.'
            : 'Change them in Meals.'
          : onMeals
            ? 'Pick a new week in Meal ideas, or change them here.'
            : 'Pick another week below, or change them in Meals.'}
      </p>
    </div>
  );
}

/** What the ideas' pages say while meal suggestions are off. The switch is on Meal ideas (its one home since 22 Dec). */
export const SUGGESTIONS_OFF =
  'Meal suggestions are off, so there are no meal ideas. Logging what you eat still works.';

/** Meal suggestions: on, the ideas for each meal; off, just logging. With Undo. */
function SuggestionsSwitch({ on }: { on: boolean }): ReactNode {
  return (
    <Switch
      id="mi-sugg"
      title="Meal suggestions"
      sub="Ideas for each meal. Off: you just log what you eat"
      on={on}
      flip={() => A.setMealSuggestions(!on)}
    />
  );
}

/** The way to the Recipes list, only once an import is live (P4, 21 Dec), whether or not suggestions are on. */
function RecipesRow(): ReactNode {
  return recipeStatus() ? (
    <button type="button" className="rcsearchrow" data-opener="page-recipes" onClick={() => go('more', 'recipes')}>
      <Search />
      <span>{LIST_WORDS.search}</span>
    </button>
  ) : null;
}

/** A day's name in the week of ideas: "Today", "Tomorrow", or "Thursday 10 Dec". */
const dayTitle = (d: string): string =>
  d === today() ? 'Today' : d === addD(today(), 1) ? 'Tomorrow' : `${dayFull(dow(d))} ${fmtS(d)}`;

/**
 * Eat → Meal ideas (Phase I): a week of ideas, today and the six days after, four meals a day, each with its shuffle
 * (nothing is logged from here); the way to the preferences they follow; then ready-made weeks of meals to pin.
 */
export function MealPlan(): ReactNode {
  // Whether an import is live, asked once (the search row shows only then).
  useEffect(() => {
    void loadRecipeStatus();
  }, []);
  const c = cfg(),
    s = c.settings;
  if (s.track.food === 'off')
    return (
      <>
        <NavBar title="Meal ideas" />
        <section className="card">
          <small>Meal ideas are for when food is tracked. You can switch it on in What you track.</small>
        </section>
      </>
    );
  const ideas = mealIdeas(),
    week = ideaWeek(c, ideas.prefs, today(), readDay, ideas.st),
    view = ui.ideasView === 'ready' ? 'ready' : 'week';
  // Meal suggestions off (Phase L6): no week of ideas, and nothing to pin a ready-made week into; the switch to turn
  // them back on, and Recipes once an import is live.
  if (!week.shown)
    return (
      <>
        <NavBar title="Meal ideas" />
        <section className="card">
          <p className="m0">{SUGGESTIONS_OFF}</p>
        </section>
        {suggestionsOn(c, today()) ? null : (
          <Group id="mi-set">
            <SuggestionsSwitch on={false} />
          </Group>
        )}
        <RecipesRow />
      </>
    );
  return (
    <>
      <NavBar title="Meal ideas" />
      {/* The answers the ideas follow: pins and foods to leave out (Meal preferences), and the options for each meal
          (Meals). The diet and allergies are in Settings › Nutrition. */}
      <Group id="mi-set">
        <SuggestionsSwitch on />
        <RowBtn
          title="Meal preferences"
          meta="Pinned favourites, foods to leave out, budget"
          chevron
          opener="page-mealprefs"
          onClick={() => go('more', 'mealprefs')}
        />
        <RowBtn
          title="Meals"
          meta="The options for each meal"
          chevron
          opener="page-meals"
          onClick={() => go('more', 'meals')}
        />
      </Group>
      <RecipesRow />
      {/* This week | Ready-made weeks (combined review, 14 Dec): one at a time, not one long page. */}
      {s.track.food === 'meals' ? (
        <RadioGrid
          label="Show"
          className="seg tap"
          items={[
            { v: 'week', l: 'This week' },
            { v: 'ready', l: 'Ready-made weeks' },
          ]}
          value={view}
          onPick={(v) => setUi({ ideasView: v })}
        />
      ) : null}
      {view === 'ready' && s.track.food === 'meals' ? (
        <ReadyWeeks />
      ) : (
        week.rows.map((r) => (
          <section className="sgroup ideaday" key={r.date} aria-labelledby={`id-${r.date}`}>
            <h2 className="over" id={`id-${r.date}`}>
              {dayTitle(r.date)}
            </h2>
            {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
            <ul className="rows group meals compact" role="list">
              {SLOTS.map((sl) => (
                <MealRow key={sl} slot={sl} d={r.date} ideas={ideas} compact />
              ))}
            </ul>
          </section>
        ))
      )}
    </>
  );
}

/** Ready-made weeks of meals that fit the answers: using one sets the options and pins each day's meal. */
function ReadyWeeks(): ReactNode {
  const c = cfg(),
    s = c.settings,
    p = s.mealPrefs;
  const { list, empty } = rotations(p, s.protein);
  // Meals from an earlier week that the answers now rule out (an allergy added since, say).
  const stale = misfits(
    SLOTS.flatMap((sl) => c.meals[sl].map((x) => x.id)),
    p,
  );
  return (
    <>
      <small>
        {/* Ready-made weeks are for Tick it's done, which shows no macros (18 Dec). */}
        Weeks of meals that fit your preferences. Using one pins each day's meal; you can change any of them afterwards.
        If you have an allergy, always check the label of everything you buy.
      </small>
      {stale.length ? <Misfits meals={stale} prefs={p} weeks={list.length > 0} /> : null}
      {list.length ? (
        <>
          {empty.length ? (
            <p className="callout" role="status">
              Nothing fits for {empty.map((x) => SLOTN[x].toLowerCase()).join(' or ')}, so those options stay as they
              are.
            </p>
          ) : null}
          {list.map((r) => {
            return (
              <section className="card" key={r.id} aria-labelledby={`rot-${r.id}`}>
                <h2 id={`rot-${r.id}`}>{r.name}</h2>
                <small>{r.why}</small>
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
            Using a week replaces your meal options and pins each day's meal. You can undo it straight away.
          </small>
        </>
      ) : (
        <section className="card">
          <p className="m0" role="status">
            Nothing fits all of these. In Meal preferences, try leaving out fewer foods, a bigger budget or more time.
          </p>
        </section>
      )}
    </>
  );
}
