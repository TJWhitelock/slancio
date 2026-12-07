import type { ReactNode } from 'react';
import { dayFull, dow, fmtD, hrs, num, pad, today } from '../../shared/model/dates.ts';
import { CLASS_ID, SLOTN, SLOTS } from '../../shared/model/defaults.ts';
import {
  classLabel,
  blocksFor,
  blockMinutes,
  dayCounts,
  foodTotals,
  mealFor,
  nowItem,
  phase,
  studyGap,
  suggestion,
  timeOf,
  weekNo,
  isReminder,
  PROTEIN_OK,
  totalsIn,
  tracking,
  weekStats,
} from '../lib/plan.ts';
import { cfg, readDay } from '../lib/docs.ts';
import { go, isOpen, openSheet, setUi, toggleOpen, ui } from '../lib/ui.ts';
import { reminders, type StarterItem } from '../lib/reminders.ts';
import * as A from '../lib/actions.ts';
import { Acc, Bar, InfoRow, MoreIcon, SaveOnLeave, TickBox, TickRow } from '../components/ui.tsx';
import { SyncBar } from '../components/SyncBar.tsx';
import { DayStrip } from '../components/TopBar.tsx';
import { DayRing } from '../components/Rings.tsx';
import type { Block, Day } from '../../shared/model/types.ts';

function WeekChips(): ReactNode {
  const st = weekStats(ui.date),
    tr = tracking();
  const chip = (l: string, v: number, shown: string, t: number, u = '') =>
    t > 0 ? (
      <span className="wc" key={l}>
        <small>{l}</small>
        <b className="num">
          {shown}
          <i>
            {' '}
            of {t}
            {u}
          </i>
        </b>
        <Bar v={v} t={t} />
      </span>
    ) : null;
  return (
    <div className="wcs">
      {tr.study ? chip('Study', st.study / 60, hrs(st.study), st.studyTarget, ' h') : null}
      {tr.train ? chip('Lifts', st.lifts, String(st.lifts), st.liftTarget) : null}
      {tr.train && cfg().settings.pilates > 0
        ? chip(classLabel(), st.classes, String(st.classes), st.classTarget)
        : null}
      {tr.food !== 'off' && cfg().settings.protein > 0
        ? chip('Protein days', st.prot, String(st.prot), 7 - st.off)
        : null}
      {tr.habits ? chip('Brisk', st.brisk, String(st.brisk), st.briskTarget, ' min') : null}
    </div>
  );
}

function StudyWarn(): ReactNode {
  const g = studyGap(ui.date);
  if (!g) return null;
  return (
    <div className="note warn">
      <p>
        <b>{hrs(g.owed)} h of study has no slot yet this week.</b>{' '}
        {g.free.length ? `Free slots: ${g.free.join(', ')}.` : ''}
      </p>
      <div className="btns">
        <button type="button" className="btn sm" onClick={() => openSheet({ k: 'addStudy' })}>
          Add a study block
        </button>
      </div>
    </div>
  );
}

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

