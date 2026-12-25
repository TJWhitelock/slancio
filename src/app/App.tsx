import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode, type TouchEvent } from 'react';
import { today } from '../shared/model/dates.ts';
import { cfg, hasPlan } from './lib/docs.ts';
import { areaOfTab, areaOn, needsSetup } from './lib/areas.ts';
import { AreaSetup } from './views/setup/AreaSetup.tsx';
import { SetupFlow } from './views/setup/Flow.tsx';
import { flowView } from './lib/flow.ts';
import { ensureMigrated } from './lib/changes/goals.ts';
import { liftDue, liftGates } from './lib/lift.ts';
import { floorDue, raiseFloor } from './lib/noloss.ts';
import { getVersion, subscribe } from './lib/events.ts';
import { booted, checking, confirmed, pull, sync } from './lib/sync.ts';
import {
  closeSettings,
  DAY_PAGES,
  focusAfter,
  groupOf,
  isArea,
  noteArea,
  PAGES,
  scrollFor,
  setUi,
  TAB_PAGES,
  tabHash,
  nextArea,
  TAB_TITLES,
  type TabName,
  toast,
  ui,
  where,
} from './lib/ui.ts';
import { dayPageShown, firstDay } from './lib/dated.ts';
import { tabShown, workoutUnderWay } from './lib/plan.ts';
import { applyLook } from './lib/theme.ts';
import { stepOf } from './lib/clock.ts';
import { showDays, TopBar } from './components/TopBar.tsx';
import { Tabs } from './components/Tabs.tsx';
import { Sheet } from './components/sheets/index.tsx';
import { RestWatch, Toast, WorkoutBar } from './components/Overlays.tsx';
import { Logo } from './components/Logo.tsx';
import { Study } from './views/Study.tsx';
import { Today } from './views/Today.tsx';
import { Train } from './views/train/Home.tsx';
import { Workout } from './views/train/Workout.tsx';
import { Food } from './views/Food.tsx';
import { YouTab } from './views/You.tsx';
import { FeedTab } from './views/Friends.tsx';
import { Segments } from './components/Segments.tsx';
import { pageSwipeFrom, swipeStartOk, swipeSubtab } from './lib/subtabs.ts';
import { More } from './views/settings/index.tsx';
import { Onboarding } from './views/onboarding/index.tsx';

// The tabs keep their old ids (gym for Exercise, food for Diet) so saved state still reads. You is the fifth (the
// owner's navigation, 11 Dec); Settings is not a tab: it is drawn over the tabs (below). Progress is no longer a tab
// (Phase L1): its parts went to the areas' tabs and to You.
const VIEWS = { today: Today, feed: FeedTab, study: Study, gym: Train, food: Food, you: YouTab } as const;

/** Whether the page on show belongs to an area that is on: a tab's page needs its tab, and a day page its area on that
 *  day (a day gone by keeps what it tracked). Pages of You and Settings always show. */
