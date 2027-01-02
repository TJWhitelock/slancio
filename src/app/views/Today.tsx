// Today: the day on one screen (design review mockup 1). The week strip; one hero with the next thing to do and its
// button; the day's figures; the schedule as a timeline with a line for now, done rows kept in place; the habits; the
// day's own settings (day off, editing the weekday); the reminder notes; and one add button for the day.
// The parts are in today/: Hero.tsx (hero and figures), Timeline.tsx (the schedule) and Habits.tsx.
import { examStillOn } from '../lib/studyview.ts';
import { numbersHidden } from '../lib/hidenumbers.ts';
import { useEffect, useState, type ReactNode } from 'react';
import { markShownToday } from '../lib/changes/goals.ts';
import { addD, dayFull, dow, pad, today } from '../../shared/model/dates.ts';
import { studyPlansOf } from '../../shared/model/studyplans.ts';
import { examOn, planOn } from '../lib/dated.ts';
import { splitDay, timeline } from '../lib/today.ts';
import {
  beforeStart,
  dayCounts,
  dayTargets,
  firstDay,
  isFrozen,
  pctText,
  recordTimeline,
  startsLine,
  trackingOn,
} from '../lib/dated.ts';
import { mealsWords } from '../lib/macroby.ts';
import { logsFood } from '../lib/foodlog.ts';
import { areaOn, needsSetup, SETUP_AREAS, setupName, toFinish } from '../lib/areas.ts';
import { cfg, readDay } from '../lib/docs.ts';
import { actName } from '../lib/cardiowords.ts';
import { activeGym, cap, classNoun, foodTotals } from '../lib/plan.ts';
import { CLASS_ID } from '../../shared/model/defaults.ts';
import { review } from '../lib/week.ts';
import { go, isOpen, openDay, openSheet, openWeekPage, toggleOpen, ui } from '../lib/ui.ts';
import { reminders } from '../lib/reminders.ts';
import { hasAnyData } from '../lib/progress.ts';
import * as A from '../lib/actions.ts';
import { Acc, RowBtn } from '../components/ui.tsx';
import { SyncBar } from '../components/SyncBar.tsx';
import { DayStrip, refocusThen, useRefocus } from '../components/TopBar.tsx';
import { Plus } from '../components/icons.tsx';
import { addPaths } from '../components/sheets/day.tsx';
import { Figures, Hero, subjectKey, subjectOf } from './today/Hero.tsx';
import { Timeline } from './today/Timeline.tsx';
import { Habits } from './today/Habits.tsx';
import { FinishCard } from '../components/Coach.tsx';
import { finishCard } from '../lib/goals.ts';
import { goalsState } from '../lib/coaching.ts';

const toBody = (): void => go('more', 'body');
/** Reminders that come and go: measurements when due. */
function notes(): ReactNode[] {
  return reminders(today()).map((r) => (
    <div className="callout" key={r.k}>
      <b>{r.first ? 'Take your starting measurements' : 'Measurements are due'}</b>
      <p>Waist, hips, chest, upper arm and thigh. The Body log shows where to measure.</p>
      <div className="btns">
        <button type="button" className="btn sm" onClick={toBody}>
          Add them
        </button>
      </div>
    </div>
  ));
}

/** On Sunday evening and Monday: how the week went, one win, one tip, and a way into next week. */
function WeekReview(): ReactNode {
  const r = review(today(), new Date().getHours());
  if (!r) return null;
  // Hide numbers (ranked list 10): no score or "Good week", and no win (most are counts, some spelled out: "Three of
  // four workouts done", review); the title is the heading.
  const hide = numbersHidden(),
    win = hide ? '' : r.win;
  return (
    <section className="card review" aria-labelledby="rv-h">
      {hide ? (
        <h2 id="rv-h">{r.title}</h2>
      ) : (
        <>
          <span className="eyebrow">{r.title}</span>
          <h2 id="rv-h" className="num">
            {r.good ? `Good week · ${pctText(r.pct)}` : `${pctText(r.pct)} of your plan`}
          </h2>
        </>
      )}
      {win ? (
        <p className="m0">
          <b>Win: </b>
          {win}
        </p>
      ) : null}
      {r.tip ? (
        <p className="m0">
          <b>For next week: </b>
          {r.tip}
        </p>
      ) : null}
      <div className="btns">
        <button type="button" className="btn sm" onClick={() => planWeek(addD(r.ws, 7))}>
          Plan next week
        </button>
        <button
          type="button"
          className="btn sm tonal"
          // The card goes: carry on at "Your day" below it.
          onClick={refocusThen('#yd-h', () => A.markReviewed(r.sunday))}
        >
          Done
        </button>
      </div>
    </section>
  );
}

