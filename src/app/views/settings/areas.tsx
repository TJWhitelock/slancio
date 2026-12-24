// Settings, one home each (combined review, 14 Dec): the hub has a row per area, each opening its own page with every
// setting of that area (no Targets and dates or Goals pages repeating them). Exercise: Your programme, Cardio and
// classes, steps. Nutrition: every diet setting (food rework, 22 Dec).
import { type ReactNode, useEffect } from 'react';
import { FOOD_SWITCHES } from '../../../shared/model/foodprefs.ts';
import { EATS_CHOICES } from '../../../shared/model/defaults.ts';
import type { EatingTimes } from '../../../shared/recipes/rules.ts';
import { ALLERGEN_NAME, ALLERGENS, type Allergen } from '../../../shared/model/prefs.ts';
import { LIST_WORDS, SWITCH_WORDS } from '../../../shared/recipes/words.ts';
import { DIET_NAME, dietNow } from '../../lib/diet.ts';
import { leaveOutNow, switchesNow } from '../../lib/foodprefs.ts';
import { LEAVE_OUT, LEAVE_OUT_NAME } from '../../../shared/model/leaveout.ts';
import { eatsNow } from '../../lib/eats.ts';
import { largestSeen, offerWords, snackOffer } from '../../lib/largest.ts';
import { aimFor } from '../../lib/recipes.ts';
import { loadIdeaPrefs } from '../../lib/mealweek.ts';
import { loadRecipeStatus, recipeStatus, tagsLive } from '../../lib/recipestatus.ts';
import { cfg } from '../../lib/docs.ts';
import { hasGymPlan, needsSetup } from '../../lib/areas.ts';
import { fineTune } from '../../lib/flow.ts';
import { go, openSheet, PAGES } from '../../lib/ui.ts';
import { RadioGrid, RowBtn } from '../../components/ui.tsx';
import * as A from '../../lib/actions.ts';
import { STRETCH_SIZES, stretchHabit } from '../../lib/stretch.ts';
import { NavBar } from '../../components/NavBar.tsx';
import { programmeValue } from '../train/Split.tsx';
import { cardioValue } from './groups.tsx';
import { DietPicker, Nutrients } from './diet.tsx';
import { Group, Switch } from './parts.tsx';
import { NumRow } from './targets.tsx';

/** A row that opens page `k`. */
function Go({ k, value, title }: { k: string; value?: string; title?: string }): ReactNode {
  return (
    <RowBtn
      title={title ?? PAGES[k] ?? k}
      value={value || undefined}
      chevron
      opener={`page-${k}`}
      onClick={() => go('more', k)}
    />
  );
}

/** Fine-tune (owner, 23 Dec: "plan first, fine-tune later"): the area's set-up again, a question a page, from what
 *  is saved. Once the area is set up. */
function FineTune({ area }: { area: 'exercise' | 'diet' }): ReactNode {
  if (needsSetup(area)) return null;
  return <RowBtn title="Fine-tune set-up" chevron opener={`fine-${area}`} onClick={() => fineTune(area)} />;
}

/** Activity minutes' weekly target (16 Dec: a weekly card on Exercise; 0 leaves them out). */
export function BriskRows(): ReactNode {
  return (
    <div className="list group">
      <NumRow k="brisk" />
    </div>
  );
}

/** Settings → Exercise. Brisk minutes' weekly target and its Today row are here (15 Dec decisions: out of Habits).
 *  They still follow the daily-habits switch, as they always have, so the weekly score is unchanged. */
export function ExerciseSettings(): ReactNode {
  const s = cfg().settings;
  return (
    <>
      <NavBar title="Exercise" />
      <Group id="ex-set">
        <Go k="programme" value={programmeValue()} />
        <Go k="cardio" value={cardioValue()} />
        <FineTune area="exercise" />
      </Group>
      {/* Workout extras (23 Dec, audit item 12): the optional effort tap, off until switched on. */}
      {s.track.train ? (
        <div className="list group">
          <Switch
            id="ex-effort"
            title="Effort tap"
            sub="After an exercise’s last set"
            on={!!s.effortTap}
            flip={() => A.setEffortTap(!s.effortTap)}
          />
        </div>
      ) : null}
      <StretchGroup />
      {s.track.habits || s.track.train ? (
        <section className="sgroup" aria-labelledby="ex-brisk">
          <h2 className="over" id="ex-brisk">
            Activity minutes
          </h2>
          <BriskRows />
        </section>
      ) : null}
    </>
  );
}

/** Yoga batch C (Q9, Q10, Q12): "Stretch at the end of sessions?" as in set-up (none selected until answered), the
 *  remembered "Tick Stretch for today too?" with a Stretch habit (changeable here; none selected: asked next time), the
 *  stretch library, opened only by choice ("What stretching does" went: readiness P15). */
