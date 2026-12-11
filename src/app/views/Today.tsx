// Today: the day on one screen (design review mockup 1). The week strip; one hero with the next thing to do and its
// button; the day's figures; the schedule as a timeline with a line for now, done rows kept in place; the habits; the
// day's own settings (day off, editing the weekday); the reminder notes; and one add button for the day.
// The parts are in today/: Hero.tsx (hero and figures), Timeline.tsx (the schedule) and Habits.tsx.
import { useEffect, useState, type ReactNode } from 'react';
import { addD, dayFull, dow, pad, today } from '../../shared/model/dates.ts';
import { splitDay, timeline } from '../lib/today.ts';
import { dayTargets, firstDay, isFrozen, planOn, recordTimeline, trackingOn } from '../lib/dated.ts';
import { areaOn } from '../lib/areas.ts';
import { SetupNudge } from './setup/AreaSetup.tsx';
import { cfg, readDay } from '../lib/docs.ts';
import { activeGym, cap, classNoun, foodTotals } from '../lib/plan.ts';
import { CLASS_ID } from '../../shared/model/defaults.ts';
import { review } from '../lib/week.ts';
import { go, isOpen, openDay, openSheet, openWeekPage, setUi, toggleOpen, ui } from '../lib/ui.ts';
import { reminders, type StarterItem } from '../lib/reminders.ts';
import { mealBlocks } from '../lib/mealtimes.ts';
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
import { FinishCard, OldPlanNote } from '../components/Coach.tsx';
import { AdventCard } from './Advent.tsx';
import type { Day } from '../../shared/model/types.ts';

function Starter({ items }: { items: StarterItem[] }): ReactNode {
  return (
    <div className="callout" key="start">
      <b>Getting started</b>
      <ul className="check">
        {items.map((x) => (
          <li key={x.l} className={x.on ? 'on' : ''}>
            {x.l}
            <span className="sr">{x.on ? ', done' : ', not done yet'}</span>
          </li>
        ))}
      </ul>
      <div className="btns">
        <button type="button" className="btn tonal sm" onClick={() => toggleOpen('td-start', true)}>
          Hide this
        </button>
      </div>
    </div>
  );
}

const toBody = (): void => go('more', 'body');
/** Reminders that come and go: getting started, measurements, photos, and the plan's own check-in cards. */
function notes(): ReactNode[] {
  // On day one the top card already shows the getting-started list, so it isn't repeated here.
  const fresh = !hasAnyData();
  return reminders(today(), isOpen('td-start', true))
    .filter((r) => !(fresh && r.k === 'start'))
    .map((r) => {
      if (r.k === 'start') return <Starter key="start" items={r.items} />;
      if (r.k === 'meas')
        return (
          <div className="callout" key="meas">
            <b>{r.first ? 'Take your starting measurements' : 'Measurements are due'}</b>
            <p>Waist at the navel, and hips at the widest point.</p>
            <div className="btns">
              <button type="button" className="btn sm" onClick={toBody}>
                Add them
              </button>
            </div>
          </div>
        );
      if (r.k === 'photo')
        return (
          <div className="callout" key="photo">
            <b>{r.first ? 'Take your starting photos' : 'Progress photos are due'}</b>
            <p>Same spot, same light, same clothes. Keep them in your phone's album.</p>
            <div className="btns">
              <button type="button" className="btn sm" onClick={A.logPhotos}>
                I took them today
              </button>
            </div>
          </div>
        );
      const c = r.card;
      return (
        <div className="callout" key={`c-${c.k}`}>
          <b>{c.title}</b>
          {c.text ? <p>{c.text}</p> : null}
          {c.list.length ? (
            <ul>
              {c.list.map((x, i) => (
                <li key={i}>{x}</li>
              ))}
            </ul>
          ) : null}
          <div className="btns">
            {/* Stored cards still say 'progress': the figures are Trends, on You, now (Phase L1). */}
            {c.go === 'progress' ? (
              <button type="button" className="btn sm" onClick={() => go('more', 'trends')}>
                See my numbers
              </button>
            ) : null}
            {c.go === 'body' ? (
              <button type="button" className="btn sm" onClick={toBody}>
                Log it
              </button>
            ) : null}
            <button type="button" className="btn tonal sm" onClick={() => A.dismissCard(c.k)}>
              Done
            </button>
          </div>
        </div>
      );
    });
}

