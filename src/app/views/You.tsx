// You (#you, Phase L1, Option A): the layer behind the initial button at the top of each tab, with Done to close it,
// as Settings was. Who is signed in, this week in each area, the week review, the body (weight and weigh-ins), rewards
// (good weeks and the Logbook, the Advent calendar in its season) and Settings. It took over from the Progress tab:
// its week view is Week review and its charts are Trends, both pages of You; each area's own charts went to its tab.
import type { ReactNode } from 'react';
import { addD, fmtD, today, wkStart } from '../../shared/model/dates.ts';
import { trackingOn, weekOnPlan, weekStats } from '../lib/dated.ts';
import { allDays, readDay } from '../lib/docs.ts';
import { hasAnyData, rolling7 } from '../lib/progress.ts';
import { change } from '../lib/stats.ts';
import { openedDoors, seasonalOn } from '../lib/rewards.ts';
import { adventDoors, seasonOn } from '../lib/seasons.ts';
import { account } from '../lib/sync.ts';
import { displayName, initialOf } from '../lib/areas.ts';
import { closeSettings, go, openSheet, openWeekPage } from '../lib/ui.ts';
import { shortHm } from '../lib/words.ts';
import { RowBtn, Tile } from '../components/ui.tsx';
import { Book } from '../components/icons.tsx';
import { NumberTiles, type NumTile } from '../components/Charts.tsx';
import { SyncLine } from '../components/SyncBar.tsx';
import { goodWeeksNow, useBank, weeksText } from './Logbook.tsx';
import { doorToday } from './Advent.tsx';

/** The days of the body chart: the last four weeks. */
const BODY_DAYS = 28;

/** A figure in minutes under an hour, else in hours, so it never reads as hours. */
const mins = (m: number): string => (Math.round(m) < 60 ? `${Math.round(m)} min` : shortHm(m));

/** This week in each area switched on: workouts, study time and protein days, so far. */
function ThisWeek(): ReactNode {
  const t = today(),
    tr = trackingOn(t),
    st = weekStats(t),
    tiles: NumTile[] = [];
  if (tr.train)
    tiles.push({
      k: 'train',
      l: 'Exercise',
      v: String(st.lifts),
      of: `/ ${st.liftTarget} workouts`,
      area: 'train',
      ...(st.liftTarget ? { f: st.lifts / st.liftTarget, ok: st.lifts >= st.liftTarget } : {}),
    });
  if (tr.study)
    tiles.push({
      k: 'study',
      l: 'Study',
      v: mins(st.study),
      of: st.studyTarget ? `/ ${shortHm(st.studyTarget * 60)}` : '',
      area: 'study',
      ...(st.studyTarget ? { f: st.study / (st.studyTarget * 60), ok: st.study >= st.studyTarget * 60 } : {}),
    });
  // Out of the week's days (less days off), as Week review counts them (L1 r1a #7).
  if (tr.food !== 'off') {
    const of = 7 - st.off;
    tiles.push({
      k: 'eat',
      l: 'Diet',
      v: String(st.prot),
      of: `/ ${of} protein days`,
      area: 'eat',
      ...(of > 0 ? { f: st.prot / of, ok: st.prot >= of } : {}),
    });
  }
  if (!tiles.length) return null;
  return (
    <section className="tsec tight" aria-labelledby="yw-h">
      <div className="secth">
        <h2 id="yw-h">This week</h2>
      </div>
      <NumberTiles tiles={tiles} label="This week" />
    </section>
  );
}

/** A small line of the seven-day average weight: no axes, the figure above carries the meaning. */
function BodyLine({ pts }: { pts: { x: number; y: number }[] }): ReactNode {
  if (pts.length < 2) return null;
  const W = 320,
    H = 48,
    lo = Math.min(...pts.map((p) => p.y)),
    hi = Math.max(...pts.map((p) => p.y)),
    xs = (x: number): string => ((x / (BODY_DAYS - 1)) * (W - 8) + 4).toFixed(1),
    ys = (y: number): string => (H - 4 - ((y - lo) / (hi - lo || 1)) * (H - 8)).toFixed(1);
  return (
    <svg className="bodyline" viewBox={`0 0 ${W} ${H}`} aria-hidden="true" preserveAspectRatio="none">
      <polyline points={pts.map((p) => `${xs(p.x)},${ys(p.y)}`).join(' ')} />
    </svg>
  );
}

