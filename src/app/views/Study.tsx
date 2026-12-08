// Study: the study timer, the exam countdown with hours banked, this week's and this month's hours against the
// target, a warning when the week's hours have no slot yet, today's study with a way to log time, hours by subject and
// hours by week.
import { useEffect, type ReactNode } from 'react';
import { addD, fmtD, hm, today } from '../../shared/model/dates.ts';
import { freedStudy, studyGap, weekStats } from '../lib/plan.ts';
import { banked, bySubject, monthStudy } from '../lib/study.ts';
import { examCountdown, timeline } from '../lib/today.ts';
import { studyByWeek, weeksIn } from '../lib/stats.ts';
import { cfg, readDay } from '../lib/docs.ts';
import { openSheet, setUi, ui } from '../lib/ui.ts';
import { Bar, Empty } from '../components/ui.tsx';
import { BarChart } from '../components/Charts.tsx';
import { keyOf, Row } from './Today.tsx';
import { StudyTimer } from '../components/StudyTimer.tsx';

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
    sb = studyByWeek(weeksIn(addD(t, -55), t)),
    bk = banked(t),
    freed = freedStudy(t),
    subs = bySubject(addD(t, -27), t),
    subMax = Math.max(1, ...subs.map((x) => x.m));
  // How the whole plan stands: a little either way (under half an hour) is on plan.
  const pace = bk.ahead >= 30 ? `${hm(bk.ahead)} ahead` : bk.ahead <= -30 ? `${hm(-bk.ahead)} behind` : 'on plan';
  // Study is always about today, so its rows, menus and the log sheet act on today, wherever Today was left.
  const onToday = (): void => {
    if (ui.date !== t) setUi({ date: t });
  };
  useEffect(onToday);
  return (
    <>
      <StudyTimer />
      {ex ? (
        <section className="card hero" aria-labelledby="exam-h">
          <span className="eyebrow">
            {ex.name || 'Your exam'} · {fmtD(ex.date)}
          </span>
          <h2 id="exam-h" className="num">
            {ex.days === 0 ? 'Exam day. Good luck.' : `${ex.days} ${ex.days === 1 ? 'day' : 'days'} to go`}
          </h2>
          {s.studyMin > 0 ? (
            <p className="m0 num banked">
              <b>{hm(bk.done)} banked</b> of {hm(bk.total)} {bk.to === s.exam ? 'by the exam' : `by ${fmtD(bk.to)}`} ·{' '}
              {pace}
            </p>
          ) : null}
          {s.studyMin > 0 && freed > 0 ? (
            <small className="num">This week has {hm(freed)} more study: one gym session fewer before the exam.</small>
          ) : null}
        </section>
      ) : null}
      <section className="card" aria-labelledby="sw-h">
        <h2 id="sw-h">This week</h2>
        {s.studyMin > 0 ? (
          <>
            <p className="m0 num">
              <b>{hm(wk.study)}</b> of {hm(wk.studyTarget * 60)}
            </p>
            <Bar v={wk.study / 60} t={wk.studyTarget} />
            <dl className="changes">
              <div>
                <dt>This month</dt>
                <dd className="num">
                  {hm(mo.done)} <small>of {hm(mo.target)}</small>
                </dd>
              </div>
              {ex ? null : (
                <div>
                  <dt>Whole plan</dt>
                  <dd className="num">
                    {hm(bk.done)}{' '}
                    <small>
                      of {hm(bk.total)} · {pace}
                    </small>
                  </dd>
                </div>
              )}
            </dl>
            {mo.behind >= 6 ? (
              <p className="m0">
                <b className="num">{hm(mo.behind)} behind</b> for the month so far.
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
            <b>{hm(gap.owed)} of study has no slot yet this week.</b>{' '}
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
      {subs.some((x) => x.sub) ? (
        <section className="card" aria-labelledby="sj-h">
          <h2 id="sj-h">By subject, last 4 weeks</h2>
          {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
          <ul className="subjects" role="list">
            {subs.map((x) => (
              <li key={x.sub}>
                <span className="lbl">
                  <span>{x.sub || 'No subject'}</span>
                  <b className="num">{hm(x.m)}</b>
                </span>
                <Bar v={x.m} t={subMax} ok={false} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section className="card" aria-labelledby="sh-h">
        <h2 id="sh-h">Hours by week</h2>
        {sb.some((x) => x.v > 0) ? (
          <>
            <BarChart label="Study hours by week" items={sb} unit=" h" target={s.studyMin} fmt={(v) => hm(v * 60)} />
            {s.studyMin > 0 ? <small>The dashed line is your {s.studyMin} hour target.</small> : null}
          </>
        ) : (
          <Empty>No study logged in the last 8 weeks yet.</Empty>
        )}
      </section>
    </>
  );
}
