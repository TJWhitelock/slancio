// Train: the day's card (the workout up next and Start, the one under way, or the class), the programme (its row opens
// Pick a programme, which moved here from Settings), the workouts in the plan, and the rules for every session. A finished workout shows its summary (Done.tsx); a workout under way opens full
// screen (Workout.tsx). A workout starts, or changes to another, only on today: other days show it, no more.
import type { ReactNode } from 'react';
import { today } from '../../../shared/model/dates.ts';
import { CLASS_ID, meta, RULES0 } from '../../../shared/model/defaults.ts';
import type { GymLog } from '../../../shared/model/types.ts';
import {
  activeGym,
  cap,
  classesNoun,
  classNoun,
  examFortnight,
  exFor,
  freedStudy,
  isWorkout,
  phase,
  setsDone,
  suggestion,
  target,
  weekNo,
  weekStats,
} from '../../lib/plan.ts';
import { range, warmText } from '../../lib/train.ts';
import { cfg } from '../../lib/docs.ts';
import { longDate } from '../../lib/pickers.ts';
import { go, isOpen, openSheet, setUi, toggleOpen, ui } from '../../lib/ui.ts';
import * as A from '../../lib/actions.ts';
import { Acc, Check, RowBtn, Tile } from '../../components/ui.tsx';
import { Group } from '../more/parts.tsx';
import { Clipboard, Minus, Plus } from '../../components/icons.tsx';
import { PROGRAMMES } from '../../../shared/model/programmes.ts';
import { DayStrip } from '../../components/TopBar.tsx';
import { Done } from './Done.tsx';

/** The plan's advice for this week (settling in, the exam fortnight): the screen's one callout, on today only. */
function PhaseTip({ d }: { d: string }): ReactNode {
  const ph = phase(weekNo(d)),
    ex = examFortnight(d);
  if (d !== today()) return null;
  // The two weeks before the exam come first: they change the week's training.
  if (ex != null)
    return (
      <p className="callout">
        <b>{ex === 0 ? 'Exam day. ' : `Exam in ${ex} ${ex === 1 ? 'day' : 'days'}. `}</b>
        {freedStudy(d) > 0
          ? 'One session fewer this week and one set fewer of each, at the same weights. The time goes to study.'
          : 'One set fewer of each, at the same weights, to keep you fresh for the exam.'}
      </p>
    );
  // A lighter week is already explained on the workout card itself.
  if (!ph.tip) return null;
  return (
    <p className="callout">
      <b>{ph.name}. </b>
      {ph.tip}
    </p>
  );
}

/** "2 of 3 lifts this week · 0 of 1 classes". */
function weekLine(d: string): string {
  const st = weekStats(d);
  return `${st.lifts} of ${st.liftTarget} lifts this week${
    cfg().settings.pilates > 0 ? ` · ${st.classes} of ${st.classTarget} ${classesNoun()}` : ''
  }`;
}

