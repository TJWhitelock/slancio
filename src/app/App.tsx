import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode, type TouchEvent } from 'react';
import { addD } from '../shared/model/dates.ts';
import { hasPlan } from './lib/docs.ts';
import { getVersion, subscribe } from './lib/events.ts';
import { booted, checking, confirmed, pull, sync } from './lib/sync.ts';
import { closeSettings, focusAfter, PAGES, scrollFor, setUi, TAB_TITLES, toast, ui, where } from './lib/ui.ts';
import { tabShown, workoutUnderWay } from './lib/plan.ts';
import { applyLook } from './lib/theme.ts';
import { PageHead, showDays } from './components/TopBar.tsx';
import { Tabs } from './components/Tabs.tsx';
import { Sheet } from './components/sheets/index.tsx';
import { RestWatch, Toast, WorkoutBar } from './components/Overlays.tsx';
import { Logo } from './components/Logo.tsx';
import { Study } from './views/Study.tsx';
import { Today } from './views/Today.tsx';
import { Train } from './views/train/Home.tsx';
import { Workout } from './views/train/Workout.tsx';
import { Food } from './views/Food.tsx';
import { Progress } from './views/Progress.tsx';
import { More } from './views/more/index.tsx';
import { Onboarding } from './views/onboarding/index.tsx';

// The tabs keep their old ids (gym, food) so saved links and the last-open tab still work. Settings is not one of
// them: it is drawn over the tabs (below).
const VIEWS = { today: Today, study: Study, gym: Train, food: Food, progress: Progress } as const;

export function App(): ReactNode {
  useSyncExternalStore(subscribe, getVersion);
  // A tab for an area that has been switched off (or a saved link to one) lands on Today instead.
  if (booted && hasPlan() && !tabShown(ui.tab)) {
    ui.tab = 'today';
    try {
      if (!ui.settings) history.replaceState(history.state, '', '#today');
    } catch {
      /* ignore */
    }
  }
  applyLook();
  const touch = useRef({ x: 0, y: 0, t: 0 });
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
  // puts it back on the button that opened it (or the initial button). See focusAfter in ui.ts.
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

  const inWorkout = ui.workout && !ui.settings && !staleWorkout;
  const View = VIEWS[ui.tab];
  const onStart = (e: TouchEvent): void => {
    const t = e.touches[0];
    if (t) touch.current = { x: t.clientX, y: t.clientY, t: Date.now() };
  };
  const onEnd = (e: TouchEvent): void => {
    // Only the day strip takes a swipe (a week at a time), so nothing else on the page, such as the exercise chips,
    // fights it.
    if (ui.sheet || !showDays()) return;
    const on = (e.target as Element).closest('.daynav');
    if (!on) return;
    const t = e.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - touch.current.x,
      dy = t.clientY - touch.current.y;
    if (Date.now() - touch.current.t < 600 && Math.abs(dx) > 70 && Math.abs(dy) < 40)
      setUi({ date: addD(ui.date, dx < 0 ? 7 : -7), gymStep: 0 });
  };
  const viewKey = `${at}|${ui.progressView}|${showDays() ? ui.date : ''}|${ui.gymStep}`;
  // How the new screen comes in (styles.css): a page pushed on slides in from the right, going back slides in from the
  // left, and a tab fades in. A new day or exercise on the same screen is drawn afresh without moving.
  if (moved.current.key !== viewKey) {
    const depth = (w: string): number => (w.startsWith('more/') ? (w === 'more/' ? 1 : 2) : 0),
      a = depth(moved.current.at),
      b = depth(at);
    moved.current = {
      at,
      key: viewKey,
      anim: moved.current.at === at ? '' : b > a ? 'fwd' : b < a ? 'bwd' : 'fade',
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
            <PageHead />
            <View />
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
