// Today: the day on one screen (design review mockup 1). The week strip; one hero with the next thing to do and its
// button; the day's figures; the schedule as a timeline with a line for now, done rows kept in place; the habits; the
// day's own settings (day off, editing the weekday); the reminder notes; and one add button for the day.
// The parts are in today/: Hero.tsx (hero and figures), Timeline.tsx (the schedule) and Habits.tsx.
import { examStillOn } from '../lib/studyview.ts';
import { numbersHidden } from '../lib/hidenumbers.ts';
import { useEffect, useState, type ReactNode } from 'react';
import { markShownToday } from '../lib/changes/goals.ts';
import { addD, dayFull, dow, pad, today } from '../../shared/model/dates.ts';
import { splitDay, timeline } from '../lib/today.ts';
import { dayCounts, dayTargets, firstDay, isFrozen, pctText, recordTimeline, trackingOn } from '../lib/dated.ts';
import { mealsWords } from '../lib/macroby.ts';
import { areaOn, displayName, needsSetup, SETUP_AREAS, setupName, toFinish } from '../lib/areas.ts';
import { cfg, readDay } from '../lib/docs.ts';
import { activeGym, cap, classNoun, foodTotals } from '../lib/plan.ts';
import { CLASS_ID } from '../../shared/model/defaults.ts';
import { review } from '../lib/week.ts';
import { go, isOpen, openDay, openSheet, openWeekPage, toast, toggleOpen, ui } from '../lib/ui.ts';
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
import { showCheck } from '../lib/checkthese.ts';
import { support } from '../lib/notify.ts';
import { showRemindOffer, turnOn } from '../lib/remindoffer.ts';
import { finishCard, oldPlanNote } from '../lib/goals.ts';
import { goalsState } from '../lib/coaching.ts';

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
          title="Nutrition"
          meta={
            // With "Tick it's done" (18 Dec): the meals ticked, no macros.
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

/** First run phase 2: what of the old starting point is still in the plan, each row opening where it changes. */
function CheckCard(): ReactNode {
  const items = showCheck();
  return (
    <section className="card" aria-labelledby="td-check">
      <h2 className="title2" id="td-check">
        Check these
      </h2>
      <div className="list group">
        {items.map((x) => (
          <button key={x.k} type="button" className="row rowb" onClick={() => go('more', x.page)}>
            <span className="lbl">
              <span className="what">{x.title}</span>
            </span>
            <span className="val num">{x.value}</span>
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9 5l7 7-7 7" />
            </svg>
          </button>
        ))}
      </div>
      <button type="button" className="btn tonal" onClick={() => A.checkedDefaults(items.map((x) => x.k).join(' '))}>
        These are right
      </button>
    </section>
  );
}

/** The offer of a reminder before workouts (16 Dec): once, after the first tick. */
function RemindOffer(): ReactNode {
  const [busy, setBusy] = useState(false);
  // An iPhone not yet on the Home Screen (phase 2): the same card, with the steps in place of Turn on.
  if (support() === 'install')
    return (
      <section className="card" aria-labelledby="td-remind">
        <h2 className="title2" id="td-remind">
          Want a reminder before your next workout?
        </h2>
        <small>On iPhone, notifications work once Slancio is on your Home Screen.</small>
        <div className="btns">
          <button type="button" className="btn" aria-haspopup="dialog" onClick={() => openSheet({ k: 'iphoneSteps' })}>
            Show me how
          </button>
          <button type="button" className="btn tonal" onClick={() => A.noRemindOffer()}>
            No thanks
          </button>
        </div>
      </section>
    );
  return (
    <section className="card" aria-labelledby="td-remind">
      <h2 className="title2" id="td-remind">
        Want a reminder before your next workout?
      </h2>
      <small>“Workout at 18:00”, 15 minutes before. Change it in Notification settings.</small>
      <div className="btns">
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const r = await turnOn();
            setBusy(false);
            toast(
              r === 'on'
                ? 'Reminder on. You’ll get it 15 minutes before each workout.'
                : r === 'blocked'
                  ? 'Notifications are switched off for Slancio. Allow them in your settings, then try again.'
                  : 'Couldn’t turn it on. Try again in Notification settings.',
            );
          }}
        >
          Turn on
        </button>
        <button type="button" className="btn tonal" disabled={busy} onClick={() => A.noRemindOffer()}>
          No thanks
        </button>
      </div>
    </section>
  );
}

/**
 * The notices of the day (combined review, 14 Dec): the end-date question, a goal finished, moving meal blocks, the
 * week's review and Advent, stacked into one slim row (the first, and how many more) so the schedule starts on the first
 * screen. Open shows the cards themselves, as before; each goes once answered.
 */