/** Weight: the seven-day average now, its change over four weeks with a small line, and a weigh-in. */
function Body(): ReactNode {
  const t = today(),
    from = addD(t, -(BODY_DAYS - 1)),
    r7 = rolling7(from, t),
    any = allDays().some((d) => (readDay(d).w ?? 0) > 0);
  if (!trackingOn(t).weight && !any) return null;
  const now = r7[r7.length - 1]?.y,
    ch = r7.length > 1 ? change(r7[0]?.y, now, ' kg') : null;
  return (
    <section className="tsec" aria-labelledby="yb-h">
      <div className="secth">
        <h2 id="yb-h">Body</h2>
      </div>
      <div className="surf youbody">
        <p className="yb-fig">
          {now != null ? <b className="num">{`${now.toFixed(1)} kg`}</b> : <span>No weigh-ins in 4 weeks</span>}
          {ch ? <small className="num">{`${ch} in 4 weeks`}</small> : null}
        </p>
        <BodyLine pts={r7} />
        {trackingOn(t).weight ? (
          <button
            type="button"
            className="btn tonal sm"
            aria-haspopup="dialog"
            onClick={() => openSheet({ k: 'weigh', d: today() })}
          >
            Add a weigh-in
          </button>
        ) : null}
        {/* A row of the Body card, not a card of its own (L1 r1a #11). */}
        <RowBtn title="Body log" chevron opener="page-body" onClick={() => go('more', 'body')} />
      </div>
    </section>
  );
}

/** Rewards: good weeks (the Logbook) and, in its season, the Advent calendar. */
function Rewards(): ReactNode {
  const gw = goodWeeksNow();
  useBank(gw);
  const now = new Date(),
    opened = seasonalOn() ? openedDoors(now) : null,
    // Advent: today's door when it is still shut, then any left to open up to the 31st.
    ready = opened && seasonOn(now) === 'advent' && !opened.includes(doorToday(now)) ? doorToday(now) : 0,
    left = opened ? (adventDoors(now, opened) ?? []).filter((d) => d.state === 'open').length : 0;
  return (
    <section className="tsec" aria-labelledby="yr-h">
      <div className="secth">
        <h2 id="yr-h">Rewards</h2>
      </div>
      <div className="group">
        <RowBtn
          title="Logbook"
          // Always a lead, so its title lines up with the Advent calendar's (L1 r1a #11).
          lead={
            gw.total ? (
              <span className="ytile num" aria-hidden="true">
                {gw.total}
              </span>
            ) : (
              <Tile>
                <Book />
              </Tile>
            )
          }
          meta={
            gw.total ? `${weeksText(gw.total)}${gw.inRow ? ` · ${gw.inRow} in a row` : ''}` : 'Good weeks and stamps'
          }
          chevron
          opener="page-logbook"
          onClick={() => go('more', 'logbook')}
        />
        {opened ? (
          <RowBtn
            title="Advent calendar"
            lead={
              <span className="ytile emo" aria-hidden="true">
                🎄
              </span>
            }
            meta={ready ? `Door ${ready} is ready to open` : left ? `${left} still to open` : 'Every door opened'}
            chevron
            opener="page-advent"
            onClick={() => go('more', 'advent')}
          />
        ) : null}
      </div>
    </section>
  );
}

export function YouPage(): ReactNode {
  const t = today(),
    wop = weekOnPlan(t),
    // Nobody is counted against before they have logged anything (L1 r1b #4, as Progress was).
    fresh = !hasAnyData(),
    name = displayName();
  return (
    <>
      {/* The page's name for screen readers (and where the focus starts); the profile below says whose it is. */}
      <h1 className="sr" tabIndex={-1}>
        You
      </h1>
      <header className="navbar">
        <span />
        <span />
        <span className="trail">
          <button type="button" className="textbtn" onClick={closeSettings}>
            Done
          </button>
        </span>
      </header>
      {name || account ? (
        <section className="group acct" aria-label="Your account">
          <span className="av" aria-hidden="true">
            {initialOf(name, account)}
          </span>
          <span className="lbl">
            {/* Phase L2: the name given at the start, in place of the account's email. */}
            <b className="clip">{name || account}</b>
            <SyncLine />
          </span>
        </section>
      ) : null}
      <ThisWeek />
      <div className="group">
        <RowBtn
          title="Week review"
          value={
            fresh ? 'Nothing to count yet' : wop.of ? `${wop.on} of ${wop.of} days` : `Week of ${fmtD(wkStart(t))}`
          }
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
      </div>
      <Body />
      <Rewards />
      <div className="group">
        <RowBtn title="Settings" chevron opener="page-settings" onClick={() => go('more')} />
      </div>
    </>
  );
}
