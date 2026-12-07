import { type ReactNode, useEffect } from 'react';
import { addD, dayFull, dayName, dow, fmtD, fmtS, MN, pad, pd, today, wkStart } from '../../shared/model/dates.ts';
import { dayCounts, phase, planShape, streak, weekNo } from '../lib/plan.ts';
import { readDay } from '../lib/docs.ts';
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
    done = Math.min(Math.max(w, 0), shape.weeks) / shape.weeks,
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
      <span className="planbar" aria-hidden="true">
        <b style={{ width: `${Math.round(done * 1000) / 10}%` }} />
      </span>
    </div>
  );
}

/**
 * Changing the day redraws the screen, which would drop keyboard focus to the top of the page. A button that changes
 * the day notes where focus should land, and the strip (or Train's date line) puts it there once it is drawn again.
 */
let refocus: string | null = null;
function useRefocus(): void {
  useEffect(() => {
    if (!refocus) return;
    document.querySelector<HTMLElement>(refocus)?.focus();
    refocus = null;
  });
}
const DAY = '.daynav .dayb[aria-current="date"]';
const then = (to: string, act: () => void) => (): void => {
  refocus = to;
  act();
};

/**
 * The seven days of the week, in the page so it scrolls away. Each day shows how much of it is done. The arrows at
 * its ends change week, and "Back to today" appears only when you are looking at another day.
 */
export function DayStrip(): ReactNode {
  const ws = wkStart(ui.date),
    t = today();
  useRefocus();
  return (
    <nav className="daynav" aria-label="Choose a day">
      <button
        type="button"
        className="nav"
        onClick={then('.daynav [aria-label="Previous week"]', () => shiftDay(-7))}
        aria-label="Previous week"
      >
        ‹
      </button>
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
              onClick={then(DAY, () => goDay(d))}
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
      <button
        type="button"
        className="nav"
        onClick={then('.daynav [aria-label="Next week"]', () => shiftDay(7))}
        aria-label="Next week"
      >
        ›
      </button>
      {ui.date === t ? null : (
        <button type="button" className="chip today-back" onClick={then(DAY, () => shiftDay(0))}>
          Back to today
        </button>
      )}
    </nav>
  );
}

/** One line with the chosen date, arrows for the day before and after, and a way back to today. Used on Train,
 *  which has no day strip. */
export function DateLine(): ReactNode {
  const t = today();
  useRefocus();
  return (
    <div className="dline">
      <button
        type="button"
        className="nav"
        onClick={then('.dline [aria-label="Previous day"]', () => shiftDay(-1))}
        aria-label="Previous day"
      >
        ‹
      </button>
      <span className="dmid">
        <b>{ui.date === t ? `Today · ${fmtD(ui.date)}` : `${dayFull(dow(ui.date))} ${fmtS(ui.date)}`}</b>
        {ui.date === t ? null : (
          <button type="button" className="chip" onClick={then('.dline [aria-label="Next day"]', () => shiftDay(0))}>
            Back to today
          </button>
        )}
      </span>
      <button
        type="button"
        className="nav"
        onClick={then('.dline [aria-label="Next day"]', () => shiftDay(1))}
        aria-label="Next day"
      >
        ›
      </button>
    </div>
  );
}
