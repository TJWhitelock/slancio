// Study (Phase L5, per the design): the timer as the one hero (its plan as a chip, one Start button and "···"), then
// each study plan's card with its progress in its own unit, its exams and what isn't planned yet, today's study with a
// way to log time, hours by week (all plans or one, over a range) and hours by subject. Study tracks time, not content.
import { useEffect, useState, type ReactNode } from 'react';
import { addD, dayFull, dayName, dow, fmtD, today, wkStart } from '../../shared/model/dates.ts';
import { MAX_PLANS, type StudyPlan } from '../../shared/model/studyplans.ts';
import { bySubject, papers, runs, studyOn } from '../lib/study.ts';
import { EASE_STUDY, taperOffer } from '../lib/taperoffer.ts';
import { allDays, readDay } from '../lib/docs.ts';
import { plansOn, planWeekTargets } from '../lib/studyplans.ts';
import {
  examsToday,
  fig,
  quietUntil,
  hoursByWeek,
  paceFor,
  paceSentence,
  planCards,
  shadeClass,
  studyItems,
  type Pace,
  reviewsFor,
  reviewText,
  type PlanCard,
  type StudyItem,
  targetText,
  nothingToChase,
} from '../lib/studyview.ts';
import { clockAt } from '../lib/studylog.ts';
import { type Range, rangeStart, weeksIn } from '../lib/stats.ts';
import { beforeStart, firstWeekMins, startsLine, studyGoneAtStart, weekStats } from '../lib/dated.ts';
import * as A from '../lib/actions.ts';
import { go, openSheet, openWeekPage, setUi, ui } from '../lib/ui.ts';
import { At, Bar, RadioGrid, RowBtn, TickRow } from '../components/ui.tsx';
import { BarChart } from '../components/Charts.tsx';
import { StudyTimer } from '../components/StudyTimer.tsx';
import { Plus } from '../components/icons.tsx';
import { FinishCard } from '../components/Coach.tsx';

/** The chart's ranges, as Exercise's lifts and Diet's food by week have them (one setting for all, ui.areaRange). */
const RANGES: { v: Range; l: string }[] = [
  { v: '1m', l: 'Month' },
  { v: '3m', l: '3 months' },
  { v: 'all', l: 'All' },
];

/** A study row of today: the plan's name in its shade, and what was studied or is planned. Ticked here, with its "···"
 *  menu (Today's day plan opens this tab for today's study: option A, 16 Dec). */
function StudyRow({ it, plain = false }: { it: StudyItem; plain?: boolean }): ReactNode {
  const x = it.x,
    area = it.plan ? shadeClass(it.plan) : 'study';
  // Before the plan's start (Tom, 30 Dec): to read, with no tick or menu.
  if (plain)
    return (
      <li className="row plan">
        <At at={it.at} />
        <span className={`dot s-${area}`} aria-hidden="true" />
        <span className="lbl">
          <span className="what">{it.label}</span>
          {it.sub ? <small className="num">{it.sub}</small> : null}
        </span>
      </li>
    );
  return x.k === 'block' ? (
    <TickRow
      on={it.done}
      onTap={() => A.tick(x.b.id)}
      onMenu={() => openSheet({ k: 'blockMenu', id: x.b.id })}
      label={it.label}
      at={it.at}
      sub={it.sub || undefined}
      area={area}
    />
  ) : (
    <TickRow
      on={it.done}
      onTap={() => A.tickExtra(x.x.id)}
      onMenu={() => openSheet({ k: 'extra', id: x.x.id })}
      label={it.label}
      at={it.at}
      sub={it.sub || undefined}
      area={area}
    />
  );
}

