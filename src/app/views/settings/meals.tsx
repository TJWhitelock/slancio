// Meals: the options for each meal (segmented by meal), and the way to the meal preferences (pinned favourites replaced
// the meal planned for each weekday in Phase I). Opened from Meal ideas only until food rework PR 4 removes both.
import type { ReactNode } from 'react';
import { SLOTN, SLOTS } from '../../../shared/model/defaults.ts';
import { cfg } from '../../lib/docs.ts';
import { suggestionsOn } from '../../lib/diet.ts';
import { macrosOnDay } from '../../lib/dated.ts';
import { today } from '../../../shared/model/dates.ts';
import { go, openSheet, setUi, ui } from '../../lib/ui.ts';
import * as A from '../../lib/actions.ts';
import { EditRow, RadioGrid, RowBtn } from '../../components/ui.tsx';
import type { Slot } from '../../../shared/model/types.ts';

import { Group } from './parts.tsx';
import { NavBar } from '../../components/NavBar.tsx';
import { Misfits } from './mealplan.tsx';
import { misfits } from '../../../shared/model/rotations.ts';
import { Plus } from '../../components/icons.tsx';

export function Meals(): ReactNode {
  const c = cfg(),
    sl = ui.editingSlot,
    stale = misfits(
      SLOTS.flatMap((x) => c.meals[x].map((m) => m.id)),
      c.settings.mealPrefs,
    );
  return (
    <>
      <NavBar title="Meals" />
      {c.settings.track.food === 'meals' && stale.length ? (
        <Misfits meals={stale} prefs={c.settings.mealPrefs} onMeals weeks={suggestionsOn(c, today())} />
      ) : null}
      <RadioGrid
        items={SLOTS.map((v) => ({ v, l: SLOTN[v].split(' ')[0] ?? v }))}
        value={sl}
        onPick={(v: Slot) => setUi({ editingSlot: v })}
        label="Meal"
        cols={2}
      />
      <section className="sgroup" aria-labelledby="mo-h">
        <h2 className="over" id="mo-h">
          Options
        </h2>
        <ul className="rows group">
          {c.meals[sl].map((m, i) => (
            <EditRow key={m.id + i} onTap={() => openSheet({ k: 'mealOption', i })}>
              <span>{m.n}</span>
              {macrosOnDay(today()) ? (
                <small className="num">
                  About {c.settings.track.kcal ? `${m.kcal} kcal · ` : ''}
                  {m.p} g protein
                </small>
              ) : null}
            </EditRow>
          ))}
          <li className="row">
            <button
              type="button"
              className="rowbtn"
              onClick={() => {
                const i = A.addMealOption();
                openSheet({ k: 'mealOption', i });
              }}
            >
              <span className="lead">
                <Plus />
              </span>
              <span className="lbl">
                <span className="what">Add an option</span>
              </span>
            </button>
          </li>
        </ul>
      </section>
      <Group id="md-h">
        {/* Pinned favourites replace the old meal for each day (Phase I). */}
        <RowBtn
          title="Meal preferences"
          meta="Pinned favourites, foods to leave out, budget"
          chevron
          opener="page-mealprefs"
          onClick={() => go('more', 'mealprefs')}
        />
      </Group>
    </>
  );
}
