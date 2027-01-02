// Settings, one home each (combined review, 14 Dec): the hub has a row per area, each opening its own page with every
// setting of that area (no Targets and dates or Goals pages repeating them). Exercise: Your programme, Cardio and
// classes, steps. Nutrition: every diet setting (food rework, 22 Dec).
import { cardioLengths } from '../../lib/cardiowords.ts';
import { type ReactNode, useEffect } from 'react';
import { AIM, PACE } from '../../lib/setup.ts';
import { FOOD_SWITCHES } from '../../../shared/model/foodprefs.ts';
import { EATS_CHOICES } from '../../../shared/model/defaults.ts';
import type { EatingTimes } from '../../../shared/recipes/rules.ts';
import { ALLERGEN_NAME, ALLERGENS, type Allergen } from '../../../shared/model/prefs.ts';
import { LIST_WORDS, SWITCH_WORDS } from '../../../shared/recipes/words.ts';
import { answersNow, DIET_NAME, dietNow } from '../../lib/diet.ts';
import { leaveOutNow, switchesNow } from '../../lib/foodprefs.ts';
import { LEAVE_OUT, LEAVE_OUT_NAME } from '../../../shared/model/leaveout.ts';
import { eatsNow } from '../../lib/eats.ts';
import { largestSeen, offerWords, snackOffer } from '../../lib/largest.ts';
import { aimFor } from '../../lib/recipes.ts';
import { loadRecipeStatus, recipeStatus, tagsLive } from '../../lib/recipestatus.ts';
import { cfg } from '../../lib/docs.ts';
import { hasGymPlan, needsSetup } from '../../lib/areas.ts';
import {
  cardioTimes,
  cardioWords,
  editExercise,
  type ExPage,
  fineTune,
  gymTimesWords,
  liftAims,
  offDaysNow,
} from '../../lib/flow.ts';
import { exerciseOf } from '../../../shared/model/exerciseplan.ts';
import { goalAct } from '../../../shared/model/goalplan.ts';
import { cleanAnswers } from '../../../shared/model/trainer.ts';
import { addD, DN, today } from '../../../shared/model/dates.ts';
import { cardioWeekOf, goalWeekNow } from '../../lib/exercise.ts';
import { sessionName } from '../../../shared/model/cardio.ts';
import { AIMS, LEVELS } from '../setup/ExerciseParts.tsx';
import { go, openSheet, PAGES } from '../../lib/ui.ts';
import { RadioGrid, RowBtn } from '../../components/ui.tsx';
import * as A from '../../lib/actions.ts';
import { STRETCH_SIZES, stretchHabit } from '../../lib/stretch.ts';
import { NavBar } from '../../components/NavBar.tsx';
import { programmeValue } from '../train/Split.tsx';
import { cardioValue, GoalRow, Routes } from './groups.tsx';
import { DietPicker, Nutrients } from './diet.tsx';
import { Group, Switch } from './parts.tsx';
import { NumRow } from './targets.tsx';
import { pickOf, pickWord, showsTargets } from '../../lib/foodlog.ts';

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

/** Fine-tune (owner, 23 Dec: "plan first, fine-tune later"): Nutrition's set-up again, a question a page, from what
 *  is saved. Once the area is set up. (Exercise has its own rows: ExerciseRows.) */
function FineTune({ area }: { area: 'diet' }): ReactNode {
  if (needsSetup(area)) return null;
  return <RowBtn title="Fine-tune set-up" chevron opener={`fine-${area}`} onClick={() => fineTune(area)} />;
}

const WEEK = [1, 2, 3, 4, 5, 6, 0];
const daysText = (ds: readonly number[]): string =>
  WEEK.filter((d) => ds.includes(d))
    .map((d) => DN[d])
    .join(', ');
/** The day of the suggested week's long session, as planned this week (next week's when this one has none, as when
 *  runs start later); null when there is none. */
function longNow(): number | null {
  const t = today();
  for (const d of [t, addD(t, 7)]) {
    const long = cardioWeekOf(d)?.sessions.find((s) => !s.fixed && s.act !== 'class' && s.type === 'long');
    if (long) return long.day;
  }
  return null;
}
/** Days in words for a settings row: "Every day", "Weekdays", or the days ("Mon, Wed, Fri"). */
const availWords = (ws: readonly number[]): string => {
  const set = new Set(ws);
  if (set.size === 7) return 'Every day';
  if (set.size === 5 && [1, 2, 3, 4, 5].every((d) => set.has(d))) return 'Weekdays';
  return daysText([1, 2, 3, 4, 5, 6, 0].filter((d) => set.has(d)));
};
/**
 * Settings › Exercise (Your week, 27 Dec, D8): one row for each of set-up's pages, each opening that same page from
 * what is saved, with Save: what you plan, Your training and Your training week (with Weight training), Cardio (with
 * it), Set sessions and Your week. Once Exercise is set up.
 */
