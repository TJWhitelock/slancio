// Plan week (#today/plan, Phase L1): one place to plan a week, opened from Today's top bar and from the
// Sunday review. "Plan the week as" Normal, Busy or Away (from Progress's week view), and (Phase L3) the week's work
// hours, with the gym, cardio, classes and study fitted around work, waking and bedtime. Nothing moves by itself (the
// owner's rule): what doesn't fit says why and offers a free time, for that day only.
import type { ReactNode } from 'react';
import { addD, dayFull, dow, earlier, fmtD, later, today, wkStart } from '../../shared/model/dates.ts';
import { readWork, weekFor } from '../../shared/model/work.ts';
import { weekPlan } from '../lib/changes/plan.ts';
import { busyChanges, weekChoices } from '../lib/week.ts';
import * as A from '../lib/actions.ts';
import { readDay } from '../lib/docs.ts';
import { beforeStart, firstWeekLine, planOn } from '../lib/dated.ts';
import { CLASH_TEXT, type Placed, placeDay, workDay } from '../lib/planner.ts';
import { inBedAsk, nightText } from '../lib/inbed.ts';
import { go, openSheet, ui } from '../lib/ui.ts';
import { ChoiceRows, RadioGrid, RowBtn } from '../components/ui.tsx';
import { NavBar } from '../components/NavBar.tsx';
import { useRefocus } from '../components/TopBar.tsx';
import { namedShift } from '../components/WorkEditor.tsx';
import { WeekNav } from './Week.tsx';
import { needsSetup } from '../lib/areas.ts';
import { busyNextOffer, busyRunAsk } from '../lib/busyrun.ts';
import { checkWeek, holdOn, holdWhy, LOADS, loadOf, SLEEPS, sleepOf } from '../lib/weekcheck.ts';
import { typeCounts } from '../lib/study.ts';
import { STUDY_TYPES } from '../../shared/model/studyplans.ts';
import { AreaSetup } from './setup/AreaSetup.tsx';

/** "Leave", or the day's hours (with the rota shift's name, G2: "Night 19:00–07:00"), or Off. */
function workWords(d: string): string {
  const x = workDay(d);
  return x.once?.k === 'leave' ? 'Leave' : namedShift(x.name, x.shift);
}

/** Whether the week has any work in it: hours on a day, or a one-off (readiness P18: with none, no seven Off rows). */
function weekHasWork(ws: string): boolean {
  return Array.from({ length: 7 }, (_, i) => workDay(addD(ws, i))).some((x) => !!x.shift || !!x.once);
}

/** The week's work: a row a day (today and later can be changed for that day only), and, for hours that change every
 *  week, whether this week has been set or comes from the week before. */
function WorkWeek({ ws }: { ws: string }): ReactNode {
  const t = today(),
    // The week's own plan (from today on, or the week's Monday when it is still to come), not a later change's.
    w = readWork(planOn(later(ws, t)).settings.work),
    weekly = w?.mode === 'weekly' ? weekFor(w, ws) : null,
    days = Array.from({ length: 7 }, (_, i) => addD(ws, i)),
    any = weekHasWork(ws);
  return (
    <section className="tsec tight" aria-labelledby="pw-work">
      <div className="secth">
        <h2 id="pw-work" className="over">
          Work
        </h2>
        <button type="button" className="textbtn" onClick={() => go('more', 'work')}>
          Work pattern
        </button>
      </div>
      {any && weekly && !weekly.set ? (
        <div className="callout tight">
          <p className="m0">
            {weekly.from ? `Filled in from the week of ${fmtD(weekly.from)}.` : 'Filled in from your usual hours.'}{' '}
            Change any day, or keep them.
          </p>
          <div className="btns">
            <button type="button" className="btn sm tonal" onClick={() => A.setWorkWeek(ws, weekly.week)}>
              Keep these hours
            </button>
          </div>
        </div>
      ) : null}
      {any ? (
        <div className="list group">
          {days.map((d) => {
            const x = workDay(d),
              gone = d < t;
            return (
              <RowBtn
                key={d}
                title={fmtD(d)}
                value={workWords(d)}
                meta={gone ? 'Gone by' : x.once ? 'Just this day' : undefined}
                disabled={gone}
                chevron={!gone}
                haspopup={!gone}
                opener={`pw-work-${d}`}
                label={`${dayFull(dow(d))} ${fmtD(d)}, work ${workWords(d)}${x.once ? ', just this day' : ''}`}
                onClick={() => openSheet({ k: 'workDay', d })}
              />
            );
          })}
        </div>
      ) : null}
    </section>
  );
}

/** What a placed item's row says under its name. */
function placedMeta(p: Placed, moved: boolean): string | undefined {
  if (p.done) return 'Done';
  if (p.clash) return `${CLASH_TEXT[p.clash]}${p.fix ? ` · ${p.fix.s} is free` : ''}`;
  if (moved) return 'This day only';
  return undefined;
}

