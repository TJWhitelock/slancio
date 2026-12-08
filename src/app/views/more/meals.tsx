// More: The meal options editor.
import type { ReactNode } from 'react';
import { dayFull } from '../../../shared/model/dates.ts';
import { SLOTN, SLOTS } from '../../../shared/model/defaults.ts';
import { cfg } from '../../lib/docs.ts';
import { go, openSheet, setUi, ui } from '../../lib/ui.ts';
import * as A from '../../lib/actions.ts';
import { Chips, EditRow } from '../../components/ui.tsx';
import type { Slot } from '../../../shared/model/types.ts';

import { Back, WEEK } from './parts.tsx';
import { Misfits } from './mealplan.tsx';
import { misfits } from '../../../shared/model/rotations.ts';
import { ChevronRight, Plus } from '../../components/icons.tsx';
import { ChoiceField } from '../../components/pickers.tsx';

export function Meals(): ReactNode {
  const c = cfg(),
    sl = ui.editingSlot,
    stale = misfits(
      SLOTS.flatMap((x) => c.meals[x].map((m) => m.id)),
      c.settings.mealPrefs,
    );
  return (
    <>
      <Back />
      <h1>Meals</h1>
      {c.settings.track.food === 'meals' && stale.length ? (
        <Misfits meals={stale} prefs={c.settings.mealPrefs} />
      ) : null}
      {c.settings.track.food === 'meals' ? (
        <section className="card navlist">
          <button type="button" className="navrow" onClick={() => go('more', 'mealplan')}>
            <span className="lbl">
              <b>Ideas for your week</b>
              <small>Weeks of meals that fit your diet, budget, time and allergies</small>
            </span>
            <ChevronRight />
          </button>
          <button type="button" className="navrow" onClick={() => go('more', 'shopping')}>
            <span className="lbl">
              <b>Shopping list</b>
              <small>What this week's meals need</small>
            </span>
            <ChevronRight />
          </button>
        </section>
      ) : null}
      <Chips
        items={SLOTS.map((v) => ({ v, l: SLOTN[v].split(' ')[0] ?? v }))}
        value={sl}
        onPick={(v: Slot) => setUi({ editingSlot: v })}
        label="Meal"
      />
      <section className="card">
        <h2>Options</h2>
        <ul className="rows">
          {c.meals[sl].map((m, i) => (
            <EditRow key={m.id + i} onTap={() => openSheet({ k: 'mealOption', i })}>
              <span>{m.n}</span>
              <small className="num">
                About {c.settings.track.kcal ? `${m.kcal} kcal · ` : ''}
                {m.p} g protein
              </small>
            </EditRow>
          ))}
        </ul>
        <button
          type="button"
          className="addrow"
          onClick={() => {
            const i = A.addMealOption();
            openSheet({ k: 'mealOption', i });
          }}
        >
          <Plus />
          Add an option
        </button>
      </section>
      <section className="card">
        <h2>Default for each day</h2>
        <div className="stack">
          {WEEK.map((n) => (
            <ChoiceField
              key={n}
              label={dayFull(n)}
              value={c.picks[n]?.[sl] ?? ''}
              items={[...c.meals[sl].map((o) => ({ v: o.id, l: o.n })), { v: 'out', l: 'Eating out' }]}
              onChange={(v) => A.setPick(n, sl, v)}
            />
          ))}
        </div>
      </section>
    </>
  );
}
