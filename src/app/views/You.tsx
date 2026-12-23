// You (#you): the fifth tab since the owner's navigation (11 Dec, option C); it was a layer behind the initial button
// (Phase L1). Strava-style since 12 Dec: a profile header (the initial, the name, "@handle · N workouts", then
// followers, following and the run of good weeks, the counts opening Friends), then Progress | Activity | Logbook as
// underlined tabs with icons. Progress: the last 12 weeks a square a day, this week in each area that is on, the
// 12-week trends, and the rows to Week review, Trends, Body and Goals. Activity: what was done, newest first, by week.
// History: what was done, week by week (the Logbook went on 14 Dec). Settings is the top bar's gear.
import { hasNumber, numbersHidden } from '../lib/hidenumbers.ts';
import type { KeyboardEvent, ReactNode } from 'react';
import { addD, dow, fmtD, today, wkStart } from '../../shared/model/dates.ts';
import { GOOD_WEEK, pctText, trackingOn, weekScore, weekStats, weekTargets } from '../lib/dated.ts';
import { allDays, body, readDay } from '../lib/docs.ts';
import { hasAnyData } from '../lib/progress.ts';
import { account, shownAccount } from '../lib/sync.ts';
import { displayName, fullName } from '../lib/areas.ts';
import { Face } from '../components/Face.tsx';
import { go, openDay, openFriends, openSheet, openWeekPage, setUi, setYouView, ui, type YouView } from '../lib/ui.ts';
import { DAY, refocusThen } from '../components/TopBar.tsx';
import { activityWeeks, type ActivityItem, workoutCount } from '../lib/activity.ts';
import { myPic, social } from '../lib/social.ts';
import { fig, paceFor, paceSentence, planCards } from '../lib/studyview.ts';
import { clockAt } from '../lib/studylog.ts';
import { studyOn } from '../lib/study.ts';
import { cfg } from '../lib/docs.ts';
import { stamps } from '../lib/logbook.ts';
import { appSource } from '../lib/logsource.ts';
import { goalsValue } from './settings/goals.tsx';
import { heat, type TrendRow, trendRows } from '../lib/youview.ts';
import { RadioGrid, RowBtn, RowLink } from '../components/ui.tsx';
import { Activity, BarChart, Camera } from '../components/icons.tsx';
import { NumberTiles, type NumTile } from '../components/Charts.tsx';
import { SyncLine } from '../components/SyncBar.tsx';
import { adventMeta, goodWeeksNow, useBank, weeksText } from './Logbook.tsx';
import { setYouChooser, YOU_VIEWS } from '../lib/subtabs.ts';
import { seasonalOn } from '../lib/rewards.ts';
import { adventDoors } from '../lib/seasons.ts';

/** The profile row's line: the good weeks (their total only: no run to keep up, study audit 17 Dec), or before the first, this week's score against a good
 *  week (75%, the owner, 14 Dec). Nothing here ever shows as broken. None for a week with nothing to score (no weekly
 *  target, follow-ups 14 Dec): it would wait for a first good week for ever. */
