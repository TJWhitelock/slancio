// Settings → Meals: the options for each meal (segmented by meal), and which one is planned on each weekday (a row
// per day; picking opens a sheet). Meal ideas and the shopping list live on Eat now.
import type { ReactNode } from 'react';
import { dayFull } from '../../../shared/model/dates.ts';
import { SLOTN, SLOTS } from '../../../shared/model/defaults.ts';
import { cfg } from '../../lib/docs.ts';
import { openSheet, setUi, ui } from '../../lib/ui.ts';
import * as A from '../../lib/actions.ts';
import { EditRow, RadioGrid, RowBtn } from '../../components/ui.tsx';
import type { Slot } from '../../../shared/model/types.ts';

import { Group, WEEK } from './parts.tsx';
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
  const name = (id: string): string => (id === 'out' ? 'Eating out' : (c.meals[sl].find((o) => o.id === id)?.n ?? ''));
  return (
    <>
      <NavBar title="Meals" />
      {c.settings.track.food === 'meals' && stale.length ? (
        <Misfits meals={stale} prefs={c.settings.mealPrefs} />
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
              <small className="num">
                About {c.settings.track.kcal ? `${m.kcal} kcal · ` : ''}
                {m.p} g protein
              </small>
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
      <Group id="md-h" title="Default for each day">
        {WEEK.map((n) => (
          <RowBtn
            key={n}
            title={dayFull(n)}
            value={<span className="clip">{name(c.picks[n]?.[sl] ?? '') || 'Choose'}</span>}
            chevron
            haspopup
            opener={`pick-${n}`}
            onClick={() => openSheet({ k: 'mealPick', weekday: n, slot: sl })}
          />
        ))}
      </Group>
    </>
  );
}
