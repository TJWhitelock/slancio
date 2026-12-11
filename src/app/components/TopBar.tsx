import { type KeyboardEvent, type ReactNode, useEffect } from 'react';
import { addD, dayName, dow, fmtD, pd, today, wkStart } from '../../shared/model/dates.ts';
import { areaLabel } from '../../shared/model/goals.ts';
import { dayCounts, liftDone } from '../lib/plan.ts';
import { goals, phaseOn } from '../lib/coaching.ts';
import { dayTargets, weekStats } from '../lib/dated.ts';
import { studyHeadLine } from '../lib/studyview.ts';
import { allDays, readDay } from '../lib/docs.ts';
import { longDate } from '../lib/pickers.ts';
import { claimFocus, go, TAB_TITLES, type TabName, ui } from '../lib/ui.ts';
import { account } from '../lib/sync.ts';
import { displayName, initialOf } from '../lib/areas.ts';
import { goDay, shiftDay } from '../lib/actions.ts';
import { goodWeeksNow, weeksText } from '../views/Logbook.tsx';
import { ChevronLeft, ChevronRight } from './icons.tsx';

/** Screens where you can move between days (and swipe to do it): Today, and the Body log page. Exercise and Diet show
 *  today only (Phase L1). */
export const showDays = (): boolean =>
  (ui.settings && ui.morePage === 'body') || (!ui.settings && !ui.workout && ui.tab === 'today');

const MeIcon = (): ReactNode => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="9" r="3.5" />
    <path d="M5 19c1.5-3 4-4.5 7-4.5s5.5 1.5 7 4.5" />
  </svg>
);

/** The last day before `t` with a workout finished. */
function lastWorkout(t: string): string | null {
  const ds = allDays();
  for (let i = ds.length - 1; i >= 0; i--) {
    const x = ds[i] as string;
    if (x < t && liftDone(x)) return x;
  }
  return null;
}

/**
 * The one line at the top of a tab (Phase L1, Option A: the tab bar already says where you are, so no title). It is
 * about today, whatever day Today shows: the strip below says which day that is. It never repeats what sits under it
 * (L1 r1a #6), so it is empty rather than say the same thing twice.
 * - Today: good weeks, which replaced the streak (a run that ends just goes; nothing ever shows as broken).
 * - Exercise: the dated goal's week and phase ("Week 5 of 12 · Strength block"); with an ongoing goal, when the last
 *   workout was (the card under it has the week's count, and the Programme row the programme).
 * - Study: how many study plans and the week's study ("2 plans · 55 min this week"); each plan's card has the rest.
 * - Diet: the week's protein days (the hero under it has today's protein).
 */
export function contextLine(tab: TabName, t = today()): string {
  switch (tab) {
    case 'today': {
      const gw = goodWeeksNow();
      if (gw.total) return `${weeksText(gw.total)}${gw.inRow ? ` · ${gw.inRow} in a row` : ''}`;
      const w = gw.thisWeek;
      return w.need && !w.paused ? `${Math.min(w.on + w.off, w.need)} of ${w.need} days to a good week` : '';
    }
    case 'gym': {
      const week = areaLabel(goals(), 'training', t);
      if (week) return [week, phaseOn(t).name].filter(Boolean).join(' · ');
      // Today's finished workout is the summary under this line, so it says nothing then.
      const last = liftDone(t) ? null : lastWorkout(t);
      return last ? `Last workout ${last === addD(t, -1) ? 'yesterday' : fmtD(last)}` : '';
    }
    case 'study':
      // Phase L5 (design): how many plans and the week's study. Each plan's card under it has its own target and exams
      // (so the line no longer counts down to one exam); with one plan, the week against its target as before.
      return studyHeadLine(t);
    case 'food': {
      // The days at the protein target this week, out of the week's days less days off, as You and Week review count
      // them. Without a target there is nothing to count: no line.
      const w = weekStats(t);
      return dayTargets(t).protein > 0 ? `${w.prot} of ${7 - w.off} protein days this week` : '';
    }
    default:
      return '';
  }
}

/**
 * The top of each tab: one line about it (contextLine) and the initial button that opens You. The tab's name is there
 * for screen readers only, as the page's heading. It scrolls away with the page; nothing is stuck to the top.
 */
export function PageHead(): ReactNode {
  const line = contextLine(ui.tab);
  return (
    <header className={`pagehead a-${ui.tab}`}>
      <h1 className="sr">{TAB_TITLES[ui.tab]}</h1>
      <p className="ctx num">{line}</p>
      <button
        type="button"
        className="me"
        aria-label="You"
        // You covers this button while open; Done, in the same corner, or Escape closes it again.
        onClick={() => go('more', 'you')}
      >
        {initialOf(displayName(), account) || <MeIcon />}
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
    const el = document.querySelector<HTMLElement>(refocus);
    el?.focus();
    // On a new screen (a day opened from Week review), the focus stays here (ui.ts focusAfter).
    claimFocus(el);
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
 * The week strip: seven days across the width, in the page so it scrolls away, with the week arrows at its ends (Phase
 * L1: they were a row of their own). Each date has an arc for how much of the day is done (a day off counts as
 * complete). Swipe it to change week; the arrow keys move a day (past Monday or Sunday into the next week) and Home and
 * End go to the ends of the week. Every day is still a Tab stop. Under it, "Back to today" when another day is showing.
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
      <div className="dayrow">
        <button
          type="button"
          className="wkarrow wk-prev"
          aria-label="Last week"
          onClick={refocusThen('.daynav .wk-prev', () => shiftDay(-7))}
        >
          <ChevronLeft />
        </button>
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
        <button
          type="button"
          className="wkarrow wk-next"
          aria-label="Next week"
          onClick={refocusThen('.daynav .wk-next', () => shiftDay(7))}
        >
          <ChevronRight />
        </button>
      </div>
      {ui.date === t ? null : (
        <button type="button" className="btn tonal sm today-back" onClick={refocusThen(DAY, () => shiftDay(0))}>
          Back to today
        </button>
      )}
    </nav>
  );
}
