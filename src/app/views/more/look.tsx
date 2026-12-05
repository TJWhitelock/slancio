// More: Colour and which habits show on Today.
import type { ReactNode } from 'react';
import { ACC } from '../../../shared/model/defaults.ts';
import { cfg } from '../../lib/docs.ts';
import * as A from '../../lib/actions.ts';
import { TickRow } from '../../components/ui.tsx';
import { isDark } from '../../lib/theme.ts';
import type { Accent } from '../../../shared/model/types.ts';

import { Back } from './parts.tsx';

export function Look(): ReactNode {
  const c = cfg(),
    s = c.settings,
    sh = s.show,
    dark = isDark();
  const tg = (k: string, l: string, d: string) => (
    <TickRow key={k} on={sh[k] !== false} onTap={() => A.toggleShow(k)} label={l} sub={d} />
  );
  return (
    <>
      <Back />
      <h1>Look and Today screen</h1>
      <section className="card">
        <h2>Colour</h2>
        <div className="btns">
          {(Object.keys(ACC) as Accent[]).map((k) => (
            <button
              type="button"
              key={k}
              className={`sw${s.accent === k ? ' on' : ''}`}
              style={{ background: ACC[k][dark ? 'd' : 'l'][0] }}
              onClick={() => A.setAccent(k)}
              aria-label={k}
              aria-pressed={s.accent === k}
            />
          ))}
        </div>
      </section>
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