function ExerciseRows(): ReactNode {
  if (needsSetup('exercise')) return null;
  const c = cfg(),
    s = c.settings,
    ex = exerciseOf(c).plan,
    cardio = ex?.cardio,
    tr = c.trainer ? cleanAnswers(c.trainer) : null,
    lifts = s.lifts > 0,
    // A goal plan is stored as your own week with a goal, and is still cardio planned (as set-up's draft reads it).
    sports = !!cardio && (!cardio.own || !!cardio.goal),
    long = sports ? longNow() : null,
    // Set-up audit W2 (1 Jan): a goal plan's own week, its count and long session's day, as Today has it.
    gw = goalWeekNow(),
    goalNoun = cardio?.goal ? { run: 'run', cycle: 'ride', swim: 'swim', row: 'row' }[goalAct(cardio.goal.dist)] : '',
    classes = !!cardio?.fixed.some((x) => x.act === 'class'),
    // Walks alone are cardio planned too (review of the merge, 1 Jan): Walking, with a Cardio row.
    walks = !sports && !classes && !!cardio?.extra?.some((x) => x.act === 'walk'),
    sets = [
      ...(cardio?.fixed ?? []).filter((x) => !x.any).map((x) => `${sessionName(x)} ${DN[x.day]}`),
      ...(cardio?.extra ?? []).filter((x) => x.act === 'other').map((x) => `${x.name || 'Other'} ${daysText(x.days)}`),
    ],
    row = (k: ExPage, title: string, value: string, id: string = k, until?: ExPage) => (
      <RowBtn
        key={id}
        title={title}
        meta={value || undefined}
        chevron
        opener={`ex-${id}`}
        onClick={() => editExercise(k, until)}
      />
    );
  return (
    <>
      {row(
        'ex-plan',
        'What you plan',
        [lifts ? 'Weight training' : '', sports || classes ? 'Cardio' : walks ? 'Walking' : '']
          .filter(Boolean)
          .join(', '),
      )}
      {lifts
        ? row(
            'ex-training',
            'Your training',
            [
              (tr?.place ?? 'gym') === 'home' ? 'Home' : 'Gym',
              LEVELS.find((x) => x.v === tr?.level)?.l ?? '',
              // Lose fat, build muscle picked on Nutrition's Your weight trains as Build muscle, which is what the
              // training page shows: said so, and where it came from (review: the partner's row).
              tr?.aim === 'recomp' && !liftAims().some((a) => a.v === 'recomp')
                ? 'Build muscle · from your weight aim'
                : (AIMS.find((x) => x.v === tr?.aim)?.l ?? ''),
            ]
              .filter(Boolean)
              .join(' · '),
          )
        : null}
      {lifts
        ? row(
            'ex-lift-week',
            'Days and times',
            // The days you could lift and the times (item 5, 31 Dec), not the days the workouts landed on.
            [
              // "My days off" with a rota (walkthrough N4): said, not "Every day".
              ex?.split?.daysOff && offDaysNow() === 'rota'
                ? 'My days off'
                : availWords(s.liftAvail ?? ex?.split?.weekdays ?? []),
              `${s.lifts} a week`,
              ex?.split?.length ? `${ex.split.length} min` : '',
              gymTimesWords(),
            ]
              .filter(Boolean)
              .join(' · '),
          )
        : null}
      {sports && cardio
        ? row(
            // Cardio, Your cardio goal when it shows, then Your cardio week, Next until its Save (review R1).
            'ex-cardio',
            'Cardio',
            [
              // One story with the hub and Your first week (walkthrough C15).
              cardioWords(),
              // Each activity's own length when they have one (open point 4); a goal plan's come from the goal.
              gw ? '' : cardioLengths(cardio),
              // The day the week really has it on (F3, H3: it said the day asked for while the plan had none).
              gw
                ? gw.long != null
                  ? `long ${goalNoun} ${DN[gw.long]}`
                  : ''
                : long != null
                  ? `longer one ${DN[long]}`
                  : '',
              cardioTimes(),
            ]
              .filter(Boolean)
              .join(' · '),
            'ex-cardio',
            'ex-cardio-week',
          )
        : walks
          ? row('ex-cardio', 'Cardio', cardioValue(), 'ex-cardio', 'ex-cardio-week')
          : null}
      <GoalRow />
      {/* Set-up audit F9 (1 Jan): set sessions are added on Your cardio week, or on Your week with weights only (review
          of the merge): the row shows whenever weights or cardio is planned. */}
      {/* It opens Your cardio week (its days, sessions and set sessions), so it is named for it (review R1). */}
      {sports || classes || walks
        ? row(
            'ex-cardio-week',
            'Your cardio week',
            sets.length ? `Set sessions: ${sets.join(', ')}` : 'No set sessions',
            'sets',
          )
        : lifts
          ? row('ex-preview', 'Set sessions', sets.join(', ') || 'None', 'sets')
          : null}
      {row('ex-preview', 'Your week', '')}
    </>
  );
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
  const s = cfg().settings,
    // Weight training's own rows only with weight training (persona round 2, item 8: a runner saw "Your own · 0 days").
    lifts = s.lifts > 0;
  return (
    <>
      <NavBar title="Exercise" />
      <Group id="ex-set">
        <ExerciseRows />
      </Group>
      {/* One row per thing (set-up audit C15): the old "Cardio and classes" page went; its saved routes are here. */}
      {lifts ? (
        <Group id="ex-more">
          <Go k="programme" value={programmeValue()} />
        </Group>
      ) : null}
      <Routes />
      {/* Workout extras (23 Dec, audit item 12): the optional effort tap, off until switched on. */}
      {s.track.train && lifts ? (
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
 *  are never shown), meals a day (the aims and recipe portions follow it), the targets (with macros or Just show my
 *  targets), the protein guide, the nutrients worth watching and, once a recipe import is live, the Recipes switches. */
export function NutritionSettings(): ReactNode {
  useEffect(() => {
    void loadRecipeStatus();
  }, []);
  const c = cfg(),
    s = c.settings,
    // The targets show with macros and with Just show my targets (batch E); ticking meals weighs nothing.
    targets = showsTargets(s.track),
    recipes = recipeStatus() === true;
  return (
    <>
      <NavBar title="Nutrition" />
      <div className="list group">
        <FineTune area="diet" />
        {/* The weight aim the targets were worked out for (set-up audit C6): shown, and changed in Fine-tune. */}
        {(s.worked ?? s.calc) ? (
          <RowBtn
            title="Weight aim"
            value={aimWords(s.worked ?? s.calc)}
            chevron
            opener="set-aim"
            onClick={() => fineTune('diet')}
          />
        ) : null}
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
      {/* Targets only while they are shown (18 Dec; batch E): "Tick meals" weighs nothing. */}
      {targets ? (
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

/** Allergies as chips (picked: a tick as well as the colour), kept with the meal preferences. The foot names recipes
 *  only once an import is live. */
function Allergies({ recipes }: { recipes: boolean }): ReactNode {
  const list = answersNow(cfg()).allergens,
    on = (a: Allergen): boolean => list.includes(a),
    toggle = (a: Allergen): void => A.setAllergies(on(a) ? list.filter((x) => x !== a) : [...list, a]);
  return (
    <section className="sgroup" aria-labelledby="nu-allergies">
      <h2 className="over" id="nu-allergies">
        Allergies
      </h2>
      <div className="chips wrap tap" role="group" aria-labelledby="nu-allergies">
        {ALLERGENS.map((a) => (
          <button
            key={a}
            type="button"
            className={`chip${on(a) ? ' on' : ''}`}
            aria-pressed={on(a)}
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

/** The hub's rows' values: "Your own · 3 days · Pilates weekly", "No limits · targets only · 125 g protein". */
export function exerciseValue(): string {
  const s = cfg().settings,
    cardio = cardioValue();
  return [s.track.train && hasGymPlan() ? programmeValue() : '', cardio === 'None' ? '' : cardio]
    .filter(Boolean)
    .join(' · ');
}
/** The diet, how food is tracked (batch E, review #28) and, with targets, the protein a day; "Not set up" until
 *  Nutrition is (nobody chose its starting values). */
export const nutritionValue = (): string => {
  const c = cfg(),
    s = c.settings,
    pick = pickOf(s.track.food, s.macroBy === 'meal');
  if (needsSetup('diet', c)) return 'Not set up';
  return [
    DIET_NAME[dietNow(c)],
    pick ? pickWord(pick) : '',
    showsTargets(s.track) && s.protein > 0 ? `${s.protein} g protein` : '',
  ]
    .filter(Boolean)
    .join(' · ');
};

/** The weight aim in words, for Settings › Nutrition: "Lose · Gentle", "Lose fat, build muscle". */
function aimWords(w: { aim: keyof typeof AIM; pace?: keyof typeof PACE | undefined } | undefined): string {
  if (!w) return '';
  return [AIM[w.aim].l, w.pace ? PACE[w.pace].l : ''].filter(Boolean).join(' · ');
}
