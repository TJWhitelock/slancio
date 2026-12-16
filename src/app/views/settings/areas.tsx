// Settings, one home each (combined review, 14 Dec): the hub has a row per area, each opening its own page with every
// setting of that area (no Targets and dates or Goals pages repeating them). Exercise: Your programme, Cardio and
// classes, steps. Nutrition: diet, meal suggestions and preferences, the meals, and the food targets.
import type { ReactNode } from 'react';
import { DIET_NAME, dietNow } from '../../lib/diet.ts';
import { cfg } from '../../lib/docs.ts';
import { go, PAGES } from '../../lib/ui.ts';
import * as Act from '../../lib/actions.ts';
import { RowBtn, TickRow } from '../../components/ui.tsx';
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

/** Brisk minutes' weekly target and whether they show on Today. */
export function BriskRows(): ReactNode {
  const on = cfg().settings.show.brisk !== false;
  return (
    <>
      <div className="list group">
        <NumRow k="brisk" />
      </div>
      <ul className="rows">
        <TickRow
          on={on}
          onTap={() => Act.toggleShow('brisk')}
          label="Brisk minutes on Today"
          sub="Walking or cardio for your heart"
        />
      </ul>
    </>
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
      {s.track.habits ? (
        <section className="sgroup" aria-labelledby="ex-brisk">
          <h2 className="over" id="ex-brisk">
            Brisk minutes
          </h2>
          <BriskRows />
        </section>
      ) : null}
    </>
  );
}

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
      <Group id="nu-tg" title="Targets">
        {s.track.kcal ? <NumRow k="kcal" /> : null}
        <NumRow k="protein" />
        <NumRow k="carbs" />
        <NumRow k="fat" />
        <NumRow k="fibre" />
      </Group>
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
  return `${DIET_NAME[dietNow(c)]} · ${c.settings.protein} g protein`;
};
