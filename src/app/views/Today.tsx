// Today: the whole day on one screen. A header with the day ring, what is next and the button for it, then one timeline
// with schedule blocks, meals and habits at their times. Done items fold away. Waking up, work and going to bed are
// markers. A slim bar with the ring stays at the top once the header has scrolled away.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { dayFull, dow, fmtD, hrs, num, pad, today } from '../../shared/model/dates.ts';
import { CLASS_ID, SLOTN } from '../../shared/model/defaults.ts';
import {
  blockMinutes,
  classLabel,
  dayCounts,
  foodTotals,
  mealFor,
  nowItem,
  phase,
  PROTEIN_OK,
  suggestion,
  timeOf,
  tracking,
  weekNo,
} from '../lib/plan.ts';
import { timeline, type Item } from '../lib/today.ts';
import { greeting } from '../lib/home.ts';
import { cfg, readDay } from '../lib/docs.ts';
import { go, isOpen, openSheet, setUi, toggleOpen, ui } from '../lib/ui.ts';
import { reminders, type StarterItem } from '../lib/reminders.ts';
import * as A from '../lib/actions.ts';
import { Acc, Bar, InfoRow, MoreIcon, SaveOnLeave, TickBox, TickRow } from '../components/ui.tsx';
import { SyncBar } from '../components/SyncBar.tsx';
import { DayStrip } from '../components/TopBar.tsx';
import { DayRing, MiniRing, RingKey } from '../components/Rings.tsx';
import type { Block, Day } from '../../shared/model/types.ts';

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
  return reminders(today(), isOpen('td-start', true)).map((r) => {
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

/** The top of Today: the day ring and its key, what is next with the button for it, and the day's chips. */
function Hero({ d, rec }: { d: string; rec: Day }): ReactNode {
  const c = dayCounts(d),
    isToday = d === today(),
    ph = phase(weekNo(d)),
    tr = tracking(),
    light = ph.light && tr.train,
    sh = cfg().settings.show,
    s = cfg().settings;
  const n = new Date(),
    hhmm = `${pad(n.getHours())}:${pad(n.getMinutes())}`,
    it = isToday && !rec.off ? nowItem(d, hhmm) : null,
    allDone = c.total > 0 && c.done === c.total;
  const ft = foodTotals(d);
  let action: ReactNode = null;
  if (it?.blockKind === 'gym' && !rec.gym) {
    const sg = suggestion(d);
    action = (
      <button type="button" className="btn" onClick={() => A.train(sg.choice)}>
        {sg.choice === CLASS_ID ? `Log ${classLabel()} class` : 'Start workout'}
      </button>
    );
  } else if (it?.blockKind === 'gym')
    action = (
      <button type="button" className="btn" onClick={() => go('gym')}>
        {rec.gym?.choice === CLASS_ID
          ? 'Open Train'
          : Object.values(rec.gym?.sets ?? {}).some((x) => x.some((y) => (y.r ?? 0) > 0))
            ? 'Carry on with the workout'
            : 'Open the workout'}
      </button>
    );
  // Only for what is happening now: a coming item shows as "Next" without the button.
  else if (it?.current)
    action = (
      <button type="button" className="btn" onClick={() => (it.kind === 'base' ? A.tick(it.id) : A.tickExtra(it.id))}>
        Mark as done
      </button>
    );
  return (
    <section className="card hero todayhero" aria-labelledby="day-h">
      <span className="eyebrow">{isToday ? `Today · ${fmtD(d)}` : dayFull(dow(d))}</span>
      <h1 id="day-h">{isToday ? greeting(n.getHours()) : fmtD(d)}</h1>
      <div className="ringrow">
        <DayRing c={c} big when={isToday ? 'today' : `on ${fmtD(d)}`} />
        <RingKey c={c} />
      </div>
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
      ) : (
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
      {isToday && (ph.tip || light) ? (
        <p className="tip">
          <b>{light ? 'Lighter week. ' : `${ph.name}. `}</b>
          {light
            ? 'Same sessions with one fewer set of everything. Keep the weights and stop well short of failure.'
            : ph.tip}
        </p>
      ) : null}
      <div className="chips">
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
    </section>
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

function SwipeHint(): ReactNode {
  let touch = false;
  try {
    touch = matchMedia('(pointer: coarse)').matches;
  } catch {
    /* ignore */
  }
  if (!touch || !isOpen('td-hint', true)) return null;
  return (
    <p className="hint row1">
      <span>Swipe left or right anywhere to change day.</span>
      <button type="button" className="link" onClick={() => toggleOpen('td-hint', true)}>
        Got it
      </button>
    </p>
  );
}

function GymRow({ b, d, rec }: { b: Block; d: string; rec: Day }): ReactNode {
  const g = rec.gym,
    time = timeOf(b),
    W = cfg().workouts,
    lifts = Math.round(cfg().settings.lifts);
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
      nm = sg.choice === CLASS_ID ? `${classLabel()} class` : (W[sg.choice]?.name ?? '');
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
              {sg.choice === CLASS_ID ? `Log ${classLabel()} class` : 'Start workout'}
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
  const nm = g.choice === CLASS_ID ? `${classLabel()} class` : (W[g.choice]?.name ?? 'Workout');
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
        <TickBox on={!!rec.w} />
        <label className="lbl" htmlFor={`w-${d}`}>
          <span className="what">Morning weigh-in</span>
          <small>Before eating. Only the weekly average counts.</small>
        </label>
        <span className="numin">
          <SaveOnLeave
            hideLabel
            type="number"
            id={`w-${d}`}
            key={`w${d}`}
            value={rec.w}
            onCommit={(v) => A.setWeight(num(v))}
            label="Morning weight in kg"
            placeholder="kg"
            step="0.1"
          />
        </span>
      </li>
    );
  const h = cfg().habits.find((x) => x.k === k);
  if (!h) return null;
  return <TickRow on={!!rec.hab?.[k]} onTap={() => A.toggleHabit(k)} label={h.label} sub={h.sub} />;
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
        time={time + (b.kind === 'study' && m ? ` · ${hrs(m)} h` : '') + (b.kind === 'optional' ? ' · nice to do' : '')}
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
          (e.kind === 'study' && e.mins ? ` · ${hrs(e.mins)} h` : '') +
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
                ? `Entered: ${ft.kcal ? `${Math.round(ft.kcal)} kcal, ` : ''}${Math.round(ft.p)} g protein. Tap to change.`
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

export function Today(): ReactNode {
  const d = ui.date,
    rec = readDay(d),
    c = dayCounts(d),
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
      <SwipeHint />
      <SyncBar />
      <TodayBar d={d} show={past} />
      <div ref={heroRef}>
        <Hero d={d} rec={rec} />
      </div>
      <section className="card" aria-labelledby="yd-h">
        <div className="head">
          <h2 id="yd-h">Your day</h2>
          <small className="num">
            {c.done} of {c.total} done
          </small>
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
            <button
              type="button"
              ref={showRef}
              className="link self-start"
              aria-expanded={showDone}
              onClick={() => toggleOpen('td-done', showDone)}
            >
              {showDone ? 'Hide done' : `Show done (${done.length})`}
            </button>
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
              + Add something to today
            </button>
            <button
              type="button"
              className="link self-start"
              onClick={() => {
                setUi({ editingWeekday: dow(d) });
                go('more', 'schedule');
              }}
            >
              Change every {dayFull(dow(d))}
            </button>
          </>
        )}
      </section>
      {nts.length ? (
        <Acc k="td-notes" title="Notes for today" sum={nts.length === 1 ? '1 note' : `${nts.length} notes`}>
          {nts}
        </Acc>
      ) : null}
    </>
  );
}
