// You (#you): the fifth tab since the owner's navigation (11 Dec, option C); it was a layer behind the initial button
// (Phase L1). A profile row (the initial, the name, the good weeks), then Progress | Logbook. Progress: the last 12
// weeks a square a day, this week in each area that is on, the 12-week trends, and the rows to Week review, Trends,
// Body and Goals. Logbook: good weeks, the Advent calendar in its season, stamps. Settings is the top bar's gear.
// Following, followers and workout counts wait for Social.
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import { fmtD, today, wkStart } from '../../shared/model/dates.ts';
import { trackingOn, weekOnPlan, weekStats } from '../lib/dated.ts';
import { allDays, body, readDay } from '../lib/docs.ts';
import { hasAnyData } from '../lib/progress.ts';
import { account, shownAccount } from '../lib/sync.ts';
import { displayName, initialOf } from '../lib/areas.ts';
import { go, openWeekPage, setYouView, ui, type YouView } from '../lib/ui.ts';
import { fig } from '../lib/studyview.ts';
import { heat, type TrendRow, trendRows } from '../lib/youview.ts';
import { RowBtn } from '../components/ui.tsx';
import { NumberTiles, type NumTile } from '../components/Charts.tsx';
import { SyncLine } from '../components/SyncBar.tsx';
import { KeptCard } from '../components/KeptCard.tsx';
import { goalsValue } from './more/goals.tsx';
import { goodWeeksNow, LogbookView, useBank, weeksText } from './Logbook.tsx';

/** The profile row's line: the good weeks (and the run, from 2), or before the first, the days to it this week (the
 *  line Today's top had, Phase L1). Nothing here ever shows as broken. */
function goodWeeksLine(): string {
  const gw = goodWeeksNow();
  if (gw.total) return `${weeksText(gw.total)}${gw.inRow ? ` · ${gw.inRow} in a row` : ''}`;
  const w = gw.thisWeek;
  return w.need && !w.paused
    ? `${Math.min(w.on + w.off, w.need)} of ${w.need} days to a good week`
    : 'Your first good week is on its way';
}

function Profile(): ReactNode {
  const name = displayName(),
    gw = goodWeeksNow();
  // Banks the good weeks shown, so the total never drops (as the Logbook does).
  useBank(gw);
  return (
    <section className="youprof" aria-label="Your account">
      <span className="av" aria-hidden="true">
        {initialOf(name, account) || '·'}
      </span>
      <span className="lbl">
        {/* Phase L2: the name given at the start, in place of the account's email. */}
        <b className="clip">{name || shownAccount()}</b>
        <span className="gw num">{goodWeeksLine()}</span>
        <SyncLine />
      </span>
    </section>
  );
}

/** The last 12 weeks: a square a day, a week to a column, darker the more of its plan was done. Read out as one
 *  figure: the squares carry no more than it says. */
function Heat(): ReactNode {
  const h = heat(today()),
    // Nobody is counted against before they have logged anything (as Week review's row below).
    none = !h.of || !hasAnyData();
  return (
    <section className="card youheat" aria-labelledby="yh-h">
      <div className="secth">
        <h2 id="yh-h" className="over">
          Last 12 weeks
        </h2>
        <small>darker = more done</small>
      </div>
      <div
        className="heat"
        role="img"
        aria-label={`Days done over the last 12 weeks: ${none ? 'nothing to count yet' : `${h.on} of ${h.of} ${h.of === 1 ? 'day' : 'days'} on plan`}`}
      >
        {h.days.map((x) => (
          <span key={x.d} className={`hd ${x.level == null ? 'none' : `l${x.level}`}`} />
        ))}
      </div>
    </section>
  );
}

/** This week in each area that is on: workouts done of planned, study against the week's target, protein days. */
function ThisWeek(): ReactNode {
  const t = today(),
    tr = trackingOn(t),
    st = weekStats(t),
    tiles: NumTile[] = [];
  if (tr.train) tiles.push({ k: 'train', l: 'Workouts', v: `${st.lifts} of ${st.liftTarget}`, of: 'this week' });
  if (tr.study)
    tiles.push({
      k: 'study',
      l: 'Study',
      v: fig(st.study),
      of: st.studyTarget ? `of ${fig(st.studyTarget * 60)}` : 'this week',
    });
  // Out of the week's days (less days off), as Week review counts them (L1 r1a #7).
  if (tr.food !== 'off') tiles.push({ k: 'eat', l: 'Protein', v: `${st.prot} of ${7 - st.off}`, of: 'days on target' });
  return <NumberTiles tiles={tiles} label="This week" stack />;
}