/** A plan's topics due for review (study round two): "Topic A · Review on Thu", at most 5. */
function Reviews({ plan, t }: { plan: StudyPlan; t: string }): ReactNode {
  const list = reviewsFor(plan, t);
  if (!list.length) return null;
  return (
    // biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none
    <ul className="previews num" role="list" aria-label={`Reviews for ${plan.name}`}>
      {list.map((x) => (
        <li key={x.topic}>
          {x.topic} · {reviewText(x.due, t)}
        </li>
      ))}
    </ul>
  );
}

/** An exam's pace on a plan card (study round two): none while the plan is paused. */
function paceOf(c: PlanCard, examId: string): Pace | null {
  const e = c.plan.exams.find((x) => x.id === examId);
  return c.paused || !e ? null : paceFor(c.plan, e);
}

/** Each plan's card: its target, a bar in its own unit, what isn't planned yet (to Plan week), and its exams. */
function Plans(): ReactNode {
  const t = today(),
    now = clockAt(Date.now()),
    cards = planCards(now),
    // A week all before the plan's start (O7): no progress against the target, nor time to plan.
    noPace = beforeStart(addD(wkStart(t), 6));
  return (
    <section className="tsec" aria-labelledby="pl-h">
      <div className="secth">
        <h2 id="pl-h">Subjects</h2>
      </div>
      {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
      <ul className="plans" role="list">
        {cards.map((c) => (
          <li key={c.plan.id} className={`plancard ${shadeClass(c.plan)}`}>
            <button
              type="button"
              className="phead"
              aria-haspopup="dialog"
              data-opener={`plan-${c.plan.id}`}
              aria-label={`${c.plan.name}, ${c.paused || c.stopped ? c.line.toLowerCase() : targetText(c.plan)}, edit subject`}
              onClick={() => openSheet({ k: 'studyPlan', id: c.plan.id })}
            >
              <span className="pname">
                <i className="pdot" aria-hidden="true" />
                {c.plan.name}
              </span>
              <span className="ptgt num">
                {/* Paused (ranked list 7) or stopped at its exam (final walk N7): no target to show. */}
                {c.paused || c.stopped ? c.line : targetText(c.plan)}
                {c.plan.exams.length ? '' : ' · no exam'}
              </span>
            </button>
            {c.progress && !noPace ? (
              <>
                <Bar v={c.progress.done} t={c.progress.target} ok={false} />
                <div className="pline num">
                  <span>{c.line}</span>
                  {c.notPlanned ? (
                    <span className="np">
                      {c.notPlanned} ·{' '}
                      <button
                        type="button"
                        className="textbtn"
                        aria-label={`Plan it for ${c.plan.name}, ${c.notPlanned}`}
                        onClick={() => openWeekPage('planweek')}
                      >
                        Plan it
                      </button>
                    </span>
                  ) : null}
                </div>
              </>
            ) : null}
            {c.exams.length ? (
              // biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none
              <ul className="examchips" role="list" aria-label={`Exams for ${c.plan.name}`}>
                {c.exams.map((e) => {
                  const pace = paceOf(c, e.id);
                  return (
                    <li key={e.id}>
                      <b>{e.label}</b>
                      <small className="num">{e.text}</small>
                      {pace ? <small className="num">{paceSentence(pace)}</small> : null}
                    </li>
                  );
                })}
              </ul>
            ) : null}
            {/* Study round two (AR 44): each topic's next review, on the plan only (never Today, never a push). */}
            {c.paused ? null : <Reviews plan={c.plan} t={t} />}
            {/* Study round two (AR 42): when it doesn't fit, the facts, then three equal choices. */}
            {c.exams.map((e) => {
              const pace = paceOf(c, e.id);
              return pace && !pace.fits ? (
                <div key={e.id} className="paceopts" role="group" aria-label={`Options for ${e.label}`}>
                  <small className="num">
                    {pace.need} h needed for {e.label}.
                  </small>
                  {/* Equal: stacked at full width, so none looks like the one to pick at any width or text size. */}
                  <div className="btns col">
                    <button
                      type="button"
                      className="btn sm tonal"
                      aria-haspopup="dialog"
                      onClick={() => openSheet({ k: 'studyPlan', id: c.plan.id })}
                    >
                      More hours a week
                    </button>
                    <button
                      type="button"
                      className="btn sm tonal"
                      aria-haspopup="dialog"
                      onClick={() => openSheet({ k: 'studyExam', plan: c.plan.id, id: e.id })}
                    >
                      Change hours needed
                    </button>
                    <button
                      type="button"
                      className="btn sm tonal"
                      aria-haspopup="dialog"
                      onClick={() => openSheet({ k: 'studyExam', plan: c.plan.id, id: e.id, date: true })}
                    >
                      A later sitting
                    </button>
                  </div>
                </div>
              ) : null;
            })}
          </li>
        ))}
        {cards.length < MAX_PLANS ? (
          <li>
            <RowBtn
              title="Add a subject"
              lead={<Plus />}
              haspopup
              opener="addplan"
              meta={cards.length ? undefined : 'A course or subject, with a daily or weekly target'}
              onClick={() => openSheet({ k: 'studyPlan', id: null })}
            />
          </li>
        ) : null}
      </ul>
      <TaperOfferCard />
    </section>
  );
}

/** An exam today (ranked list 2, 17 Dec): its plan's study is off the day (dated.ts examDayBlock), said here, with a
 *  way to add a block by hand. */
function ExamDay({ t }: { t: string }): ReactNode {
  const all = examsToday(t),
    day = all.filter((e) => e.after === 0),
    // An exam today comes first; otherwise the quiet days after one (ranked list 11): said, never prompted.
    exams = day.length ? day : all;
  if (!exams.length) return null;
  return (
    <div className="callout" role="group" aria-labelledby="st-examday">
      <b id="st-examday">{day.length ? 'Exam day' : 'After the exam'}</b>
      <small>{exams.map((e) => e.label).join(' · ')}</small>
      <p>
        {day.length
          ? `No study is proposed for ${exams.length > 1 ? 'them' : 'it'} today.`
          : // Stopped at the exam (final walk N7): no day it starts again.
            exams.every((e) => e.stops)
            ? `No more study is planned for ${exams.length > 1 ? 'them' : 'it'}.`
            : `No study is proposed for ${exams.length > 1 ? 'them' : 'it'} until ${dayFull(dow(quietUntil(t, exams)))}.`}
      </p>
      <div className="btns">
        <button
          type="button"
          className="btn sm tonal"
          aria-haspopup="dialog"
          onClick={() => openSheet({ k: 'addItem', study: true })}
        >
          Add a block anyway
        </button>
      </div>
    </div>
  );
}

/** The exam taper's question (ranked list 1, 17 Dec): asked once for each exam coming up, under the plans, never
 *  applied by itself. A plan that already eases is asked whether to keep it. */
function TaperOfferCard(): ReactNode {
  const o = taperOffer();
  if (!o) return null;
  return (
    <div className="callout" role="group" aria-labelledby="st-taper">
      <b id="st-taper">Ease training before the exam?</b>
      <small className="num">
        {o.label} · {fmtD(o.date)}
      </small>
      <p>
        For the last 2 weeks: one gym session fewer a week and a set fewer of each, same weights. {EASE_STUDY}
        {o.many ? ' This covers all your exams.' : ''}
        {o.on ? ' Easing is on at the moment.' : ''}
      </p>
      <div className="btns">
        <button type="button" className="btn sm" onClick={() => A.answerTaper(o, true)}>
          {o.on ? 'Keep easing' : 'Ease'}
        </button>
        <button type="button" className="btn sm tonal" onClick={() => A.answerTaper(o, false)}>
          {o.on ? 'Train as normal' : 'Keep as it is'}
        </button>
      </div>
    </div>
  );
}

/** Hours by week, over a range (a month, three, all), for all plans or one: each with its target line. */
function HoursByWeek(): ReactNode {
  const t = today(),
    plans = plansOn(t),
    [pick, setPick] = useState(''),
    id = plans.some((p) => p.id === pick) ? pick : '',
    weeks = weeksIn(rangeStart(ui.areaRange, t), t),
    items = hoursByWeek(weeks, id, t),
    target = (id ? (planWeekTargets(t)[id] ?? 0) : weekStats(t).studyTarget * 60) / 60,
    name = plans.find((p) => p.id === id)?.name;
  return (
    <section className="tsec" aria-labelledby="sh-h">
      <div className="secth">
        <h2 id="sh-h">Hours by week</h2>
        {target ? <span className="cnt num">Target {fig(target * 60)}</span> : null}
      </div>
      <div className="surf">
        <RadioGrid
          items={RANGES}
          value={ui.areaRange}
          onPick={(v) => setUi({ areaRange: v })}
          label="Time range"
          className="seg sm"
        />
        {plans.length > 1 ? (
          <RadioGrid
            items={[{ v: '', l: 'All plans' }, ...plans.map((p) => ({ v: p.id, l: p.name }))]}
            value={id}
            onPick={setPick}
            label="Plan"
            wrap
          />
        ) : null}
        {/* The weeks as they are, an empty one a stub on the axis: never made-up bars (combined review, 14 Dec). */}
        <BarChart
          label={name ? `${name}: study hours by week` : 'Study hours by week'}
          items={items}
          unit=" h"
          target={target}
          fmt={(v) => fig(v * 60)}
        />
      </div>
    </section>
  );
}

/** This week by day (combined review, 14 Dec): a bar a day, and how much a day the rest of the week needs. */
function ThisWeek(): ReactNode {
  const t = today(),
    ws = wkStart(t),
    st = weekStats(t),
    target = Math.round(st.studyTarget * 60),
    days = Array.from({ length: 7 }, (_, i) => addD(ws, i)),
    // Days before the plan's start (Tom, 30 Dec) aren't days to study in: a week all before it has no pace line.
    // The start day's study whose time had gone at the start isn't owed (final walk W10): not a day left for it.
    left = days.filter((d) => d >= t && !readDay(d).off && !beforeStart(d)).length - studyGoneAtStart(t),
    // Every subject stopped at its exam (or paused) by today (review R4): the days left owe nothing, so no target or
    // pace line; the week's bars stay.
    noPace = days.every((d) => beforeStart(d)) || nothingToChase(t),
    // The pace in the week the plan begins: its share of the target, as the week's score counts it (firstWeekMins);
    // the header's target too, so it agrees with "Done for the week" (G1).
    aim = firstWeekMins(ws, target),
    need = aim > st.study && left > 0 ? Math.ceil((aim - st.study) / left / 5) * 5 : 0,
    top = Math.max(1, ...days.map((d) => studyOn(d)), target / 7);
  if (target <= 0) return null;
  return (
    <section className="tsec" aria-labelledby="sw-h">
      <div className="secth">
        <h2 id="sw-h">This week</h2>
        {noPace ? null : (
          <span className="cnt num">
            {fig(st.study)} of {fig(aim)}
          </span>
        )}
      </div>
      <div className="surf">
        {noPace ? null : (
          <p className="pwline num">
            {st.study >= aim ? 'Done for the week' : need ? `Need ${fig(need)} a day to get there` : 'No days left'}
          </p>
        )}
        {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
        <ol className="sweek" role="list">
          {days.map((d) => {
            const m = studyOn(d);
            return (
              <li key={d} className={d === t ? 'today' : d > t ? 'future' : ''}>
                <span className="plot" aria-hidden="true">
                  <b style={{ height: `${Math.round((m / top) * 64)}px` }} />
                </span>
                <span className="pd" aria-hidden="true">
                  {dayName(dow(d)).slice(0, 1)}
                </span>
                <span className="sr">
                  {dayFull(dow(d))}: {m ? fig(m) : d > t ? 'still to come' : 'none'}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

/** The last three days with study (combined review, 14 Dec), newest first: the day and how long. */
function Recent(): ReactNode {
  const days = allDays()
    .filter((d) => d <= today() && studyOn(d) > 0)
    .slice(-3)
    .reverse();
  if (!days.length) return null;
  return (
    <section className="tsec" aria-labelledby="sr-h">
      <div className="secth">
        <h2 id="sr-h">Recent</h2>
      </div>
      {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
      <ul className="rows group" role="list">
        {days.map((d) => (
          <li key={d} className="row">
            <span className="lbl">
              <span className="what">{fmtD(d)}</span>
            </span>
            <span className="val num">{fig(studyOn(d))}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Practice papers (study round two, AR 45): a plain list, newest first, once one is logged. No trend, no verdict. */
function Papers(): ReactNode {
  const list = papers();
  if (!list.length) return null;
  return (
    <section className="tsec" aria-labelledby="pp-h">
      <div className="secth">
        <h2 id="pp-h">Practice papers</h2>
      </div>
      {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
      <ul className="rows group" role="list">
        {list.map((x) => (
          <li key={`${x.day}-${x.id}`}>
            <RowBtn
              title={x.n}
              meta={[fmtD(x.day), x.sc].filter(Boolean).join(' · ')}
              chevron
              haspopup
              onClick={() => openSheet({ k: 'paper', day: x.day, id: x.id })}
            />
          </li>
        ))}
        <li>
          <RowBtn
            title="Log a practice paper"
            lead={<Plus />}
            haspopup
            onClick={() => openSheet({ k: 'paper', day: null, id: null })}
          />
        </li>
      </ul>
    </section>
  );
}

export function Study(): ReactNode {
  const t = today(),
    rec = readDay(t),
    mine = studyItems(t),
    subs = bySubject(addD(t, -27), t),
    subMax = Math.max(1, ...subs.map((x) => x.m)),
    // Today before the plan's start (Tom, 30 Dec): no timer to start and no study to tick; a timer already running can
    // still be stopped.
    before = beforeStart(t);
  // Study is always about today, so its rows, menus and the log sheet act on today, wherever Today was left.
  const onToday = (): void => {
    if (ui.date !== t) setUi({ date: t });
  };
  useEffect(onToday);
  return (
    <>
      <FinishCard area="study" where="study" />
      <ExamDay t={t} />
      {before ? <p className="m0 hsub saved">{startsLine()}</p> : null}
      {before && !runs(t).length ? null : <StudyTimer />}
      <Plans />
      <section className="tsec" aria-labelledby="st-h">
        {/* Log time is the top bar's (13 Dec: the one way in, no copy here). */}
        <div className="secth">
          <h2 id="st-h">Today</h2>
        </div>
        {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
        <ul className="rows group timeline" role="list">
          {rec.off ? (
            <li className="row plain">
              <span className="lbl">Day off: {rec.off}</span>
            </li>
          ) : mine.length ? (
            mine.map((x) => <StudyRow key={`${x.x.k}-${x.id}`} it={x} plain={before} />)
          ) : (
            <li className="row plain">
              <span className="lbl">No study planned today</span>
            </li>
          )}
        </ul>
      </section>
      <ThisWeek />
      <Recent />
      <Papers />
      <HoursByWeek />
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
                    <b className="num">{fig(x.m)}</b>
                  </span>
                  <Bar v={x.m} t={subMax} ok={false} />
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}
      {/* Batch I (28 Dec): Study tips, at the end, opened only by choice (nothing on Today, no prompt). */}
      {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
      <ul className="rows group tipsrow" role="list">
        <li>
          <RowBtn
            title="Study tips"
            meta="Revising, breaks, reading and writing"
            chevron
            opener="studytips"
            onClick={() => go('more', 'studytips')}
          />
        </li>
      </ul>
    </>
  );
}
