// Today: the whole day on one screen. A header with the day ring, what is next and the button for it, then one timeline
// with schedule blocks, meals and habits at their times. Done items fold away. Waking up, work and going to bed are
// markers. A slim bar with the ring stays at the top once the header has scrolled away.
import { goalText, habitDone } from '../lib/habits.ts';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { addD, dayFull, dow, fmtD, hm, num, pad, today } from '../../shared/model/dates.ts';
import { CLASS_ID, SLOTN } from '../../shared/model/defaults.ts';
import {
  blockMinutes,
  dayCounts,
  foodTotals,
  mealFor,
  nowItem,
  PROTEIN_OK,
  suggestion,
  weekStats,
  activeGym,
  timeOf,
  tracking,
  cap,
  classNoun,
} from '../lib/plan.ts';
import { examLine, stillOpen, timeline, type Item } from '../lib/today.ts';
import { greeting } from '../lib/home.ts';
import { cfg, readDay } from '../lib/docs.ts';
import { Week } from './Week.tsx';
import { review } from '../lib/week.ts';
import { lastSubject, running } from '../lib/study.ts';
import { runText, startedAt, useTick } from '../components/StudyTimer.tsx';
import { RUN_MAX } from '../lib/changes/day.ts';
import { go, isOpen, openSheet, setUi, toggleOpen, ui } from '../lib/ui.ts';
import { reminders, starterItems, type StarterItem } from '../lib/reminders.ts';
import { hasAnyData } from '../lib/progress.ts';
import * as A from '../lib/actions.ts';
import { Acc, Bar, InfoRow, MoreIcon, RadioGrid, RowLink, SaveOnLeave, TickBox, TickRow } from '../components/ui.tsx';
import { SyncBar } from '../components/SyncBar.tsx';
import { DayStrip, refocusThen } from '../components/TopBar.tsx';
import { DayRing, MiniRing, RingKey } from '../components/Rings.tsx';
import type { Block, Day } from '../../shared/model/types.ts';
import { Plus } from '../components/icons.tsx';

function Starter({ items }: { items: StarterItem[] }): ReactNode {
  return (
    <div className="note" key="start">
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
        <button type="button" className="btn ghost sm" onClick={() => toggleOpen('td-start', true)}>
          Hide this
        </button>
      </div>
    </div>
  );
}

const toBody = (): void => {
  setUi({ progressView: 'body' });
  go('progress');
};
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
          <div className="note" key="meas">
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
          <div className="note" key="photo">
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
        <div className="note" key={`c-${c.k}`}>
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
            <button type="button" className="btn ghost sm" onClick={() => A.dismissCard(c.k)}>
              Done
            </button>
          </div>
        </div>
      );
    });
}

/** The top of Today, kept short so the day starts in view: a small ring (tap it for its key), the greeting and the exam
 *  line, then what still needs doing from earlier, what is happening now or next, and the one button for it. On day
 *  one, before anything is logged, the greeting is "Start here" and the getting-started list comes first. */
/** Whether a coming item starts within 15 minutes, so its button can show before it begins. */
const nextIsSoon = (s: string, now: string): boolean => {
  const m = (x: string): number => Number(x.slice(0, 2)) * 60 + Number(x.slice(3, 5));
  return /^\d\d:\d\d$/.test(s) && m(s) - m(now) <= 15 && m(s) >= m(now);
};

