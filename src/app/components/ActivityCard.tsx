// Activity minutes (owner, 16 Dec, the recommended option): the week's brisk walking and cardio against the weekly
// target, on Exercise (and Week review when Exercise is off). Cardio comes from the sessions logged; brisk walking is
// typed here, for the day on screen. It replaced the daily "Brisk walking or cardio" row on Today.
import type { ReactNode } from 'react';
import { addD, num, today, wkStart } from '../../shared/model/dates.ts';
import * as A from '../lib/actions.ts';
import { briskDaily, cardioMins } from '../lib/activemins.ts';
import { firstWeekStats, weekStats, weekTargets } from '../lib/dated.ts';
import { readDay } from '../lib/docs.ts';
import { Bar, SaveOnLeave } from './ui.tsx';

/** Whether the card shows for the week of `d`: from 14 Dec, with a weekly target, and Exercise or the daily habits
 *  tracked, as the week's score counts it (weekTargets). A target of 0 leaves it out. */
export function activityShown(d: string): boolean {
  return weekTargets(d).some((x) => x.k === 'brisk') && !briskDaily(wkStart(d));
}

export function ActivityCard({ d }: { d: string }): ReactNode {
  if (!activityShown(d)) return null;
  // The first week from a mid-week start: its share, as the week's score counts it (M1, 31 Dec).
  const st = firstWeekStats(weekStats(d)),
    ws = wkStart(d),
    t = today(),
    days = Array.from({ length: 7 }, (_, i) => addD(ws, i)).filter((x) => x <= t),
    cardio = days.reduce((n, x) => n + cardioMins(readDay(x)), 0),
    brisk = days.reduce((n, x) => n + (readDay(x).brisk || 0), 0),
    rec = readDay(d),
    parts = [cardio ? `Cardio ${cardio}` : '', brisk ? `brisk walking ${brisk}` : ''].filter(Boolean).join(' · ');
  return (
    <section className="sgroup" aria-labelledby="act-h">
      <h2 className="sect" id="act-h">
        Activity minutes
      </h2>
      <div className="group actcard">
        <p className="m0 num">
          <b className="big">{st.brisk}</b> of {st.briskTarget} this week
        </p>
        <Bar v={st.brisk} t={st.briskTarget} />
        <small>
          {parts ? `${parts.charAt(0).toUpperCase()}${parts.slice(1)}. ` : ''}Counts anything brisk or harder.
        </small>
        {/* Today only (review r1 #1): a week gone by is for reading, and its days may be saved as they were. */}
        {d === t ? (
          // biome-ignore lint/a11y/noLabelWithoutControl: SaveOnLeave renders the input inside this label
          <label className="f">
            <span aria-hidden="true">Brisk walking today (min)</span>
            <SaveOnLeave
              hideLabel
              type="number"
              key={`act${d}`}
              value={rec.brisk}
              onCommit={(v) => A.setBrisk(num(v), d)}
              label="Brisk walking today in minutes"
              mode="numeric"
            />
          </label>
        ) : null}
      </div>
    </section>
  );
}