/** The time now as "15:10". */
const clock = (): string => {
  const n = new Date();
  return `${pad(n.getHours())}:${pad(n.getMinutes())}`;
};
/** The time now, with the screen redrawn when the minute changes (only while `on`, so other days never tick). */
function useNow(on: boolean): string {
  const [, setNow] = useState(clock);
  useEffect(() => {
    if (!on) return undefined;
    const i = setInterval(() => setNow(clock()), 15000);
    return () => clearInterval(i);
  }, [on]);
  return clock();
}

/** The add button, floating above the tab bar: it opens the ways of adding to the day on screen. */
function Fab({ d }: { d: string }): ReactNode {
  if (!addPaths(d).length) return null;
  return (
    <button
      type="button"
      className="fab"
      aria-label={d === today() ? 'Add to today' : 'Add to this day'}
      aria-haspopup="dialog"
      onClick={() => openSheet({ k: 'add' })}
    >
      <Plus />
    </button>
  );
}

/** Plan week (Phase L1), for the week of `date`: the Sunday review's Plan next week (the top bar opens it itself). Its
 *  week is its own, so the day on Today stays where it is (L1 r1a #1). */
function planWeek(date: string): void {
  openWeekPage('planweek', date);
}

/**
 * A day other than today, in Exercise and Diet (L1 r1b #1): the tabs show today only, so these rows open the day's own
 * page, to see and correct its class, workout and foods. Each only when the day tracked its area. A day saved as it
 * was has them too: its pages show it read only.
 */
function DayPages({ d }: { d: string }): ReactNode {
  const tr = trackingOn(d),
    g = activeGym(d),
    // Cardio and classes logged that day count too (batch C review: a ride logged from + read "Nothing logged").
    runs = readDay(d).cardio ?? [],
    runWords = runs.length === 1 ? actName(runs[0]?.act ?? 'run') : runs.length ? `${runs.length} sessions` : '',
    gymWords = !g?.choice
      ? runs.length === 1
        ? `${runWords} · done`
        : runs.length
          ? `${runWords} done`
          : 'Nothing logged'
      : [
          g.choice === 'none'
            ? 'No workout'
            : g.choice === CLASS_ID
              ? `${cap(classNoun())}${g.done ? ' · done' : ''}`
              : `${cfg().workouts[g.choice]?.name ?? 'Workout'} · ${g.done ? 'done' : d > today() ? 'planned' : 'not finished'}`,
          runWords,
        ]
          .filter(Boolean)
          .join(' · '),
    p = Math.round(foodTotals(d).p),
    target = dayTargets(d).protein;
  // Nothing before the plan began (L1 r2 #1): its pages would have nothing to show.
  if (d < firstDay() || (!tr.train && (!logsFood(tr) || d > today()))) return null;
  return (
    <div className="list group daypages" role="group" aria-label={`${dayFull(dow(d))}, by area`}>
      {tr.train ? (
        <RowBtn
          title="Exercise"
          meta={d > today() && !g?.choice ? 'Planned' : gymWords}
          chevron
          opener={`day-gym-${d}`}
          onClick={() => openDay('gym', d)}
        />
      ) : null}
      {/* Food is logged on the day or after it; with Just show my targets there is nothing logged to open. */}
      {!logsFood(tr) || d > today() ? null : (
        <RowBtn
          title="Nutrition"
          meta={
            // With "Tick meals" (18 Dec): the meals ticked, no macros.
            tr.food === 'mfp'
              ? target > 0
                ? `${p} of ${target} g protein`
                : `${p} g protein`
              : mealsWords(dayCounts(d).meals)
          }
          chevron
          opener={`day-food-${d}`}
          onClick={() => openDay('food', d)}
        />
      )}
    </div>
  );
}

