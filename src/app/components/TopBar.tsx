import { type KeyboardEvent, type ReactNode, useEffect } from 'react';
import { addD, dayName, dow, fmtD, pd, today, wkStart } from '../../shared/model/dates.ts';
import { dayCounts } from '../lib/plan.ts';
import { cfg, readDay } from '../lib/docs.ts';
import { longDate } from '../lib/pickers.ts';
import {
  claimFocus,
  go,
  GROUP_TITLES,
  groupOf,
  openFriends,
  openSheet,
  openWeekPage,
  setUi,
  type TabName,
  ui,
} from '../lib/ui.ts';
import { areaOn } from '../lib/areas.ts';
import { trackingOn } from '../lib/dated.ts';
import { suggestionsOn } from '../lib/diet.ts';
import { goDay, shiftDay } from '../lib/actions.ts';
import { loadSocialSoon, social } from '../lib/social.ts';
import { Bell, FindButton } from './Bell.tsx';
import { MoreIcon } from './ui.tsx';
import {
  Basket,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Gear,
  History,
  Lightbulb,
  People,
  Route,
  Target,
} from './icons.tsx';

/** Screens where you can move between days (the week strip): Today, and the Body log page. Exercise and Diet show
 *  today only (Phase L1). */
export const showDays = (): boolean =>
  (ui.settings && ui.morePage === 'body') || (!ui.settings && !ui.workout && ui.tab === 'today');

/** One shortcut in a tab's top bar: an icon button that opens a page or a sheet the app already has. */
interface Shortcut {
  label: string;
  icon: ReactNode;
  /** The key the focus comes back to (ui.ts focusAfter), unique on the screen. */
  opener: string;
  /** It opens a sheet (a dialog), not a page. */
  sheet?: boolean;
  /** A small dot on the icon: something new there (Friends: requests to answer; its label says so too). */
  dot?: boolean;
  /** Its name beside the icon too, where an icon alone is unclear (Study's Log time, combined review, 14 Dec). */
  shown?: boolean;
  go: () => void;
}

/** Study's Log time acts on today, wherever Today was left (as the hours chart's log button does). */
function logTime(): void {
  if (ui.date !== today()) setUi({ date: today() });
  openSheet({ k: 'logStudy' });
}

/**
 * Each tab's shortcuts (the owner's navigation, 11 Dec), one or two, each only when what it opens is there. Each is the
 * only way in to what it opens (13 Dec: no copy of it on the page):
 * - Today: Plan week, the Planner's (Phase L2), for the week on show (Planner on).
 * - Exercise: the workouts done (History) and the cardio plan.
 * - Study: Log time (its sheet) and Plans and exams (the Settings page).
 * - Diet: the shopping list and meal ideas: only with meals logged here and meal suggestions on (both are made from the
 *   ideas; Phase L6).
 * - Feed: the magnifying glass (Friends, its search ready) and Notifications once you have a handle; Friends before
 *   one (14 Dec).
 * - You: Settings.
 */