/** One day's gym, cardio, classes and study, each at its time, with what doesn't fit and a free time that does. Any
 *  time that day (point 7, 30 Dec): "Add a time", for that day only. */
function FitDay({ d, work }: { d: string; work: boolean }): ReactNode {
  const list = placeDay(d),
    at = readDay(d).at ?? {},
    off = !!readDay(d).off,
    before = beforeStart(d);
  return (
    <li className="fitday">
      <h3 className="over" id={`pw-d-${d}`}>
        {fmtD(d)}
        {work ? <span className="fitwork"> · Work {workWords(d)}</span> : null}
      </h3>
      {off || !list.length ? (
        <small>{off ? 'A day off: nothing to fit in.' : 'Nothing to fit in.'}</small>
      ) : (
        <div className="list group" role="group" aria-labelledby={`pw-d-${d}`}>
          {list.map((p) =>
            // Not on a day before the plan's start (Tom, 30 Dec): it is there to read.
            p.at && !before ? (
              <RowBtn
                key={p.key}
                title={p.label}
                meta={placedMeta(p, !!at[p.at])}
                value={p.s ? `${p.s}–${p.e}` : p.done ? undefined : 'Add a time'}
                className={p.clash && !p.done ? 'clash' : undefined}
                chevron
                haspopup
                opener={`pw-${d}-${p.key}`}
                onClick={() => openSheet({ k: 'planAt', d, key: p.key })}
              />
            ) : (
              <div key={p.key} className="row">
                <span className="lbl">
                  <span className="what">{p.label}</span>
                  {/* Added to the day only (an extra), or done at no time (nothing to say). */}
                  {p.at && !placedMeta(p, false) ? null : <small>{placedMeta(p, false) ?? 'Just this day'}</small>}
                </span>
                {p.s ? (
                  <span className="val num">
                    {p.s}–{p.e}
                  </span>
                ) : null}
              </div>
            ),
          )}
        </div>
      )}
    </li>
  );
}

