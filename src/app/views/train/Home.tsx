// Exercise (Train until Phase L1): the day's card (the workout up next and Start, the one under way, or the class), the
// programme (its row opens the personal trainer), the lifts' progress (from the Progress tab), the workouts in the
// plan, and the rules for every session. A finished workout shows its summary (Done.tsx); a workout under way opens full
// screen (Workout.tsx). The tab shows today only (App.tsx); a workout starts, or changes to another, only on today.
import type { ReactNode } from 'react';
import { addD, fmtD, today, wkStart } from '../../../shared/model/dates.ts';
import { areaLabel } from '../../../shared/model/goals.ts';
import { CLASS_ID, meta, RULES0 } from '../../../shared/model/defaults.ts';
import type { GymLog } from '../../../shared/model/types.ts';
import {
  activeGym,
  blocksFor,
  cap,
  classesNoun,
  classNoun,
  examFortnight,
  exFor,
  freedStudy,
  isWorkout,
  setsDone,
  suggestion,
  target,
} from '../../lib/plan.ts';
import { goals, phaseOn } from '../../lib/coaching.ts';
import { range, sessionTotals, warmText } from '../../lib/train.ts';
import { isFrozen, weekPlan } from '../../lib/dated.ts';
import { cfg } from '../../lib/docs.ts';
import { longDate } from '../../lib/pickers.ts';
import { go, isOpen, openSheet, setUi, toggleOpen, ui } from '../../lib/ui.ts';
import * as A from '../../lib/actions.ts';
import { Acc, Check, HeroActions, RowBtn } from '../../components/ui.tsx';
import { Minus, Plus } from '../../components/icons.tsx';
import { cardioDone, cardioWeekOf, easierWeekOn } from '../../lib/exercise.ts';
import { planOn, trackingOn, weekStats } from '../../lib/dated.ts';
import { readDay } from '../../lib/docs.ts';
import { habitDone } from '../../lib/habits.ts';
import { CardioTicks, cardioValue } from './Cardio.tsx';
import { programmeValue } from './Split.tsx';
import { historyValue } from './History.tsx';
import { Done } from './Done.tsx';
import { LiftsSection } from '../Progress.tsx';
import { CoachCards, FinishCard, OldPlanNote } from '../../components/Coach.tsx';
import { NavBar } from '../../components/NavBar.tsx';

/** The plan's advice for this week (settling in, the exam fortnight): the screen's one callout, on today only. */
function PhaseTip({ d }: { d: string }): ReactNode {
  const ph = phaseOn(d),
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
  // Classes as that week planned them (I-int r3), not as the plan is now.
  return `${st.lifts} of ${st.liftTarget} lifts this week${
    weekPlan(d).settings.pilates > 0 ? ` · ${st.classes} of ${st.classTarget} ${classesNoun()}` : ''
  }`;
}

/** The day's card when no workout is under way: the one up next, with Start on today and only "planned" elsewhere. */
function NextCard({ d, g }: { d: string; g: GymLog | undefined }): ReactNode {
  const on = d === today(),
    W = cfg().workouts,
    ph = phaseOn(d),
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
  // A day gone by with nothing chosen (the class not gone to, say): nothing was logged, so no workout is suggested for
  // it either (L1 r2 #3).
  if (!g?.choice && d < today())
    return (
      <section className="card hero traincard" aria-labelledby="next-h">
        <p className="over">Nothing logged</p>
        <h2 id="next-h" className="exn">
          No workout this day
        </h2>
        <p className="hsub num">{weekLine(d)}</p>
        <PlanButtons d={d} />
      </section>
    );
  // The phase's name, unless the callout above already says it (today, with a phase tip and no exam fortnight).
  const tipShown = on && examFortnight(d) == null && !!ph.tip;
  const n = on && sg.choice !== CLASS_ID ? exFor(sg.choice, d).length : 0;
  const sub = [
    // Today: how many exercises (L4, the design's "6 exercises · about 60 min"). Only today: on other days the workout
    // follows the plan as it is now, which isn't dated.
    n ? `${n} ${n === 1 ? 'exercise' : 'exercises'}` : '',
    // "About 60 min", as the design writes it, with no full stop: the line is a list, not a sentence (L1 r1a #15).
    mn ? `About ${mn} min` : '',
    // Phase L4: the split's easier week (dated: as that week's Monday planned it).
    easierWeekOn(d) ? 'Easier week: fewer sets, same weights' : '',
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
      {sub ? <p className="hsub">{sub}</p> : null}
      {sg.warn ? <p className="hsub">{sg.warn}</p> : null}
      <p className="hsub num">{weekLine(d)}</p>
      {on ? (
        // One main button (Phase L1); choosing another, not training, moving it and the week are behind "···".
        <HeroActions menuLabel="More for this workout" onMenu={() => openSheet({ k: 'trainMenu' })}>
          <button type="button" className="btn" onClick={() => A.train(sg.choice)}>
            {sg.choice === CLASS_ID ? `Log ${classNoun()}` : 'Start workout'}
          </button>
        </HeroActions>
      ) : (
        <>
          <p className="m0">{d > today() ? 'You can start it on the day.' : 'No sets logged.'}</p>
          <PlanButtons d={d} />
        </>
      )}
    </section>
  );
}

