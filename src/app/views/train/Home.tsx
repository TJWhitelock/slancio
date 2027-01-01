// Exercise (Train until Phase L1): the day's card (the workout up next and Start, the one under way, or the class), the
// programme (its row opens the personal trainer), the lifts' progress (from the Progress tab), the workouts in the
// plan, and the rules for every session. A finished workout shows its summary (Done.tsx); a workout under way opens full
// screen (Workout.tsx). The tab shows today only (App.tsx); a workout starts, or changes to another, only on today.
import { ActivityCard } from '../../components/ActivityCard.tsx';
import type { ReactNode } from 'react';
import { addD, DN, dow, fmtD, today } from '../../../shared/model/dates.ts';
import { areaLabel } from '../../../shared/model/goals.ts';
import { CLASS_ID, effortLine, RULES0 } from '../../../shared/model/defaults.ts';
import type { GymLog } from '../../../shared/model/types.ts';
import {
  activeGym,
  blocksFor,
  cap,
  classesNoun,
  classNoun,
  examFortnight,
  exFor,
  legsOutLine,
  freedGym,
  isWorkout,
  setsDone,
  startWorkout,
  gymDayAhead,
  suggestion,
} from '../../lib/plan.ts';
import { answers, coachLighter, goals, phaseOn } from '../../lib/coaching.ts';
import { sessionTotals } from '../../lib/train.ts';
import { cardioSessionsOn, dayLocked, isFrozen, startsLine, weekPlan } from '../../lib/dated.ts';
import { cfg } from '../../lib/docs.ts';
import { EASE_STUDY } from '../../lib/taperoffer.ts';
import { longDate } from '../../lib/pickers.ts';
import { go, openSheet, ui } from '../../lib/ui.ts';
import * as A from '../../lib/actions.ts';
import { Acc, Check, HeroActions, RowBtn } from '../../components/ui.tsx';
import { easierWeekOn, goalNowWords } from '../../lib/exercise.ts';
import { firstWeekLine, firstWeekStats, planOn, trackingOn, weekStats } from '../../lib/dated.ts';
import { hasGymPlan } from '../../lib/areas.ts';
import { CardioTicks } from './Cardio.tsx';
import { programmeValue } from './Split.tsx';
import { Done } from './Done.tsx';
import { WorkoutRows, workoutDays } from './History.tsx';
import { LiftsSection } from '../Progress.tsx';
import { CoachCards, FinishCard } from '../../components/Coach.tsx';
import { NavBar } from '../../components/NavBar.tsx';
import { physioOf, withGym } from '../../../shared/model/physio.ts';
import { PhysioList } from './Physio.tsx';