/** The week's sessions fitted around work, waking and bedtime: today and the days to come. */
function Fit({ ws }: { ws: string }): ReactNode {
  const t = today(),
    days = Array.from({ length: 7 }, (_, i) => addD(ws, i)).filter((d) => d >= t),
    work = weekHasWork(ws);
  return (
    <section className="tsec tight" aria-labelledby="pw-fit">
      <div className="secth">
        <h2 id="pw-fit" className="over">
          Around work
        </h2>
      </div>
      {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
      <ul className="fitweek" role="list">
        {days.map((d) => (
          <FitDay key={d} d={d} work={work} />
        ))}
      </ul>
    </section>
  );
}

/** A night this week under 7 hours in bed (ranked list 3, 17 Dec): asked once; the answer is only kept. Times are "in
 *  bed", never sleep. */
function InBed({ ws }: { ws: string }): ReactNode {
  const n = inBedAsk(ws, today());
  if (!n) return null;
  return (
    <div className="callout" role="group" aria-labelledby="pw-inbed">
      <b className="num" id="pw-inbed">
        In bed {nightText(n)}
      </b>
      <p>That’s under 7 hours. Is this your usual sleep, or the time you’re in bed?</p>
      <div className="btns">
        <button type="button" className="btn sm tonal" onClick={() => A.answerInBed(n)}>
          Usual sleep
        </button>
        <button type="button" className="btn sm tonal" onClick={() => A.answerInBed(n)}>
          Time in bed
        </button>
        <button type="button" className="btn sm tonal" onClick={() => A.answerInBed(n)}>
          A sleep programme set these times
        </button>
      </div>
    </div>
  );
}

/** A Busy week that repeats (ranked list 18, 17 Dec): "Busy next week too" in one tap, and after three Busy weeks
 *  running, one question about a smaller normal plan. Only here, never on Today. */
function BusyRepeat({ ws }: { ws: string }): ReactNode {
  const t = today(),
    run = busyRunAsk(ws, t);
  return (
    <>
      {busyNextOffer(ws, t) && busyChanges(addD(ws, 7)) ? (
        <div className="list group busynext">
          <RowBtn title="Busy next week too" meta={`Week of ${fmtD(addD(ws, 7))}`} onClick={() => A.busyNextToo(ws)} />
        </div>
      ) : null}
      {run ? (
        <div className="callout" role="group" aria-labelledby="pw-busyrun">
          <b id="pw-busyrun">Three busy weeks</b>
          <p>Would a smaller normal plan fit better?</p>
          <div className="btns">
            <button type="button" className="btn sm tonal" onClick={() => A.answerBusyRun(run, true)}>
              Make my plan smaller
            </button>
            <button type="button" className="btn sm tonal" onClick={() => A.answerBusyRun(run, false)}>
              Keep it as it is
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}

/** The weekly check (ranked list 6, 17 Dec): one question a week, here only. Then, after "Too much", the next week
 *  offered as Busy; and while a hold is on, one line saying so, ended only by the person. */
function WeekCheck(): ReactNode {
  const t = today(),
    w = checkWeek(t),
    thisWeek = w === wkStart(t),
    load = w ? loadOf(w) : undefined,
    sleep = w ? sleepOf(w) : undefined,
    // Busy offered for the week after the one answered: next week from Friday, this week on Monday or Tuesday.
    busyFor = w ? addD(w, 7) : '',
    // Only when Busy would change something that week (M3, 31 Dec).
    offerBusy = load === 'too' && !!busyFor && weekPlan(busyFor, t) === 'normal' && busyChanges(busyFor),
    counts = w ? typeCounts(w, earlier(addD(w, 6), t)) : {},
    mix = STUDY_TYPES.filter((x) => counts[x.v])
      .map((x) => `${x.l} ${counts[x.v]}`)
      .join(' · ');
  return (
    <>
      {holdOn() ? (
        <div className="callout" role="group" aria-labelledby="pw-hold">
          <b id="pw-hold">Holding for now</b>
          {/* "Too much" twice running says what the research words it as (review). */}
          <p>
            {holdWhy() === 'too'
              ? 'Nothing new will be added until you say. A smaller plan may fit better.'
              : 'Nothing extra is being added to your plans. End it when you’re ready.'}
          </p>
          <div className="btns">
            <button type="button" className="btn sm tonal" onClick={A.endHold}>
              End the hold
            </button>
            <button type="button" className="btn sm tonal" onClick={() => go('more')}>
              Make my plan smaller
            </button>
          </div>
        </div>
      ) : null}
      {w ? (
        <div className="group wcheck" role="group" aria-labelledby="pw-load">
          <span className="ql" id="pw-load">
            {thisWeek ? 'How was the load this week?' : 'How was last week’s load?'}
          </span>
          <RadioGrid
            label="Load"
            wrap
            items={LOADS}
            value={load ?? null}
            onPick={(v) => A.answerWeekCheck(w, 'load', v)}
          />
          <span className="ql">And sleep?</span>
          <RadioGrid
            label="Sleep"
            wrap
            items={SLEEPS}
            value={sleep ?? null}
            onPick={(v) => A.answerWeekCheck(w, 'sleep', v)}
          />
          {/* Study round two (AR 46): the week's mix by block type, as counts, once a session has a type. */}
          {mix ? (
            <>
              <span className="ql">{thisWeek ? 'Study this week' : 'Study last week'}</span>
              <p className="num m0">{mix}</p>
            </>
          ) : null}
          {offerBusy ? (
            <button type="button" className="btn sm tonal self-start" onClick={() => A.planWeek(busyFor, 'busy')}>
              {thisWeek ? 'Plan next week as Busy' : 'Plan this week as Busy'}
            </button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

export function PlanWeekPage(): ReactNode {
  const t = today(),
    // Its own week (L1 r1a #1): set by whatever opened it, and moved by its arrows, never Today's day.
    ws = wkStart(ui.week),
    plan = weekPlan(ws, t),
    // The heading names the week above, so the question needn't.
    ask = 'Plan the week as';
  useRefocus();
  // Phase L2: the Planner is set up here, in place, the first time.
  if (needsSetup('planner'))
    return (
      <>
        <NavBar title="Plan week" />
        <AreaSetup area="planner" />
      </>
    );
  return (
    <>
      <NavBar title="Plan week" />
      <WeekNav ws={ws} />
      {/* Why the first week has fewer workouts than usual, or none (persona round 2, item 2). */}
      {firstWeekLine(ws) ? <p className="m0 muted fwwhy">{firstWeekLine(ws)}</p> : null}
      {addD(ws, 6) >= t ? (
        <>
          <section className="tsec tight" aria-labelledby="wp-h">
            <div className="secth">
              <h2 id="wp-h" className="over">
                {ask}
              </h2>
            </div>
            <ChoiceRows label={ask} className="group">
              {weekChoices(ws).map((x) => (
                <RowBtn
                  key={x.v}
                  title={x.l}
                  meta={x.meta}
                  checked={plan === x.v}
                  onClick={() => (plan === x.v ? undefined : A.planWeek(ws, x.v))}
                />
              ))}
            </ChoiceRows>
            <BusyRepeat ws={ws} />
          </section>
          {ws === wkStart(t) ? <WeekCheck /> : null}
          <WorkWeek ws={ws} />
          {plan === 'away' ? null : (
            <>
              <InBed ws={ws} />
              <Fit ws={ws} />
            </>
          )}
        </>
      ) : (
        <p className="m0 hsub">This week has gone by. Plans change only this week and the weeks to come.</p>
      )}
    </>
  );
}
