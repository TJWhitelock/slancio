// Today: the day on one screen (design review mockup 1). The week strip; one hero with the next thing to do and its
// button; the day's figures; the schedule as a timeline with a line for now, done rows kept in place; the habits; the
// day's own settings (day off, editing the weekday); the reminder notes; and one add button for the day.
// The parts are in today/: Hero.tsx (hero and figures), Timeline.tsx (the schedule) and Habits.tsx.
import { useEffect, useState, type ReactNode } from 'react';
import { addD, dayFull, dow, pad, today } from '../../shared/model/dates.ts';
import { splitDay, timeline } from '../lib/today.ts';
import { cfg, readDay } from '../lib/docs.ts';
import { review } from '../lib/week.ts';
import { go, isOpen, openSheet, setUi, toggleOpen, ui } from '../lib/ui.ts';
import { reminders, type StarterItem } from '../lib/reminders.ts';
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
            {c.go === 'progress' ? (
              <button type="button" className="btn sm" onClick={() => go('progress')}>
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
        <button type="button" className="btn sm" onClick={refocusThen('.weeknav h2', () => toWeek(addD(r.ws, 7)))}>
          Look at next week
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
  const sh = cfg().settings.show;
  return (
    <div className="list group dayrows">
      {rec.off ? null : (
        <RowBtn
          title={`Edit ${dayFull(dow(d))}s…`}
          chevron
          onClick={() => {
            setUi({ editingWeekday: dow(d) });
            go('more', 'schedule');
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

/** The week view, which lives on Progress now (review N1): "Week" by the schedule's heading opens it there. */
function toWeek(date: string): void {
  setUi({ progressView: 'week', date });
  go('progress');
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
    { schedule, habits } = splitDay(timeline(d)),
    subj = subjectOf(d, rec, now),
    nts = isToday ? notes() : [];
  return (
    <>
      <DayStrip />
      <Hero key={d} d={d} rec={rec} hhmm={now} subj={subj} />
      <Figures d={d} rec={rec} />
      {isToday ? <WeekReview /> : null}
      <section className="tsec" aria-labelledby="yd-h">
        <div className="secth">
          <h2 id="yd-h" tabIndex={-1}>
            Schedule
          </h2>
          <button
            type="button"
            className="textbtn"
            id="yd-week"
            onClick={refocusThen('.weeknav h2', () => toWeek(ui.date))}
          >
            Week
          </button>
        </div>
        <Timeline d={d} rec={rec} items={schedule} now={isToday && !rec.off ? now : null} next={subjectKey(subj)} />
      </section>
      <Habits d={d} rec={rec} items={habits} />
      <DayRows d={d} rec={rec} />
      {nts.length ? (
        <Acc k="td-notes" title="Notes for today" sum={nts.length === 1 ? '1 note' : `${nts.length} notes`}>
          {nts}
        </Acc>
      ) : null}
      <Fab d={d} />
    </>
  );
}
