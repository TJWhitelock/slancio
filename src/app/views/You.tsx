// You (#you): the fifth tab since the owner's navigation (11 Dec, option C); it was a layer behind the initial button
// (Phase L1). Strava-style since 12 Dec: a profile header (the initial, the name, "@handle · N workouts", then
// followers, following and the run of good weeks, the counts opening Friends), then Progress | Activity | Logbook as
// underlined tabs with icons. Progress: the last 12 weeks a square a day, this week in each area that is on, the
// 12-week trends, and the rows to Week review, Trends, Body and Goals. Activity: what was done, newest first, by week.
// Logbook: good weeks, the Advent calendar in its season, stamps. Settings is the top bar's gear.
import type { KeyboardEvent, ReactNode } from 'react';
import { fmtD, today, wkStart } from '../../shared/model/dates.ts';
import { GOOD_WEEK, pctText, trackingOn, weekScore, weekStats } from '../lib/dated.ts';
import { allDays, body, readDay } from '../lib/docs.ts';
import { hasAnyData } from '../lib/progress.ts';
import { account, shownAccount } from '../lib/sync.ts';
import { displayName } from '../lib/areas.ts';
import { Face } from '../components/Face.tsx';
import { go, openDay, openSheet, openWeekPage, setUi, setYouView, ui, type YouView } from '../lib/ui.ts';
import { DAY, refocusThen } from '../components/TopBar.tsx';
import { activityWeeks, type ActivityItem, workoutCount } from '../lib/activity.ts';
import { myPic, social } from '../lib/social.ts';
import { fig } from '../lib/studyview.ts';
import { heat, type TrendRow, trendRows } from '../lib/youview.ts';
import { RowBtn, RowLink } from '../components/ui.tsx';
import { Activity, BarChart, Book, Camera } from '../components/icons.tsx';
import { NumberTiles, type NumTile } from '../components/Charts.tsx';
import { SyncLine } from '../components/SyncBar.tsx';
import { KeptCard } from '../components/KeptCard.tsx';
import { goalsValue } from './settings/goals.tsx';
import { goodWeeksNow, LogbookView, useBank, weeksText } from './Logbook.tsx';

/** The profile row's line: the good weeks (and the run, from 2), or before the first, this week's score against a good
 *  week (75%, the owner, 14 Dec). Nothing here ever shows as broken. */
function goodWeeksLine(): string {
  const gw = goodWeeksNow();
  if (gw.total) return `${weeksText(gw.total)}${gw.inRow ? ` · ${gw.inRow} in a row` : ''}`;
  const w = gw.thisWeek;
  return w.pct !== null && !w.paused
    ? `${pctText(w.pct)} this week · a good week is ${pctText(GOOD_WEEK)}`
    : 'Your first good week is on its way';
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** The header's second line: followers, following (each opens Friends) and the run of good weeks. Only once a handle
 *  is chosen; before, the good weeks line as it was. */
function Counts(): ReactNode {
  const gw = goodWeeksNow(),
    c = social.counts,
    weeks = (gw.inRow ?? 0) >= 2 ? `${gw.inRow} good weeks in a row` : gw.total ? weeksText(gw.total) : '';
  const count = (n: number, one: string, many: string): ReactNode => (
    <button type="button" className="ycount" data-opener={`you-${many}`} onClick={() => go('more', 'friends')}>
      <b className="num">{n}</b> {n === 1 ? one : many}
    </button>
  );
  return (
    <div className="ycounts">
      {count(c.followers, 'follower', 'followers')}
      {count(c.following, 'following', 'following')}
      {weeks ? <span className="ycount">{weeks}</span> : null}
    </div>
  );
}

function Profile(): ReactNode {
  const name = displayName(),
    gw = goodWeeksNow(),
    me = social.loaded && !social.paused ? social.me : null,
    n = plural(workoutCount(), 'workout', 'workouts');
  // Banks the good weeks shown, so the total never drops (as the Logbook does).
  useBank(gw);
  return (
    <section className="youprof yme" aria-label="Your account">
      <div className="youhead">
        {me ? (
          // Your photo is where you change it (the owner, 13 Dec): a tap opens Choose a photo (and Remove).
          <button
            type="button"
            className="youpic"
            aria-label="Change profile picture"
            aria-haspopup="dialog"
            data-opener="you-pic"
            onClick={() => openSheet({ k: 'socialPic' })}
          >
            <Face name={name} fallback={account} {...(me.pic ? { handle: me.handle, pic: me.pic } : {})} />
            <span className="camb" aria-hidden="true">
              <Camera />
            </span>
          </button>
        ) : (
          // Before Friends has loaded: your picture as last seen on this phone (the owner, 13 Dec).
          <Face name={name} fallback={account} src={myPic()} />
        )}
        <span className="lbl">
          {/* Phase L2: the name given at the start, in place of the account's email. */}
          <b className="clip">{name || shownAccount()}</b>
          <span className="yhandle">{me ? `@${me.handle} · ${n}` : n}</span>
          {me ? null : <span className="gw num">{goodWeeksLine()}</span>}
          <SyncLine />
        </span>
      </div>
      {me ? <Counts /> : null}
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
        aria-label={`Days done over the last 12 weeks: ${none ? 'nothing to count yet' : `${h.on} of ${h.of} ${h.of === 1 ? 'day' : 'days'} mostly done`}`}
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
    sc = weekScore(t),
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
        value={fresh ? 'Nothing to count yet' : sc ? `${pctText(sc.pct)} so far` : `Week of ${fmtD(wkStart(t))}`}
        chevron
        opener="page-week"
        // This week, whatever day Today is on (L1 r1b #3).
        onClick={() => openWeekPage('week')}
      />
      <RowBtn
        title="Trends"
        meta="Weight, body and your weeks"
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

const VIEWS: { v: YouView; l: string; icon: ReactNode }[] = [
  { v: 'progress', l: 'Progress', icon: <BarChart /> },
  { v: 'activity', l: 'Activity', icon: <Activity /> },
  { v: 'logbook', l: 'Logbook', icon: <Book /> },
];
const tabId = (v: YouView): string => `you-t-${v}`;

/** Progress | Activity | Logbook: real tabs (the arrow keys, Home and End move between them and choose, as tabs do),
 *  each with its icon above its name and a line under the one that is open. */
function YouTabs(): ReactNode {
  const at = VIEWS.findIndex((x) => x.v === ui.you);
  const choose = (v: YouView): void => {
    // Chosen while stuck under the bar (scrolled down): the new view opens at its start, just under the tabs, not
    // part-way down. The tab is focused without scrolling, so the page doesn't nudge.
    const bar = document.querySelector<HTMLElement>('.youtabs'),
      stuck =
        !!bar &&
        window.scrollY > 0 &&
        bar.getBoundingClientRect().top <= Number.parseFloat(getComputedStyle(bar).top) + 0.5;
    setYouView(v);
    document.getElementById(tabId(v))?.focus({ preventScroll: true });
    if (stuck && bar)
      requestAnimationFrame(() => {
        const panel = document.getElementById('you-panel');
        // Measured, not assumed: the tabs grow with large text.
        if (panel) window.scrollBy(0, panel.getBoundingClientRect().top - bar.getBoundingClientRect().bottom);
      });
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
    <div className="youtabs" role="tablist" aria-label="You" onKeyDown={onKey}>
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
            {x.icon}
            {x.l}
          </button>
        );
      })}
    </div>
  );
}

