// Study: the timer as the one hero, then the week, the month and the exam (or the whole plan) as number tiles, today's
// study with a way to log time, hours by subject and hours by week. Study tracks time, not content.
import { useEffect, type ReactNode } from 'react';
import { addD, fmtD, fmtS, hm, today } from '../../shared/model/dates.ts';
import { freedStudy, studyGap, weekStats } from '../lib/plan.ts';
import { banked, bySubject, monthStudy } from '../lib/study.ts';
import { examCountdown, timeline } from '../lib/today.ts';
import { studyByWeek, weeksIn } from '../lib/stats.ts';
import { cfg, readDay } from '../lib/docs.ts';
import { go, openSheet, setUi, ui } from '../lib/ui.ts';
import { Bar } from '../components/ui.tsx';
import { BarChart, GHOST_WEEKS, Ghost, NumberTiles, type NumTile } from '../components/Charts.tsx';
import { keyOf, Row } from './today/Timeline.tsx';
import { shortHm } from './today/Hero.tsx';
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
    subMax = Math.max(1, ...subs.map((x) => x.m)),
    target = s.studyMin > 0;
  // Study is always about today, so its rows, menus and the log sheet act on today, wherever Today was left.
  const onToday = (): void => {
    if (ui.date !== t) setUi({ date: t });
  };
  useEffect(onToday);
  const logTime = (): void => {
    onToday();
    openSheet({ k: 'logStudy' });
  };
  // A figure in hours, or "55 min" under an hour, so it never reads as hours.
  const fig = (m: number): string => (Math.round(m) < 60 ? `${Math.round(m)} min` : shortHm(m)),
    of = (m: number): string => (target ? `/ ${shortHm(m)}` : '');
  const tiles: NumTile[] = [
    {
      k: 'week',
      l: 'This week',
      v: fig(wk.study),
      of: of(wk.studyTarget * 60),
      area: 'study',
      ...(target ? { f: wk.study / Math.max(1, wk.studyTarget * 60), ok: wk.study >= wk.studyTarget * 60 } : {}),
    },
    {
      k: 'month',
      l: 'This month',
      v: fig(mo.done),
      of: of(mo.target),
      area: 'study',
      ...(target && mo.target ? { f: mo.done / mo.target, ok: mo.done >= mo.target } : {}),
    },
    ex
      ? {
          k: 'exam',
          l: ex.name || 'Your exam',
          v: ex.days === 0 ? 'Today' : String(ex.days),
          // The date too, as the countdown alone doesn't say when it is.
          of: ex.days === 0 ? 'Good luck' : `${ex.days === 1 ? 'day' : 'days'} · ${fmtS(ex.date)}`,
          area: 'study',
        }
      : {
          k: 'plan',
          l: 'Whole plan',
          v: fig(bk.done),
          of: of(bk.total),
          area: 'study',
          ...(target && bk.total ? { f: bk.done / bk.total } : {}),
        },
  ];
  // The one helper line: hours banked towards the exam. No "behind": the week and month have their bars.
  const line =
    target && ex
      ? `${shortHm(bk.done)} banked of ${shortHm(bk.total)} ${bk.to === s.exam ? 'by the exam' : `by ${fmtD(bk.to)}`}`
      : '';
  return (
    <>
      <StudyTimer />
      <section className="tsec tight" aria-label="Hours">
        <NumberTiles tiles={tiles} label="Study hours" stack />
        {line ? <small className="foot num banked">{line}</small> : null}
        {target && ex && freed > 0 ? (
          <small className="foot num">{shortHm(freed)} more study this week, with one gym session fewer.</small>
        ) : null}
        {target ? null : (
          <button type="button" className="btn text sm self-start" onClick={() => go('more', 'targets')}>
            Set a weekly target
          </button>
        )}
      </section>
      {gap ? (
        <div className="callout studygap">
          <p className="num">
            <b>{shortHm(gap.owed)} unplanned</b>
            {gap.free.length ? ` · Free: ${gap.free.join(', ')}` : ''}
          </p>
          <div className="btns">
            <button
              type="button"
              className="btn sm tonal"
              onClick={() => {
                onToday();
                openSheet({ k: 'addStudy' });
              }}
            >
              Plan it
            </button>
          </div>
        </div>
      ) : null}
      <section className="tsec" aria-labelledby="st-h">
        <div className="secth">
          <h2 id="st-h">Today</h2>
          <button type="button" className="textbtn" onClick={logTime}>
            Log time
          </button>
        </div>
        {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
        <ul className="rows group timeline" role="list">
          {rec.off ? (
            <li className="row plain">
              <span className="lbl">Day off: {rec.off}</span>
            </li>
          ) : mine.length ? (
            mine.map((x) => <Row key={keyOf(x)} x={x} d={t} rec={rec} />)
          ) : (
            <li className="row plain">
              <span className="lbl">No study planned today</span>
            </li>
          )}
        </ul>
      </section>
      {subs.some((x) => x.sub) ? (
        <section className="tsec" aria-labelledby="sj-h">
          <div className="secth">
            <h2 id="sj-h">By subject</h2>
            <span className="cnt">Last 4 weeks</span>
          </div>
          <div className="surf">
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
          </div>
        </section>
      ) : null}
      <section className="tsec" aria-labelledby="sh-h">
        <div className="secth">
          <h2 id="sh-h">Hours by week</h2>
          {target ? <span className="cnt num">Target {s.studyMin} h</span> : null}
        </div>
        <div className="surf">
          {sb.some((x) => x.v > 0) ? (
            <BarChart label="Study hours by week" items={sb} unit=" h" target={s.studyMin} fmt={(v) => hm(v * 60)} />
          ) : (
            <Ghost
              line="Your study hours build up here, week by week."
              action={
                <button type="button" className="btn sm tonal" onClick={logTime}>
                  Log study time
                </button>
              }
            >
              <BarChart label="Example" items={GHOST_WEEKS} unit=" h" target={target ? s.studyMin : 5} />
            </Ghost>
          )}
        </div>
      </section>
    </>
  );
}
