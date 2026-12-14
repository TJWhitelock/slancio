// Settings: your habits (add, change, remove) and which daily items show on Today.
import type { ReactNode } from 'react';
import { cfg } from '../../lib/docs.ts';
import * as A from '../../lib/actions.ts';
import { EditRow, RowBtn, TickRow } from '../../components/ui.tsx';
import { stepsValue } from './groups.tsx';
import { NumRow } from './targets.tsx';
import { goalText } from '../../lib/habits.ts';
import { MAX_HABITS } from '../../lib/changes/plan.ts';
import { openSheet } from '../../lib/ui.ts';
import { shownHabit } from '../../lib/dated.ts';
import { today } from '../../../shared/model/dates.ts';

import { NavBar } from '../../components/NavBar.tsx';

export function Look(): ReactNode {
  const c = cfg(),
    s = c.settings,
    sh = s.show;
  const tg = (k: string, l: string, d: string) => (
    <TickRow key={k} on={sh[k] !== false} onTap={() => A.toggleShow(k)} label={l} sub={d} />
  );
  return (
    <>
      <NavBar title="Habits and body" />
      {/* The daily targets for steps and brisk minutes live here (programme review H2: reachable with Exercise off). */}
      {s.track.habits ? (
        <div className="list group">
          <RowBtn
            title="Steps"
            value={stepsValue()}
            chevron
            haspopup
            opener="set-steps"
            onClick={() => openSheet({ k: 'setting', key: 'steps' })}
          />
          <NumRow k="brisk" />
        </div>
      ) : null}
      <section className="card">
        <h2>Your habits</h2>
        {c.settings.track.habits ? (
          <>
            {c.habits.length ? (
              <ul className="rows">
                {/* Named as Today names them (review r1 M3): the steps habit by its target. */}
                {c.habits
                  .map((x) => shownHabit(today(), x))
                  .map((h) => (
                    <EditRow key={h.k} onTap={() => openSheet({ k: 'habit', id: h.k })}>
                      <b>
                        <span className="sr">Change </span>
                        {h.label}
                      </b>
                      <small>{[goalText(h) || 'Tick when done', h.sub].filter(Boolean).join('. ')}</small>
                    </EditRow>
                  ))}
              </ul>
            ) : (
              <small>No habits yet.</small>
            )}
            {c.habits.length < MAX_HABITS ? (
              <button type="button" className="btn tonal" onClick={() => openSheet({ k: 'habit', id: null })}>
                Add a habit
              </button>
            ) : (
              <small>You have {MAX_HABITS} habits, the most you can have.</small>
            )}
          </>
        ) : (
          <small>Daily habits are switched off. Switch them on in What you track to add your own.</small>
        )}
      </section>
      <section className="card">
        <h2>Show on Today</h2>
        <ul className="rows">
          {c.settings.track.habits
            ? c.habits.map((x) => shownHabit(today(), x)).map((h) => tg(h.k, h.label, h.sub))
            : null}
          {c.settings.track.habits ? tg('brisk', 'Brisk minutes', 'Walking or cardio for your heart') : null}
          {c.settings.track.weight ? tg('weigh', 'Weigh-in', 'On your weigh-in days') : null}
          {c.settings.track.weight ? tg('period', 'Period button', 'Explains weight jumps on the chart') : null}
        </ul>
      </section>
    </>
  );
}
