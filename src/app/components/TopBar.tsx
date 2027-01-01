import {
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useRef,
} from 'react';
import { addD, dayName, dow, fmtD, pd, today, wkStart } from '../../shared/model/dates.ts';
import { dayCounts } from '../lib/plan.ts';
import { readDay } from '../lib/docs.ts';
import { longDate } from '../lib/pickers.ts';
import {
  claimFocus,
  closeSheet,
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
import { beforeStart, trackingOn } from '../lib/dated.ts';
import { loadRecipeStatus, recipeStatus } from '../lib/recipestatus.ts';
import { goDay, shiftDay } from '../lib/actions.ts';
import { loadSocialSoon, social } from '../lib/social.ts';
import { Bell, FindButton } from './Bell.tsx';
import { MoreIcon } from './ui.tsx';
import { Calendar as CalendarGrid, usePageSheet } from './pickers.tsx';
import { Basket, Book, Calendar, Clock, Gear, History, People, Route, Target } from './icons.tsx';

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
 * - Nutrition: Recipes (the book icon, food rework PR 3), with food tracked and once a recipe import is live.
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
        // Not before the plan's start (Tom, 30 Dec): nothing is logged on such a day.
        ...(beforeStart(t)
          ? []
          : [{ label: 'Log time', icon: <Clock />, opener: 'tb-logtime', sheet: true, shown: true, go: logTime }]),
        { label: 'Subjects and exams', icon: <Target />, opener: 'tb-plans', go: () => go('more', 'studyset') },
      ];
    case 'food':
      // The cookbook (food rework PR 3, 22 Dec): one book icon, "Recipes", in both modes, once an import is live (the
      // light bulb and the shopping list went with the meal ideas). Before it, the shopping lists (31 Dec, Tom's
      // choice): a basket, whenever food is tracked.
      return trackingOn(t).food !== 'off'
        ? [
            { label: 'Shopping lists', icon: <Basket />, opener: 'tb-lists', go: () => go('more', 'lists') },
            ...(recipeStatus() === true
              ? [{ label: 'Recipes', icon: <Book />, opener: 'tb-recipes', go: () => go('more', 'recipes') }]
              : []),
          ]
        : [];
    case 'feed':
      // Friends (layout D: it was on You). No dot of its own (the owner, 13 Dec: one is enough): requests are at the
      // top of Feed, and the Feed segment has the dot.
      // With a handle, the magnifying glass opens Friends with its search (decision 6A, 14 Dec), so Friends has no
      // second button; before one, Friends is the way in.
      return social.loaded && social.me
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
  // Whether a recipe import is live, for Nutrition's Recipes (asked once a session).
  useEffect(() => {
    if (tab === 'food') void loadRecipeStatus();
  });
  return (
    <header className={`topbar a-${tab}`}>
      {/* The tab's name (layout D: Home, Track or You); the segment chosen is said by the segments under it. */}
      {/* Home is titled with its day (combined review, 14 Dec: the month showed nowhere): the day on Today, today on Feed. */}
      <h1 id="tab-h" tabIndex={-1}>
        {/* Today says its day (combined review, 14 Dec), a button that picks any date (owner, 28 Dec: one tap for
            another week, beside the strip's swipe); every other page the bottom tab's name. */}
        {tab === 'today' ? <DateTitle /> : GROUP_TITLES[groupOf(tab)]}
      </h1>
      {/* The date button's description, outside the heading so the heading reads as the date alone. */}
      {tab === 'today' ? (
        <span id="tbdate-how" hidden>
          Choose a date
        </span>
      ) : null}
      {/* Feed's search (13 Dec), only for someone who can use it (Friends loaded, a handle chosen). */}
      {tab === 'feed' && social.loaded && social.me ? <FindButton /> : null}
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
 * Today's title, its day, is a button that opens the app's calendar in a sheet (never the phone's own date box, owner
 * 16 Dec): a date picked is the day shown, and the week strip moves to its week, with the focus back on the date;
 * Cancel changes nothing. Named by its date, so the heading reads as the date, with its year when it isn't this year
 * (review 3); what it does is its description.
 */
function DateTitle(): ReactNode {
  const id = useId(),
    year = ui.date.slice(0, 4),
    label = year === today().slice(0, 4) ? fmtD(ui.date) : `${fmtD(ui.date)} ${year}`;
  usePageSheet(id, {
    title: 'Choose a date',
    body: (
      <CalendarGrid
        label="The day to show"
        value={ui.date}
        focus
        onPick={(d) => {
          closeSheet();
          if (d !== ui.date) refocusThen('.topbar .tbdate', () => goDay(d))();
        }}
      />
    ),
  });
  return (
    <button
      type="button"
      className="tbdate"
      aria-describedby="tbdate-how"
      aria-haspopup="dialog"
      data-opener="tb-date"
      onClick={() => openSheet({ k: 'pick', id })}
    >
      {label}
    </button>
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

/** Zoomed in (pinched past 1:1), where a sideways drag pans the screen: no week swipe starts. */
export const zoomedIn = (scale: number): boolean => scale > 1.01;
/** How far sideways a drag across the strip must go to change week, and how far it moves under the finger. */
const WEEK_SWIPE = 50,
  WEEK_PULL = 0.4,
  WEEK_PULL_MAX = 60;
const stillMotion = (): boolean => {
  try {
    return matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
};
/**
 * A swipe across the week strip changes week (owner, 28 Dec: layout B, the week arrows went): to the left the next
 * week, to the right the last, the same weekday chosen. It starts only once the finger has gone further sideways than
 * down, so a scroll stays a scroll (touch-action: pan-y) and a tap stays a tap; the strip follows the finger a little,
 * except with reduced motion. Zoomed in, no week swipe starts (a pinch still zooms). One finger at a time; the focus, if it was on the strip, stays on its chosen day.
 * Spread the result on the days' row.
 */
function useWeekSwipe(): {
  ref: RefObject<HTMLDivElement | null>;
  onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerMove: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerUp: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerCancel: (e: ReactPointerEvent<HTMLDivElement>) => void;
} {
  const ref = useRef<HTMLDivElement | null>(null),
    drag = useRef<{ id: number; x: number; y: number; dx: number; lock: '' | 'x' | 'y' } | null>(null);
  const pull = (dx: number): void => {
    const el = ref.current;
    if (!el) return;
    if (!dx) {
      el.style.removeProperty('transition');
      el.style.removeProperty('transform');
    } else if (!stillMotion()) {
      el.style.transition = 'none';
      el.style.transform = `translateX(${Math.max(-WEEK_PULL_MAX, Math.min(WEEK_PULL_MAX, dx * WEEK_PULL))}px)`;
    }
  };
  return {
    ref,
    onPointerDown: (e) => {
      if ((e.pointerType === 'mouse' && e.button !== 0) || !e.isPrimary) return;
      if (zoomedIn(window.visualViewport?.scale ?? 1)) return;
      drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, lock: '' };
    },
    onPointerMove: (e) => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      // A mouse let go off the strip never sent it its pointerup: with no button held, that drag is over.
      if (e.pointerType === 'mouse' && !(e.buttons & 1)) {
        drag.current = null;
        pull(0);
        return;
      }
      if (d.lock === 'y') return;
      const dx = e.clientX - d.x,
        dy = e.clientY - d.y;
      if (!d.lock) {
        if (Math.abs(dx) > 10 && Math.abs(dx) > 2 * Math.abs(dy)) {
          d.lock = 'x';
          // Held by the strip from here, so the tap it ends with is not a tap on a day.
          e.currentTarget.setPointerCapture?.(e.pointerId);
        } else if (Math.abs(dy) > 10) d.lock = 'y';
      }
      if (d.lock === 'x') {
        d.dx = dx;
        pull(dx);
      }
    },
    onPointerUp: (e) => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      drag.current = null;
      pull(0);
      if (d.lock !== 'x' || Math.abs(d.dx) < WEEK_SWIPE) return;
      const week = (): void => shiftDay(d.dx < 0 ? 7 : -7);
      if (ref.current?.contains(document.activeElement)) refocusThen(DAY, week)();
      else week();
    },
    onPointerCancel: (e) => {
      if (drag.current?.id !== e.pointerId) return;
      drag.current = null;
      pull(0);
    },
  };
}

/**
 * The week strip: seven days across the width, in the page so it scrolls away (owner, 28 Dec: layout B, no week arrows,
 * so every day keeps 44px or more on the smallest phone). Each date has an arc for how much of the day is done (a day
 * off counts as complete). A swipe across the days changes week; the arrow keys move a day (past Monday or Sunday into
 * the next week) and Home and End go to the ends of the week. Every day is a Tab stop. For screen readers, Last week and
 * Next week buttons, off the screen and out of the Tab order. Under it, "Back to today" when another day is showing.
 */
export function DayStrip({ dateTop = false }: { dateTop?: boolean } = {}): ReactNode {
  const ws = wkStart(ui.date),
    t = today(),
    swipe = useWeekSwipe();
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
    <nav className="daynav" aria-label="Choose a day" aria-describedby="daynav-how">
      <span className="sr" id="daynav-how">
        {dateTop
          ? 'Use the arrow keys, Last week and Next week, or the date at the top for another week.'
          : 'Use the arrow keys, or Last week and Next week, for another week.'}
      </span>
      <div className="dayrow">
        <button
          type="button"
          className="sr wk-prev"
          tabIndex={-1}
          aria-label="Last week"
          onClick={refocusThen('.daynav .wk-prev', () => shiftDay(-7))}
        />
        {/* biome-ignore lint/a11y/noStaticElementInteractions: the keys and the swipe only add to the day buttons inside, each a real button; screen readers have Last week and Next week */}
        <div className="days" onKeyDown={onKey} {...swipe}>
          {Array.from({ length: 7 }, (_, i) => addD(ws, i)).map((d) => {
            const c = dayCounts(d),
              off = !!readDay(d).off,
              f = off ? 1 : c.total ? c.done / c.total : 0,
              dt = pd(d),
              full = f >= 1,
              // What the arc shows, said in words: how much is done (or planned, for a day to come), or a day off.
              // A day before the plan's start (O7): nothing more than its date, as nothing is counted on it.
              said = beforeStart(d)
                ? ''
                : off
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
          className="sr wk-next"
          tabIndex={-1}
          aria-label="Next week"
          onClick={refocusThen('.daynav .wk-next', () => shiftDay(7))}
        />
      </div>
      {ui.date === t ? null : (
        <button type="button" className="btn tonal sm today-back" onClick={refocusThen(DAY, () => shiftDay(0))}>
          Back to today
        </button>
      )}
    </nav>
  );
}
