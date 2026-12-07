// Settings: which habits show on Today.
import type { ReactNode } from 'react';
import { cfg } from '../../lib/docs.ts';
import * as A from '../../lib/actions.ts';
import { TickRow } from '../../components/ui.tsx';

import { Back } from './parts.tsx';

export function Look(): ReactNode {
  const c = cfg(),
    s = c.settings,
    sh = s.show;
  const tg = (k: string, l: string, d: string) => (
    <TickRow key={k} on={sh[k] !== false} onTap={() => A.toggleShow(k)} label={l} sub={d} />
  );
  return (
    <>
      <Back />
      <h1>Today screen</h1>
      <section className="card">
        <h2>Show on Today</h2>
        <ul className="rows">
          {c.habits.map((h) => tg(h.k, h.label, h.sub))}
          {tg('brisk', 'Brisk minutes', 'Walking or cardio for your heart')}
          {tg('weigh', 'Weigh-in', 'On your weigh-in days')}
          {tg('period', 'Period button', 'Explains weight jumps on the chart')}
        </ul>
        <small>Hidden items stop counting towards your daily ticks.</small>
      </section>
    </>
  );
}