/** The exam line on day `d` (set-up audit C13), or null: "Exam today: Biology" (the subject's name when the exam has
 *  none), "Exam: Biology" on a day ahead; on a day gone by "Exam day", from the exam dates the day kept, so it reads the
 *  same once the day is frozen. */
function examLine(d: string): string | null {
  if (examOn(d).exam !== d) return null;
  const t = today();
  if (d < t) return 'Exam day';
  const names = studyPlansOf(planOn(d).settings).flatMap((p) =>
    p.exams.filter((e) => e.date === d).map((e) => e.name.trim() || p.name),
  );
  const head = d === t ? 'Exam today' : 'Exam';
  return names.length ? `${head}: ${names.join(', ')}` : head;
}
/** Today: the day on one screen. */
export function Today(): ReactNode {
  useRefocus();
  return (
    <>
      <SyncBar />
      <DayView />
    </>
  );
}

/**
 * The notices of the day (combined review, 14 Dec): a goal finished and the
 * week's review, stacked into one slim row (the first, and how many more) so the schedule starts on the first
 * screen. Open shows the cards themselves, as before; each goes once answered.
 */
function Notices(): ReactNode {
  const t = today(),
    st = goalsState(),
    rv = review(t, new Date().getHours()),
    list: { k: string; line: string; card: ReactNode }[] = [];
  for (const area of ['training', 'study'] as const)
    if (!(area === 'study' && examStillOn(t)) && finishCard(st.goals, area, t, 'today'))
      list.push({
        k: `fin-${area}`,
        line: area === 'study' ? 'Your study goal has finished' : 'Your training goal has finished',
        card: <FinishCard area={area} where="today" />,
      });
  if (rv)
    list.push({
      k: 'review',
      line: `${rv.title === 'Last week' ? 'Last week’s' : 'Your week’s'} review is ready`,
      card: <WeekReview />,
    });
  const first = list[0],
    open = isOpen('td-notices', false),
    shownKeys = list.map((x) => x.k).join(' ');
  // Listed is shown (review r1 M1): a finished goal then goes to its own tab tomorrow, as when its card stood on Today,
  // even if the row is never opened.
  useEffect(() => {
    for (const k of shownKeys.split(' '))
      if (k === 'fin-training') markShownToday('training');
      else if (k === 'fin-study') markShownToday('study');
  }, [shownKeys]);
  if (!first) return null;
  return (
    <section className="notices" aria-label="Notices">
      <button
        type="button"
        className="noticerow"
        aria-expanded={open}
        aria-controls={open ? 'td-notice-cards' : undefined}
        onClick={() => toggleOpen('td-notices', open)}
      >
        {/* The line gives way to the count, which always shows (a narrow phone cut "2 more" off). */}
        <span className="lbl">{first.line}</span>
        {list.length > 1 ? <span className="more">· {list.length - 1} more</span> : null}
        <b className="act" aria-hidden="true">
          {open ? 'Close' : 'Open'}
        </b>
      </button>
      {open ? (
        <div id="td-notice-cards" className="noticecards">
          {list.map((x) => (
            <div key={x.k}>{x.card}</div>
          ))}
        </div>
      ) : null}
    </section>
  );
}

/** A first run's one card (first-run review, 14 Dec): a greeting, one main button for the first area still to set up,
 *  the others as rows, and Later. Someone switching an area on later gets the same card, without the greeting. */
function SetupCard(): ReactNode {
  const todo = SETUP_AREAS.filter((a) => areaOn(a) && needsSetup(a)),
    [first, ...rest] = todo,
    fresh = !hasAnyData();
  if (!first) return null;
  return (
    <section className="card hero firstrun" aria-labelledby="su-h">
      <h2 id="su-h" className="daytitle">
        {/* What is left to do, said plainly (set-up audit M10: "Let’s fill in your day" read oddly). */}
        {fresh ? 'Still to set up' : 'New in your plan'}
      </h2>
      <button type="button" className="btn" data-opener={`setup-${first}`} onClick={() => A.goSetUp(first)}>
        Set up {setupName(first)}
      </button>
      {rest.length ? (
        <div className="group">
          {rest.map((a) => (
            <RowBtn key={a} title={setupName(a)} chevron opener={`setup-${a}`} onClick={() => A.goSetUp(a)} />
          ))}
        </div>
      ) : null}
      <button
        type="button"
        className="textbtn self-start"
        onClick={() => {
          A.hideSetupNudge();
          // The card goes: the focus goes to the schedule (or Any time today, first), not the page's top (review r1).
          requestAnimationFrame(() => (document.getElementById('at-h') ?? document.getElementById('yd-h'))?.focus());
        }}
      >
        Later
      </button>
    </section>
  );
}

