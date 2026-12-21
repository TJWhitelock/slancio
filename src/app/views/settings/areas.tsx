// Settings, one home each (combined review, 14 Dec): the hub has a row per area, each opening its own page with every
// setting of that area (no Targets and dates or Goals pages repeating them). Exercise: Your programme, Cardio and
// classes, steps. Nutrition: diet, meal suggestions and preferences, the meals, and the food targets.
import type { ReactNode } from 'react';
import { DIET_NAME, dietNow } from '../../lib/diet.ts';
import { cfg } from '../../lib/docs.ts';
import { go, openSheet, PAGES } from '../../lib/ui.ts';
import { RadioGrid, RowBtn } from '../../components/ui.tsx';
import * as A from '../../lib/actions.ts';
import { STRETCH_SIZES, stretchHabit } from '../../lib/stretch.ts';
import { STRETCH_HELP } from '../../components/sheets/stretch.tsx';
import { NavBar } from '../../components/NavBar.tsx';
import { programmeValue } from '../train/Split.tsx';
import { cardioValue } from './groups.tsx';
import { Group } from './parts.tsx';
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
      </Group>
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
 *  stretch library and "What stretching does", opened only by choice. */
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
        <RowBtn title="What stretching does" chevron haspopup onClick={() => openSheet(STRETCH_HELP)} />
      </div>
    </section>
  );
}
const TICK_ANSWERS: readonly { v: 'always' | 'never'; l: string }[] = [
  { v: 'always', l: 'Yes, always' },
  { v: 'never', l: 'No, keep them separate' },
];

/** Settings → Nutrition: the diet (its page has meal suggestions, preferences and the protein guide), the meals, and
 *  the food targets. */
export function NutritionSettings(): ReactNode {
  const c = cfg(),
    s = c.settings;
  return (
    <>
      <NavBar title="Nutrition" />
      <Group id="nu-set">
        <Go k="diettype" title="Diet" value={DIET_NAME[dietNow(c)]} />
        <Go k="meals" />
      </Group>
      {/* Targets only with Track macros (18 Dec): "Tick it's done" weighs nothing. */}
      {s.track.food !== 'mfp' ? null : (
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
      )}
    </>
  );
}

/** The hub's rows' values: "Your own · 3 days · Pilates weekly", "Vegetarian · 100 g protein". */
export function exerciseValue(): string {
  const s = cfg().settings,
    cardio = cardioValue();
  return [s.track.train ? programmeValue() : '', cardio === 'None' ? '' : cardio].filter(Boolean).join(' · ');
}
export const nutritionValue = (): string => {
  const c = cfg();
  return c.settings.track.food === 'mfp'
    ? `${DIET_NAME[dietNow(c)]} · ${c.settings.protein} g protein`
    : DIET_NAME[dietNow(c)];
};