/** The day's card when no workout is under way: the one up next, with Start on today and only "planned" elsewhere. */
function NextCard({ d, g }: { d: string; g: GymLog | undefined }): ReactNode {
  const on = d === today(),
    W = cfg().workouts,
    ph = phase(weekNo(d)),
    sg = suggestion(d),
    nm = sg.choice === CLASS_ID ? cap(classNoun()) : (W[sg.choice]?.name ?? ''),
    mn = W[sg.choice]?.mins,
    rest = g?.choice === 'none';
  // A day gone by with "not training" chosen: that is what it says, not "no sets logged".
  if (rest && d < today())
    return (
      <section className="card hero traincard" aria-labelledby="next-h">
        <p className="over">Rest day</p>
        <h2 id="next-h" className="exn">
          No workout this day
        </h2>
        <p className="hsub num">{weekLine(d)}</p>
      </section>
    );
  // The phase's name, unless the callout above already says it (today, with a phase tip and no exam fortnight).
  const tipShown = on && examFortnight(d) == null && !!ph.tip;
  const sub = [
    mn ? `About ${mn} minutes` : '',
    ph.light ? `${ph.name}: one fewer set of everything this week` : tipShown ? '' : ph.name,
    freedStudy(d) > 0 ? 'Exam fortnight: a session fewer this week' : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <section className="card hero traincard" aria-labelledby="next-h">
      <p className={`over${on ? ' hl' : ''}`}>{!on ? 'Planned' : rest ? 'Rest day · next up' : 'Next up'}</p>
      <h2 id="next-h" className="exn">
        {nm}
      </h2>
      {sub ? <p className="hsub">{sub}.</p> : null}
      {sg.warn ? <p className="hsub">{sg.warn}</p> : null}
      <p className="hsub num">{weekLine(d)}</p>
      {on ? (
        <>
          <button type="button" className="btn wide" onClick={() => A.train(sg.choice)}>
            {sg.choice === CLASS_ID ? `Log ${classNoun()}` : 'Start workout'}
          </button>
          <div className="btns fill">
            <button
              type="button"
              className="btn tonal sm"
              aria-haspopup="dialog"
              onClick={() => openSheet({ k: 'changeSession' })}
            >
              Choose another
            </button>
            {/* In plain sight too, not only in the row's hold menu on Today. */}
            {rest ? null : (
              <button type="button" className="btn tonal sm" onClick={() => A.train('none')}>
                Not training today
              </button>
            )}
          </div>
        </>
      ) : (
        <p className="m0">{d > today() ? 'You can start it on the day.' : 'No sets logged.'}</p>
      )}
    </section>
  );
}

/** The day's workout under way (minimised, or not finished on a day gone by): back into it in one tap. */
function UnderWayCard({ d, g }: { d: string; g: GymLog }): ReactNode {
  const exs = exFor(g.choice, d),
    sets = exs.reduce((n, e) => n + setsDone(e, g), 0),
    planned = exs.reduce((n, e) => n + e.sets, 0),
    on = d === today();
  return (
    <section className="card hero traincard" aria-labelledby="next-h">
      <p className={`over${on ? ' hl' : ''}`}>{on ? 'In progress' : 'Not finished'}</p>
      <h2 id="next-h" className="exn">
        {cfg().workouts[g.choice]?.name ?? 'Workout'}
      </h2>
      <p className="hsub num">
        {sets} of {planned} sets · {weekLine(d)}
      </p>
      <button type="button" className="btn" onClick={() => A.resumeWorkout(d)}>
        {on ? 'Resume workout' : 'Open workout'}
      </button>
    </section>
  );
}

/**
 * A workout chosen for a day still to come (only older versions allowed that): planned, not under way. It can't be
 * started or logged before its day (review E r1b #1), only taken off.
 */
function PlannedCard({ d, g }: { d: string; g: GymLog }): ReactNode {
  return (
    <section className="card hero traincard" aria-labelledby="next-h">
      <p className="over">Planned</p>
      <h2 id="next-h" className="exn">
        {cfg().workouts[g.choice]?.name ?? 'Workout'}
      </h2>
      <p className="hsub num">{weekLine(d)}</p>
      <p className="m0">You can start it on the day.</p>
      <div className="btns">
        <button type="button" className="btn tonal sm" onClick={() => A.train('')}>
          Cancel
        </button>
      </div>
    </section>
  );
}

/** The class, chosen for the day: a tick for it, and a way to take it off. Said of the day it is on. */
function ClassCard({ d, g }: { d: string; g: GymLog }): ReactNode {
  const on = d === today(),
    later = d > today();
  return (
    <section className="card hero traincard" aria-labelledby="next-h">
      <div className="mrow">
        <div className="lbl">
          <p className={`over${on ? ' hl' : ''}`}>{on ? 'Today' : longDate(d)}</p>
          <h2 id="next-h" className="exn">
            {cap(classNoun())}
          </h2>
          <small>{cfg().copy.classNote || 'Counts towards your sessions this week.'}</small>
        </div>
        {/* Ticked off on the day or after it, never before. */}
        {later ? null : (
          <button
            type="button"
            className={`tick sq${g.done ? ' on' : ''}`}
            onClick={A.toggleGymDone}
            aria-pressed={!!g.done}
            aria-label="Class done"
          >
            <Check />
          </button>
        )}
      </div>
      <div className="btns">
        <button type="button" className="btn tonal sm" onClick={() => A.train('')}>
          {on ? 'Not doing this today' : later ? 'Not doing this' : "Didn't go"}
        </button>
      </div>
    </section>
  );
}