function Hero({ d, rec }: { d: string; rec: Day }): ReactNode {
  const c = dayCounts(d),
    isToday = d === today(),
    tr = tracking(),
    s = cfg().settings,
    [key, setKey] = useState(false);
  const n = new Date(),
    hhmm = `${pad(n.getHours())}:${pad(n.getMinutes())}`,
    it = isToday && !rec.off ? nowItem(d, hhmm) : null,
    open = isToday ? stillOpen(d, hhmm) : [],
    exam = examLine(d),
    fresh = isToday && !hasAnyData(),
    allDone = c.total > 0 && c.done === c.total,
    run = isToday ? running(d) : null,
    stopRef = useRef<HTMLButtonElement>(null),
    hadRun = useRef(!!run),
    want = useRef(false);
  useTick(!!run);
  // Starting or stopping the timer here swaps buttons: keep the focus in the top card. Only after a tap here (not when
  // the other phone starts or stops it), and without scrolling the page.
  const mine = (f: () => void) => (): void => {
    want.current = true;
    f();
  };
  useEffect(() => {
    if (want.current) {
      want.current = false;
      if (hadRun.current !== !!run && (document.activeElement === document.body || !document.activeElement)) {
        if (run) stopRef.current?.focus({ preventScroll: true });
        else {
          const h = document.getElementById('day-h');
          if (h) {
            if (!h.hasAttribute('tabindex')) h.tabIndex = -1;
            h.focus({ preventScroll: true });
          }
        }
      }
    }
    hadRun.current = !!run;
  });
  const ft = foodTotals(d);
  const gymAction = (sm = false): ReactNode => {
    const cls = sm ? 'btn sm' : 'btn',
      ag = activeGym(d);
    if (!ag) {
      const sg = suggestion(d);
      return (
        <button type="button" className={cls} onClick={() => A.train(sg.choice)}>
          {sg.choice === CLASS_ID ? `Log ${classNoun()}` : 'Start workout'}
        </button>
      );
    }
    return (
      <button type="button" className={cls} onClick={() => go('gym')}>
        {ag.choice === CLASS_ID
          ? 'Open Train'
          : Object.values(ag.sets ?? {}).some((x) => x.some((y) => (y.r ?? 0) > 0))
            ? 'Carry on with the workout'
            : 'Open the workout'}
      </button>
    );
  };
  // What is happening now (or next) keeps its place and its button; anything still open from earlier sits above it as
  // a short line with small buttons for the first open thing.
  let action: ReactNode = null;
  if (it?.blockKind === 'gym') action = gymAction();
  // A study block now or next: start the timer for it (it ticks the block with the real time when stopped).
  else if (it?.blockKind === 'study' && !run && (it.current || nextIsSoon(it.s, hhmm)))
    action = (
      <div className="btns">
        <button type="button" className="btn" onClick={mine(() => A.startStudy(it.id, lastSubject(d)))}>
          Start the study timer
        </button>
        {it.current ? (
          <button
            type="button"
            className="btn ghost"
            onClick={() => (it.kind === 'base' ? A.tick(it.id) : A.tickExtra(it.id))}
          >
            Mark as done
          </button>
        ) : null}
      </div>
    );
  // Only for what is happening now: a coming item shows as "Next" without the button. A study block while the timer runs
  // has no button here: the timer above is how it gets done.
  else if (it?.current && !(run && run.id === it.id))
    action = (
      <button type="button" className="btn" onClick={() => (it.kind === 'base' ? A.tick(it.id) : A.tickExtra(it.id))}>
        Mark as done
      </button>
    );
  const first = rec.off ? undefined : open[0],
    examP = exam ? <p className="examline num">{exam}</p> : null,
    when = isToday ? 'today' : `on ${fmtD(d)}`,
    keyId = `ringkey-${d}`;
  return (
    <section className="card hero todayhero" aria-labelledby="day-h">
      <div className="herohead">
        <button
          type="button"
          className="ringbtn"
          aria-expanded={key}
          aria-controls={key ? keyId : undefined}
          aria-label={`${c.done} of ${c.total} done ${when}`}
          onClick={() => setKey(!key)}
        >
          <DayRing c={c} count when={when} />
        </button>
        <div className="herotext">
          <h1 id="day-h">{fresh ? 'Start here' : isToday ? greeting(n.getHours()) : fmtD(d)}</h1>
          {examP}
        </div>
      </div>
      {fresh ? <StarterList /> : null}
      {key ? <RingKey c={c} id={keyId} spoken /> : null}
      {run ? (
        <div className="next studying">
          <span className="eyebrow">Studying{run.sub ? ` · ${run.sub}` : ''}</span>
          <b className="num" role="timer" aria-live="off">
            <span className="sr">Time so far: </span>
            {runText(Date.now() - run.at)}
          </b>
          {run.day !== d || Date.now() - run.at > RUN_MAX * 60000 ? (
            <small>
              Started {startedAt(run)}.
              {Date.now() - run.at > RUN_MAX * 60000 ? ' Stopping logs 12 hours, the most a session counts for.' : ''}
            </small>
          ) : null}
          <div className="btns">
            <button type="button" className="btn sm" ref={stopRef} onClick={mine(() => A.stopStudy())}>
              Stop and log
            </button>
            <button type="button" className="btn sm ghost" onClick={() => go('study')}>
              Open Study
            </button>
          </div>
        </div>
      ) : null}
      {first ? (
        <div className="next stillopen">
          <span className="eyebrow">Still open</span>
          <b>{first.label}</b>
          {open.length > 1 ? (
            <small>
              Also:{' '}
              {open
                .slice(1)
                .map((x) => x.label)
                .join(', ')}
            </small>
          ) : null}
          <div className="btns">
            {first.blockKind === 'gym' ? (
              gymAction(true)
            ) : (
              <button
                type="button"
                className="btn sm"
                onClick={() => (first.kind === 'base' ? A.tick(first.id) : A.tickExtra(first.id))}
              >
                Mark as done
              </button>
            )}
            <button
              type="button"
              className="btn sm ghost"
              onClick={() =>
                openSheet(first.kind === 'base' ? { k: 'block', id: first.id } : { k: 'extra', id: first.id })
              }
            >
              Skip or change
            </button>
          </div>
        </div>
      ) : null}
      {rec.off ? (
        <p className="m0">
          <b>Day off: {rec.off}.</b> Nothing is required and your streak is paused.
        </p>
      ) : it ? (
        <div className="next">
          <span className="eyebrow">
            {it.current ? 'Now' : 'Next'} ·{' '}
            <span className="num">
              {it.s}
              {it.e ? `–${it.e}` : ''}
            </span>
          </span>
          <b>{it.label}</b>
        </div>
      ) : fresh || first ? null : (
        <p className="m0">
          <b>
            {allDone
              ? 'Everything is done.'
              : isToday
                ? 'Nothing else is timed today.'
                : `${c.done} of ${c.total} done.`}
          </b>
        </p>
      )}
      {action}
      {tr.food !== 'off' && s.protein > 0 && ft.any ? (
        <div className="protein">
          <small className="num">
            Protein {Math.round(ft.p)} of {s.protein} g
          </small>
          <Bar v={ft.p} t={s.protein} ok={ft.p >= s.protein * PROTEIN_OK} />
        </div>
      ) : null}
    </section>
  );
}