function StretchGroup(): ReactNode {
  const s = cfg().settings,
    habit = stretchHabit();
  return (
    <section className="sgroup" aria-labelledby="ex-stretch">
      <h2 className="over" id="ex-stretch">
        Stretch
      </h2>
      <div className="q">
        <span className="ql" aria-hidden="true">
          Stretch at the end of sessions?
        </span>
        <RadioGrid
          className="seg tap"
          label="Stretch at the end of sessions?"
          items={STRETCH_SIZES}
          value={s.stretchEnd ?? null}
          onPick={(v) => A.setStretchEnd(v)}
        />
        <small>For flexibility. Optional.</small>
      </div>
      {habit ? (
        <div className="q">
          <span className="ql" aria-hidden="true">
            {`Tick ${habit.label} for today too?`}
          </span>
          <RadioGrid
            className="seg tap"
            label={`Tick ${habit.label} for today too?`}
            items={TICK_ANSWERS}
            value={s.stretchTick ?? null}
            onPick={(v) => A.setStretchTick(v)}
          />
        </div>
      ) : null}
      <div className="list group">
        <RowBtn title="Stretches" chevron haspopup onClick={() => openSheet({ k: 'stretches' })} />
      </div>
    </section>
  );
}
const TICK_ANSWERS: readonly { v: 'always' | 'never'; l: string }[] = [
  { v: 'always', l: 'Yes, always' },
  { v: 'never', l: 'No, keep them separate' },
];

/** Settings → Nutrition (food rework, 22 Dec): every diet setting on one page. The diet, allergies (recipes with them
 *  are never shown), meals a day (the aims and recipe portions follow it), the targets (Track macros only), the protein
 *  guide, the nutrients worth watching and, once a recipe import is live, the Recipes switches. The answers that only
 *  steered meal ideas (pins, budget, time to cook, foods to leave out and the rest) are not shown; their stored values
 *  are kept, so an older app still has them. */
export function NutritionSettings(): ReactNode {
  useEffect(() => {
    void loadRecipeStatus();
  }, []);
  const c = cfg(),
    s = c.settings,
    macros = s.track.food === 'mfp',
    recipes = recipeStatus() === true;
  return (
    <>
      <NavBar title="Nutrition" />
      <div className="list group">
        <FineTune area="diet" />
      </div>
      <section className="sgroup" aria-labelledby="nu-diet">
        <h2 className="over" id="nu-diet">
          Diet
        </h2>
        <DietPicker />
      </section>
      {/* "Also leave out" (23 Dec): once the recipes carry their tags, or while a tick is on (so it can come off). */}
      {recipes && (tagsLive() || leaveOutNow().length) ? <LeaveOutTicks /> : null}
      <Allergies recipes={recipes} />
      {/* Meals a day (eating times, 22 Dec): the day's meal rows follow it (from today), and so do the aims and recipe
          portions. A 3 4 5 6 bar with that choice's split written underneath (Q16), and the "another snack" offer. */}
      {s.track.food !== 'off' || recipes ? <MealsADay recipes={recipes} /> : null}
      {/* Targets only with Track macros (18 Dec): "Tick it's done" weighs nothing. */}
      {macros ? (
        <Group id="nu-tg" title="Targets">
          {s.track.kcal ? <NumRow k="kcal" /> : null}
          <NumRow k="protein" />
          <NumRow k="carbs" />
          <NumRow k="fat" />
          <NumRow k="fibre" />
          {/* The calculator (17 Dec): again from the answers kept, or afresh. */}
          <RowBtn
            title={s.calc ? 'Work my targets out again' : 'Work out my targets'}
            chevron
            haspopup
            opener="set-calc"
            onClick={() => openSheet({ k: 'calc' })}
          />
        </Group>
      ) : null}
      <Nutrients />
      {/* Recipes (21 Dec): the three switches, once an import is live. No reason is asked. */}
      {recipes ? <RecipeSwitches /> : null}
    </>
  );
}

/** The split each number of eating times makes, written under the bar (mockup ET 1-left). */
export const SPLIT_WORDS: Record<EatingTimes, string> = {
  3: 'Breakfast 28%, lunch 33%, dinner 39%, no snack',
  4: 'Breakfast 25%, lunch 30%, dinner 35%, 1 snack of 10%',
  5: 'Breakfast 20%, lunch 25%, dinner 30%, 2 snacks of 12.5%',
  6: 'Breakfast 20%, lunch 25%, dinner 30%, 3 snacks of 8.3%',
};
/** Meals a day: the bar, its split, and (cookbook users only, PR 8) one line and a button when a meal's aim is bigger
 *  than its largest recipe size. The shake step waits until shake recipes exist. */
