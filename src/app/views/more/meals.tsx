// More: The meal options editor.
import type { ReactNode } from 'react';
import { DN } from '../../../shared/model/dates.ts';
import { SLOTN, SLOTS } from '../../../shared/model/defaults.ts';
import { cfg } from '../../lib/docs.ts';
import { openSheet, setUi, ui } from '../../lib/ui.ts';
import * as A from '../../lib/actions.ts';
import { Chips, EditRow } from '../../components/ui.tsx';
import type { Slot } from '../../../shared/model/types.ts';

import { Back, WEEK } from './parts.tsx';

export function Meals(): ReactNode {
  const c = cfg(),
    sl = ui.editingSlot;
  return (
    <>
      <Back />
      <h1>Meals</h1>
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
                About {m.kcal} kcal · {m.p} g protein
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
          + Add an option
        </button>
      </section>
      <section className="card">
        <h2>Default for each day</h2>
        <div className="stack">
          {WEEK.map((n) => (
            <label className="f" key={n}>
              {DN[n]}
              <select value={c.picks[n]?.[sl] ?? ''} onChange={(e) => A.setPick(n, sl, e.target.value)}>
                {c.picks[n]?.[sl] ? null : <option value="">Choose</option>}
                {c.meals[sl].map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.n}
                  </option>
                ))}
                <option value="out">Eating out</option>
              </select>
            </label>
          ))}
        </div>
      </section>
    </>
  );
}
