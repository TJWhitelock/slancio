// Study: the exam countdown, this week's and this month's hours against the target, today's study with a quick way
// to log time, a warning when the week's hours have no slot yet, and hours by week.
import { useEffect, type ReactNode } from 'react';
import { addD, fmtD, hrs, today } from '../../shared/model/dates.ts';
import { studyGap, weekStats } from '../lib/plan.ts';
import { monthStudy } from '../lib/study.ts';
import { examCountdown, timeline } from '../lib/today.ts';
import { studyByWeek, weeksIn } from '../lib/stats.ts';
import { cfg, readDay } from '../lib/docs.ts';
import { openSheet, setUi, ui } from '../lib/ui.ts';
import { Bar, Empty } from '../components/ui.tsx';
import { BarChart } from '../components/Charts.tsx';
import { keyOf, Row } from './Today.tsx';

export function Study(): ReactNode {
  const t = today(),
    s = cfg().settings,
    ex = examCountdown(),
    wk = weekStats(t),
    mo = monthStudy(t),
    gap = studyGap(t),
    rec = readDay(t),
    mine = timeline(t).filter(
      (x) => (x.k === 'block' && x.b.kind === 'study' && !x.skip) || (x.k === 'extra' && x.x.kind === 'study'),
    ),
    sb = studyByWeek(weeksIn(addD(t, -55), t));
  // Study is always about today, so its rows, menus and the log sheet act on today, wherever Today was left.
  const onToday = (): void => {
    if (ui.date !== t) setUi({ date: t });
  };
  useEffect(onToday);
  return (
    <>
      {ex ? (
        <section className="card hero top" aria-labelledby="exam-h">
          <span className="eyebrow">
            {ex.name || 'Your exam'} · {fmtD(ex.date)}
          </span>
          <h2 id="exam-h" className="num">
            {ex.days === 0 ? 'Exam day. Good luck.' : `${ex.days} ${ex.days === 1 ? 'day' : 'days'} to go`}
          </h2>
          {s.studyMin > 0 ? (
            <small className="num">
              {hrs(mo.done)} of {hrs(mo.target)} h studied this month
            </small>
          ) : null}
        </section>
      ) : null}
      <section className={ex ? 'card' : 'card top'} aria-labelledby="sw-h">
        <h2 id="sw-h">This week</h2>
        {s.studyMin > 0 ? (
          <>
            <p className="m0 num">
              <b>{hrs(wk.study)}</b> of {wk.studyTarget} h
            </p>
            <Bar v={wk.study / 60} t={wk.studyTarget} />
            <dl className="changes">
              <div>
                <dt>This month</dt>
                <dd className="num">
                  {hrs(mo.done)} <small>of {hrs(mo.target)} h</small>
                </dd>
              </div>
            </dl>
            {mo.behind >= 6 ? (
              <p className="m0">
                <b className="num">{hrs(mo.behind)} h behind</b> for the month so far.
              </p>
            ) : mo.done > 0 ? (
              <p className="m0">On track for the month so far.</p>
            ) : null}
          </>
        ) : (
          <p className="m0">No weekly target yet. Set one in Settings, then Targets and dates.</p>
        )}
      </section>
      {gap ? (
        <div className="note warn">
          <p>
            <b>{hrs(gap.owed)} h of study has no slot yet this week.</b>{' '}
            {gap.free.length ? `Free slots: ${gap.free.join(', ')}.` : ''}
          </p>
          <div className="btns">
            <button
              type="button"
              className="btn sm"
              onClick={() => {
                onToday();
                openSheet({ k: 'addStudy' });
              }}
            >
              Add a study block
            </button>
          </div>
        </div>
      ) : null}
      <section className="card" aria-labelledby="st-h">
        <h2 id="st-h">Today</h2>
        {rec.off ? (
          <p className="m0">Day off: {rec.off}.</p>
        ) : mine.length ? (
          // biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none
          <ul className="rows timeline" role="list">
            {mine.map((x) => (
              <Row key={keyOf(x)} x={x} d={t} rec={rec} />
            ))}
          </ul>
        ) : (
          <p className="m0">No study planned today.</p>
        )}
        <button
          type="button"
          className="btn ghost"
          onClick={() => {
            onToday();
            openSheet({ k: 'logStudy' });
          }}
        >
          Log study time
        </button>
        <small>To fix the time of a study block you ticked, open its ⋯ menu.</small>
      </section>
      <section className="card" aria-labelledby="sh-h">
        <h2 id="sh-h">Hours by week</h2>
        {sb.some((x) => x.v > 0) ? (
          <>
            <BarChart label="Study hours by week" items={sb} unit=" h" target={s.studyMin} />
            {s.studyMin > 0 ? <small>The dashed line is your {s.studyMin} hour target.</small> : null}
          </>
        ) : (
          <Empty>No study logged in the last 8 weeks yet.</Empty>
        )}
      </section>
    </>
  );
}
