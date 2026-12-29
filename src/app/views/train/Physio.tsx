// "My physio's exercises" in Exercise (owner, 21 Dec; physio ranked list Q1, approved mockup 1): its own list below
// Next up, each entry with its line and one tick for each go today ("twice a day" gives two). An entry done with gym
// sessions shows "In workouts" and is ticked in workout mode instead. Tapping an entry opens its sheet. No counts, no
// history and nothing on Today (Q8; the 17 December rule).
import type { ReactNode } from 'react';
import { goesOf, type PhysioItem, physioOf, rowLine, timed, withGym } from '../../../shared/model/physio.ts';
import { today } from '../../../shared/model/dates.ts';
import * as A from '../../lib/actions.ts';
import { cfg, readDay } from '../../lib/docs.ts';
import { openSheet, say } from '../../lib/ui.ts';
import { pxNote, putAwayPxNote } from '../../lib/pxnote.ts';
import { Check } from '../../components/ui.tsx';
import { Play, Plus } from '../../components/icons.tsx';

/** One tick for each go of the day: the first `done` filled. */
function Goes({ it, done }: { it: PhysioItem; done: number }): ReactNode {
  const n = goesOf(it);
  return (
    <span className="pxgoes">
      {Array.from({ length: n }, (_, i) => {
        const on = i < done;
        return (
          <button
            key={i}
            type="button"
            className="pxgo"
            aria-label={`${it.n}, go ${i + 1} of ${n}`}
            aria-pressed={on}
            onClick={() => A.physioTick(it.id, !on)}
          >
            <span className={`tick${on ? ' on' : ''}`} aria-hidden="true">
              <Check />
            </span>
          </button>
        );
      })}
    </span>
  );
}

/** The list, today only. With no entries it is the heading and "+ Add an exercise" alone. */
export function PhysioList({ d }: { d: string }): ReactNode {
  if (d !== today()) return null;
  const list = physioOf(cfg()),
    px = readDay(d).px ?? {};
  return (
    <section className="sgroup" aria-labelledby="px-h">
      <h2 className="sect" id="px-h">
        My physio’s exercises
      </h2>
      {list.length ? (
        // biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none
        <ul className="rows group pxlist" role="list">
          {list.map((it) => (
            <li key={it.id} className="row pxrow">
              <button
                type="button"
                className="rowbtn"
                aria-haspopup="dialog"
                onClick={() => openSheet({ k: 'physio', id: it.id })}
              >
                <span className="lbl">
                  <span className="what">{it.n}</span>
                  <small>{rowLine(it)}</small>
                </span>
              </button>
              {withGym(it) ? (
                <span className="val pxin">In workouts</span>
              ) : (
                <Goes it={it} done={Math.min(goesOf(it), px[it.id] ?? 0)} />
              )}
            </li>
          ))}
        </ul>
      ) : null}
      <button
        type="button"
        className="btn text sm self-start pxadd"
        aria-haspopup="dialog"
        onClick={() => openSheet({ k: 'physioEdit', id: null })}
      >
        <Plus />
        Add an exercise
      </button>
      <PxNoteCard />
    </section>
  );
}

/** Agreed Q2 (review of batch G, S6): the note on what the app took off its own sets, or put back, for the physio's
 *  entries, on the page until it is put away, with Undo while it can still put things back. */
export function PxNoteCard(): ReactNode {
  const n = pxNote();
  if (!n) return null;
  return (
    <section className="card coachcard pxnote" aria-label="My physio’s exercises">
      <p className="m0" role="status">
        {n.text}
      </p>
      <div className="btns">
        {n.undo ? (
          <button
            type="button"
            className="btn text sm"
            onClick={() => {
              const why = n.undo?.();
              putAwayPxNote();
              if (why) say(why);
            }}
          >
            Undo
          </button>
        ) : null}
        <button type="button" className="btn text sm" onClick={() => putAwayPxNote()}>
          OK
        </button>
      </div>
    </section>
  );
}
/** Workout mode: the entries done with gym sessions, after the workout's own exercises (mockup 1's "In workouts").
 *  Each has one tick for the session, and a timer for a hold. They are not part of the workout: no sets, no pips, and
 *  Finish never waits for them. Today only. */
export function PhysioInWorkout({ d }: { d: string }): ReactNode {
  if (d !== today()) return null;
  const list = physioOf(cfg()).filter(withGym),
    px = readDay(d).px ?? {};
  if (!list.length) return null;
  return (
    <section className="tsec" aria-labelledby="pxw-h">
      <div className="secth">
        <h2 id="pxw-h">From your physio</h2>
      </div>
      {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
      <ul className="rows group pxlist" role="list">
        {list.map((it) => (
          <li key={it.id} className="row pxrow">
            <button
              type="button"
              className="rowbtn"
              aria-haspopup="dialog"
              onClick={() => openSheet({ k: 'physio', id: it.id })}
            >
              <span className="lbl">
                <span className="what">{it.n}</span>
                <small>{rowLine(it)}</small>
              </span>
            </button>
            {timed(it) ? (
              <button
                type="button"
                className="iconbtn fill"
                aria-label={`Start timer: ${it.n}`}
                aria-haspopup="dialog"
                onClick={() => openSheet({ k: 'physioHold', id: it.id })}
              >
                <Play />
              </button>
            ) : null}
            <Goes it={it} done={Math.min(1, px[it.id] ?? 0)} />
          </li>
        ))}
      </ul>
    </section>
  );
}
