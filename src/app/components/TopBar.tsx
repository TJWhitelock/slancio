import { type KeyboardEvent, type ReactNode, useEffect } from 'react';
import { addD, dayName, dow, pd, today, wkStart } from '../../shared/model/dates.ts';
import { dayCounts, planShape, streak, weekNo } from '../lib/plan.ts';
import { readDay } from '../lib/docs.ts';
import { longDate } from '../lib/pickers.ts';
import { go, TAB_TITLES, toast, ui } from '../lib/ui.ts';
import { account } from '../lib/sync.ts';
import { goDay, shiftDay } from '../lib/actions.ts';
import { ChevronLeft, ChevronRight } from './icons.tsx';

/** Screens where you can move between days (and swipe to do it). */
export const showDays = (): boolean =>
  // The Body log page (over Progress) has the day strip too.
  (ui.settings && ui.morePage === 'body') ||
  (!ui.settings && !ui.workout && (ui.tab === 'today' || ui.tab === 'gym' || ui.tab === 'food'));

const MeIcon = (): ReactNode => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="9" r="3.5" />
    <path d="M5 19c1.5-3 4-4.5 7-4.5s5.5 1.5 7 4.5" />
  </svg>
);

/** The small line above each tab's title: the day it shows, the week of the plan, or both on Today. */
export function overline(): string {
  const w = weekNo(ui.date),
    n = planShape().weeks,
    week = w < 1 ? `Before week 1 of ${n}` : `Week ${Math.min(w, n)} of ${n}`;
  switch (ui.tab) {
    case 'today':
      return `${longDate(ui.date)} · ${week}`;
    case 'gym':
    case 'food':
      return longDate(ui.date);
    default:
      return week;
  }
}

/**
 * The top of each tab: a small line about the day or week, the tab's name as a large title, and the initial button
 * that opens Settings. It scrolls away with the page; nothing is stuck to the top.
 */
export function PageHead(): ReactNode {
  const sk = ui.tab === 'today' ? streak() : 0;
  return (
    <header className="pagehead">
      <div className="pht">
        <p className="over">{overline()}</p>
        <h1>{TAB_TITLES[ui.tab]}</h1>
      </div>
      {sk >= 2 ? (
        <button
          type="button"
          className="badge accent streak"
          onClick={() => toast('One rest day a week is built in, and days off pause it.', undefined, 6000)}
        >
          {sk}-day streak
        </button>
      ) : null}
      <button
        type="button"
        className="me"
        aria-label="Settings"
        // Settings covers this button while open; Done, in the same corner, or Escape closes it again.
        onClick={() => go('more')}
      >
        {/^[a-z0-9]/i.test(account) ? account.slice(0, 1).toUpperCase() : <MeIcon />}
      </button>
    </header>
  );
}

/**
 * Changing the day redraws the screen, which would drop keyboard focus to the top of the page. A button that changes
 * the day notes where focus should land, and the strip puts it there once it is drawn again.
 */
let refocus: string | null = null;
export function useRefocus(): void {
  useEffect(() => {
    if (!refocus) return;
    document.querySelector<HTMLElement>(refocus)?.focus();
    refocus = null;
  });
}
/** The chosen day in the week strip (aria-current="true": "date" would say it is today, which it may not be). */
export const DAY = '.daynav .dayb[aria-current="true"]';
export const refocusThen = (to: string, act: () => void) => (): void => {
  refocus = to;
  act();
};

/** A day's progress drawn round its date in the week strip: a green arc that closes once everything is done. */
function DayArc({ f }: { f: number }): ReactNode {
  const r = 17,
    c = 2 * Math.PI * r;
  return (
    <svg className="dayarc" viewBox="0 0 38 38" aria-hidden="true">
      <circle
        cx="19"
        cy="19"
        r={r}
        strokeDasharray={`${(c * f).toFixed(2)} ${c.toFixed(2)}`}
        strokeOpacity={f > 0 ? 1 : 0}
        transform="rotate(-90 19 19)"
      />
    </svg>
  );
}

/**
 * The week strip: seven days across the width, in the page so it scrolls away. Each date has an arc for how much of
 * the day is done (a day off counts as complete). Swipe it to change week; the arrow keys move a day (past Monday or
 * Sunday into the next week) and Home and End go to the ends of the week. Every day is still a Tab stop. Under it, the
 * week buttons ("Last week", "Next week", for anyone who can't swipe) and "Back to today" when another day is showing.
 */
export function DayStrip(): ReactNode {
  const ws = wkStart(ui.date),
    t = today();
  useRefocus();
  const onKey = (e: KeyboardEvent): void => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const to =
      e.key === 'ArrowLeft'
        ? addD(ui.date, -1)
        : e.key === 'ArrowRight'
          ? addD(ui.date, 1)
          : e.key === 'Home'
            ? ws
            : e.key === 'End'
              ? addD(ws, 6)
              : null;
    if (!to) return;
    e.preventDefault();
    refocusThen(DAY, () => goDay(to))();
  };
  return (
    <nav className="daynav" aria-label="Choose a day">
      {/* biome-ignore lint/a11y/noStaticElementInteractions: the keys only add to the day buttons inside, each a real button */}
      <div className="days" onKeyDown={onKey}>
        {Array.from({ length: 7 }, (_, i) => addD(ws, i)).map((d) => {
          const c = dayCounts(d),
            off = !!readDay(d).off,
            f = off ? 1 : c.total ? c.done / c.total : 0,
            dt = pd(d),
            full = f >= 1,
            // What the arc shows, said in words: how much is done (or planned, for a day to come), or a day off.
            said = off
              ? ', day off'
              : !c.total
                ? ''
                : d > t
                  ? `, ${c.total} planned`
                  : `, ${c.done} of ${c.total} done`;
          return (
            <button
              type="button"
              key={d}
              className={`dayb${d === ui.date ? ' on' : ''}${d === t ? ' tdy' : ''}${d > t ? ' fut' : ''}${full ? ' full' : ''}`}
              onClick={refocusThen(DAY, () => goDay(d))}
              aria-current={d === ui.date ? 'true' : undefined}
            >
              <span className="dl" aria-hidden="true">
                {dayName(dow(d)).slice(0, 1)}
              </span>
              <span className="dc" aria-hidden="true">
                <DayArc f={d > t ? 0 : f} />
                <span className="dn num">{dt.getDate()}</span>
              </span>
              <span className="sr">
                {longDate(d)}
                {d === t ? ', today' : ''}
                {said}
              </span>
            </button>
          );
        })}
      </div>
      <div className="weekbar">
        <button type="button" className="wkbtn wk-prev" onClick={refocusThen('.daynav .wk-prev', () => shiftDay(-7))}>
          <ChevronLeft />
          Last week
        </button>
        {ui.date === t ? null : (
          <button type="button" className="btn tonal sm today-back" onClick={refocusThen(DAY, () => shiftDay(0))}>
            Back to today
          </button>
        )}
        <button type="button" className="wkbtn wk-next" onClick={refocusThen('.daynav .wk-next', () => shiftDay(7))}>
          Next week
          <ChevronRight />
        </button>
      </div>
    </nav>
  );
}