/** The workouts in the plan, each with its exercises (and their rest, form cue and warm-up) and a way to edit them. */
function Plans({ openKey }: { openKey: string }): ReactNode {
  const W = cfg().workouts,
    d = ui.date;
  return (
    <>
      <h2 className="sect">Your lift days</h2>
      {cfg()
        .order.filter((k) => W[k])
        .map((k) => {
          const w = W[k];
          if (!w) return null;
          return (
            <Acc
              key={k}
              h={3}
              k={`pl-${k}`}
              def={k === openKey}
              title={
                <>
                  {w.name}
                  {w.mins ? <span className="wmins"> about {w.mins} min</span> : null}
                </>
              }
            >
              <ul className="rows">
                {exFor(k, d).map((e, i) => {
                  const tg = target(e, d),
                    kk = `px-${k}-${e.id}`,
                    o = isOpen(kk),
                    warm = warmText(e, tg.w);
                  return (
                    <li key={e.id} className="row exrow">
                      <button type="button" className="rowbtn" onClick={() => toggleOpen(kk, o)} aria-expanded={o}>
                        <span className="time idx" aria-hidden="true">
                          {i + 1}
                        </span>
                        <span className="lbl">
                          <b>{e.n}</b>
                          <span className="num muted">
                            {e.sets} × {range(e)}
                            {tg.w != null ? ` · ${tg.w} kg` : ''}
                          </span>
                          {o ? (
                            <>
                              <small>
                                Rest {meta(e).rest}. {meta(e).cue}
                              </small>
                              {warm ? <small className="num">{warm}</small> : null}
                            </>
                          ) : null}
                        </span>
                        <span className="chev" aria-hidden="true">
                          {o ? <Minus /> : <Plus />}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <div className="btns">
                <button
                  type="button"
                  className="btn tonal sm"
                  // One per workout: the key keeps focus on this one when Workouts closes.
                  data-opener={`edit-exercises-${k}`}
                  onClick={() => {
                    setUi({ editingWorkout: k });
                    go('more', 'workouts');
                  }}
                >
                  Edit exercises
                </button>
              </div>
            </Acc>
          );
        })}
    </>
  );
}

/** The programme the workouts came from (or your own), opening Pick a programme. */
function ProgrammeRow(): ReactNode {
  const p = PROGRAMMES[cfg().settings.prog];
  return (
    <Group id="tr-prog">
      <RowBtn
        title="Programme"
        value={<span className="clip">{p ? p.name : 'Your own'}</span>}
        lead={
          <Tile>
            <Clipboard />
          </Tile>
        }
        chevron
        opener="page-programme"
        onClick={() => go('more', 'programme')}
      />
    </Group>
  );
}

function Rules(): ReactNode {
  const r = cfg().copy.rules;
  return (
    <Acc k="rules" title="Rules for every session">
      <ul className="rows">
        {(r.length ? r : RULES0).map((x, i) => (
          <li key={i} className="row plain">
            <span className="lbl">
              <span>
                {x.t ? <b>{x.t}. </b> : null}
                {x.b}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </Acc>
  );
}

export function Train(): ReactNode {
  const d = ui.date,
    g = activeGym(d),
    workout = isWorkout(g?.choice);
  if (g && workout && g.done) return <Done g={g} d={d} />;
  return (
    <>
      <DayStrip />
      <PhaseTip d={d} />
      {g && workout && d > today() ? (
        <PlannedCard d={d} g={g} />
      ) : g && workout ? (
        <UnderWayCard d={d} g={g} />
      ) : g?.choice === CLASS_ID ? (
        <ClassCard d={d} g={g} />
      ) : (
        <NextCard d={d} g={g} />
      )}
      <ProgrammeRow />
      {/* Phase K: the trainer's suggestion cards (accept or dismiss) go here, under the day's card. */}
      <Plans openKey={g && workout ? g.choice : suggestion(d).choice} />
      <Rules />
    </>
  );
}
