import type { ReactNode } from 'react';
import { addD, dayFull, dayName, dow, fmtD, fmtS, MN, pad, pd, today, wkStart } from '../../shared/model/dates.ts';
import { dayCounts, phase, planShape, streak, weekNo } from '../lib/plan.ts';
import { readDay } from '../lib/docs.ts';
import { lighterIn } from '../../shared/model/defaults.ts';
import { go, ui } from '../lib/ui.ts';
import { account } from '../lib/sync.ts';
import { MiniRing } from './Rings.tsx';
import { goDay, shiftDay } from '../lib/actions.ts';

/** Screens where you can move between days (and swipe to do it). */
export const showDays = (): boolean =>
  ui.tab === 'today' || ui.tab === 'gym' || ui.tab === 'food' || (ui.tab === 'progress' && ui.progressView === 'body');

const MeIcon = (): ReactNode => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="9" r="3.5" />
    <path d="M5 19c1.5-3 4-4.5 7-4.5s5.5 1.5 7 4.5" />
  </svg>
);

/** The slim sticky header: which week of the plan you are in, and your streak. */
export function TopBar(): ReactNode {
  const w = weekNo(ui.date),
    ph = phase(w),
    shape = planShape(),
    cur = Math.min(Math.max(w, 0), shape.weeks + 1),
    sk = streak();
  return (
    <div className="in">
      <div className="tb1">
        <p className="wk">
          <b className="num">Week {w < 1 ? '–' : pad(Math.min(w, shape.weeks))}</b>
          <span className="of">
            of {shape.weeks} · <b>{ph.name}</b>
          </span>
        </p>
        <span className="tbr">
          {sk >= 2 ? <span className="pill n">{sk}-day streak</span> : null}
          <button
            type="button"
            className={`me${ui.tab === 'more' ? ' on' : ''}`}
            aria-label="Settings"
            aria-current={ui.tab === 'more' ? 'page' : undefined}
            onClick={() => go('more')}
          >
            {/^[a-z0-9]/i.test(account) ? account.slice(0, 1).toUpperCase() : <MeIcon />}
          </button>
        </span>
      </div>
      <div className="strip" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${shape.weeks}, 1fr)` }}>
        {Array.from({ length: shape.weeks }, (_, i) => i + 1).map((i) => (
          <span
            key={i}
            className={(i < cur ? 'past' : i === cur ? 'now' : '') + (lighterIn(i, shape) ? ' light' : '')}
          />
        ))}
      </div>
    </div>
  );
}

/** The seven days of the week, in the page so it scrolls away. Each day shows how much of it is done. */
export function DayStrip(): ReactNode {
  const ws = wkStart(ui.date),
    t = today();
  return (
    <nav className="daynav" aria-label="Choose a day">
      <div className="days">
        {Array.from({ length: 7 }, (_, i) => addD(ws, i)).map((d) => {
          const c = dayCounts(d),
            pct = c.total ? Math.round((c.done / c.total) * 100) : 0,
            dt = pd(d);
          return (
            <button
              type="button"
              key={d}
              className={`dayb${d === ui.date ? ' on' : ''}${d === t ? ' tdy' : ''}`}
              onClick={() => goDay(d)}
              aria-current={d === ui.date ? 'date' : undefined}
            >
              <span className="dl">{dayName(dow(d))}</span>
              <span className="dn num">{dt.getDate()}</span>
              <span className="sr">
                {' '}
                {MN[dt.getMonth()]}
                {d === t ? ', today' : ''}
              </span>
              <MiniRing f={readDay(d).off ? 1 : pct / 100} future={d > t} />
            </button>
          );
        })}
      </div>
      <DateLine week />
    </nav>
  );
}

/** One line with the chosen date, and a way back to today. Used alone on Gym, where space is tight. */
export function DateLine({ arrows, week }: { arrows?: boolean; week?: boolean }): ReactNode {
  const t = today(),
    n = week ? 7 : 1,
    unit = week ? 'week' : 'day';
  const nav = arrows || week;
  return (
    <div className="dline">
      {nav ? (
        <button type="button" className="nav" onClick={() => shiftDay(-n)} aria-label={`Previous ${unit}`}>
          ‹
        </button>
      ) : null}
      <span className="dmid">
        <b>{ui.date === t ? `Today · ${fmtD(ui.date)}` : `${dayFull(dow(ui.date))} ${fmtS(ui.date)}`}</b>
        {ui.date === t ? null : (
          <button type="button" className="link" onClick={() => shiftDay(0)}>
            Back to today
          </button>
        )}
      </span>
      {nav ? (
        <button type="button" className="nav" onClick={() => shiftDay(n)} aria-label={`Next ${unit}`}>
          ›
        </button>
      ) : null}
    </div>
  );
}
