// Settings → Habits: your habits (add, change, remove), when each is due and how it has gone lately, the steps target,
// and which habits show on Today. Habits only (15 Dec decisions): brisk minutes are in Exercise, the weigh-in in What
// you track beside the other body things.
import { numbersHidden, shownLabel } from '../../lib/hidenumbers.ts';
import type { ReactNode } from 'react';
import { areaOn } from '../../lib/areas.ts';
import { cfg } from '../../lib/docs.ts';
import { BriskRows } from './areas.tsx';
import * as A from '../../lib/actions.ts';
import { EditRow, RowBtn, TickRow } from '../../components/ui.tsx';
import { stepsValue } from './groups.tsx';
import { goalText, habitLonger, habitRecent, longerText, recentText, whenText } from '../../lib/habits.ts';
import { MAX_HABITS } from '../../lib/changes/plan.ts';
import { openSheet } from '../../lib/ui.ts';
import { planOn, shownHabit } from '../../lib/dated.ts';
import { today } from '../../../shared/model/dates.ts';
import type { Habit } from '../../../shared/model/types.ts';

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
      <NavBar title="Habits" />
      {/* The steps target lives here (programme review H2: reachable with Exercise off). */}
      {/* Brisk minutes' home is Exercise; with Exercise off they stay here, so they can still be reached (programme
          review H2, Fable's habits review). */}
      {s.track.habits && !areaOn('exercise', c) ? <BriskRows /> : null}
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
                  .map((x) => ({ ...x, label: shownLabel(x.label) }))
                  .map((h) => (
                    <EditRow key={h.k} onTap={() => openSheet({ k: 'habit', id: h.k })}>
                      <b>
                        <span className="sr">Change </span>
                        {h.label}
                      </b>
                      <small>
                        {[(numbersHidden() ? '' : goalText(h)) || 'Tick when done', whenText(h), h.sub]
                          .filter(Boolean)
                          .join('. ')}
                      </small>
                      {numbersHidden() ? null : <Recent h={h} />}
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
      {c.settings.track.habits && c.habits.length ? (
        <section className="card">
          <h2>Show on Today</h2>
          <ul className="rows">
            {c.habits.map((x) => shownHabit(today(), x)).map((h) => tg(h.k, shownLabel(h.label), h.sub))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

/** How a habit has gone lately: the words carry it ("5 of 7 days"); the squares are for the eye only (Fable's review). */
function Recent({ h }: { h: Habit }): ReactNode {
  const d = today(),
    start = cfg().settings.start,
    asOn = (x: string): Habit | undefined => (x < start ? undefined : planOn(x).habits.find((y) => y.k === h.k)),
    r = habitRecent(h, d, asOn),
    // Every day since it began is read on each render: a few ms for a year (review), and a memo would miss new ticks.
    longer = longerText(habitLonger(h, d, start, asOn), d);
  if (!r.of) return null;
  return (
    <small className="hrec">
      <span className="hsq" aria-hidden="true">
        {r.marks.map((on, i) => (
          <i key={i} className={on ? 'on' : ''} />
        ))}
      </span>
      <span className="hrtx">
        {recentText(h, d, r)}
        {longer}
      </span>
    </small>
  );
}
