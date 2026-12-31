// The week at a glance, Week review on You (Phase L1; it was on Progress): a grid of the seven days (a row each) by
// area (plan, training, food, move, study), each day drawn as a fill of what is done (review L6), and the week's
// targets against what is done so far. Tapping a day opens it on Today. Planning the week as Normal, Busy or Away moved
// to Plan week (PlanWeek), opened from Today.
import { numbersHidden } from '../lib/hidenumbers.ts';
import { ActivityCard } from '../components/ActivityCard.tsx';
import { addD, dayName, dow, fmtD, today, wkStart } from '../../shared/model/dates.ts';
import { fig } from '../lib/studyview.ts';
import { go, setUi, ui } from '../lib/ui.ts';
import { firstWeekTargets, GOOD_WEEK, pctText, trackingOn, weekScore, weekStudy } from '../lib/dated.ts';
import { nextWeekTip, weekDays } from '../lib/week.ts';
import { PARTS } from '../components/Rings.tsx';
import type { CSSProperties, ReactNode } from 'react';
import { Bar } from '../components/ui.tsx';
import { ChevronLeft, ChevronRight } from '../components/icons.tsx';
import { DAY, refocusThen, useRefocus } from '../components/TopBar.tsx';
import { NavBar } from '../components/NavBar.tsx';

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

/** The arrows and the week's name, over Week review and Plan week: changing week keeps the focus on the same arrow.
 *  The week is theirs (ui.week): the day on Today stays where it was (L1 r1a #1). */
export function WeekNav({ ws }: { ws: string }): ReactNode {
  return (
    <div className="weeknav">
      <button
        type="button"
        className="wkarrow"
        aria-label="Previous week"
        onClick={refocusThen('.weeknav [aria-label="Previous week"]', () => setUi({ week: addD(ws, -7) }))}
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
        onClick={refocusThen('.weeknav [aria-label="Next week"]', () => setUi({ week: addD(ws, 7) }))}
      >
        <ChevronRight />
      </button>
    </div>
  );
}

/** The Week review page (#you/week), opened from You. */
export function WeekReviewPage(): ReactNode {
  return (
    <>
      <NavBar title="Week review" />
      <Week />
    </>
  );
}