/** A small line with no axes: the figure beside it carries the meaning. */
function Spark({ pts }: { pts: number[] }): ReactNode {
  if (pts.length < 2) return <span className="spark" aria-hidden="true" />;
  const lo = Math.min(...pts),
    hi = Math.max(...pts),
    W = 88,
    H = 28,
    xy = pts.map(
      (v, i) =>
        `${((i / (pts.length - 1)) * (W - 4) + 2).toFixed(1)},${(H - 2 - ((v - lo) / (hi - lo || 1)) * (H - 4)).toFixed(1)}`,
    );
  return (
    <svg className="spark" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <polyline points={xy.join(' ')} />
    </svg>
  );
}
const AREA: Record<TrendRow['area'], string> = { train: 's-train', study: 's-study', eat: 's-eat' };

/** The 12-week trends: a best lift, weekly study, the 7-day average weight, each only where there is data. */
function Trends12(): ReactNode {
  const rows = trendRows(today());
  if (!rows.length) return null;
  return (
    <section className="tsec tight" aria-labelledby="ytr-h">
      <div className="secth">
        <h2 id="ytr-h">Trends · 12 weeks</h2>
      </div>
      {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
      <ul className="rows group trends12" role="list">
        {rows.map((r) => (
          <li key={r.k} className={`row ${AREA[r.area]}`}>
            <span className="lbl">
              <span className="what">{r.title}</span>
              <small>{r.sub}</small>
            </span>
            <span className="val num">{r.value}</span>
            <Spark pts={r.pts} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What the You page linked to that the figures above don't cover: Week review, Trends, Body and Goals. */
function Rows(): ReactNode {
  const t = today(),
    wop = weekOnPlan(t),
    // Nobody is counted against before they have logged anything (L1 r1b #4, as Progress was).
    fresh = !hasAnyData(),
    tr = trackingOn(t),
    // The Body log: with weigh-ins or measurements on, or any kept from before.
    bodyOn =
      tr.weight ||
      tr.body ||
      allDays().some((d) => (readDay(d).w ?? 0) > 0) ||
      body().meas.length > 0 ||
      body().photos.length > 0;
  return (
    <div className="group">
      <RowBtn
        title="Week review"
        value={fresh ? 'Nothing to count yet' : wop.of ? `${wop.on} of ${wop.of} days` : `Week of ${fmtD(wkStart(t))}`}
        chevron
        opener="page-week"
        // This week, whatever day Today is on (L1 r1b #3).
        onClick={() => openWeekPage('week')}
      />
      <RowBtn
        title="Trends"
        meta="Weight, body and days on plan"
        chevron
        opener="page-trends"
        onClick={() => go('more', 'trends')}
      />
      {bodyOn ? (
        <RowBtn
          title="Body"
          meta="Weigh-ins and measurements"
          chevron
          opener="page-body"
          onClick={() => go('more', 'body')}
        />
      ) : null}
      <RowBtn
        title="Goals"
        value={goalsValue() || undefined}
        chevron
        opener="page-goals"
        onClick={() => go('more', 'goals')}
      />
    </div>
  );
}

const VIEWS: { v: YouView; l: string }[] = [
  { v: 'progress', l: 'Progress' },
  { v: 'logbook', l: 'Logbook' },
];
const tabId = (v: YouView): string => `you-t-${v}`;

/** Progress | Logbook: two real tabs (the arrow keys, Home and End move between them and choose, as tabs do). */
function YouTabs(): ReactNode {
  const at = VIEWS.findIndex((x) => x.v === ui.you);
  const choose = (v: YouView): void => {
    setYouView(v);
    document.getElementById(tabId(v))?.focus();
  };
  const onKey = (e: KeyboardEvent): void => {
    const n = VIEWS.length,
      i =
        e.key === 'ArrowRight'
          ? (at + 1) % n
          : e.key === 'ArrowLeft'
            ? (at + n - 1) % n
            : e.key === 'Home'
              ? 0
              : e.key === 'End'
                ? n - 1
                : -1;
    if (i < 0) return;
    e.preventDefault();
    choose(VIEWS[i]?.v ?? 'progress');
  };
  return (
    <div
      className="seg tap thumb youseg"
      role="tablist"
      aria-label="You"
      style={{ '--n': VIEWS.length, '--at': at } as CSSProperties}
      onKeyDown={onKey}
    >
      {VIEWS.map((x) => {
        const on = x.v === ui.you;
        return (
          <button
            type="button"
            key={x.v}
            id={tabId(x.v)}
            role="tab"
            aria-selected={on}
            aria-controls="you-panel"
            tabIndex={on ? 0 : -1}
            className={on ? 'on' : undefined}
            onClick={() => choose(x.v)}
          >
            {x.l}
          </button>
        );
      })}
    </div>
  );
}

export function YouTab(): ReactNode {
  return (
    <>
      <Profile />
      <KeptCard at="you" />
      <YouTabs />
      <div className="youpanel" id="you-panel" role="tabpanel" aria-labelledby={tabId(ui.you)}>
        {ui.you === 'logbook' ? (
          <LogbookView />
        ) : (
          <>
            <Heat />
            <ThisWeek />
            <Trends12 />
            <Rows />
          </>
        )}
      </div>
    </>
  );
}