function Notices(): ReactNode {
  const t = today(),
    st = goalsState(t),
    c = cfg(),
    rv = review(t, new Date().getHours()),
    list: { k: string; line: string; card: ReactNode }[] = [];
  if (!st.readOnly && oldPlanNote(st.goals, t, 'today'))
    list.push({ k: 'plan', line: 'A question about your plan’s end date', card: <OldPlanNote where="today" /> });
  for (const area of ['training', 'study'] as const)
    if (!st.readOnly && !(area === 'study' && examStillOn(t)) && finishCard(st.goals, area, t, 'today'))
      list.push({
        k: `fin-${area}`,
        line: area === 'study' ? 'Your study goal has finished' : 'Your training goal has finished',
        card: <FinishCard area={area} where="today" />,
      });
  if (c.settings.track.food === 'meals' && isOpen('td-mealblocks', true) && mealBlocks(c).length)
    list.push({ k: 'meals', line: 'Meals now sit by part of the day', card: <MealBlocksCard /> });
  if (rv)
    list.push({
      k: 'review',
      line: `${rv.title === 'Last week' ? 'Last week’s' : 'Your week’s'} review is ready`,
      card: <WeekReview />,
    });
  // The Advent door's notice is in the bell now, on every tab (owner, 16 Dec).
  // First run phase 2: a plan made before the set-up flow, with the old starting point still in it.
  if (showCheck().length) list.push({ k: 'check', line: 'Check what was filled in for you', card: <CheckCard /> });
  if (showRemindOffer()) list.push({ k: 'remind', line: 'A reminder before your workouts?', card: <RemindOffer /> });
  const first = list[0],
    open = isOpen('td-notices', false),
    shownKeys = list.map((x) => x.k).join(' ');
  // Listed is shown (review r1 M1): the end-date question and a finished goal then go to their own tab tomorrow, as
  // when their cards stood on Today, even if the row is never opened.
  // biome-ignore lint/correctness/useExhaustiveDependencies: shownKeys stands for the list, and st.stored re-runs it once the goals are stored
  useEffect(() => {
    for (const k of shownKeys.split(' '))
      if (k === 'plan') markShownToday('note');
      else if (k === 'fin-training') markShownToday('training');
      else if (k === 'fin-study') markShownToday('study');
  }, [shownKeys, st.stored]);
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
    name = displayName(),
    fresh = !hasAnyData();
  if (!first) return null;
  return (
    <section className="card hero firstrun" aria-labelledby="su-h">
      <h2 id="su-h" className="daytitle">
        {fresh ? (name ? `Hi ${name}. Let’s fill in your day.` : 'Let’s fill in your day.') : 'New in your plan'}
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
      {/* The score from day one (first-run review). */}
      {numbersHidden() ? null : <p className="m0 small">A good week is 75% of what you plan.</p>}
      <button
        type="button"
        className="textbtn self-start"
        onClick={() => {
          A.hideSetupNudge();
          // The card goes: the focus goes to the schedule, not the page's top (review r1).
          requestAnimationFrame(() => document.getElementById('yd-h')?.focus());
        }}
      >
        Later
      </button>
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
    { schedule, habits } = frozen ? { schedule: recordTimeline(d), habits: [] } : splitDay(timeline(d)),
    subj = subjectOf(d, rec, now),
    nts = isToday ? notes() : [],
    setup = isToday && toFinish().length > 0,
    fresh = !hasAnyData();
  return (
    <>
      <DayStrip />
      {/* A first run (combined review, 14 Dec): one set-up card with the areas as its checklist, in place of the hero,
          the tiles and the notices, until something is logged. */}
      {setup ? <SetupCard /> : null}
      {setup && fresh ? null : <Hero key={d} d={d} rec={rec} hhmm={now} subj={subj} />}
      {setup && fresh ? null : <Figures d={d} rec={rec} />}
      {isToday && !(setup && fresh) ? <Notices /> : null}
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
          readOnly={frozen}
          plan
        />
      </section>
      {frozen ? null : <Habits d={d} rec={rec} items={habits} />}
      {isToday ? null : <DayPages d={d} />}
      {nts.length ? (
        <Acc k="td-notes" title="Notes for today" sum={nts.length === 1 ? '1 note' : `${nts.length} notes`}>
          {nts}
        </Acc>
      ) : null}
      {frozen || (setup && fresh) ? null : <Fab d={d} />}
    </>
  );
}