/** Day off, and the period toggle when it is on: things about the whole day, at the foot of "Your day". */
function DayChips({ rec }: { rec: Day }): ReactNode {
  const sh = cfg().settings.show;
  return (
    <div className="chips sm">
      <button type="button" className={`chip${rec.off ? ' on' : ''}`} onClick={() => openSheet({ k: 'dayOff' })}>
        {rec.off ? 'Change day off' : 'Day off'}
      </button>
      {sh.period === false ? null : (
        <button
          type="button"
          className={`chip${rec.period ? ' on' : ''}`}
          onClick={A.togglePeriod}
          aria-pressed={!!rec.period}
        >
          On my period
        </button>
      )}
    </div>
  );
}

/** Day one: the getting-started list, each item ticked off as it is done. */
function StarterList(): ReactNode {
  return (
    // biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none
    <ul className="starter" role="list">
      {starterItems().map((x) => (
        <li key={x.l} className={x.on ? 'on' : ''}>
          <TickBox on={x.on} />
          <span>
            {x.l}
            <span className="sr">{x.on ? ', done' : ', not done yet'}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** A slim bar fixed at the top once the header has scrolled away: the ring and the count. It is always in the page
 *  but out of the flow, so showing it never moves anything. */
function TodayBar({ d, show }: { d: string; show: boolean }): ReactNode {
  const c = dayCounts(d),
    top = typeof document === 'undefined' ? 0 : (document.getElementById('top')?.offsetHeight ?? 0);
  return (
    <div className={`todaybar${show ? ' on' : ''}`} style={{ top }} aria-hidden="true">
      <div className="in">
        <MiniRing f={c.total ? c.done / c.total : 0} />
        <b className="num">
          {c.done} of {c.total} done
        </b>
      </div>
    </div>
  );
}

function GymRow({ b, d }: { b: Block; d: string; rec: Day }): ReactNode {
  const g = activeGym(d),
    time = timeOf(b),
    W = cfg().workouts,
    lifts = weekStats(d).liftTarget;
  const menu = (
    <button
      type="button"
      className="dots"
      onClick={() => openSheet({ k: 'block', id: b.id })}
      aria-label={`More for ${b.label}`}
    >
      <MoreIcon />
    </button>
  );
  if (!g) {
    const sg = suggestion(d),
      nm = sg.choice === CLASS_ID ? cap(classNoun()) : (W[sg.choice]?.name ?? '');
    return (
      <li className="row top">
        <TickBox on={false} variant="dashed" />
        <span className="lbl">
          <span className="time">{time}</span>
          <span className="what">{b.label}</span>
          <small>
            Next up: {nm}
            {sg.warn ? `. ${sg.warn}` : ''}
          </small>
          <span className="btns mt">
            <button type="button" className="btn sm" onClick={() => A.train(sg.choice)}>
              {sg.choice === CLASS_ID ? `Log ${classNoun()}` : 'Start workout'}
            </button>
          </span>
        </span>
        {menu}
      </li>
    );
  }
  if (g.choice === 'none') {
    return (
      <li className="row done">
        <TickBox on />
        <span className="lbl">
          <span className="time">{time}</span>
          <span className="what">Not training today</span>
          <small>
            That is fine.
            {lifts === 1
              ? ' Any one day a week works.'
              : lifts > 1 && lifts < 7
                ? ` Any ${lifts} days a week works.`
                : ''}
          </small>
        </span>
        <button type="button" className="mini" onClick={() => A.train('')}>
          Undo
        </button>
      </li>
    );
  }
  const nm = g.choice === CLASS_ID ? cap(classNoun()) : (W[g.choice]?.name ?? 'Workout');
  return (
    <li className={`row${g.done ? ' done' : ''}`}>
      <TickBox on={!!g.done} />
      <span className="lbl">
        <span className="time">{time}</span>
        <span className="what">{nm}</span>
      </span>
      <button type="button" className="btn sm" onClick={() => go('gym')}>
        {g.done ? 'View' : 'Open'}
      </button>
    </li>
  );
}

/** A daily habit row: a tick, or a box for minutes or weight. */
function HabitRow({ k, d, rec }: { k: string; d: string; rec: Day }): ReactNode {
  if (k === 'brisk')
    return (
      <li className={`row${rec.brisk ? ' done' : ''}`}>
        <TickBox on={!!rec.brisk} />
        <label className="lbl" htmlFor={`brisk-${d}`}>
          <span className="what">Brisk walking or cardio</span>
          <small>You can talk but not sing. Enter minutes.</small>
        </label>
        <span className="numin">
          <SaveOnLeave
            hideLabel
            type="number"
            id={`brisk-${d}`}
            key={`b${d}`}
            value={rec.brisk}
            onCommit={(v) => A.setBrisk(num(v))}
            label="Brisk walking minutes"
            placeholder="min"
            mode="numeric"
          />
        </span>
      </li>
    );
  if (k === 'weigh')
    return (
      <li className={`row${rec.w ? ' done' : ''}`}>
        <button type="button" className="rowbtn" aria-haspopup="dialog" onClick={() => openSheet({ k: 'weigh', d })}>
          <TickBox on={rec.w != null} />
          <span className="lbl">
            <span className="what">Morning weigh-in</span>
            <small className="num">
              {rec.w != null ? `${rec.w} kg. Tap to change.` : 'Before eating. Only the weekly average counts.'}
            </small>
          </span>
        </button>
      </li>
    );
  const h = cfg().habits.find((x) => x.k === k);
  if (!h) return null;
  if (!h.t) return <TickRow on={!!rec.hab?.[k]} onTap={() => A.toggleHabit(k)} label={h.label} sub={h.sub} />;
  // Counted or timed: a number box, done once the day's goal is reached.
  const on = habitDone(h, rec),
    id = `hab-${k}-${d}`;
  return (
    <li className={`row${on ? ' done' : ''}`}>
      <TickBox on={on} />
      <label className="lbl" htmlFor={id}>
        <span className="what">{h.label}</span>
        <small>{[h.sub, goalText(h)].filter(Boolean).join('. ')}</small>
      </label>
      <span className="numin">
        <SaveOnLeave
          hideLabel
          type="number"
          id={id}
          key={`h${k}${d}`}
          value={rec.habn?.[k]}
          onCommit={(v) => A.setHabitNum(k, num(v))}
          label={`${h.label}, ${h.t === 'mins' ? 'minutes' : 'how many'}. ${goalText(h)}`}
          placeholder={h.t === 'mins' ? 'min' : '0'}
          mode="numeric"
        />
      </span>
    </li>
  );
}

/** One timeline item as a row. Also used by the Study tab. */
export function Row({ x, d, rec }: { x: Item; d: string; rec: Day }): ReactNode {
  if (x.k === 'marker')
    return (
      <InfoRow
        kind={x.b.kind === 'free' ? 'free' : 'note'}
        time={timeOf(x.b)}
        label={x.label}
        sub={x.b.kind === 'free' && !/free/i.test(x.label) ? 'Free time' : undefined}
        onMenu={() => openSheet(x.extra ? { k: 'extra', id: x.b.id } : { k: 'block', id: x.b.id })}
      />
    );
  if (x.k === 'block') {
    const b = x.b,
      time = timeOf(b);
    if (x.skip)
      return (
        <li className="row moved">
          <TickBox on={false} variant="dotted" />
          <span className="lbl">
            <span className="time">{time}</span>
            <span className="what">{b.label}</span>
            <small>{x.skip.to ? `Moved to ${fmtD(x.skip.to)}` : 'Skipped today'}</small>
          </span>
          <button type="button" className="mini" onClick={() => A.unskip(b.id)} aria-label={`Undo skipping ${b.label}`}>
            Undo
          </button>
        </li>
      );
    if (b.kind === 'gym') return <GymRow b={b} d={d} rec={rec} />;
    // A ticked study block shows the time actually logged (it can be corrected from its menu).
    const m = x.done && b.kind === 'study' ? (rec.t?.[b.id]?.m ?? blockMinutes(b)) : blockMinutes(b);
    return (
      <TickRow
        on={x.done}
        onTap={() => A.tick(b.id)}
        onMenu={() => openSheet({ k: 'block', id: b.id })}
        label={b.label}
        time={time + (b.kind === 'study' && m ? ` · ${hm(m)}` : '') + (b.kind === 'optional' ? ' · nice to do' : '')}
      />
    );
  }
  if (x.k === 'extra') {
    const e = x.x;
    return (
      <TickRow
        on={x.done}
        onTap={() => A.tickExtra(e.id)}
        onMenu={() => openSheet({ k: 'extra', id: e.id })}
        time={
          timeOf(e) +
          (e.kind === 'study' && e.mins ? ` · ${hm(e.mins)}` : '') +
          (e.kind === 'optional' ? ' · nice to do' : '')
        }
        label={e.label}
        sub={e.from ? `Moved from ${fmtD(e.from)}` : 'Just today'}
      />
    );
  }
  if (x.k === 'meal') {
    const m = mealFor(d, x.slot);
    return (
      <TickRow
        on={x.done}
        onTap={() => A.toggleMeal(x.slot)}
        onMenu={() => openSheet({ k: 'meal', slot: x.slot })}
        menuLabel={`Change ${SLOTN[x.slot]}`}
        time={
          SLOTN[x.slot] +
          (m.out ? '' : m.nomac ? ' · no macros entered' : ` · ${m.p} g protein`) +
          (x.done ? '' : ' · suggested')
        }
        label={m.n}
      />
    );
  }
  if (x.k === 'mfp') {
    const ft = foodTotals(d);
    return (
      <li className={`row${x.done ? ' done' : ''}`}>
        <button type="button" className="rowbtn" aria-haspopup="dialog" onClick={() => openSheet({ k: 'mfp' })}>
          <TickBox on={x.done} />
          <span className="lbl">
            <span className="what">MyFitnessPal totals</span>
            <small>
              {x.done
                ? `Entered: ${ft.kcal && cfg().settings.track.kcal ? `${Math.round(ft.kcal)} kcal, ` : ''}${Math.round(ft.p)} g protein. Tap to change.`
                : 'Not entered yet. Tap to copy in the day’s totals.'}
            </small>
          </span>
        </button>
      </li>
    );
  }
  return <HabitRow k={x.key} d={d} rec={rec} />;
}

/** A key for each timeline item, unique within the day. */
export const keyOf = (x: Item): string =>
  x.k === 'block' || x.k === 'marker'
    ? `b${x.b.id}`
    : x.k === 'extra'
      ? `x${x.x.id}`
      : x.k === 'meal'
        ? `m${x.slot}`
        : x.k === 'habit'
          ? `h${x.key}`
          : 'mfp';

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
        <button
          type="button"
          className="btn sm"
          onClick={refocusThen('.weeknav h1', () => setUi({ todayView: 'week', date: addD(r.ws, 7) }))}
        >
          Look at next week
        </button>
        <button
          type="button"
          className="btn sm ghost"
          // The card goes: carry on at "Your day" below it.
          onClick={refocusThen('#yd-h', () => A.markReviewed(r.sunday))}
        >
          Done
        </button>
      </div>
    </section>
  );
}

/** Today: one day, or the week as a grid. */
export function Today(): ReactNode {
  return (
    <>
      <RadioGrid
        label="Show the day or the week"
        items={[
          { v: 'day' as const, l: 'Day' },
          { v: 'week' as const, l: 'Week' },
        ]}
        value={ui.todayView}
        onPick={(v) => setUi({ todayView: v })}
        className="seg viewseg"
      />
      <SyncBar />
      {ui.todayView === 'week' ? <Week /> : <DayView />}
    </>
  );
}

function DayView(): ReactNode {
  const d = ui.date,
    rec = readDay(d),
    items = timeline(d),
    // Done items fold away so what is left stands out; markers and moved blocks stay in place.
    open = items.filter((x) => !('done' in x) || !x.done),
    done = items.filter((x) => 'done' in x && x.done),
    showDone = isOpen('td-done', false),
    nts = d === today() ? notes() : [];
  const heroRef = useRef<HTMLDivElement>(null),
    showRef = useRef<HTMLButtonElement>(null),
    lastDone = useRef(done.length),
    [past, setPast] = useState(false);
  // Ticking moves the row into the folded list, taking the focused button with it: keep the focus nearby.
  useEffect(() => {
    if (done.length > lastDone.current && (document.activeElement === document.body || !document.activeElement))
      showRef.current?.focus();
    lastDone.current = done.length;
  });
  useEffect(() => {
    const el = heroRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const ob = new IntersectionObserver(([e]) => setPast(!!e && !e.isIntersecting && e.boundingClientRect.top < 0));
    ob.observe(el);
    return () => ob.disconnect();
  }, []);
  return (
    <>
      <DayStrip />
      <TodayBar d={d} show={past} />
      <div ref={heroRef}>
        <Hero key={d} d={d} rec={rec} />
      </div>
      {d === today() ? <WeekReview /> : null}
      <section className="card" aria-labelledby="yd-h">
        <div className="head">
          <h2 id="yd-h" tabIndex={-1}>
            Your day
          </h2>
        </div>
        {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
        <ul className="rows timeline" role="list">
          {open.length ? (
            open.map((x) => <Row key={keyOf(x)} x={x} d={d} rec={rec} />)
          ) : (
            <li className="empty">{rec.off ? 'Nothing planned on a day off.' : 'Nothing planned for today.'}</li>
          )}
        </ul>
        {done.length ? (
          <>
            <RowLink btnRef={showRef} expanded={showDone} onClick={() => toggleOpen('td-done', showDone)}>
              {showDone ? 'Hide done' : `Show done (${done.length})`}
            </RowLink>
            {showDone ? (
              // biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none
              <ul className="rows timeline" role="list" aria-label="Done">
                {done.map((x) => (
                  <Row key={keyOf(x)} x={x} d={d} rec={rec} />
                ))}
              </ul>
            ) : null}
          </>
        ) : null}
        {rec.off ? null : (
          <>
            <button type="button" className="addrow" onClick={() => openSheet({ k: 'addItem' })}>
              <Plus />
              Add something to today
            </button>
            <RowLink
              onClick={() => {
                setUi({ editingWeekday: dow(d) });
                go('more', 'schedule');
              }}
            >
              Change every {dayFull(dow(d))}
            </RowLink>
          </>
        )}
        <DayChips rec={rec} />
      </section>
      {nts.length ? (
        <Acc k="td-notes" title="Notes for today" sum={nts.length === 1 ? '1 note' : `${nts.length} notes`}>
          {nts}
        </Acc>
      ) : null}
    </>
  );
}