/** Opens the day of an activity: Exercise's day page for a workout or cardio, Today on that day for study. */
function openItem(x: ActivityItem): void {
  if (x.kind === 'study')
    // Today on that day, with the focus on the day in the strip (as Week review opens a day).
    refocusThen(DAY, () => {
      setUi({ date: x.d, gymStep: 0 });
      go('today');
    })();
  else openDay('gym', x.d);
}

/** How many more weeks each "Show earlier" adds. */
const MORE_WEEKS = 8;
/** 8 more weeks. When they are the last, the link goes: the focus moves to the oldest week's heading, not the page. */
function showEarlier(): void {
  setUi({ youMore: (ui.youMore ?? 0) + 1 });
  requestAnimationFrame(() => {
    if (document.activeElement && document.activeElement !== document.body) return;
    const hs = document.querySelectorAll<HTMLElement>('.yact h2');
    hs[hs.length - 1]?.focus();
  });
}
/** Activity: what was done, newest first, by week; 8 weeks, then 8 more on each "Show earlier" (kept for the visit). */
function ActivityView(): ReactNode {
  const weeks = MORE_WEEKS * (1 + (ui.youMore ?? 0)),
    a = activityWeeks(today(), weeks);
  if (!a.weeks.length) return <p className="yempty">Your workouts, study and cardio will show here as you do them.</p>;
  return (
    <>
      {a.weeks.map((w) => (
        <section key={w.week} className="yact" aria-labelledby={`ya-${w.week}`}>
          <h2 className="over" id={`ya-${w.week}`} tabIndex={-1}>
            {w.label}
          </h2>
          <div className="list group">
            {w.items.map((x) => (
              <RowBtn
                key={`${x.d}-${x.key}`}
                lead={<span className={`adot k-${x.kind}`} />}
                title={x.title}
                meta={x.sub}
                value={x.when}
                label={`${x.title}, ${x.when}, ${x.sub}`.replaceAll(' · ', ', ')}
                chevron
                opener={`ya-${x.d}-${x.key}`}
                onClick={() => openItem(x)}
              />
            ))}
          </div>
        </section>
      ))}
      {a.more ? (
        <RowLink expanded={false} onClick={showEarlier}>
          Show earlier
        </RowLink>
      ) : null}
    </>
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
        ) : ui.you === 'activity' ? (
          <ActivityView />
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