function MealsADay({ recipes }: { recipes: boolean }): ReactNode {
  const t = eatsNow(),
    offer = recipes ? snackOffer(t, aimFor, largestSeen()) : null,
    w = offer ? offerWords(offer) : null;
  return (
    <section className="sgroup" aria-labelledby="nu-times">
      <h2 className="over" id="nu-times">
        Meals a day
      </h2>
      <RadioGrid
        className="seg tap"
        label="Meals a day"
        items={EATS_CHOICES.map((v) => ({ v, l: String(v), aria: `${v} times` }))}
        value={t}
        onPick={(v) => A.setEatingTimes(v)}
        describedBy="nu-split"
      />
      <small className="foot" id="nu-split">
        {SPLIT_WORDS[t]}
      </small>
      {offer && w ? (
        <div className="snackoffer">
          <p className="m0">
            <b>{w.lead}</b> {w.rest}
          </p>
          <button type="button" className="btn tonal sm self-start" onClick={() => A.setEatingTimes(offer.next)}>
            {w.button}
          </button>
        </div>
      ) : null}
    </section>
  );
}

/** Allergies as chips (picked: a tick as well as the colour), kept with the meal preferences as before. The foot names
 *  recipes only once an import is live. */
function Allergies({ recipes }: { recipes: boolean }): ReactNode {
  const { prefs, readOnly } = loadIdeaPrefs(cfg()),
    on = (a: Allergen): boolean => prefs.allergens.includes(a),
    toggle = (a: Allergen): void =>
      A.saveIdeaPrefs({
        ...prefs,
        allergens: on(a) ? prefs.allergens.filter((x) => x !== a) : [...prefs.allergens, a],
      });
  return (
    <section className="sgroup" aria-labelledby="nu-allergies">
      <h2 className="over" id="nu-allergies">
        Allergies
      </h2>
      {readOnly ? (
        <p className="callout" role="status">
          These were saved by a newer version of Slancio. Update the app on this phone to change them.
        </p>
      ) : null}
      <div className="chips wrap tap" role="group" aria-labelledby="nu-allergies">
        {ALLERGENS.map((a) => (
          <button
            key={a}
            type="button"
            className={`chip${on(a) ? ' on' : ''}`}
            aria-pressed={on(a)}
            disabled={readOnly}
            onClick={() => toggle(a)}
          >
            {on(a) ? <span aria-hidden="true">✓ </span> : null}
            {ALLERGEN_NAME[a]}
          </button>
        ))}
      </div>
      <small className="foot">
        {recipes ? 'Recipes with these are never shown. ' : ''}Ingredients differ between brands: check the label.
      </small>
    </section>
  );
}

/** "Also leave out": pork, beef, alcohol in cooking, onion and garlic, none ticked to start with. Each tap saves. */
function LeaveOutTicks(): ReactNode {
  const now = leaveOutNow();
  return (
    <section className="sgroup" aria-labelledby="nu-leave">
      <h2 className="over" id="nu-leave">
        Also leave out
      </h2>
      <div className="chips wrap tap" role="group" aria-labelledby="nu-leave">
        {LEAVE_OUT.map((k) => {
          const on = now.includes(k);
          return (
            <button
              key={k}
              type="button"
              className={`chip${on ? ' on' : ''}`}
              aria-pressed={on}
              onClick={() => A.setFoodLeaveOut(k, !on)}
            >
              {on ? <span aria-hidden="true">✓ </span> : null}
              {LEAVE_OUT_NAME[k]}
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** The Recipes switches: Lower saturated fat, Less salt, Moderate protein. */
function RecipeSwitches(): ReactNode {
  const sw = switchesNow();
  return (
    <Group id="nu-recipes" title={LIST_WORDS.title}>
      {FOOD_SWITCHES.map((k) => (
        <Switch
          key={k}
          id={`nu-${k}`}
          title={SWITCH_WORDS[k].label}
          sub={SWITCH_WORDS[k].detail}
          on={sw[k]}
          flip={() => A.setFoodSwitch(k, !sw[k])}
        />
      ))}
    </Group>
  );
}

/** The hub's rows' values: "Your own · 3 days · Pilates weekly", "Vegetarian · 100 g protein". */
export function exerciseValue(): string {
  const s = cfg().settings,
    cardio = cardioValue();
  return [s.track.train && hasGymPlan() ? programmeValue() : '', cardio === 'None' ? '' : cardio]
    .filter(Boolean)
    .join(' · ');
}
export const nutritionValue = (): string => {
  const c = cfg();
  return c.settings.track.food === 'mfp'
    ? `${DIET_NAME[dietNow(c)]} · ${c.settings.protein} g protein`
    : DIET_NAME[dietNow(c)];
};