function pageShown(): boolean {
  const p = ui.morePage ?? '',
    day = Object.hasOwn(DAY_PAGES, p) ? DAY_PAGES[p] : undefined,
    home = Object.hasOwn(TAB_PAGES, p) ? TAB_PAGES[p] : undefined;
  if (day) return dayPageShown(day, ui.date);
  // Plan week is the Planner's (Phase L2).
  if (p === 'planweek' && !areaOn('planner')) return false;
  return !home || tabShown(home.tab);
}
export function App(): ReactNode {
  useSyncExternalStore(subscribe, getVersion);
  // Health opens on the area used last, however it was reached.
  if (!ui.settings && !ui.workout) noteArea(ui.tab);
  // A tab for an area that has been switched off (or a saved link to one) lands on Today instead. So does a page of
  // such a tab (#exercise/programme, #diet/ideas; L1 r1b #7), and a day page for a day that didn't track its area.
  if (booted && hasPlan() && (!tabShown(ui.tab) || (ui.settings && !pageShown()))) {
    // An area switched off goes to Health's other area, else Study, else Today (the owner, 13 Dec).
    ui.tab = isArea(ui.tab) ? (nextArea() ?? 'today') : 'today';
    if (ui.settings && !pageShown()) {
      // A day before the plan began has nothing to show: Today opens on today instead.
      if (Object.hasOwn(DAY_PAGES, ui.morePage ?? '') && ui.date < firstDay()) ui.date = today();
      Object.assign(ui, { settings: false, morePage: null });
    }
    try {
      if (!ui.settings) history.replaceState(history.state, '', tabHash(ui.tab));
    } catch {
      /* ignore */
    }
  }
  // Exercise and Diet are about today (Phase L1): only Today moves between days. A day chosen on Today is put back to
  // today on the way in (and at midnight), so their buttons and figures are always today's.
  if (!ui.settings && !ui.workout && (ui.tab === 'gym' || ui.tab === 'food') && ui.date !== today()) {
    ui.date = today();
    ui.gymStep = stepOf(ui.date) ?? 0;
  }
  applyLook();
  const touch = useRef({ x: 0, y: 0, t: 0, ok: false });
  const title = !booted
    ? 'Loading'
    : !hasPlan()
      ? confirmed
        ? 'Set up'
        : "Can't reach your account"
      : ui.settings
        ? ((ui.morePage && PAGES[ui.morePage]) ?? 'Settings')
        : ui.workout
          ? 'Workout'
          : TAB_TITLES[ui.tab];
  useEffect(() => {
    document.title = `${title} · Slancio`;
  }, [title]);
  // Each screen comes back where it was scrolled to; a page opened afresh starts at its top.
  const at = where(),
    was = useRef(at),
    moved = useRef({ at, key: '', anim: '' });
  useLayoutEffect(() => {
    try {
      window.scrollTo(0, scrollFor(at));
    } catch {
      /* ignore */
    }
  }, [at]);
  // Opening Settings or one of its pages puts the focus on its title, so a screen reader starts there; closing one
  // puts it back on the button that opened it (or the screen's title). See focusAfter in ui.ts.
  useEffect(() => {
    const from = was.current;
    was.current = at;
    if (from !== at) focusAfter(at, from)?.focus({ preventScroll: true });
  }, [at]);
  // Workout mode needs a workout under way on the day shown. With none (finished on another phone, an old address,
  // a reload after it was cleared, a day still to come) it is Train instead: drawn as Train at once, and the state and
  // the address put right after drawing, not during it.
  const staleWorkout = booted && hasPlan() && ui.workout && !workoutUnderWay(ui.date);
  useEffect(() => {
    if (!staleWorkout) return;
    try {
      if (!ui.settings) history.replaceState(history.state, '', `#${ui.tab}`);
    } catch {
      /* ignore */
    }
    setUi({ workout: false });
  }, [staleWorkout]);
  // Phase K: a plan from before goals (or a backup from then) moves over to them once, after drawing. Only
  // once the server has confirmed the account in this visit: moving a stale copy on a phone that is offline would
  // later replace a newer plan saved on another device. Until then the plan reads as if moved today.
  const needsGoals = booted && confirmed && hasPlan() && cfg().goals === undefined;
  useEffect(() => {
    if (needsGoals) ensureMigrated();
  }, [needsGoals]);
  // The health answers went (22 Dec): "nothing hard suggested", the one thing they left in a cardio plan, lifts from
  // today on opening (lib/lift.ts). Only once the server has confirmed the account, as above.
  const lift = booted && confirmed && hasPlan() && liftDue();
  useEffect(() => {
    if (lift) liftGates(today());
  }, [lift]);
  // No loss target (under 18 from Born, or BMI under 18.5 from the calculator): a calorie target under its floor goes
  // up to it from today, on opening or after a sync (lib/noloss.ts). Only once the server has confirmed the account.
  const floor = booted && confirmed && hasPlan() && floorDue(today());
  useEffect(() => {
    if (floor) raiseFloor(today());
  }, [floor]);
  // Escape closes Settings, unless a sheet is open over it (Escape closes that first).
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && ui.settings && !ui.sheet) closeSettings();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  // Until the server has confirmed who is signed in (or there is no signal), show nothing personal.
  if (!booted) {
    return (
      <main className="boot" aria-busy="true">
        <Logo size={56} />
        <p>Loading your account…</p>
        <Toast />
      </main>
    );
  }
  // Set-up only once the server has confirmed there is no plan. Without that, finishing set-up on a phone that
  // can't reach the account would replace the real plan when it next connects.
  if (!hasPlan() && !confirmed) {
    return (
      <main className="boot">
        <Logo size={56} />
        <h1>Can't reach your account yet</h1>
        <p>
          {sync === 'signin'
            ? 'Your sign-in has run out. Reload the page to sign in again.'
            : 'Slancio needs to reach your account once on this phone to load your plan. Check your connection, then try again.'}
        </p>
        {sync === 'signin' ? (
          <button type="button" className="btn" onClick={() => location.reload()}>
            Reload
          </button>
        ) : (
          <button
            type="button"
            className="btn"
            disabled={checking}
            onClick={() =>
              void pull().then(() => {
                if (!confirmed) toast("Still can't reach your account");
              })
            }
          >
            {checking ? 'Trying…' : 'Try again'}
          </button>
        )}
        <Toast />
      </main>
    );
  }
  if (!hasPlan())
    return (
      <>
        <Onboarding />
        {/* For the set-up's date fields, whose calendar opens in a sheet. */}
        <Sheet />
        <Toast />
      </>
    );

  // First run phase 1 (15 Dec): a new plan goes through its set-up flow, then the last look, before anything else.
  const flow = flowView();
  if (flow)
    return (
      <>
        <SetupFlow view={flow} />
        <Sheet />
        <Toast />
      </>
    );
  const inWorkout = ui.workout && !ui.settings && !staleWorkout;
  const View = VIEWS[ui.tab],
    tabArea = areaOfTab(ui.tab),
    setupArea = tabArea && needsSetup(tabArea) ? tabArea : null;
  // A quick sideways swipe on the page moves between the tab's subtabs (the owner, 15 Dec; subtabs.ts), in place of
  // the week strip's swipe, which went. One that starts on a schedule row (its own swipe), a strip that scrolls sideways
  // or a box being typed in is theirs: the page's swipe never takes priority.
  const onStart = (e: TouchEvent): void => {
    const t = e.touches[0];
    if (t && e.touches.length === 1)
      touch.current = {
        x: t.clientX,
        y: t.clientY,
        t: Date.now(),
        ok:
          swipeStartOk(t.clientX, window.innerWidth, window.visualViewport?.scale ?? 1) &&
          pageSwipeFrom(e.target as Element, e.currentTarget),
      };
    else touch.current.ok = false;
  };
  const onEnd = (e: TouchEvent): void => {
    if (!touch.current.ok) return;
    touch.current.ok = false;
    const t = e.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - touch.current.x,
      dy = t.clientY - touch.current.y;
    if (Date.now() - touch.current.t < 600 && Math.abs(dx) > 70 && Math.abs(dy) < 40) {
      // The focus, if it was on the page, goes to the subtab now open (as choosing it does), not to the page's end.
      const had = !!document.activeElement?.closest('#app');
      if (swipeSubtab(dx < 0 ? 1 : -1) && had)
        requestAnimationFrame(() =>
          document
            .querySelector<HTMLElement>('#app .segtabs [aria-selected="true"], #app .youtabs [aria-selected="true"]')
            ?.focus({ preventScroll: true }),
        );
    }
  };
  const viewKey = `${at}|${showDays() ? ui.date : ''}|${ui.gymStep}`;
  // How the new screen comes in (styles.css): a page pushed on slides in from the right, going back slides in from the
  // left, and a tab fades in. A new day or exercise on the same screen is drawn afresh without moving.
  if (moved.current.key !== viewKey) {
    // The tabs (You among them), then Settings and You's pages, then Settings' pages (Friends among them), then Find
    // people and a profile, which open from Friends; Recipes' list and search, then a recipe, over Recipes.
    const depth = (w: string): number =>
        !w.startsWith('more/')
          ? 0
          : w === 'more/' || /^more\/(week|trends|body)/.test(w)
            ? 1
            : /^more\/friend$/.test(w)
              ? 3
              : // Notifications under a post opened from it (13 Dec), so going to the post slides on.
                w === 'more/notifications'
                ? 1
                : // The Recipes page, then its list or search, then a recipe (25 Dec).
                  w === 'more/recipelist' || w === 'more/recipesearch'
                  ? 3
                  : w === 'more/recipe'
                    ? 4
                    : 2,
      a = depth(moved.current.at),
      b = depth(at);
    // Two segments of one tab (Today and Feed, or Exercise, Study and Diet): no fade, so the top bar and the segments
    // stay still and only the page under them changes (the owner, 13 Dec: the bar flickered).
    const tabOf = (w: string): TabName | null => (Object.hasOwn(TAB_TITLES, w) ? (w as TabName) : null),
      was = tabOf(moved.current.at),
      now = tabOf(at),
      sameTab = !!was && !!now && groupOf(was) === groupOf(now);
    moved.current = {
      at,
      key: viewKey,
      anim: moved.current.at === at || sameTab ? '' : b > a ? 'fwd' : b < a ? 'bwd' : 'fade',
    };
  }
  // A screen drawn without a slide (a new day) ends any slide cut short by it.
  if (!moved.current.anim) document.documentElement.classList.remove('moving');
  // Settings is a layer over the tabs: it takes the whole screen (no tab bar) until Done, Back or Escape. Workout mode
  // is another, until it is minimised or finished.
  return (
    <>
      <main
        id="app"
        className={`${moved.current.anim} v-${ui.settings ? 'more' : inWorkout ? 'workout' : ui.tab}`.trim()}
        key={viewKey}
        // While a page slides in from the side, the screen must not scroll sideways (styles.css, html.moving).
        onAnimationStart={(e) => {
          if (e.target === e.currentTarget) document.documentElement.classList.add('moving');
        }}
        onAnimationEnd={(e) => {
          if (e.target === e.currentTarget) document.documentElement.classList.remove('moving');
        }}
        onTouchStart={onStart}
        onTouchEnd={onEnd}
      >
        {ui.settings ? (
          <More />
        ) : inWorkout ? (
          <Workout />
        ) : (
          <>
            <TopBar />
            {/* Layout D: Home's and Track's segments, under the top bar. */}
            <Segments />
            {/* Phase L2: an area chosen at the start is set up in place the first time its tab is opened. */}
            {setupArea ? <AreaSetup area={setupArea} /> : <View />}
          </>
        )}
      </main>
      <RestWatch />
      {/* Settings and workout mode take the whole screen: no tab bar. */}
      {ui.settings || inWorkout ? null : (
        <>
          <WorkoutBar />
          <Tabs />
        </>
      )}
      <Sheet />
      <Toast />
    </>
  );
}
