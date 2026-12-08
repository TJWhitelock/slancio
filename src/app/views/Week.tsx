// The week at a glance: a grid of the seven days by area (plan, training, food, move, study), and the week's targets
// against what is done so far. Tapping a day opens it.
import type { ReactNode } from 'react';
import { addD, dayName, dow, fmtD, hm, today, wkStart } from '../../shared/model/dates.ts';
import { setUi, ui } from '../lib/ui.ts';
import { tracking } from '../lib/plan.ts';
import { weekDays, weekTargets } from '../lib/week.ts';
import { PARTS } from '../components/Rings.tsx';
import { Bar, RadioGrid } from '../components/ui.tsx';
import * as A from '../lib/actions.ts';
import { weekPlan } from '../lib/changes/plan.ts';
import { ChevronLeft, ChevronRight } from '../components/icons.tsx';
import { DAY, refocusThen, useRefocus } from '../components/TopBar.tsx';

/** Shown for nothing planned (read as "none" by screen readers). */
const NONE = (
  <>
    <span aria-hidden="true">–</span>
    <span className="sr">none</span>
  </>
);

const cls = (done: number, total: number): string =>
  !total ? 'none' : done >= total ? 'full' : done > 0 ? 'part' : 'zero';

export function Week(): ReactNode {
  const d = ui.date,
    ws = wkStart(d),
    t = today(),
    { parts, days } = weekDays(d),
    targets = weekTargets(d),
    study = tracking().study,
    thisWeek = ws === wkStart(t),
    plan = weekPlan(ws, t);
  useRefocus();
  // Changing week or day redraws the page: put the focus back on the same arrow, the heading, or the day opened.
  const goDay = (x: string) => refocusThen(DAY, () => setUi({ date: x, todayView: 'day', gymStep: 0 })),
    ask = thisWeek ? 'This week is' : `The week of ${fmtD(ws)} will be`;
  return (
    <>
      <div className="weeknav">
        <button
          type="button"
          className="wkarrow"
          aria-label="Previous week"
          onClick={refocusThen('.weeknav [aria-label="Previous week"]', () => setUi({ date: addD(ws, -7) }))}
        >
          <ChevronLeft />
        </button>
        <h1 className="num" tabIndex={-1}>
          {thisWeek ? 'This week' : `Week of ${fmtD(ws)}`}
        </h1>
        <button
          type="button"
          className="wkarrow"
          aria-label="Next week"
          onClick={refocusThen('.weeknav [aria-label="Next week"]', () => setUi({ date: addD(ws, 7) }))}
        >
          <ChevronRight />
        </button>
      </div>
      {thisWeek ? null : (
        <button
          type="button"
          className="btn sm ghost self-start"
          onClick={refocusThen('.weeknav h1', () => setUi({ date: t }))}
        >
          Back to this week
        </button>
      )}
      {addD(ws, 6) >= t ? (
        <section className="card" aria-label="Plan the week">
          <span className="ql" aria-hidden="true">
            {ask}
          </span>
          <RadioGrid
            label={ask}
            items={[
              { v: 'normal' as const, l: 'Normal' },
              { v: 'busy' as const, l: 'Busy' },
              { v: 'away' as const, l: 'Away' },
            ]}
            value={plan}
            onPick={(v) => A.planWeek(ws, v)}
          />
          <small>
            {plan === 'busy'
              ? 'A workout fewer and half the study target, so a full week still counts.'
              : plan === 'away'
                ? 'Every day from today is a day off: nothing is required and your streak is paused.'
                : 'Busy: a workout fewer and half the study. Away: days off from today.'}
          </small>
        </section>
      ) : null}
      <section className="card weekgrid-card">
        <div className="weekgrid-wrap">
          <table className="weekgrid">
            <caption className="sr">The week by day: what was done out of what was planned</caption>
            <thead>
              <tr>
                <td />
                {days.map((x) => (
                  <th key={x.d} scope="col" className={x.d === t ? 'today' : undefined}>
                    <button type="button" onClick={goDay(x.d)} aria-current={x.d === t ? 'date' : undefined}>
                      <span>{dayName(dow(x.d))}</span> <b className="num">{Number(x.d.slice(8))}</b>
                      <span className="sr"> {fmtD(x.d).split(' ').slice(2).join(' ')}</span>
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {parts.map((p) => (
                <tr key={p}>
                  <th scope="row">{PARTS.find((x) => x.k === p)?.l}</th>
                  {days.map((x) => {
                    const c = x.parts[p];
                    if (x.off)
                      return (
                        <td key={x.d} className="off">
                          Off
                        </td>
                      );
                    if (!c?.total || x.before)
                      return (
                        <td key={x.d} className="none">
                          {NONE}
                        </td>
                      );
                    return (
                      <td key={x.d} className={`${cls(c.done, c.total)}${x.future ? ' future' : ''}`}>
                        <span className="num" aria-hidden="true">
                          {c.done}/{c.total}
                        </span>
                        <span className="sr">
                          {c.done} of {c.total}
                          {x.future ? ', to come' : ''}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
              {study ? (
                <tr>
                  <th scope="row">Study</th>
                  {days.map((x) => (
                    <td key={x.d} className={x.off && !x.study ? 'off' : x.study ? 'full study' : 'none'}>
                      {x.study ? (
                        <>
                          <span className="num" aria-hidden="true">
                            {hm(x.study).replace(' min', 'm').replace(' h', 'h')}
                          </span>
                          <span className="sr">{hm(x.study)}</span>
                        </>
                      ) : x.off ? (
                        'Off'
                      ) : (
                        NONE
                      )}
                    </td>
                  ))}
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        <small>Done out of planned for each day. Tap a day to open it.</small>
      </section>
      <section className="card" aria-labelledby="wt-h">
        <h2 id="wt-h">{thisWeek ? 'Targets so far' : 'Targets'}</h2>
        {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
        <ul className="targets" role="list">
          {targets.map((x) => (
            <li key={x.k}>
              <span className="lbl">
                <span>{x.label}</span>
                {x.k === 'plan' && !x.of ? (
                  <small>Nothing to count yet</small>
                ) : (
                  <b className="num">
                    {x.unit === 'min' ? hm(x.done) : x.done} <small>of {x.unit === 'min' ? hm(x.of) : x.of}</small>
                  </b>
                )}
              </span>
              {x.of ? <Bar v={x.done} t={x.of} /> : null}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