/** A day before the plan's start (Tom, 30 Dec): in place of the hero, the one line saying when the plan starts. */
function StartsCard(): ReactNode {
  return (
    <section className="card hero todayhero" aria-labelledby="day-h">
      <h2 id="day-h" className="daytitle">
        {startsLine()}
      </h2>
    </section>
  );
}

function DayView(): ReactNode {
  const d = ui.date,
    rec = readDay(d),
    isToday = d === today(),
    now = useNow(isToday),
    // A day saved as it was (its plan then compacted away, Phase I): read-only, its rows from what it holds.
    frozen = isFrozen(d),
    // A day before the plan's start (Tom, 30 Dec): its plan to read, nothing to tick, start, log or add.
    before = beforeStart(d),
    { anytime, schedule, habits } = frozen
      ? { anytime: [], schedule: recordTimeline(d), habits: [] }
      : splitDay(timeline(d)),
    subj = before ? null : subjectOf(d, rec, now),
    nts = isToday && !before ? notes() : [],
    setup = isToday && toFinish().length > 0,
    fresh = !hasAnyData();
  return (
    <>
      <DayStrip dateTop />
      {/* A first run (combined review, 14 Dec): one set-up card with the areas as its checklist, in place of the hero,
          the tiles and the notices, until something is logged. */}
      {setup ? <SetupCard /> : null}
      {before ? <StartsCard /> : setup && fresh ? null : <Hero key={d} d={d} rec={rec} hhmm={now} subj={subj} />}
      {(setup && fresh) || before ? null : <Figures d={d} rec={rec} />}
      {/* An exam that day (set-up audit C13): one line, nothing to tick. */}
      {examLine(d) ? <p className="m0 examline">{examLine(d)}</p> : null}
      {isToday && !(setup && fresh) ? <Notices /> : null}
      {/* Any time today (point 8, 30 Dec; Tom's pick after the market research): workouts, cardio and study with no
          time, above the timed schedule; none, no section. */}
      {anytime.length ? (
        <section className="tsec" aria-labelledby="at-h">
          <div className="secth">
            <h2 id="at-h" tabIndex={-1}>
              {isToday ? 'Any time today' : 'Any time'}
            </h2>
          </div>
          <Timeline d={d} rec={rec} items={anytime} now={null} next={null} readOnly={before} plain={before} plan />
        </section>
      ) : null}
      {/* Everything is any time that day (no times set, say): no empty schedule under it. */}
      {anytime.length && !schedule.length ? null : (
        <section className="tsec" aria-labelledby="yd-h">
          <div className="secth">
            <h2 id="yd-h" tabIndex={-1}>
              Schedule
            </h2>
            {/* Plan week is the top bar's (13 Dec: the one way in, no copy here). */}
          </div>
          {frozen ? <p className="m0 hsub saved">Saved as it was</p> : null}
          <Timeline
            d={d}
            rec={rec}
            items={schedule}
            now={isToday && !rec.off ? now : null}
            next={subjectKey(subj)}
            readOnly={frozen || before}
            plain={before}
            plan
          />
        </section>
      )}
      {frozen ? null : <Habits d={d} rec={rec} items={habits} readOnly={before} />}
      {isToday ? null : <DayPages d={d} />}
      {nts.length ? (
        <Acc k="td-notes" title="Notes for today" sum={nts.length === 1 ? '1 note' : `${nts.length} notes`}>
          {nts}
        </Acc>
      ) : null}
      {frozen || before || (setup && fresh) ? null : <Fab d={d} />}
    </>
  );
}