export function shortcutsFor(tab: TabName): Shortcut[] {
  const t = today();
  switch (tab) {
    // Each shortcut is the one way in to what it opens (the owner, 13 Dec): no copy of it on the page.
    case 'today':
      return [
        // This day (combined review, 14 Dec): the day off and editing the weekday, off the day's screen.
        { label: 'This day', icon: <MoreIcon />, opener: 'tb-day', sheet: true, go: () => openSheet({ k: 'day' }) },
        ...(areaOn('planner')
          ? [
              {
                label: 'Plan week',
                icon: <Calendar />,
                opener: 'tb-planweek',
                go: () => openWeekPage('planweek', ui.date),
              },
            ]
          : []),
      ];
    case 'gym':
      return [
        { label: 'Past workouts', icon: <History />, opener: 'tb-history', go: () => go('more', 'exhistory') },
        { label: 'Cardio plan', icon: <Route />, opener: 'tb-cardio', go: () => go('more', 'cardioplan') },
      ];
    case 'study':
      return [
        { label: 'Log time', icon: <Clock />, opener: 'tb-logtime', sheet: true, shown: true, go: logTime },
        { label: 'Plans and exams', icon: <Target />, opener: 'tb-plans', go: () => go('more', 'studyset') },
      ];
    case 'food':
      // Meal ideas stays with suggestions off (22 Dec): its page has their switch and, once an import is live, Recipes.
      // The shopping list is made from the ideas, so it shows only while they are on.
      return trackingOn(t).food === 'meals'
        ? [
            ...(suggestionsOn(cfg(), t)
              ? [{ label: 'Shopping list', icon: <Basket />, opener: 'tb-shopping', go: () => go('more', 'shopping') }]
              : []),
            { label: 'Meal ideas', icon: <Lightbulb />, opener: 'tb-ideas', go: () => go('more', 'mealplan') },
          ]
        : [];
    case 'feed':
      // Friends (layout D: it was on You). No dot of its own (the owner, 13 Dec: one is enough): requests are at the
      // top of Feed, and the Feed segment has the dot.
      // With a handle, the magnifying glass opens Friends with its search (decision 6A, 14 Dec), so Friends has no
      // second button; before one, Friends is the way in.
      return social.loaded && social.me && !social.paused
        ? []
        : [{ label: 'Friends', icon: <People />, opener: 'tb-friends', go: () => openFriends('following') }];
    case 'you':
      return [{ label: 'Settings', icon: <Gear />, opener: 'tb-settings', go: () => go('more') }];
  }
}

/**
 * The top of each tab (the owner's navigation, 11 Dec, layout A): one slim row that stays at the top, with the tab's
 * name as the page's heading (visible again: it reverses Phase L1's "no title") and its shortcuts at the end. The
 * heading takes the focus when nothing else should have it (ui.ts focusAfter).
 */
export function TopBar(): ReactNode {
  const tab = ui.tab;
  // The You tab's request dot (on every tab), Friends' dot and You's counts: loaded once the account has answered, then
  // at most once a minute.
  useEffect(() => {
    loadSocialSoon();
  });
  return (
    <header className={`topbar a-${tab}`}>
      {/* The tab's name (layout D: Home, Track or You); the segment chosen is said by the segments under it. */}
      {/* Home is titled with its day (combined review, 14 Dec: the month showed nowhere): the day on Today, today on Feed. */}
      <h1 tabIndex={-1}>
        {/* Today says its day (combined review, 14 Dec); every other page the bottom tab's name. */}
        {tab === 'today' ? fmtD(ui.date) : GROUP_TITLES[groupOf(tab)]}
      </h1>
      {/* Feed's search (13 Dec), only for someone who can use it (Friends loaded, a handle chosen, not paused). */}
      {tab === 'feed' && social.loaded && social.me && !social.paused ? <FindButton /> : null}
      {shortcutsFor(tab).map((s) => (
        <button
          type="button"
          key={s.opener}
          className={s.shown ? 'iconbtn tbtext' : 'iconbtn'}
          aria-label={s.label}
          aria-haspopup={s.sheet ? 'dialog' : undefined}
          data-opener={s.opener}
          onClick={s.go}
        >
          {s.icon}
          {s.shown ? <span aria-hidden="true">{s.label}</span> : null}
          {s.dot ? <span className="tbdot" aria-hidden="true" /> : null}
        </button>
      ))}
      {/* The bell on Home only, the last button (owner, 17 Dec; on every tab from 16 Dec): Friends, reminders sent and
          notices from Slancio, in one place. */}
      {tab === 'today' || tab === 'feed' ? <Bell /> : null}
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
 * complete). The arrows change week (its swipe went, the owner, 15 Dec: a swipe changes subtab); the arrow keys
 * move a day (past Monday or Sunday into the next week) and Home and End go to the ends of the week. Every day is still a Tab stop. Under it, "Back to today" when another day is showing.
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