function goodWeeksLine(): string {
  if (numbersHidden()) return '';
  const gw = goodWeeksNow();
  if (gw.total) return weeksText(gw.total);
  const w = gw.thisWeek;
  if (!weekTargets(today()).some((x) => x.of > 0)) return '';
  return w.pct !== null && !w.paused
    ? `${pctText(w.pct)} this week · a good week is ${pctText(GOOD_WEEK)}`
    : 'Your first good week is on its way';
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** The header's second line: followers, following (each opens Friends) and the good weeks' total (no run: study
 *  audit, 17 Dec). Only once a handle is chosen; before, the good weeks line as it was. */
function Counts(): ReactNode {
  const gw = goodWeeksNow(),
    c = social.counts,
    weeks = gw.total && !numbersHidden() ? weeksText(gw.total) : '';
  // Each opens Friends on its own tab (owner, 17 Dec).
  const count = (n: number, one: string, many: 'followers' | 'following'): ReactNode => (
    <button type="button" className="ycount" data-opener={`you-${many}`} onClick={() => openFriends(many)}>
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
    n = plural(workoutCount(), 'workout', 'workouts'),
    gwLine = me ? '' : goodWeeksLine();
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
          <b className="clip">{fullName(cfg(), social.me?.name) || shownAccount()}</b>
          <span className="yhandle">{me ? `@${me.handle} · ${n}` : n}</span>
          {me || !gwLine ? null : <span className="gw num">{gwLine}</span>}
          <SyncLine />
        </span>
      </div>
      {me ? <Counts /> : null}
    </section>
  );
}

/** The last 12 weeks: a square a day, a week to a column, stronger the more of its plan was done (its key: Less to More). Read out as one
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
        {/* The key is the squares themselves (15 Dec): "darker = more" was wrong in dark mode, where more is lighter. */}
        <span className="heatkey" aria-hidden="true">
          Less
          <span className="hd l0" />
          <span className="hd l1" />
          <span className="hd l2" />
          <span className="hd l3" />
          More
        </span>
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
  // Only with Track macros (18 Dec).
  if (tr.food === 'mfp') tiles.push({ k: 'eat', l: 'Protein', v: `${st.prot} of ${7 - st.off}`, of: 'days on target' });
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
    // On a Monday or Tuesday the row opens last week (combined review, 14 Dec), so it says last week's score.
    early = dow(t) === 1 || dow(t) === 2,
    sc = early ? weekScore(addD(wkStart(t), -1)) : weekScore(t),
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
        value={
          fresh
            ? 'Nothing to count yet'
            : sc && !numbersHidden()
              ? early
                ? `Last week ${pctText(sc.pct)}`
                : `${pctText(sc.pct)} so far`
              : `Week of ${fmtD(wkStart(t))}`
        }
        chevron
        opener="page-week"
        // This week, whatever day Today is on (L1 r1b #3); on a Monday or Tuesday, last week (combined review, 14 Dec).
        onClick={() => openWeekPage('week', early ? addD(wkStart(t), -7) : t)}
      />
      <RowBtn
        title="Trends"
        meta="Weight, body and your weeks"
        chevron
        opener="page-trends"
        onClick={() => go('more', 'trends')}
      />
      {/* The Advent calendar in its season (it was on the Logbook, which went on 14 Dec). */}
      {seasonalOn() && adventDoors(new Date(), []) !== null ? (
        <RowBtn
          title="Advent calendar"
          lead={
            <span className="emo" aria-hidden="true">
              🎄
            </span>
          }
          meta={adventMeta(new Date())}
          chevron
          opener="page-advent"
          onClick={() => go('more', 'advent')}
        />
      ) : null}
      {bodyOn ? (
        <RowBtn
          title="Body"
          meta="Weigh-ins and measurements"
          chevron
          opener="page-body"
          onClick={() => go('more', 'body')}
        />
      ) : null}
    </div>
  );
}

