import type { ReactNode } from 'react';
import { DIET_NAME, DIETS, dietNow, nutrientsFor } from '../../lib/diet.ts';
import { cfg } from '../../lib/docs.ts';
import { today } from '../../../shared/model/dates.ts';
import * as A from '../../lib/actions.ts';
import { ChoiceRows, RowBtn } from '../../components/ui.tsx';

/** The diet type as choice rows: picking another applies it from today, with Undo (the same diet again does
 *  nothing). */
export function DietPicker(): ReactNode {
  const d = dietNow(cfg());
  return (
    <ChoiceRows label="Diet" className="group">
      {DIETS.map((v) => (
        <RowBtn
          key={v}
          title={DIET_NAME[v]}
          checked={v === d}
          onClick={() => {
            if (v !== d) A.setDietType(v);
          }}
        />
      ))}
    </ChoiceRows>
  );
}

/** The nutrients worth watching on the diet now (Phase L6, research §4.3): one short line each, not a lesson, with the
 *  oily fish line where fish is eaten; vitamin D from October to March only. No GP or pharmacist line (owner, 17 Dec). */
export function Nutrients(): ReactNode {
  const n = nutrientsFor(dietNow(cfg()), today());
  return (
    <section className="sgroup" aria-labelledby="dn-h">
      <h2 className="over" id="dn-h">
        Worth watching
      </h2>
      {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
      <ul className="rows group" role="list">
        {n.list.map((x) => (
          <li key={x.k} className="row plain">
            <span className="lbl">
              <span className="what">{x.name}</span>
              <small>{x.line}</small>
            </span>
          </li>
        ))}
      </ul>
      {n.fishLine ? <small className="foot">{n.fishLine}</small> : null}
    </section>
  );
}