/** On Sunday evening and Monday: how the week went, one win, one tip, and a way into next week. */
function WeekReview(): ReactNode {
  const r = review(today(), new Date().getHours());
  if (!r) return null;
  return (
    <section className="card review" aria-labelledby="rv-h">
      <span className="eyebrow">{r.title}</span>
      <h2 id="rv-h" className="num">
        {r.on} of {r.of} days on plan
      </h2>
      {r.win ? (
        <p className="m0">
          <b>Win: </b>
          {r.win}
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

/**
 * Things about the whole day, under the habits: editing this weekday for every week, the day off (its kind as the
 * value), and the period switch when it is on.
 */
function DayRows({ d, rec }: { d: string; rec: Day }): ReactNode {
  // The rows the day showed (I-int r3): a period switch turned off later stays on the days that had it.
  const sh = planOn(d).settings.show;
  return (
    <div className="list group dayrows">
      {rec.off ? null : (
        <RowBtn
          title={`Edit ${dayFull(dow(d))}s…`}
          chevron
          onClick={() => {
            setUi({ editingWeekday: dow(d) });
            go('more', 'weekday');
          }}
        />
      )}
      <RowBtn
        title="Day off"
        value={rec.off || 'No'}
        label={rec.off ? `Day off: ${rec.off}` : 'Day off'}
        chevron
        haspopup
        onClick={() => openSheet({ k: 'dayOff' })}
      />
      {sh.period === false ? null : (
        <button type="button" className="row rowb" role="switch" aria-checked={!!rec.period} onClick={A.togglePeriod}>
          <span className="lbl">
            <span className="what">On my period</span>
          </span>
          <span className={`switch${rec.period ? ' on' : ''}`} aria-hidden="true" />
        </button>
      )}
    </div>
  );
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

/** Plan week (Phase L1), for the week of `date`: "Plan week" by the schedule's heading, and the Sunday review. Its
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
    gymWords = !g?.choice
      ? 'Nothing logged'
      : g.choice === 'none'
        ? 'No workout'
        : g.choice === CLASS_ID
          ? `${cap(classNoun())}${g.done ? ' · done' : ''}`
          : `${cfg().workouts[g.choice]?.name ?? 'Workout'} · ${g.done ? 'done' : d > today() ? 'planned' : 'not finished'}`,
    p = Math.round(foodTotals(d).p),
    target = dayTargets(d).protein;
  // Nothing before the plan began (L1 r2 #1): its pages would have nothing to show.
  if (d < firstDay() || (!tr.train && (tr.food === 'off' || d > today()))) return null;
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
      {/* Food is logged on the day or after it. */}
      {tr.food === 'off' || d > today() ? null : (
        <RowBtn
          title="Diet"
          meta={target > 0 ? `${p} of ${target} g protein` : `${p} g protein`}
          chevron
          opener={`day-food-${d}`}
          onClick={() => openDay('food', d)}
        />
      )}
    </div>
  );
}

/**
 * The one-time card that offers to take meal blocks ("Lunch 12:30–13:30") out of the weekly plan, now that meals sit
 * by part of the day (the owner's decision, 10 Dec 15:23). Never done unasked: Move them (from today, with Undo; days
 * gone by keep theirs) or Keep them, and either way it doesn't come back.
 */
function MealBlocksCard(): ReactNode {
  const c = cfg();
  if (c.settings.track.food !== 'meals' || !isOpen('td-mealblocks', true)) return null;
  const found = mealBlocks(c);
  if (!found.length) return null;
  const names = [...new Set(found.map((x) => x.b.label.trim()))],
    list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : (names[0] ?? '');
  return (
    <div className="callout" role="group" aria-labelledby="mb-h">
      <b id="mb-h">Meals now sit by part of the day</b>
      <p>
        Your week still has {list} at set times. Move {names.length > 1 ? 'them' : 'it'} out? Days gone by stay as they
        were.
      </p>
      <div className="btns">
        <button type="button" className="btn sm" onClick={A.moveMealBlocks}>
          Move {names.length > 1 ? 'them' : 'it'}
        </button>
        <button type="button" className="btn tonal sm" onClick={A.keepMealBlocks}>
          Keep as is
        </button>
      </div>
    </div>
  );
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

function DayView(): ReactNode {
  const d = ui.date,
    rec = readDay(d),
    isToday = d === today(),
    now = useNow(isToday),
    // A day saved as it was (its plan then compacted away, Phase I): read-only, its rows from what it holds.
    frozen = isFrozen(d),
    { schedule, habits } = frozen ? { schedule: recordTimeline(d), habits: [] } : splitDay(timeline(d)),
    subj = subjectOf(d, rec, now),
    nts = isToday ? notes() : [];
  return (
    <>
      <DayStrip />
      {/* Phase K, today only and once: a dated goal that has finished. */}
      <FinishCard area="training" where="today" />
      <FinishCard area="study" where="today" />
      <Hero key={d} d={d} rec={rec} hhmm={now} subj={subj} />
      {/* The old plan's end date, once: under the hero, so on day one it never pushes the hero's button off a small
          screen (L1 r2 #7). */}
      <OldPlanNote where="today" />
      <Figures d={d} rec={rec} />
      {/* Phase L2: a quiet line for each area chosen at the start and not set up yet. */}
      {isToday ? <SetupNudge /> : null}
      {/* Phase L3 with L6: once, ask before moving meal blocks out of the week (meals sit by part of the day now). */}
      {isToday ? <MealBlocksCard /> : null}
      {isToday ? <WeekReview /> : null}
      {/* Phase J: in Advent, one small row while today's door is still shut. */}
      <AdventCard />
      <section className="tsec" aria-labelledby="yd-h">
        <div className="secth">
          <h2 id="yd-h" tabIndex={-1}>
            Schedule
          </h2>
          {/* Plan week is the Planner's (Phase L2). */}
          {areaOn('planner') ? (
            <button type="button" className="textbtn" id="yd-week" onClick={() => planWeek(ui.date)}>
              Plan week
            </button>
          ) : null}
        </div>
        {frozen ? <p className="m0 hsub saved">Saved as it was</p> : null}
        {frozen ? <small className="m0">Plan changes don't touch days gone by.</small> : null}
        <Timeline
          d={d}
          rec={rec}
          items={schedule}
          now={isToday && !rec.off ? now : null}
          next={subjectKey(subj)}
          readOnly={frozen}
        />
      </section>
      {frozen ? null : <Habits d={d} rec={rec} items={habits} />}
      {isToday ? null : <DayPages d={d} />}
      {frozen ? null : <DayRows d={d} rec={rec} />}
      {nts.length ? (
        <Acc k="td-notes" title="Notes for today" sum={nts.length === 1 ? '1 note' : `${nts.length} notes`}>
          {nts}
        </Acc>
      ) : null}
      {frozen ? null : <Fab d={d} />}
    </>
  );
}
