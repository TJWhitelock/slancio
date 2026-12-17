// Festive mode's two pieces of screen (15 Dec): its switch in Appearance (December only) and Today's countdown line.
import type { ReactNode } from 'react';
import { today } from '../../shared/model/dates.ts';
import * as A from '../lib/actions.ts';
import { cfg } from '../lib/docs.ts';
import { Switch } from '../views/settings/parts.tsx';
import { festiveLine, festiveMonth, festiveOn } from './festive.ts';

/** Appearance's December section: shown only in December. */
export function FestiveSwitch(): ReactNode {
  if (!festiveMonth(today())) return null;
  const on = festiveOn();
  return (
    <section className="sgroup" aria-labelledby="ap-dec">
      <h2 className="over" id="ap-dec">
        December
      </h2>
      <div className="list group">
        <Switch id="ap-festive" title="Festive mode" sub="Until 31 Dec" on={on} flip={() => A.setFestive(!on)} />
      </div>
      {on ? <small className="foot">Your colour shows when Festive mode is off.</small> : null}
    </section>
  );
}
/** Today's top card: "N days to Christmas" and so on, on today's date only, while festive mode is on. */
export function FestiveLine({ d }: { d: string }): ReactNode {
  const line = d === today() && festiveOn(d, cfg().settings) ? festiveLine(d) : null;
  return line ? <p className="xmas num">{line}</p> : null;
}
