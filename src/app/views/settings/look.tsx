// Settings → Habits: your habits (add, change, remove; Steps is one of them), when each is due and how it has gone
// lately, and which habits show on Today. Habits only (15 Dec decisions): brisk minutes are in Exercise, the weigh-in in What
// you track beside the other body things.
import { numbersHidden } from '../../lib/hidenumbers.ts';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { addAsksFirst } from '../../lib/habitstarts.ts';
import { areaOn } from '../../lib/areas.ts';
import { cfg } from '../../lib/docs.ts';
import { BriskRows } from './areas.tsx';
import * as A from '../../lib/actions.ts';
import { TickRow } from '../../components/ui.tsx';
import { FourthNote, HabitRows } from '../../components/HabitRows.tsx';
import { habitRecent, recentText } from '../../lib/habits.ts';
import { openSheet, ui } from '../../lib/ui.ts';
import { HABITS_FULL } from '../../lib/changes/plan.ts';
import { MAX_HABITS } from '../../../shared/limits.ts';
import { planOn } from '../../lib/dated.ts';
import { today } from '../../../shared/model/dates.ts';
import type { Habit } from '../../../shared/model/types.ts';

import { NavBar } from '../../components/NavBar.tsx';

export function Look(): ReactNode {
  // The fourth-new note (owner, 28 Dec), asked before the sheet opens, so nothing typed is lost.
  const [ask, setAsk] = useState(false);
  const c = cfg(),
    s = c.settings,
    sh = s.show,
    full = c.habits.length >= MAX_HABITS;
  // The 50th added (re-review, 28 Dec): "+ Add a habit", where the focus would go back to, is gone, so once the sheet
  // has closed the focus goes to the line that took its place.
  const line = useRef<HTMLElement | null>(null),
    wasFull = useRef(full),
    toLine = useRef(false);
  useEffect(() => {
    if (full && !wasFull.current) toLine.current = true;
    if (!full) toLine.current = false;
    wasFull.current = full;
    if (!toLine.current || ui.sheet) return;
    toLine.current = false;
    const a = document.activeElement;
    if (!a || a === document.body || !a.isConnected) line.current?.focus({ preventScroll: true });
  });
  const tg = (k: string, l: string, d: string) => (
    <TickRow key={k} on={sh[k] !== false} onTap={() => A.toggleShow(k)} label={l} sub={d} />
  );
  return (
    <>
      <NavBar title="Habits" />
      {/* Brisk minutes' home is Exercise; with Exercise off they stay here, so they can still be reached (programme
          review H2, Fable's habits review). */}
      {s.track.habits && !areaOn('exercise', c) ? <BriskRows /> : null}
      <section className="card">
        <h2>Your habits</h2>
        {c.settings.track.habits ? (
          <>
            {c.habits.length ? (
              // The same rows as set-up's Your habits (28 Dec), named as Today names them (review r1 M3), with how each
              // has gone lately.
              <HabitRows
                habits={c.habits}
                hide={numbersHidden()}
                more={(h) => (numbersHidden() ? null : <Recent h={h} />)}
              />
            ) : (
              <small>No habits yet.</small>
            )}
            {ask ? (
              <FourthNote
                onAdd={() => {
                  setAsk(false);
                  openSheet({ k: 'habit', id: null });
                }}
                onLater={() => setAsk(false)}
              />
            ) : null}
            {!full ? (
              <div className="list group">
                <button
                  type="button"
                  className="row rowb add"
                  aria-haspopup="dialog"
                  data-opener="habit-add"
                  onClick={() => (addAsksFirst() ? setAsk(true) : openSheet({ k: 'habit', id: null }))}
                >
                  <span className="lbl">
                    <span className="what">+ Add a habit</span>
                  </span>
                </button>
              </div>
            ) : (
              <small ref={line} tabIndex={-1}>
                {HABITS_FULL}
              </small>
            )}
          </>
        ) : (
          <small>Daily habits are switched off. Switch them on in What you track to add your own.</small>
        )}
      </section>
      {c.settings.track.habits && c.habits.length ? (
        <section className="card">
          <h2>Show on Today</h2>
          <ul className="rows">{c.habits.map((h) => tg(h.k, h.label, h.sub))}</ul>
        </section>
      ) : null}
    </>
  );
}

/** How a habit has gone lately: the words carry it ("5 of 7 days"); the squares are for the eye only (Fable's review).
 *  The first figure only (readiness P14): the 4-week and since-it-began counts ran together after it. */
function Recent({ h }: { h: Habit }): ReactNode {
  const d = today(),
    start = cfg().settings.start,
    asOn = (x: string): Habit | undefined => (x < start ? undefined : planOn(x).habits.find((y) => y.k === h.k)),
    r = habitRecent(h, d, asOn);
  if (!r.of) return null;
  return (
    <small className="hrec">
      <span className="hsq" aria-hidden="true">
        {r.marks.map((on, i) => (
          <i key={i} className={on ? 'on' : ''} />
        ))}
      </span>
      <span className="hrtx">{recentText(h, d, r)}</span>
    </small>
  );
}