/** Progress | History (combined review, 14 Dec): the Logbook went; its rare milestones are on Progress. */
/** Goals (combined review, 14 Dec): how long training runs, each exam with its pace, and your own goal. */
function Goals(): ReactNode {
  const t = today(),
    s = cfg().settings,
    rows: { k: string; l: string; v: string }[] = [];
  if (trackingOn(t).train) rows.push({ k: 'train', l: 'Training', v: goalsValue() });
  for (const c of planCards(clockAt(Date.now())))
    for (const e of c.exams) {
      const x = c.paused ? null : c.plan.exams.find((y) => y.id === e.id),
        pace = x ? paceFor(c.plan, x, t) : null;
      rows.push({
        k: `exam-${c.plan.id}-${e.id}`,
        l: e.label,
        v: [e.text, c.paused ? 'Paused' : pace ? paceSentence(pace) : null].filter(Boolean).join(' · '),
      });
    }
  if (s.goal) rows.push({ k: 'own', l: 'Your goal', v: s.goal });
  if (!rows.length) return null;
  return (
    <section className="tsec" aria-labelledby="yg-h">
      <div className="secth">
        <h2 id="yg-h">Goals</h2>
      </div>
      {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
      <ul className="rows group" role="list">
        {rows.map((r) => (
          <li key={r.k} className="row">
            <span className="lbl">
              <span className="what">{r.l}</span>
              <small className="num">{r.v}</small>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Milestones (from the Logbook, which went on 14 Dec): only the rare ones, the latest three. */
function Milestones(): ReactNode {
  const t = today(),
    list = stamps(appSource(t))
      .filter((x) => x.kind === 'milestone' && !(numbersHidden() && hasNumber(x.label)))
      .slice(-3)
      .reverse();
  if (!list.length) return null;
  return (
    <section className="tsec" aria-labelledby="ym-h">
      <div className="secth">
        <h2 id="ym-h">Milestones</h2>
      </div>
      {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
      <ul className="rows group" role="list">
        {list.map((x) => (
          <li key={x.id} className="row">
            <span className="lbl">
              <span className="what">{x.label}</span>
            </span>
            <span className="val num">{fmtD(x.d)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

const VIEW: Record<YouView, { l: string; icon: ReactNode }> = {
  progress: { l: 'Progress', icon: <BarChart /> },
  activity: { l: 'History', icon: <Activity /> },
};
// In the order a swipe goes through them (subtabs.ts).
const VIEWS = YOU_VIEWS.map((v) => ({ v, ...VIEW[v] }));
/** Opens one of You's views: chosen while stuck under the bar (scrolled down), the new view opens at its start, just
 *  under the tabs, not part-way down. `focus`: the tab is focused without scrolling, so the page doesn't nudge. A swipe
 *  (subtabs.ts) opens them this way too. */
function chooseYouView(v: YouView, focus: boolean): void {
  const bar = document.querySelector<HTMLElement>('.youtabs'),
    stuck =
      !!bar &&
      window.scrollY > 0 &&
      bar.getBoundingClientRect().top <= Number.parseFloat(getComputedStyle(bar).top) + 0.5;
  setYouView(v);
  if (focus) document.getElementById(tabId(v))?.focus({ preventScroll: true });
  if (stuck && bar)
    requestAnimationFrame(() => {
      const panel = document.getElementById('you-panel');
      // Measured, not assumed: the tabs grow with large text.
      if (panel) window.scrollBy(0, panel.getBoundingClientRect().top - bar.getBoundingClientRect().bottom);
    });
}
setYouChooser((v) => chooseYouView(v, false));
const tabId = (v: YouView): string => `you-t-${v}`;

/** Progress | Activity | Logbook: real tabs (the arrow keys, Home and End move between them and choose, as tabs do),
 *  each with its icon above its name and a line under the one that is open. */
function YouTabs(): ReactNode {
  const at = VIEWS.findIndex((x) => x.v === ui.you);
  const choose = (v: YouView): void => chooseYouView(v, true);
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
    a = activityWeeks(today(), weeks),
    kind = ui.historyKind ?? 'all';
  if (!a.weeks.length) return <p className="yempty">Your workouts, study and cardio will show here as you do them.</p>;
  return (
    <>
      {/* A filter, and each week's totals (combined review, 14 Dec). */}
      <RadioGrid
        label="Show"
        className="seg tap"
        // Two by two: four in a row don't fit a 320px phone with large text ("Workouts").
        cols={2}
        items={[
          { v: 'all', l: 'All' },
          { v: 'gym', l: 'Workouts' },
          { v: 'study', l: 'Study' },
          { v: 'cardio', l: 'Cardio' },
        ]}
        value={kind}
        onPick={(v) => setUi({ historyKind: v })}
      />
      {a.weeks.map((w) => {
        const items = kind === 'all' ? w.items : w.items.filter((x) => x.kind === kind);
        if (!items.length) return null;
        // The totals follow the filter (review r1 #7).
        const gym = items.filter((x) => x.kind === 'gym').length,
          cardio = items.filter((x) => x.kind === 'cardio').length,
          mins = [...new Set(items.filter((x) => x.kind === 'study').map((x) => x.d))].reduce(
            (n, d) => n + studyOn(d),
            0,
          ),
          totals = [
            gym ? plural(gym, 'workout', 'workouts') : '',
            mins ? `${fig(mins)} study` : '',
            cardio ? plural(cardio, 'cardio session', 'cardio sessions') : '',
          ]
            .filter(Boolean)
            .join(' · ');
        return (
          <section key={w.week} className="yact" aria-labelledby={`ya-${w.week}`}>
            <h2 className="over" id={`ya-${w.week}`} tabIndex={-1}>
              {w.label}
              {totals ? <span className="ytot num"> · {totals}</span> : null}
            </h2>
            <div className="list group">
              {items.map((x) => (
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
        );
      })}
      {kind !== 'all' && !a.weeks.some((w) => w.items.some((x) => x.kind === kind)) ? (
        <p className="yempty">
          {kind === 'gym' ? 'No workouts' : kind === 'study' ? 'No study' : 'No cardio'} in these weeks.
        </p>
      ) : null}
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
      <YouTabs />
      <div className="youpanel" id="you-panel" role="tabpanel" aria-labelledby={tabId(ui.you)}>
        {ui.you === 'activity' ? (
          <ActivityView />
        ) : (
          <>
            <Heat />
            <ThisWeek />
            <Goals />
            <Milestones />
            <Trends12 />
            <Rows />
          </>
        )}
      </div>
    </>
  );
}
