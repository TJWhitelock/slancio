// Settings → Units (owner, 16 Dec, the recommended option): four choices, set once; every screen then shows and asks in
// them. Data stays in kg, cm and km. Lifting weights stay in kg.
import type { ReactNode } from 'react';
import type { Units as U } from '../../../shared/model/types.ts';
import * as A from '../../lib/actions.ts';
import { fmtDist, fmtWeight, unitsNow } from '../../lib/units.ts';
import { RadioGrid } from '../../components/ui.tsx';
import { NavBar } from '../../components/NavBar.tsx';

/** For the Settings row (batch D, Tom's review item 28: the whole set, now measurements matter): "Metric",
 *  "Imperial", or each unit in the page's order, weight, height, distance and measurements ("kg, ft and in, km, cm"). */
export function unitsText(u: U = unitsNow()): string {
  if (u.w === 'kg' && u.h === 'cm' && u.d === 'km' && u.m === 'cm') return 'Metric';
  if (u.w !== 'kg' && u.h === 'ft' && u.d === 'mi' && u.m === 'in') return 'Imperial';
  return [
    u.w === 'st' ? 'st and lb' : u.w,
    u.h === 'ft' ? 'ft and in' : 'cm',
    u.d === 'mi' ? 'miles' : 'km',
    u.m === 'in' ? 'inches' : 'cm',
  ].join(', ');
}

export function Units(): ReactNode {
  const u = unitsNow(),
    set = (p: Partial<U>): void => A.setUnits({ ...u, ...p });
  return (
    <>
      <NavBar title="Units" />
      <section className="card units" aria-label="Units">
        <div className="f">
          <span aria-hidden="true">Weight</span>
          <RadioGrid
            label="Weight"
            className="seg tap"
            items={[
              { v: 'kg', l: 'kg' },
              { v: 'st', l: 'st and lb' },
              { v: 'lb', l: 'lb' },
            ]}
            value={u.w}
            onPick={(w) => set({ w })}
          />
        </div>
        <div className="f">
          <span aria-hidden="true">Height</span>
          <RadioGrid
            label="Height"
            className="seg tap"
            items={[
              { v: 'cm', l: 'cm' },
              { v: 'ft', l: 'ft and in' },
            ]}
            value={u.h}
            onPick={(h) => set({ h })}
          />
        </div>
        <div className="f">
          <span aria-hidden="true">Distance</span>
          <RadioGrid
            label="Distance"
            className="seg tap"
            items={[
              { v: 'km', l: 'km' },
              { v: 'mi', l: 'miles' },
            ]}
            value={u.d}
            onPick={(d) => set({ d })}
          />
        </div>
        <div className="f">
          <span aria-hidden="true">Body measurements</span>
          <RadioGrid
            label="Body measurements"
            className="seg tap"
            items={[
              { v: 'cm', l: 'cm' },
              { v: 'in', l: 'inches' },
            ]}
            value={u.m}
            onPick={(m) => set({ m })}
          />
        </div>
      </section>
      <section className="sgroup" aria-labelledby="un-ex">
        <h2 className="over" id="un-ex">
          Shown like this
        </h2>
        <ul className="rows group">
          <li className="row">
            <span className="lbl">
              <span className="what">Weigh-in</span>
            </span>
            <span className="val num">{fmtWeight(80, u.w)}</span>
          </li>
          <li className="row">
            <span className="lbl">
              <span className="what">Run</span>
            </span>
            <span className="val num">{fmtDist(5, u.d)}</span>
          </li>
        </ul>
        <small className="foot">Lifting weights stay in kg.</small>
      </section>
    </>
  );
}