/** The effort line for the person's level on a day (AR "Effort"): 3 or more reps left in an easier or lighter week. */
const effortOn = (d: string): string =>
  effortLine(answers()?.level, !!phaseOn(d).light || coachLighter(d) || easierWeekOn(d));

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
        {/* Final walk W6: the same sentence as the card on Study and Settings › Study. */}
        {freedGym(d) > 0
          ? `One session fewer this week and one set fewer of each, at the same weights. ${EASE_STUDY}`
          : `One set fewer of each, at the same weights. ${EASE_STUDY}`}
      </p>
    );
  // A lighter week is already explained on the workout card itself.
  if (!ph.tip) return null;
  return (
    <p className="callout">
      <b>{ph.name}. </b>
      {`${ph.tip} ${effortOn(d)}`}
    </p>
  );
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
        <PlanButtons d={d} />
      </section>
    );
  // A day to come with no workout in its plan (persona round 2, item 1): it says so, not the rotation's next one.
  if (d > today() && !g?.choice && !gymDayAhead(d))
    return (
      <section className="card hero traincard" aria-labelledby="next-h">
        {/* A day with cardio planned isn't a rest day (re-check nit): it has no weights. */}
        <p className="over">{cardioSessionsOn(d).length ? 'No weights' : 'Rest day'}</p>
        <h2 id="next-h" className="exn">
          No workout planned
        </h2>
        <PlanButtons d={d} />
      </section>
    );
  // Set-up audit C5 (1 Jan): today with no workout planned (a rest day, or the start day once its time had gone) says
  // the next one, its day and time, and offers no Start ("Next up · Start workout" sat over "No weights this week").
  if (on && !g?.choice && !gymDayAhead(d)) {
    const next = Array.from({ length: 14 }, (_, i) => addD(d, i + 1)).find(gymDayAhead),
      at = next ? (blocksFor(next).base.find((b) => b.kind === 'gym')?.s ?? '') : '',
      name = next ? (W[suggestion(next).choice]?.name ?? '') : '';
    return (
      <section className="card hero traincard" aria-labelledby="next-h">
        <p className="over">{cardioSessionsOn(d).length ? 'No weights today' : 'Rest day'}</p>
        <h2 id="next-h" className="exn">
          {next && name ? `Next: ${name}, ${DN[dow(next)]}${at ? ` ${at}` : ''}` : 'No workout planned'}
        </h2>
        <PlanButtons d={d} />
        {/* A workout on a day with none planned is still there to choose, behind its own button. */}
        <button type="button" className="btn text sm self-start" onClick={() => openSheet({ k: 'trainMenu' })}>
          Train anyway
        </button>
      </section>
    );
  }
  // The phase's name, unless the callout above already says it (today, with a phase tip and no exam fortnight).
  const tipShown = on && examFortnight(d) == null && !!ph.tip;
  const n = on && sg.choice !== CLASS_ID ? exFor(sg.choice, d).length : 0;
  const sub = [
    // Today: how many exercises (L4, the design's "6 exercises · about 60 min"). Only today: on other days the workout
    // follows the plan as it is now, which isn't dated.
    n ? `${n} ${n === 1 ? 'exercise' : 'exercises'}` : '',
    // "About 60 min", as the design writes it, with no full stop: the line is a list, not a sentence (L1 r1a #15).
    mn ? `About ${mn} min` : '',
    // Batch G (Tom's review item 20): the physio entries done with gym sessions, after the workout's own.
    n && physioOf(cfg()).some(withGym) ? `+ ${physioOf(cfg()).filter(withGym).length} from your physio` : '',
    // Phase L4: the split's easier week (dated: as that week's Monday planned it).
    easierWeekOn(d) ? 'Easier week: fewer sets, same weights' : '',
    ph.light ? `${ph.name}: one fewer set of everything this week` : tipShown ? '' : ph.name,
    freedGym(d) > 0 ? 'Exam fortnight: a session fewer this week' : '',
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
      {/* Race plans 6a, C (mockup 3): one line when the race leaves leg lifts out of this workout. */}
      {on && sg.choice !== CLASS_ID && legsOutLine(sg.choice, d) ? (
        <p className="hsub">{legsOutLine(sg.choice, d)}</p>
      ) : null}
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
      <p className="hsub num">{on ? `${sets} of ${planned} sets` : `${sets} ${sets === 1 ? 'set' : 'sets'} logged`}</p>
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
          <small>Counts towards your sessions this week.</small>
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

/** The tab's last row (combined review, 14 Dec, the shared order): Your programme, the one way to the plan's settings.
 *  About the plan as it is now, so only with today on show (the past-figures test draws other days). */
function YourPlan(): ReactNode {
  // Set-up audit C21 (1 Jan): a goal plan saved is named here, and opens the Cardio plan.
  const race = goalNowWords();
  if (ui.date !== today() || (!hasGymPlan() && !race)) return null;
  return (
    <div className="list group">
      {race ? (
        <RowBtn
          title={`Training for: ${race.name}`}
          meta={race.line}
          chevron
          opener="page-cardioplan"
          onClick={() => go('more', 'cardioplan')}
        />
      ) : null}
      {hasGymPlan() ? (
        <RowBtn
          title="Your programme"
          value={<span className="clip">{programmeValue()}</span>}
          chevron
          opener="page-programme"
          onClick={() => go('more', 'programme')}
        />
      ) : null}
    </div>
  );
}

/** Recent (the shared order): the last three workouts finished, each opening its day. Today only, as the lifts. */
function Recent(): ReactNode {
  const days = workoutDays().slice(0, 3);
  if (ui.date !== today() || !days.length) return null;
  return (
    <section className="sgroup" aria-labelledby="rc-h">
      <h2 className="sect" id="rc-h">
        Recent
      </h2>
      <WorkoutRows days={days} />
    </section>
  );
}

/** "2 of 3", or the count alone with no target that week: never "1 of 0". */
const ofText = (done: number, of: number): string => (of > 0 ? `${done} of ${of}` : `${done}`);
/** This week (the design's first group): lifts as dots, cardio sessions and classes, each "n of m". Each day by its
 *  own plan (dated.ts weekStats, the dated cardio week). Habits, Steps among them, are seen on Today and in Settings,
 *  not here (Tom's review, 28 Dec, item 21). With nothing to count, no card. */
function ThisWeek({ d }: { d: string }): ReactNode {
  // The first week from a mid-week start: its share, as the week's score counts it (M1, 31 Dec).
  const st = firstWeekStats(weekStats(d)),
    s = weekPlan(d).settings,
    // No "0 of 0": a week with no workout target (a first week with no gym day left) has no Lifts row until one is done.
    lifts = trackingOn(d).train && ((hasGymPlan(weekPlan(d)) && st.liftTarget > 0) || st.lifts > 0);
  // Why the first week has fewer workouts than usual, or none (persona round 2, item 2).
  const why = firstWeekLine(d);
  // Cardio: the week's target, as the week's score counts it (H4, 30 Dec: days off left out).
  if (!lifts && !st.cardioTarget && !(s.pilates > 0) && !why) return null;
  const dots = Array.from({ length: Math.min(7, st.liftTarget) }, (_, i) => i < st.lifts);
  return (
    <section className="sgroup" aria-labelledby="tw-h">
      <h2 className="sect" id="tw-h">
        This week
      </h2>
      {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
      <ul className="rows group thisweek" role="list">
        {lifts ? (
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
            <span className="val num">{ofText(st.lifts, st.liftTarget)}</span>
          </li>
        ) : null}
        {st.cardioTarget ? (
          <li className="row">
            <span className="dot a-move" aria-hidden="true" />
            <span className="lbl">
              <span className="what">Cardio</span>
            </span>
            <span className="val num">{`${st.cardio} of ${st.cardioTarget}`}</span>
          </li>
        ) : null}
        {s.pilates > 0 ? (
          <li className="row">
            <span className="dot a-move" aria-hidden="true" />
            <span className="lbl">
              <span className="what">{cap(classesNoun())}</span>
            </span>
            <span className="val num">{ofText(st.classes, st.classTarget)}</span>
          </li>
        ) : null}
      </ul>
      {why ? <p className="m0 muted fwwhy">{why}</p> : null}
    </section>
  );
}

/** The rules for every session (on Your programme since 14 Dec). */
export function Rules(): ReactNode {
  return (
    <Acc k="rules" title="Rules for every session">
      <ul className="rows">
        {RULES0.map((x) => (x.t === 'Effort' ? { ...x, b: effortOn(today()) } : x)).map((x, i) => (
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
    </section>
  );
}

/** A day before the plan's start (Tom, 30 Dec), with nothing logged: the workout it plans, to read, with no Start. On
 *  the Exercise tab (`first`), the plan's first workout, under "Your plan starts …" (L1, 31 Dec). */
function BeforeStartCard({ d, first }: { d: string; first?: boolean }): ReactNode {
  const choice = first ? startWorkout() : suggestion(d).choice,
    w = cfg().workouts[choice],
    mn = w?.mins;
  return (
    <section className="card hero traincard" aria-labelledby="next-h">
      <p className="over">Planned</p>
      <h2 id="next-h" className="exn">
        {choice === CLASS_ID ? cap(classNoun()) : (w?.name ?? 'Workout')}
      </h2>
      {mn ? <p className="hsub">About {mn} min</p> : null}
    </section>
  );
}
/** A day that can't change: saved as it was (its record), or before the plan's start (its record, or its plan). */
function LockedCard({ d, g, first }: { d: string; g: GymLog | undefined; first?: boolean }): ReactNode {
  if (isFrozen(d) || g?.choice) return <SavedCard d={d} g={g} />;
  return hasGymPlan(planOn(d)) ? <BeforeStartCard d={d} {...(first ? { first } : {})} /> : null;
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
      {dayLocked(d) ? (
        <>
          <p className="m0 hsub saved">{isFrozen(d) ? 'Saved as it was' : startsLine()}</p>
          <LockedCard d={d} g={g} />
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
  // A day saved as it was is read-only: no Start, Resume, Finish or Carry on. So is a day before the plan's start (Tom,
  // 30 Dec), which says when the plan starts.
  if (dayLocked(d))
    return (
      <>
        <p className="m0 hsub saved">{isFrozen(d) ? 'Saved as it was' : startsLine()}</p>
        <LockedCard d={d} g={g} first />
        <YourPlan />
      </>
    );
  const hasPx = physioOf(cfg()).length > 0;
  if (g && workout && g.done)
    return (
      <>
        <Done g={g} d={d} />
        {hasPx ? <PhysioList d={d} /> : null}
      </>
    );
  return (
    <>
      <FinishCard area="training" where="train" />
      <PhaseTip d={d} />
      {g || hasGymPlan(planOn(d)) ? <DayCard d={d} /> : null}
      {/* The person's own list of given exercises (21 Dec, mockup 1): below Next up; with none yet, its add row, lower. */}
      {hasPx ? <PhysioList d={d} /> : null}
      <CardioTicks d={d} />
      {/* The shared order (combined review, 14 Dec): do it now, this week, recent, one trend, your plan. */}
      <ThisWeek d={d} />
      {/* Activity minutes (16 Dec): brisk walking and cardio against the weekly target. */}
      <ActivityCard d={d} />
      <CoachCards />
      <Recent />
      <LiftsSection max={3} />
      {hasPx ? null : <PhysioList d={d} />}
      <YourPlan />
    </>
  );
}