/** The top of Today: what to do now, and how much of the day is done. */
function NowCard({ d, rec }: { d: string; rec: Day }): ReactNode {
  const c = dayCounts(d),
    isToday = d === today(),
    w = weekNo(d),
    ph = phase(w);
  const n = new Date(),
    hhmm = `${pad(n.getHours())}:${pad(n.getMinutes())}`;
  const it = isToday && !rec.off ? nowItem(d, hhmm) : null;
  const allDone = c.total > 0 && c.done === c.total;
  const sh = cfg().settings.show,
    // The lighter-week note is about training, so it goes with training.
    light = ph.light && tracking().train;
  let action: ReactNode = null;
  if (it) {
    if (it.blockKind === 'gym')
      action = (
        <button type="button" className="btn" onClick={() => go('gym')}>
          Go to the gym plan
        </button>
      );
    // Only for what is happening now: a coming item shows as "Next" without the button.
    else if (it.current)
      action = (
        <button type="button" className="btn" onClick={() => (it.kind === 'base' ? A.tick(it.id) : A.tickExtra(it.id))}>
          Mark as done
        </button>
      );
  }
  return (
    <section className="card now" aria-labelledby="now-h">
      <div className="nowtop">
        <div className="lbl">
          {rec.off ? (
            <>
              <span className="eyebrow">Day off</span>
              <h2 id="now-h">{rec.off}</h2>
              <small>Nothing is required and your streak is paused.</small>
            </>
          ) : it ? (
            <>
              <span className="eyebrow">
                {it.current ? 'Now' : 'Next'} ·{' '}
                <span className="num">
                  {it.s}
                  {it.e ? `–${it.e}` : ''}
                </span>
              </span>
              <h2 id="now-h">{it.label}</h2>
            </>
          ) : (
            <>
              <span className="eyebrow">{isToday ? 'Today' : fmtD(d)}</span>
              <h2 id="now-h">
                {allDone
                  ? 'Everything is done'
                  : isToday
                    ? 'Nothing else is timed today'
                    : `${c.done} of ${c.total} done`}
              </h2>
            </>
          )}
          <small className="num">
            {c.done} of {c.total} done{isToday ? ' today' : ''}
          </small>
        </div>
        <DayRing c={c} when={isToday ? 'today' : `on ${fmtD(d)}`} />
      </div>
      {action}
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
      aria-label={`Edit ${b.label}`}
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
              Training today
            </button>
            <button type="button" className="btn ghost sm" onClick={() => A.train('none')}>
              Not today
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

export function Today(): ReactNode {
  const d = ui.date,
    rec = readDay(d),
    b = blocksFor(d),
    c = dayCounts(d),
    s = cfg().settings,
    sh = s.show;
  const rows: ReactNode[] = [];
  if (!rec.off) {
    const items = [
      ...b.base.map((x) => ({ x, base: true as const })),
      ...b.extra.map((x) => ({ x, base: false as const })),
    ].sort((p, q) => (p.x.s || 'zz').localeCompare(q.x.s || 'zz'));
    for (const o of items) {
      if (!o.base) {
        const x = o.x;
        rows.push(
          <TickRow
            key={`x${x.id}`}
            on={!!x.done}
            onTap={() => A.tickExtra(x.id)}
            onMenu={() => openSheet({ k: 'extra', id: x.id })}
            time={
              timeOf(x) +
              (x.kind === 'study' && x.mins ? ` · ${hrs(x.mins)} h` : '') +
              (x.kind === 'optional' ? ' · nice to do' : '')
            }
            label={x.label}
            sub={x.from ? `Moved from ${fmtD(x.from)}` : 'Just today'}
          />,
        );
        continue;
      }
      const x = o.x,
        time = timeOf(x);
      const skip = b.skip[x.id];
      if (skip) {
        rows.push(
          <li className="row moved" key={x.id}>
            <TickBox on={false} variant="dotted" />
            <span className="lbl">
              <span className="time">{time}</span>
              <span className="what">{x.label}</span>
              <small>{skip.to ? `Moved to ${fmtD(skip.to)}` : 'Skipped today'}</small>
            </span>
            <button
              type="button"
              className="mini"
              onClick={() => A.unskip(x.id)}
              aria-label={`Undo skipping ${x.label}`}
            >
              Undo
            </button>
          </li>,
        );
        continue;
      }
      if (x.kind === 'gym') {
        rows.push(<GymRow key={x.id} b={x} d={d} rec={rec} />);
        continue;
      }
      if (isReminder(x.kind)) {
        rows.push(
          <InfoRow
            key={x.id}
            kind={x.kind}
            time={time}
            label={x.label}
            sub={x.kind === 'free' && !/free/i.test(x.label) ? 'Free time' : undefined}
            onMenu={() => openSheet({ k: 'block', id: x.id })}
          />,
        );
        continue;
      }
      const on = !!rec.t?.[x.id],
        // A ticked study block shows the time actually logged (it can be corrected from its menu).
        m = on && x.kind === 'study' ? (rec.t?.[x.id]?.m ?? blockMinutes(x)) : blockMinutes(x);
      rows.push(
        <TickRow
          key={x.id}
          on={on}
          onTap={() => A.tick(x.id)}
          onMenu={() => openSheet({ k: 'block', id: x.id })}
          label={x.label}
          time={
            time + (x.kind === 'study' && m ? ` · ${hrs(m)} h` : '') + (x.kind === 'optional' ? ' · nice to do' : '')
          }
        />,
      );
    }
  }
  const ft = foodTotals(d),
    tr = s.track,
    mfpIn = totalsIn(rec.mfp);
  const weigh = sh.weigh !== false && s.weighDays.includes(dow(d));
  const HB = cfg().habits.filter((x) => sh[x.k] !== false);
  const hasHabits = tr.habits && (HB.length > 0 || sh.brisk !== false || weigh);
  const protein = s.protein > 0 ? <Bar v={ft.p} t={s.protein} ok={ft.p >= s.protein * PROTEIN_OK} /> : null;
  const nts = d === today() ? notes() : [];

  return (
    <>
      <DayStrip />
      <SwipeHint />
      <SyncBar />
      <NowCard d={d} rec={rec} />
      {rec.off ? null : (
        <Acc k="td-sched" title="Schedule" sum={`${c.sched.done} of ${c.sched.total}`} def>
          <ul className="rows">{rows.length ? rows : <li className="empty">Nothing planned for today.</li>}</ul>
          <StudyWarn />
          <button type="button" className="addrow" onClick={() => openSheet({ k: 'addItem' })}>
            + Add something to today
          </button>
          {tr.study && d <= today() ? (
            <button type="button" className="link self-start" onClick={() => openSheet({ k: 'logStudy' })}>
              Log study time
            </button>
          ) : null}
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
        </Acc>
      )}
      {tr.food === 'off' ? null : tr.food === 'mfp' ? (
        <Acc
          k="td-meals"
          title="Food"
          sum={
            mfpIn
              ? `Totals entered · ${Math.round(ft.p)}${s.protein > 0 ? ` of ${s.protein}` : ''} g protein`
              : 'Totals not entered'
          }
          def
        >
          {mfpIn ? protein : null}
          <ul className="rows">
            <li className={`row${mfpIn ? ' done' : ''}`}>
              <button type="button" className="rowbtn" aria-haspopup="dialog" onClick={() => openSheet({ k: 'mfp' })}>
                <TickBox on={mfpIn} />
                <span className="lbl">
                  <span className="what">MyFitnessPal totals</span>
                  <small>
                    {mfpIn
                      ? `Entered: ${ft.kcal ? `${Math.round(ft.kcal)} kcal, ` : ''}${Math.round(ft.p)} g protein. Tap to change.`
                      : 'Not entered yet. Tap to copy in the day’s totals.'}
                  </small>
                </span>
              </button>
            </li>
          </ul>
        </Acc>
      ) : (
        <Acc
          k="td-meals"
          title="Meals"
          sum={`${c.meals.done} of ${c.meals.total} · ${Math.round(ft.p)}${s.protein > 0 ? ` of ${s.protein}` : ''} g protein`}
          def
        >
          {protein}
          {ft.mfp ? <small>Protein is from your MyFitnessPal totals.</small> : null}
          <ul className="rows">
            {SLOTS.map((sl) => {
              const m = mealFor(d, sl);
              return (
                <TickRow
                  key={sl}
                  on={!!m.done}
                  onTap={() => A.toggleMeal(sl)}
                  onMenu={() => openSheet({ k: 'meal', slot: sl })}
                  menuLabel={`Change ${SLOTN[sl]}`}
                  time={
                    SLOTN[sl] +
                    (m.out ? '' : m.nomac ? ' · no macros entered' : ` · ${m.p} g protein`) +
                    (m.done ? '' : ' · suggested')
                  }
                  label={m.n}
                />
              );
            })}
          </ul>
          <button type="button" className="link self-start" onClick={() => go('food')}>
            Log what you actually ate
          </button>
        </Acc>
      )}
      {rec.off || !hasHabits ? null : (
        <Acc k="td-hab" title="Daily habits" sum={`${c.habits.done} of ${c.habits.total}`} def>
          <ul className="rows">
            {HB.map((x) => (
              <TickRow key={x.k} on={!!rec.hab?.[x.k]} onTap={() => A.toggleHabit(x.k)} label={x.label} sub={x.sub} />
            ))}
            {sh.brisk === false ? null : (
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
            )}
            {weigh ? (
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
            ) : null}
          </ul>
        </Acc>
      )}
      {nts.length ? (
        <Acc k="td-notes" title="Notes for today" sum={nts.length === 1 ? '1 note' : `${nts.length} notes`}>
          {nts}
        </Acc>
      ) : null}
      <Acc k="td-week" title="This week" def>
        <WeekChips />
      </Acc>
    </>
  );
}