/** The day's workout block, or a workout moved to the day: what Move… moves. */
export function gymBlockOn(d: string): string | null {
  const b = blocksFor(d);
  return b.base.find((x) => x.kind === 'gym' && !b.skip[x.id])?.id ?? b.extra.find((x) => x.kind === 'gym')?.id ?? null;
}
/** Move… (today or a day to come, as on Today's row menu) and the week's plan, from Train too (I-int r1a #1). */
function PlanButtons({ d }: { d: string }): ReactNode {
  const id = d >= today() ? gymBlockOn(d) : null;
  return (
    <div className="btns">
      {id ? (
        <button
          type="button"
          className="btn tonal sm"
          aria-haspopup="dialog"
          onClick={() => openSheet({ k: 'move', id, d })}
        >
          Move…
        </button>
      ) : null}
      <button type="button" className="btn tonal sm" onClick={() => go('more', 'schedule')}>
        Change your week
      </button>
    </div>
  );
}

/** The day's workout under way (minimised, or not finished on a day gone by): back into it in one tap. On a day gone
 *  by it shows what the day's record holds (sets logged), never "of" the plan's sets: the workouts follow the plan as it
 *  is, so a split chosen since would change them (L4–L6 int r1 #3). */
function UnderWayCard({ d, g }: { d: string; g: GymLog }): ReactNode {
  const on = d === today(),
    exs = on ? exFor(g.choice, d) : [],
    sets = on ? exs.reduce((n, e) => n + setsDone(e, g), 0) : sessionTotals(g).sets,
    planned = exs.reduce((n, e) => n + e.sets, 0);
  return (
    <section className="card hero traincard" aria-labelledby="next-h">
      <p className={`over${on ? ' hl' : ''}`}>{on ? 'In progress' : 'Not finished'}</p>
      <h2 id="next-h" className="exn">
        {cfg().workouts[g.choice]?.name ?? 'Workout'}
      </h2>
      <p className="hsub num">
        {on ? `${sets} of ${planned} sets` : `${sets} ${sets === 1 ? 'set' : 'sets'} logged`} · {weekLine(d)}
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
      <PlanButtons d={d} />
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
      <h2 className="sect" id="lifts-h">
        Your lift days
      </h2>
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

/** Your plan (Phase L4, the design's rows): the split or programme (its picker), the cardio plan (its page) and the
 *  workouts done (History). About the plan as it is now, so only with today on show (as the lifts; the tab is always on
 *  today, but the past-figures test draws other days). */
function YourPlan(): ReactNode {
  if (ui.date !== today()) return null;
  return (
    <section className="sgroup" aria-labelledby="yp-h">
      <h2 className="sect" id="yp-h">
        Your plan
      </h2>
      <div className="list group">
        <RowBtn
          title="Programme"
          value={<span className="clip">{programmeValue()}</span>}
          chevron
          opener="page-split"
          onClick={() => go('more', 'split')}
        />
        <RowBtn
          title="Cardio plan"
          value={cardioValue()}
          chevron
          opener="page-cardioplan"
          onClick={() => go('more', 'cardioplan')}
        />
        <RowBtn
          title="History"
          value={historyValue()}
          chevron
          opener="page-exhistory"
          onClick={() => go('more', 'exhistory')}
        />
      </div>
    </section>
  );
}

/** This week (the design's first group): lifts as dots, cardio sessions, classes and steps, each "n of m". Each day by
 *  its own plan (dated.ts weekStats, the dated cardio week, the day's habits). */
function ThisWeek({ d }: { d: string }): ReactNode {
  const st = weekStats(d),
    s = weekPlan(d).settings,
    cw = cardioWeekOf(d),
    cardio = cw?.sessions ?? [],
    cardioDoneN = cardio.filter((x) => cardioDone(x.date, x.id)).length,
    ws = wkStart(d),
    soFar = Array.from({ length: 7 }, (_, i) => addD(ws, i)).filter((x) => x <= today()),
    stepsOn = (x: string) => planOn(x).habits.find((h) => h.k === 'steps'),
    showSteps = trackingOn(d).habits && s.show.steps !== false && !!stepsOn(d),
    steps = soFar.filter((x) => {
      const h = stepsOn(x);
      return !!h && habitDone(h, readDay(x));
    }).length;
  const dots = Array.from({ length: Math.min(7, st.liftTarget) }, (_, i) => i < st.lifts);
  return (
    <section className="sgroup" aria-labelledby="tw-h">
      <h2 className="sect" id="tw-h">
        This week
      </h2>
      {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
      <ul className="rows group thisweek" role="list">
        {trackingOn(d).train ? (
          <li className="row">
            <span className="dot a-gym" aria-hidden="true" />
            <span className="lbl">
              <span className="what">Lifts</span>
            </span>
            {dots.length ? (
              <span className="wkdots" aria-hidden="true">
                {dots.map((on, i) => (
                  <i key={i} className={on ? 'on' : ''} />
                ))}
              </span>
            ) : null}
            <span className="val num">{`${st.lifts} of ${st.liftTarget}`}</span>
          </li>
        ) : null}
        {cardio.length ? (
          <li className="row">
            <span className="dot a-move" aria-hidden="true" />
            <span className="lbl">
              <span className="what">Cardio</span>
            </span>
            <span className="val num">{`${cardioDoneN} of ${cardio.length}`}</span>
          </li>
        ) : null}
        {s.pilates > 0 ? (
          <li className="row">
            <span className="dot a-move" aria-hidden="true" />
            <span className="lbl">
              <span className="what">{cap(classesNoun())}</span>
            </span>
            <span className="val num">{`${st.classes} of ${st.classTarget}`}</span>
          </li>
        ) : null}
        {showSteps ? (
          <li className="row">
            <span className="dot a-move" aria-hidden="true" />
            <span className="lbl">
              <span className="what">Steps</span>
              <small className="num">{`${s.steps.toLocaleString('en-GB')} a day`}</small>
            </span>
            <span className="val num">{`${steps} of ${soFar.length} ${soFar.length === 1 ? 'day' : 'days'}`}</span>
          </li>
        ) : null}
      </ul>
    </section>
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

/** A day saved as it was (Phase I): what was logged, read-only, with no buttons. */
function SavedCard({ d, g }: { d: string; g: GymLog | undefined }): ReactNode {
  const name = !g?.choice
      ? 'No workout logged'
      : g.choice === 'none'
        ? 'No workout this day'
        : g.choice === CLASS_ID
          ? cap(classNoun())
          : (cfg().workouts[g.choice]?.name ?? 'Workout'),
    // The record's own count (as Done shows it): the workouts as they are now may have changed since (int r1 #3).
    sets = g && isWorkout(g.choice) ? sessionTotals(g).sets : 0;
  return (
    <section className="card hero traincard" aria-labelledby="next-h">
      <p className="over">{longDate(d)}</p>
      <h2 id="next-h" className="exn">
        {name}
      </h2>
      {g && isWorkout(g.choice) ? (
        <p className="hsub num">
          {sets} {sets === 1 ? 'set' : 'sets'} logged{g.done ? ' · finished' : ''}
        </p>
      ) : null}
      <p className="m0">Plan changes don't touch days gone by.</p>
    </section>
  );
}

/** The day's card: the workout up next, the one under way, one planned ahead, or the class. */
function DayCard({ d }: { d: string }): ReactNode {
  const g = activeGym(d),
    workout = isWorkout(g?.choice);
  return g && workout && d > today() ? (
    <PlannedCard d={d} g={g} />
  ) : g && workout ? (
    <UnderWayCard d={d} g={g} />
  ) : g?.choice === CLASS_ID ? (
    <ClassCard d={d} g={g} />
  ) : (
    <NextCard d={d} g={g} />
  );
}

/**
 * Exercise on a day other than today (#exercise/day/2026-12-07, L1 r1b #1), opened from Today's rows: the tab shows
 * today only, so a day gone by is seen and corrected here. The goal's week and phase that day, then the finished
 * workout's summary, the day saved as it was, or the day's card (the class with "Class done" and "Didn't go", a
 * workout not finished, one planned ahead with Cancel). Back goes to Today, still on that day.
 */
export function ExerciseDayPage(): ReactNode {
  const d = ui.date,
    g = activeGym(d),
    // What the goal said that day (L1 r1b #6): its week and phase, as dated (never the goal as it is now).
    line = [areaLabel(goals(), 'training', d), phaseOn(d).name].filter(Boolean).join(' · ');
  return (
    <>
      <NavBar title={`Exercise · ${fmtD(d)}`} />
      {line ? <p className="m0 hsub num dayctx">{line}</p> : null}
      {isFrozen(d) ? (
        <>
          <p className="m0 hsub saved">Saved as it was</p>
          <SavedCard d={d} g={g} />
        </>
      ) : g && isWorkout(g.choice) && g.done ? (
        <Done g={g} d={d} />
      ) : (
        <DayCard d={d} />
      )}
      {/* Phase L4: the day's cardio sessions, ticked off here for a day gone by (or shown for one to come). */}
      <CardioTicks d={d} />
    </>
  );
}

export function Train(): ReactNode {
  const d = ui.date,
    g = activeGym(d),
    workout = isWorkout(g?.choice);
  // A day saved as it was is read-only: no Start, Resume, Finish or Carry on.
  if (isFrozen(d))
    return (
      <>
        <p className="m0 hsub saved">Saved as it was</p>
        <SavedCard d={d} g={g} />
        <YourPlan />
        <Rules />
      </>
    );
  if (g && workout && g.done) return <Done g={g} d={d} />;
  return (
    <>
      <OldPlanNote where="train" />
      <FinishCard area="training" where="train" />
      <PhaseTip d={d} />
      <DayCard d={d} />
      <CardioTicks d={d} />
      <ThisWeek d={d} />
      <CoachCards />
      <YourPlan />
      <LiftsSection />
      <Plans openKey={g && workout ? g.choice : suggestion(d).choice} />
      <Rules />
    </>
  );
}
