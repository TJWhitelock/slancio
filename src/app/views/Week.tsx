// The week at a glance, on Progress: a grid of the seven days by area (plan, training, food, move, study), each day
// drawn as a fill of what is done (review L6), and the week's targets against what is done so far. Tapping a day
// opens it on Today.
import { addD, dayName, dow, fmtD, hm, today, wkStart } from '../../shared/model/dates.ts';
import { go, setUi, ui } from '../lib/ui.ts';
import { tracking } from '../lib/plan.ts';
import { cfg } from '../lib/docs.ts';
import { weekChoices, weekDays, weekTargets } from '../lib/week.ts';
import { PARTS } from '../components/Rings.tsx';
import type { CSSProperties, ReactNode } from 'react';
import { Bar, ChoiceRows, RowBtn } from '../components/ui.tsx';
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
/** A cell's fill: how much of it is done, as a share of its height. */
const Fill = ({ f }: { f: number }): ReactNode => (
  <span className="cell" aria-hidden="true">
    <i className="fill" style={{ '--p': `${Math.round(Math.min(1, f) * 100)}%` } as CSSProperties} />
  </span>
);

export function Week(): ReactNode {
  const d = ui.date,
    ws = wkStart(d),
    t = today(),
    { parts, days } = weekDays(d),
    targets = weekTargets(d),
    study = tracking().study,
    thisWeek = ws === wkStart(t),
    plan = weekPlan(ws, t),
    dayShare = (cfg().settings.studyMin * 60) / 7;
  useRefocus();
  // Changing week or day redraws the page: put the focus back on the same arrow, the heading, or the day opened.
  const goDay = (x: string) =>
      refocusThen(DAY, () => {
        setUi({ date: x, gymStep: 0 });
        go('today');
      }),
    // The heading names the week (Progress's hero above already says "This week"), so the question needn't.
    ask = 'Plan the week as';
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
        <h2 className="num" tabIndex={-1}>
          {`Week of ${fmtD(ws)}`}
        </h2>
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
          className="btn sm tonal self-start"
          onClick={refocusThen('.weeknav h2', () => setUi({ date: t }))}
        >
          Back to this week
        </button>
      )}
      {addD(ws, 6) >= t ? (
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
        </section>
      ) : null}
      <section className="tsec weekgrid-card" aria-label="Each day">
        <div className="surf weekgrid-wrap">
          <table className="weekgrid">
            <caption className="sr">The week by day: what was done out of what was planned</caption>
            <thead>
              <tr>
                <td />
                {days.map((x) => (
                  <th key={x.d} scope="col" className={x.d === t ? 'today' : undefined}>
                    <button type="button" onClick={goDay(x.d)} aria-current={x.d === t ? 'date' : undefined}>
                      <span className="full">{dayName(dow(x.d))}</span>
                      <span className="short" aria-hidden="true">
                        {dayName(dow(x.d)).slice(0, 1)}
                      </span>{' '}
                      <b className="num">{Number(x.d.slice(8))}</b>
                      <span className="sr"> {fmtD(x.d).split(' ').slice(2).join(' ')}</span>
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {parts.map((p) => (
                <tr key={p} className={`s-${p}`}>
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
                        <Fill f={c.done / c.total} />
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
                <tr className="s-study">
                  <th scope="row">Study</th>
                  {days.map((x) => (
                    <td key={x.d} className={x.off && !x.study ? 'off' : x.study ? 'full study' : 'none'}>
                      {x.study ? (
                        <>
                          {/* Filled against a day's share of the weekly target (all of it without a target). */}
                          <Fill f={dayShare ? x.study / dayShare : 1} />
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
      </section>
      <section className="tsec" aria-labelledby="wt-h">
        <div className="secth">
          <h2 id="wt-h">{thisWeek ? 'Targets so far' : 'Targets'}</h2>
        </div>
        {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
        <ul className="targets surf" role="list">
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