export function Week(): ReactNode {
  const ws = wkStart(ui.week),
    d = ws,
    t = today(),
    { parts, days } = weekDays(d),
    // The first week from a mid-week start: its share, as the score counts it, so the lines add up to it (M1, 31 Dec).
    targets = firstWeekTargets(d),
    // The week's score (the owner, 14 Dec): one percentage, a good week at 75%.
    score = weekScore(d, t),
    // The week as it was (Phase I): study tracked then, and that week's target.
    { on: study, dayShare } = weekStudy(d),
    thisWeek = ws === wkStart(t),
    // Next week's advice, for the area that fell short (combined review, 14 Dec).
    // Only once the week is nearly done: from Sunday, or a week gone by (review r1 #9).
    tip = score && (!thisWeek || dow(t) === 0) ? nextWeekTip(d) : null,
    // The areas across the top: the parts tracked, then study.
    cols = [
      ...parts.map((p) => ({ k: p, l: PARTS.find((x) => x.k === p)?.l ?? '' })),
      ...(study ? [{ k: 'study', l: 'Study' }] : []),
    ];
  useRefocus();
  // Changing week or day redraws the page: put the focus back on the same arrow, the heading, or the day opened.
  const goDay = (x: string) =>
    refocusThen(DAY, () => {
      setUi({ date: x, gymStep: 0 });
      go('today');
    });
  return (
    <>
      <WeekNav ws={ws} />
      {thisWeek ? null : (
        <button
          type="button"
          className="btn sm tonal self-start"
          onClick={refocusThen('.weeknav h2', () => setUi({ week: wkStart(t) }))}
        >
          Back to this week
        </button>
      )}
      {/* Activity minutes on Exercise; here when Exercise is off (16 Dec). */}
      {trackingOn(d).train ? null : <ActivityCard d={thisWeek ? t : addD(ws, 6)} />}
      <section className="tsec weekgrid-card" aria-label="Each day">
        <div className="surf weekgrid-wrap">
          {/* A day to a row, so each day's button is the width of its column and at least 44px each way (small
              fixes, 11 Dec): seven columns across a phone were 37px wide at 390px and 27px at 320px. */}
          <table className="weekgrid">
            <caption className="sr">The week by day: what was done out of what was planned</caption>
            <thead>
              <tr>
                <td />
                {cols.map((c) => (
                  <th key={c.k} scope="col">
                    <span className="full">{c.l}</span>
                    <span className="short" aria-hidden="true">
                      {c.l.slice(0, 1)}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {days.map((x) => (
                <tr key={x.d}>
                  <th scope="row" className={x.d === t ? 'today' : undefined}>
                    <button type="button" onClick={goDay(x.d)} aria-current={x.d === t ? 'date' : undefined}>
                      <span>{dayName(dow(x.d))}</span> <b className="num">{Number(x.d.slice(8))}</b>
                      <span className="sr"> {fmtD(x.d).split(' ').slice(2).join(' ')}</span>
                    </button>
                  </th>
                  {parts.map((p) => {
                    const c = x.parts[p];
                    if (x.off)
                      return (
                        <td key={p} className={`s-${p} off`}>
                          Off
                        </td>
                      );
                    if (!c?.total || x.before)
                      return (
                        <td key={p} className={`s-${p} none`}>
                          {NONE}
                        </td>
                      );
                    return (
                      <td key={p} className={`s-${p} ${cls(c.done, c.total)}${x.future ? ' future' : ''}`}>
                        <Fill f={c.done / c.total} />
                        <span className="sr">
                          {c.done} of {c.total}
                          {x.future ? ', to come' : ''}
                        </span>
                      </td>
                    );
                  })}
                  {study ? (
                    <td className={`s-study ${x.off && !x.study ? 'off' : x.study ? 'full study' : 'none'}`}>
                      {x.study ? (
                        <>
                          {/* Filled against a day's share of the weekly target (all of it without a target). */}
                          <Fill f={dayShare ? x.study / dayShare : 1} />
                          <span className="sr">{fig(x.study)}</span>
                        </>
                      ) : x.off ? (
                        'Off'
                      ) : (
                        NONE
                      )}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
          {/* What the letters stand for (combined review, 14 Dec), when the columns are too narrow for the words. */}
          <p className="wlegend" aria-hidden="true">
            {cols.map((c) => `${c.l.slice(0, 1)} ${c.l}`).join(' · ')}
          </p>
        </div>
      </section>
      {/* A week with no weekly target has nothing to score (follow-ups, 14 Dec): just the days. */}
      {score || targets.some((x) => x.of > 0) ? (
        <section className="tsec" aria-labelledby="wt-h">
          <div className="secth">
            <h2 id="wt-h">{thisWeek ? 'Targets so far' : 'Targets'}</h2>
          </div>
          {numbersHidden() ? null : score ? (
            <p className="wscore">
              <b className="num">{pctText(score.pct)}</b> of your plan
              {score.good ? ' · Good week' : thisWeek ? ` so far · a good week is ${pctText(GOOD_WEEK)}` : ''}
            </p>
          ) : (
            <p className="wscore">Nothing to count yet</p>
          )}
          {tip ? (
            <p className="m0">
              <b>Next week: </b>
              {tip}
            </p>
          ) : null}
          {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
          <ul className="targets surf" role="list">
            {targets.map((x) => (
              <li key={x.k}>
                <span className="lbl">
                  <span>{x.label}</span>
                  <b className="num">
                    {x.unit === 'min' ? fig(x.done) : x.done} <small>of {x.unit === 'min' ? fig(x.of) : x.of}</small>
                  </b>
                </span>
                {x.of ? <Bar v={x.done} t={x.of} /> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
